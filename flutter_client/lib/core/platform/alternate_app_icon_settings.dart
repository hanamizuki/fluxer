import 'dart:async';

import 'package:dynamic_app_icon_flutter_plus/dynamic_app_icon_flutter_plus.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter/widgets.dart';

// fork: the alternate app icons are Fluxer artwork, so SoloCrew doesn't offer them.
bool get isAlternateAppIconSettingsAvailable => false;

// fork: a phone that picked one of those icons before the picker was hidden
// would keep Fluxer's artwork with no way back, so on start the app puts the
// SoloCrew icon back. iOS only allows that in the foreground and confirms it
// with its own "icon changed" alert. Once it's back, later starts only ask iOS
// which icon is set. Android is left alone: changing the icon there restarts
// the app.
Future<void> resetAlternateAppIcon() async {
  if (defaultTargetPlatform != TargetPlatform.iOS) {
    return;
  }
  try {
    if (await DynamicAppIconFlutterPlus.getAlternateIconName() == null) {
      return;
    }
    if (WidgetsBinding.instance.lifecycleState != AppLifecycleState.resumed) {
      final Completer<void> resumed = Completer<void>();
      final AppLifecycleListener listener = AppLifecycleListener(
        onResume: resumed.complete,
      );
      await resumed.future;
      listener.dispose();
    }
    await DynamicAppIconFlutterPlus.setAlternateIconName(null);
  } on PlatformException {
    // Tried again at the next start.
  }
}
