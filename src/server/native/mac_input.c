#include <ApplicationServices/ApplicationServices.h>
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

static void postKey(CGKeyCode keyCode) {
    CGEventSourceRef source = CGEventSourceCreate(kCGEventSourceStateCombinedSessionState);
    CGEventRef keyDown = CGEventCreateKeyboardEvent(source, keyCode, true);
    CGEventRef keyUp = CGEventCreateKeyboardEvent(source, keyCode, false);
    if (keyDown && keyUp) {
        CGEventPost(kCGHIDEventTap, keyDown);
        CGEventPost(kCGSessionEventTap, keyDown);
        usleep(15000);
        CGEventPost(kCGHIDEventTap, keyUp);
        CGEventPost(kCGSessionEventTap, keyUp);
        CFRelease(keyDown);
        CFRelease(keyUp);
    }
    if (source) CFRelease(source);
}

static void handleMove(float dx, float dy) {
    CGEventSourceRef source = CGEventSourceCreate(kCGEventSourceStateCombinedSessionState);
    CGEventRef ourEvent = CGEventCreate(source);
    if (!ourEvent) {
        if (source) CFRelease(source);
        return;
    }
    CGPoint point = CGEventGetLocation(ourEvent);
    CFRelease(ourEvent);

    float dist = sqrtf(dx * dx + dy * dy);
    if (dist > 16.0f) {
        int steps = (int)(dist / 8.0f);
        if (steps > 4) steps = 4;
        float stepX = dx / (float)steps;
        float stepY = dy / (float)steps;
        for (int i = 0; i < steps; i++) {
            point.x += stepX;
            point.y += stepY;
            CGWarpMouseCursorPosition(point);
            usleep(1000); // 1ms smooth glide
        }
    } else {
        point.x += dx;
        point.y += dy;
        CGWarpMouseCursorPosition(point);
    }

    CGEventRef moveEvent = CGEventCreateMouseEvent(source, kCGEventMouseMoved, point, kCGMouseButtonLeft);
    if (moveEvent) {
        CGEventPost(kCGHIDEventTap, moveEvent);
        CGEventPost(kCGSessionEventTap, moveEvent);
        CFRelease(moveEvent);
    }
    if (source) CFRelease(source);
}

static void handleClick(const char *btn) {
    CGEventSourceRef source = CGEventSourceCreate(kCGEventSourceStateCombinedSessionState);
    CGEventRef ourEvent = CGEventCreate(source);
    if (!ourEvent) {
        if (source) CFRelease(source);
        return;
    }
    CGPoint point = CGEventGetLocation(ourEvent);
    CFRelease(ourEvent);

    if (strcmp(btn, "left") == 0) {
        CGEventRef down = CGEventCreateMouseEvent(source, kCGEventLeftMouseDown, point, kCGMouseButtonLeft);
        CGEventRef up = CGEventCreateMouseEvent(source, kCGEventLeftMouseUp, point, kCGMouseButtonLeft);
        if (down && up) {
            CGEventSetIntegerValueField(down, kCGMouseEventClickState, 1);
            CGEventSetIntegerValueField(up, kCGMouseEventClickState, 1);
            CGEventPost(kCGHIDEventTap, down);
            CGEventPost(kCGSessionEventTap, down);
            usleep(18000); // 18ms genuine human click duration
            CGEventPost(kCGHIDEventTap, up);
            CGEventPost(kCGSessionEventTap, up);
            CFRelease(down);
            CFRelease(up);
        }
    } else if (strcmp(btn, "right") == 0) {
        CGEventRef down = CGEventCreateMouseEvent(source, kCGEventRightMouseDown, point, kCGMouseButtonRight);
        CGEventRef up = CGEventCreateMouseEvent(source, kCGEventRightMouseUp, point, kCGMouseButtonRight);
        if (down && up) {
            CGEventSetIntegerValueField(down, kCGMouseEventClickState, 1);
            CGEventSetIntegerValueField(up, kCGMouseEventClickState, 1);
            CGEventPost(kCGHIDEventTap, down);
            CGEventPost(kCGSessionEventTap, down);
            usleep(18000); // 18ms genuine human click duration
            CGEventPost(kCGHIDEventTap, up);
            CGEventPost(kCGSessionEventTap, up);
            CFRelease(down);
            CFRelease(up);
        }
    } else if (strcmp(btn, "double") == 0) {
        for (int i = 0; i < 2; i++) {
            CGEventRef down = CGEventCreateMouseEvent(source, kCGEventLeftMouseDown, point, kCGMouseButtonLeft);
            CGEventRef up = CGEventCreateMouseEvent(source, kCGEventLeftMouseUp, point, kCGMouseButtonLeft);
            if (down && up) {
                CGEventSetIntegerValueField(down, kCGMouseEventClickState, i + 1);
                CGEventSetIntegerValueField(up, kCGMouseEventClickState, i + 1);
                CGEventPost(kCGHIDEventTap, down);
                CGEventPost(kCGSessionEventTap, down);
                usleep(15000);
                CGEventPost(kCGHIDEventTap, up);
                CGEventPost(kCGSessionEventTap, up);
                CFRelease(down);
                CFRelease(up);
            }
            usleep(40000);
        }
    }
    if (source) CFRelease(source);
}

static void handleScroll(int dy) {
    CGEventRef scroll = CGEventCreateScrollWheelEvent(NULL, kCGScrollEventUnitLine, 1, dy);
    if (scroll) {
        CGEventPost(kCGHIDEventTap, scroll);
        CGEventPost(kCGSessionEventTap, scroll);
        CFRelease(scroll);
    }
}

static void handleKey(const char *key) {
    if (strcmp(key, "left") == 0) postKey(123);
    else if (strcmp(key, "right") == 0) postKey(124);
    else if (strcmp(key, "space") == 0) postKey(49);
    else if (strcmp(key, "esc") == 0) postKey(53);
}

static void checkAccessibility(int prompt) {
    if (prompt) {
        const void *keys[] = { kAXTrustedCheckOptionPrompt };
        const void *values[] = { kCFBooleanTrue };
        CFDictionaryRef options = CFDictionaryCreate(
            kCFAllocatorDefault, keys, values, 1,
            &kCFCopyStringDictionaryKeyCallBacks,
            &kCFTypeDictionaryValueCallBacks
        );
        AXIsProcessTrustedWithOptions(options);
        CFRelease(options);
        system("open \"x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility\"");
    } else {
        AXIsProcessTrusted();
    }
}

int main(int argc, char *argv[]) {
    // Disable stdout buffering for responsive IPC
    setvbuf(stdout, NULL, _IONBF, 0);
    setvbuf(stdin, NULL, _IONBF, 0);

    // Daemon mode: processes stream of commands via stdin without fork overhead
    if (argc > 1 && strcmp(argv[1], "daemon") == 0) {
        printf("READY\n");
        char line[256];
        while (fgets(line, sizeof(line), stdin)) {
            char cmd[32];
            char arg1[64];
            char arg2[64];
            int n = sscanf(line, "%31s %63s %63s", cmd, arg1, arg2);
            if (n <= 0) continue;

            if (strcmp(cmd, "move") == 0 && n >= 3) {
                handleMove((float)atof(arg1), (float)atof(arg2));
            } else if (strcmp(cmd, "click") == 0 && n >= 2) {
                handleClick(arg1);
            } else if (strcmp(cmd, "scroll") == 0 && n >= 2) {
                handleScroll(atoi(arg1));
            } else if (strcmp(cmd, "key") == 0 && n >= 2) {
                handleKey(arg1);
            } else if (strcmp(cmd, "prompt_ax") == 0) {
                checkAccessibility(1);
            } else if (strcmp(cmd, "ping") == 0) {
                printf("PONG\n");
            } else if (strcmp(cmd, "quit") == 0) {
                break;
            }
        }
        return 0;
    }

    // CLI one-shot fallback
    if (argc < 2) return 1;
    const char *cmd = argv[1];

    if (strcmp(cmd, "lock") == 0) {
        return system("/usr/bin/pmset displaysleepnow");
    }

    if (strcmp(cmd, "move") == 0 && argc >= 4) {
        handleMove((float)atof(argv[2]), (float)atof(argv[3]));
        return 0;
    }

    if (strcmp(cmd, "click") == 0 && argc >= 3) {
        handleClick(argv[2]);
        return 0;
    }

    if (strcmp(cmd, "scroll") == 0 && argc >= 3) {
        handleScroll(atoi(argv[2]));
        return 0;
    }

    if (strcmp(cmd, "key") == 0 && argc >= 3) {
        handleKey(argv[2]);
        return 0;
    }

    if (strcmp(cmd, "prompt_ax") == 0) {
        checkAccessibility(1);
        return 0;
    }

    return 0;
}
