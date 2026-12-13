from contextlib import contextmanager
from datetime import date, datetime
from decimal import Decimal
import hashlib
import base64
import io
import zipfile
import json
import os
from pathlib import Path
import secrets
import sqlite3
from threading import Lock
from collections import deque
import shutil
from ipaddress import ip_address
import time
from typing import Literal

import numpy as np
from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, ConfigDict
import research
import endurance
from launcher import STOP, VERSION
from starlette.middleware.trustedhost import TrustedHostMiddleware
import uvicorn


BASE = Path(__file__).resolve().parent
DB = Path(os.environ.get('RAIL_DB', BASE / 'sentinel.sqlite3'))
ADMIN = ['admin']
TECH = ['admin', 'engineer']
DUTY = ['admin', 'reviewer']
ALL = ['admin', 'engineer', 'reviewer', 'viewer']
LIVE = {}
FROZEN = {}
OBSERVATIONS = {}
BASELINES = {}
ARMED = {}
LOCK = Lock()
STARTED = time.monotonic()


@contextmanager
def database(write=False):
    connection = sqlite3.connect(DB, timeout=5)
    connection.row_factory = sqlite3.Row
    try:
        with connection:
            connection.execute('BEGIN IMMEDIATE' if write else 'BEGIN')
            yield connection
    finally:
        connection.close()


def initialize():
    with database(True) as connection:
        endurance.initialize(connection)
        connection.execute('''CREATE TABLE IF NOT EXISTS users (
            name TEXT PRIMARY KEY, role TEXT NOT NULL, salt BLOB NOT NULL, digest BLOB NOT NULL)''')
        connection.execute('''CREATE TABLE IF NOT EXISTS sessions (
            token TEXT PRIMARY KEY, name TEXT NOT NULL, expires INTEGER NOT NULL)''')
        connection.execute('''CREATE TABLE IF NOT EXISTS audit (
            id INTEGER PRIMARY KEY, timestamp TEXT, actor TEXT, action TEXT, detail TEXT)''')
        connection.execute('CREATE TABLE IF NOT EXISTS disabled (name TEXT PRIMARY KEY)')
        for table in ('devices', 'zones', 'events', 'trials', 'algorithms', 'config', 'batches', 'expenses'):
            connection.execute(f'CREATE TABLE IF NOT EXISTS {table} (id TEXT PRIMARY KEY, payload TEXT NOT NULL)')
        connection.execute('''CREATE TABLE IF NOT EXISTS evidence (
            event TEXT, seq INTEGER, frame TEXT NOT NULL, PRIMARY KEY(event,seq))''')
        connection.execute('''CREATE TABLE IF NOT EXISTS recordings (
            id TEXT, device TEXT, source TEXT, channel TEXT, started REAL, ended REAL,
            actor TEXT, body BLOB NOT NULL, PRIMARY KEY(id,channel))''')
        for engine, name in research.ENGINES.items():
            data = {'id': engine, 'name': name, 'engine': engine, 'version': '1.0', 'enabled': True}
            connection.execute('INSERT OR IGNORE INTO algorithms VALUES (?,?)', (engine, json.dumps(data)))


def stamp():
    return datetime.now().astimezone().isoformat(timespec='seconds')


def rows(connection, table):
    return [json.loads(row[0]) for row in connection.execute(f'SELECT payload FROM {table} ORDER BY rowid DESC')]


def find(connection, table, key, required=True):
    row = connection.execute(f'SELECT payload FROM {table} WHERE id=?', (key,)).fetchone()
    if not row and required:
        raise HTTPException(404, '找不到指定记录')
    return json.loads(row[0]) if row else None


def save(connection, table, data):
    connection.execute(f'INSERT INTO {table} VALUES (?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload',
                       (data['id'], json.dumps(data, ensure_ascii=False)))


def audit(connection, actor, action, detail):
    stamp = datetime.now().astimezone().isoformat(timespec='seconds')
    connection.execute('INSERT INTO audit (timestamp,actor,action,detail) VALUES (?,?,?,?)',
                       (stamp, actor, action, detail))


def digest(password, salt):
    return hashlib.pbkdf2_hmac('sha256', password.encode(), salt, 600_000)


def token_hash(token):
    return hashlib.sha256(token.encode()).hexdigest()


def current(connection, request, roles=None):
    token = token_hash(request.cookies.get('rail_session', ''))
    row = connection.execute('''SELECT users.name,role FROM users JOIN sessions USING(name)
                                WHERE token=? AND expires>? AND users.name NOT IN (SELECT name FROM disabled)''', (token, time.time())).fetchone()
    user = dict(row) if row else {'name': '本机访客', 'role': 'guest'}
    if roles and user['role'] not in roles:
        raise HTTPException(403, '请使用有权限的账号登录')
    return user


def sign_in(connection, name, response):
    token = secrets.token_urlsafe(32)
    connection.execute('DELETE FROM sessions WHERE expires<=?', (time.time(),))
    connection.execute('INSERT INTO sessions VALUES (?,?,?)', (token_hash(token), name, int(time.time()) + 28800))
    response.set_cookie('rail_session', token, max_age=28800, httponly=True, samesite='strict')
    audit(connection, name, '登录', '本机工作台')


class Account(BaseModel):
    name: str = Field(pattern=r'^[a-zA-Z0-9_\-\u4e00-\u9fff]{2,24}$')
    password: str = Field(min_length=8, max_length=128)


class NewUser(Account):
    role: Literal['reviewer', 'viewer', 'engineer']


def add_account(connection, account, role):
    if not account.password.strip() or account.name == '本机访客':
        raise HTTPException(400, '请输入有效账号和密码')
    salt = secrets.token_bytes(16)
    try:
        connection.execute('INSERT INTO users VALUES (?,?,?,?)',
                           (account.name, role, salt, digest(account.password, salt)))
    except sqlite3.IntegrityError:
        raise HTTPException(409, '此账号已存在')


initialize()
app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=['127.0.0.1', 'localhost'])
app.mount('/web', StaticFiles(directory=BASE / 'web'), name='web')


@app.middleware('http')
async def local_requests(request: Request, call_next):
    if request.method == 'POST' and (request.headers.get('x-rail-client') != 'workbench' or
                                     request.headers.get('origin', '').rstrip('/') != str(request.base_url).rstrip('/')):
        return JSONResponse({'detail': '请在本机工作台提交'}, status_code=403)
    response = await call_next(request)
    response.headers['X-Content-Type-Options'] = 'nosniff'
    response.headers['X-Frame-Options'] = 'DENY'
    response.headers['Cross-Origin-Resource-Policy'] = 'same-origin'
    if request.url.path.startswith('/api/'):
        response.headers['Cache-Control'] = 'no-store'
    return response


@app.get('/')
@app.get('/watch')
@app.get('/lab')
@app.get('/ops')
@app.get('/plan')
def home():
    return FileResponse(BASE / 'web' / 'index.html', headers={'Cache-Control': 'no-store'})


@app.get('/api/health')
def health():
    with database() as connection:
        connection.execute('SELECT 1 FROM config LIMIT 1').fetchone()
    return health_info()


def health_info():
    return {'service': 'rail-sentinel', 'version': VERSION,
            'uptime': int(time.monotonic() - STARTED)}


@app.get('/api/pulse')
def pulse(request: Request):
    with database() as connection:
        user = current(connection, request)
        latest = None
        if user['role'] != 'guest':
            row = connection.execute('SELECT payload FROM events ORDER BY rowid DESC LIMIT 1').fetchone()
            if row:
                event = json.loads(row[0])
                latest = {k: event[k] for k in ('id','name','level','cleared','device','status')}
        return dict(health_info(), user=user, latest=latest)


@app.post('/api/setup')
def setup(account: Account, response: Response):
    with database(True) as connection:
        if connection.execute('SELECT 1 FROM users').fetchone():
            raise HTTPException(409, '已初始化，请刷新页面并登录')
        add_account(connection, account, 'admin')
        audit(connection, account.name, '初始化', '创建首位管理员')
        sign_in(connection, account.name, response)
    return {'ok': True}


@app.post('/api/login')
def login(account: Account, response: Response):
    with database(True) as connection:
        row = connection.execute('SELECT * FROM users WHERE name=? AND name NOT IN (SELECT name FROM disabled)', (account.name,)).fetchone()
        if not row or not secrets.compare_digest(row['digest'], digest(account.password, row['salt'])):
            raise HTTPException(401, '账号或密码不正确')
        sign_in(connection, account.name, response)
    return {'ok': True}


@app.post('/api/logout')
def logout(request: Request, response: Response):
    with database(True) as connection:
        user = current(connection, request)
        connection.execute('DELETE FROM sessions WHERE token=?', (token_hash(request.cookies.get('rail_session', '')),))
        if user['role'] != 'guest':
            audit(connection, user['name'], '退出', '本机工作台')
    response.delete_cookie('rail_session')
    return {'ok': True}


@app.post('/api/users')
def create_user(account: NewUser, request: Request):
    with database(True) as connection:
        actor = current(connection, request, ['admin'])
        add_account(connection, account, account.role)
        audit(connection, actor['name'], '创建账号', account.name + ' · ' + account.role)
    return {'ok': True}



class Input(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, allow_inf_nan=False, extra='forbid')


class Device(Input):
    id: str = Field(pattern=r'^[a-zA-Z0-9_-]{2,32}$')
    name: str = Field(min_length=1, max_length=40)
    line: str = Field(min_length=1, max_length=50)
    track: str = Field(min_length=1, max_length=40)
    ip: str = Field(default='', max_length=45)
    lon: float | None = Field(default=None, ge=-180, le=180)
    lat: float | None = Field(default=None, ge=-90, le=90)
    angle: str = Field(default='', max_length=70)
    enabled: bool = True
    version: int = 0


class Algorithm(Input):
    id: str = Field(pattern=r'^[a-zA-Z0-9_-]{2,32}$')
    name: str = Field(min_length=1, max_length=50)
    engine: Literal['blend', 'zoom', 'both', 'contrast', 'change', 'motion']
    version: str = Field(min_length=1, max_length=20)
    enabled: bool
    edit: bool = False


class Checkpoint(Input):
    rgb: tuple[float, float]
    ir: tuple[float, float]
    east: float
    north: float


class Zone(Input):
    extra_points: list[Checkpoint] = Field(default_factory=list, max_length=2)
    rgb: list[tuple[float, float]] = Field(min_length=4, max_length=4)
    ir: list[tuple[float, float]] = Field(min_length=4, max_length=4)
    rgb_check: tuple[float, float]
    ir_check: tuple[float, float]
    width: float = Field(gt=0, le=500)
    depth: float = Field(gt=0, le=500)
    east: float
    north: float
    limit: float = Field(gt=0, le=10)
    band: float = Field(gt=0, le=10)
    margin: float = Field(gt=0, le=30)
    sync: int = Field(ge=1, le=2000)
    dwell: float = Field(gt=0, le=60)
    notes: str = Field(min_length=1, max_length=300)
    confirmed: Literal[True]
    revision: int
    frame_id: str = Field(max_length=50)


class Packet(Input):
    clock: Literal['浏览器呈现', '浏览器取样'] = '浏览器取样'
    rgb: str = Field(default='', max_length=2400000)
    ir: str = Field(default='', max_length=2400000)
    rgb_ms: float = Field(ge=0)
    ir_ms: float = Field(ge=0)
    source: str = Field(min_length=1, max_length=80)


class Observation(Input):
    point: tuple[float, float]
    kind: Literal['人员', '工具或材料', '未定类占用', '遮挡或断流']
    note: str = Field(min_length=1, max_length=500)
    frame_id: str = Field(max_length=50)
    revision: int


class Action(Input):
    work_seconds: int | None = Field(default=None, ge=1, le=86400)
    action: Literal['领取', '指派', '复核', '补证', '确认清空', '归档']
    version: int
    owner: str = Field(default='', max_length=24)
    result: Literal['', '确认占用', '误报', '无法判断'] = ''
    note: str = Field(default='', max_length=500)


class Truth(Input):
    clip_id: str = Field(default='', max_length=48)
    event_id: str = Field(default='', max_length=50)
    batch: int = 1
    truth: Literal['侵限', '未侵限', '不可判']
    seconds: float = Field(ge=0, le=86400)
    reference: str = Field(min_length=1, max_length=200)
    device: str
    window: float = Field(gt=0, le=60000)


class Score(Input):
    issue: Literal['', '断流', '仅待复核', '程序失效', '未起报', '超出时间窗', '其他'] = ''
    release: float | None = Field(default=None, ge=-86400000, le=86400000)
    truncated: bool = False
    repeats: int = Field(default=0, ge=0, le=100000)
    delay: float | None = Field(default=None, ge=0, le=60000)
    false: int = Field(ge=0, le=100000)


def live_status(device):
    queue = LIVE.get(device['id'])
    return bool(device['enabled'] and queue and 0 <= time.time() - queue[-1]['received'] < endurance.TTL)


def telemetry(device):
    key = device['id']
    online = live_status(device)
    queue = list(LIVE[key]) if online else []
    zone = device['zone']
    offsets = [abs(s['ir_ms'] - s['rgb_ms']) if s['rgb'] and s['ir'] else None for s in queue]
    latest = offsets[-1] if offsets else None
    last = queue[-1] if online else None
    condition = ('已停用' if not device['enabled'] else
                 ('已断流' if device.get('heartbeat') else '等待采集') if not online else
                 '缺少热像' if not last['ir'] else '缺少可见光' if not last['rgb'] else
                 '待核区' if not zone else '时差超限' if latest > zone['sync'] else '配对通过')
    return dict(online=online, armed=online and key in ARMED, baseline=online and key in BASELINES,
                quality=condition, offset=latest, samples=offsets, clock=last['clock'] if last else None,
                passed=sum(v is not None and v <= zone['sync'] for v in offsets) if zone else None,
                age=round(time.time() - last['received'], 1) if last else None)


@app.get('/api/state')
def state(request: Request):
    with LOCK, database() as connection:
        user = current(connection, request)
        admin = user['role'] == 'admin'
        logged = user['role'] != 'guest'
        batches = rows(connection, 'batches') if logged else []
        samples = {row['id']: row for row in rows(connection, 'trials')} if logged else {}
        plan = [{**trial, **samples.get(trial['id'], {})} for trial in research.PLAN]
        devices = rows(connection, 'devices') if logged else []
        zones = rows(connection, 'zones') if logged else []
        for device in devices:
            device['zone'] = next((zone for zone in zones if zone['id'] == device.get('zone_id')), None)
            device.update(telemetry(device))
        data = {'user': user, 'setup': not connection.execute('SELECT 1 FROM users').fetchone(),
                'batch': len(batches) + 1, 'history': [{k: v for k, v in b.items() if k != 'trials'} for b in batches],
                'devices': devices, 'events': rows(connection, 'events') if logged else [],
                'algorithms': rows(connection, 'algorithms'), 'engines': research.ENGINES, 'zones': zones,
                'default': find(connection, 'config', 'default', False) or {'algorithm': 'contrast', 'weight': .5},
                'trials': plan, 'metrics': research.summarize(plan), 'time': stamp(), 'service': health_info()}
        data['recordings'] = [dict(row) for row in connection.execute(
            '''SELECT id,device,source,channel,started,ended,actor,length(body) AS bytes
               FROM recordings ORDER BY started DESC''')] if logged else []
        if admin:
            data['expenses'] = rows(connection, 'expenses')
            data['users'] = [dict(row) for row in connection.execute(
                'SELECT name,role,name NOT IN (SELECT name FROM disabled) AS enabled FROM users ORDER BY rowid')]
            data['audit'] = [dict(row) for row in connection.execute('SELECT * FROM audit ORDER BY id DESC LIMIT 500')]
            space = shutil.disk_usage(DB.parent)
            data['storage'] = {'free': space.free, 'total': space.total, 'db': DB.stat().st_size}
        return data


@app.post('/api/users/{name}/toggle')
def toggle(name: str, request: Request):
    with database(True) as connection:
        actor = current(connection, request, ADMIN)
        if not connection.execute("SELECT 1 FROM users WHERE name=? AND role!='admin'", (name,)).fetchone():
            raise HTTPException(400, '不可停用此账号')
        if connection.execute('DELETE FROM disabled WHERE name=?', (name,)).rowcount:
            action = '启用账号'
        else:
            connection.execute('INSERT INTO disabled VALUES (?)', (name,))
            connection.execute('DELETE FROM sessions WHERE name=?', (name,))
            action = '停用账号'
        audit(connection, actor['name'], action, name)
    return {'ok': True}


@app.post('/api/devices')
def register(device: Device, request: Request):
    if device.ip:
        try:
            ip_address(device.ip)
        except ValueError:
            raise HTTPException(400, '请输入有效的 IP 地址')
    if (device.lon is None) != (device.lat is None):
        raise HTTPException(400, '请同时填写经度和纬度')
    with LOCK, database(True) as connection:
        actor = current(connection, request, ADMIN)
        previous = find(connection, 'devices', device.id, False) or {}
        if previous.get('version', 0) != device.version:
            raise HTTPException(409, '编号重复或设备已更新，请刷新')
        entry = {**previous, **device.model_dump(), 'created': previous.get('created', stamp()),
                 'version': device.version + 1}
        if not entry['enabled'] or any(previous.get(key) != entry[key] for key in ('ip', 'line', 'track', 'angle', 'lon', 'lat')):
            entry['zone_id'] = None
            endurance.finish(connection, device.id, time.time(), '点位设置已变更')
            for cache in (LIVE, FROZEN, BASELINES, ARMED):
                cache.pop(device.id, None)
        save(connection, 'devices', entry)
        audit(connection, actor['name'], '修改终端' if previous else '登记终端', device.id + ' · ' + device.name)
    return {'id': device.id}


@app.post('/api/algorithms')
def register_algorithm(entry: Algorithm, request: Request):
    with database(True) as connection:
        actor = current(connection, request, TECH)
        previous = find(connection, 'algorithms', entry.id, False)
        if bool(previous) != entry.edit:
            raise HTTPException(409, '编号重复或记录已更改')
        if entry.id in research.ENGINES and entry.id != entry.engine:
            raise HTTPException(400, '内置算法不可更换运行入口')
        default = find(connection, 'config', 'default', False)
        if not entry.enabled and entry.id == (default['algorithm'] if default else 'contrast'):
            raise HTTPException(409, '请先更换默认方案')
        save(connection, 'algorithms', entry.model_dump(exclude={'edit'}))
        audit(connection, actor['name'], '配置算法', f'{entry.id} · {entry.version}')
    return {'ok': True}


@app.post('/api/default/{key}')
def set_default(key: str, request: Request, weight: float = .5):
    with database(True) as connection:
        actor = current(connection, request, TECH)
        if not find(connection, 'algorithms', key)['enabled'] or not 0 <= weight <= 1:
            raise HTTPException(400, '算法未启用或权重无效')
        save(connection, 'config', {'id': 'default', 'algorithm': key, 'weight': weight})
        audit(connection, actor['name'], '默认方案', key)
    return {'ok': True}


@app.post('/api/remove/{table}/{key}')
def remove(table: Literal['algorithms', 'devices'], key: str, request: Request):
    with LOCK, database(True) as connection:
        actor = current(connection, request, ADMIN)
        entry = find(connection, table, key)
        if table == 'devices':
            if any(row['device'] == key for row in rows(connection, 'expenses')):
                raise HTTPException(409, '终端存在支出凭据，请保留台账')
            if entry['enabled'] or entry.get('heartbeat') or any(row['device'] == key for row in rows(connection, 'trials')):
                raise HTTPException(409, '仅可删除未使用且已停用的终端，已采集的终端请保留台账')
        else:
            default = find(connection, 'config', 'default', False)
            if key in research.ENGINES or (default and default['algorithm'] == key):
                raise HTTPException(409, '内置算法或当前默认方案不可删除')
        connection.execute(f'DELETE FROM {table} WHERE id=?', (key,))
        audit(connection, actor['name'], '删除登记', table + ' · ' + key)
    return {'ok': True}


def require_frame(device, frame_id=None):
    if not live_status(device):
        raise HTTPException(409, '当前没有新鲜画面，请先连接采集端')
    for frame in reversed(LIVE[device['id']]):
        if not frame_id or frame['id'] == frame_id:
            return frame
    raise HTTPException(409, '所选帧已过期，请重新选取')


@app.post('/api/freeze/{key}')
def freeze(key: str, request: Request):
    with LOCK, database() as connection:
        current(connection, request, TECH)
        frame = require_frame(find(connection, 'devices', key))
        FROZEN[key] = frame
        return frame


@app.post('/api/zones/{key}')
def publish(key: str, zone: Zone, request: Request):
    data = zone.model_dump()
    if zone.band >= min(zone.margin, zone.width / 2, zone.depth / 2):
        raise HTTPException(400, '误差带需小于外围宽度和核心区半边长')
    checks = research.validate_zone(data)
    with LOCK, database(True) as connection:
        actor = current(connection, request, TECH)
        device = find(connection, 'devices', key)
        frame = FROZEN.get(key)
        if not live_status(device) or not frame or frame['id'] != zone.frame_id or time.time() - frame['received'] > 900:
            raise HTTPException(409, '标定帧已过期，请重新采样')
        if not frame['ir'] or not frame['rgb'] or abs(frame['rgb_ms'] - frame['ir_ms']) > zone.sync:
            raise HTTPException(409, '两路图像不齐或时差超限')
        if device['version'] != zone.revision:
            raise HTTPException(409, '点位已变更，请重新采集')
        endurance.finish(connection, key, time.time(), '核区版本已变更')
        device['version'] += 1
        device['zone_id'] = f"{key}-V{device['version']:02}"
        save(connection, 'zones', {**data, 'id': device['zone_id'], 'device': key, 'checks': checks,
                                   'clock': frame['clock'], 'offset': abs(frame['ir_ms'] - frame['rgb_ms']),
                                   'sizes': frame['sizes'],
                                   'created': datetime.now().astimezone().isoformat(timespec='milliseconds'),
                                   'author': actor['name'], 'source': frame['source']})
        save(connection, 'devices', device)
        audit(connection, actor['name'], '核定防护图', device['zone_id'])
        ARMED.pop(key, None)
        BASELINES.pop(key, None)
    return {'id': device['zone_id']}


def pre_roll(key, frame):
    return [s for s in LIVE[key] if 0 <= frame['received'] - s['received'] < 8][-6:]


def store_event(connection, device, zone, frame, point, kind, note, actor, automatic=False, window=None):
    key = device['id']
    location = research.locate(zone, point) if zone else {'area': '未核区'}
    paired = bool(zone and frame['ir'] and frame['rgb'] and abs(frame['rgb_ms'] - frame['ir_ms']) <= zone['sync'])
    level = {'核心区': '核心区告警', '外围区': '外围预警'}.get(location['area'], '待复核')
    if not paired or kind == '遮挡或断流':
        level = '待复核'
    event_id = 'RS-' + datetime.now().strftime('%m%d-') + secrets.token_hex(3).upper()
    history = window or pre_roll(key, frame)
    anchor = next(i for i, s in enumerate(history) if s['id'] == frame['id'])
    for number, sample in enumerate(history):
        connection.execute('INSERT INTO evidence VALUES (?,?,?)', (event_id, number, json.dumps(sample)))
    data = {'id': event_id, 'device': key, 'name': device['name'], 'track': device['track'],
            'line': device['line'], 'level': level, 'kind': kind, 'location': location, 'point': point,
            'created': stamp(), 'first': frame['received'], 'zone': zone['id'] if zone else '',
            'status': '待领取', 'owner': '', 'version': 1, 'result': '', 'cleared': False,
            'origin': '空场差分' if automatic else '人工登记', 'paired': paired,
            'count': len(history), 'anchor': anchor, 'source': frame['source'],
            'log': [{'time':stamp(), 'actor':actor, 'action':'建档', 'note':note}]}
    save(connection, 'events', data)
    audit(connection, actor, '事件建档', event_id + ' · ' + key + ' · ' + level)
    return data


def update_detection(connection, device, frame):
    key = device['id']
    detector = ARMED.get(key)
    if detector is None:
        return
    zone = find(connection, 'zones', device['zone_id'])
    now = frame['received']
    if detector.get('last', now) < now - 3:
        detector.pop('start', None)
    detector['last'] = now
    if not frame['rgb']:
        detector.pop('start', None)
        return
    image = research.decode(frame['rgb'])
    spots = research.candidates(image, research.decode(BASELINES[key]))
    points = [(research.locate(zone, spot)['area'], spot) for spot in spots]
    matched = next(((area, point) for target in ['核心区', '误差带', '外围区']
                    for area, point in points if area == target), None)
    if not matched:
        detector.pop('start', None)
        return
    area, point = matched
    previous = detector.get('point')
    if area != detector.get('area') or (previous and np.linalg.norm(np.subtract(point, previous)) > .12):
        detector['start'] = now
    detector.update(area=area, point=point)
    if now - detector.setdefault('start', now) >= zone['dwell'] and not detector.get('event'):
        record = store_event(connection, device, zone, frame, point, '未定类占用',
                             '可见光持续变化候选，底部中心为估计接触点，需人工核查。', '感知服务', True)
        detector['event'] = record['id']


@app.post('/api/capture/{key}')
def capture(key: str, packet: Packet, request: Request):
    if not packet.rgb and not packet.ir:
        raise HTTPException(400, '请接入至少一个通道')
    with database() as connection:
        current(connection, request, TECH)
    sizes = {}
    for channel in ('rgb', 'ir'):
        image = research.decode(getattr(packet, channel))
        if image is not None:
            sizes[channel] = list(image.shape[:2])
    with LOCK, database(True) as connection:
        current(connection, request, TECH)
        device = find(connection, 'devices', key)
        if not device['enabled']:
            raise HTTPException(409, '终端已停用')
        frame = {**packet.model_dump(), 'id': secrets.token_hex(8), 'received': time.time(), 'sizes': sizes}
        queue = LIVE.setdefault(key, deque(maxlen=16))
        zone = find(connection, 'zones', device.get('zone_id'), False)
        if zone and (zone['source'] != frame['source'] or any(
                size != zone.get('sizes', {}).get(channel, size) for channel, size in sizes.items())):
            raise HTTPException(409, '采集通道与核区版本不符，需在运维端停用再启用并复标')
        if queue and (queue[-1]['source'] != frame['source'] or not live_status(device)
                      or any(queue[-1]['sizes'].get(ch, size) != size for ch, size in sizes.items())):
            queue.clear()
            FROZEN.pop(key, None)
            BASELINES.pop(key, None)
            ARMED.pop(key, None)
        device.update(heartbeat=stamp(), rgb=bool(packet.rgb), ir=bool(packet.ir), source=frame['source'])
        save(connection, 'devices', device)
        queue.append(frame)
        endurance.sample(connection, key, frame)
        for token, pending in list(OBSERVATIONS.items()):
            anchor = pending['frame']
            age = frame['received'] - anchor['received']
            if age > 120:
                del OBSERVATIONS[token]
            elif (token[1] == key and 0 < age < 12 and pending['revision'] == device['version']
                  and pending['remaining'] and anchor['source'] == packet.source):
                pending['window'].append(frame)
                pending['remaining'] -= 1
        for event in rows(connection, 'events'):
            if event['device'] == key and event['zone'] == (device.get('zone_id') or '') and not event['cleared'] and event['count'] <= event['anchor'] + 8 and (
                    0 < frame['received'] - event['first'] < 12 and event['source'] == packet.source):
                connection.execute('INSERT INTO evidence VALUES (?,?,?)',
                                   (event['id'], event['count'], json.dumps(frame)))
                event['count'] += 1
                save(connection, 'events', event)
        update_detection(connection, device, frame)
        device['zone'] = zone
        return {'ok': True, 'status': {**telemetry(device), 'zone_id': device.get('zone_id')}}


@app.get('/api/live/{key}')
def preview(key: str, request: Request):
    with LOCK, database() as connection:
        current(connection, request, ALL)
        device = find(connection, 'devices', key)
        frame = require_frame(device)
        offsets = [round(abs(sample['rgb_ms'] - sample['ir_ms']), 2)
                   if sample['rgb'] and sample['ir'] else None for sample in LIVE[key]]
        return {**frame, 'offsets': offsets, 'armed': key in ARMED,
                'zone': find(connection, 'zones', device.get('zone_id'), False)}


@app.post('/api/observe/{key}')
def observe(key: str, request: Request):
    with LOCK, database() as connection:
        actor = current(connection, request, DUTY + TECH)
        device = find(connection, 'devices', key)
        frame = require_frame(device)
        OBSERVATIONS[(actor['name'], key)] = dict(frame=frame, window=pre_roll(key, frame),
                                                  remaining=8, revision=device['version'])
        return {**frame, 'revision': device['version']}


@app.post('/api/sensor/{key}/{action}')
def sensor(key: str, action: Literal['baseline','arm','stop'], request: Request):
    with LOCK, database(True) as connection:
        user = current(connection, request, TECH)
        device = find(connection, 'devices', key)
        if action == 'stop':
            ARMED.pop(key, None)
        else:
            frame = require_frame(device)
            if not frame['rgb']:
                raise HTTPException(409, '缺少可见光画面')
            if action == 'baseline':
                BASELINES[key] = frame['rgb']
                ARMED.pop(key, None)
            elif key in BASELINES and device.get('zone_id'):
                if any(entry['device'] == key and not entry['cleared'] and entry['origin'] == '空场差分'
                       for entry in rows(connection, 'events')):
                    raise HTTPException(409, '尚有未确认清空的持续占用事件')
                ARMED[key] = {}
            else:
                raise HTTPException(409, '请先核定防护图并采集空场')
        audit(connection, user['name'], {'baseline':'采集空场','arm':'启动占用判定','stop':'暂停占用判定'}[action], key)
    return {'ok': True}


@app.post('/api/process/{key}/{algorithm}')
def process(key: str, algorithm: str, request: Request, weight: float = .5):
    with LOCK, database() as connection:
        current(connection, request, TECH)
        entry = find(connection, 'algorithms', algorithm)
        if not entry['enabled'] or not 0 <= weight <= 1:
            raise HTTPException(400, '算法已停用或权重无效')
        device = find(connection, 'devices', key)
        zone = find(connection, 'zones', device.get('zone_id'), False)
        frame = require_frame(device)
        reference = BASELINES.get(key)
        if entry['engine'] == 'motion':
            reference = LIVE[key][-2]['rgb'] if len(LIVE[key]) > 1 else None
    return research.process(entry['engine'], frame, zone, reference, weight)


@app.post('/api/events/{key}')
def report(key: str, entry: Observation, request: Request):
    with LOCK, database(True) as connection:
        actor = current(connection, request, DUTY + TECH)
        device = find(connection, 'devices', key)
        if entry.revision != device['version'] or any(not 0 <= value <= 1 for value in entry.point):
            raise HTTPException(409, '请刷新后重新确认点位与接触位置')
        pending = OBSERVATIONS.get((actor['name'], key))
        frame = pending and pending['frame']
        if (not frame or frame['id'] != entry.frame_id or time.time() - frame['received'] > 120
                or pending['revision'] != entry.revision or device.get('source') != frame['source']):
            raise HTTPException(409, '标注已过期或已提交，请重新选取')
        zone = find(connection, 'zones', device.get('zone_id'), False)
        if not frame['rgb']:
            raise HTTPException(400, '请在可见光通道标注接触位置')
        record = store_event(connection, device, zone, frame, entry.point, entry.kind, entry.note,
                             actor['name'], window=pending['window'])
        del OBSERVATIONS[(actor['name'], key)]
        return record


@app.get('/api/evidence/{key}/{seq}')
def evidence(key: str, seq: int, request: Request):
    with database() as connection:
        current(connection, request, ALL)
        row = connection.execute('SELECT frame FROM evidence WHERE event=? AND seq=?', (key, seq)).fetchone()
        if not row:
            raise HTTPException(404, '该帧不存在')
        return json.loads(row[0])


@app.post('/api/package/{key}')
def export_package(key: str, request: Request):
    with database() as connection:
        actor = current(connection, request, DUTY + TECH)
        entry = find(connection, 'events', key)
        zone = find(connection, 'zones', entry['zone']) if entry['zone'] else None
        frames = connection.execute('SELECT seq,frame FROM evidence WHERE event=? ORDER BY seq', (key,)).fetchall()
        if [r['seq'] for r in frames] != list(range(entry['count'])):
            raise HTTPException(409, '取样序列不完整，请检查本地记录')
    dest = io.BytesIO()
    digests, index = [], []
    with zipfile.ZipFile(dest, 'w') as package:
        def add(name, data):
            package.writestr(name, data)
            digests.append(hashlib.sha256(data).hexdigest() + '  ' + name)

        for seq, value in frames:
            frame = json.loads(value)
            files = {}
            for channel in ('rgb', 'ir'):
                image = frame.pop(channel)
                if image:
                    files[channel] = f'frames/{seq:03}-{channel}.jpg'
                    add(files[channel], base64.b64decode(image, validate=True))
            index.append(dict(frame, files=files, seq=seq, anchor=seq == entry['anchor']))
        manifest = dict(version=VERSION, exported=stamp(), actor=actor['name'], event=entry,
                        zone=zone, frames=index, note='取样帧快照。连续录像另行导出。')
        add('manifest.json', json.dumps(manifest, ensure_ascii=False, indent=2).encode('utf-8'))
        package.writestr('SHA256SUMS', '\n'.join(digests) + '\n')
    with database(True) as connection:
        current(connection, request, DUTY + TECH)
        audit(connection, actor['name'], '导出事件证据', f"{key} · {len(frames)} 组")
    return Response(dest.getvalue(), media_type='application/zip',
                    headers={'Content-Disposition': f'attachment; filename="{key}.zip"'})


@app.post('/api/actions/{key}')
def transition(key: str, change: Action, request: Request):
    with LOCK, database(True) as connection:
        actor = current(connection, request, DUTY)
        entry = find(connection, 'events', key)
        if change.version != entry['version'] or entry['status'] == '已归档':
            raise HTTPException(409, '事件已更新，请刷新后操作')
        name = actor['name']
        action = change.action
        if change.work_seconds is not None and action not in ('复核', '补证'):
            raise HTTPException(400, '仅复核或补证时可填写本次用时')
        if action == '领取' and not entry['owner']:
            entry.update(owner=name, status='复核中')
        elif action == '指派' and actor['role'] == 'admin':
            if not connection.execute("SELECT 1 FROM users WHERE name=? AND role IN ('admin','reviewer') AND name NOT IN (SELECT name FROM disabled)", (change.owner,)).fetchone():
                raise HTTPException(400, '请选择在用的值守账号')
            entry['owner'] = change.owner
            if entry['status'] == '待领取':
                entry['status'] = '复核中'
        elif action == '归档' and actor['role'] == 'admin' and entry['cleared']:
            entry['status'] = '已归档'
        elif entry['owner'] != name:
            raise HTTPException(403, '请由任务负责人处理')
        elif not change.note:
            raise HTTPException(400, '请填写复核依据或处理说明')
        elif action == '复核' and entry['status'] in ('复核中','待补证') and change.result:
            entry.update(result=change.result, status='待补证' if change.result == '无法判断' else '待清空确认')
        elif action == '补证' and entry['status'] == '待补证':
            entry['status'] = '复核中'
        elif action == '确认清空' and entry['status'] == '待清空确认':
            entry.update(cleared=True, status='待归档')
            detector = ARMED.get(entry['device'])
            if detector and detector.get('event') == key:
                detector.clear()
        else:
            raise HTTPException(409, '操作不符合当前事件状态')
        entry['version'] += 1
        note = ' · '.join(filter(None, [change.owner, change.result, change.note]))
        entry['log'].append({'time': stamp(), 'actor': name, 'action': action, 'note': note,
                             'work_seconds': change.work_seconds})
        save(connection, 'events', entry)
        audit(connection, name, action, key + ' · ' + note)
    return {'ok': True}


@app.post('/api/record/{key}/{clip_id}/{channel}')
async def record(key: str, clip_id: str, channel: Literal['rgb', 'ir'], started: float,
                 ended: float, source: str, request: Request):
    if (not clip_id.isalnum() or len(clip_id) > 48 or not 0 < ended - started < 120
            or not 0 < int(request.headers.get('content-length', 0)) <= 30_000_000):
        raise HTTPException(400, '片段标识、时长或容量异常')
    with database() as connection:
        current(connection, request, TECH)
    payload = await request.body()
    if (not payload.startswith(bytes.fromhex('1a45dfa3')) or b'webm' not in payload[:100]
            or bytes.fromhex('1f43b675') not in payload):
        raise HTTPException(400, '未收到视频数据，请保持采集窗口可见并重新录制')
    with database(True) as connection:
        actor = current(connection, request, TECH)
        device = find(connection, 'devices', key)
        if source != device.get('source'):
            raise HTTPException(409, '采集源已变更')
        previous = connection.execute('SELECT device,source,started FROM recordings WHERE id=?', (clip_id,)).fetchone()
        if previous and tuple(previous) != (key, source, started):
            raise HTTPException(409, '片段标识重复')
        try:
            connection.execute('INSERT INTO recordings VALUES (?,?,?,?,?,?,?,?)',
                               (clip_id, key, source, channel, started, ended, actor['name'], payload))
        except sqlite3.IntegrityError:
            raise HTTPException(409, '该通道录像已归档')
        audit(connection, actor['name'], '保存现场录像', f'{key} · {clip_id} / {channel}')
    return {'ok': True}


@app.get('/api/record/{clip_id}/{channel}')
def video(clip_id: str, channel: Literal['rgb', 'ir'], request: Request):
    with database() as connection:
        current(connection, request, ALL)
        row = connection.execute('SELECT body FROM recordings WHERE id=? AND channel=?',
                                 (clip_id, channel)).fetchone()
        if not row:
            raise HTTPException(404, '录像不存在')
        return Response(row[0], media_type='video/webm')


class Expense(Input):
    device: str
    day: date
    category: Literal['设备', '维护']
    amount: Decimal = Field(gt=0, max_digits=10, decimal_places=2)
    reference: str = Field(min_length=1, max_length=80)
    detail: str = Field(min_length=1, max_length=200)


class Cancellation(Input):
    reason: str = Field(min_length=1, max_length=200)


@app.post('/api/expenses')
def expense(data: Expense, request: Request):
    with database(True) as connection:
        actor = current(connection, request, ADMIN)
        device = find(connection, 'devices', data.device)
        if data.day > date.today():
            raise HTTPException(400, '支出日期不能晚于今天')
        if any(e['reference'] == data.reference and not e.get('void') for e in rows(connection, 'expenses')):
            raise HTTPException(409, '凭据行号已登记，同一凭据多项支出请区分行号')
        key = secrets.token_hex(8)
        entry = dict(id=key, device=device['id'], name=device['name'], actor=actor['name'], created=stamp(),
                     day=data.day.isoformat(), category=data.category, cents=int(data.amount * 100),
                     reference=data.reference, detail=data.detail)
        save(connection, 'expenses', entry)
        audit(connection, actor['name'], '登记支出', key + ' · ' + data.device)
    return {'id': key}


@app.post('/api/expenses/{key}/void')
def void_expense(key: str, data: Cancellation, request: Request):
    with database(True) as connection:
        actor = current(connection, request, ADMIN)
        entry = find(connection, 'expenses', key)
        if entry.get('void'):
            raise HTTPException(409, '此记录已经作废')
        entry['void'] = dict(actor=actor['name'], time=stamp(), reason=data.reason)
        save(connection, 'expenses', entry)
        audit(connection, actor['name'], '作废支出', key)
    return {'ok': True}


class Run(Input):
    device: str
    zone: str
    label: str = Field(min_length=1, max_length=60)


@app.post('/api/runs')
def start_run(data: Run, request: Request):
    with LOCK, database(True) as connection:
        actor = current(connection, request, TECH)
        device = find(connection, 'devices', data.device)
        if data.zone != device.get('zone_id'):
            raise HTTPException(409, '请刷新并重新确认防护图')
        zone = find(connection, 'zones', data.zone)
        frame = require_frame(device)
        key = endurance.start(connection, data.device, zone, data.label, actor['name'], frame, time.time())
        audit(connection, actor['name'], '开始连续观测', f'{data.label} · {data.zone} · {key}')
    return {'id': key}


@app.post('/api/runs/{key}/finish')
def close_run(key: str, request: Request):
    with database(True) as connection:
        actor = current(connection, request, TECH)
        row = connection.execute('SELECT * FROM runs WHERE id=? AND stopped IS NULL', (key,)).fetchone()
        if not row:
            raise HTTPException(409, '记录不存在或已结束')
        endurance.finish(connection, row['device'], time.time(), actor['name'] + ' 手动结束')
        audit(connection, actor['name'], '结束连续观测', key)
    return {'ok': True}


@app.get('/api/runs')
def list_runs(request: Request, device: str, latest_detail: bool = False):
    with database() as connection:
        current(connection, request, ALL)
        now = time.time()
        records = connection.execute('SELECT * FROM runs WHERE device=? ORDER BY started DESC', (device,))
        return [endurance.report(connection, row, now, latest_detail and i == 0) for i, row in enumerate(records)]


@app.get('/api/runs/{key}')
def run_details(key: str, request: Request):
    with database() as connection:
        current(connection, request, ALL)
        row = connection.execute('SELECT * FROM runs WHERE id=?', (key,)).fetchone()
        if not row:
            raise HTTPException(404, '找不到连续观测记录')
        return endurance.report(connection, row, time.time(), detail=True)


def require_batch(connection, number):
    if connection.execute('SELECT COUNT(*) FROM batches').fetchone()[0] + 1 != number:
        raise HTTPException(409, '批次已切换，请刷新后核对')


@app.post('/api/batches/{number}')
def archive_batch(number: int, request: Request, count: int):
    with database(True) as connection:
        actor = current(connection, request, ADMIN)
        require_batch(connection, number)
        records = rows(connection, 'trials')
        if not records or len(records) != count or any(
                not t.get('scores') and t['truth'] != '不可判' for t in records):
            raise HTTPException(409, '请刷新并完成所有已冻结试次的三路计分，再封存批次')
        save(connection, 'batches', {'id': str(number), 'count': count, 'trials': records,
                                     'archived': stamp(), 'author': actor['name']})
        connection.execute('DELETE FROM trials')
        audit(connection, actor['name'], '封存试验批次', f'第 {number} 批 · {count} 次')
    return {'batch': number + 1}


@app.get('/api/batches/{number}')
def batch_results(number: int, request: Request):
    with database() as connection:
        current(connection, request, ALL)
        batch = find(connection, 'batches', str(number))
    samples = {row['id']: row for row in batch['trials']}
    plan = [{**trial, **samples.get(trial['id'], {})} for trial in research.PLAN]
    return {'batch': number, 'trials': plan, 'metrics': research.summarize(plan)}


@app.post('/api/truth/{key}')
def truth(key: str, data: Truth, request: Request):
    with database(True) as connection:
        actor = current(connection, request, TECH)
        require_batch(connection, data.batch)
        device = find(connection, 'devices', data.device)
        if key not in [trial['id'] for trial in research.PLAN] or find(connection, 'trials', key, False):
            raise HTTPException(409, '该试次不存在或已冻结')
        if not device.get('zone_id'):
            raise HTTPException(409, '先核定该点位的防护图')
        event = find(connection, 'events', data.event_id) if data.event_id else None
        if event and (event['device'] != data.device or event['zone'] != device['zone_id']):
            raise HTTPException(409, '事件和本次试验的点位或防护图不同')
        if data.clip_id:
            zone = find(connection, 'zones', device['zone_id'])
            clips = connection.execute('SELECT device,source,started,ended FROM recordings WHERE id=?',
                                       (data.clip_id,)).fetchall()
            if not clips or any(c['device'] != data.device or c['source'] != zone['source'] or
                                c['started'] < datetime.fromisoformat(zone['created']).timestamp() for c in clips):
                raise HTTPException(409, '请选择核区后由同一设备、同一采集源录制的原片')
            if event and not any(c['started'] <= event['first'] <= c['ended'] for c in clips):
                raise HTTPException(409, '原片未覆盖建档取样时刻，请核对关联')
        batch = rows(connection, 'trials')
        if any(t['zone'] != device['zone_id'] or t['window'] != data.window for t in batch):
            raise HTTPException(409, '本批次已锁定点位、防护图与匹配时间窗，不能混入其他条件')
        entry = {**data.model_dump(), 'id': key, 'zone': device['zone_id'], 'author': actor['name'], 'created': stamp()}
        save(connection, 'trials', entry)
        audit(connection, actor['name'], '冻结试次真值', f'第 {data.batch} 批 · {key}')
    return {'ok': True}


@app.post('/api/scores/{key}')
def scores(key: str, values: dict[str, Score], request: Request, batch: int = 1):
    with database(True) as connection:
        actor = current(connection, request, TECH)
        require_batch(connection, batch)
        entry = find(connection, 'trials', key)
        if entry.get('scores') or entry['truth'] == '不可判' or set(values) != set(research.MODES):
            raise HTTPException(409, '不可计分或缺少同场对照方法')
        if any(score.delay is not None and (entry['truth'] != '侵限' or score.delay > entry['window'])
               for score in values.values()):
            raise HTTPException(400, '仅在侵限且匹配时间窗内填写首告时延')
        if any(s.issue and (s.delay is not None or entry['truth'] != '侵限') for s in values.values()):
            raise HTTPException(400, '仅在真值为侵限且未命中时填写漏报原因')
        if any((s.release is not None and s.truncated) or
               (s.delay is None and (s.release is not None or s.truncated or s.repeats))
               for s in values.values()):
            raise HTTPException(400, '仅命中项可登记解除偏差、截断或重复起报。截断时请留空解除偏差')
        entry['scores'] = {mode: score.model_dump() for mode, score in values.items()}
        entry['scored_at'] = stamp()
        entry['scorer'] = actor['name']
        save(connection, 'trials', entry)
        audit(connection, actor['name'], '登记三路对照', f'第 {batch} 批 · {key}')
    return {'ok': True}


if __name__ == '__main__':
    import sys
    import webbrowser
    from threading import Timer

    port = int(os.environ.get('RAIL_PORT', 8765))
    if '--open' in sys.argv:
        Timer(1.2, webbrowser.open, args=(f'http://127.0.0.1:{port}/',)).start()
    if '--background' in sys.argv:
        from threading import Thread
        server = uvicorn.Server(uvicorn.Config(app, host='127.0.0.1', port=port, access_log=False))
        STOP.unlink(missing_ok=True)

        def wait_for_stop():
            while not server.should_exit:
                if STOP.exists():
                    server.should_exit = True
                    return
                time.sleep(.35)

        Thread(target=wait_for_stop, daemon=True).start()
        server.run()
    else:
        uvicorn.run(app, host='127.0.0.1', port=port, access_log=False)
