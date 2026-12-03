import 'package:fluxer_app/core/instance/instance_config_snapshot.dart';
import 'package:fluxer_app/core/instance/instance_constants.dart';
import 'package:fluxer_app/core/instance/instance_endpoint_normalizer.dart';
import 'package:fluxer_app/core/providers/instance/active_instance_provider.dart';
import 'package:fluxer_app/core/providers/instance/well_known_provider.dart';
import 'package:fluxer_app/features/auth/providers/instance_selector_provider.dart';
import 'package:riverpod/riverpod.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'auth_instance_snapshot_provider.g.dart';

InstanceConfigSnapshot? _pendingAuthSnapshot(Ref ref) => ref.watch(
  instanceSelectorProvider.select(
    (selector) => selector.asData?.value.pendingSnapshot,
  ),
);

@Riverpod(keepAlive: true)
InstanceConfigSnapshot authInstanceSnapshot(Ref ref) {
  return _pendingAuthSnapshot(ref) ?? _activeForAuth(ref);
}

// fork: the build-time default instance (FLUXER_BASE_URL, our server in builds
// from fork/ios-ota.sh) starts without its well-known document, and without it
// sign-in offered no browser sign-in or SSO. Give sign-in the document once it
// loads, as the legal links below get it. Other instances stay as upstream has
// them, and an instance picked in the picker still comes first.
InstanceConfigSnapshot _activeForAuth(Ref ref) {
  final InstanceConfigSnapshot active = ref.watch(activeInstanceProvider);
  return active.wellKnown == null &&
          active.apiBaseUrl == InstanceConstants.buildDefaultApiBaseUrl.trim()
      ? ref.watch(refreshedActiveInstanceProvider)
      : active;
}

@riverpod
InstanceConfigSnapshot authInstanceLegalSnapshot(Ref ref) {
  return _pendingAuthSnapshot(ref) ??
      ref.watch(refreshedActiveInstanceProvider);
}

@riverpod
bool isAuthInstanceSsoEnforced(Ref ref) {
  return ref.watch(authInstanceSnapshotProvider).isSsoEnforced;
}

@riverpod
bool isAuthInstanceSsoEnabled(Ref ref) {
  return ref.watch(authInstanceSnapshotProvider).isSsoEnabled;
}

@riverpod
bool authInstanceSupportsPasskeys(Ref ref) {
  return passkeysSupportedFor(
    ref.watch(authInstanceSnapshotProvider).apiBaseUrl,
  );
}
