"""Exercise the browser checker's error paths without launching a browser."""
import contextlib
import errno
from http.client import HTTPConnection
import io
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
import unittest
from unittest.mock import patch

with patch.object(sys, 'path', [str(Path(__file__).resolve().parents[1] / 'tools'), *sys.path]):
    import check_ui as qa


class BrowserCheck(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = Path(temp.name)
        server = self.server = qa.ThreadingHTTPServer(('127.0.0.1', 0), qa.Preview)
        server.origin = 'http://127.0.0.1:' + str(server.server_port)
        thread = threading.Thread(target=server.serve_forever, args=(0.02,), daemon=True)
        thread.start()
        self.addCleanup(server.server_close)
        self.addCleanup(thread.join)
        self.addCleanup(server.shutdown)

    def test_navigation_fixture_is_only_in_the_dedicated_check_page(self):
        server = self.server
        qa.capture(server, None, 'navigation', None)
        fixture = b'async function makeDeckFixture()'
        self.assertIn(fixture, server.page)
        self.assertIn(b'await checkDeckNavigation(context)', server.page)
        self.assertEqual(server.page.count(b'<iframe '), 2)
        for path in ('/', '/tools/check-decks.js', '/src/map-input.js'):
            conn = HTTPConnection(*server.server_address, timeout=2)
            conn.request('GET', path)
            response = conn.getresponse()
            self.assertEqual(response.status, 404 if path.startswith('/tools/') else 200)
            self.assertNotIn(fixture, response.read())
            conn.close()
        for scene in qa.SCENES:
            self.assertNotIn(fixture, qa.page(scene, '/check'))

    def test_cleanup_race_does_not_lose_capture(self):
        reports = [{'ok': True, 'width': 1440}, {'ok': True, 'width': 390}]
        def browser(command, **kwargs):
            server = self.server
            wait = HTTPConnection(*server.server_address, timeout=2)
            wait.request('GET', server.route + '/ready.svg')
            conn = HTTPConnection(*server.server_address, timeout=2)
            conn.request('POST', server.route, json.dumps(reports),
                         {'Origin':server.origin, 'Content-Type':'application/json'})
            self.assertEqual(conn.getresponse().status, 204)
            conn.close()
            self.assertTrue(server.ready.is_set())
            self.assertEqual(wait.getresponse().status, 200)
            wait.close()
            (self.folder / 'opening.png').write_bytes(b'fixture')
            return subprocess.CompletedProcess(command, 0)

        remove = qa.shutil.rmtree
        attempts = []
        def simulate_late_write(path):
            attempts.append(path)
            self.assertTrue((self.folder / 'opening.json').exists())
            if len(attempts) == 1:
                raise OSError(errno.ENOTEMPTY, 'Directory not empty', 'Default')
            remove(path)

        with patch.object(qa.subprocess, 'run', browser), patch.object(qa.shutil, 'rmtree', simulate_late_write):
            result = qa.capture(self.server, self.folder, 'opening', 'test-chrome')
        self.assertTrue(result['ok'])
        self.assertEqual(result['views'], reports)
        self.assertEqual(len(attempts), 2)
        self.assertFalse(attempts[0].exists())

    def test_persistent_cleanup_error_does_not_mask_timeout(self):
        profile = self.folder / 'temporary'
        profile.mkdir()
        diagnostic = io.StringIO()
        with (
            patch.object(qa.tempfile, 'mkdtemp', return_value=str(profile)),
            patch.object(qa.subprocess, 'run', side_effect=subprocess.TimeoutExpired('test-chrome', 40)),
            patch.object(qa.shutil, 'rmtree', side_effect=OSError(errno.ENOTEMPTY, 'Directory not empty', 'Default')),
            patch.object(qa.time, 'sleep'), contextlib.redirect_stdout(diagnostic),
        ):
            result = qa.capture(self.server, self.folder, 'opening', 'test-chrome')
        self.assertFalse(result['ok'])
        self.assertIn('timed out', result['errors'][0])
        self.assertIn('cleanup warning', diagnostic.getvalue())
        self.assertEqual(json.loads((self.folder / 'opening.json').read_text()), result)
