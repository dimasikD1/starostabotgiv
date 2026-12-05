import {
  addTelegramStudent,
  addNamedStudent,
  removeStudentAt,
  updateStudentField,
  confirmStudentRosterImport,
  clearStudentRosterImport,
  type StudentUser,
  type StudentField,
  type StudentRecord,
  type StudentRosterGroup,
  type AddStudentResult
} from './student-management.js';

export function addTelegramStudentAndSave(
  group: StudentRosterGroup,
  student: { name: string; telegramId: string; username?: string },
  save: () => void
): AddStudentResult {
  const result = addTelegramStudent(group, student);
  if (result === 'added' || result === 'updated') save();
  return result;
}

export function addNamedStudentAndSave(
  group: StudentRosterGroup,
  name: string,
  save: () => void
): AddStudentResult {
  const result = addNamedStudent(group, name);
  if (result === 'added') save();
  return result;
}

export function removeStudentAtAndSave(
  group: StudentRosterGroup,
  index: number,
  save: () => void
): unknown | undefined {
  const result = removeStudentAt(group, index);
  if (result !== undefined) save();
  return result;
}

/** Update a student contact and clear its pending workflow before one database save. */
export function updateStudentContactAndSave(
  group: StudentRosterGroup,
  index: number,
  field: StudentField,
  value: string,
  clearPending: () => void,
  save: () => void
): StudentRecord | undefined {
  const result = updateStudentField(group, index, field, value);
  if (!result) return undefined;
  clearPending();
  save();
  return result;
}


/** Commit a reviewed student roster, clear its pending state, and persist once. */
export function confirmStudentRosterImportAndSave(
  group: StudentRosterGroup,
  user: StudentUser,
  names: string[],
  save: () => void
): { count: number; truncated: boolean } {
  const result = confirmStudentRosterImport(group, user, names);
  save();
  return result;
}


/** Cancel a student roster import and persist the cleared workflow state. */
export function cancelStudentRosterImportAndSave(
  user: StudentUser,
  save: () => void
): void {
  clearStudentRosterImport(user);
  save();
}


/** Begin a roster import in the requested chat, clearing any stale review. */
export function beginStudentRosterImport(user: StudentUser, chatId?: string | number): void {
  user.pendingStudentImport = true;
  user.pendingStudentImportChatId = chatId === undefined ? '' : String(chatId);
  delete user.pendingStudentImportReview;
}

/** Move a parsed roster into review state without changing the saved roster. */
export function prepareStudentRosterImportReview(user: StudentUser, names: string[]): void {
  user.pendingStudentImport = false;
  user.pendingStudentImportReview = [...names];
}

/** Persist the start of a roster import once its caller has authorized it. */
export function beginStudentRosterImportAndSave(
  user: StudentUser,
  chatId: string | number | undefined,
  save: () => void
): void {
  beginStudentRosterImport(user, chatId);
  save();
}

/** Persist a parsed roster preview while keeping confirmation as a separate action. */
export function prepareStudentRosterImportReviewAndSave(
  user: StudentUser,
  names: string[],
  save: () => void
): void {
  prepareStudentRosterImportReview(user, names);
  save();
}


/** Start editing a student's contact field and persist the pending prompt. */
export function beginStudentContactEditAndSave(
  user: StudentUser,
  index: number,
  field: StudentField,
  save: () => void
): void {
  user.pendingStudentField = { type: field, index };
  save();
}

/** Cancel a pending student contact edit and persist the cleared state. */
export function cancelStudentContactEditAndSave(
  user: StudentUser,
  save: () => void
): void {
  delete user.pendingStudentField;
  save();
}


/** Update a contact field, clear its pending edit state, and save exactly once. */
export function updateStudentContactWorkflowAndSave(
  group: StudentRosterGroup,
  user: StudentUser,
  index: number,
  field: StudentField,
  value: string,
  save: () => void
): StudentRecord | undefined {
  const result = updateStudentField(group, index, field, value);
  if (!result) return undefined;
  delete user.pendingStudentField;
  save();
  return result;
}
