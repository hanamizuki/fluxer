import 'package:fluxer_app/core/database/fluxer_database.dart';
import 'package:fluxer_app/core/instance/instance_config_snapshot.dart';
import 'package:fluxer_app/core/instance/instance_discovery_service.dart';
import 'package:fluxer_app/core/instance/instance_endpoint_normalizer.dart';
import 'package:fluxer_app/core/providers/database_provider.dart';
import 'package:fluxer_app/core/providers/instance/well_known_provider.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'active_instance_provider.g.dart';

// ignore: do_not_use_environment -- compile-time override for the API base URL
const _kFluxerBaseUrl = String.fromEnvironment('FLUXER_BASE_URL');

@Riverpod(keepAlive: true)
class ActiveInstance extends _$ActiveInstance {
  final InstanceEndpointNormalizer _normalizer =
      const InstanceEndpointNormalizer();
  final InstanceDiscoveryService _discoveryService = InstanceDiscoveryService();
  int _connectSeq = 0;

  @override
  InstanceConfigSnapshot build() {
    final String configuredBaseUrl = _kFluxerBaseUrl.trim();
    if (configuredBaseUrl.isNotEmpty) {
      return InstanceConfigSnapshot(
        apiBaseUrl: configuredBaseUrl,
        gatewayUrl: '',
        displayDomain: _normalizer.extractDisplayDomain(configuredBaseUrl),
      );
    }
    return InstanceConfigSnapshot.officialDefault();
  }

  String describeApiEndpoint() {
    return _normalizer.describeApiEndpoint(state.apiBaseUrl);
  }

  Future<InstanceConfigSnapshot> discoverEndpoint(String input) {
    return _discoveryService.connectToEndpoint(input);
  }

  Future<List<RecentInstance>> connectToEndpoint(String input) async {
    final int connectId = ++_connectSeq;
    final InstanceConfigSnapshot snapshot = await _discoveryService
        .connectToEndpoint(input);
    if (connectId != _connectSeq) {
      return await ref
          .read(fluxerDatabaseProvider)
          .recentInstancesDao
          .getRecentInstances();
    }
    _applySnapshot(snapshot);
    return await ref
        .read(fluxerDatabaseProvider)
        .recentInstancesDao
        .touchRecentInstance(
          domain: snapshot.displayDomain,
          name: snapshot.instanceDisplayName,
          url: _normalizer.describeApiEndpoint(
            _normalizer.normalizeEndpoint(input),
          ),
        );
  }

  void cancelPendingConnection() {
    ++_connectSeq;
  }

  void applySnapshot(InstanceConfigSnapshot snapshot) {
    cancelPendingConnection();
    _applySnapshot(snapshot);
  }

  Future<void> restorePersistedSnapshot(
    Future<InstanceConfigSnapshot?> snapshot,
  ) async {
    final InstanceConfigSnapshot? resolved = await snapshot;
    if (resolved == null) {
      return;
    }
    applySnapshot(resolved);
  }

  void _applySnapshot(InstanceConfigSnapshot snapshot) {
    snapshot.apply();
    state = snapshot;
  }

  void resetToOfficialDefault() {
    applySnapshot(InstanceConfigSnapshot.officialDefault());
  }

  // fork: back to the instance a fresh install opens on, which in our builds is
  // our server (FLUXER_BASE_URL from fork/ios-ota.sh) rather than Fluxer's.
  void resetToDefault() => applySnapshot(build());
}

@Riverpod(keepAlive: true)
String fluxerBaseUrl(Ref ref) {
  return ref.watch(activeInstanceProvider).apiBaseUrl;
}

@Riverpod(keepAlive: true)
String? activeInstanceGatewayUrl(Ref ref) {
  final InstanceConfigSnapshot instance = ref.watch(activeInstanceProvider);
  // fork: the build-time default instance (FLUXER_BASE_URL, our server in
  // builds from fork/ios-ota.sh) has no gateway address of its own, and the
  // gateway client's guess (wss://gateway.<host>) doesn't fit a self-hosted
  // instance, so use the one its well-known document gives, as discovery does.
  // `value` keeps the last document while it reloads, so the address doesn't
  // drop out and restart the connection.
  final String gateway =
      (instance.gatewayUrl.trim().isNotEmpty
              ? instance.gatewayUrl
              : ref.watch(wellKnownProvider).value?.endpoints.gateway ?? '')
          .trim();
  if (gateway.isEmpty ||
      !isGatewayTrustedForApi(gateway, instance.apiBaseUrl)) {
    return null;
  }
  return gateway;
}

@Riverpod(keepAlive: true)
String activeInstanceDisplayDomain(Ref ref) {
  final String domain = ref.watch(activeInstanceProvider).displayDomain;
  return const InstanceEndpointNormalizer().formatDisplayDomain(domain);
}

@Riverpod(keepAlive: true)
bool isActiveInstanceOfficial(Ref ref) {
  final String apiBaseUrl = ref.watch(fluxerBaseUrlProvider);
  return const InstanceEndpointNormalizer().isOfficialInstanceInput(apiBaseUrl);
}

@Riverpod(keepAlive: true)
bool activeInstanceSupportsPasskeys(Ref ref) {
  return passkeysSupportedFor(ref.watch(fluxerBaseUrlProvider));
}
