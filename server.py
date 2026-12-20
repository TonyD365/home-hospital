"""MedSim Lab / RoboSurgeon LAN server (Python, standard library only).

Serves the web pages in ./public and relays WebSocket messages between the
surgeon console, the bedside Tablet, the doctor workstation, the exam devices
and the Mac trackpad helper. Hospital records are kept in a JSON file.
"""
import asyncio, base64, hashlib, json, mimetypes, os, re, socket, struct, threading, time
from urllib.parse import unquote

HERE = os.path.dirname(os.path.abspath(__file__))
PUB = os.path.join(HERE, 'public')
MIME = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
        '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.jpg': 'image/jpeg'}
ROUTES = {'/': '/index.html', '/console': '/console.html', '/bedside': '/bedside.html', '/nurse': '/bedside.html',
          '/doctor': '/doctor.html', '/device': '/device.html', '/ipad': '/index.html', '/app': '/app.html', '/open': '/open.html'}
ROLES = ['bedside', 'console', 'doctor', 'device', 'trackpad', 'app', 'open']
FIELDS = ['name', 'age', 'sex', 'complaint', 'vitals', 'notes', 'diagnosis', 'plan', 'status', 'scenario', 'allergies',
          'history', 'meds', 'bed', 'blood', 'weight', 'attending', 'vitalsLog', 'soap', 'exam', 'icd']
GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11'


def lan_ips():
    ips = set()
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM); s.connect(('10.255.255.255', 1)); ips.add(s.getsockname()[0]); s.close()
    except OSError:
        pass
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ip = info[4][0]
            if not ip.startswith('127.'): ips.add(ip)
    except OSError:
        pass
    return sorted(ips)


class Client:
    def __init__(self, writer):
        self.w = writer; self.role = None; self.frag = None

    def send(self, data, op=1):
        p = data.encode('utf-8') if isinstance(data, str) else data
        n = len(p)
        if n < 126: h = bytes([0x80 | op, n])
        elif n < 65536: h = bytes([0x80 | op, 126]) + struct.pack('>H', n)
        else: h = bytes([0x80 | op, 127]) + struct.pack('>Q', n)
        try: self.w.write(h + p)
        except Exception: pass


class HospitalServer:
    def __init__(self, port=3000, data_dir=None, log=print):
        self.port = port; self.log = log
        self.data = data_dir or os.path.join(HERE, 'data')
        self.img = os.path.join(self.data, 'img'); os.makedirs(self.img, exist_ok=True)
        self.db = os.path.join(self.data, 'hospital.json')
        self.hosp = {'patients': [], 'seq': 1}
        try:
            with open(self.db, encoding='utf-8') as f: self.hosp = json.load(f)
        except Exception:
            pass
        self.clients = set(); self.loop = None; self.server = None; self._save_h = None

    # ---------- records ----------
    def now(self): return int(time.time() * 1000)

    def save(self):
        if self._save_h: self._save_h.cancel()
        def w():
            tmp = self.db + '.tmp'
            with open(tmp, 'w', encoding='utf-8') as f: json.dump(self.hosp, f, ensure_ascii=False, indent=1)
            os.replace(tmp, self.db)
        self._save_h = self.loop.call_later(0.3, w)

    def nid(self, p):
        v = self.hosp.get('seq', 1); self.hosp['seq'] = v + 1
        return f'{p}{v:04d}'

    def find_p(self, pid): return next((p for p in self.hosp['patients'] if p['id'] == pid), None)

    def find_o(self, oid):
        for p in self.hosp['patients']:
            for o in p['orders']:
                if o['id'] == oid: return p, o
        return None, None

    def store_img(self, data, name):
        if not str(data).startswith('data:image/jpeg;base64,'): return data
        with open(os.path.join(self.img, name), 'wb') as f: f.write(base64.b64decode(data.split(',', 1)[1]))
        return '/img/' + name

    def hosp_op(self, m):
        now = self.now(); op = m.get('op')
        if op == 'addPatient':
            q = m.get('p') or {}
            p = {'id': self.nid('P'), 'name': str(q.get('name') or 'Unknown')[:60], 'age': q.get('age', ''), 'sex': q.get('sex', ''),
                 'complaint': q.get('complaint', ''), 'scenario': q.get('scenario') or 'healthy', 'created': now, 'vitals': {}, 'notes': '',
                 'diagnosis': '', 'plan': '', 'status': 'admitted', 'orders': [], 'log': [{'at': now, 'text': 'Patient registered'}]}
            self.hosp['patients'].insert(0, p)
        elif op == 'updatePatient':
            p = self.find_p(m.get('id'))
            if not p: return
            for k in FIELDS:
                if k in (m.get('fields') or {}): p[k] = m['fields'][k]
            if m.get('logText'): p['log'].append({'at': now, 'text': str(m['logText'])[:200]})
        elif op == 'deletePatient':
            self.hosp['patients'] = [x for x in self.hosp['patients'] if x['id'] != m.get('id')]
        elif op == 'order':
            p = self.find_p(m.get('pid'))
            if not p: return
            o = {'id': self.nid('O'), 'type': m.get('type'), 'part': m.get('part', ''), 'label': m.get('label') or m.get('type'),
                 'status': 'ordered', 'created': now, 'priority': 'STAT' if m.get('priority') == 'STAT' else 'Routine',
                 'indication': str(m.get('indication') or '')[:200]}
            if m.get('drug'): o['drug'] = str(m['drug'])[:40]
            p['orders'].append(o); p['log'].append({'at': now, 'text': 'Ordered: ' + o['label']})
        elif op == 'status':
            p, o = self.find_o(m.get('oid'))
            if not o: return
            o['status'] = m.get('status'); p['log'].append({'at': now, 'text': f"{o['label']}: {m.get('status')}"})
        elif op == 'result':
            p, o = self.find_o(m.get('oid'))
            if not o: return
            r = o['result'] = m.get('result') or {}
            if r.get('img'): r['img'] = self.store_img(r['img'], f"{o['id']}-{now}.jpg")
            if isinstance(r.get('imgs'), list): r['imgs'] = [self.store_img(d, f"{o['id']}-{now}-{i}.jpg") for i, d in enumerate(r['imgs'])]
            ready = r.get('readyAt') or 0
            o['status'] = 'processing' if ready > now else 'done'; o['done'] = now
            p['log'].append({'at': now, 'text': o['label'] + ': result in'})
            if o['status'] == 'processing':
                def fin(o=o):
                    if o['status'] == 'processing': o['status'] = 'done'; self.save(); self.broadcast_hosp()
                self.loop.call_later((ready - now) / 1000, fin)
        elif op == 'report':
            p, o = self.find_o(m.get('oid'))
            if not o: return
            o['report'] = str(m.get('text') or '')
        else:
            return
        self.save(); self.broadcast_hosp()

    def inject_trackpad(self, msg):
        """Touchpad frames read inside the app (Windows): pass them on like the Mac helper's."""
        if not self.loop: return
        txt = json.dumps(msg, separators=(',', ':'))
        def go():
            for o in list(self.clients):
                if o.role in ('console', 'open'): o.send(txt)
        self.loop.call_soon_threadsafe(go)

    def broadcast_hosp(self):
        msg = json.dumps({'t': 'hosp', 'hosp': self.hosp}, ensure_ascii=False)
        for c in list(self.clients):
            if c.role: c.send(msg)

    def peers(self):
        n = {r: 0 for r in ROLES}
        for c in self.clients:
            if c.role: n[c.role] += 1
        msg = json.dumps({'t': 'peers', **n})
        for c in list(self.clients): c.send(msg)

    def peer_counts(self):
        n = {r: 0 for r in ROLES}
        for c in list(self.clients):
            if c.role: n[c.role] += 1
        return n

    def on_msg(self, c, txt):
        try: m = json.loads(txt)
        except Exception: return
        t = m.get('t')
        if t == 'hello':
            c.role = m.get('role') if m.get('role') in ROLES else 'console'
            self.peers(); c.send(json.dumps({'t': 'hosp', 'hosp': self.hosp}, ensure_ascii=False)); return
        if t == 'hosp': self.hosp_op(m); return
        if c.role == 'trackpad':
            for o in list(self.clients):
                if o.role in ('console', 'open'): o.send(txt)
            return
        if c.role not in ('console', 'bedside'): return
        to = 'bedside' if c.role == 'console' else 'console'
        for o in list(self.clients):
            if o is not c and o.role == to: o.send(txt)

    # ---------- network ----------
    async def handle(self, reader, writer):
        try:
            head = await reader.readuntil(b'\r\n\r\n')
        except Exception:
            writer.close(); return
        lines = head.decode('latin-1').split('\r\n')
        try: method, url, _ = lines[0].split(' ', 2)
        except ValueError: writer.close(); return
        hdr = {}
        for ln in lines[1:]:
            if ':' in ln: k, v = ln.split(':', 1); hdr[k.strip().lower()] = v.strip()
        path = unquote(url.split('?', 1)[0])
        if hdr.get('upgrade', '').lower() == 'websocket':
            if path != '/ws': writer.close(); return
            await self.websocket(reader, writer, hdr); return
        await self.http(writer, path)

    def reply(self, w, code, body=b'', ctype='text/plain', extra=''):
        reason = {200: 'OK', 403: 'Forbidden', 404: 'Not Found'}.get(code, 'OK')
        w.write(f'HTTP/1.1 {code} {reason}\r\nContent-Type: {ctype}\r\nContent-Length: {len(body)}\r\n{extra}Connection: close\r\n\r\n'.encode() + body)

    async def http(self, w, path):
        try:
            if path == '/info':
                self.reply(w, 200, json.dumps({'ips': lan_ips(), 'port': self.port}).encode(), 'application/json')
            elif re.fullmatch(r'/img/[A-Za-z0-9-]+\.jpg', path):
                f = os.path.join(self.img, path[5:])
                if os.path.isfile(f):
                    with open(f, 'rb') as fh: self.reply(w, 200, fh.read(), 'image/jpeg', 'Cache-Control: max-age=86400\r\n')
                else: self.reply(w, 404)
            else:
                path = ROUTES.get(path, path)
                f = os.path.normpath(os.path.join(PUB, path.lstrip('/')))
                if not f.startswith(PUB): self.reply(w, 403)
                elif not os.path.isfile(f): self.reply(w, 404, b'Not found')
                else:
                    ext = os.path.splitext(f)[1]
                    with open(f, 'rb') as fh:
                        self.reply(w, 200, fh.read(), MIME.get(ext) or mimetypes.guess_type(f)[0] or 'application/octet-stream', 'Cache-Control: no-store\r\n')
            await w.drain()
        except Exception:
            pass
        finally:
            w.close()

    async def websocket(self, reader, w, hdr):
        acc = base64.b64encode(hashlib.sha1((hdr.get('sec-websocket-key', '') + GUID).encode()).digest()).decode()
        w.write(f'HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: {acc}\r\n\r\n'.encode())
        sock = w.get_extra_info('socket')
        if sock: sock.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
        c = Client(w); self.clients.add(c)
        try:
            while True:
                b0, b1 = await reader.readexactly(2)
                fin, op, masked, n = b0 & 128, b0 & 15, b1 & 128, b1 & 127
                if n == 126: n = struct.unpack('>H', await reader.readexactly(2))[0]
                elif n == 127: n = struct.unpack('>Q', await reader.readexactly(8))[0]
                mask = await reader.readexactly(4) if masked else None
                p = await reader.readexactly(n)
                if mask: p = bytes(x ^ mask[i & 3] for i, x in enumerate(p))
                if op == 8: break
                if op == 9: c.send(p, 10); continue
                if op in (0, 1):
                    c.frag = [p] if op == 1 else (c.frag or []) + [p]
                    if fin:
                        data = b''.join(c.frag); c.frag = None
                        self.on_msg(c, data.decode('utf-8', 'replace'))
                await w.drain()
        except Exception:
            pass
        finally:
            if c in self.clients: self.clients.discard(c); self.peers()
            try: w.close()
            except Exception: pass

    async def _main(self, started):
        self.loop = asyncio.get_running_loop()
        self.server = await asyncio.start_server(self.handle, '0.0.0.0', self.port, reuse_address=True)
        started.set()
        async with self.server: await self.server.serve_forever()

    def run(self):
        """Blocking run (used from the command line)."""
        ev = threading.Event()
        try: asyncio.run(self._main(ev))
        except asyncio.CancelledError: pass

    def start_thread(self):
        """Start in a background thread; returns once listening (raises on failure)."""
        ev = threading.Event(); err = []
        def go():
            try: asyncio.run(self._main(ev))
            except asyncio.CancelledError: pass
            except Exception as e: err.append(e); ev.set()
        self.thread = threading.Thread(target=go, daemon=True); self.thread.start()
        ev.wait(5)
        if err: raise err[0]

    def stop(self):
        if self.loop and self.server:
            def s():
                for c in list(self.clients):
                    try: c.w.close()
                    except Exception: pass
                self.server.close()
                for t in asyncio.all_tasks(self.loop): t.cancel()
            self.loop.call_soon_threadsafe(s)


if __name__ == '__main__':
    port = int(os.environ.get('PORT', 3000))
    srv = HospitalServer(port)
    print('\n  RoboSurgeon running (Python)\n')
    print(f'  This computer: http://localhost:{port}/   (doctor workstation / surgeon console)')
    for ip in lan_ips(): print(f'  Tablet (same Wi-Fi): http://{ip}:{port}/   (exam devices / surgery bedside)')
    print('')
    srv.run()
