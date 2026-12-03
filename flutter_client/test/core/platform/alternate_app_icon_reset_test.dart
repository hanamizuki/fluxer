// fork: the alternate icon reset (lib/core/platform/alternate_app_icon_settings.dart).

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:fluxer_app/core/platform/alternate_app_icon_settings.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  const MethodChannel channel = MethodChannel('flutter_dynamic_icon');
  final List<MethodCall> calls = <MethodCall>[];
  String? alternateIcon;

  setUp(() {
    calls.clear();
    debugDefaultTargetPlatformOverride = TargetPlatform.iOS;
    WidgetsBinding.instance.handleAppLifecycleStateChanged(
      AppLifecycleState.resumed,
    );
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, (MethodCall call) async {
          calls.add(call);
          return call.method == 'mGetAlternateIconName' ? alternateIcon : null;
        });
  });

  tearDown(() {
    debugDefaultTargetPlatformOverride = null;
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, null);
  });

  test('puts the SoloCrew icon back over an alternate one', () async {
    alternateIcon = 'AppIcon-Classic';
    await resetAlternateAppIcon();
    expect(calls.map((MethodCall call) => call.method), <String>[
      'mGetAlternateIconName',
      'mSetAlternateIconName',
    ]);
    expect(calls.last.arguments, containsPair('iconName', null));
  });

  test('waits for the foreground before changing the icon', () async {
    alternateIcon = 'AppIcon-Classic';
    WidgetsBinding.instance.handleAppLifecycleStateChanged(
      AppLifecycleState.inactive,
    );
    final Future<void> reset = resetAlternateAppIcon();
    await pumpEventQueue();
    expect(calls.map((MethodCall call) => call.method), <String>[
      'mGetAlternateIconName',
    ]);
    WidgetsBinding.instance.handleAppLifecycleStateChanged(
      AppLifecycleState.resumed,
    );
    await reset;
    expect(calls.last.method, 'mSetAlternateIconName');
  });

  test('leaves the standard icon alone', () async {
    alternateIcon = null;
    await resetAlternateAppIcon();
    expect(calls.map((MethodCall call) => call.method), <String>[
      'mGetAlternateIconName',
    ]);
  });
}
