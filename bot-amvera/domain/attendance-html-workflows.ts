export type AttendanceHtmlPeriod = 'week' | 'month' | 'all';

export interface AttendanceHtmlExportState {
  pendingAttendanceHtml?: boolean;
  pendingAttendanceHtmlGroupId?: string;
}

export interface AttendanceHtmlExportRequest {
  active: boolean;
  groupId: string;
}

/** Start an HTML attendance export and pin it to the group selected by the manager. */
export function beginAttendanceHtmlExportAndSave<T extends AttendanceHtmlExportState>(
  user: T,
  groupId: string,
  save: () => void
): void {
  user.pendingAttendanceHtml = true;
  user.pendingAttendanceHtmlGroupId = groupId;
  save();
}

/** Cancel an HTML attendance export and remove only its temporary state. */
export function cancelAttendanceHtmlExportAndSave<T extends AttendanceHtmlExportState>(
  user: T,
  save: () => void
): void {
  delete user.pendingAttendanceHtml;
  delete user.pendingAttendanceHtmlGroupId;
  save();
}

/** Consume the pinned export request once; stale callbacks leave user state untouched. */
export function consumeAttendanceHtmlExportAndSave<T extends AttendanceHtmlExportState>(
  user: T,
  save: () => void
): AttendanceHtmlExportRequest {
  if (!user.pendingAttendanceHtml) return { active: false, groupId: '' };
  const request = {
    active: true,
    groupId: String(user.pendingAttendanceHtmlGroupId || '')
  };
  delete user.pendingAttendanceHtml;
  delete user.pendingAttendanceHtmlGroupId;
  save();
  return request;
}
