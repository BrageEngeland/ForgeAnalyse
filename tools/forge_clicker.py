#!/usr/bin/env python3
"""ForgeAnalyse click helper for macOS.

Runs a small server on 127.0.0.1 that the ForgeAnalyse page (in Chrome) calls when
automatic mode is on. It finds the Forge Master window and clicks at a point given as a
fraction of that window (the same frame the page captures with "Velg spillvindu").

Safety:
  * Starts in dry-run: it only logs what it would click. Use --live for real clicks.
  * Every request must carry the token printed at start. Paste it into the page.
    No other web page can make it click.
  * Listens on 127.0.0.1 only. Minimum 0.4 s between clicks, --max clicks per run.
  * Ctrl+C in the Terminal stops it immediately.

Needs: macOS, Python 3, `pip3 install pyobjc-framework-Quartz`, and permission for the
Terminal under System Settings > Privacy & Security > Accessibility (for real clicks).
"""
import argparse, json, secrets, sys, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs

try:
    import Quartz
except ImportError:  # allows --help and the self-test on other systems
    Quartz = None

APP_NAMES = ('ForgeMaster', 'Forge Master')


def find_window():
    """Largest on-screen-or-not normal window owned by Forge Master. Bounds in points."""
    if Quartz is None:
        return None
    info = Quartz.CGWindowListCopyWindowInfo(Quartz.kCGWindowListOptionAll, Quartz.kCGNullWindowID) or []
    best = None
    for w in info:
        owner = w.get('kCGWindowOwnerName', '') or ''
        if not any(n.lower() in owner.lower() for n in APP_NAMES) or w.get('kCGWindowLayer', 1) != 0:
            continue
        b = w.get('kCGWindowBounds') or {}
        area = b.get('Width', 0) * b.get('Height', 0)
        if area > 10000 and (best is None or area > best['area']):
            best = {'pid': int(w['kCGWindowOwnerPID']), 'id': int(w['kCGWindowNumber']), 'x': b['X'], 'y': b['Y'],
                    'w': b['Width'], 'h': b['Height'], 'area': area, 'onscreen': bool(w.get('kCGWindowIsOnscreen', False))}
    return best


def to_point(win, fx, fy):
    """Fraction of the captured window -> global screen point (points)."""
    fx, fy = min(max(float(fx), 0.0), 1.0), min(max(float(fy), 0.0), 1.0)
    return win['x'] + fx * win['w'], win['y'] + fy * win['h']


def click(win, x, y, mode):
    pt = Quartz.CGPointMake(x, y)
    down = Quartz.CGEventCreateMouseEvent(None, Quartz.kCGEventLeftMouseDown, pt, Quartz.kCGMouseButtonLeft)
    up = Quartz.CGEventCreateMouseEvent(None, Quartz.kCGEventLeftMouseUp, pt, Quartz.kCGMouseButtonLeft)
    if mode == 'pid':  # delivered to the game process, the cursor does not move
        Quartz.CGEventPostToPid(win['pid'], down); time.sleep(0.05); Quartz.CGEventPostToPid(win['pid'], up)
    else:  # real cursor click; the game window must be visible at that point
        Quartz.CGEventPost(Quartz.kCGHIDEventTap, down); time.sleep(0.05); Quartz.CGEventPost(Quartz.kCGHIDEventTap, up)


class State:
    def __init__(self, args):
        self.token = args.token or secrets.token_urlsafe(9)
        self.live, self.mode, self.max = args.live, args.mode, args.max
        self.count, self.last = 0, 0.0
        self.log = []


def make_handler(st):
    class H(BaseHTTPRequestHandler):
        def _send(self, code, obj):
            body = json.dumps(obj).encode()
            self.send_response(code)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Access-Control-Allow-Origin', '*')  # access is guarded by the token
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *a):
            pass

        def do_GET(self):
            q = parse_qs(urlparse(self.path).query)
            if q.get('token', [''])[0] != st.token:
                return self._send(403, {'ok': False, 'error': 'Feil nøkkel'})
            if urlparse(self.path).path == '/status':
                return self._send(200, {'ok': True, 'window': find_window(), 'live': st.live, 'mode': st.mode,
                                        'count': st.count, 'max': st.max, 'quartz': Quartz is not None})
            self._send(404, {'ok': False})

        def do_POST(self):
            try:
                n = int(self.headers.get('Content-Length', '0'))
                req = json.loads(self.rfile.read(min(n, 4096)) or b'{}')
            except Exception:
                return self._send(400, {'ok': False, 'error': 'Ugyldig forespørsel'})
            if req.get('token') != st.token:
                return self._send(403, {'ok': False, 'error': 'Feil nøkkel'})
            if urlparse(self.path).path != '/click':
                return self._send(404, {'ok': False})
            if st.count >= st.max:
                return self._send(429, {'ok': False, 'error': 'Maks antall klikk nådd (%d). Start hjelperen på nytt.' % st.max})
            wait = 0.4 - (time.time() - st.last)
            if wait > 0:
                time.sleep(wait)
            win = find_window()
            if not win:
                return self._send(409, {'ok': False, 'error': 'Fant ikke Forge Master-vinduet'})
            x, y = to_point(win, req.get('fx', -1), req.get('fy', -1))
            label = str(req.get('label', ''))[:40]
            dry = (not st.live) or bool(req.get('dry'))
            stamp = time.strftime('%H:%M:%S')
            print(f"[{stamp}] {'TØRRKJØRING' if dry else 'KLIKK'} {label} ved ({x:.0f}, {y:.0f})", flush=True)
            if not dry:
                click(win, x, y, st.mode)
                st.count += 1
            st.last = time.time()
            self._send(200, {'ok': True, 'dry': dry, 'x': x, 'y': y, 'count': st.count})
    return H


def main():
    ap = argparse.ArgumentParser(description='Klikk-hjelper for ForgeAnalyse (macOS).')
    ap.add_argument('--live', action='store_true', help='Klikk på ekte. Uten dette: bare tørrkjøring.')
    ap.add_argument('--mode', choices=['pid', 'global'], default='pid', help='pid: klikk sendes til spillet uten å flytte musen. global: vanlig museklikk.')
    ap.add_argument('--max', type=int, default=150, help='Maks antall ekte klikk før hjelperen stopper.')
    ap.add_argument('--port', type=int, default=8765)
    ap.add_argument('--token', help='Fast nøkkel (ellers lages en ny ved hver start).')
    ap.add_argument('--selftest', action='store_true', help='Sjekk koordinatberegningen og avslutt.')
    a = ap.parse_args()
    if a.selftest:
        w = {'x': 100, 'y': 50, 'w': 400, 'h': 800}
        assert to_point(w, 0.5, 0.5) == (300.0, 450.0) and to_point(w, 2, -1) == (500.0, 50.0)
        print('selvtest OK'); return
    if Quartz is None:
        sys.exit('Mangler Quartz. Kjør: pip3 install pyobjc-framework-Quartz')
    st = State(a)
    win = find_window()
    print('ForgeAnalyse klikk-hjelper')
    print('  Nøkkel (lim inn i appen):', st.token)
    print('  Modus:', 'EKTE KLIKK' if a.live else 'tørrkjøring', '·', a.mode, '· maks', a.max)
    print('  Spillvindu:', 'funnet' if win else 'IKKE funnet – start Forge Master', '· Ctrl+C stopper')
    ThreadingHTTPServer(('127.0.0.1', a.port), make_handler(st)).serve_forever()


if __name__ == '__main__':
    try:
        main()
    except KeyboardInterrupt:
        print('\nStoppet.')
