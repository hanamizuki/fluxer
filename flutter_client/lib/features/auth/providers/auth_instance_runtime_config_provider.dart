import 'package:fluxer_app/core/instance/instance_config_snapshot.dart';
import 'package:fluxer_app/core/instance/instance_endpoint_normalizer.dart';
import 'package:fluxer_app/core/instance/instance_runtime_config.dart';
import 'package:fluxer_app/core/providers/instance/active_instance_provider.dart';
import 'package:fluxer_app/core/providers/instance/instance_runtime_config_provider.dart';
import 'package:fluxer_app/features/auth/providers/auth_instance_snapshot_provider.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'auth_instance_runtime_config_provider.g.dart';

@Riverpod(keepAlive: true)
InstanceRuntimeConfig authInstanceRuntimeConfig(Ref ref) {
  final InstanceConfigSnapshot snapshot = ref.watch(
    authInstanceSnapshotProvider,
  );
  final wellKnown = snapshot.wellKnown;
  if (wellKnown != null &&
      !identical(snapshot, ref.watch(activeInstanceProvider))) {
    return InstanceRuntimeConfig.fromWellKnown(wellKnown);
  }
  // fork: a pending instance with no branding yet (Fluxer's, picked by name
  // while signed in elsewhere) must not show the active instance's name.
  if (wellKnown == null &&
      snapshot.apiBaseUrl != ref.watch(activeInstanceProvider).apiBaseUrl) {
    return InstanceRuntimeConfig.fromWellKnown(
      null,
      official: const InstanceEndpointNormalizer().isOfficialInstanceInput(
        snapshot.apiBaseUrl,
      ),
    );
  }
  return ref.watch(instanceRuntimeConfigProvider);
}
