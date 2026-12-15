"""Capture the local UI at two viewport sizes. No browser profile or driver needed."""
import argparse
import errno
import hashlib
import json
import os
from pathlib import Path
import secrets
import shutil
import subprocess
import tempfile
import threading
import time
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer

from serve import Handler


PROBE = Path(__file__).with_name("check-ui.js")
NAVIGATION = PROBE.with_name("check-decks.js")
SCENES = ("opening", "build", "crew", "lab")
WIDTH, HEIGHT = 1846, 900


def page(scene, endpoint):
    game = "/elements.html" if scene == "lab" else "/"
    extra = NAVIGATION.read_text(encoding="utf-8") if scene == "navigation" else ""
    return f"""<!doctype html><title>Spacefortress · UI check</title>
<style>
  body{{margin:0;background:#383e51;display:flex;gap:16px}}
  iframe{{border:0;flex:none}}
</style>
<body data-scene="{scene}" data-report="{endpoint}">
<iframe width="1440" height="900" src="{game}" title="Desktop"></iframe>
<iframe width="390" height="844" src="{game}" title="Compact"></iframe>
<script>{extra}
{PROBE.read_text(encoding="utf-8")}</script>
<img hidden alt="" src="{endpoint}/ready.svg">""".encode()


class Preview(Handler):
    # Extra routes exist only in the short-lived test process. Keep the normal
    # game allowlist, and accept one small local JSON report per scene.
    def log_message(self, *_args):
        pass

    def do_GET(self):
        if self.path == self.server.route + "/ready.svg":
            # Keep the parent load pending until the two real frames have painted
            # and reported. Bound the wait so failures also yield a screenshot.
            self.server.ready.wait(timeout=35 if self.server.navigation else 20)
            body = b'<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>'
            mime = "image/svg+xml"
        elif self.path == self.server.route:
            body, mime = self.server.page, "text/html; charset=utf-8"
        else:
            return super().do_GET()
        self.send_response(200)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        if (self.path != self.server.route or
                self.headers.get("Origin") != self.server.origin or
                self.headers.get_content_type() != "application/json"):
            return self.send_error(403)
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= 32768:
                raise ValueError()
            reports = json.loads(self.rfile.read(size))
            if (not isinstance(reports, list) or len(reports) != 2 or
                    any(not isinstance(view, dict) or type(view.get("ok")) is not bool
                        for view in reports)):
                raise ValueError()
            self.server.results = reports
            self.server.ready.set()
        except ValueError:
            return self.send_error(400)
        self.send_response(204)
        self.end_headers()


def cleanup_profile(profile):
    # A Chrome helper can still be finishing a write to Default after Chrome
    # exits. Never let cleanup replace a capture failure or discard a report.
    for delay in (0, 0.15, 0.45, 1.0):
        time.sleep(delay)
        try:
            shutil.rmtree(profile)
            return
        except OSError as error:
            if not profile.exists():
                return
            problem = error
            if error.errno not in (errno.ENOTEMPTY, errno.ENOENT, errno.EBUSY):
                break
    print(f"Temporary profile cleanup warning for {profile}: {problem}", flush=True)


def capture(server, folder, scene, browser):
    server.navigation = scene == "navigation"
    server.ready = threading.Event()
    server.results = None
    server.route = "/" + secrets.token_hex(16)
    server.page = page(scene, server.route)
    if not browser:
        conn = HTTPConnection(*server.server_address, timeout=4)
        conn.request("GET", server.route)
        response = conn.getresponse()
        assert response.status == 200 and response.read() == server.page
        conn.close()
        return
    shot = folder / (scene + ".png")
    profile = Path(tempfile.mkdtemp(prefix="spacefortress-ui-"))
    errors = []
    try:
        command = [
            browser, "--headless", "--no-first-run", "--no-default-browser-check",
            "--disable-background-networking", "--disable-sync",
            f"--user-data-dir={profile}/profile",
            f"--window-size={WIDTH},{HEIGHT}", "--force-device-scale-factor=1",
            "--timeout=40000" if server.navigation else "--timeout=25000", "--screenshot=" + str(shot),
            server.origin + server.route,
        ]
        env = dict(os.environ, XDG_CONFIG_HOME=str(profile / "config"), XDG_CACHE_HOME=str(profile / "cache"))
        with (folder / (scene + ".log")).open("wb") as log:
            try:
                timeout = 55 if server.navigation else 40
                done = subprocess.run(command, env=env, stdout=log, stderr=log, timeout=timeout)
                if done.returncode:
                    errors.append(f"Chrome exited with status {done.returncode}")
            except subprocess.TimeoutExpired:
                errors.append(f"Chrome timed out after {timeout} seconds")
            except OSError as error:
                errors.append(f"Could not start Chrome: {error}")
        reports = server.results
        if not reports:
            errors.append("No browser report received")
        has_image = shot.is_file() and shot.stat().st_size > 0
        if not has_image:
            errors.append("No screenshot saved")
        data = {"screenshot": shot.name if has_image else None,
                "sha256": hashlib.sha256(shot.read_bytes()).hexdigest() if has_image else None,
                "views": reports, "errors": errors,
                "ok": not errors and all(v["ok"] for v in reports)}
        # Save what arrived before removing the disposable profile.
        (folder / (scene + ".json")).write_text(json.dumps(data, indent=2))
        return data
    finally:
        server.ready.set()
        cleanup_profile(profile)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--preflight", action="store_true", help="check the local test pages only")
    parser.add_argument("--navigation", action="store_true", help="check map input, two floors, frame intervals and the thermal chart controls")
    options = parser.parse_args()
    browser = shutil.which("google-chrome") or shutil.which("chromium")
    if not options.preflight and not browser:
        parser.error("Google Chrome or Chromium is required")
    folder = None
    if not options.preflight:
        prefix = "spacefortress-navigation-" if options.navigation else "spacefortress-screens-"
        folder = Path(tempfile.mkdtemp(prefix=prefix))
        print("Local results:", folder, flush=True)
    report = {}
    with ThreadingHTTPServer(("127.0.0.1", 0), Preview) as server:
        server.origin = "http://127.0.0.1:" + str(server.server_port)
        worker = threading.Thread(target=server.serve_forever, daemon=True)
        worker.start()
        try:
            for scene in (("navigation", "cycling") if options.navigation else SCENES):
                print(f"Checking {scene}...", flush=True)
                data = capture(server, folder, scene, None if options.preflight else browser)
                if data is not None:
                    report[scene] = data
                    (folder / "results.json").write_text(json.dumps(report, indent=2))
                    print(scene, "OK" if data["ok"] else "review needed", flush=True)
                    for view in data["views"]:
                        for issue in view.get("failures", []):
                            print(f"  {view.get('width')}px · {issue}", flush=True)
                    if data["errors"]:
                        print("; ".join(data["errors"]), f"See {scene}.log", flush=True)
                    if not data["views"] and not data["screenshot"]:
                        raise SystemExit("Capture stopped. The first browser error is in results.json.")
        except (OSError, RuntimeError, subprocess.TimeoutExpired) as exc:
            raise SystemExit(str(exc)) from exc
        finally:
            server.shutdown()
            worker.join()
    if options.preflight:
        print("Test pages ready. Preflight does not start Chrome.")
    else:
        print("Finished. The screenshots and results are saved locally.")
        if not all(row["ok"] for row in report.values()):
            raise SystemExit(1)


if __name__ == "__main__":
    main()
