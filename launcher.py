"""One local server for all three Windows shortcuts. No shell or OS startup tasks."""
import argparse
import http.client
import json
import os
import socket
from pathlib import Path
import subprocess
import sys
import time
import webbrowser

BASE = Path(__file__).resolve().parent
VERSION = "1.2.0"
PORT = int(os.environ.get("RAIL_PORT", 8765))
URL = f"http://127.0.0.1:{PORT}"
LOG = BASE / "launcher.log"
STOP = BASE / f".stop-{PORT}"


def probe():
    # An unused loopback port can take several seconds to refuse a connection on Windows.
    with socket.socket() as test:
        try:
            test.bind(("127.0.0.1", PORT))
            return False
        except OSError:
            pass
    connection = http.client.HTTPConnection("127.0.0.1", PORT, timeout=4)
    try:
        connection.request("GET", "/api/health")
        response = connection.getresponse()
        data = json.loads(response.read(2048)) if response.status == 200 else {}
        if data.get("service") == "rail-sentinel" and data.get("version") == VERSION:
            return True
    except (ConnectionRefusedError, ConnectionResetError, http.client.RemoteDisconnected):
        return False
    except (OSError, ValueError, http.client.HTTPException, AttributeError):
        pass
    finally:
        connection.close()
    raise RuntimeError(f"端口 {PORT} 已占用或服务版本不匹配。请先关闭旧版，或设置其他 RAIL_PORT。")


def start():
    if probe():
        return
    flags = subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0
    with LOG.open("ab") as log:
        child = subprocess.Popen([sys.executable, "-X", "utf8", "server.py", "--background"],
                                 cwd=BASE, stdin=subprocess.DEVNULL, stdout=log, stderr=log,
                                 creationflags=flags, start_new_session=os.name != "nt")
    for _ in range(100):
        time.sleep(.2)
        if probe():
            return
        if child.poll() is not None:
            break
    raise RuntimeError(f"服务未就绪，请检查 Python 依赖、目录写权限和 {LOG}。")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("page", choices=["", "watch", "ops", "lab"], nargs="?", default="")
    parser.add_argument("--no-browser", action="store_true")
    parser.add_argument("--stop", action="store_true")
    args = parser.parse_args()
    if args.stop:
        if not probe():
            print("服务已停止")
            return
        STOP.touch()
        try:
            for _ in range(40):
                time.sleep(.25)
                if not probe():
                    print("本机工作台已停止")
                    return
        finally:
            STOP.unlink(missing_ok=True)
        raise RuntimeError("请在启动服务的目录中操作。前台运行时请在服务窗口按 Ctrl+C。")
    start()
    target = URL + "/" + args.page
    print("服务已就绪", target)
    if not args.no_browser:
        webbrowser.open(target)


if __name__ == "__main__":
    try:
        main()
    except (RuntimeError, OSError) as exc:
        sys.exit(str(exc))
