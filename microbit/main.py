# ShakingRun SR1 - BBC micro:bit V1/V2, USB serial only.
from microbit import (Image, accelerometer, button_a, button_b, display,
                      running_time, sleep, uart)

uart.init(baudrate=115200)
try:
    accelerometer.set_range(4)
except (AttributeError, ValueError):
    pass  # Keep the default range on older runtimes.
display.show(Image.YES)

while True:
    # Keep even a wrapped V1 small integer nonnegative.
    t = running_time() & 0x3fffffff
    x, y, z = accelerometer.get_values()
    a = int(button_a.is_pressed())
    b = int(button_b.is_pressed())
    line = "SR1,%d,%d,%d,%d,%d,%d\n" % (t, x, y, z, a, b)
    uart.write(bytes(line, 'utf-8'))  # V1 omits str.encode().
    sleep(25)
