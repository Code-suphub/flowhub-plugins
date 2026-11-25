from contextlib import contextmanager
from pathlib import Path
import hashlib
import re
import secrets
import select
import struct
import subprocess
import sys
import time
from typing import NamedTuple
from xml.etree import ElementTree

ADB, DEVICE, identity = sys.argv[1:4]
IDENTITY = identity.encode("ascii")
JAR = Path(__file__).with_name("pattern-gesture.jar")
PATTERN_VIEW = "com.android.systemui:id/lockPatternView"
transport = None

class PatternPageUnavailable(RuntimeError):
    pass

class GestureReceipt(NamedTuple):
    delivered: bool
    interrupted: bool
    detail: str

def gesture_command(helper, option=""):
    return [
        ADB, "-t", transport, "shell", "-T",
        f"CLASSPATH={helper} app_process /system/bin Gesture{option}",
    ]

def close_screen_lease(process):
    process.stdin.close()
    try:
        process.wait(timeout=2)
    except subprocess.TimeoutExpired:
        process.kill()
        process.wait()
    finally:
        process.stdout.close()

@contextmanager
def keep_screen_on(helper):
    try:
        process = subprocess.Popen(
            gesture_command(helper, " --keep-screen-on"), stdin=subprocess.PIPE,
            stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
        )
    except OSError:
        yield
        return
    try:
        readable, _, _ = select.select([process.stdout], [], [], 3)
        if not readable or process.stdout.readline().strip() != b"screen-lease-ready":
            close_screen_lease(process)
            process = None
        yield
    finally:
        if process is not None:
            close_screen_lease(process)

def adb(*args, stdin=None, timeout=8):
    if transport is None:
        raise RuntimeError("没有已验证的 K80 ADB 连接")
    return subprocess.run(
        [ADB, "-t", transport, *args],
        input=stdin if stdin is not None else b"",
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
        timeout=timeout,
        check=True,
    ).stdout

def send_pattern(data, helper):
    try:
        reply = subprocess.run(gesture_command(helper), input=data, capture_output=True, timeout=8)
    except subprocess.SubprocessError:
        return GestureReceipt(False, False, "")
    match = re.search(rb"(?m)^(input|lookup|down|move|up):([A-Za-z]+)\r?$", reply.stderr)
    detail = ":".join(item.decode("ascii") for item in match.groups()) if match else ""
    lines = reply.stdout.splitlines()
    delivered = reply.returncode == 0 and b"gesture-delivered" in lines
    interrupted = (
        reply.returncode == 1 and b"gesture-interrupted-before-up" in lines
        and b"gesture-delivered" not in lines and detail == "move:InputRejected"
    )
    return GestureReceipt(delivered, interrupted, detail)

def keyguard_visible(window=None):
    if window is None:
        window = adb("shell", "dumpsys", "window")
    flags = re.findall(rb"\bisKeyguardShowing=(true|false)\b", window)
    if not flags:
        raise RuntimeError("无法读取 K80 的锁屏状态")
    return b"true" in flags

def device_locked():
    trust = adb("shell", "dumpsys", "trust")
    row = next((line for line in trust.splitlines() if b"id=0," in line and b"(current):" in line), b"")
    flag = re.search(rb"\bdeviceLocked=([01])\b", row)
    if not flag:
        raise RuntimeError("无法读取 K80 的安全锁定状态")
    return flag.group(1) == b"1"

def pattern_bounds():
    path = "/data/local/tmp/flowhub-k80-pattern-" + secrets.token_hex(8) + ".xml"
    try:
        adb("shell", "uiautomator", "dump", path, timeout=12)
        try:
            tree = ElementTree.fromstring(adb("shell", "cat", path))
        except subprocess.CalledProcessError as error:
            raise PatternPageUnavailable("Android 还没有显示图案页") from error
    finally:
        try:
            adb("shell", "rm", "-f", path)
        except subprocess.SubprocessError:
            pass
    if tree.get("rotation") != "0":
        raise RuntimeError("请将 K80 转回竖屏")
    matches = [
        node for node in tree.iter("node")
        if node.get("package") == "com.android.systemui"
        and node.get("resource-id") == PATTERN_VIEW
        and node.get("enabled") == "true"
    ]
    if len(matches) != 1:
        raise PatternPageUnavailable("未能确认 K80 的系统图案页")
    coordinates = re.fullmatch(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]", matches[0].get("bounds", ""))
    if not coordinates:
        raise RuntimeError("无法确认图案网格的位置")
    left, top, right, bottom = map(int, coordinates.groups())
    if right - left < 100 or bottom - top < 100 or max(right, bottom) >= 32768:
        raise RuntimeError("图案网格位置无效")
    return left, top, right, bottom

def prepare_pattern_page():
    power = adb("shell", "dumpsys", "power")
    if b"mWakefulness=Awake" not in power:
        adb("shell", "input", "keyevent", "KEYCODE_WAKEUP")
    for _ in range(15):
        if b"mWakefulness=Awake" in power and b"mWakefulnessChanging=false" in power:
            break
        time.sleep(0.15)
        power = adb("shell", "dumpsys", "power")
    else:
        raise RuntimeError("K80 没有点亮屏幕")

    sizes = re.findall(rb"(?:Physical|Override) size: (\d+)x(\d+)", adb("shell", "wm", "size"))
    if not sizes:
        raise RuntimeError("无法确认 K80 的显示尺寸")
    width, height = map(int, sizes[-1])
    if not 0 < width < height:
        raise RuntimeError("请将 K80 转回竖屏")
    for attempt in range(3):
        window = adb("shell", "dumpsys", "window")
        if not keyguard_visible(window):
            raise RuntimeError("K80 当前已解锁。需要复测时请先锁屏。")
        try:
            return pattern_bounds()
        except PatternPageUnavailable:
            if attempt == 2 or not re.search(rb"mCurrentFocus=.*NotificationShade", window):
                raise PatternPageUnavailable("K80 已亮屏，系统图案页尚未出现。") from None
        adb("shell", "input", "swipe", str(width // 2), str(height * 84 // 100),
            str(width // 2), str(height * 31 // 100), "300")
        time.sleep(0.5)

def verify_device():
    if (adb("shell", "getprop", "ro.serialno").strip() != IDENTITY
            or adb("shell", "getprop", "ro.product.model").strip() != b"24117RK2CC"):
        raise RuntimeError("设备身份与 K80 不一致")

def run(lock_status=False):
    global transport
    devices = subprocess.check_output([ADB, "devices", "-l"], timeout=5)
    match = re.search(rb"(?m)^" + re.escape(DEVICE.encode()) + rb"[ \t]+device[ \t]+[^\r\n]*\btransport_id:(\d+)\b", devices)
    if not match:
        raise RuntimeError("K80 的 ADB 未连接，请在手机上解锁。")
    transport = match.group(1).decode("ascii")
    verify_device()
    if lock_status:
        print("locked" if device_locked() else "unlocked")
        return
    pattern = sys.stdin.buffer.read(10)
    if not 4 <= len(pattern) <= 9 or any(i > 8 for i in pattern) or len(set(pattern)) != len(pattern):
        raise RuntimeError("请用一次连续拖动连接至少四个点")
    helper = "/data/local/tmp/flowhub-pattern-" + secrets.token_hex(12) + ".jar"
    try:
        adb("push", str(JAR), helper)
        adb("shell", "chmod", "400", helper)
        expected = hashlib.sha256(JAR.read_bytes()).hexdigest().encode("ascii")
        if not adb("shell", "sha256sum", helper).startswith(expected + b" "):
            raise RuntimeError("手机的图案输入组件校验失败")
        with keep_screen_on(helper):
            submit(pattern, helper)
    finally:
        try:
            verify_device()
            adb("shell", "rm", "-f", helper)
        except (OSError, subprocess.SubprocessError, RuntimeError):
            pass

def attempt_gesture(pattern, helper):
    verify_device()
    left, top, right, bottom = prepare_pattern_page()
    verify_device()
    if not keyguard_visible() or not device_locked():
        raise RuntimeError("K80 的图案页已变化，手机未接收图案。")
    data = bytearray([len(pattern)])
    for index in pattern:
        row, column = divmod(index, 3)
        x = round(left + (column + 0.5) * (right - left) / 3)
        y = round(top + (row + 0.5) * (bottom - top) / 3)
        data.extend(struct.pack(">hh", x, y))
    try:
        return send_pattern(data, helper)
    finally:
        data[:] = bytes(len(data))
def submit(pattern, helper):
    receipt = attempt_gesture(pattern, helper)
    retried = False
    if receipt.interrupted and keyguard_visible() and device_locked():
        time.sleep(0.25)
        # Inspect the current grid again and use its new bounds, if it changed.
        # A lost or failed ACTION_UP receipt must never enter this branch.
        retried = True
        receipt = attempt_gesture(pattern, helper)
    for _ in range(12):
        if not keyguard_visible() and not device_locked():
            if receipt.delivered:
                print("K80 已确认解锁")
                return
            raise RuntimeError("K80 已解锁，但缺少手势回执。")
        time.sleep(0.25)
    if receipt.delivered:
        raise RuntimeError("图案手势已送达，K80 仍处于锁屏。")
    detail = f"（{receipt.detail}）" if receipt.detail else ""
    retry_note = "已重试一次，" if retried else ""
    raise RuntimeError(f"K80 仍处于锁屏，{retry_note}ADB 未确认手势送达{detail}。")

if __name__ == "__main__":
    try:
        run(lock_status=sys.argv[4:] == ["--lock-status"])
    except RuntimeError as error:
        sys.exit(str(error))
    except (OSError, subprocess.SubprocessError, ElementTree.ParseError, IndexError, ValueError):
        sys.exit("未能确认 K80 的系统图案页或手势结果")
