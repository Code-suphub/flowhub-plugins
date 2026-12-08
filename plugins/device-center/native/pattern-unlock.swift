import AppKit

guard CommandLine.arguments.count == 6 else { exit(2) }
let python = CommandLine.arguments[1]
let driver = Array(CommandLine.arguments.dropFirst(2))
let backendLease = FileHandle.standardInput

private let instruction = "按住鼠标，连续连接至少四个点。松开时提交一次。"

private struct VaultRequest: Encodable {
    let action: String
    var pattern: [UInt8]? = nil
}

private struct VaultResponse: Decodable {
    let state: String
    let pattern: [UInt8]?
    let error: String?
}

private final class VaultChannel {
    private var buffer = Data()
    private var pending: ((VaultResponse) -> Void)?

    func start() {
        backendLease.readabilityHandler = { [weak self] handle in
            let bytes = handle.availableData
            DispatchQueue.main.async {
                if bytes.isEmpty {
                    backendLease.readabilityHandler = nil
                    NSApp.terminate(nil)
                } else {
                    self?.receive(bytes)
                }
            }
        }
    }

    private func receive(_ bytes: Data) {
        buffer.append(bytes)
        guard let end = buffer.firstIndex(of: 10) else { return }
        let response = try? JSONDecoder().decode(VaultResponse.self, from: buffer[..<end])
        buffer.resetBytes(in: 0..<buffer.count)
        buffer.removeAll()
        let completion = pending
        pending = nil
        completion?(response ?? VaultResponse(state: "unavailable", pattern: nil, error: "无法读取本地图案存储"))
    }

    func send(_ request: VaultRequest, completion: @escaping (VaultResponse) -> Void) {
        do {
            var message = try JSONEncoder().encode(request)
            message.append(10)
            defer { message.resetBytes(in: 0..<message.count) }
            pending = completion
            try FileHandle.standardOutput.write(contentsOf: message)
        } catch {
            pending = nil
            completion(VaultResponse(state: "unavailable", pattern: nil, error: "无法连接本地图案存储"))
        }
    }
}

final class PatternGrid: NSView {
    var onSubmit: ((Data) -> Void)?
    var ready = false {
        didSet {
            if !ready {
                drawing = false
                previous = nil
                visited.removeAll(keepingCapacity: false)
            }
            needsDisplay = true
        }
    }
    private var drawing = false
    private var visited: [Int] = []
    private var previous: CGPoint?

    private var centers: [CGPoint] {
        let stepX = bounds.width / 4
        let stepY = bounds.height / 4
        return (0..<9).map { index -> CGPoint in
            let column = CGFloat(index % 3 + 1)
            let row = CGFloat(3 - index / 3)
            return CGPoint(x: stepX * column, y: stepY * row)
        }
    }

    override func draw(_ dirtyRect: NSRect) {
        super.draw(dirtyRect)
        let dots = centers
        if let first = visited.first {
            let trail = NSBezierPath()
            trail.move(to: dots[first])
            for index in visited.dropFirst() { trail.line(to: dots[index]) }
            if let previous { trail.line(to: previous) }
            trail.lineWidth = 3
            trail.lineCapStyle = .round
            NSColor.controlAccentColor.setStroke()
            trail.stroke()
        }
        for (index, position) in dots.enumerated() {
            let box = NSRect(x: position.x - 7, y: position.y - 7, width: 14, height: 14)
            let color = ready ? NSColor.secondaryLabelColor : NSColor.quaternaryLabelColor
            (visited.contains(index) ? NSColor.controlAccentColor : color).setFill()
            NSBezierPath(ovalIn: box).fill()
        }
    }

    private func record(_ event: NSEvent) {
        let position = convert(event.locationInWindow, from: nil)
        let start = previous ?? position
        let count = max(1, Int(ceil(hypot(position.x - start.x, position.y - start.y) / 6)))
        let dots = centers
        for n in 1...count {
            let progress = CGFloat(n) / CGFloat(count)
            let x = start.x + (position.x - start.x) * progress
            let y = start.y + (position.y - start.y) * progress
            if let index = dots.firstIndex(where: { hypot($0.x - x, $0.y - y) <= 14 }),
               !visited.contains(index) {
                visited.append(index)
            }
        }
        previous = position
        needsDisplay = true
    }

    override func mouseDown(with event: NSEvent) {
        guard ready else { return }
        drawing = true
        record(event)
    }

    override func mouseDragged(with event: NSEvent) {
        if drawing { record(event) }
    }

    override func mouseUp(with event: NSEvent) {
        guard drawing else { return }
        record(event)
        drawing = false
        previous = nil
        let path = Data(visited.map(UInt8.init))
        visited.removeAll(keepingCapacity: false)
        needsDisplay = true
        if path.count >= 4 {
            ready = false
            onSubmit?(path)
        }
    }
}

let application = NSApplication.shared
application.setActivationPolicy(.regular)
let window = NSWindow(
    contentRect: NSRect(x: 0, y: 0, width: 364, height: 421),
    styleMask: [.titled, .closable],
    backing: .buffered,
    defer: false
)
window.title = "FlowHub · K80 图案解锁"
window.isReleasedWhenClosed = false
window.center()
let status = NSTextField(wrappingLabelWithString: instruction)
status.frame = NSRect(x: 24, y: 79, width: 316, height: 52)
status.alignment = .center
status.maximumNumberOfLines = 2
let grid = PatternGrid(frame: NSRect(x: 25, y: 133, width: 314, height: 280))
window.contentView?.addSubview(grid)
window.contentView?.addSubview(status)
let remember = NSButton(checkboxWithTitle: "记住图案（登录 Mac 后可直接使用）", target: nil, action: nil)
remember.frame = NSRect(x: 24, y: 52, width: 316, height: 24)
remember.toolTip = "图案保存在当前 macOS 用户的本机数据目录。"
let primary = NSButton(title: "使用已保存图案", target: nil, action: nil)
primary.bezelStyle = .rounded
primary.frame = NSRect(x: 24, y: 12, width: 174, height: 30)
let forget = NSButton(title: "忘记图案", target: nil, action: nil)
forget.bezelStyle = .rounded
forget.frame = NSRect(x: 220, y: 12, width: 120, height: 30)
for control in [remember, primary, forget] {
    window.contentView?.addSubview(control)
}

private let channel = VaultChannel()
private var vaultState = "unavailable"
private var busy = true
private var unlocked = false
private var replayFailed = false
private var drawnFailed = false

func refreshControls() {
    remember.isHidden = unlocked || !["empty", "unreadable"].contains(vaultState)
    primary.title = unlocked ? "继续投屏" : drawnFailed ? "重新绘制" : "使用已保存图案"
    primary.isHidden = !(unlocked || drawnFailed || (!replayFailed && vaultState == "ready"))
    forget.isHidden = unlocked || !["ready", "unreadable"].contains(vaultState)
    for control in [remember, primary, forget] {
        control.isEnabled = !busy
    }
    grid.ready = !busy && !unlocked && !drawnFailed
}

private func request(_ operation: VaultRequest, completion: @escaping (VaultResponse) -> Void) {
    busy = true
    refreshControls()
    channel.send(operation) { response in
        vaultState = response.state
        busy = false
        completion(response)
        refreshControls()
    }
}

func runCheck(path: Data, completion: @escaping (Bool, String) -> Void) {
    let process = Process()
    process.executableURL = URL(fileURLWithPath: python)
    process.arguments = driver
    let input = Pipe()
    process.standardInput = input
    let output = Pipe()
    process.standardOutput = output
    process.standardError = output
    process.terminationHandler = { completed in
        let response = output.fileHandleForReading.readDataToEndOfFile()
        let result = String(decoding: response, as: UTF8.self).trimmingCharacters(in: .whitespacesAndNewlines)
        DispatchQueue.main.async {
            completion(completed.terminationStatus == 0, String(result.prefix(160)))
        }
    }
    do {
        try process.run()
        try input.fileHandleForWriting.write(contentsOf: path)
        try input.fileHandleForWriting.close()
    } catch {
        try? input.fileHandleForWriting.close()
        completion(false, "无法与 K80 通信")
    }
}

func completeUnlock() {
    print("unlocked")
    fflush(stdout)
    application.terminate(nil)
}

func submit(_ path: Data, rememberAfterUnlock: Bool = false, replayed: Bool = false) {
    busy = true
    refreshControls()
    status.stringValue = "正在唤醒 K80 并提交图案…"
    runCheck(path: path) { success, result in
        busy = false
        guard success else {
            status.stringValue = result.isEmpty ? "未能确认 K80 解锁" : result
            replayFailed = replayed
            drawnFailed = !replayed
            refreshControls()
            return
        }
        unlocked = true
        if rememberAfterUnlock {
            status.stringValue = "正在保存图案…"
            request(VaultRequest(action: "save", pattern: Array(path))) { response in
                if let error = response.error {
                    status.stringValue = "K80 已解锁。\(error)"
                } else {
                    completeUnlock()
                }
            }
        } else {
            completeUnlock()
        }
    }
}

grid.onSubmit = { path in
    submit(path, rememberAfterUnlock: !remember.isHidden && remember.state == .on)
}

final class AppDelegate: NSObject, NSApplicationDelegate {
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }

    @objc func usePattern() {
        guard !busy else { return }
        if unlocked {
            completeUnlock()
            return
        }
        if drawnFailed {
            drawnFailed = false
            status.stringValue = instruction
            refreshControls()
            return
        }
        guard !replayFailed, vaultState == "ready" else { return }
        request(VaultRequest(action: "load")) { response in
            if let pattern = response.pattern {
                submit(Data(pattern), replayed: true)
            } else {
                status.stringValue = response.error ?? "无法读取保存的图案"
            }
        }
    }

    @objc func forgetPattern() {
        request(VaultRequest(action: "forget")) { response in
            remember.state = .off
            replayFailed = false
            drawnFailed = false
            status.stringValue = response.error ?? instruction
        }
    }
}
let delegate = AppDelegate()
application.delegate = delegate
primary.target = delegate
primary.action = #selector(AppDelegate.usePattern)
forget.target = delegate
forget.action = #selector(AppDelegate.forgetPattern)
refreshControls()
window.makeKeyAndOrderFront(nil)
application.activate(ignoringOtherApps: true)
channel.start()
request(VaultRequest(action: "state")) { response in
    if response.state == "unreadable" {
        status.stringValue = "无法读取保存的图案。可以重新绘制或忘记图案。"
    } else if response.state == "ready" {
        status.stringValue = "可以使用已保存图案，也可以手动绘制。"
    }
}
application.run()
