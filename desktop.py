"""MedSim Lab desktop app (macOS / Windows / Linux).

Runs the hospital server in the background and shows the doctor workstation and
the surgeon console in native windows. iPads on the same Wi-Fi connect to the
address shown in the app.
"""
import atexit, os, platform, shutil, signal, socket, subprocess, sys, threading
import webview

BASE = getattr(sys, '_MEIPASS', os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, BASE)
import server  # noqa: E402

server.PUB = os.path.join(BASE, 'public')
APP_NAME = 'MedSim Lab'


def data_dir():
    s = platform.system()
    if s == 'Darwin': d = os.path.expanduser('~/Library/Application Support/MedSim Lab')
    elif s == 'Windows': d = os.path.join(os.environ.get('APPDATA', os.path.expanduser('~')), 'MedSim Lab')
    else: d = os.path.join(os.environ.get('XDG_DATA_HOME', os.path.expanduser('~/.local/share')), 'medsim-lab')
    old = d.replace('MedSim Lab', 'Home Hospital').replace('medsim-lab', 'home-hospital')
    if not os.path.exists(d) and os.path.isdir(old):
        try: shutil.move(old, d)  # keep patients from the earlier name
        except OSError: pass
    os.makedirs(d, exist_ok=True)
    return d


def free_port(pref=3000):
    for p in [pref] + list(range(pref + 1, pref + 20)):
        s = socket.socket()
        try:
            s.bind(('0.0.0.0', p)); return p
        except OSError:
            continue
        finally:
            s.close()
    raise OSError('No free port')


class Api:
    """Called from the pages as window.pywebview.api.*"""
    def __init__(self, app): self._app = app

    def open(self, path, title=None):
        self._app.open_window(path, title or APP_NAME)

    def fullscreen(self):
        w = webview.active_window()
        if w: w.toggle_fullscreen()

    # Native pointer lock for the console (the system web view has no Pointer Lock API).
    def cursor(self, hide):
        if platform.system() != 'Darwin': return
        try:
            import Quartz
            (Quartz.CGDisplayHideCursor if hide else Quartz.CGDisplayShowCursor)(Quartz.CGMainDisplayID())
        except Exception: pass

    def warp(self, x, y):
        if platform.system() != 'Darwin': return
        try:
            import Quartz
            Quartz.CGWarpMouseCursorPosition((float(x), float(y)))
            Quartz.CGAssociateMouseAndMouseCursorPosition(True)
        except Exception: pass

    def info(self):
        return {'port': self._app.port, 'ips': server.lan_ips(), 'platform': platform.system(), 'trackpad': self._app.helper_running()}


class DesktopApp:
    def __init__(self):
        self.port = int(os.environ.get('HH_PORT') or free_port())
        self.srv = server.HospitalServer(self.port, data_dir(), log=lambda *a: None)
        self.srv.start_thread()
        self.tp = None
        self.api = Api(self)
        atexit.register(self.shutdown)
        for sig in (signal.SIGTERM, signal.SIGINT):
            signal.signal(sig, lambda *a: (self.shutdown(), os._exit(0)))

    def url(self, path): return f'http://127.0.0.1:{self.port}{path}'

    def open_window(self, path, title):
        big = path.startswith('/console')
        webview.create_window(title, self.url(path), js_api=self.api, width=1440 if big else 1280, height=900 if big else 820,
                              min_size=(1024, 680), background_color='#0E1114' if big else '#F3F4F6', text_select=not big)

    # Mac trackpad helper (multi-finger input for the two-hand console)
    def helper_path(self):
        p = os.path.join(BASE, 'trackpad', 'robosurgeon-trackpad')
        return p if platform.system() == 'Darwin' and os.path.exists(p) else None

    def start_helper(self):
        p = self.helper_path()
        if p and not self.helper_running():
            try: self.tp = subprocess.Popen([p, str(self.port)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            except OSError: self.tp = None

    def helper_running(self): return bool(self.tp and self.tp.poll() is None)

    def shutdown(self):
        if self.helper_running(): self.tp.terminate()
        self.srv.stop()

    def run(self):
        self.start_helper()
        webview.create_window(APP_NAME, self.url('/app'), js_api=self.api, width=1180, height=760, min_size=(960, 640), background_color='#F3F4F6')
        webview.start(debug=bool(os.environ.get('HH_DEBUG')), private_mode=False, storage_path=os.path.join(data_dir(), 'webview'))
        self.shutdown()


if __name__ == '__main__':
    DesktopApp().run()
