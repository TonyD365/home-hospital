// Trackpad helper: reads every finger on the Mac trackpad (position on the pad itself)
// and streams it to the RoboSurgeon server, so the left half of the pad drives the
// left instrument and the right half drives Arm 2.
import Foundation

let port = CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "3000"

// ---- private MultitouchSupport framework (same one the system uses for gestures) ----
guard let mt = dlopen("/System/Library/PrivateFrameworks/MultitouchSupport.framework/MultitouchSupport", RTLD_NOW) else {
  print("Could not load MultitouchSupport"); exit(1)
}
typealias CreateList = @convention(c) () -> Unmanaged<CFArray>
typealias Callback = @convention(c) (UnsafeMutableRawPointer?, UnsafeMutableRawPointer?, Int32, Double, Int32) -> Int32
typealias Register = @convention(c) (UnsafeMutableRawPointer?, Callback) -> Void
typealias Start = @convention(c) (UnsafeMutableRawPointer?, Int32) -> Void
let createList = unsafeBitCast(dlsym(mt, "MTDeviceCreateList"), to: CreateList.self)
let register = unsafeBitCast(dlsym(mt, "MTRegisterContactFrameCallback"), to: Register.self)
let start = unsafeBitCast(dlsym(mt, "MTDeviceStart"), to: Start.self)

// ---- websocket to the game server ----
var ws: URLSessionWebSocketTask?
var connected = false
func connect() {
  let t = URLSession.shared.webSocketTask(with: URL(string: "ws://127.0.0.1:\(port)/ws")!)
  ws = t; t.resume()
  t.send(.string("{\"t\":\"hello\",\"role\":\"trackpad\"}")) { err in
    connected = err == nil
    if err == nil { print("Connected to the game. Left half of the trackpad = left hand, right half = right hand (Arm 2).") }
  }
  func listen() {
    t.receive { r in
      if case .failure = r { connected = false; print("Server connection lost, retrying…"); DispatchQueue.main.asyncAfter(deadline: .now() + 2) { connect() }; return }
      listen()
    }
  }
  listen()
}

// Finger struct is 96 bytes: identifier @16, state @20, normalized x @32, y @36, size @48
var lastSend = 0.0
let cb: Callback = { _, data, n, ts, _ in
  guard connected, let data = data else { return 0 }
  if ts - lastSend < 1.0 / 90.0 && n > 0 { return 0 }
  lastSend = ts
  var parts: [String] = []
  for i in 0..<Int(n) {
    let f = data.advanced(by: i * 96)
    let id = f.load(fromByteOffset: 16, as: Int32.self)
    let state = f.load(fromByteOffset: 20, as: Int32.self)
    let x = f.load(fromByteOffset: 32, as: Float.self)
    let y = f.load(fromByteOffset: 36, as: Float.self)
    let size = f.load(fromByteOffset: 48, as: Float.self)
    if state < 3 || state > 5 { continue } // only fingers actually touching
    parts.append(String(format: "[%d,%.4f,%.4f,%.3f]", id, x, y, size))
  }
  ws?.send(.string("{\"t\":\"tp\",\"f\":[\(parts.joined(separator: ","))]}")) { _ in }
  return 0
}

let devices = createList().takeUnretainedValue() as [AnyObject]
if devices.isEmpty { print("No trackpad found"); exit(1) }
for d in devices {
  let p = Unmanaged.passUnretained(d).toOpaque()
  register(p, cb)
  start(p, 0)
}
print("Trackpad helper running (\(devices.count) device(s)). Keep this window open while you operate.")
connect()
// exit when the app that launched us goes away (orphaned -> re-parented to launchd)
let parent = getppid()
Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { _ in if getppid() != parent { exit(0) } }
RunLoop.main.run()
