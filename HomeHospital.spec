# PyInstaller spec — builds the desktop app on macOS, Windows and Linux.
import os, sys
datas = [('public', 'public'), ('server.py', '.')]
if sys.platform == 'darwin' and os.path.exists('trackpad/robosurgeon-trackpad'):
    datas.append(('trackpad/robosurgeon-trackpad', 'trackpad'))
icon = {'darwin': 'build/icon.icns', 'win32': 'build/icon.ico'}.get(sys.platform)
icon = icon if icon and os.path.exists(icon) else None
a = Analysis(['desktop.py'], datas=datas, hiddenimports=['server'], excludes=['tkinter'])
pyz = PYZ(a.pure)
exe = EXE(pyz, a.scripts, [], exclude_binaries=True, name='Home Hospital', console=False, icon=icon)
coll = COLLECT(exe, a.binaries, a.datas, name='Home Hospital')
if sys.platform == 'darwin':
    app = BUNDLE(coll, name='Home Hospital.app', icon=icon, bundle_identifier='io.github.homehospital',
                 info_plist={'NSLocalNetworkUsageDescription': 'iPads on your Wi-Fi connect to the hospital server.',
                             'NSHighResolutionCapable': True, 'CFBundleShortVersionString': '1.0.0'})
