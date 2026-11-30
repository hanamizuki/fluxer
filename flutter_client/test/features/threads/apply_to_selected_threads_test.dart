import 'package:flutter_test/flutter_test.dart';
import 'package:fluxer_app/features/threads/utils/thread_actions.dart';

void main() {
  test('continues after a failed close and retries only that thread', () async {
    final List<String> attempts = <String>[];
    final Set<String> failed = await applyToSelectedThreads(
      <String>{'first', 'second', 'third'},
      apply: (String id) async {
        attempts.add(id);
        if (id == 'second') {
          throw StateError('Update failed');
        }
      },
      isCurrent: () => true,
    );
    expect(attempts, <String>['first', 'second', 'third']);
    expect(failed, <String>{'second'});

    final Set<String> retry = await applyToSelectedThreads(
      failed,
      apply: (String id) async => attempts.add(id),
      isCurrent: () => true,
    );
    expect(attempts, <String>['first', 'second', 'third', 'second']);
    expect(retry, isEmpty);
  });

  test(
    'leaves remaining threads alone when the selection context changes',
    () async {
      final List<String> attempts = <String>[];
      await applyToSelectedThreads(
        <String>{'first', 'second'},
        apply: (String id) async => attempts.add(id),
        isCurrent: () => attempts.isEmpty,
      );
      expect(attempts, <String>['first']);
    },
  );
}
