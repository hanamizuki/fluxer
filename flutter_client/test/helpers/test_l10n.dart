import 'dart:ui' show Locale;

import 'package:flutter_test/flutter_test.dart';
import 'package:fluxer_app/l10n/generated/fluxer_localizations.dart';
import 'package:fluxer_app/l10n/solocrew_localizations.dart';

export 'package:fluxer_app/l10n/fluxer_localizations_delegates.dart';
export 'package:fluxer_app/l10n/generated/fluxer_localizations.dart';

const Locale kTestLocale = Locale('en');

// fork: the messages the app shows, with SoloCrew where upstream hardcodes Fluxer.
FluxerLocalizations get testL10n => lookupSoloCrewLocalizations(kTestLocale);

Finder findTestText(String text) => find.text(text);

String testSettingsSwitchSemanticsLabel({
  required String label,
  required String description,
}) => '$label. $description';
