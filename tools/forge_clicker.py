#!/usr/bin/env python3
"""ForgeAnalyse click helper for macOS.

Runs a small server on 127.0.0.1 that the ForgeAnalyse page (in Chrome) calls when
automatic mode is on. It finds the Forge Master window and clicks at a point given as a
fraction of that window (the same frame the page captures with "Velg spillvindu").

Safety:
  * Starts in dry-run: it only logs what it would click. Use --live for real clicks.
  * Every request must carry the token printed at start. Paste it into the page.
    No other web page can make it click.
  * Listens on 127.0.0.1 only. Minimum 0.4 s between clicks. --max limits Equip/Sell/Remove per run (not inside a pets/mount check);
    navigation (open/close cards, scroll, menus) has its own, much higher limit (--max-nav).
  * Ctrl+C in the Terminal stops it immediately.

Needs: macOS, Python 3, `pip3 install pyobjc-framework-Quartz`, and permission for the
Terminal under System Settings > Privacy & Security > Accessibility (for real clicks).
"""
import argparse, json, re, secrets, ssl, subprocess, sys, time, urllib.request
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


def can_post():
    """True when macOS allows this process (Terminal) to send clicks (Accessibility)."""
    try:
        return bool(Quartz.CGPreflightPostEventAccess())
    except AttributeError:  # older pyobjc: assume yes
        return True


def window_at(x, y):
    """Owner pid of the frontmost normal window under a screen point (points)."""
    info = Quartz.CGWindowListCopyWindowInfo(Quartz.kCGWindowListOptionOnScreenOnly | Quartz.kCGWindowListExcludeDesktopElements, Quartz.kCGNullWindowID) or []
    for w in info:  # front to back
        if w.get('kCGWindowLayer', 1) != 0:
            continue
        b = w.get('kCGWindowBounds') or {}
        if b.get('X', 0) <= x <= b.get('X', 0) + b.get('Width', 0) and b.get('Y', 0) <= y <= b.get('Y', 0) + b.get('Height', 0):
            return int(w.get('kCGWindowOwnerPID', -1))
    return None


def flash_click(win, x, y):
    """Activate the game, click with the real cursor, then give cursor and focus back (about 0.3 s)."""
    from AppKit import NSWorkspace, NSRunningApplication, NSApplicationActivateIgnoringOtherApps
    prev = NSWorkspace.sharedWorkspace().frontmostApplication()
    old = Quartz.CGEventGetLocation(Quartz.CGEventCreate(None))
    game = NSRunningApplication.runningApplicationWithProcessIdentifier_(win['pid'])
    if game is not None:
        game.activateWithOptions_(NSApplicationActivateIgnoringOtherApps)
        time.sleep(0.15)
    pt = Quartz.CGPointMake(x, y)
    for t in (Quartz.kCGEventMouseMoved, Quartz.kCGEventLeftMouseDown, Quartz.kCGEventLeftMouseUp):
        ev = Quartz.CGEventCreateMouseEvent(None, t, pt, Quartz.kCGMouseButtonLeft)
        Quartz.CGEventPost(Quartz.kCGHIDEventTap, ev)
        time.sleep(0.06)
    Quartz.CGWarpMouseCursorPosition(old)
    Quartz.CGAssociateMouseAndMouseCursorPosition(True)
    if prev is not None and game is not None and prev.processIdentifier() != win['pid']:
        time.sleep(0.05)
        prev.activateWithOptions_(NSApplicationActivateIgnoringOtherApps)


def flash_drag(win, x1, y1, x2, y2, steps=12):
    """Activate the game, drag with the real cursor (scrolls lists in iPad apps), then restore cursor and focus."""
    from AppKit import NSWorkspace, NSRunningApplication, NSApplicationActivateIgnoringOtherApps
    prev = NSWorkspace.sharedWorkspace().frontmostApplication()
    old = Quartz.CGEventGetLocation(Quartz.CGEventCreate(None))
    game = NSRunningApplication.runningApplicationWithProcessIdentifier_(win['pid'])
    if game is not None:
        game.activateWithOptions_(NSApplicationActivateIgnoringOtherApps)
        time.sleep(0.15)
    post = lambda t, x, y: Quartz.CGEventPost(Quartz.kCGHIDEventTap, Quartz.CGEventCreateMouseEvent(None, t, Quartz.CGPointMake(x, y), Quartz.kCGMouseButtonLeft))
    post(Quartz.kCGEventMouseMoved, x1, y1); time.sleep(0.03)
    post(Quartz.kCGEventLeftMouseDown, x1, y1); time.sleep(0.05)
    for i in range(1, steps + 1):
        post(Quartz.kCGEventLeftMouseDragged, x1 + (x2 - x1) * i / steps, y1 + (y2 - y1) * i / steps); time.sleep(0.025)
    time.sleep(0.12)  # hold still so the list does not fling
    post(Quartz.kCGEventLeftMouseUp, x2, y2)
    Quartz.CGWarpMouseCursorPosition(old)
    Quartz.CGAssociateMouseAndMouseCursorPosition(True)
    if prev is not None and game is not None and prev.processIdentifier() != win['pid']:
        time.sleep(0.05)
        prev.activateWithOptions_(NSApplicationActivateIgnoringOtherApps)


def click(win, x, y, mode):
    pt = Quartz.CGPointMake(x, y)
    down = Quartz.CGEventCreateMouseEvent(None, Quartz.kCGEventLeftMouseDown, pt, Quartz.kCGMouseButtonLeft)
    up = Quartz.CGEventCreateMouseEvent(None, Quartz.kCGEventLeftMouseUp, pt, Quartz.kCGMouseButtonLeft)
    if mode == 'pid':  # delivered to the game process, the cursor does not move
        # Tag the events with the target window, otherwise apps in the background often ignore them.
        for ev in (down, up):
            Quartz.CGEventSetIntegerValueField(ev, Quartz.kCGMouseEventClickState, 1)
            Quartz.CGEventSetIntegerValueField(ev, 91, win['id'])  # kCGMouseEventWindowUnderMousePointer
            Quartz.CGEventSetIntegerValueField(ev, 92, win['id'])  # ...ThatCanHandleThisEvent
        Quartz.CGEventPostToPid(win['pid'], down); time.sleep(0.08); Quartz.CGEventPostToPid(win['pid'], up)
    elif mode == 'flash':
        flash_click(win, x, y)
    else:  # real cursor click; the game window must be visible at that point
        Quartz.CGEventPost(Quartz.kCGHIDEventTap, down); time.sleep(0.05); Quartz.CGEventPost(Quartz.kCGHIDEventTap, up)


def load_token():
    """Same key every start (stored next to the script), so the page keeps working after a restart."""
    import os
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), '.clicker_token')
    try:
        t = open(path).read().strip()
        if len(t) >= 8:
            return t
    except OSError:
        pass
    t = secrets.token_urlsafe(9)
    try:
        with open(path, 'w') as f:
            f.write(t)
        os.chmod(path, 0o600)
    except OSError:
        pass
    return t


META_URL = 'https://forgemaster.pro/live/top-builds.html'
META_KEYS = {'MeleeDamageMulti': 'me', 'RangedDamageMulti': 'ra', 'AttackSpeed': 'as', 'LifeSteal': 'ls',
             'DoubleDamageChance': 'dc', 'CriticalChance': 'cc', 'CriticalMulti': 'cd', 'DamageMulti': 'd',
             'HealthMulti': 'h', 'HealthRegen': 'rg', 'BlockChance': 'bl', 'SkillDamageMulti': 'sd', 'SkillCooldownMulti': 'sc'}
_meta_cache = {'at': 0, 'data': None}


def get_page(url):
    """Python from python.org on macOS often has no CA certificates (CERTIFICATE_VERIFY_FAILED). Try Python with
    certifi if present, else the system curl, which uses the macOS keychain. Certificates are always checked."""
    ua = 'ForgeAnalyse/4 (+github.com/BrageEngeland/ForgeAnalyse)'
    errors = []
    try:
        ctx = None
        try:
            import certifi
            ctx = ssl.create_default_context(cafile=certifi.where())
        except ImportError:
            pass
        req = urllib.request.Request(url, headers={'User-Agent': ua})
        return urllib.request.urlopen(req, timeout=15, context=ctx).read().decode('utf-8', 'replace')
    except Exception as e:
        errors.append('python: %s' % e)
    try:
        out = subprocess.run(['/usr/bin/curl', '-sSfL', '--max-time', '20', '-A', ua, url], capture_output=True, timeout=30)
        if out.returncode == 0 and out.stdout:
            return out.stdout.decode('utf-8', 'replace')
        errors.append('curl: %s' % out.stderr.decode('utf-8', 'replace').strip())
    except Exception as e:
        errors.append('curl: %s' % e)
    raise IOError('; '.join(errors))


def fetch_meta():
    """Top player of each server from forgemaster.pro (public page). Cached for 6 hours."""
    if _meta_cache['data'] and time.time() - _meta_cache['at'] < 6 * 3600:
        return _meta_cache['data']
    html = get_page(META_URL)
    m = re.search(r'<script[^>]*type="application/json"[^>]*>(\{"players".*?)</script>', html, re.S)
    if not m:
        raise ValueError('fant ikke spillerdata på siden')
    d = json.loads(m.group(1))
    upd = re.search(r'"FM_UPDATED":"([^"]+)"', html)
    players = []
    for p in d.get('players', {}).values():
        st = {}
        for k, v in (p.get('st') or {}).items():
            if k in META_KEYS and isinstance(v, list) and v and isinstance(v[0], (int, float)) and v[0]:
                st[META_KEYS[k]] = round(v[0] * 100, 2)
        players.append({'s': p.get('w'), 'k': 'ra' if str(p.get('k', '')).lower().startswith('r') else 'me',
                        'fl': p.get('fl'), 'p': p.get('p') or 0, 'st': st,
                        'f': [(p.get('f') or {}).get('t'), (p.get('f') or {}).get('l')] if p.get('f') else None})
    data = {'source': META_URL, 'date': (upd.group(1)[:10] if upd else time.strftime('%Y-%m-%d')), 'players': players}
    _meta_cache.update(at=time.time(), data=data)
    return data


class State:
    def __init__(self, args):
        self.token = args.token or load_token()
        self.live, self.mode, self.max, self.max_nav = args.live, args.mode, args.max, args.max_nav
        self.count, self.nav, self.last = 0, 0, 0.0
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
                return self._send(200, {'ok': True, 'window': find_window(), 'live': st.live, 'mode': st.mode, 'access': can_post(),
                                        'count': st.count, 'max': st.max, 'nav': st.nav, 'max_nav': st.max_nav, 'quartz': Quartz is not None})
            if urlparse(self.path).path == '/meta':
                try:
                    return self._send(200, {'ok': True, **fetch_meta()})
                except Exception as e:
                    return self._send(502, {'ok': False, 'error': 'Kunne ikke hente meta fra forgemaster.pro: %s' % e})
            self._send(404, {'ok': False})

        def do_POST(self):
            try:
                n = int(self.headers.get('Content-Length', '0'))
                req = json.loads(self.rfile.read(min(n, 4096)) or b'{}')
            except Exception:
                return self._send(400, {'ok': False, 'error': 'Ugyldig forespørsel'})
            if req.get('token') != st.token:
                return self._send(403, {'ok': False, 'error': 'Feil nøkkel'})
            path = urlparse(self.path).path
            if path not in ('/click', '/drag'):
                return self._send(404, {'ok': False})
            label = str(req.get('label', ''))[:40]
            # Equip/Sell/Remove change the game and count against --max, except inside a pets/mount check (team):
            # that one is allowed to finish.
            action = path == '/click' and not req.get('team') and label.split()[0:1] in (['Equip'], ['Sell'], ['Remove'])
            if action and st.count >= st.max:
                return self._send(429, {'ok': False, 'error': 'Maks antall Equip/Sell/Remove nådd (%d). Start hjelperen på nytt.' % st.max})
            if not action and st.nav >= st.max_nav:
                return self._send(429, {'ok': False, 'error': 'Maks antall navigasjonsklikk nådd (%d). Start hjelperen på nytt.' % st.max_nav})
            wait = 0.4 - (time.time() - st.last)
            if wait > 0:
                time.sleep(wait)
            win = find_window()
            if not win:
                return self._send(409, {'ok': False, 'error': 'Fant ikke Forge Master-vinduet'})
            x, y = to_point(win, req.get('fx', -1), req.get('fy', -1))
            dry = (not st.live) or bool(req.get('dry'))
            stamp = time.strftime('%H:%M:%S')
            if path == '/drag':
                x2, y2 = to_point(win, req.get('fx2', -1), req.get('fy2', -1))
                if not dry:
                    if not can_post():
                        return self._send(403, {'ok': False, 'error': 'Terminal mangler Tilgjengelighet-tilgang.'})
                    if window_at(x, y) != win['pid'] or window_at(x2, y2) != win['pid']:
                        return self._send(409, {'ok': False, 'covered': True, 'error': 'Et annet vindu ligger over spillet. Dra ble ikke sendt.'})
                print(f"[{stamp}] {'TØRRKJØRING' if dry else 'DRA'} {label} ({x:.0f}, {y:.0f}) → ({x2:.0f}, {y2:.0f})", flush=True)
                if not dry:
                    flash_drag(win, x, y, x2, y2)
                    st.nav += 1
                st.last = time.time()
                return self._send(200, {'ok': True, 'dry': dry, 'count': st.count})
            if not dry and not can_post():
                return self._send(403, {'ok': False, 'error': 'Terminal mangler Tilgjengelighet-tilgang. Slå den på og start hjelperen på nytt.'})
            if not dry and st.mode != 'pid' and window_at(x, y) != win['pid']:
                # not an error to stop for: the page waits and tries again when the game is visible
                return self._send(409, {'ok': False, 'covered': True, 'error': 'Et annet vindu ligger over spillet der knappen er. Klikket ble ikke sendt.'})
            print(f"[{stamp}] {'TØRRKJØRING' if dry else 'KLIKK'} {label} ved ({x:.0f}, {y:.0f})", flush=True)
            if not dry:
                click(win, x, y, st.mode)
                if action:
                    st.count += 1
                else:
                    st.nav += 1
            st.last = time.time()
            self._send(200, {'ok': True, 'dry': dry, 'x': x, 'y': y, 'count': st.count})
    return H


def main():
    ap = argparse.ArgumentParser(description='Klikk-hjelper for ForgeAnalyse (macOS).')
    ap.add_argument('--live', action='store_true', help='Klikk på ekte. Uten dette: bare tørrkjøring.')
    ap.add_argument('--mode', choices=['flash', 'pid', 'global'], default='flash', help='flash (standard): spillet aktiveres, klikkes og fokus/mus settes tilbake (~0,3 s). pid: bakgrunnsklikk (Forge Master ignorerer dem). global: vanlig museklikk.')
    ap.add_argument('--max', type=int, default=150, help='Maks antall Equip/Sell/Remove før hjelperen stopper.')
    ap.add_argument('--max-nav', type=int, default=20000, help='Maks antall navigasjonsklikk (åpne/lukke kort, scrolle, menyer).')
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
    if a.live and not can_post():
        try:
            Quartz.CGRequestPostEventAccess()  # opens the macOS prompt
        except AttributeError:
            pass
        print('!! Terminal har ikke tilgang til å klikke. Gå til Systeminnstillinger > Personvern og sikkerhet >')
        print('!! Tilgjengelighet, slå på Terminal, avslutt Terminal helt (⌘Q) og start hjelperen på nytt.')
    print('ForgeAnalyse klikk-hjelper')
    print('  Nøkkel (lim inn i appen):', st.token)
    print('  Modus:', 'EKTE KLIKK' if a.live else 'tørrkjøring', '·', a.mode, '· maks', a.max, 'Equip/Sell/Remove ·', a.max_nav, 'navigasjon')
    print('  Spillvindu:', 'funnet' if win else 'IKKE funnet – start Forge Master', '· Ctrl+C stopper')
    print('  Klikk-tilgang (Tilgjengelighet):', 'ja' if can_post() else 'NEI')
    ThreadingHTTPServer(('127.0.0.1', a.port), make_handler(st)).serve_forever()


if __name__ == '__main__':
    try:
        main()
    except KeyboardInterrupt:
        print('\nStoppet.')
