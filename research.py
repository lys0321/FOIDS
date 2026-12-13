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
    measured = [dict(east=zone['east'], north=zone['north'], rgb=zone['rgb_check'], ir=zone['ir_check']),
                *zone.get('extra_points', [])]
    if len(measured) not in (1, 3):
        raise HTTPException(400, '请选用单点或近、中、远三点检核')
    if len(measured) == 3 and not (0 <= measured[0]['north'] < measured[1]['north'] < measured[2]['north'] <= zone['depth']):
        raise HTTPException(400, '沿 D→A 依次填写近、中、远三个实测纵距，不能超出防护纵深')
    for channel in ('rgb', 'ir'):
        transform = matrix(zone[channel], zone['width'], zone['depth'])
        used = list(zone[channel])
        points = []
        for i, point in enumerate(measured):
            check = point[channel]
            label = channel.upper() + ' / ' + 'PQR'[i]
            if any(not 0 <= val <= 1 for val in check) or any(math.dist(check, p) < .003 for p in used):
                raise HTTPException(400, label + ' 需在画面内单独标记，不得复用已有点')
            used.append(check)
            delta = project(transform, check) - np.array([point['east'], point['north']])
            residual = float(np.linalg.norm(delta))
            if residual > zone['limit']:
                raise HTTPException(400, f"{label} 平面残差 {residual:.4f} m，超过容限 {zone['limit']} m")
            points.append({'plane': round(residual, 4), 'lateral': round(abs(float(delta[0])), 4)})
        checks[channel] = {'plane': max(p['plane'] for p in points),
                           'lateral': max(p['lateral'] for p in points), 'points': points}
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
            negatives = len(records) - positives
            negative_fp = sum(t['truth'] == '未侵限' and t['scores'][mode]['false'] > 0 for t in records)
            releases = sorted(s['release'] for s in scores if s.get('release') is not None)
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
                         'negatives': negatives, 'negative_fp': negative_fp, 'misses': positives - hits,
                         'repeats': sum(s.get('repeats', 0) for s in scores),
                         'truncated': sum(s.get('truncated', False) for s in scores),
                         'release_n': len(releases), 'early': sum(d < 0 for d in releases),
                         'release': median(releases) if releases else None,
                         'hits': hits, 'false': false, 'interval': interval, 'hours': hours,
                         'rate': round(false / hours, 3) if hours else None,
                         'median': median(delays) if hits else None,
                         'range': [delays[0], delays[-1]] if hits else None,
                         'p95': delays[math.ceil(hits * .95) - 1] if hits >= 20 else None})
    return rows
