import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:fluxer_app/core/database/fluxer_database.dart';
import 'package:fluxer_app/core/instance/instance_config_snapshot.dart';
import 'package:fluxer_app/core/instance/instance_constants.dart';
import 'package:fluxer_app/core/instance/instance_runtime_config.dart';
import 'package:fluxer_app/core/providers/instance/active_instance_provider.dart';
import 'package:fluxer_app/core/providers/instance/instance_runtime_config_provider.dart';
import 'package:fluxer_app/core/providers/instance/well_known_provider.dart';
import 'package:fluxer_app/features/auth/data/browser_sign_in_service.dart';
import 'package:fluxer_app/features/auth/providers/auth_instance_runtime_config_provider.dart';
import 'package:fluxer_app/features/auth/providers/auth_instance_snapshot_provider.dart';
import 'package:fluxer_app/features/auth/providers/instance_selector_provider.dart';
import 'package:fluxer_dart/export.dart';

import '../../../helpers/well_known_fixture.dart';

const InstanceConfigSnapshot _officialActive = InstanceConfigSnapshot(
  apiBaseUrl: 'https://a.example/api',
  gatewayUrl: 'wss://a.example/gateway',
  displayDomain: 'a.example',
);

InstanceConfigSnapshot _usernameSelfHostedPending() {
  return InstanceConfigSnapshot(
    apiBaseUrl: 'https://chat.example/api',
    gatewayUrl: 'wss://chat.example/gateway',
    displayDomain: 'chat.example',
    wellKnown: wellKnownFixture(
      media: 'https://chat.example/media',
      staticCdn: 'https://chat.example/static',
      accountIdentity: 'username',
    ),
  );
}

class _PendingUsernameInstanceSelector extends InstanceSelector {
  @override
  Future<InstanceSelectorState> build() async {
    return InstanceSelectorState(
      instanceUrl: 'https://chat.example/api',
      status: InstanceDiscoveryStatus.success,
      recentInstances: const <RecentInstance>[],
      requiresDiscovery: false,
      pendingSnapshot: _usernameSelfHostedPending(),
    );
  }
}

// fork: Fluxer's instance picked by name while signed in elsewhere.
class _PendingOfficialInstanceSelector extends InstanceSelector {
  @override
  Future<InstanceSelectorState> build() async {
    return InstanceSelectorState(
      instanceUrl: InstanceConstants.defaultInstanceInputUrl,
      status: InstanceDiscoveryStatus.success,
      recentInstances: const <RecentInstance>[],
      requiresDiscovery: false,
      pendingSnapshot: InstanceConfigSnapshot.officialDefault(),
    );
  }
}

// fork: a document that has loaded, for an active instance that came without one.
class _LoadedWellKnown extends WellKnown {
  _LoadedWellKnown(this.document);

  final WellKnownFluxerResponse document;

  @override
  Future<WellKnownFluxerResponse> build() async => document;
}

class _ResolvedInstanceSelector extends InstanceSelector {
  @override
  Future<InstanceSelectorState> build() async {
    return const InstanceSelectorState(
      instanceUrl: 'https://a.example/api',
      status: InstanceDiscoveryStatus.success,
      recentInstances: <RecentInstance>[],
      requiresDiscovery: false,
    );
  }
}

void main() {
  test(
    'reads username sign-in from the pending auth instance, not the active one',
    () async {
      final ProviderContainer container = ProviderContainer(
        overrides: [
          instanceSelectorProvider.overrideWith(
            _PendingUsernameInstanceSelector.new,
          ),
          instanceRuntimeConfigProvider.overrideWithValue(
            InstanceRuntimeConfig.fromWellKnown(
              wellKnownFixture(
                media: 'https://a.example/media',
                staticCdn: 'https://a.example/static',
                selfHosted: false,
                accountIdentity: 'email',
              ),
            ),
          ),
        ],
      );
      addTearDown(container.dispose);
      await container.read(instanceSelectorProvider.future);
      container
          .read(activeInstanceProvider.notifier)
          .applySnapshot(_officialActive);

      final InstanceRuntimeConfig config = container.read(
        authInstanceRuntimeConfigProvider,
      );
      expect(config.usernameSignIn, isTrue);
      expect(config.selfHosted, isTrue);
    },
  );

  test(
    'reads the live well-known of the active instance, not its cached copy',
    () async {
      final ProviderContainer container = ProviderContainer(
        overrides: [
          instanceSelectorProvider.overrideWith(_ResolvedInstanceSelector.new),
          instanceRuntimeConfigProvider.overrideWithValue(
            InstanceRuntimeConfig.fromWellKnown(
              wellKnownFixture(
                media: 'https://a.example/media',
                staticCdn: 'https://a.example/static',
                accountIdentity: 'username',
              ),
            ),
          ),
        ],
      );
      addTearDown(container.dispose);
      await container.read(instanceSelectorProvider.future);
      container
          .read(activeInstanceProvider.notifier)
          .applySnapshot(
            InstanceConfigSnapshot(
              apiBaseUrl: 'https://a.example/api',
              gatewayUrl: 'wss://a.example/gateway',
              displayDomain: 'a.example',
              wellKnown: wellKnownFixture(
                media: 'https://a.example/media',
                staticCdn: 'https://a.example/static',
                accountIdentity: 'email',
              ),
            ),
          );

      expect(
        container.read(authInstanceRuntimeConfigProvider).usernameSignIn,
        isTrue,
      );
    },
  );

  // fork: the build-time default instance (FLUXER_BASE_URL) starts without its
  // document, and sign-in needs it for browser sign-in and SSO. Also run with
  // --dart-define=FLUXER_BASE_URL=https://chat.example.com/api, as builds from
  // fork/ios-ota.sh have one; without it nothing changes.
  test(
    'signs in on the default instance with its document once it loads',
    () async {
      const String buildDefault = InstanceConstants.buildDefaultApiBaseUrl;
      final WellKnownFluxerResponse document = wellKnownFixture(
        media: 'https://chat.example/media',
        staticCdn: 'https://chat.example/static',
      );
      final ProviderContainer container = ProviderContainer(
        overrides: [
          instanceSelectorProvider.overrideWith(_ResolvedInstanceSelector.new),
          wellKnownProvider.overrideWith(() => _LoadedWellKnown(document)),
        ],
      );
      addTearDown(container.dispose);
      await container.read(instanceSelectorProvider.future);
      container
          .read(activeInstanceProvider.notifier)
          .applySnapshot(
            InstanceConfigSnapshot(
              apiBaseUrl: buildDefault.isEmpty
                  ? 'https://chat.example/api'
                  : buildDefault,
              gatewayUrl: '',
              displayDomain: 'chat.example',
            ),
          );
      await container.read(wellKnownProvider.future);

      final InstanceConfigSnapshot snapshot = container.read(
        authInstanceSnapshotProvider,
      );
      if (buildDefault.isEmpty) {
        expect(snapshot.wellKnown, isNull);
      } else {
        expect(snapshot.wellKnown, same(document));
        expect(
          browserSignInWebApp(snapshot),
          Uri.parse('https://chat.example'),
        );
      }
    },
  );

  // fork
  test(
    "doesn't give Fluxer's pending instance the signed-in instance's name",
    () async {
      final ProviderContainer container = ProviderContainer(
        overrides: [
          instanceSelectorProvider.overrideWith(
            _PendingOfficialInstanceSelector.new,
          ),
          instanceRuntimeConfigProvider.overrideWithValue(
            InstanceRuntimeConfig.defaults,
          ),
        ],
      );
      addTearDown(container.dispose);
      await container.read(instanceSelectorProvider.future);
      container
          .read(activeInstanceProvider.notifier)
          .applySnapshot(_usernameSelfHostedPending());

      expect(
        container.read(authInstanceRuntimeConfigProvider).productName,
        'Fluxer',
      );
    },
  );

  test(
    'falls back to global runtime when the auth snapshot has no well-known',
    () {
      final ProviderContainer container = ProviderContainer(
        overrides: [
          instanceSelectorProvider.overrideWith(_ResolvedInstanceSelector.new),
          instanceRuntimeConfigProvider.overrideWithValue(
            InstanceRuntimeConfig.defaults,
          ),
        ],
      );
      addTearDown(container.dispose);

      expect(
        container.read(authInstanceRuntimeConfigProvider).productName,
        InstanceConstants.defaultProductName,
      );
    },
  );
}
