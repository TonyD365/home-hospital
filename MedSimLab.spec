# PyInstaller spec — builds the desktop app on macOS, Windows and Linux.
import os, sys
datas = [('public', 'public'), ('server.py', '.'), ('wintrackpad.py', '.')]
if sys.platform == 'darwin' and os.path.exists('trackpad/robosurgeon-trackpad'):
    datas.append(('trackpad/robosurgeon-trackpad', 'trackpad'))
icon = {'darwin': 'build/icon.icns', 'win32': 'build/icon.ico'}.get(sys.platform)
icon = icon if icon and os.path.exists(icon) else None
a = Analysis(['desktop.py'], datas=datas, hiddenimports=['server', 'wintrackpad'], excludes=['tkinter'])
pyz = PYZ(a.pure)
exe = EXE(pyz, a.scripts, [], exclude_binaries=True, name='MedSim Lab', console=False, icon=icon)
coll = COLLECT(exe, a.binaries, a.datas, name='MedSim Lab')
if sys.platform == 'darwin':
    app = BUNDLE(coll, name='MedSim Lab.app', icon=icon, bundle_identifier='io.github.medsimlab',
                 info_plist={'NSLocalNetworkUsageDescription': 'iPads on your Wi-Fi connect to the hospital server.',
                             'NSHighResolutionCapable': True, 'CFBundleShortVersionString': '1.0.0'})
