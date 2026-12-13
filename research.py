import base64
import math
from statistics import median

import cv2
import numpy as np
from fastapi import HTTPException


ENGINES = {
    'blend': '双光加权融合', 'zoom': '双三次插值放大', 'both': '融合与插值放大',
    'contrast': '局部对比度增强', 'change': '空场变化候选', 'motion': '帧间运动候选',
}
MODES = ['可见光', '热像', '双光']
ROUTES = ['界外通过', '近界折返', '越界停留']
PLAN = [{'id': f'T{light_index * 15 + route_index * 5 + repeat:02}', 'light': light,
         'route': route, 'repeat': repeat, 'distance': 10}
        for light_index, light in enumerate(['正常光', '真实弱光'])
        for route_index, route in enumerate(ROUTES) for repeat in range(1, 6)]


def decode(value):
    if not value:
        return None
    try:
        binary = base64.b64decode(value, validate=True)
        if not binary.startswith(b'\xff\xd8') or len(binary) > 1_800_000:
            raise ValueError
        image = cv2.imdecode(np.frombuffer(binary, np.uint8), cv2.IMREAD_COLOR)
        if image is None or max(image.shape) > 2560 or min(image.shape[:2]) < 32:
            raise ValueError
        return image
    except (ValueError, cv2.error):
        raise HTTPException(400, '仅接收最大边不超过 2560 像素的有效 JPEG 帧')


def encode(image):
    return base64.b64encode(cv2.imencode('.jpg', image, [cv2.IMWRITE_JPEG_QUALITY, 88])[1]).decode()


def matrix(points, width, depth):
    source = np.array(points, np.float32)
    if source.shape != (4, 2) or not np.isfinite(source).all() or source.min() < 0 or source.max() > 1:
        raise HTTPException(400, '请在画面内标记四个控制点')
    if not cv2.isContourConvex(source) or cv2.contourArea(source, oriented=True) < 0.002:
        raise HTTPException(400, '按左远、右远、右近、左近顺序圈出有效凸四边形')
    target = np.array([[0, depth], [width, depth], [width, 0], [0, 0]], np.float32)
    return cv2.getPerspectiveTransform(source, target)


def project(transform, point):
    mapped = transform @ np.array([*point, 1])
    if abs(mapped[2]) < 1e-8:
        raise HTTPException(400, '测点不在有效平面上')
    return mapped[:2] / mapped[2]


def validate_zone(zone):
    checks = {}
    for channel in ('rgb', 'ir'):
        transform = matrix(zone[channel], zone['width'], zone['depth'])
        check = zone[channel + '_check']
        if any(not 0 <= val <= 1 for val in check):
            raise HTTPException(400, '请标记独立检核点')
        if any(math.dist(check, point) < 0.003 for point in zone[channel]):
            raise HTTPException(400, '独立检核点不得复用控制点')
        position = project(transform, check)
        delta = position - np.array([zone['east'], zone['north']])
        checks[channel] = {'plane': round(float(np.linalg.norm(delta)), 4),
                           'lateral': round(abs(float(delta[0])), 4)}
        if checks[channel]['plane'] > zone['limit']:
            raise HTTPException(400, '检核点残差超过本点位设定的容限，请重新核区')
    return checks


def locate(zone, point, channel='rgb'):
    east, north = project(matrix(zone[channel], zone['width'], zone['depth']), point)
    distance = min(east, north, zone['width'] - east, zone['depth'] - north)
    if abs(distance) <= zone['band']:
        area = '误差带'
    elif distance > 0:
        area = '核心区'
    elif -distance <= zone['margin']:
        area = '外围区'
    else:
        area = '区外'
    return {'area': area, 'x': round(float(east), 2), 'y': round(float(north), 2)}


def candidates(image, baseline):
    if baseline is None or baseline.shape != image.shape:
        raise HTTPException(400, '需同分辨率的参考画面，请先采集空场或连续帧')
    diff = cv2.cvtColor(cv2.absdiff(image, baseline), cv2.COLOR_BGR2GRAY)
    mask = cv2.threshold(cv2.GaussianBlur(diff, (7, 7), 0), 32, 255, cv2.THRESH_BINARY)[1]
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    stats = cv2.connectedComponentsWithStats(mask)[2][1:]
    height, width = image.shape[:2]
    boxes = []
    for left, top, wide, high, pixels in sorted(stats.tolist(), key=lambda item: -item[-1])[:16]:
        if pixels < height * width * 0.0008:
            continue
        foot = (left + wide // 2, top + high - 1)
        boxes.append([foot[0] / width, foot[1] / height])
        cv2.rectangle(image, (left, top), (left + wide, top + high), (45, 216, 252), 2)
        cv2.circle(image, foot, 5, (140, 255, 20), -1)
    return boxes


def process(engine, frame, zone, reference, weight):
    image = decode(frame['rgb'])
    if image is None:
        raise HTTPException(400, '当前无可见光画面')
    points = []
    if engine in ('blend', 'both'):
        infrared = decode(frame['ir'])
        if not zone or infrared is None or abs(frame['rgb_ms'] - frame['ir_ms']) > zone['sync']:
            raise HTTPException(400, '融合前需核定双光区域，且两路时差不得超过设置值')
        height, width = image.shape[:2]
        source = np.float32(zone['ir']) * np.float32([infrared.shape[1], infrared.shape[0]])
        target = np.float32(zone['rgb']) * np.float32([width, height])
        transform = cv2.getPerspectiveTransform(source, target)
        matched = cv2.warpPerspective(infrared, transform, (width, height))
        mask = np.zeros((height, width), np.uint8)
        cv2.fillConvexPoly(mask, target.astype(np.int32), 255)
        fused = cv2.addWeighted(image, weight, matched, 1 - weight, 0)
        image[mask > 0] = fused[mask > 0]
    if engine in ('zoom', 'both'):
        image = cv2.resize(image, None, fx=2, fy=2, interpolation=cv2.INTER_CUBIC)
    if engine == 'contrast':
        channels = list(cv2.split(cv2.cvtColor(image, cv2.COLOR_BGR2LAB)))
        channels[0] = cv2.createCLAHE(2.0, (8, 8)).apply(channels[0])
        image = cv2.cvtColor(cv2.merge(channels), cv2.COLOR_LAB2BGR)
    if engine in ('change', 'motion'):
        points = candidates(image, decode(reference))
    return {'image': encode(image), 'points': points, 'size': list(image.shape[:2][::-1])}


def summarize(trials):
    rows = []
    for light in ['全部', '正常光', '真实弱光']:
        records = [trial for trial in trials if trial.get('scores') and trial['truth'] != '不可判'
                   and (light == '全部' or trial['light'] == light)]
        for mode in MODES:
            positives = sum(trial['truth'] == '侵限' for trial in records)
            scores = [trial['scores'][mode] for trial in records]
            delays = sorted(score['delay'] for score in scores if score['delay'] is not None)
            hits = len(delays)
            hours = sum(trial['seconds'] for trial in records) / 3600
            false = sum(score['false'] for score in scores)
            interval = None
            if positives:
                ratio = hits / positives
                critical = 1.96
                center = ratio + critical**2 / (2 * positives)
                radius = critical * math.sqrt((ratio * (1 - ratio) + critical**2 / (4 * positives)) / positives)
                interval = [round(100 * (center + sign * radius) / (1 + critical**2 / positives), 1)
                            for sign in (-1, 1)]
            rows.append({'mode': mode, 'light': light, 'eligible': len(records), 'positives': positives,
                         'hits': hits, 'false': false, 'interval': interval, 'hours': hours,
                         'rate': round(false / hours, 3) if hours else None,
                         'median': median(delays) if hits else None,
                         'range': [delays[0], delays[-1]] if hits else None,
                         'p95': delays[math.ceil(hits * .95) - 1] if hits >= 20 else None})
    return rows
