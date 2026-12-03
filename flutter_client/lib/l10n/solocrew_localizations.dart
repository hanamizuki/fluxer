// fork: SoloCrew branding.
//
// Some upstream messages hardcode "Fluxer" where they mean this app, instead of
// taking {productName}. Rather than editing every translation catalog, they are
// rebranded where messages are loaded: each generated locale class gets
// [SoloCrewProductName], which swaps the name in exactly those messages.
// Messages that name Fluxer's own services (push relay, error tracker,
// Plutonium, Fluxer Labs, releases, the official instance, the app privacy
// policy, which is Fluxer's) keep it.
// test/l10n/solocrew_localizations_test.dart fails when upstream adds a message
// or a locale this file doesn't cover.

import 'package:flutter/foundation.dart' show SynchronousFuture;
import 'package:flutter/widgets.dart' show Locale, LocalizationsDelegate;
import 'package:fluxer_app/core/instance/instance_constants.dart';
import 'package:fluxer_app/l10n/generated/fluxer_localizations.dart';
import 'package:fluxer_app/l10n/generated/fluxer_localizations_ar.dart';
import 'package:fluxer_app/l10n/generated/fluxer_localizations_art.dart';
import 'package:fluxer_app/l10n/generated/fluxer_localizations_be.dart';
import 'package:fluxer_app/l10n/generated/fluxer_localizations_bg.dart';
import 'package:fluxer_app/l10n/generated/fluxer_localizations_bn.dart';
import 'package:fluxer_app/l10n/generated/fluxer_localizations_ca.dart';
import 'package:fluxer_app/l10n/generated/fluxer_localizations_cs.dart';
import 'package:fluxer_app/l10n/generated/fluxer_localizations_da.dart';
import 'package:fluxer_app/l10n/generated/fluxer_localizations_de.dart';
import 'package:fluxer_app/l10n/generated/fluxer_localizations_el.dart';
import 'package:fluxer_app/l10n/generated/fluxer_localizations_en.dart';
import 'package:fluxer_app/l10n/generated/fluxer_localizations_es.dart';
import 'package:fluxer_app/l10n/generated/fluxer_localizations_fi.dart';
import 'package:fluxer_app/l10n/generated/fluxer_localizations_fil.dart';
import 'package:fluxer_app/l10n/generated/fluxer_localizations_fr.dart';
import 'package:fluxer_app/l10n/generated/fluxer_localizations_he.dart';
import 'package:fluxer_app/l10n/generated/fluxer_localizations_hi.dart';
import 'package:fluxer_app/l10n/generated/fluxer_localizations_hr.dart';
import 'package:fluxer_app/l10n/generated/fluxer_localizations_hu.dart';
import 'package:fluxer_app/l10n/generated/fluxer_localizations_id.dart';
import 'package:fluxer_app/l10n/generated/fluxer_localizations_it.dart';
import 'package:fluxer_app/l10n/generated/fluxer_localizations_ja.dart';
import 'package:fluxer_app/l10n/generated/fluxer_localizations_ko.dart';
import 'package:fluxer_app/l10n/generated/fluxer_localizations_lt.dart';
import 'package:fluxer_app/l10n/generated/fluxer_localizations_lv.dart';
import 'package:fluxer_app/l10n/generated/fluxer_localizations_nb.dart';
import 'package:fluxer_app/l10n/generated/fluxer_localizations_nl.dart';
import 'package:fluxer_app/l10n/generated/fluxer_localizations_pl.dart';
import 'package:fluxer_app/l10n/generated/fluxer_localizations_pt.dart';
import 'package:fluxer_app/l10n/generated/fluxer_localizations_ro.dart';
import 'package:fluxer_app/l10n/generated/fluxer_localizations_ru.dart';
import 'package:fluxer_app/l10n/generated/fluxer_localizations_sk.dart';
import 'package:fluxer_app/l10n/generated/fluxer_localizations_sl.dart';
import 'package:fluxer_app/l10n/generated/fluxer_localizations_sq.dart';
import 'package:fluxer_app/l10n/generated/fluxer_localizations_sv.dart';
import 'package:fluxer_app/l10n/generated/fluxer_localizations_th.dart';
import 'package:fluxer_app/l10n/generated/fluxer_localizations_tr.dart';
import 'package:fluxer_app/l10n/generated/fluxer_localizations_uk.dart';
import 'package:fluxer_app/l10n/generated/fluxer_localizations_vi.dart';
import 'package:fluxer_app/l10n/generated/fluxer_localizations_zh.dart';

/// The localizations delegate to use instead of [FluxerLocalizations.delegate].
const LocalizationsDelegate<FluxerLocalizations> soloCrewLocalizationsDelegate =
    _SoloCrewLocalizationsDelegate();

/// [lookupFluxerLocalizations], with the product name rebranded.
FluxerLocalizations lookupSoloCrewLocalizations(
  Locale locale,
) => switch (lookupFluxerLocalizations(locale)) {
  // Regional classes first: a FluxerLocalizationsEnGb is also a FluxerLocalizationsEn.
  FluxerLocalizationsAr() => _Ar(),
  FluxerLocalizationsArt() => _Art(),
  FluxerLocalizationsBe() => _Be(),
  FluxerLocalizationsBg() => _Bg(),
  FluxerLocalizationsBn() => _Bn(),
  FluxerLocalizationsCa() => _Ca(),
  FluxerLocalizationsCs() => _Cs(),
  FluxerLocalizationsDa() => _Da(),
  FluxerLocalizationsDe() => _De(),
  FluxerLocalizationsEl() => _El(),
  FluxerLocalizationsEnGb() => _EnGb(),
  FluxerLocalizationsEnUs() => _EnUs(),
  FluxerLocalizationsEs419() => _Es419(),
  FluxerLocalizationsFi() => _Fi(),
  FluxerLocalizationsFil() => _Fil(),
  FluxerLocalizationsFr() => _Fr(),
  FluxerLocalizationsHe() => _He(),
  FluxerLocalizationsHi() => _Hi(),
  FluxerLocalizationsHr() => _Hr(),
  FluxerLocalizationsHu() => _Hu(),
  FluxerLocalizationsId() => _Id(),
  FluxerLocalizationsIt() => _It(),
  FluxerLocalizationsJa() => _Ja(),
  FluxerLocalizationsKo() => _Ko(),
  FluxerLocalizationsLt() => _Lt(),
  FluxerLocalizationsLv() => _Lv(),
  FluxerLocalizationsNb() => _Nb(),
  FluxerLocalizationsNl() => _Nl(),
  FluxerLocalizationsPl() => _Pl(),
  FluxerLocalizationsPtBr() => _PtBr(),
  FluxerLocalizationsRo() => _Ro(),
  FluxerLocalizationsRu() => _Ru(),
  FluxerLocalizationsSk() => _Sk(),
  FluxerLocalizationsSl() => _Sl(),
  FluxerLocalizationsSq() => _Sq(),
  FluxerLocalizationsSv() => _Sv(),
  FluxerLocalizationsTh() => _Th(),
  FluxerLocalizationsTr() => _Tr(),
  FluxerLocalizationsUk() => _Uk(),
  FluxerLocalizationsVi() => _Vi(),
  FluxerLocalizationsZhHant() => _ZhHant(),
  FluxerLocalizationsEn() => _En(),
  FluxerLocalizationsEs() => _Es(),
  FluxerLocalizationsPt() => _Pt(),
  FluxerLocalizationsZh() => _Zh(),
  final FluxerLocalizations other => other,
};

/// Upstream's messages that use "Fluxer" as this app's name, rebranded.
mixin SoloCrewProductName on FluxerLocalizations {
  @override
  String get gatewayOfflineToast => _rebrand(super.gatewayOfflineToast);

  @override
  String get matureContentAppLockedBody =>
      _rebrand(super.matureContentAppLockedBody);

  @override
  String get ageRangeUnderMinimumTitle =>
      _rebrand(super.ageRangeUnderMinimumTitle);

  @override
  String get ageRangeUnderMinimumBody =>
      _rebrand(super.ageRangeUnderMinimumBody);

  @override
  String get ageRangeUnderMinimumBodyGoogle =>
      _rebrand(super.ageRangeUnderMinimumBodyGoogle);

  @override
  String get ageRangeUnlockBody => _rebrand(super.ageRangeUnlockBody);

  @override
  String get ageRangeUnlockBodyGoogle =>
      _rebrand(super.ageRangeUnlockBodyGoogle);

  @override
  String get ageRangeUnlockUnderAdult =>
      _rebrand(super.ageRangeUnlockUnderAdult);

  @override
  String get ageRangeUnlockUnderAdultGoogle =>
      _rebrand(super.ageRangeUnlockUnderAdultGoogle);

  @override
  String get ageRangeUnlockFailed => _rebrand(super.ageRangeUnlockFailed);

  @override
  String get ageRangeUnlockDateOfBirthRequired =>
      _rebrand(super.ageRangeUnlockDateOfBirthRequired);

  @override
  String get sensitiveContentAppLockedHint =>
      _rebrand(super.sensitiveContentAppLockedHint);

  @override
  String get appIconAndroidChangeDescription =>
      _rebrand(super.appIconAndroidChangeDescription);

  @override
  String get observabilityReportingConsentSubtitle =>
      _rebrand(super.observabilityReportingConsentSubtitle);

  @override
  String get assistantNeedsLogin => _rebrand(super.assistantNeedsLogin);

  @override
  String get assistantNotFound => _rebrand(super.assistantNotFound);

  @override
  String get assistantFailed => _rebrand(super.assistantFailed);

  @override
  String get assistantOkOpened => _rebrand(super.assistantOkOpened);

  @override
  String get appLockSettingDescription =>
      _rebrand(super.appLockSettingDescription);

  @override
  String get appLockTurnOffConfirmBody =>
      _rebrand(super.appLockTurnOffConfirmBody);

  @override
  String get appLockUnlockTitle => _rebrand(super.appLockUnlockTitle);

  @override
  String get appLockBiometricReason => _rebrand(super.appLockBiometricReason);

  @override
  String get appLockRowDescription => _rebrand(super.appLockRowDescription);

  @override
  String get appLockRowDescriptionEnabledImmediately =>
      _rebrand(super.appLockRowDescriptionEnabledImmediately);

  @override
  String get reconnectingTitle => _rebrand(super.reconnectingTitle);

  // Says where it goes: our server, in a build that opens on it.
  @override
  String get resetToDefaultInstance =>
      InstanceConstants.buildDefaultApiBaseUrl.isEmpty
      ? super.resetToDefaultInstance
      : _rebrand(super.resetToDefaultInstance);

  @override
  String audioAndVideoExternalProcessorWarning(String processor) =>
      _rebrandAround(super.audioAndVideoExternalProcessorWarning, processor);

  @override
  String instanceOutdatedForClient(String domain) =>
      _rebrandAround(super.instanceOutdatedForClient, domain);

  @override
  String instanceRequiresNewerClient(String domain) =>
      _rebrandAround(super.instanceRequiresNewerClient, domain);

  @override
  String instanceInsecureConnection(String domain) =>
      _rebrandAround(super.instanceInsecureConnection, domain);

  @override
  String appLockRowDescriptionWithBiometric(String method) =>
      _rebrandAround(super.appLockRowDescriptionWithBiometric, method);

  @override
  String systemPermissionMicrophoneMessage(String productName) =>
      _rebrandAround(super.systemPermissionMicrophoneMessage, productName);

  @override
  String systemPermissionCameraMessage(String productName) =>
      _rebrandAround(super.systemPermissionCameraMessage, productName);
}

String _rebrand(String message) =>
    message.replaceAll('Fluxer', InstanceConstants.defaultProductName);

// Rebrands a message without touching the value put into it, so an instance
// called "Fluxer Community" keeps its name.
String _rebrandAround(String Function(String value) message, String value) =>
    _rebrand(message(_valueMark)).replaceAll(_valueMark, value);

// Stands in for the value while rebranding: a private-use character that no
// translation contains.
const String _valueMark = '\u{E000}';

class _SoloCrewLocalizationsDelegate
    extends LocalizationsDelegate<FluxerLocalizations> {
  const _SoloCrewLocalizationsDelegate();

  @override
  bool isSupported(Locale locale) =>
      FluxerLocalizations.delegate.isSupported(locale);

  @override
  Future<FluxerLocalizations> load(Locale locale) =>
      SynchronousFuture<FluxerLocalizations>(
        lookupSoloCrewLocalizations(locale),
      );

  @override
  bool shouldReload(_SoloCrewLocalizationsDelegate old) => false;
}

class _Ar = FluxerLocalizationsAr with SoloCrewProductName;
class _Art = FluxerLocalizationsArt with SoloCrewProductName;
class _Be = FluxerLocalizationsBe with SoloCrewProductName;
class _Bg = FluxerLocalizationsBg with SoloCrewProductName;
class _Bn = FluxerLocalizationsBn with SoloCrewProductName;
class _Ca = FluxerLocalizationsCa with SoloCrewProductName;
class _Cs = FluxerLocalizationsCs with SoloCrewProductName;
class _Da = FluxerLocalizationsDa with SoloCrewProductName;
class _De = FluxerLocalizationsDe with SoloCrewProductName;
class _El = FluxerLocalizationsEl with SoloCrewProductName;
class _En = FluxerLocalizationsEn with SoloCrewProductName;
class _EnGb = FluxerLocalizationsEnGb with SoloCrewProductName;
class _EnUs = FluxerLocalizationsEnUs with SoloCrewProductName;
class _Es = FluxerLocalizationsEs with SoloCrewProductName;
class _Es419 = FluxerLocalizationsEs419 with SoloCrewProductName;
class _Fi = FluxerLocalizationsFi with SoloCrewProductName;
class _Fil = FluxerLocalizationsFil with SoloCrewProductName;
class _Fr = FluxerLocalizationsFr with SoloCrewProductName;
class _He = FluxerLocalizationsHe with SoloCrewProductName;
class _Hi = FluxerLocalizationsHi with SoloCrewProductName;
class _Hr = FluxerLocalizationsHr with SoloCrewProductName;
class _Hu = FluxerLocalizationsHu with SoloCrewProductName;
class _Id = FluxerLocalizationsId with SoloCrewProductName;
class _It = FluxerLocalizationsIt with SoloCrewProductName;
class _Ja = FluxerLocalizationsJa with SoloCrewProductName;
class _Ko = FluxerLocalizationsKo with SoloCrewProductName;
class _Lt = FluxerLocalizationsLt with SoloCrewProductName;
class _Lv = FluxerLocalizationsLv with SoloCrewProductName;
class _Nb = FluxerLocalizationsNb with SoloCrewProductName;
class _Nl = FluxerLocalizationsNl with SoloCrewProductName;
class _Pl = FluxerLocalizationsPl with SoloCrewProductName;
class _Pt = FluxerLocalizationsPt with SoloCrewProductName;
class _PtBr = FluxerLocalizationsPtBr with SoloCrewProductName;
class _Ro = FluxerLocalizationsRo with SoloCrewProductName;
class _Ru = FluxerLocalizationsRu with SoloCrewProductName;
class _Sk = FluxerLocalizationsSk with SoloCrewProductName;
class _Sl = FluxerLocalizationsSl with SoloCrewProductName;
class _Sq = FluxerLocalizationsSq with SoloCrewProductName;
class _Sv = FluxerLocalizationsSv with SoloCrewProductName;
class _Th = FluxerLocalizationsTh with SoloCrewProductName;
class _Tr = FluxerLocalizationsTr with SoloCrewProductName;
class _Uk = FluxerLocalizationsUk with SoloCrewProductName;
class _Vi = FluxerLocalizationsVi with SoloCrewProductName;
class _Zh = FluxerLocalizationsZh with SoloCrewProductName;
class _ZhHant = FluxerLocalizationsZhHant with SoloCrewProductName;
