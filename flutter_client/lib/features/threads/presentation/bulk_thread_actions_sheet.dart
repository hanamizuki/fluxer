import 'package:fluxer_app/features/channels/domain/channel.dart';
import 'package:fluxer_app/features/threads/utils/thread_actions.dart';
import 'package:fluxer_app/features/ui/bottom_sheet/fluxer_confirm_sheet.dart';
import 'package:fluxer_app/features/ui/ui.dart';
import 'package:fluxer_app/l10n/generated/fluxer_localizations.dart';
import 'package:fluxer_app/material_ui.dart';
import 'package:fluxer_app/shared/icons/phosphor.dart';
import 'package:intl/intl.dart';

const _actionGroups = <List<BulkThreadAction>>[
  [BulkThreadAction.mute, BulkThreadAction.unmute],
  [BulkThreadAction.leave],
  [BulkThreadAction.lock, BulkThreadAction.unlock],
  [BulkThreadAction.delete],
];

String bulkThreadActionLabel(
  FluxerLocalizations l10n,
  BulkThreadAction action,
  int count,
) {
  final String label = switch (action) {
    BulkThreadAction.close => l10n.threadArchive,
    BulkThreadAction.mute => l10n.threadMute,
    BulkThreadAction.unmute => l10n.threadUnmute,
    BulkThreadAction.leave => l10n.threadLeave,
    BulkThreadAction.lock => l10n.threadLock,
    BulkThreadAction.unlock => l10n.threadUnlock,
    BulkThreadAction.delete => l10n.threadDelete,
  };
  return '$label (${NumberFormat.decimalPattern(l10n.localeName).format(count)})';
}

IconData _actionIcon(BulkThreadAction action) => switch (action) {
  BulkThreadAction.close => PhosphorIconsFill.archive,
  BulkThreadAction.mute => PhosphorIconsFill.bellSlash,
  BulkThreadAction.unmute => PhosphorIconsFill.bell,
  BulkThreadAction.leave => PhosphorIconsFill.signOut,
  BulkThreadAction.lock => PhosphorIconsFill.lock,
  BulkThreadAction.unlock => PhosphorIconsFill.lockOpen,
  BulkThreadAction.delete => PhosphorIconsFill.trash,
};

Future<BulkThreadAction?> showBulkThreadActionsSheet(
  BuildContext context,
  Map<BulkThreadAction, List<Channel>> targets,
) {
  final FluxerLocalizations l10n = FluxerLocalizations.of(context);
  return FluxerBottomSheet.show<BulkThreadAction>(
    context,
    title: l10n.threadMoreOptions,
    variant: FluxerBottomSheetVariant.menu,
    builder: (sheetContext, _) => FluxerBottomSheetContent(
      child: FluxerBottomSheetGroupColumn(
        children: <Widget>[
          for (final group in _actionGroups)
            if (group.any((action) => targets[action]!.isNotEmpty))
              FluxerMenuGroup(
                children: <Widget>[
                  for (final action in group)
                    if (targets[action]!.isNotEmpty)
                      FluxerBottomSheetMenuItem(
                        icon: _actionIcon(action),
                        label: bulkThreadActionLabel(
                          l10n,
                          action,
                          targets[action]!.length,
                        ),
                        isDanger: action == BulkThreadAction.delete,
                        onTap: () => Navigator.of(sheetContext).pop(action),
                      ),
                ],
              ),
        ],
      ),
    ),
  );
}

Future<bool?> confirmBulkThreadAction(
  BuildContext context,
  BulkThreadAction action,
  List<String> threadNames,
) {
  final FluxerLocalizations l10n = FluxerLocalizations.of(context);
  final String label = bulkThreadActionLabel(l10n, action, threadNames.length);
  return FluxerConfirmSheet.show(
    context,
    title: label,
    description: action == BulkThreadAction.delete
        ? l10n.threadBulkDeleteWarning
        : l10n.threadBulkLeaveWarning,
    body: Text(threadNames.join('\n')),
    confirmLabel: label,
    cancelLabel: l10n.cancel,
    isDanger: true,
  );
}
