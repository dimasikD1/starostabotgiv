import test from 'node:test';
import assert from 'node:assert/strict';
import {
  beginAttendanceHtmlExportAndSave,
  cancelAttendanceHtmlExportAndSave,
  consumeAttendanceHtmlExportAndSave
} from '../../.test-build/domain/attendance-html-workflows.js';

test('pins an HTML export to the selected group and persists once', () => {
  const user = { role: 'starosta', group: 'Group 2' };
  let saves = 0;
  beginAttendanceHtmlExportAndSave(user, '-100::Group 2', () => saves++);
  assert.equal(user.pendingAttendanceHtml, true);
  assert.equal(user.pendingAttendanceHtmlGroupId, '-100::Group 2');
  assert.equal(user.role, 'starosta');
  assert.equal(saves, 1);
});

test('cancels an HTML export without changing unrelated profile fields', () => {
  const user = { pendingAttendanceHtml: true, pendingAttendanceHtmlGroupId: '-100::Group 2', group: 'Group 2' };
  let saves = 0;
  cancelAttendanceHtmlExportAndSave(user, () => saves++);
  assert.equal('pendingAttendanceHtml' in user, false);
  assert.equal('pendingAttendanceHtmlGroupId' in user, false);
  assert.equal(user.group, 'Group 2');
  assert.equal(saves, 1);
});

test('consumes a pending HTML export exactly once and returns its pinned group', () => {
  const user = { pendingAttendanceHtml: true, pendingAttendanceHtmlGroupId: '-100::Group 2' };
  let saves = 0;
  const request = consumeAttendanceHtmlExportAndSave(user, () => saves++);
  assert.deepEqual(request, { active: true, groupId: '-100::Group 2' });
  assert.equal('pendingAttendanceHtml' in user, false);
  assert.equal('pendingAttendanceHtmlGroupId' in user, false);
  assert.deepEqual(consumeAttendanceHtmlExportAndSave(user, () => saves++), { active: false, groupId: '' });
  assert.equal(saves, 1);
});
