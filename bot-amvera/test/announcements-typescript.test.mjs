import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeAnnouncementText,
  createAnnouncementRecord,
  appendAnnouncement,
  formatAnnouncementMessage,
  buildAnnouncementChatKeyboardRows,
  isAnnouncementChatConnected,
  processPendingOwnerAnnouncement,
  selectOwnerAnnouncementChat
} from '../domain/.build/announcements.js';

const escapeHtml = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

test('normalizes announcement text and rejects empty or oversized content', () => {
  assert.deepEqual(normalizeAnnouncementText('  Важная новость  '), { ok: true, text: 'Важная новость' });
  assert.deepEqual(normalizeAnnouncementText('  '), { ok: false, reason: 'empty' });
  assert.deepEqual(normalizeAnnouncementText('12345', 4), { ok: false, reason: 'too_long' });
});

test('creates compatible announcement records with string identifiers', () => {
  assert.deepEqual(createAnnouncementRecord({
    id: 'abc', text: 'Текст', authorId: 123, authorName: 'Староста', createdAt: '2026-11-22T10:00:00.000Z'
  }), {
    id: 'abc', text: 'Текст', authorId: '123', authorName: 'Староста', createdAt: '2026-11-22T10:00:00.000Z'
  });
});

test('keeps only the newest 100 announcements by default', () => {
  const result = appendAnnouncement(Array.from({ length: 100 }, (_, i) => i), 100);
  assert.equal(result.length, 100);
  assert.equal(result[0], 1);
  assert.equal(result.at(-1), 100);
  assert.deepEqual(appendAnnouncement(undefined, 'first'), ['first']);
});

test('formats both existing Telegram announcement headings and escapes content', () => {
  assert.equal(formatAnnouncementMessage('<Новость & текст>', 'Объявление', escapeHtml), '📢 <b>Объявление</b>\n\n&lt;Новость &amp; текст&gt;');
  assert.equal(formatAnnouncementMessage('Текст', 'Объявление группы', escapeHtml), '📢 <b>Объявление группы</b>\n\nТекст');
});


test('returns newest announcements first without mutating source history', async () => {
  const { getRecentAnnouncements } = await import('../domain/.build/announcements.js');
  const source = ['a', 'b', 'c', 'd'];
  assert.deepEqual(getRecentAnnouncements(source, 3), ['d', 'c', 'b']);
  assert.deepEqual(source, ['a', 'b', 'c', 'd']);
  assert.deepEqual(getRecentAnnouncements(undefined), []);
  assert.deepEqual(getRecentAnnouncements(source, 0), []);
});


test('builds unique announcement chat targets and ignores invalid chat IDs', async () => {
  const { buildAnnouncementChatOptions } = await import('../domain/.build/announcements.js');
  const groups = {
    '-1001': { title: 'Первый чат' },
    '-1002': { chatId: '-1002', chatTitle: 'Второй чат' },
    alias: { chatId: '-1001', title: 'Обновлённое название' },
    invalid: { chatId: 'not-a-chat', title: 'Не подходит' }
  };
  assert.deepEqual(buildAnnouncementChatOptions(groups), [
    { id: '-1001', title: 'Обновлённое название' },
    { id: '-1002', title: 'Второй чат' }
  ]);
  assert.deepEqual(buildAnnouncementChatOptions(undefined), []);
});


test('builds announcement target keyboard rows with legacy labels and callback data', () => {
  assert.deepEqual(buildAnnouncementChatKeyboardRows([
    { id: '-100123', title: 'Учебная группа' },
    { id: '456', title: 'x'.repeat(60) }
  ]), [
    [{ text: '📢 Учебная группа', callbackData: 'announcechat:-100123' }],
    [{ text: '📢 ' + 'x'.repeat(48), callbackData: 'announcechat:456' }]
  ]);
});


test('checks whether an announcement callback still targets a registered chat', () => {
  const groups = {
    legacyKey: { chatId: '-1007' },
    '123': { title: 'Fallback chat' },
    disabled: null
  };
  assert.equal(isAnnouncementChatConnected(groups, '-1007'), true);
  assert.equal(isAnnouncementChatConnected(groups, '123'), true);
  assert.equal(isAnnouncementChatConnected(groups, '999'), false);
  assert.equal(isAnnouncementChatConnected(undefined, '123'), false);
});


test('cancels a pending owner announcement and persists the cleared state', async () => {
  const user = { pendingAnnouncementChatId: '-1007' };
  let saves = 0;
  const result = await processPendingOwnerAnnouncement(user, '/cancel', {
    groups: { '-1007': { title: 'Группа' } },
    save: () => { saves += 1; },
    sendMessage: async () => { throw new Error('must not send'); },
    escapeHtml
  });
  assert.deepEqual(result, { status: 'cancelled' });
  assert.equal(user.pendingAnnouncementChatId, undefined);
  assert.equal(saves, 1);
});

test('keeps pending announcement state for invalid text and slash commands', async () => {
  const user = { pendingAnnouncementChatId: '-1007' };
  let saves = 0;
  const dependencies = {
    groups: { '-1007': { title: 'Группа' } },
    save: () => { saves += 1; },
    sendMessage: async () => { throw new Error('must not send'); },
    escapeHtml
  };
  assert.deepEqual(await processPendingOwnerAnnouncement(user, '   ', dependencies), { status: 'empty' });
  assert.deepEqual(await processPendingOwnerAnnouncement(user, '/help', dependencies), { status: 'command' });
  assert.equal(user.pendingAnnouncementChatId, '-1007');
  assert.equal(saves, 0);
});

test('clears a pending target that is no longer registered', async () => {
  const user = { pendingAnnouncementChatId: '-1007' };
  let saves = 0;
  const result = await processPendingOwnerAnnouncement(user, 'Новость', {
    groups: {},
    save: () => { saves += 1; },
    sendMessage: async () => {},
    escapeHtml
  });
  assert.deepEqual(result, { status: 'chat-disconnected', chatId: '-1007' });
  assert.equal(user.pendingAnnouncementChatId, undefined);
  assert.equal(saves, 1);
});

test('clears pending state only after a successful announcement send', async () => {
  const user = { pendingAnnouncementChatId: '-1007' };
  let saves = 0;
  let sentMessage;
  const result = await processPendingOwnerAnnouncement(user, '  Важная новость  ', {
    groups: { '-1007': { title: 'Группа' } },
    save: () => { saves += 1; },
    sendMessage: async (chatId, message) => { sentMessage = { chatId, message }; },
    escapeHtml
  });
  assert.deepEqual(result, { status: 'sent', chatId: '-1007' });
  assert.deepEqual(sentMessage, {
    chatId: '-1007',
    message: '📢 <b>Объявление</b>\n\nВажная новость'
  });
  assert.equal(user.pendingAnnouncementChatId, undefined);
  assert.equal(saves, 1);
});

test('retains pending state when Telegram delivery fails so the owner can retry', async () => {
  const user = { pendingAnnouncementChatId: '-1007' };
  let saves = 0;
  const error = new Error('telegram unavailable');
  const result = await processPendingOwnerAnnouncement(user, 'Новость', {
    groups: { '-1007': { title: 'Группа' } },
    save: () => { saves += 1; },
    sendMessage: async () => { throw error; },
    escapeHtml
  });
  assert.equal(result.status, 'send-failed');
  if (result.status === 'send-failed') {
    assert.equal(result.chatId, '-1007');
    assert.equal(result.error, error);
  }
  assert.equal(user.pendingAnnouncementChatId, '-1007');
  assert.equal(saves, 0);
});


test('selects only registered announcement targets and stores the normalized chat ID', () => {
  const user = {};
  assert.deepEqual(selectOwnerAnnouncementChat(user, { legacy: { chatId: '-1007' } }, '-1007'), { ok: true, chatId: '-1007' });
  assert.equal(user.pendingAnnouncementChatId, '-1007');
  assert.deepEqual(selectOwnerAnnouncementChat(user, {}, '-999'), { ok: false, reason: 'chat-disconnected' });
  assert.equal(user.pendingAnnouncementChatId, '-1007');
});
