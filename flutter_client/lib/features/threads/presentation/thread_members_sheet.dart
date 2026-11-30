import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:fluxer_app/core/database/fluxer_database.dart' as db;
import 'package:fluxer_app/core/media/fluxer_media_url.dart';
import 'package:fluxer_app/core/permissions/channel_permission_resolver.dart';
import 'package:fluxer_app/core/permissions/thread_permissions.dart';
import 'package:fluxer_app/core/providers/app/account_user_id.dart';
import 'package:fluxer_app/core/router/fluxer_router.dart';
import 'package:fluxer_app/core/theme/fluxer_theme_extension.dart';
import 'package:fluxer_app/features/channels/domain/channel.dart';
import 'package:fluxer_app/features/channels/providers/channel_providers.dart';
import 'package:fluxer_app/features/guilds/providers/guild_providers.dart';
import 'package:fluxer_app/features/members/domain/member.dart';
import 'package:fluxer_app/features/members/domain/member_list_group_names.dart';
import 'package:fluxer_app/features/members/domain/member_list_viewport_state.dart';
import 'package:fluxer_app/features/members/providers/guild_roles_provider.dart';
import 'package:fluxer_app/features/members/providers/member_list_access_provider.dart';
import 'package:fluxer_app/features/members/providers/member_list_subscription_provider.dart';
import 'package:fluxer_app/features/members/providers/member_list_viewport_provider.dart';
import 'package:fluxer_app/features/profile/presentation/user_profile_sheet.dart';
import 'package:fluxer_app/features/threads/data/threads_repository.dart';
import 'package:fluxer_app/features/threads/providers/thread_member_list_provider.dart';
import 'package:fluxer_app/features/threads/providers/thread_ui_providers.dart';
import 'package:fluxer_app/features/threads/utils/thread_actions.dart';
import 'package:fluxer_app/features/ui/ui.dart';
import 'package:fluxer_app/l10n/generated/fluxer_localizations.dart';
import 'package:fluxer_app/material_ui.dart';
import 'package:fluxer_app/shared/icons/phosphor.dart';
import 'package:fluxer_dart/export.dart' hide ChannelType;
import 'package:fluxer_dart/gateway.dart';

Future<void> showThreadMembersSheet(BuildContext context, Channel thread) {
  return FluxerBottomSheet.showScrollable<void>(
    context,
    title: FluxerLocalizations.of(context).threadMembers,
    desktop: const FluxerDesktopPresentation(
      surface: FluxerDesktopSurface.popout,
      placement: FluxerDesktopPlacement.belowEnd,
    ),
    initialChildSize: FluxerBottomSheet.scrollableSheetHalfSize,
    builder: (sheetContext, scrollController, close) => ThreadMembersList(
      thread: thread,
      scrollController: scrollController,
      hostContext: context,
    ),
  );
}

String threadMemberDisplayName(ThreadMemberEntry entry) {
  final GuildMemberResponse? member = entry.member;
  final String? nick = member?.nick;
  if (nick != null && nick.isNotEmpty) {
    return nick;
  }
  final String? globalName = member?.user.globalName;
  if (globalName != null && globalName.isNotEmpty) {
    return globalName;
  }
  return member?.user.username ?? entry.userId;
}

/// fork: whether [member] moderates threads in [parent], which is what lets
/// someone who hasn't joined see a private thread (`canViewThread`).
bool moderatesThreadsIn({
  required Channel parent,
  required String? guildOwnerId,
  required Map<String, db.Role> rolesById,
  required GuildMemberResponse member,
}) {
  final String userId = member.user.id;
  final int permissions = evaluateChannelEffectivePermissionBits(
    guildOwnerId: guildOwnerId ?? '',
    guildId: parent.guildId,
    currentUserId: userId,
    everyonePermissions:
        int.tryParse(rolesById[parent.guildId]?.permissions ?? '') ?? 0,
    memberRoles: <MemberRole>[
      for (final String roleId in member.roles)
        if (rolesById[roleId] case final db.Role role) MemberRole.fromRow(role),
    ],
    memberRecordPresent: true,
    overwriteJsonLayersRootToLeaf: <String?>[parent.permissionOverwritesJson],
  );
  final DateTime? timedOutUntil = member.communicationDisabledUntil;
  return isThreadModerator(
    withImplicitThreadBits(permissions),
    isOwner: userId == guildOwnerId,
    timedOut: timedOutUntil != null && timedOutUntil.isAfter(DateTime.now()),
  );
}

/// fork: everyone else who can view the thread, from the parent channel's
/// member list (the server lists exactly the members who can view the parent)
/// and in its groups: hoisted roles, Online, Offline. [canView] drops the ones
/// a private thread hides.
List<(String, List<ThreadMemberEntry>)> groupThreadViewers(
  Map<int, MemberListViewportRow> rows, {
  required Set<String> joinedIds,
  required bool Function(GuildMemberResponse member) canView,
}) {
  final List<(String, List<ThreadMemberEntry>)> groups =
      <(String, List<ThreadMemberEntry>)>[];
  final Set<String> shown = <String>{...joinedIds};
  for (final int index in rows.keys.toList()..sort()) {
    final MemberListViewportRow row = rows[index]!;
    final GuildMemberResponse? member = row.listMember?.member;
    if (row.group case final MemberListGroup group) {
      groups.add((group.id, <ThreadMemberEntry>[]));
    } else if (member != null &&
        groups.isNotEmpty &&
        !shown.contains(member.user.id) &&
        canView(member)) {
      shown.add(member.user.id);
      groups.last.$2.add(
        ThreadMemberEntry(userId: member.user.id, member: member),
      );
    }
  }
  return <(String, List<ThreadMemberEntry>)>[
    for (final (String, List<ThreadMemberEntry>) group in groups)
      if (group.$2.isNotEmpty) group,
  ];
}

class ThreadMembersPanel extends ConsumerWidget {
  const ThreadMembersPanel({required this.thread, super.key});

  static const double width = 240;

  final Channel thread;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return Container(
      width: width,
      color: context.colors.backgroundSecondary,
      child: ThreadMembersList(thread: thread, hostContext: context),
    );
  }
}

class ThreadMembersList extends ConsumerWidget {
  const ThreadMembersList({
    required this.thread,
    required this.hostContext,
    this.scrollController,
    super.key,
  });

  final Channel thread;
  final BuildContext hostContext;
  final ScrollController? scrollController;

  Future<void> _remove(WidgetRef ref, ThreadMemberEntry entry) async {
    await runThreadAction(
      hostContext,
      ref,
      (ThreadsRepository repo) => repo.removeMember(
        guildId: thread.guildId,
        threadId: thread.id,
        userId: entry.userId,
      ),
    );
  }

  // fork: the parent channel's member list, which ChannelMembers subscribes
  // the same way. shortcut: only its first 100 rows; scroll-driven ranges
  // would be needed for parents with more viewers.
  List<(String, List<ThreadMemberEntry>)> _watchViewers(
    WidgetRef ref,
    List<ThreadMemberEntry> members,
    Map<String, db.Role> rolesById,
  ) {
    final String? parentId = thread.parentId;
    if (parentId == null) {
      return const <(String, List<ThreadMemberEntry>)>[];
    }
    final bool canSubscribe = watchMemberListAccess(
      ref,
      guildId: thread.guildId,
      channelId: parentId,
    ).canSubscribe;
    ref.listen(
      memberListDetailsSubscriptionProvider(
        thread.guildId,
        parentId,
        canSubscribe,
      ),
      (_, _) {},
    );
    final MemberListViewportListState? list = ref.watch(
      memberListViewportProvider(readAccountUserId(ref)).select(
        (MemberListViewportState state) =>
            state.listFor(memberListChannelKey(thread.guildId, parentId)),
      ),
    );
    final Channel? parent = ref.watch(channelByIdProvider(parentId)).value;
    final String? ownerId = ref
        .watch(guildByIdProvider(thread.guildId))
        .value
        ?.ownerId;
    if (!canSubscribe || list == null || parent == null) {
      return const <(String, List<ThreadMemberEntry>)>[];
    }
    return groupThreadViewers(
      list.rows,
      joinedIds: <String>{
        for (final ThreadMemberEntry entry in members) entry.userId,
      },
      canView: (GuildMemberResponse member) =>
          thread.type != ChannelType.privateThread ||
          moderatesThreadsIn(
            parent: parent,
            guildOwnerId: ownerId,
            rolesById: rolesById,
            member: member,
          ),
    );
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final FluxerLocalizations l10n = FluxerLocalizations.of(context);
    ref.watch(threadMemberListSubscriptionProvider(thread.guildId, thread.id));
    final List<ThreadMemberEntry>? members = ref.watch(
      threadMemberListProvider(thread.id),
    );
    final ThreadActorContext? actor = ref.watch(
      threadActorContextProvider(thread.id),
    );
    final String? currentUserId = ref.watch(currentUserIdProvider);
    final bool canRemove =
        actor != null && canRemoveThreadMember(actor) == null;
    final Map<String, db.Role> rolesById =
        ref.watch(guildRolesByIdProvider(thread.guildId)).value ??
        const <String, db.Role>{};
    final List<(String, List<ThreadMemberEntry>)> viewers = _watchViewers(
      ref,
      members ?? const <ThreadMemberEntry>[],
      rolesById,
    );
    if (members == null) {
      return const Center(child: FluxerLoadingSpinner());
    }
    if (members.isEmpty && viewers.isEmpty) {
      return Center(
        child: Padding(
          padding: EdgeInsets.all(context.layout.s4),
          child: Text(
            l10n.threadMembersEmpty,
            style: context.textStyles.bodySmall.copyWith(
              color: context.colors.textPrimaryMuted,
            ),
            textAlign: TextAlign.center,
          ),
        ),
      );
    }
    return ListView(
      controller: scrollController,
      padding: FluxerBottomSheet.scrollViewPadding(
        context,
        padding: EdgeInsets.symmetric(horizontal: context.layout.s4),
      ),
      children: <Widget>[
        // fork: Joined first, then the rest in the member list's groups.
        if (members.isNotEmpty)
          FluxerListSection(
            header: '${l10n.threadBrowserJoined} — ${members.length}',
            children: <Widget>[
              for (final ThreadMemberEntry entry in members)
                _memberRow(
                  context,
                  ref,
                  entry,
                  removable: canRemove && entry.userId != currentUserId,
                ),
            ],
          ),
        for (final (String groupId, List<ThreadMemberEntry> rows) in viewers)
          FluxerListSection(
            header:
                '${resolveMemberListGroupName(groupId: groupId, rolesById: rolesById)} — ${rows.length}',
            children: <Widget>[
              for (final ThreadMemberEntry entry in rows)
                _memberRow(context, ref, entry, removable: false),
            ],
          ),
      ],
    );
  }

  Widget _memberRow(
    BuildContext context,
    WidgetRef ref,
    ThreadMemberEntry entry, {
    required bool removable,
  }) {
    final String name = threadMemberDisplayName(entry);
    return FluxerListRow(
      leading: FluxerAvatar.user(
        userId: entry.userId,
        imageUrl: FluxerMediaUrl.userAvatar(
          userId: entry.userId,
          hash: entry.member?.user.avatar,
        ),
        fallbackText: name,
        avatarColor: entry.member?.user.avatarColor,
        size: 36,
        showStatus: false,
      ),
      title: name,
      trailing: removable
          ? FluxerButton.ghost(
              icon: PhosphorIconsBold.userMinus,
              isSquare: true,
              size: FluxerButtonSize.compact,
              semanticLabel: FluxerLocalizations.of(
                context,
              ).threadRemoveMember(name),
              onPressedAsync: () => _remove(ref, entry),
            )
          : null,
      onTap: () => unawaited(
        FluxerUserProfileSheet.show(
          hostContext,
          userId: entry.userId,
          guildId: thread.guildId,
        ),
      ),
    );
  }
}
