abstract final class InstanceConstants {
  static const int apiCodeVersion = 1;
  static const String defaultApiBaseUrl = 'https://fluxer.com/api/v1';
  static const String defaultGatewayUrl = 'wss://gateway.fluxer.com';
  static const String defaultInstanceInputUrl = 'fluxer.com';
  static const String canaryApiBaseUrl = 'https://canary.fluxer.com/api/v1';
  static const String canaryInstanceInputUrl = 'canary.fluxer.com';
  static const String defaultTermsUrl = 'https://fluxer.com/terms';
  static const String defaultPrivacyUrl = 'https://fluxer.com/privacy';
  static const String helpCenterUrl = 'https://fluxer.com/help';
  static const String defaultProductName = 'SoloCrew';
  // fork: the instance a build opens on when it was given one (fork/ios-ota.sh
  // passes our server); empty means Fluxer's. active_instance_provider.dart
  // reads the same define.
  // ignore: do_not_use_environment -- compile-time default instance
  static const String buildDefaultApiBaseUrl = String.fromEnvironment(
    'FLUXER_BASE_URL',
  );
  static const String defaultPremiumProductName = 'Plutonium';
  static const int maxRecentInstances = 5;

  static const Set<String> officialInstanceHosts = <String>{
    'fluxer.app',
    'web.fluxer.app',
    'canary.fluxer.app',
    'web.canary.fluxer.app',
    'fluxer.com',
    'web.fluxer.com',
    'canary.fluxer.com',
    'web.canary.fluxer.com',
  };
}
