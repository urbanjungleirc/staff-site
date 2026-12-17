import { describe, expect, test } from 'vitest';
import {
  progressText,
  minutesLeft,
  pauseDelayMs,
  previewHeadline,
  validateStudentForm,
  studentToForm,
  problemsText,
  sourceLabel,
  savedMessage,
} from '../students-logic.js';

// The current-student page (enrolments/students.html) drives the Worker's
// import in steps and shows its preview; these are its wording and form
// rules. The shapes below are the Worker's answers as
// payments-worker/test/enrolment-students.test.js pins them.

const reading = (progress, extra = {}) => ({
  status: 'reading',
  progress: { rosters_left: 0, members_left: 0, students_found: 0, requests: 0, ...progress },
  paused: null,
  ...extra,
});

describe('progressText', () => {
  test.each([
    [reading({ rosters_left: 4 }), 'Reading class bookings: 4 class dates left.'],
    [reading({ rosters_left: 1, students_found: 12 }), 'Reading class bookings: 1 class date left. 12 students found so far.'],
    [reading({ members_left: 40, students_found: 52 }), 'Looking up parent emails: 40 left of 52 students.'],
    [reading({ members_left: 1, students_found: 1 }), 'Looking up parent emails: 1 left of 1 student.'],
    [{ status: 'ready', progress: { students_found: 52 } }, 'Read 52 students from Clubworx.'],
  ])('%j', (imp, expected) => {
    expect(progressText(imp)).toBe(expected);
  });
});

describe('minutesLeft — 40 Clubworx calls a minute', () => {
  test.each([
    [reading({ rosters_left: 0, members_left: 0 }), 0],
    [reading({ rosters_left: 4 }), 1],
    [reading({ rosters_left: 20, members_left: 150 }), 5], // 170 calls ≈ 4.25 min
  ])('%j → %i', (imp, expected) => {
    expect(minutesLeft(imp)).toBe(expected);
  });
});

describe('pauseDelayMs', () => {
  test('waits as long as the Worker says after a Clubworx throttle', () => {
    expect(pauseDelayMs(reading({}, { paused: { reason: 'throttled', retry_after_seconds: 20 } }))).toBe(20_000);
  });
  test('no pause, no wait', () => {
    expect(pauseDelayMs(reading({}))).toBe(0);
  });
  test('a pause without a number still waits a while', () => {
    expect(pauseDelayMs(reading({}, { paused: { reason: 'network' } }))).toBe(10_000);
  });
});

describe('previewHeadline', () => {
  test('names every change and the rows to fix', () => {
    expect(previewHeadline({ new: 4, unchanged: 30, changed: 1, removed: 2, unresolved: 3, kept_manual: 1 }))
      .toBe('4 new, 1 changed, 2 removed, 30 unchanged, 1 kept as fixed by hand. 3 need fixing before the window opens.');
  });
  test('a first import', () => {
    expect(previewHeadline({ new: 1, unchanged: 0, changed: 0, removed: 0, unresolved: 0, kept_manual: 0 }))
      .toBe('1 new. Nothing to fix.');
  });
  test('nothing found', () => {
    expect(previewHeadline({ new: 0, unchanged: 0, changed: 0, removed: 0, unresolved: 0, kept_manual: 0 }))
      .toBe('No students found. Nothing to fix.');
  });
});

describe('validateStudentForm — the same rules the Worker applies', () => {
  test('a full name and parent email, contact key optional', () => {
    expect(validateStudentForm({ full_name: '  Mia  Nguyen ', email: ' Parent@Example.com ', contact_key: '' }))
      .toEqual({ payload: { full_name: 'Mia Nguyen', email: 'parent@example.com', contact_key: null }, errors: [] });
  });
  test('keeps a contact key when given', () => {
    expect(validateStudentForm({ full_name: 'Mia Nguyen', email: 'p@example.com', contact_key: ' ck-9 ' }).payload.contact_key)
      .toBe('ck-9');
  });
  test.each([
    [{ full_name: 'Mia', email: 'p@example.com' }, ['Give the child\'s first and last name.']],
    [{ full_name: 'Mia Nguyen', email: 'nope' }, ['Give the parent\'s email address.']],
    [{ full_name: '', email: '' }, ['Give the child\'s first and last name.', 'Give the parent\'s email address.']],
  ])('%j', (form, errors) => {
    expect(validateStudentForm(form)).toEqual({ payload: null, errors });
  });
});

test('studentToForm fills the fix form from a row, blanks for nulls', () => {
  expect(studentToForm({ id: 'x', full_name: 'Leo', email: null, contact_key: 'k2' }))
    .toEqual({ full_name: 'Leo', email: '', contact_key: 'k2' });
});

test('problemsText', () => {
  expect(problemsText(['no email', 'no Clubworx contact key'])).toBe('No email; no Clubworx contact key.');
  expect(problemsText([])).toBe('');
});

test('sourceLabel', () => {
  expect(sourceLabel('import')).toBe('From Clubworx');
  expect(sourceLabel('manual')).toBe('Added by hand');
});

// The Worker's contact lookup after a manual add or fix (vouchers#162):
// lookup is null when staff typed the key, else { result, email? }.
describe('savedMessage — the lookup result, coloured by severity', () => {
  test.each([
    ['added', null, 'ok', 'Added Leo Smith.'],
    ['fixed', null, 'ok', 'Fixed Leo Smith.'],
    ['added', { result: 'found' }, 'ok', 'Added Leo Smith and found their Clubworx contact.'],
    ['fixed', { result: 'found' }, 'ok', 'Fixed Leo Smith and found their Clubworx contact.'],
    ['added', { result: 'no_match' }, 'warn',
      'Added Leo Smith. No Clubworx contact called Leo Smith. Check the spelling, or add them in Clubworx and save again.'],
    ['fixed', { result: 'email_differs', email: 'other@example.com' }, 'warn',
      "Fixed Leo Smith. Leo Smith is in Clubworx with other@example.com. If that's the parent's address, change it here and save again."],
    ['added', { result: 'several' }, 'error',
      "Added Leo Smith. Several Clubworx contacts are called Leo Smith, so we can't tell which. Enrol this child at the desk."],
    ['added', { result: 'unavailable' }, 'warn',
      "Added Leo Smith. Couldn't reach Clubworx; the student is saved, try saving again."],
  ])('%s, %j', (verb, lookup, tone, message) => {
    expect(savedMessage(verb, 'Leo Smith', lookup)).toEqual({ tone, message });
  });

  test('an unknown result still says the row was saved, amber', () => {
    expect(savedMessage('added', 'Leo Smith', { result: 'something_new' }))
      .toEqual({ tone: 'warn', message: 'Added Leo Smith. No Clubworx contact key was found.' });
  });
});
