# MedSim Lab

Hospital equipment simulator for role-play at home: a surgical robot console, bedside and exam devices on the tablet, and a doctor workstation. One computer runs the app; tablets on the same Wi-Fi become the devices.

- **Surgeon console** (computer): drive a four-arm surgical robot through laparoscopic and cardiac cases — appendectomy, hernia repair, cholecystectomy, Meckel's diverticulum, ovarian cyst, partial nephrectomy, ASD closure, mitral repair. Beginner highlights or a pro mode with tissue damage and hand-thrown sutures.
- **Bedside** (tablet laid on the patient): the scrub nurse preps the skin, makes the incisions, docks the robot, swaps instruments, cleans the scope, suctions and closes up.
- **Exam devices** (tablet): X-ray, blood draw, ultrasound, CT.
- **Doctor workstation** (computer): admit patients, chart observations with NEWS2, order tests, read results, write notes and book theatre.

English and Chinese.

## Download

Get the latest build for macOS, Windows or Linux from [Releases](../../releases). Open the app, then on the tablet open Safari at the address the app shows.

On a Mac with a trackpad the console reads multi-finger input: bottom-left drives arm 1, bottom-right arm 2, top-middle arm 3, top corners are the cut (Q) and coag (E) pedals.

## Run from source

```bash
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/python desktop.py
```

Build: `pyinstaller MedSimLab.spec`. On macOS first build the trackpad helper with `swiftc -O trackpad/main.swift -o trackpad/robosurgeon-trackpad`.

This is a game. It is not medical training software.

Uses [three.js](https://threejs.org) (MIT, `public/vendor/three/LICENSE`).
