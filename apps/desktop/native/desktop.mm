// What a pet that lives on the desktop has to know about it, on macOS: where the
// Dock is, which windows there are, and when the mouse is clicked or turned.
//
// None of it asks the person for a permission: windows are told without their
// titles, and only the mouse is listened to, never the keys.
//
// A Node-API addon, like notify.mm. JS side: src/pet/desktop.ts. Everything is
// in points, from the top left of the main screen, as Electron counts them.
//
//   dock(): Box | null
//   windows(): { id, isOurs, ...Box }[]        front to back
//   listen(onMouse: (kind: "tap" | "wheel", value: number) => void): void
//   unlisten(): void
//   stayShown(windowHandle: Buffer): void

#import <Cocoa/Cocoa.h>
#include <dlfcn.h>
#include <node_api.h>

static void SetNumber(napi_env env, napi_value object, const char* name, double value) {
  napi_value number;
  napi_create_double(env, value, &number);
  napi_set_named_property(env, object, name, number);
}

static napi_value BoxObject(napi_env env, CGRect box) {
  napi_value object;
  napi_create_object(env, &object);
  SetNumber(env, object, "x", box.origin.x);
  SetNumber(env, object, "y", box.origin.y);
  SetNumber(env, object, "width", box.size.width);
  SetNumber(env, object, "height", box.size.height);
  return object;
}

/** The Dock itself, not the strip of the screen it keeps free. The call is not in any header, so it may be gone one day. */
static napi_value Dock(napi_env env, napi_callback_info) {
  using GetRect = void (*)(CGRect*);
  using GetAutoHide = Boolean (*)();
  static auto getRect = reinterpret_cast<GetRect>(dlsym(RTLD_DEFAULT, "CoreDockGetRect"));
  static auto getAutoHide = reinterpret_cast<GetAutoHide>(dlsym(RTLD_DEFAULT, "CoreDockGetAutoHideEnabled"));
  napi_value none;
  napi_get_null(env, &none);
  // One that hides itself is nothing to stand on.
  if (!getRect || (getAutoHide && getAutoHide())) return none;
  CGRect box = CGRectZero;
  getRect(&box);
  return CGRectIsEmpty(box) ? none : BoxObject(env, box);
}

static napi_value Windows(napi_env env, napi_callback_info) {
  napi_value list;
  napi_create_array(env, &list);
  @autoreleasepool {
    NSArray<NSDictionary*>* windows = CFBridgingRelease(CGWindowListCopyWindowInfo(
        kCGWindowListOptionOnScreenOnly | kCGWindowListExcludeDesktopElements, kCGNullWindowID));
    uint32_t count = 0;
    for (NSDictionary* window in windows) {
      // Layer 0 is where ordinary windows are: no menus, no Dock, and not the pet's own window.
      if ([window[(id)kCGWindowLayer] intValue] != 0 || [window[(id)kCGWindowAlpha] doubleValue] < 0.1) continue;
      CGRect box;
      if (!CGRectMakeWithDictionaryRepresentation((CFDictionaryRef)window[(id)kCGWindowBounds], &box)) continue;
      napi_value object = BoxObject(env, box);
      SetNumber(env, object, "id", [window[(id)kCGWindowNumber] doubleValue]);
      napi_value isOurs;
      napi_get_boolean(env, [window[(id)kCGWindowOwnerPID] intValue] == getpid(), &isOurs);
      napi_set_named_property(env, object, "isOurs", isOurs);
      napi_set_element(env, list, count++, object);
    }
  }
  return list;
}

struct MouseNews {
  bool isWheel;
  double value;
};

static napi_threadsafe_function mouseCallback = nullptr;
static NSMutableArray* monitors = nil;

static void CallMouse(napi_env env, napi_value callback, void*, void* data) {
  auto* news = static_cast<MouseNews*>(data);
  if (env && callback) {
    napi_value undefined;
    napi_value args[2];
    napi_get_undefined(env, &undefined);
    napi_create_string_utf8(env, news->isWheel ? "wheel" : "tap", NAPI_AUTO_LENGTH, &args[0]);
    napi_create_double(env, news->value, &args[1]);
    napi_call_function(env, undefined, callback, 2, args, nullptr);
  }
  delete news;
}

/** Wheels with steps count lines, trackpads count points; this many points are about a line. */
static const double kPointsPerLine = 16;

static void TellMouse(NSEvent* event) {
  if (!mouseCallback) return;
  const bool isWheel = event.type == NSEventTypeScrollWheel;
  double value = event.buttonNumber;
  if (isWheel) value = -event.scrollingDeltaY * (event.hasPreciseScrollingDeltas ? 1 : kPointsPerLine);
  if (isWheel && value == 0) return;
  napi_call_threadsafe_function(mouseCallback, new MouseNews{isWheel, value}, napi_tsfn_nonblocking);
}

static napi_value Unlisten(napi_env, napi_callback_info) {
  for (id monitor in monitors) [NSEvent removeMonitor:monitor];
  monitors = nil;
  if (mouseCallback) napi_release_threadsafe_function(mouseCallback, napi_tsfn_abort);
  mouseCallback = nullptr;
  return nullptr;
}

static napi_value Listen(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  if (mouseCallback) Unlisten(env, info);
  napi_value name;
  napi_create_string_utf8(env, "oren-desktop-mouse", NAPI_AUTO_LENGTH, &name);
  napi_create_threadsafe_function(env, argv[0], nullptr, name, 0, 1, nullptr, nullptr, nullptr, CallMouse, &mouseCallback);
  napi_unref_threadsafe_function(env, mouseCallback);
  const NSEventMask mask =
      NSEventMaskLeftMouseDown | NSEventMaskRightMouseDown | NSEventMaskOtherMouseDown | NSEventMaskScrollWheel;
  monitors = [NSMutableArray array];
  // The first hears what goes to other apps, the second what goes to oren. Neither can change or stop it.
  id others = [NSEvent addGlobalMonitorForEventsMatchingMask:mask handler:^(NSEvent* event) { TellMouse(event); }];
  id ours = [NSEvent addLocalMonitorForEventsMatchingMask:mask handler:^NSEvent*(NSEvent* event) {
    TellMouse(event);
    return event;
  }];
  if (others) [monitors addObject:others];
  if (ours) [monitors addObject:ours];
  return nullptr;
}

/** The pet stays when oren is hidden, or is not in front: that is when it has the desktop to itself. */
static napi_value StayShown(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1];
  void* handle = nullptr;
  size_t length = 0;
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  if (napi_get_buffer_info(env, argv[0], &handle, &length) != napi_ok || length != sizeof(void*)) return nullptr;
  NSWindow* window = [(__bridge NSView*)*static_cast<void**>(handle) window];
  window.canHide = NO;
  window.hidesOnDeactivate = NO;
  return nullptr;
}

static void Export(napi_env env, napi_value exports, const char* name, napi_callback fn) {
  napi_value value;
  napi_create_function(env, name, NAPI_AUTO_LENGTH, fn, nullptr, &value);
  napi_set_named_property(env, exports, name, value);
}

NAPI_MODULE_INIT() {
  Export(env, exports, "dock", Dock);
  Export(env, exports, "windows", Windows);
  Export(env, exports, "listen", Listen);
  Export(env, exports, "unlisten", Unlisten);
  Export(env, exports, "stayShown", StayShown);
  return exports;
}
