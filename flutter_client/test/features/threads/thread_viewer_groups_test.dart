import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:fluxer_app/core/database/fluxer_database.dart' as db;
import 'package:fluxer_app/core/permissions/permission.dart';
import 'package:fluxer_app/core/providers/app/account_user_id.dart';
import 'package:fluxer_app/core/providers/database_provider.dart';
import 'package:fluxer_app/core/router/fluxer_router.dart';
import 'package:fluxer_app/core/theme/fluxer_layout_theme.dart';
import 'package:fluxer_app/core/theme/fluxer_text_theme.dart';
import 'package:fluxer_app/core/theme/fluxer_theme.dart';
import 'package:fluxer_app/core/theme/themes/dark.dart';
import 'package:fluxer_app/features/channels/domain/channel.dart';
import 'package:fluxer_app/features/channels/providers/channel_providers.dart';
import 'package:fluxer_app/features/members/domain/member_list_viewport_state.dart';
import 'package:fluxer_app/features/members/providers/member_list_subscription_provider.dart';
import 'package:fluxer_app/features/members/providers/member_list_viewport_provider.dart';
import 'package:fluxer_app/features/threads/presentation/thread_members_sheet.dart';
import 'package:fluxer_app/features/threads/providers/thread_member_list_provider.dart';
import 'package:fluxer_app/features/ui/ui.dart';
import 'package:fluxer_app/material_ui.dart';
import 'package:fluxer_dart/export.dart' hide ChannelType;
import 'package:fluxer_dart/gateway.dart';

import '../../helpers/open_test_database.dart';
import '../../helpers/test_l10n.dart';

GuildMemberResponse _member(
  String userId, {
  List<String> roles = const <String>[],
  DateTime? timedOutUntil,
}) => GuildMemberResponse(
  user: UserPartialResponse(
    id: userId,
    username: userId,
    discriminator: '0001',
    globalName: null,
    avatar: null,
    avatarColor: null,
    flags: 0,
  ),
  roles: roles,
  joinedAt: DateTime.utc(2024),
  mute: false,
  deaf: false,
  communicationDisabledUntil: timedOutUntil,
);

db.Role _role(String id, int permissions) => db.Role(
  id: id,
  guildId: 'g1',
  name: id,
  color: 0,
  position: 1,
  hoist: false,
  mentionable: false,
  permissions: '$permissions',
);

MemberListViewportRow _group(String id) =>
    MemberListViewportRow.group(group: MemberListGroup(id: id, count: 1));

MemberListViewportRow _row(String userId) => MemberListViewportRow.member(
  userId: userId,
  listMember: MemberListMember(member: _member(userId)),
);

void main() {
  testWidgets('a public thread lists Joined, then everyone else live', (
    WidgetTester tester,
  ) async {
    final ProviderContainer container = await _pumpList(
      tester,
      ChannelType.publicThread,
    );
    _setRoster(container, <String>['alice']);
    await tester.pumpAndSettle();
    expect(_headers(tester), <String>[
      'Joined — 1',
      'Online — 1',
      'Offline — 1',
    ]);

    _setRoster(container, <String>[]);
    await tester.pumpAndSettle();
    expect(_headers(tester), <String>['Online — 2', 'Offline — 1']);

    _setRoster(container, <String>['alice', 'carol']);
    await tester.pumpAndSettle();
    expect(_headers(tester), <String>['Joined — 2', 'Online — 1']);
  });

  testWidgets('a private thread hides members who only see the parent', (
    WidgetTester tester,
  ) async {
    final ProviderContainer container = await _pumpList(
      tester,
      ChannelType.privateThread,
    );
    _setRoster(container, <String>['alice']);
    await tester.pumpAndSettle();
    expect(_headers(tester), <String>['Joined — 1']);
  });

  test('keeps viewers who have not joined in the parent list groups', () {
    final List<String> groups = <String>[
      for (final (String id, List<ThreadMemberEntry> entries)
          in groupThreadViewers(
            <int, MemberListViewportRow>{
              4: _row('carol'),
              0: _group('mods'),
              1: _row('alice'),
              2: _group('offline'),
              3: _row('bob'),
              5: _row('bob'),
            },
            joinedIds: <String>{'alice'},
            canView: (GuildMemberResponse member) => member.user.id != 'carol',
          ))
        '$id: ${entries.map((ThreadMemberEntry e) => e.userId).join(', ')}',
    ];
    expect(groups, <String>['offline: bob']);
  });

  test('only thread moderators of the parent see a private thread', () {
    final Map<String, db.Role> roles = <String, db.Role>{
      'g1': _role('g1', Permission.viewChannel.value),
      'mods': _role('mods', Permission.manageThreads.value),
      'admins': _role('admins', Permission.administrator.value),
    };
    const Channel parent = Channel(
      id: 'c1',
      guildId: 'g1',
      name: 'general',
      permissionOverwritesJson:
          '[{"id":"mods","type":0,"allow":"0","deny":"0"},'
          '{"id":"demoted","type":1,"allow":"0","deny":"17179869184"}]',
    );
    bool moderates(GuildMemberResponse member) => moderatesThreadsIn(
      parent: parent,
      guildOwnerId: 'owner',
      rolesById: roles,
      member: member,
    );

    expect(moderates(_member('owner')), isTrue);
    expect(moderates(_member('admin', roles: <String>['admins'])), isTrue);
    expect(moderates(_member('mod', roles: <String>['mods'])), isTrue);
    expect(moderates(_member('someone')), isFalse);
    expect(moderates(_member('demoted', roles: <String>['mods'])), isFalse);
    expect(
      moderates(
        _member(
          'muted',
          roles: <String>['mods'],
          timedOutUntil: DateTime.now().add(const Duration(hours: 1)),
        ),
      ),
      isFalse,
    );
  });
}

const Channel _parent = Channel(id: 'c1', guildId: 'g1', name: 'general');

MemberListItem _listMember(String userId, String status) => MemberListItem(
  member: MemberListMember(member: _member(userId), status: status),
);

Future<ProviderContainer> _pumpList(
  WidgetTester tester,
  ChannelType type,
) async {
  final ProviderContainer container = ProviderContainer(
    overrides: [
      fluxerDatabaseProvider.overrideWithValue(openTestDatabase()),
      currentUserIdProvider.overrideWithValue('me'),
      threadMemberListSubscriptionProvider('g1', 't1').overrideWith((_) {}),
      memberListDetailsSubscriptionProvider(
        'g1',
        'c1',
        true,
      ).overrideWith((_) {}),
      channelByIdProvider('c1').overrideWith((_) => Stream.value(_parent)),
    ],
  );
  addTearDown(container.dispose);
  final colorTheme = buildDarkColorTheme();
  await tester.pumpWidget(
    UncontrolledProviderScope(
      container: container,
      child: MaterialApp(
        locale: kTestLocale,
        localizationsDelegates: fluxerLocalizationsDelegates,
        supportedLocales: FluxerLocalizations.supportedLocales,
        theme: buildFluxerTheme(
          colorTheme: colorTheme,
          textTheme: FluxerTextTheme.fromColors(colorTheme),
          layoutTheme: FluxerLayoutTheme.scaled(),
        ),
        home: Scaffold(
          body: Builder(
            builder: (BuildContext context) => ThreadMembersList(
              thread: Channel(
                id: 't1',
                guildId: 'g1',
                name: 'thread',
                type: type,
                parentId: 'c1',
              ),
              hostContext: context,
            ),
          ),
        ),
      ),
    ),
  );
  container
      .read(memberListViewportProvider(readAccountUserId(container)).notifier)
      .applyListUpdate(
        GuildMemberListUpdateEvent(
          guildId: 'g1',
          id: 'everyone',
          channelId: 'c1',
          memberCount: 3,
          onlineCount: 2,
          groups: const <MemberListGroup>[
            MemberListGroup(id: 'online', count: 2),
            MemberListGroup(id: 'offline', count: 1),
          ],
          ops: <MemberListOp>[
            MemberListOp(
              op: 'SYNC',
              range: const <int>[0, 99],
              items: <MemberListItem>[
                const MemberListItem(
                  group: MemberListGroup(id: 'online', count: 2),
                ),
                _listMember('alice', 'online'),
                _listMember('bob', 'online'),
                const MemberListItem(
                  group: MemberListGroup(id: 'offline', count: 1),
                ),
                _listMember('carol', 'offline'),
              ],
            ),
          ],
        ),
      );
  return container;
}

void _setRoster(ProviderContainer container, List<String> userIds) {
  container
      .read(threadMemberListsProvider(readAccountUserId(container)).notifier)
      .apply(
        ThreadMemberListUpdateEvent(
          guildId: 'g1',
          threadId: 't1',
          members: <ThreadMemberEntry>[
            for (final String id in userIds)
              ThreadMemberEntry(userId: id, member: _member(id)),
          ],
        ),
      );
}

List<String> _headers(WidgetTester tester) => <String>[
  for (final FluxerListSection section in tester.widgetList(
    find.byType(FluxerListSection),
  ))
    section.header!,
];
