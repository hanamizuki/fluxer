import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:fluxer_app/core/api/fluxer_client_provider.dart';
import 'package:fluxer_app/core/instance/instance_config_snapshot.dart';
import 'package:fluxer_app/core/instance/instance_endpoint_normalizer.dart';
import 'package:fluxer_app/core/instance/instance_endpoints.dart';
import 'package:fluxer_app/core/providers/database_provider.dart';
import 'package:fluxer_app/core/providers/instance/well_known_provider.dart';
import 'package:fluxer_app/features/auth/data/auth_token_storage.dart';
import 'package:fluxer_app/features/auth/providers/auth_providers.dart';
import 'package:fluxer_dart/export.dart';

import '../../helpers/open_test_database.dart';
import '../../helpers/well_known_fixture.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  tearDown(InstanceEndpoints.resetToDefaults);

  test(
    'stale well-known fetch does not overwrite the active instance media CDN',
    () async {
      const String selfHostedMedia = 'https://chat.example/media';
      final Completer<void> officialStarted = Completer<void>();
      final Completer<void> releaseOfficial = Completer<void>();
      final _HostWellKnownAdapter adapter = _HostWellKnownAdapter(
        official: wellKnownFixture(
          api: 'https://fluxer.com/api/v1',
          gateway: 'wss://gateway.fluxer.com',
          media: InstanceEndpoints.defaultMedia,
          staticCdn: InstanceEndpoints.defaultStaticCdn,
          selfHosted: false,
        ),
        selfHosted: wellKnownFixture(
          media: selfHostedMedia,
          staticCdn: 'https://chat.example/static',
        ),
        officialStarted: officialStarted,
        releaseOfficial: releaseOfficial,
      );

      final ProviderContainer container = ProviderContainer(
        overrides: [
          fluxerDatabaseProvider.overrideWithValue(openTestDatabase()),
          authTokenStorageProvider.overrideWithValue(MapAuthTokenStorage()),
          fluxerDioProvider.overrideWith((Ref ref) {
            return Dio(BaseOptions(baseUrl: ref.watch(fluxerBaseUrlProvider)))
              ..httpClientAdapter = adapter;
          }),
        ],
      );
      addTearDown(container.dispose);

      unawaited(container.read(wellKnownProvider.future));
      await officialStarted.future;

      container
          .read(activeInstanceProvider.notifier)
          .applySnapshot(selfHostedInstanceSnapshot(includeWellKnown: false));

      await container.read(wellKnownProvider.future);
      expect(InstanceEndpoints.media, selfHostedMedia);

      releaseOfficial.complete();
      await Future<void>.delayed(Duration.zero);
      expect(InstanceEndpoints.media, selfHostedMedia);
    },
  );

  // fork: the build-time default instance (FLUXER_BASE_URL) starts without one.
  test('takes a missing gateway address from the well-known', () async {
    final WellKnownFluxerResponse document = wellKnownFixture(
      media: 'https://chat.example/media',
      staticCdn: 'https://chat.example/static',
    );
    final ProviderContainer container = ProviderContainer(
      overrides: [
        fluxerDatabaseProvider.overrideWithValue(openTestDatabase()),
        authTokenStorageProvider.overrideWithValue(MapAuthTokenStorage()),
        fluxerDioProvider.overrideWith((Ref ref) {
          return Dio(BaseOptions(baseUrl: ref.watch(fluxerBaseUrlProvider)))
            ..httpClientAdapter = _StaticJsonAdapter(
              jsonDecode(jsonEncode(document.toJson())) as Map<String, dynamic>,
            );
        }),
      ],
    );
    addTearDown(container.dispose);
    container
        .read(activeInstanceProvider.notifier)
        .applySnapshot(
          const InstanceConfigSnapshot(
            apiBaseUrl: 'https://chat.example/api',
            gatewayUrl: '',
            displayDomain: 'chat.example',
          ),
        );

    await container.read(wellKnownProvider.future);
    await pumpEventQueue();

    expect(
      container.read(activeInstanceGatewayUrlProvider),
      'wss://chat.example/gateway',
    );
    expect(
      container.read(activeInstanceProvider).apiBaseUrl,
      'https://chat.example/api',
    );
  });

  // fork
  test('keeps that gateway address while the well-known reloads', () async {
    final Completer<void> release = Completer<void>();
    final _GatedJsonAdapter adapter = _GatedJsonAdapter(
      jsonDecode(
            jsonEncode(
              wellKnownFixture(
                media: 'https://chat.example/media',
                staticCdn: 'https://chat.example/static',
              ).toJson(),
            ),
          )
          as Map<String, dynamic>,
      release.future,
    );
    final ProviderContainer container = ProviderContainer(
      overrides: [
        fluxerDatabaseProvider.overrideWithValue(openTestDatabase()),
        authTokenStorageProvider.overrideWithValue(MapAuthTokenStorage()),
        fluxerDioProvider.overrideWith((Ref ref) {
          return Dio(BaseOptions(baseUrl: ref.watch(fluxerBaseUrlProvider)))
            ..httpClientAdapter = adapter;
        }),
      ],
    );
    addTearDown(container.dispose);
    container
        .read(activeInstanceProvider.notifier)
        .applySnapshot(
          const InstanceConfigSnapshot(
            apiBaseUrl: 'https://chat.example/api',
            gatewayUrl: '',
            displayDomain: 'chat.example',
          ),
        );
    await container.read(wellKnownProvider.future);
    final List<String?> addresses = <String?>[];
    container.listen<String?>(
      activeInstanceGatewayUrlProvider,
      (String? previous, String? next) => addresses.add(next),
      fireImmediately: true,
    );

    // Signing in restores the stored copy of the snapshot, which reloads the
    // document; the gateway connection watches the address meanwhile.
    container
        .read(activeInstanceProvider.notifier)
        .applySnapshot(
          // ignore: prefer_const_constructors -- a new object, as restoring makes
          InstanceConfigSnapshot(
            apiBaseUrl: 'https://chat.example/api',
            gatewayUrl: '',
            displayDomain: 'chat.example',
          ),
        );
    await pumpEventQueue();
    expect(container.read(wellKnownProvider).isLoading, isTrue);
    release.complete();
    await container.read(wellKnownProvider.future);
    await pumpEventQueue();
    expect(addresses, <String?>['wss://chat.example/gateway']);
  });

  // fork
  test("doesn't carry a gateway address over to another API address", () async {
    final Completer<void> release = Completer<void>();
    WellKnownFluxerResponse document(int port) => wellKnownFixture(
      api: 'https://chat.example:$port/api',
      gateway: 'wss://chat.example:$port/gateway',
      media: 'https://chat.example:$port/media',
      staticCdn: 'https://chat.example:$port/static',
    );
    final _PortWellKnownAdapter adapter = _PortWellKnownAdapter(
      <int, WellKnownFluxerResponse>{
        8001: document(8001),
        8002: document(8002),
      },
      gated: 8002,
      gate: release.future,
    );
    final ProviderContainer container = ProviderContainer(
      overrides: [
        fluxerDatabaseProvider.overrideWithValue(openTestDatabase()),
        authTokenStorageProvider.overrideWithValue(MapAuthTokenStorage()),
        fluxerDioProvider.overrideWith((Ref ref) {
          return Dio(BaseOptions(baseUrl: ref.watch(fluxerBaseUrlProvider)))
            ..httpClientAdapter = adapter;
        }),
      ],
    );
    addTearDown(container.dispose);
    InstanceConfigSnapshot onPort(int port) => InstanceConfigSnapshot(
      apiBaseUrl: 'https://chat.example:$port/api',
      gatewayUrl: '',
      displayDomain: 'chat.example',
    );
    container.read(activeInstanceProvider.notifier).applySnapshot(onPort(8001));
    await container.read(wellKnownProvider.future);
    final List<String?> addresses = <String?>[];
    container.listen<String?>(
      activeInstanceGatewayUrlProvider,
      (String? previous, String? next) => addresses.add(next),
      fireImmediately: true,
    );

    container.read(activeInstanceProvider.notifier).applySnapshot(onPort(8002));
    await pumpEventQueue();
    expect(container.read(wellKnownProvider).isLoading, isTrue);
    expect(container.read(activeInstanceGatewayUrlProvider), isNull);
    release.complete();
    await container.read(wellKnownProvider.future);
    await pumpEventQueue();
    expect(addresses, <String?>[
      'wss://chat.example:8001/gateway',
      null,
      'wss://chat.example:8002/gateway',
    ]);
  });

  test('decodes a well-known payload without the premium fields', () async {
    final Map<String, dynamic> payload =
        jsonDecode(
              jsonEncode(
                wellKnownFixture(
                  media: 'https://chat.example/media',
                  staticCdn: 'https://chat.example/static',
                ).toJson(),
              ),
            )
            as Map<String, dynamic>;
    final Map<String, dynamic> features =
        Map<String, dynamic>.from(payload['features'] as Map)
          ..remove('premium_enabled')
          ..remove('stripe_serviceable');
    final Map<String, dynamic> appPublic = Map<String, dynamic>.from(
      payload['app_public'] as Map,
    );
    appPublic['branding'] = Map<String, dynamic>.from(
      appPublic['branding'] as Map,
    )..remove('premium_product_name');
    payload['features'] = features;
    payload['app_public'] = appPublic;

    final ProviderContainer container = ProviderContainer(
      overrides: [
        fluxerDatabaseProvider.overrideWithValue(openTestDatabase()),
        authTokenStorageProvider.overrideWithValue(MapAuthTokenStorage()),
        fluxerDioProvider.overrideWith((Ref ref) {
          return Dio(BaseOptions(baseUrl: ref.watch(fluxerBaseUrlProvider)))
            ..httpClientAdapter = _StaticJsonAdapter(payload);
        }),
      ],
    );
    addTearDown(container.dispose);

    final WellKnownFluxerResponse built = await container.read(
      wellKnownProvider.future,
    );
    expect(built.features.premiumEnabled, isFalse);
    expect(built.features.stripeServiceable, isFalse);
    expect(built.appPublic.branding.premiumProductName, 'Plutonium');

    await container.read(wellKnownProvider.notifier).refresh(silent: false);
    expect(container.read(wellKnownProvider).hasError, isFalse);
    expect(
      container.read(wellKnownProvider).requireValue.features.premiumEnabled,
      isFalse,
    );
  });

  test('a cached discovery document is refreshed after launch', () async {
    const String privacyUrl = 'https://chat.example/privacy';
    final Map<String, dynamic> payload =
        jsonDecode(
              jsonEncode(
                wellKnownFixture(
                  media: 'https://chat.example/media',
                  staticCdn: 'https://chat.example/static',
                ).toJson(),
              ),
            )
            as Map<String, dynamic>;
    final Map<String, dynamic> appPublic = Map<String, dynamic>.from(
      payload['app_public'] as Map,
    );
    appPublic['legal'] = <String, dynamic>{
      'terms_url': null,
      'privacy_url': privacyUrl,
    };
    payload['app_public'] = appPublic;

    final ProviderContainer container = ProviderContainer(
      overrides: [
        fluxerDatabaseProvider.overrideWithValue(openTestDatabase()),
        authTokenStorageProvider.overrideWithValue(MapAuthTokenStorage()),
        fluxerDioProvider.overrideWith((Ref ref) {
          return Dio(BaseOptions(baseUrl: ref.watch(fluxerBaseUrlProvider)))
            ..httpClientAdapter = _StaticJsonAdapter(payload);
        }),
      ],
    );
    addTearDown(container.dispose);
    container
        .read(activeInstanceProvider.notifier)
        .applySnapshot(selfHostedInstanceSnapshot());

    expect(container.read(refreshedActiveInstanceProvider).privacyUrl, isNull);
    await container.read(wellKnownProvider.future);
    await pumpEventQueue();

    expect(
      container.read(refreshedActiveInstanceProvider).privacyUrl,
      privacyUrl,
    );
  });
}

class _StaticJsonAdapter implements HttpClientAdapter {
  _StaticJsonAdapter(this.payload);

  final Map<String, dynamic> payload;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    return ResponseBody.fromString(
      jsonEncode(payload),
      200,
      headers: <String, List<String>>{
        Headers.contentTypeHeader: <String>['application/json'],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

// Answers the first request at once and the rest once [gate] completes.
class _GatedJsonAdapter implements HttpClientAdapter {
  _GatedJsonAdapter(this.payload, this.gate);

  final Map<String, dynamic> payload;
  final Future<void> gate;
  int _requests = 0;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    if (_requests++ > 0) {
      await gate;
    }
    return ResponseBody.fromString(
      jsonEncode(payload),
      200,
      headers: <String, List<String>>{
        Headers.contentTypeHeader: <String>['application/json'],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

// Answers with the document for the request's port; [gated] waits for [gate].
class _PortWellKnownAdapter implements HttpClientAdapter {
  _PortWellKnownAdapter(
    this.documents, {
    required this.gated,
    required this.gate,
  });

  final Map<int, WellKnownFluxerResponse> documents;
  final int gated;
  final Future<void> gate;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    if (options.uri.port == gated) {
      await gate;
    }
    return ResponseBody.fromString(
      jsonEncode(documents[options.uri.port]!.toJson()),
      200,
      headers: <String, List<String>>{
        Headers.contentTypeHeader: <String>['application/json'],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

class _HostWellKnownAdapter implements HttpClientAdapter {
  _HostWellKnownAdapter({
    required this.official,
    required this.selfHosted,
    required this.officialStarted,
    required this.releaseOfficial,
  });

  final WellKnownFluxerResponse official;
  final WellKnownFluxerResponse selfHosted;
  final Completer<void> officialStarted;
  final Completer<void> releaseOfficial;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    final bool isOfficial = const InstanceEndpointNormalizer()
        .isOfficialInstanceInput(options.uri.host);
    if (isOfficial) {
      if (!officialStarted.isCompleted) {
        officialStarted.complete();
      }
      await releaseOfficial.future;
    }
    return ResponseBody.fromString(
      jsonEncode((isOfficial ? official : selfHosted).toJson()),
      200,
      headers: <String, List<String>>{
        Headers.contentTypeHeader: <String>['application/json'],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}
