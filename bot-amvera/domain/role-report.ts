export interface RoleReportSourceGroup {
  [key: string]: unknown;
  institutionId?: unknown;
  studyGroup?: unknown;
  title?: unknown;
  chatId?: unknown;
  starostaId?: unknown;
  zamId?: unknown;
}

export interface RoleReportGroup extends RoleReportSourceGroup {
  _sourceGroups: RoleReportSourceGroup[];
}

/**
 * Merge duplicate chat registrations into one institution + study-group card.
 * Keeps the first record's display fields and the original source order.
 */
export function groupRoleReportSources(
  groups: readonly RoleReportSourceGroup[]
): RoleReportGroup[] {
  const grouped = new Map<string, RoleReportGroup>();
  for (const group of groups) {
    const key = String(group.institutionId || '') + '::' +
      String(group.studyGroup || group.title || '');
    const existing = grouped.get(key);
    if (existing) {
      existing._sourceGroups.push(group);
    } else {
      grouped.set(key, { ...group, _sourceGroups: [group] });
    }
  }
  return [...grouped.values()];
}

export function roleReportSourceChatIds(group: RoleReportGroup): Set<string> {
  return new Set(group._sourceGroups.map(source => String(source.chatId || '')));
}

export function firstAssignedRoleId(
  group: RoleReportGroup,
  role: 'starostaId' | 'zamId'
): string {
  return group._sourceGroups.map(source => String(source[role] || '')).find(Boolean) || '';
}

/** Restrict role report source groups to the institutions visible to the requester. */
export function filterRoleReportGroups<T extends RoleReportSourceGroup>(
  groups: readonly T[],
  isPlatformOwner: boolean,
  isPlatformOwnerUser: (userId: string) => boolean,
  allowedInstitutionIds: readonly string[]
): T[] {
  if (isPlatformOwner) return [...groups];
  const allowed = new Set(allowedInstitutionIds.map(String));
  return groups.filter(group => allowed.has(String(group.institutionId || '')));
}


export interface RoleReportUser {
  fullName?: unknown;
  fio?: unknown;
  username?: unknown;
  group?: unknown;
  groupChatId?: unknown;
}

export interface RoleReportMemberRow {
  id: string;
  name: string;
  role: '👑 Староста' | '⭐ Заместитель' | '👨‍🎓 Студент';
}

/** Build the ordered member and assigned-role rows for one merged study-group card. */
export function buildRoleReportMemberRows(
  group: RoleReportGroup,
  users: Record<string, RoleReportUser>,
  isPlatformOwner: (userId: string) => boolean
): RoleReportMemberRow[] {
  const sourceChatIds = roleReportSourceChatIds(group);
  const starostaId = firstAssignedRoleId(group, 'starostaId');
  const zamId = firstAssignedRoleId(group, 'zamId');
  const members = Object.entries(users).filter(([userId, user]) =>
    !isPlatformOwner(userId) &&
    String(user.group || '') === String(group.studyGroup || '') &&
    (!user.groupChatId || sourceChatIds.has(String(user.groupChatId)))
  );
  const roleFor = (userId: string): RoleReportMemberRow['role'] =>
    starostaId === userId ? '👑 Староста' :
      zamId === userId ? '⭐ Заместитель' : '👨‍🎓 Студент';
  const rows: RoleReportMemberRow[] = members.map(([id, user]) => ({
    id,
    name: String(user.fullName || user.fio || (user.username && '@' + String(user.username)) || 'ID ' + id),
    role: roleFor(String(id))
  }));
  for (const [id, role] of [[starostaId, '👑 Староста'], [zamId, '⭐ Заместитель']] as const) {
    if (id && !members.some(([memberId]) => String(memberId) === id)) {
      const user = users[id] || {};
      rows.unshift({
        id,
        name: String(user.fullName || user.fio || (user.username && '@' + String(user.username)) || 'ID ' + id),
        role
      });
    }
  }
  return rows;
}


export interface RoleReportInstitution {
  name?: unknown;
}

export function buildRoleReportMessage(
  groups: readonly RoleReportSourceGroup[],
  users: Record<string, RoleReportUser>,
  institutions: Record<string, RoleReportInstitution>,
  isPlatformOwner: boolean,
  isPlatformOwnerUser: (userId: string) => boolean,
  allowedInstitutionIds: readonly string[],
  escapeHtml: (value: unknown) => string
): string {
  const visibleGroups = filterRoleReportGroups(groups, isPlatformOwner, allowedInstitutionIds);
  const mergedGroups = groupRoleReportSources(visibleGroups);
  if (!mergedGroups.length) return '';

  const blocks = [];
  for (const group of mergedGroups) {
    const institutionName = institutions[String(group.institutionId || '')]?.name || 'Учебное заведение';
    const members = buildRoleReportMemberRows(group, users, isPlatformOwnerUser);
    const lines = members.map(member =>
      '• ' + member.role + ' — ' + escapeHtml(member.name) + ' <code>' + escapeHtml(member.id) + '</code>'
    );
    blocks.push(
      '🏫 <b>' + escapeHtml(institutionName) + '</b>\n📚 <b>' +
      escapeHtml(group.studyGroup || 'Учебная группа') + '</b>\n' +
      (lines.length ? lines.join('\n') : 'Пока нет пользователей, выбравших эту группу.')
    );
  }

  let output = '👥 <b>Роли пользователей по учебным группам</b>\n\n' + blocks.join('\n\n');
  if (output.length > 3900) output = output.slice(0, 3850) + '\n\n… Список большой, часть записей не показана.';
  return output;
}
