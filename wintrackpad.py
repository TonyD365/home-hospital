"""Windows Precision Touchpad reader for the surgeon console.

Reads every finger on the touchpad through Raw Input (HID digitizer, usage page 0x0D,
usage 0x05) and the pad's physical click, and hands frames to a callback in the same
format the Mac helper sends: {"t": "tp", "f": [[id, x, y, size], ...], "btn": 0|1}
with x, y in 0..1 and y = 0 at the bottom edge of the pad.

Runs in its own thread with a message-only window; nothing is shown and the system
cursor and gestures are not changed.
"""
import ctypes, threading, time

# ---------------- frame assembly (pure Python, testable anywhere) ----------------
class Assembler:
    """Precision touchpads may split one frame over several reports ("hybrid mode"): the
    first report carries the total contact count, the following ones carry 0. Collect
    contacts until the frame is complete, then emit only the fingers that are touching."""
    def __init__(self, emit):
        self.emit = emit; self.want = 0; self.got = {}; self.btn = 0

    def report(self, count, contacts, btn):
        if count > 0:                       # start of a new frame
            self.want = count; self.got = {}
        # slots past the frame's contact count hold stale data: take only as many as are still missing
        for c in contacts[:max(0, self.want - len(self.got))]: self.got[c['id']] = c
        self.btn = btn
        if self.want and len(self.got) >= self.want or count == 0 and not self.want:
            fingers = [[c['id'], round(c['x'], 4), round(c['y'], 4), round(c['size'], 3)] for c in self.got.values() if c['tip']]
            self.emit({'t': 'tp', 'f': fingers, 'btn': self.btn, 'src': 'win'})
            self.want = 0; self.got = {}


# ---------------- Windows Raw Input + HID parsing ----------------
HIDP_STATUS_SUCCESS = 0x00110000
WM_INPUT, RID_INPUT, RIDI_PREPARSEDDATA, RIDEV_INPUTSINK, HWND_MESSAGE = 0x00FF, 0x10000003, 0x20000005, 0x00000100, -3
PG_DIGI, PG_DESK, PG_BTN = 0x0D, 0x01, 0x09
U_TIP, U_CONF, U_W, U_H, U_ID, U_COUNT, U_X, U_Y = 0x42, 0x47, 0x48, 0x49, 0x51, 0x54, 0x30, 0x31


def _structs():
    from ctypes import wintypes as W
    class RAWINPUTDEVICE(ctypes.Structure):
        _fields_ = [('usUsagePage', W.USHORT), ('usUsage', W.USHORT), ('dwFlags', W.DWORD), ('hwndTarget', W.HWND)]
    class RAWINPUTHEADER(ctypes.Structure):
        _fields_ = [('dwType', W.DWORD), ('dwSize', W.DWORD), ('hDevice', W.HANDLE), ('wParam', W.WPARAM)]
    class HIDP_CAPS(ctypes.Structure):
        _fields_ = [('Usage', W.USHORT), ('UsagePage', W.USHORT), ('InputReportByteLength', W.USHORT), ('OutputReportByteLength', W.USHORT),
                    ('FeatureReportByteLength', W.USHORT), ('Reserved', W.USHORT * 17), ('NumberLinkCollectionNodes', W.USHORT),
                    ('NumberInputButtonCaps', W.USHORT), ('NumberInputValueCaps', W.USHORT), ('NumberInputDataIndices', W.USHORT),
                    ('NumberOutputButtonCaps', W.USHORT), ('NumberOutputValueCaps', W.USHORT), ('NumberOutputDataIndices', W.USHORT),
                    ('NumberFeatureButtonCaps', W.USHORT), ('NumberFeatureValueCaps', W.USHORT), ('NumberFeatureDataIndices', W.USHORT)]
    class HIDP_VALUE_CAPS(ctypes.Structure):
        _fields_ = [('UsagePage', W.USHORT), ('ReportID', ctypes.c_ubyte), ('IsAlias', ctypes.c_ubyte), ('BitField', W.USHORT), ('LinkCollection', W.USHORT),
                    ('LinkUsage', W.USHORT), ('LinkUsagePage', W.USHORT), ('IsRange', ctypes.c_ubyte), ('IsStringRange', ctypes.c_ubyte),
                    ('IsDesignatorRange', ctypes.c_ubyte), ('IsAbsolute', ctypes.c_ubyte), ('HasNull', ctypes.c_ubyte), ('Reserved', ctypes.c_ubyte),
                    ('BitSize', W.USHORT), ('ReportCount', W.USHORT), ('Reserved2', W.USHORT * 5), ('UnitsExp', W.ULONG), ('Units', W.ULONG),
                    ('LogicalMin', W.LONG), ('LogicalMax', W.LONG), ('PhysicalMin', W.LONG), ('PhysicalMax', W.LONG),
                    ('UsageMin', W.USHORT), ('UsageMax', W.USHORT), ('u', W.USHORT * 6)]   # NotRange.Usage == UsageMin
    assert ctypes.sizeof(HIDP_VALUE_CAPS) == 72
    return W, RAWINPUTDEVICE, RAWINPUTHEADER, HIDP_CAPS, HIDP_VALUE_CAPS


class Device:
    """Report layout of one touchpad, read once from its HID preparsed data."""
    def __init__(self, hid, W, HIDP_CAPS, HIDP_VALUE_CAPS, pre):
        self.hid, self.pre = hid, pre
        caps = HIDP_CAPS()
        if hid.HidP_GetCaps(pre, ctypes.byref(caps)) != HIDP_STATUS_SUCCESS: raise OSError('HidP_GetCaps')
        n = W.USHORT(caps.NumberInputValueCaps); vc = (HIDP_VALUE_CAPS * max(1, n.value))()
        hid.HidP_GetValueCaps(0, vc, ctypes.byref(n), pre)
        self.fingers = {}      # link collection -> {'xmax','ymax','wmax','hmax'}
        self.count_lc = None
        for c in vc[:n.value]:
            u = c.UsageMin
            if c.UsagePage == PG_DIGI and u == U_ID: self.fingers.setdefault(c.LinkCollection, {})
            if c.UsagePage == PG_DIGI and u == U_COUNT: self.count_lc = c.LinkCollection
        for c in vc[:n.value]:
            f = self.fingers.get(c.LinkCollection)
            if f is None: continue
            key = {(PG_DESK, U_X): 'xmax', (PG_DESK, U_Y): 'ymax', (PG_DIGI, U_W): 'wmax', (PG_DIGI, U_H): 'hmax'}.get((c.UsagePage, c.UsageMin))
            if key: f[key] = max(1, c.LogicalMax); f[key[0] + 'min'] = c.LogicalMin
        self.has_size = any('wmax' in f for f in self.fingers.values())

    def val(self, page, lc, usage, rep, n):
        v = ctypes.c_ulong(0)
        ok = self.hid.HidP_GetUsageValue(0, page, lc, usage, ctypes.byref(v), self.pre, rep, n) == HIDP_STATUS_SUCCESS
        return v.value if ok else None

    def pressed(self, page, lc, rep, n):
        ln = ctypes.c_ulong(16); lst = (ctypes.c_ushort * 16)()
        if self.hid.HidP_GetUsages(0, page, lc, lst, ctypes.byref(ln), self.pre, rep, n) != HIDP_STATUS_SUCCESS: return None
        return set(lst[:ln.value])

    def parse(self, rep, n):
        count = self.val(PG_DIGI, self.count_lc or 0, U_COUNT, rep, n) if self.count_lc is not None else None
        if count is None: return None                   # not a touch report (e.g. another report ID)
        contacts = []
        for lc, f in sorted(self.fingers.items()):
            cid = self.val(PG_DIGI, lc, U_ID, rep, n)
            x, y = self.val(PG_DESK, lc, U_X, rep, n), self.val(PG_DESK, lc, U_Y, rep, n)
            if cid is None or x is None or y is None: continue
            tips = self.pressed(PG_DIGI, lc, rep, n) or set()
            nx = (x - f.get('xmin', 0)) / max(1, f.get('xmax', 1) - f.get('xmin', 0))
            ny = (y - f.get('ymin', 0)) / max(1, f.get('ymax', 1) - f.get('ymin', 0))
            size = 1.0
            if 'wmax' in f:
                w, h = self.val(PG_DIGI, lc, U_W, rep, n) or 0, self.val(PG_DIGI, lc, U_H, rep, n) or 0
                size = 10.0 * ((w / f['wmax']) * (h / f.get('hmax', f['wmax']))) ** 0.5 if w and h else 1.0
            contacts.append({'id': int(cid), 'x': min(1, max(0, nx)), 'y': 1 - min(1, max(0, ny)), 'size': size, 'tip': U_TIP in tips})
        btns = self.pressed(PG_BTN, 0, rep, n)
        return count, contacts, 1 if btns and 1 in btns else 0


class WinTrackpad:
    def __init__(self, emit):
        self.emit = emit; self.thread = None; self.devices = {}; self.asm = {}; self.ok = False; self.has_size = False

    def start(self):
        self.thread = threading.Thread(target=self._run, daemon=True, name='wintrackpad'); self.thread.start()

    def _run(self):
        try:
            W, RAWINPUTDEVICE, RAWINPUTHEADER, HIDP_CAPS, HIDP_VALUE_CAPS = _structs()
            u32, k32, hid = ctypes.WinDLL('user32', use_last_error=True), ctypes.WinDLL('kernel32'), ctypes.WinDLL('hid')
            LRESULT = ctypes.c_ssize_t
            WNDPROC = ctypes.WINFUNCTYPE(LRESULT, W.HWND, W.UINT, W.WPARAM, W.LPARAM)
            u32.DefWindowProcW.restype = LRESULT; u32.DefWindowProcW.argtypes = [W.HWND, W.UINT, W.WPARAM, W.LPARAM]
            u32.CreateWindowExW.restype = W.HWND
            u32.GetRawInputData.argtypes = [W.HANDLE, W.UINT, ctypes.c_void_p, ctypes.POINTER(W.UINT), W.UINT]
            u32.GetRawInputDeviceInfoW.argtypes = [W.HANDLE, W.UINT, ctypes.c_void_p, ctypes.POINTER(W.UINT)]
            for f in ('HidP_GetCaps', 'HidP_GetValueCaps', 'HidP_GetUsageValue', 'HidP_GetUsages'): getattr(hid, f).restype = ctypes.c_long
            hid.HidP_GetUsageValue.argtypes = [ctypes.c_int, W.USHORT, W.USHORT, W.USHORT, ctypes.POINTER(ctypes.c_ulong), ctypes.c_void_p, ctypes.c_void_p, ctypes.c_ulong]
            hid.HidP_GetUsages.argtypes = [ctypes.c_int, W.USHORT, W.USHORT, ctypes.POINTER(ctypes.c_ushort), ctypes.POINTER(ctypes.c_ulong), ctypes.c_void_p, ctypes.c_void_p, ctypes.c_ulong]
            hdr_size = ctypes.sizeof(RAWINPUTHEADER)

            def device(h):
                d = self.devices.get(h)
                if d is None:
                    sz = W.UINT(0); u32.GetRawInputDeviceInfoW(h, RIDI_PREPARSEDDATA, None, ctypes.byref(sz))
                    buf = ctypes.create_string_buffer(sz.value)
                    u32.GetRawInputDeviceInfoW(h, RIDI_PREPARSEDDATA, buf, ctypes.byref(sz))
                    d = Device(hid, W, HIDP_CAPS, HIDP_VALUE_CAPS, buf); d._buf = buf
                    self.devices[h] = d; self.asm[h] = Assembler(self.emit); self.has_size = self.has_size or d.has_size
                return d

            def on_input(lparam):
                sz = W.UINT(0); u32.GetRawInputData(lparam, RID_INPUT, None, ctypes.byref(sz), hdr_size)
                buf = ctypes.create_string_buffer(sz.value)
                if u32.GetRawInputData(lparam, RID_INPUT, buf, ctypes.byref(sz), hdr_size) != sz.value: return
                hdr = RAWINPUTHEADER.from_buffer_copy(buf, 0)
                if hdr.dwType != 2: return                        # RIM_TYPEHID
                size_hid, count = ctypes.c_uint32.from_buffer_copy(buf, hdr_size).value, ctypes.c_uint32.from_buffer_copy(buf, hdr_size + 4).value
                d = device(hdr.hDevice)
                for i in range(count):
                    off = hdr_size + 8 + i * size_hid
                    rep = ctypes.create_string_buffer(buf.raw[off:off + size_hid], size_hid)
                    r = d.parse(rep, size_hid)
                    if r: self.asm[hdr.hDevice].report(*r)

            def proc(hwnd, msg, wp, lp):
                if msg == WM_INPUT:
                    try: on_input(lp)
                    except Exception: pass
                return u32.DefWindowProcW(hwnd, msg, wp, lp)
            self._proc = WNDPROC(proc)

            class WNDCLASSW(ctypes.Structure):
                _fields_ = [('style', W.UINT), ('lpfnWndProc', WNDPROC), ('cbClsExtra', ctypes.c_int), ('cbWndExtra', ctypes.c_int), ('hInstance', W.HINSTANCE),
                            ('hIcon', W.HICON), ('hCursor', W.HANDLE), ('hbrBackground', W.HBRUSH), ('lpszMenuName', W.LPCWSTR), ('lpszClassName', W.LPCWSTR)]
            wc = WNDCLASSW(); wc.lpfnWndProc = self._proc; wc.hInstance = k32.GetModuleHandleW(None); wc.lpszClassName = 'MedSimTrackpad'
            u32.RegisterClassW(ctypes.byref(wc))
            hwnd = u32.CreateWindowExW(0, 'MedSimTrackpad', 'MedSimTrackpad', 0, 0, 0, 0, 0, W.HWND(HWND_MESSAGE), None, wc.hInstance, None)
            rid = RAWINPUTDEVICE(PG_DIGI, 0x05, RIDEV_INPUTSINK, hwnd)
            if not u32.RegisterRawInputDevices(ctypes.byref(rid), 1, ctypes.sizeof(rid)): return
            self.ok = True
            msg = W.MSG()
            while u32.GetMessageW(ctypes.byref(msg), None, 0, 0) > 0:
                u32.TranslateMessage(ctypes.byref(msg)); u32.DispatchMessageW(ctypes.byref(msg))
        except Exception:
            self.ok = False
