import test from 'node:test';
import assert from 'node:assert/strict';
import { assignStudentStudyGroup, assignStudentStudyGroupAndSave, 
  addTelegramStudent,
  addNamedStudent,
  removeStudentAt,
  updateStudentField,
  assignStudyGroupRole,
  clearStudyGroupRoles,
  setStudentRole,
  normalizeStudentUsername,
  normalizeStudentPhone,
  assignStudyGroupRoleByNumber,
  removeGroupRolesAndSetStudent,
  getStudentRosterPage,
  getStudentCard,
  replaceStudentRoster,
  confirmStudentRosterImport,
  formatStudentRosterSummary,
  formatStudentCardText,
  parseStudentNameArgument,
  parseStudentContactInput,
  parseStudentRosterAction
} from '../../.test-build/domain-user/student-management.js';

test('adds Telegram-linked students, updates existing IDs, and enforces the cap', () => {
  const group = { students: [{ name: 'Иван', telegramId: '10', username: 'old' }] };
  assert.equal(addTelegramStudent(group, { name: 'Иван Петров', telegramId: '10', username: 'new' }), 'updated');
  assert.equal(group.students.length, 1);
  assert.equal(group.students[0].username, 'new');
  assert.equal(addTelegramStudent(group, { name: 'Анна', telegramId: '11' }), 'added');
  assert.equal(addTelegramStudent({ students: ['x'] }, { name: 'y', telegramId: '2' }, 1), 'limit');
});

test('adds name-only records without case-insensitive duplicates', () => {
  const group = { students: ['Иван Иванов'] };
  assert.equal(addNamedStudent(group, 'иван иванов'), 'duplicate');
  assert.equal(addNamedStudent(group, 'Пётр Петров'), 'added');
  assert.equal(group.students[1], 'Пётр Петров');
});

test('removes a valid index and rejects invalid indices', () => {
  const group = { students: ['A', 'B'] };
  assert.equal(removeStudentAt(group, 4), undefined);
  assert.equal(removeStudentAt(group, 1), 'B');
  assert.deepEqual(group.students, ['A']);
});

test('updates contact fields for both legacy string and object records', () => {
  const group = { students: ['Иван Иванов', { name: 'Анна' }] };
  updateStudentField(group, 0, 'username', 'ivan');
  updateStudentField(group, 1, 'phone', '+37255555555');
  assert.deepEqual(group.students, [
    { name: 'Иван Иванов', username: 'ivan' },
    { name: 'Анна', phone: '+37255555555' }
  ]);
});

test('assigns group-specific roles and synchronizes user profile fields', () => {
  const group = { studyGroup: 'Группа 1' };
  const user = {};
  assignStudyGroupRole(group, user, 'zam', 42, {
    username: 'student42', chatId: -100, institutionId: 'inst_001', groupName: 'Группа 1'
  });
  assert.equal(group.zamId, '42');
  assert.equal(group._roleAssignmentsInitialized, true);
  assert.deepEqual(user, {
    role: 'zam', username: 'student42', group: 'Группа 1',
    groupChatId: '-100', institutionId: 'inst_001'
  });
});

test('clears only the requested chat roles and reports each removed assignment', () => {
  const groups = [
    { chatId: '-1', starostaId: '7', zamId: '8' },
    { chatId: '-2', starostaId: '7', zamId: '' }
  ];
  assert.equal(clearStudyGroupRoles(groups, '7', '-1'), 1);
  assert.equal(groups[0].starostaId, '');
  assert.equal(groups[1].starostaId, '7');
  assert.equal(clearStudyGroupRoles(groups, '7'), 1);
  assert.equal(groups[1].starostaId, '');
});

test('can clear a self-assigned role without marking unrelated migration state initialized', () => {
  const groups = [{ starostaId: '7', _roleAssignmentsInitialized: false }];
  clearStudyGroupRoles(groups, '7', undefined, false);
  assert.equal(groups[0].starostaId, '');
  assert.equal(groups[0]._roleAssignmentsInitialized, false);
});

test('sets the student role and only clears matching chat context', () => {
  const user = { role: 'starosta', groupChatId: '-100' };
  setStudentRole(user, '-100');
  assert.equal(user.role, 'student');
  assert.equal('groupChatId' in user, false);
});


test('normalizes student usernames with the legacy validation rules', () => {
  assert.deepEqual(normalizeStudentUsername('@student_1'), { ok: true, value: 'student_1' });
  assert.deepEqual(normalizeStudentUsername('-'), { ok: true, value: '' });
  assert.deepEqual(normalizeStudentUsername('bad username'), { ok: false });
});

test('normalizes student phone numbers with the legacy international format rules', () => {
  assert.deepEqual(normalizeStudentPhone('+372 5555 5555'), { ok: true, value: '+37255555555' });
  assert.deepEqual(normalizeStudentPhone('-'), { ok: true, value: '' });
  assert.deepEqual(normalizeStudentPhone('12345'), { ok: false });
});


test('assigns a role only to the numbered study group in the current chat', () => {
  const groups = [
    { studyGroup: 'Группа 1', chatId: '-100', starostaId: '' },
    { studyGroup: 'Группа 2', chatId: '-100', starostaId: '' }
  ];
  const user = {};
  const result = assignStudyGroupRoleByNumber(
    groups, user, 'zam', 42, '2',
    { '1': 'Группа 1', '2': 'Группа 2' },
    { username: 'student42', chatId: '-100', institutionId: 'inst_001' }
  );
  assert.equal(result.status, 'assigned');
  assert.equal(groups[0].zamId, undefined);
  assert.equal(groups[1].zamId, '42');
  assert.equal(user.group, 'Группа 2');
});

test('rejects assigning a deputy role to the current group starosta', () => {
  const groups = [{ studyGroup: 'Группа 1', starostaId: '42' }];
  const result = assignStudyGroupRoleByNumber(
    groups, {}, 'zam', 42, '1', { '1': 'Группа 1' },
    { chatId: '-100', institutionId: 'inst_001' }
  );
  assert.deepEqual(result, { status: 'target-is-starosta' });
});

test('reports missing numbered groups without modifying users', () => {
  const user = {};
  const result = assignStudyGroupRoleByNumber(
    [], user, 'starosta', 42, '2', { '1': 'Группа 1' },
    { chatId: '-100', institutionId: 'inst_001' }
  );
  assert.deepEqual(result, { status: 'group-not-found' });
  assert.deepEqual(user, {});
});


test('removes roles globally and synchronizes an existing profile to student', () => {
  const groups = [
    { chatId: '-1', starostaId: '7', zamId: '' },
    { chatId: '-2', starostaId: '', zamId: '7' }
  ];
  const user = { role: 'zam', groupChatId: '-2' };
  const result = removeGroupRolesAndSetStudent(groups, user, '7');
  assert.equal(result.removed, 2);
  assert.equal(user.role, 'student');
  assert.equal(groups[0].starostaId, '');
  assert.equal(groups[1].zamId, '');
});

test('removes roles only from the requested chat and preserves another chat assignment', () => {
  const groups = [
    { chatId: '-1', starostaId: '7', zamId: '' },
    { chatId: '-2', starostaId: '', zamId: '7' }
  ];
  const user = { role: 'zam', groupChatId: '-1' };
  const result = removeGroupRolesAndSetStudent(groups, user, '7', '-1');
  assert.equal(result.removed, 1);
  assert.equal(groups[0].starostaId, '');
  assert.equal(groups[1].zamId, '7');
  assert.equal(user.role, 'student');
  assert.equal('groupChatId' in user, false);
});


test('builds paginated roster entries with stable indexes and clamps page bounds', () => {
  const group = { students: ['A', { name: 'B' }, 'C'] };
  assert.deepEqual(getStudentRosterPage(group, 1, 2), {
    items: [{ index: 2, name: 'C' }], page: 1, pages: 2, total: 3
  });
  assert.deepEqual(getStudentRosterPage(group, 99, 2), {
    items: [{ index: 2, name: 'C' }], page: 1, pages: 2, total: 3
  });
});

test('reads student contact cards from both legacy and object records', () => {
  const group = { students: ['Иван Иванов', {
    name: 'Анна', username: 'anna_1', phone: '+37255555555', telegramId: '42'
  }] };
  assert.deepEqual(getStudentCard(group, 0), {
    index: 0, name: 'Иван Иванов', username: '', phone: '', telegramId: ''
  });
  assert.deepEqual(getStudentCard(group, 1), {
    index: 1, name: 'Анна', username: 'anna_1', phone: '+37255555555', telegramId: '42'
  });
  assert.equal(getStudentCard(group, 2), undefined);
});


test('replaces a reviewed roster, initializes attendance, and syncs user copy', () => {
  const group = { students: ['old'], attendance: undefined };
  const user = {};
  const result = replaceStudentRoster(group, user, ['Иван', 'Анна']);
  assert.deepEqual(result, { count: 2, truncated: false });
  assert.deepEqual(group.students, ['Иван', 'Анна']);
  assert.deepEqual(group.attendance, {});
  assert.deepEqual(user.students, ['Иван', 'Анна']);
  assert.notEqual(user.students, group.students);
});

test('caps imported roster at 100 without mutating the supplied names', () => {
  const names = Array.from({ length: 105 }, (_, i) => 'Student ' + i);
  const group = {};
  const user = {};
  const result = replaceStudentRoster(group, user, names);
  assert.deepEqual(result, { count: 100, truncated: true });
  assert.equal(group.students.length, 100);
  assert.equal(names.length, 105);
});

test('confirms reviewed import and clears only the import workflow fields', () => {
  const group = { students: ['old'] };
  const user = {
    pendingStudentImport: false,
    pendingStudentImportChatId: '-100',
    pendingStudentImportReview: ['New A'],
    fullName: 'Preserve Me'
  };
  const result = confirmStudentRosterImport(group, user, ['New A', 'New B']);
  assert.deepEqual(result, { count: 2, truncated: false });
  assert.deepEqual(group.students, ['New A', 'New B']);
  assert.deepEqual(user.students, ['New A', 'New B']);
  assert.equal('pendingStudentImport' in user, false);
  assert.equal('pendingStudentImportChatId' in user, false);
  assert.equal('pendingStudentImportReview' in user, false);
  assert.equal(user.fullName, 'Preserve Me');
});


test('parses one-based student removal arguments and rejects invalid roster indexes', async () => {
  const { parseStudentRemovalIndex } = await import('../../.test-build/domain-user/student-management.js');
  assert.equal(parseStudentRemovalIndex('1', 3), 0);
  assert.equal(parseStudentRemovalIndex('3', 3), 2);
  assert.equal(parseStudentRemovalIndex(' 2 ', 3), 1);
  assert.equal(parseStudentRemovalIndex('', 3), undefined);
  assert.equal(parseStudentRemovalIndex('0', 3), undefined);
  assert.equal(parseStudentRemovalIndex('-1', 3), undefined);
  assert.equal(parseStudentRemovalIndex('1.5', 3), undefined);
  assert.equal(parseStudentRemovalIndex('4', 3), undefined);
});


test('formats the student roster summary and escapes Telegram HTML characters', () => {
  assert.equal(
    formatStudentRosterSummary('Группа <1> & "А"', 12),
    '👥 <b>Группа &lt;1&gt; &amp; &quot;А&quot;</b>\n👨‍🎓 Всего студентов: <b>12</b>\n\nНажми на студента, чтобы открыть карточку и изменить контакты.'
  );
  assert.ok(formatStudentRosterSummary('Группа', Number.NaN).includes('Всего студентов: <b>0</b>'));
});


test('parses /student name arguments with optional bot username and surrounding whitespace', () => {
  assert.equal(parseStudentNameArgument('/student Иван Иванов'), 'Иван Иванов');
  assert.equal(parseStudentNameArgument('/student@starostagivbot Анна Петрова'), 'Анна Петрова');
  assert.equal(parseStudentNameArgument('/student'), '');
  assert.equal(parseStudentNameArgument('/student   Пётр   '), 'Пётр');
});


test('formats student contact cards with Telegram HTML escaping and legacy fallbacks', () => {
  assert.equal(
    formatStudentCardText({
      index: 0, name: 'Иван <Иванов>', username: '@ivan&1',
      phone: '+372<555>', telegramId: '42&'
    }),
    '👤 <b>Иван &lt;Иванов&gt;</b>\n\n🔹 Username: @ivan&amp;1\n📞 Телефон: <code>+372&lt;555&gt;</code>\n🆔 Telegram ID: <code>42&amp;</code>'
  );
  assert.equal(
    formatStudentCardText({
      index: 1, name: 'Анна', username: '', phone: '', telegramId: ''
    }),
    '👤 <b>Анна</b>\n\n🔹 Username: не указан\n📞 Телефон: <code>не указан</code>\n🆔 Telegram ID: <code>не указан</code>'
  );
  assert.equal(formatStudentCardText(undefined), '❌ Студент не найден.');
});


test('parses student contact edits using the field-specific legacy validators', () => {
  assert.deepEqual(parseStudentContactInput('username', '@student_1'), { ok: true, value: 'student_1' });
  assert.deepEqual(parseStudentContactInput('username', '-'), { ok: true, value: '' });
  assert.deepEqual(parseStudentContactInput('username', 'bad name'), { ok: false, field: 'username' });
  assert.deepEqual(parseStudentContactInput('phone', '+372 5555 5555'), { ok: true, value: '+37255555555' });
  assert.deepEqual(parseStudentContactInput('phone', '-'), { ok: true, value: '' });
  assert.deepEqual(parseStudentContactInput('phone', '37255555555'), { ok: false, field: 'phone' });
});


test('parses student roster card, edit and page callback data safely', () => {
  assert.deepEqual(parseStudentRosterAction('studentcard:12'), { type: 'card', index: 12 });
  assert.deepEqual(parseStudentRosterAction('studentedit:phone:3'), { type: 'edit', field: 'phone', index: 3 });
  assert.deepEqual(parseStudentRosterAction('studentedit:username:0'), { type: 'edit', field: 'username', index: 0 });
  assert.deepEqual(parseStudentRosterAction('studentpage:4'), { type: 'page', page: 4 });
  assert.equal(parseStudentRosterAction('studentedit:email:2'), undefined);
  assert.equal(parseStudentRosterAction('studentcard:-1'), undefined);
  assert.equal(parseStudentRosterAction('studentpage:1x'), undefined);
  assert.equal(parseStudentRosterAction('studentpage:999999999999999999999'), undefined);
});


test('assigns a student to the selected group and preserves manager roles', () => {
  const group = { studyGroup: 'Группа 2', institutionId: 'inst-2' };
  const student = { role: 'starosta', group: 'Группа 1' };
  const result = assignStudentStudyGroup([group], student, 'Группа 2', -1002, 'default', 7, false, () => true);
  assert.equal(result.status, 'assigned');
  assert.equal(student.group, 'Группа 2');
  assert.equal(student.studyGroup, 'Группа 2');
  assert.equal(student.groupChatId, '-1002');
  assert.equal(student.institutionId, 'inst-2');
  assert.equal(student.role, 'starosta');
});

test('rejects unauthorized assignment and does not change the student profile', () => {
  const student = { role: 'student', group: 'Группа 1' };
  let saves = 0;
  const result = assignStudentStudyGroupAndSave(
    [{ studyGroup: 'Группа 2' }], student, 'Группа 2', -1002, 'default', 7, false, () => false,
    () => { saves += 1; }
  );
  assert.equal(result.status, 'forbidden');
  assert.equal(student.group, 'Группа 1');
  assert.equal(saves, 0);
});

test('returns group-not-found without modifying or saving the profile', () => {
  const student = { role: 'student', group: 'Группа 1' };
  let saves = 0;
  const result = assignStudentStudyGroupAndSave(
    [], student, 'Группа 2', -1002, 'default', 7, true, () => true,
    () => { saves += 1; }
  );
  assert.equal(result.status, 'group-not-found');
  assert.equal(student.group, 'Группа 1');
  assert.equal(saves, 0);
});


test('parses only valid /setstudentgroup command arguments', async () => {
  const { parseStudentGroupNumber } = await import('../../.test-build/domain-user/student-management.js');
  assert.equal(parseStudentGroupNumber('/setstudentgroup 1'), '1');
  assert.equal(parseStudentGroupNumber('/setstudentgroup@starostagivbot 2'), '2');
  assert.equal(parseStudentGroupNumber(' /setstudentgroup   2  '), '2');
  assert.equal(parseStudentGroupNumber('/setstudentgroup'), undefined);
  assert.equal(parseStudentGroupNumber('/setstudentgroup 3'), undefined);
  assert.equal(parseStudentGroupNumber('/setstudentgroup 1 extra'), undefined);
  assert.equal(parseStudentGroupNumber('/other 1'), undefined);
});
