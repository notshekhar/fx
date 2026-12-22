// oren's notifications on macOS, through UNUserNotificationCenter.
//
// Electron 40's `Notification` still posts through NSUserNotificationCenter,
// which macOS no longer shows for oren: it reports "shown" and nothing appears
// (MEASURED on macOS 27 — oren never reaches the notification settings). The
// current API, called from oren's own process, posts as oren: its name, its icon,
// and a click comes back here so oren can open the thread.
//
// A Node-API addon, so one build loads in every Electron version. JS side:
// src/window/macNotifications.ts.
//
//   start(onClick: (tag: string) => void): void
//   show(id: string, title: string, body: string, tag: string): void
//   close(id: string): void

#import <Foundation/Foundation.h>
#import <UserNotifications/UserNotifications.h>
#include <node_api.h>

#include <string>

static napi_threadsafe_function clickCallback = nullptr;

@interface OrenNotificationDelegate : NSObject <UNUserNotificationCenterDelegate>
@end

@implementation OrenNotificationDelegate
// Shown even while oren is in front: the person may be on another thread.
- (void)userNotificationCenter:(UNUserNotificationCenter*)center
       willPresentNotification:(UNNotification*)notification
         withCompletionHandler:(void (^)(UNNotificationPresentationOptions))completionHandler {
  completionHandler(UNNotificationPresentationOptionBanner | UNNotificationPresentationOptionList |
                    UNNotificationPresentationOptionSound);
}

- (void)userNotificationCenter:(UNUserNotificationCenter*)center
    didReceiveNotificationResponse:(UNNotificationResponse*)response
             withCompletionHandler:(void (^)(void))completionHandler {
  NSString* tag = response.notification.request.content.userInfo[@"tag"];
  if (clickCallback && tag && [response.actionIdentifier isEqualToString:UNNotificationDefaultActionIdentifier]) {
    napi_call_threadsafe_function(clickCallback, new std::string(tag.UTF8String), napi_tsfn_nonblocking);
  }
  completionHandler();
}
@end

static OrenNotificationDelegate* delegate = nil;

static std::string StringArg(napi_env env, napi_value value) {
  size_t length = 0;
  napi_get_value_string_utf8(env, value, nullptr, 0, &length);
  std::string out(length, '\0');
  napi_get_value_string_utf8(env, value, out.data(), length + 1, &length);
  return out;
}

static NSString* ToNSString(const std::string& value) {
  return [NSString stringWithUTF8String:value.c_str()] ?: @"";
}

/** Runs on the JS thread for each click the delegate saw. */
static void CallClick(napi_env env, napi_value callback, void*, void* data) {
  auto* tag = static_cast<std::string*>(data);
  if (env && callback) {
    napi_value arg;
    napi_value undefined;
    napi_create_string_utf8(env, tag->c_str(), tag->size(), &arg);
    napi_get_undefined(env, &undefined);
    napi_call_function(env, undefined, callback, 1, &arg, nullptr);
  }
  delete tag;
}

/** Become the delegate and ask once for permission (macOS shows its prompt the first time). */
static napi_value Start(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  if (!clickCallback) {
    napi_value name;
    napi_create_string_utf8(env, "oren-notification-click", NAPI_AUTO_LENGTH, &name);
    napi_create_threadsafe_function(env, argv[0], nullptr, name, 0, 1, nullptr, nullptr, nullptr, CallClick,
                                    &clickCallback);
    // Clicks must not keep oren running after its windows are gone.
    napi_unref_threadsafe_function(env, clickCallback);
  }
  UNUserNotificationCenter* center = [UNUserNotificationCenter currentNotificationCenter];
  if (!delegate) delegate = [OrenNotificationDelegate new];
  center.delegate = delegate;
  [center requestAuthorizationWithOptions:(UNAuthorizationOptionAlert | UNAuthorizationOptionSound |
                                           UNAuthorizationOptionBadge)
                        completionHandler:^(BOOL granted, NSError* error) {
                          if (error) NSLog(@"[oren notify] not allowed: %@", error.localizedDescription);
                        }];
  return nullptr;
}

static napi_value Show(napi_env env, napi_callback_info info) {
  size_t argc = 4;
  napi_value argv[4];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  UNMutableNotificationContent* content = [UNMutableNotificationContent new];
  content.title = ToNSString(StringArg(env, argv[1]));
  content.body = ToNSString(StringArg(env, argv[2]));
  content.userInfo = @{@"tag" : ToNSString(StringArg(env, argv[3]))};
  content.sound = [UNNotificationSound defaultSound];
  UNNotificationRequest* request = [UNNotificationRequest requestWithIdentifier:ToNSString(StringArg(env, argv[0]))
                                                                        content:content
                                                                        trigger:nil];
  [[UNUserNotificationCenter currentNotificationCenter]
      addNotificationRequest:request
       withCompletionHandler:^(NSError* error) {
         if (error) NSLog(@"[oren notify] could not show: %@", error.localizedDescription);
       }];
  return nullptr;
}

static napi_value Close(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  NSArray<NSString*>* ids = @[ ToNSString(StringArg(env, argv[0])) ];
  UNUserNotificationCenter* center = [UNUserNotificationCenter currentNotificationCenter];
  [center removeDeliveredNotificationsWithIdentifiers:ids];
  [center removePendingNotificationRequestsWithIdentifiers:ids];
  return nullptr;
}

static void Export(napi_env env, napi_value exports, const char* name, napi_callback fn) {
  napi_value value;
  napi_create_function(env, name, NAPI_AUTO_LENGTH, fn, nullptr, &value);
  napi_set_named_property(env, exports, name, value);
}

NAPI_MODULE_INIT() {
  Export(env, exports, "start", Start);
  Export(env, exports, "show", Show);
  Export(env, exports, "close", Close);
  return exports;
}
