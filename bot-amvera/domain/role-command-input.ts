/** Parse the numbered study-group argument used by role assignment commands. */
export type StudyGroupNumber = '1' | '2';

export function parseStudyGroupNumber(commandText: unknown): StudyGroupNumber | null {
  if (typeof commandText !== 'string') return null;
  const parts = commandText.trim().split(/\s+/).filter(Boolean);
  const number = parts[1];
  return number === '1' || number === '2' ? number : null;
}


export interface TelegramRoleTarget {
  id: string | number;
  username?: string;
  first_name?: string;
}

/** Resolve /zam target: replied-to member when present, otherwise the command sender. */
export function resolveRoleAssignmentTarget(
  repliedUser: TelegramRoleTarget | null | undefined,
  commandUser: TelegramRoleTarget
): TelegramRoleTarget {
  return repliedUser && (typeof repliedUser.id === 'string' || typeof repliedUser.id === 'number')
    ? repliedUser
    : commandUser;
}
