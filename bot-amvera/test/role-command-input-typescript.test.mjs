import test from 'node:test';
import assert from 'node:assert/strict';
import { parseStudyGroupNumber } from '../../.test-build/domain/role-command-input.js';

test('parses supported numbered study groups with flexible whitespace', () => {
  assert.equal(parseStudyGroupNumber('/starosta 1'), '1');
  assert.equal(parseStudyGroupNumber('/zam    2'), '2');
  assert.equal(parseStudyGroupNumber('/setstarosta@starostagivbot 1'), '1');
});

test('rejects missing, unsupported, and malformed group numbers', () => {
  for (const value of ['', '/starosta', '/starosta 3', null, 42]) {
    assert.equal(parseStudyGroupNumber(value), null);
  }
});


test('uses the replied-to Telegram member as role target, otherwise the command sender', async () => {
  const { resolveRoleAssignmentTarget } = await import('../../.test-build/domain/role-command-input.js');
  const sender = { id: 100, username: 'sender', first_name: 'Sender' };
  const replied = { id: 200, username: 'member', first_name: 'Member' };
  assert.equal(resolveRoleAssignmentTarget(replied, sender), replied);
  assert.equal(resolveRoleAssignmentTarget(undefined, sender), sender);
  assert.equal(resolveRoleAssignmentTarget(null, sender), sender);
});
