#include <ApplicationServices/ApplicationServices.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

static void postKey(CGKeyCode keyCode) {
    CGEventRef keyDown = CGEventCreateKeyboardEvent(NULL, keyCode, true);
    CGEventRef keyUp = CGEventCreateKeyboardEvent(NULL, keyCode, false);
    if (keyDown && keyUp) {
        CGEventPost(kCGHIDEventTap, keyDown);
        CGEventPost(kCGHIDEventTap, keyUp);
        CFRelease(keyDown);
        CFRelease(keyUp);
    }
}

int main(int argc, char *argv[]) {
    if (argc < 2) return 1;
    const char *cmd = argv[1];

    if (strcmp(cmd, "lock") == 0) {
        return system("/usr/bin/pmset displaysleepnow");
    }

    if (strcmp(cmd, "move") == 0 && argc >= 4) {
        float dx = (float)atof(argv[2]);
        float dy = (float)atof(argv[3]);
        CGEventRef ourEvent = CGEventCreate(NULL);
        if (!ourEvent) return 1;
        CGPoint point = CGEventGetLocation(ourEvent);
        CFRelease(ourEvent);

        point.x += dx;
        point.y += dy;
        CGEventRef moveEvent = CGEventCreateMouseEvent(NULL, kCGEventMouseMoved, point, kCGMouseButtonLeft);
        if (moveEvent) {
            CGEventPost(kCGHIDEventTap, moveEvent);
            CFRelease(moveEvent);
        }
        return 0;
    }

    if (strcmp(cmd, "click") == 0 && argc >= 3) {
        CGEventRef ourEvent = CGEventCreate(NULL);
        if (!ourEvent) return 1;
        CGPoint point = CGEventGetLocation(ourEvent);
        CFRelease(ourEvent);

        if (strcmp(argv[2], "left") == 0) {
            CGEventRef down = CGEventCreateMouseEvent(NULL, kCGEventLeftMouseDown, point, kCGMouseButtonLeft);
            CGEventRef up = CGEventCreateMouseEvent(NULL, kCGEventLeftMouseUp, point, kCGMouseButtonLeft);
            if (down && up) {
                CGEventPost(kCGHIDEventTap, down);
                CGEventPost(kCGHIDEventTap, up);
                CFRelease(down);
                CFRelease(up);
            }
            return 0;
        }

        if (strcmp(argv[2], "right") == 0) {
            CGEventRef down = CGEventCreateMouseEvent(NULL, kCGEventRightMouseDown, point, kCGMouseButtonRight);
            CGEventRef up = CGEventCreateMouseEvent(NULL, kCGEventRightMouseUp, point, kCGMouseButtonRight);
            if (down && up) {
                CGEventPost(kCGHIDEventTap, down);
                CGEventPost(kCGHIDEventTap, up);
                CFRelease(down);
                CFRelease(up);
            }
            return 0;
        }

        if (strcmp(argv[2], "double") == 0) {
            for (int i = 0; i < 2; i++) {
                CGEventRef down = CGEventCreateMouseEvent(NULL, kCGEventLeftMouseDown, point, kCGMouseButtonLeft);
                CGEventRef up = CGEventCreateMouseEvent(NULL, kCGEventLeftMouseUp, point, kCGMouseButtonLeft);
                if (down && up) {
                    CGEventSetIntegerValueField(down, kCGMouseEventClickState, i + 1);
                    CGEventSetIntegerValueField(up, kCGMouseEventClickState, i + 1);
                    CGEventPost(kCGHIDEventTap, down);
                    CGEventPost(kCGHIDEventTap, up);
                    CFRelease(down);
                    CFRelease(up);
                }
                usleep(50000);
            }
            return 0;
        }
    }

    if (strcmp(cmd, "scroll") == 0 && argc >= 3) {
        int dy = atoi(argv[2]);
        CGEventRef scroll = CGEventCreateScrollWheelEvent(NULL, kCGScrollEventUnitLine, 1, dy);
        if (scroll) {
            CGEventPost(kCGHIDEventTap, scroll);
            CFRelease(scroll);
        }
        return 0;
    }

    if (strcmp(cmd, "key") == 0 && argc >= 3) {
        if (strcmp(argv[2], "left") == 0) {
            postKey(123); // Left arrow
            return 0;
        }
        if (strcmp(argv[2], "right") == 0) {
            postKey(124); // Right arrow
            return 0;
        }
        if (strcmp(argv[2], "space") == 0) {
            postKey(49); // Spacebar
            return 0;
        }
        if (strcmp(argv[2], "esc") == 0) {
            postKey(53); // Escape
            return 0;
        }
    }

    return 0;
}

