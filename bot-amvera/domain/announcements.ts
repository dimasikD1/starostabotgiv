export interface AnnouncementRecord {
  id: string;
  text: string;
  authorId: string;
  authorName: string;
  createdAt: string;
}

export type AnnouncementTextResult =
  | { ok: true; text: string }
  | { ok: false; reason: 'empty' | 'too_long' };

export function normalizeAnnouncementText(value: unknown, maxLength = 3000): AnnouncementTextResult {
  const text = String(value ?? '').trim();
  if (!text) return { ok: false, reason: 'empty' };
  if (text.length > maxLength) return { ok: false, reason: 'too_long' };
  return { ok: true, text };
}

export function createAnnouncementRecord(input: {
  id: string;
  text: string;
  authorId: string | number;
  authorName: string;
  createdAt: string;
}): AnnouncementRecord {
  return {
    id: String(input.id),
    text: String(input.text),
    authorId: String(input.authorId),
    authorName: String(input.authorName),
    createdAt: String(input.createdAt)
  };
}

export function appendAnnouncement<T>(history: readonly T[] | undefined, item: T, limit = 100): T[] {
  const safeLimit = Math.max(1, Math.floor(Number(limit) || 100));
  return [...(history || []), item].slice(-safeLimit);
}

export function formatAnnouncementMessage(
  text: string,
  heading: 'Объявление' | 'Объявление группы',
  escapeHtml: (value: string) => string
): string {
  return '📢 <b>' + heading + '</b>\n\n' + escapeHtml(text);
}


/** Return the newest announcements in the exact order used by the Mini App. */
export function getRecentAnnouncements<T>(history: readonly T[] | undefined, limit = 30): T[] {
  const safeLimit = Math.max(0, Math.floor(Number(limit) || 0));
  if (safeLimit === 0) return [];
  return [...(history || [])].slice(-safeLimit).reverse();
}


export interface AnnouncementChatGroup {
  chatId?: unknown;
  title?: unknown;
  chatTitle?: unknown;
}

/** Build the unique, numeric Telegram chat targets in the same order as the legacy command. */
export function buildAnnouncementChatOptions(
  groups: Record<string, AnnouncementChatGroup | null | undefined> | null | undefined
): Array<{ id: string; title: string }> {
  const chats = Object.entries(groups || {})
    .map(([id, group]) => ({
      id: String(group?.chatId || id),
      title: String(group?.title || group?.chatTitle || ('Чат ' + (group?.chatId || id)))
    }))
    .filter(chat => /^-?\d+$/.test(chat.id));
  return [...new Map(chats.map(chat => [chat.id, chat])).values()];
}

/** Build callback-button rows for the owner announcement target picker. */
export function buildAnnouncementChatKeyboardRows(
  chats: readonly { id: string; title: string }[],
  maxTitleLength = 48
): Array<Array<{ text: string; callbackData: string }>> {
  const safeLength = Math.max(1, Math.floor(Number(maxTitleLength) || 48));
  return chats.map(chat => [{
    text: '📢 ' + String(chat.title).slice(0, safeLength),
    callbackData: 'announcechat:' + String(chat.id)
  }]);
}

/** Check whether a chat selected by an announcement callback is still registered. */
export function isAnnouncementChatConnected(
  groups: Record<string, AnnouncementChatGroup | null | undefined> | null | undefined,
  chatId: string
): boolean {
  return Object.entries(groups || {}).some(([id, group]) => String(group?.chatId || id) === String(chatId));
}


export interface PendingAnnouncementUser {
  pendingAnnouncementChatId?: unknown;
}

export type PendingAnnouncementResult =
  | { status: 'cancelled' }
  | { status: 'command' }
  | { status: 'empty' }
  | { status: 'too-long' }
  | { status: 'chat-disconnected'; chatId: string }
  | { status: 'sent'; chatId: string }
  | { status: 'send-failed'; chatId: string; error: unknown };

export interface PendingAnnouncementDependencies {
  groups: Record<string, AnnouncementChatGroup | null | undefined>;
  save(): void;
  sendMessage(chatId: string, message: string): Promise<void>;
  escapeHtml(value: string): string;
}

/**
 * Handles the pending owner-announcement state without coupling it to Telegraf.
 * The pending target is cleared only on cancellation, stale target, or successful send.
 */
export async function processPendingOwnerAnnouncement(
  user: PendingAnnouncementUser,
  raw: string,
  dependencies: PendingAnnouncementDependencies
): Promise<PendingAnnouncementResult> {
  if (raw.toLowerCase() === '/cancel') {
    delete user.pendingAnnouncementChatId;
    dependencies.save();
    return { status: 'cancelled' };
  }

  if (raw.startsWith('/')) return { status: 'command' };

  const validation = normalizeAnnouncementText(raw);
  if (!validation.ok) {
    return { status: validation.reason === 'empty' ? 'empty' : 'too-long' };
  }

  const chatId = String(user.pendingAnnouncementChatId ?? '');
  if (!isAnnouncementChatConnected(dependencies.groups, chatId)) {
    delete user.pendingAnnouncementChatId;
    dependencies.save();
    return { status: 'chat-disconnected', chatId };
  }

  try {
    await dependencies.sendMessage(
      chatId,
      formatAnnouncementMessage(validation.text, 'Объявление', dependencies.escapeHtml)
    );
  } catch (error) {
    return { status: 'send-failed', chatId, error };
  }

  delete user.pendingAnnouncementChatId;
  dependencies.save();
  return { status: 'sent', chatId };
}


export type AnnouncementChatSelectionResult =
  | { ok: true; chatId: string }
  | { ok: false; reason: 'chat-disconnected' };

/** Validate a selected target and store it as the user's pending announcement destination. */
export function selectOwnerAnnouncementChat(
  user: PendingAnnouncementUser,
  groups: Record<string, AnnouncementChatGroup | null | undefined> | null | undefined,
  chatId: string
): AnnouncementChatSelectionResult {
  const normalizedChatId = String(chatId);
  if (!isAnnouncementChatConnected(groups, normalizedChatId)) {
    return { ok: false, reason: 'chat-disconnected' };
  }
  user.pendingAnnouncementChatId = normalizedChatId;
  return { ok: true, chatId: normalizedChatId };
}
