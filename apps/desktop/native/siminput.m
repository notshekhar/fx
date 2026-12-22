// oren-siminput: touches, buttons and keys for one iOS Simulator.
//
// `xcrun simctl` boots, installs, opens URLs and takes screenshots, but has no
// input. Simulator.app sends input as SimulatorKit's private Indigo HID
// messages; this helper does the same, as idb and Radon do. Both frameworks
// are dlopen'd from the Xcode the caller names, so nothing links against a
// private framework at build time.
//
// Usage: oren-siminput <developer-dir> <udid>
// It prints "ready", then answers "ok" or "error: <why>" to each line on stdin:
//   down|move|up <x> <y>            touch, x/y as 0..1 of the screen
//   swipe <x1> <y1> <x2> <y2> <ms>  a drag from one point to another
//   button <home|lock|side|siri>    press and release
//   key <hid-usage> [shift]         press and release one key
//
// Private API: an Xcode update can change these signatures. MEASURED on Xcode
// 26.5: IndigoHIDMessageForMouseNSEvent takes the screen size in d0/d1, turns
// the point into a ratio itself, and builds both touch payloads.
#import <AppKit/AppKit.h>
#import <Foundation/Foundation.h>
#import <dlfcn.h>
#import <objc/message.h>

typedef void *IndigoMessage;
typedef IndigoMessage (*MouseEventFn)(CGPoint *, CGPoint *, uint32_t, NSEventType, NSInteger, CGSize);
typedef IndigoMessage (*ButtonFn)(uint32_t, uint32_t, uint32_t);
typedef IndigoMessage (*KeyboardFn)(uint32_t, uint32_t);

static const uint32_t kTargetTouchScreen = 0x32;
static const uint32_t kTargetHardware = 0x33;
static const uint32_t kDown = 1;
static const uint32_t kUp = 2;
static const uint32_t kShiftUsage = 0xe1;
/** Indigo drops a drag event sent within 16 ms of the last one, so swipe steps are spaced wider. */
static const useconds_t kSwipeStepMicros = 20000;

static MouseEventFn mouseEvent;
static ButtonFn buttonEvent;
static KeyboardFn keyboardEvent;
static id hidClient;
static dispatch_queue_t sendQueue;

static BOOL loadFrameworks(NSString *developerDir, NSString **error) {
  if (!dlopen("/Library/Developer/PrivateFrameworks/CoreSimulator.framework/CoreSimulator", RTLD_NOW)) {
    *error = @"CoreSimulator did not load";
    return NO;
  }
  NSString *kit = [developerDir stringByAppendingPathComponent:@"Library/PrivateFrameworks/SimulatorKit.framework/SimulatorKit"];
  void *handle = dlopen(kit.fileSystemRepresentation, RTLD_NOW);
  if (!handle) {
    *error = [NSString stringWithFormat:@"SimulatorKit did not load from %@", kit];
    return NO;
  }
  mouseEvent = (MouseEventFn)dlsym(handle, "IndigoHIDMessageForMouseNSEvent");
  buttonEvent = (ButtonFn)dlsym(handle, "IndigoHIDMessageForButton");
  keyboardEvent = (KeyboardFn)dlsym(handle, "IndigoHIDMessageForKeyboardArbitrary");
  if (!mouseEvent || !buttonEvent || !keyboardEvent) {
    *error = @"SimulatorKit is missing the Indigo HID functions";
    return NO;
  }
  return YES;
}

static id findDevice(NSString *developerDir, NSString *udid, NSString **error) {
  NSError *failure = nil;
  id context = ((id (*)(id, SEL, id, NSError **))objc_msgSend)(
      NSClassFromString(@"SimServiceContext"), NSSelectorFromString(@"sharedServiceContextForDeveloperDir:error:"),
      developerDir, &failure);
  id set = context ? ((id (*)(id, SEL, NSError **))objc_msgSend)(
                         context, NSSelectorFromString(@"defaultDeviceSetWithError:"), &failure)
                   : nil;
  if (!set) {
    *error = [NSString stringWithFormat:@"no simulator device set: %@", failure.localizedDescription];
    return nil;
  }
  for (id device in [set valueForKey:@"devices"]) {
    if ([[[device valueForKey:@"UDID"] UUIDString] isEqualToString:udid.uppercaseString]) return device;
  }
  *error = [NSString stringWithFormat:@"no simulator %@", udid];
  return nil;
}

static BOOL connectInput(id device, NSString **error) {
  NSError *failure = nil;
  id allocated = ((id (*)(id, SEL))objc_msgSend)(NSClassFromString(@"_TtC12SimulatorKit24SimDeviceLegacyHIDClient"),
                                                 @selector(alloc));
  hidClient = ((id (*)(id, SEL, id, NSError **))objc_msgSend)(
      allocated, NSSelectorFromString(@"initWithDevice:error:"), device, &failure);
  if (!hidClient) *error = [NSString stringWithFormat:@"no HID connection: %@", failure.localizedDescription];
  return hidClient != nil;
}

/** Sends one message and waits for it, so commands land in order. */
static NSString *sendMessage(IndigoMessage message) {
  if (!message) return @"error: event dropped";
  __block NSString *answer = @"ok";
  dispatch_semaphore_t done = dispatch_semaphore_create(0);
  ((void (*)(id, SEL, IndigoMessage, BOOL, dispatch_queue_t, void (^)(NSError *)))objc_msgSend)(
      hidClient, NSSelectorFromString(@"sendWithMessage:freeWhenDone:completionQueue:completion:"), message, YES,
      sendQueue, ^(NSError *failure) {
        if (failure) answer = [NSString stringWithFormat:@"error: %@", failure.localizedDescription];
        dispatch_semaphore_signal(done);
      });
  dispatch_semaphore_wait(done, DISPATCH_TIME_FOREVER);
  return answer;
}

static NSString *touch(NSEventType type, double x, double y) {
  CGPoint point = CGPointMake(x, y);
  return sendMessage(mouseEvent(&point, NULL, kTargetTouchScreen, type, 0, CGSizeMake(1, 1)));
}

static NSString *swipe(double x1, double y1, double x2, double y2, double ms) {
  NSString *answer = touch(NSEventTypeLeftMouseDown, x1, y1);
  int steps = MAX(2, (int)(ms * 1000 / kSwipeStepMicros));
  for (int step = 1; step <= steps && [answer isEqualToString:@"ok"]; step++) {
    usleep(kSwipeStepMicros);
    double t = (double)step / steps;
    answer = touch(NSEventTypeLeftMouseDragged, x1 + (x2 - x1) * t, y1 + (y2 - y1) * t);
  }
  NSString *up = touch(NSEventTypeLeftMouseUp, x2, y2);
  return [answer isEqualToString:@"ok"] ? up : answer;
}

static NSString *pressButton(NSString *name) {
  NSDictionary<NSString *, NSNumber *> *sources = @{ @"home" : @0, @"lock" : @1, @"side" : @0xbb8, @"siri" : @0x400001 };
  NSNumber *source = sources[name];
  if (!source) return [NSString stringWithFormat:@"error: unknown button %@", name];
  NSString *down = sendMessage(buttonEvent(source.unsignedIntValue, kDown, kTargetHardware));
  if (![down isEqualToString:@"ok"]) return down;
  return sendMessage(buttonEvent(source.unsignedIntValue, kUp, kTargetHardware));
}

static NSString *pressKey(uint32_t usage, BOOL shift) {
  if (shift) sendMessage(keyboardEvent(kShiftUsage, kDown));
  NSString *answer = sendMessage(keyboardEvent(usage, kDown));
  sendMessage(keyboardEvent(usage, kUp));
  if (shift) sendMessage(keyboardEvent(kShiftUsage, kUp));
  return answer;
}

static NSString *run(NSArray<NSString *> *words) {
  NSString *verb = words.firstObject;
  if (words.count == 3 && [@[ @"down", @"move", @"up" ] containsObject:verb]) {
    NSEventType type = [verb isEqualToString:@"down"] ? NSEventTypeLeftMouseDown
                       : [verb isEqualToString:@"up"] ? NSEventTypeLeftMouseUp
                                                      : NSEventTypeLeftMouseDragged;
    return touch(type, words[1].doubleValue, words[2].doubleValue);
  }
  if (words.count == 6 && [verb isEqualToString:@"swipe"]) {
    return swipe(words[1].doubleValue, words[2].doubleValue, words[3].doubleValue, words[4].doubleValue,
                 words[5].doubleValue);
  }
  if (words.count == 2 && [verb isEqualToString:@"button"]) return pressButton(words[1]);
  if (words.count >= 2 && [verb isEqualToString:@"key"]) {
    return pressKey((uint32_t)words[1].intValue, words.count > 2 && [words[2] isEqualToString:@"shift"]);
  }
  return [NSString stringWithFormat:@"error: unknown command %@", [words componentsJoinedByString:@" "]];
}

static void answer(NSString *line) {
  printf("%s\n", line.UTF8String);
  fflush(stdout);
}

int main(int argc, const char *argv[]) {
  @autoreleasepool {
    if (argc != 3) {
      fprintf(stderr, "usage: oren-siminput <developer-dir> <udid>\n");
      return 2;
    }
    NSString *developerDir = @(argv[1]);
    NSString *error = nil;
    id device = loadFrameworks(developerDir, &error) ? findDevice(developerDir, @(argv[2]), &error) : nil;
    if (!device || !connectInput(device, &error)) {
      answer([@"error: " stringByAppendingString:error]);
      return 1;
    }
    sendQueue = dispatch_queue_create("oren.siminput", DISPATCH_QUEUE_SERIAL);
    answer(@"ready");
    char line[256];
    while (fgets(line, sizeof line, stdin)) {
      @autoreleasepool {
        NSString *text = [@(line) stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet];
        if (text.length > 0) answer(run([text componentsSeparatedByString:@" "]));
      }
    }
  }
  return 0;
}
