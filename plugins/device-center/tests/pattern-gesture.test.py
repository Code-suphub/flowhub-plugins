from contextlib import ExitStack
import importlib.util
from pathlib import Path
import subprocess
import sys
import unittest
from unittest.mock import Mock, patch


path = Path(__file__).resolve().parents[1] / "native" / "pattern-gesture.py"
spec = importlib.util.spec_from_file_location("pattern_gesture", path)
gesture = importlib.util.module_from_spec(spec)
with patch.object(sys, "argv", [str(path), "adb", "fixture", "fixture"]):
    spec.loader.exec_module(gesture)

PATTERN = bytes([1, 4, 7, 8])
INTERRUPTED = gesture.GestureReceipt(False, True, "move:InputRejected")
DELIVERED = gesture.GestureReceipt(True, False, "")
UNKNOWN = gesture.GestureReceipt(False, False, "up:InputRejected")


class PatternStatusTest(unittest.TestCase):
    def test_lock_status_never_reads_or_sends_a_pattern(self):
        devices = b"List of devices attached\nfixture\tdevice model:fixture transport_id:42\n"
        for locked, message in [(True, "locked"), (False, "unlocked")]:
            with self.subTest(locked=locked), patch.object(gesture.subprocess, "check_output", return_value=devices), \
                 patch.object(gesture, "verify_device") as verify, patch.object(gesture, "device_locked", return_value=locked), \
                 patch.object(gesture.sys, "stdin", None), patch.object(gesture, "submit") as submit, \
                 patch("builtins.print") as output:
                gesture.run(lock_status=True)
                verify.assert_called_once()
                submit.assert_not_called()
                output.assert_called_once_with(message)


class PatternRetryTest(unittest.TestCase):
    def setUp(self):
        patches = ExitStack()
        self.addCleanup(patches.close)
        for name, value in (
            ("verify_device", Mock()),
            ("prepare_pattern_page", Mock(side_effect=[(0, 0, 300, 300), (60, 30, 360, 330)])),
            ("keyguard_visible", Mock(return_value=True)),
            ("device_locked", Mock(return_value=True)),
        ):
            patches.enter_context(patch.object(gesture, name, value))
        patches.enter_context(patch.object(gesture.time, "sleep"))

    def test_retry_rechecks_device_and_recalculates_coordinates_once(self):
        sent = []

        def capture(data, helper):
            sent.append(bytes(data))
            return INTERRUPTED if len(sent) == 1 else DELIVERED

        with patch.object(gesture, "send_pattern", side_effect=capture), self.assertRaisesRegex(RuntimeError, "手势已送达"):
            gesture.submit(PATTERN, "fixture")
        self.assertEqual(len(sent), 2)
        self.assertNotEqual(sent[0], sent[1])
        self.assertEqual(gesture.prepare_pattern_page.call_count, 2)
        self.assertEqual(gesture.verify_device.call_count, 4)

    def test_repeated_interruption_stops_after_second_attempt(self):
        with patch.object(gesture, "send_pattern", return_value=INTERRUPTED) as send:
            with self.assertRaisesRegex(RuntimeError, "已重试一次"):
                gesture.submit(PATTERN, "fixture")
            self.assertEqual(send.call_count, 2)

    def test_no_retry_after_submission_or_unknown_result(self):
        for receipt in (DELIVERED, UNKNOWN):
            with self.subTest(receipt=receipt), patch.object(gesture, "send_pattern", return_value=receipt) as send:
                with self.assertRaises(RuntimeError):
                    gesture.submit(PATTERN, "fixture")
                send.assert_called_once()

    def test_no_retry_if_phone_unlocked(self):
        gesture.keyguard_visible.side_effect = [True] + [False] * 13
        gesture.device_locked.side_effect = [True] + [False] * 13
        with patch.object(gesture, "send_pattern", return_value=INTERRUPTED) as send:
            with self.assertRaisesRegex(RuntimeError, "缺少手势回执"):
                gesture.submit(PATTERN, "fixture")
            send.assert_called_once()

    def test_interruption_receipt_requires_explicit_helper_confirmation(self):
        marker = b"gesture-interrupted-before-up\n"
        cases = [
            (1, marker, b"move:InputRejected\n", True),
            (1, b"", b"move:InputRejected\n", False),
            (1, marker, b"up:InputRejected\n", False),
            (0, marker, b"move:InputRejected\n", False),
        ]
        for code, stdout, stderr, retry in cases:
            with self.subTest(code=code, stdout=stdout, stderr=stderr):
                reply = subprocess.CompletedProcess([], code, stdout, stderr)
                with patch.object(gesture.subprocess, "run", return_value=reply):
                    self.assertEqual(gesture.send_pattern(bytearray(), "fixture").interrupted, retry)

    def test_screen_lease_wraps_attempt_and_releases_on_error(self):
        lease = Mock()
        lease.stdout.readline.return_value = b"screen-lease-ready\n"
        with patch.object(gesture.subprocess, "Popen", return_value=lease), patch.object(
            gesture.select, "select", return_value=([lease.stdout], [], [])
        ):
            with self.assertRaisesRegex(RuntimeError, "fixture failure"):
                with gesture.keep_screen_on("fixture"):
                    lease.stdin.close.assert_not_called()
                    raise RuntimeError("fixture failure")
        lease.stdin.close.assert_called_once()
        lease.wait.assert_called_once_with(timeout=2)

    def test_unavailable_screen_lease_preserves_existing_wake_flow(self):
        lease = Mock()
        with patch.object(gesture.subprocess, "Popen", return_value=lease), patch.object(
            gesture.select, "select", return_value=([], [], [])
        ):
            with gesture.keep_screen_on("fixture"):
                lease.stdin.close.assert_called_once()
        lease.stdin.close.assert_called_once()


if __name__ == "__main__":
    unittest.main()
