import android.content.Context;
import android.os.Binder;
import android.os.IBinder;
import android.os.PowerManager;
import android.os.SystemClock;
import android.os.WorkSource;
import android.view.InputDevice;
import android.view.InputEvent;
import android.view.MotionEvent;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.util.Arrays;

/** Receives one set of pixel positions on stdin and submits one continuous touch. */
public final class Gesture {
    private static final class InputRejected extends Exception {}
    private static final long SCREEN_LEASE_MS = 45_000;

    @SuppressWarnings("deprecation")
    private static void keepScreenOn() throws Exception {
        Class<?> services = Class.forName("android.os.ServiceManager");
        IBinder binder = (IBinder) services.getMethod("getService", String.class).invoke(null, Context.POWER_SERVICE);
        Class<?> power = Class.forName("android.os.IPowerManager");
        Object manager = Class.forName("android.os.IPowerManager$Stub")
                .getMethod("asInterface", IBinder.class).invoke(null, binder);
        Method acquire = power.getMethod("acquireWakeLock", IBinder.class, int.class, String.class, String.class,
                WorkSource.class, String.class, int.class, Class.forName("android.os.IWakeLockCallback"));
        Method release = power.getMethod("releaseWakeLock", IBinder.class, int.class);
        IBinder lease = new Binder();
        acquire.invoke(manager, lease, PowerManager.SCREEN_BRIGHT_WAKE_LOCK,
                "FlowHub:K80Pattern", "com.android.shell", null, null, 0, null);
        try {
            Thread reader = new Thread(() -> {
                try {
                    System.in.read();
                } catch (java.io.IOException ignored) {
                    // A closed ADB session also ends the lease.
                }
            }, "flowhub-screen-lease");
            reader.setDaemon(true);
            reader.start();
            System.out.println("screen-lease-ready");
            reader.join(SCREEN_LEASE_MS);
        } finally {
            release.invoke(manager, lease, 0);
        }
    }

    private static void send(Object manager, Method inject, long down,
            int action, float x, float y) throws Exception {
        MotionEvent event = MotionEvent.obtain(down, SystemClock.uptimeMillis(), action, x, y, 0);
        try {
            event.setSource(InputDevice.SOURCE_TOUCHSCREEN);
            if (!(boolean) inject.invoke(manager, event, 2)) throw new InputRejected();
        } finally {
            event.recycle();
        }
    }

    public static void main(String[] args) {
        if (args.length == 1 && args[0].equals("--keep-screen-on")) {
            try {
                keepScreenOn();
                System.exit(0);
            } catch (Exception | LinkageError error) {
                System.exit(1);
            }
        }
        byte[] points = new byte[36];
        String stage = "input";
        int result = 0;
        try {
            int count = System.in.read();
            if (count < 4 || count > 9 || System.in.readNBytes(points, 0, count * 4) != count * 4)
                throw new IllegalArgumentException();
            java.nio.ByteBuffer coordinates = java.nio.ByteBuffer.wrap(points);
            stage = "lookup";
            Class<?> type = Class.forName("android.hardware.input.InputManagerGlobal");
            Object manager = type.getMethod("getInstance").invoke(null);
            Method inject = type.getMethod("injectInputEvent", InputEvent.class, int.class);
            if (args.length == 1 && args[0].equals("--probe")) {
                MotionEvent probe = MotionEvent.obtain(0, 0, MotionEvent.ACTION_DOWN, 0, 0, 0);
                probe.recycle();
                System.out.println("probe-ready");
                return;
            }
            float x = coordinates.getShort();
            float y = coordinates.getShort();
            long down = SystemClock.uptimeMillis();
            stage = "down";
            send(manager, inject, down, MotionEvent.ACTION_DOWN, x, y);
            try {
                stage = "move";
                for (int i = 1; i < count; i++) {
                    float nextX = coordinates.getShort();
                    float nextY = coordinates.getShort();
                    for (int step = 1; step <= 10; step++) {
                        Thread.sleep(12);
                        float fraction = step / 10f;
                        send(manager, inject, down, MotionEvent.ACTION_MOVE,
                                x + (nextX - x) * fraction, y + (nextY - y) * fraction);
                    }
                    x = nextX;
                    y = nextY;
                }
                stage = "up";
                send(manager, inject, down, MotionEvent.ACTION_UP, x, y);
                System.out.println("gesture-delivered");
            } catch (Exception | LinkageError error) {
                try {
                    send(manager, inject, down, MotionEvent.ACTION_CANCEL, x, y);
                } catch (Exception | LinkageError cancelError) {
                    error.addSuppressed(cancelError);
                }
                if ("move".equals(stage) && error instanceof InputRejected) {
                    // No ACTION_UP has been sent. The caller may start a new
                    // gesture after rechecking the device and pattern view.
                    System.out.println("gesture-interrupted-before-up");
                }
                throw error;
            }
        } catch (Exception | LinkageError error) {
            Throwable cause = error instanceof InvocationTargetException ? error.getCause() : error;
            System.err.println(stage + ":" + cause.getClass().getSimpleName());
            result = 1;
        } finally {
            Arrays.fill(points, (byte) 0);
        }
        if (result != 0) System.exit(result);
    }
}
