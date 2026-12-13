"""Long-run quality accounting. Persist transitions and the latest heartbeat, never video."""
import secrets

from fastapi import HTTPException

TTL = 6
STATES = ('通过', '超限', '单路', '断流')


def initialize(db):
    db.execute('''CREATE TABLE IF NOT EXISTS runs (
        id TEXT PRIMARY KEY, device TEXT, zone TEXT, label TEXT, actor TEXT, started REAL,
        last REAL, samples INTEGER, sync INTEGER, stopped REAL, reason TEXT)''')
    db.execute('CREATE UNIQUE INDEX IF NOT EXISTS one_run ON runs(device) WHERE stopped IS NULL')
    db.execute('''CREATE TABLE IF NOT EXISTS run_changes (
        run TEXT, at REAL, state TEXT, PRIMARY KEY(run,at))''')


def active(db, device):
    return db.execute('SELECT * FROM runs WHERE device=? AND stopped IS NULL', (device,)).fetchone()


def quality(frame, limit):
    if not frame['rgb'] or not frame['ir']:
        return '单路'
    return '通过' if abs(frame['rgb_ms'] - frame['ir_ms']) <= limit else '超限'


def start(db, device, zone, label, actor, frame, now):
    if active(db, device):
        raise HTTPException(409, '此点位已有连续观测，请先结束原记录')
    if not zone or frame['source'] != zone['source'] or not 0 <= now - frame['received'] < TTL:
        raise HTTPException(409, '请核定双光区域并保持采集')
    key = secrets.token_hex(8)
    db.execute('INSERT INTO runs VALUES (?,?,?,?,?,?,?,?,?,NULL,NULL)',
               (key, device, zone['id'], label, actor, now, frame['received'], 1, zone['sync']))
    db.execute('INSERT INTO run_changes VALUES (?,?,?)', (key, now, quality(frame, zone['sync'])))
    return key


def sample(db, device, frame):
    run = active(db, device)
    if not run:
        return
    key, now = run['id'], frame['received']
    if now <= max(run['started'], run['last']):
        return
    old = db.execute('SELECT state FROM run_changes WHERE run=? ORDER BY at DESC LIMIT 1', (key,)).fetchone()[0]
    state = quality(frame, run['sync'])
    if now > run['last'] + TTL:
        db.execute('INSERT INTO run_changes VALUES (?,?,?)', (key, run['last'] + TTL, '断流'))
        old = '断流'
    if state != old:
        db.execute('INSERT INTO run_changes VALUES (?,?,?)', (key, now, state))
    db.execute('UPDATE runs SET last=?,samples=samples+1 WHERE id=?', (now, key))


def finish(db, device, now, reason):
    db.execute('''UPDATE runs SET stopped=max(?,started,last), reason=?
                  WHERE device=? AND stopped IS NULL''', (now, reason, device))


def report(db, row, now, detail=False):
    end = row['stopped'] if row['stopped'] is not None else max(now, row['started'], row['last'])
    changes = [tuple(r) for r in db.execute('SELECT at,state FROM run_changes WHERE run=? ORDER BY at', (row['id'],))]
    if end > row['last'] + TTL:
        changes.append((row['last'] + TTL, '断流'))
    elapsed = end - row['started']
    seconds = dict.fromkeys(STATES, 0.)
    intervals = []
    for i, (t, state) in enumerate(changes):
        until = changes[i + 1][0] if i + 1 < len(changes) else end
        seconds[state] += until - t
        if detail:
            intervals.append(dict(start=t, end=until, state=state, seconds=until-t))
    return dict(row, elapsed=elapsed, seconds=seconds, current=changes[-1][1],
                ratio=seconds['通过']/elapsed if elapsed else None, intervals=intervals,
                gaps=sum(state == '断流' for _, state in changes))
