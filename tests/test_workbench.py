"""Run from the project root with python -m unittest discover -s tests -v."""
import hashlib
import http.client
import io
import json
import os
from pathlib import Path
import secrets
import socket
import subprocess
import sys
import tempfile
import time
import unittest
import zipfile

import numpy as np

import research


def calibration():
    corners = [[.2, .1], [.8, .1], [.8, .9], [.2, .9]]
    return dict(rgb=corners, ir=corners, width=4, depth=10, east=2, north=2,
                rgb_check=[.5, .74], ir_check=[.5, .74], limit=.05, sync=30, band=.2,
                margin=1, dwell=1, notes='test', confirmed=True, revision=1,
                extra_points=[dict(rgb=[.5, y], ir=[.5, y], east=2, north=n)
                              for y, n in [(.5, 5), (.26, 8)]])


class MeasurementTests(unittest.TestCase):
    def test_single_and_three_points(self):
        zone = calibration()
        for n in (3, 1):
            result = research.validate_zone(zone)
            self.assertEqual(result['ir']['plane'], 0)
            self.assertEqual(len(result['rgb']['points']), n)
            zone.pop('extra_points', None)

    def test_far_error_and_duplicate_rejected(self):
        for wrong in ([.2, .1], [.53, .26], [.5, .5]):
            zone = calibration()
            zone['extra_points'][1]['ir'] = wrong
            with self.assertRaises(research.HTTPException):
                research.validate_zone(zone)

    def test_boundary_regions(self):
        for x, region in [(.5, '核心区'), (.2, '误差带'), (.1, '外围区'), (0, '区外')]:
            self.assertEqual(research.locate(calibration(), [x, .5])['area'], region)

    def test_empty_denominators(self):
        for row in research.summarize(research.PLAN):
            for key in ('interval', 'rate', 'release', 'median', 'p95'):
                self.assertIsNone(row[key])

    def test_faults_and_negatives(self):
        records = [dict(truth=t, light='真实弱光', seconds=sec,
                        scores={m: dict(delay=d, false=f, release=r, truncated=c) for m in research.MODES})
                   for t, sec, d, f, r, c in [
                       ('侵限', 0, None, 0, None, False), ('侵限', 100, 0, 0, -80, False),
                       ('未侵限', 100, None, 3, None, False), ('未侵限', 100, None, 0, None, False),
                       ('不可判', 300, None, 0, None, False), ('侵限', 60, 40, 0, None, True)]]
        overall, normal, low = research.summarize(records)[::3]
        self.assertEqual(normal['eligible'], 0)
        for row in (overall, low):
            self.assertEqual((row['hits'], row['positives'], row['median']), (2, 3, 20))
            self.assertEqual((row['negative_fp'], row['negatives'], row['rate']), (1, 2, 30))
            self.assertEqual((row['early'], row['release'], row['truncated']), (1, -80, 1))


class WorkbenchTests(unittest.TestCase):
    """Isolated HTTP server. Does not import server.py or open the real database."""
    @classmethod
    def setUpClass(cls):
        tmp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(tmp.cleanup)
        with socket.socket() as sock:
            sock.bind(('127.0.0.1', 0))
            cls.port = sock.getsockname()[1]
        root = Path(__file__).resolve().parents[1]
        env = dict(os.environ, RAIL_DB=str(Path(tmp.name) / 'test.sqlite3'), RAIL_PORT=str(cls.port))
        cls.server = subprocess.Popen([sys.executable, '-X', 'utf8', 'server.py', '--background'],
                                      env=env, cwd=root)
        cls.addClassCleanup(cls.shutdown, root)
        for _ in range(60):
            if cls.server.poll() is not None:
                raise RuntimeError('Test server failed to start')
            try:
                with socket.create_connection(('127.0.0.1', cls.port), timeout=.1):
                    return
            except OSError:
                time.sleep(.1)
        raise RuntimeError('Test server did not become ready')

    @classmethod
    def shutdown(cls, root):
        stop = root / f'.stop-{cls.port}'
        if cls.server.poll() is None:
            stop.touch()
            try:
                cls.server.wait(timeout=8)
            except subprocess.TimeoutExpired:
                cls.server.terminate()
                cls.server.wait(timeout=4)
            finally:
                stop.unlink(missing_ok=True)

    def request(self, path, body=None, code=200, anonymous=False):
        connection = http.client.HTTPConnection('127.0.0.1', self.port, timeout=8)
        headers = {'Origin': f'http://127.0.0.1:{self.port}', 'X-Rail-Client': 'workbench',
                   'Content-Type': 'application/json'}
        if not anonymous:
            headers['Cookie'] = self.cookie
        try:
            connection.request('GET' if body is None else 'POST', '/api/' + path,
                               json.dumps(body) if body is not None else None, headers)
            response = connection.getresponse()
            payload = response.read()
            self.assertEqual(response.status, code, payload[:250])
            if response.getheader('Set-Cookie'):
                self.cookie = response.getheader('Set-Cookie').split(';')[0]
            return payload if payload.startswith(b'PK') else json.loads(payload)
        finally:
            connection.close()

    def setUp(self):
        self.cookie = ''
        self.site = secrets.token_hex(4)
        credentials = {'name': 'tester', 'password': self.password}
        self.request('setup' if self.request('state')['setup'] else 'login', credentials)
        self.request('devices', dict(id=self.site, name=self.site, line='line', track='track'))
        self.image = research.encode(np.zeros((72, 96, 3), dtype=np.uint8))
        self.send()
        frozen = self.request('freeze/' + self.site, {})
        self.request('zones/' + self.site, dict(calibration(), frame_id=frozen['id']))

    password = secrets.token_urlsafe(24)

    def send(self, **extra):
        packet = dict(rgb=self.image, ir=self.image, rgb_ms=1000, ir_ms=1010, source=self.site)
        self.request('capture/' + self.site, {**packet, **extra})

    def test_diagnostics(self):
        self.assertEqual(self.request('health')['service'], 'rail-sentinel')
        self.assertEqual(self.request('state', anonymous=True)['devices'], [])
        self.send(ir='')
        self.assertEqual(self.request('state')['devices'][0]['quality'], '缺少热像')
        self.send(ir_ms=1050)
        device = self.request('state')['devices'][0]
        self.assertEqual((device['quality'], device['passed'], len(device['samples'])), ('时差超限', 1, 3))
        self.send(ir_ms=1030)
        self.assertEqual(self.request('state')['devices'][0]['quality'], '配对通过')

    def test_evidence_and_transitions(self):
        frame = self.request('observe/' + self.site, {})
        args = dict(point=[.5, .5], kind='人员', note='check', frame_id=frame['id'], revision=frame['revision'])
        event = self.request('events/' + self.site, args)
        self.request('events/' + self.site, args, 409)
        self.send()
        key = event['id']
        self.request('package/' + key, {}, 403, anonymous=True)
        self.request('actions/' + key, dict(action='领取', version=1))
        self.request('actions/' + key, dict(action='领取', version=1), 409)
        self.request('actions/' + key, dict(action='复核', result='确认占用', note='checked', version=2))
        self.request('actions/' + key, dict(action='确认清空', note='checked', version=3))
        self.request('actions/' + key, dict(action='归档', version=4))
        with zipfile.ZipFile(io.BytesIO(self.request('package/' + key, {}))) as bundle:
            files = set(bundle.namelist()) - {'SHA256SUMS'}
            for line in bundle.read('SHA256SUMS').decode().splitlines():
                digest, name = line.split('  ')
                files.remove(name)
                self.assertEqual(hashlib.sha256(bundle.read(name)).hexdigest(), digest)
            self.assertFalse(files)
            report = json.loads(bundle.read('manifest.json'))
            self.assertEqual(report['event']['status'], '已归档')
            self.assertEqual(report['event']['zone'], report['zone']['id'])
            self.assertEqual(len(report['frames']), 2)
            self.assertTrue(report['frames'][0]['anchor'])

    def test_frozen_batch(self):
        truth = dict(device=self.site, truth='侵限', reference='test', window=200, seconds=60)
        self.request('truth/T11', truth)
        self.request('truth/T12', dict(truth, window=201), 409)
        self.request('batches/1?count=1', {}, 409)
        score = {m: dict(delay=100, false=0, release=-25) for m in research.MODES}
        self.request('scores/T11', {**score, '热像': dict(score['热像'], truncated=True)}, 400)
        self.request('scores/T11', score)
        self.request('scores/T11', score, 409)
        self.request('batches/1?count=1', {})
        self.request('truth/T11', truth, 409)
        self.request('batches/1', code=403, anonymous=True)
        self.assertEqual(self.request('batches/1')['metrics'][0]['release'], -25)
        self.assertEqual(self.request('state')['metrics'][0]['eligible'], 0)
