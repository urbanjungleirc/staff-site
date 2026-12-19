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
  sessionDayHeading,
  importSessionGroups,
  importLocationChoices,
  toggleTick,
  tickAll,
  allTicked,
  tickedCountText,
  importButtonLabel,
  defaultImportWindow,
  importStartBody,
} from '../students-logic.js';

// The priority-list page (enrolments/students.html) drives the Worker's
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
    // vouchers#214: the email is the child's own Clubworx profile email, not a parent's.
    [reading({ members_left: 40, students_found: 52 }), "Reading each child's email from their Clubworx profile: 40 left of 52 students."],
    [reading({ members_left: 1, students_found: 1 }), "Reading each child's email from their Clubworx profile: 1 left of 1 student."],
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
    expect(previewHeadline({ new: 4, unchanged: 30, changed: 1, unresolved: 3, kept_manual: 1 }))
      .toBe('4 new, 1 updated, 30 unchanged, 1 kept as fixed by hand. 3 need fixing before the window opens.');
  });
  test('an import adds and updates, never removes (vouchers#214): an old "removed" count is not shown', () => {
    expect(previewHeadline({ new: 2, changed: 0, removed: 5, unchanged: 0 }))
      .toBe('2 new. Nothing to fix.');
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
    [{ full_name: 'Mia Nguyen', email: 'nope' }, ["Give the child's email from their Clubworx profile."]],
    [{ full_name: '', email: '' }, ['Give the child\'s first and last name.', "Give the child's email from their Clubworx profile."]],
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
      "Fixed Leo Smith. Leo Smith is in Clubworx with other@example.com. If that's the right address, change it here and save again."],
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

// vouchers#211: staff pick the import's source sessions — a short window's
// dated Clubworx sessions, grouped by day, filtered by location, ticked.
describe('sessionDayHeading', () => {
  test('a day reads as weekday, day and month', () => {
    expect(sessionDayHeading('2027-05-31')).toBe('Monday 31 May');
    expect(sessionDayHeading('2026-12-06')).toBe('Sunday 6 December');
  });
});

const session = (event_id, date, start_time, class_name, location_name = 'Main gym') =>
  ({ event_id, date, weekday: '', start_time, end_time: '', class_name, location_name });

describe('importSessionGroups — by day, earliest first, at the location chosen', () => {
  const sessions = [
    session('e3', '2027-06-01', '16:00', 'Junior Squad'),
    session('e2', '2027-05-31', '17:30', 'Youth Squad', 'Boulder room'),
    session('e1', '2027-05-31', '09:15', 'Little Climbers'),
    session('e4', '2027-06-01', '08:00', 'Little Climbers', 'Boulder room'),
  ];

  test('one group per day with its heading, sessions sorted by start time', () => {
    const groups = importSessionGroups(sessions, 'All');
    expect(groups.map((g) => [g.date, g.heading, g.sessions.map((s) => s.event_id)])).toEqual([
      ['2027-05-31', 'Monday 31 May', ['e1', 'e2']],
      ['2027-06-01', 'Tuesday 1 June', ['e4', 'e3']],
    ]);
  });

  test('a location keeps only its sessions, and drops days left empty', () => {
    const groups = importSessionGroups(sessions, 'Main gym');
    expect(groups.map((g) => [g.date, g.sessions.map((s) => s.event_id)])).toEqual([
      ['2027-05-31', ['e1']],
      ['2027-06-01', ['e3']],
    ]);
    expect(importSessionGroups([session('e9', '2027-05-31', '10:00', 'X', 'Boulder room')], 'Main gym')).toEqual([]);
  });

  test('nothing listed yet is no groups', () => {
    expect(importSessionGroups(null, 'All')).toEqual([]);
  });
});

describe('importLocationChoices — All locations, then the ones the list names', () => {
  test('each location once, alphabetical, after All locations', () => {
    expect(importLocationChoices([
      session('a', '2027-05-31', '09:00', 'X', 'Main gym'),
      session('b', '2027-05-31', '10:00', 'X', 'Boulder room'),
      session('c', '2027-06-01', '09:00', 'X', 'Main gym'),
      session('d', '2027-06-01', '11:00', 'X', ''),
    ])).toEqual([
      { value: 'All', label: 'All locations' },
      { value: 'Boulder room', label: 'Boulder room' },
      { value: 'Main gym', label: 'Main gym' },
    ]);
  });

  test('no list is just All locations', () => {
    expect(importLocationChoices(undefined)).toEqual([{ value: 'All', label: 'All locations' }]);
  });
});

describe('ticking sessions', () => {
  const day = [session('e1', '2027-05-31', '09:00', 'X'), session('e2', '2027-05-31', '10:00', 'Y')];

  test('a tick toggles one session and leaves the rest', () => {
    expect(toggleTick(['e5'], 'e1')).toEqual(['e5', 'e1']);
    expect(toggleTick(['e5', 'e1'], 'e1')).toEqual(['e5']);
  });

  test('Tick all ticks every session given, keeping ticks elsewhere, once each', () => {
    expect(tickAll(['e9', 'e2'], day)).toEqual(['e9', 'e2', 'e1']);
    expect(allTicked(['e9', 'e2'], day)).toBe(false);
  });

  test('when they are all ticked already, it unticks them and only them', () => {
    expect(allTicked(['e1', 'e9', 'e2'], day)).toBe(true);
    expect(tickAll(['e1', 'e9', 'e2'], day)).toEqual(['e9']);
  });

  test('an empty list is never "all ticked"', () => {
    expect(allTicked(['e1'], [])).toBe(false);
  });
});

describe('the ticked count and the button', () => {
  test('count reads in words', () => {
    expect(tickedCountText(0)).toBe('No sessions ticked.');
    expect(tickedCountText(1)).toBe('1 session ticked.');
    expect(tickedCountText(12)).toBe('12 sessions ticked.');
  });

  test('the button names how many sessions it imports from', () => {
    expect(importButtonLabel(1)).toBe('Import from 1 session');
    expect(importButtonLabel(5)).toBe('Import from 5 sessions');
  });
});

describe('defaultImportWindow — the last 7 days up to today', () => {
  test('today and the six days before it', () => {
    expect(defaultImportWindow('2027-06-03')).toEqual({ from: '2027-05-28', to: '2027-06-03' });
    expect(defaultImportWindow('2027-01-02')).toEqual({ from: '2026-12-27', to: '2027-01-02' });
  });
});

describe('importStartBody — what POST …/import gets', () => {
  const listed = [session('e1', '2027-05-31', '09:00', 'X'), session('e2', '2027-05-31', '10:00', 'Y')];
  const window = { from: '2027-05-28', to: '2027-06-03' };

  test('the listed window and the ticked ids it listed — no class names', () => {
    expect(importStartBody(window, ['e2', 'e1'], listed)).toEqual({
      body: { from: '2027-05-28', to: '2027-06-03', event_ids: ['e2', 'e1'] },
      error: '',
    });
  });

  test('a tick left from an earlier list is not sent', () => {
    expect(importStartBody(window, ['e1', 'old'], listed).body.event_ids).toEqual(['e1']);
  });

  test('nothing ticked is refused with a reason', () => {
    expect(importStartBody(window, [], listed)).toEqual({ body: null, error: 'Tick at least one session to import from.' });
  });

  test('more than 80 is refused, as the Worker would', () => {
    const many = Array.from({ length: 81 }, (_, i) => session(`e${i}`, '2027-05-31', '09:00', 'X'));
    const out = importStartBody(window, many.map((s) => s.event_id), many);
    expect(out.body).toBeNull();
    expect(out.error).toBe('Tick at most 80 sessions (81 ticked). A week or two of sessions covers everyone.');
  });
});

// Jiri, 19 Dec 2026: a session the location filter hides must never be imported.
describe('keepShown — choosing a location unticks the sessions it hides', () => {
  test('keeps only ticks still shown, in tick order', async () => {
    const { keepShown } = await import('../students-logic.js');
    const shown = [session('2', '2027-05-31', '16:00', 'Squad'), session('3', '2027-05-31', '17:00', 'Squad')];
    expect(keepShown(['3', '1', '2'], shown)).toEqual(['3', '2']);
    expect(keepShown(['1'], [])).toEqual([]);
  });

  test('the page unticks on a location change and imports only shown sessions', async () => {
    const { readFileSync } = await import('node:fs');
    const html = readFileSync(new URL('../students.html', import.meta.url), 'utf8');
    expect(html).toContain('@click="chooseLocation(l.value); open = false"');
    expect(html).toMatch(/chooseLocation\(value\)[\s\S]*keepShown/);
    expect(html).toMatch(/importStartBody\([\s\S]{0,80}this\.shownSessions\(\)\)/);
  });
});

// Jiri, 19 Dec 2026: many sessions a week — tick or untick a whole location at once.
describe('locationTickGroups — one tick-all button per location shown', () => {
  test('each location once, alphabetical, with its sessions; no location left out', async () => {
    const { locationTickGroups } = await import('../students-logic.js');
    const a = session('1', '2027-05-31', '16:00', 'Squad', 'Squad Space');
    const b = session('2', '2027-06-01', '16:00', 'Kids', 'Main gym');
    const c = session('3', '2027-06-02', '17:00', 'Squad', 'Squad Space');
    const d = session('4', '2027-06-02', '18:00', 'Open', null);
    expect(locationTickGroups([a, b, c, d])).toEqual([
      { location: 'Main gym', sessions: [b] },
      { location: 'Squad Space', sessions: [a, c] },
    ]);
    expect(locationTickGroups([])).toEqual([]);
  });

  test('the page draws a button per location', async () => {
    const { readFileSync } = await import('node:fs');
    const html = readFileSync(new URL('../students.html', import.meta.url), 'utf8');
    expect(html).toContain('x-for="lg in locationTickGroups()"');
    expect(html).toContain('@click="tickAllOf(lg.sessions)"');
  });
});

// vouchers#214: the list runs to hundreds — search by child name or email, as you type.
describe('searchStudents — child name or email', () => {
  const mia = { id: 1, full_name: 'Mia Nguyen', email: 'mia.n@example.com' };
  const leo = { id: 2, full_name: 'Leo Smith', email: 'smithfamily@example.com' };
  const ana = { id: 3, full_name: 'Ana Lee', email: null };

  test('matches part of the name or the email, any case, list order kept', async () => {
    const { searchStudents } = await import('../students-logic.js');
    expect(searchStudents([mia, leo, ana], 'SMITH')).toEqual([leo]);
    expect(searchStudents([mia, leo, ana], 'mia.n@')).toEqual([mia]);
    expect(searchStudents([mia, leo, ana], 'e')).toEqual([mia, leo, ana]);
  });

  test('blank or spaces shows everyone; extra spaces inside a name still match', async () => {
    const { searchStudents } = await import('../students-logic.js');
    expect(searchStudents([mia, leo], '  ')).toEqual([mia, leo]);
    expect(searchStudents([mia, leo], ' leo   smith ')).toEqual([leo]);
    expect(searchStudents([mia, leo], 'zz')).toEqual([]);
  });
});

describe('studentPage — pages of 50', () => {
  const rows = Array.from({ length: 212 }, (_, i) => ({ id: i + 1 }));

  test('page 2 of 212 rows is rows 51–100', async () => {
    const { studentPage } = await import('../students-logic.js');
    const p = studentPage(rows, 2);
    expect(p.rows.map((r) => r.id)).toEqual(Array.from({ length: 50 }, (_, i) => i + 51));
    expect(p).toMatchObject({ page: 2, pages: 5, hasPrevious: true, hasNext: true, text: 'Showing 51–100 of 212' });
  });

  test('the last page is short and has no Next', async () => {
    const { studentPage } = await import('../students-logic.js');
    const p = studentPage(rows, 5);
    expect(p.rows).toHaveLength(12);
    expect(p).toMatchObject({ page: 5, hasPrevious: true, hasNext: false, text: 'Showing 201–212 of 212' });
  });

  test('a page past the end (the search narrowed the list) falls back to the last page', async () => {
    const { studentPage } = await import('../students-logic.js');
    expect(studentPage(rows.slice(0, 30), 4)).toMatchObject({ page: 1, pages: 1, hasPrevious: false, hasNext: false, text: 'Showing 1–30 of 30' });
    expect(studentPage(rows, 0).page).toBe(1);
  });

  test('no rows, no text', async () => {
    const { studentPage } = await import('../students-logic.js');
    expect(studentPage([], 1)).toMatchObject({ rows: [], page: 1, pages: 1, hasPrevious: false, hasNext: false, text: '' });
  });
});

// vouchers#214: after a confirmed import, from the preview that was confirmed.
describe('importSummaryText — added and updated', () => {
  test('new children added, imported ones updated', async () => {
    const { importSummaryText } = await import('../students-logic.js');
    expect(importSummaryText({ new: 12, changed: 3, unchanged: 40, kept_manual: 1, unresolved: 2 })).toBe('Added 12, updated 3.');
  });
  test('nothing new', async () => {
    const { importSummaryText } = await import('../students-logic.js');
    expect(importSummaryText({ unchanged: 40 })).toBe('Added 0, updated 0.');
    expect(importSummaryText(null)).toBe('Added 0, updated 0.');
  });
});

describe('the page after vouchers#214', () => {
  test('adds instead of replacing, names no removal, and points new terms at Term setup', async () => {
    const { readFileSync } = await import('node:fs');
    const html = readFileSync(new URL('../students.html', import.meta.url), 'utf8');
    expect(html).toContain('>Add to the priority list</button>');
    expect(html).not.toMatch(/replace the imported|key: 'removed'/);
    expect(html).toContain('Importing for a new term? Create it in <a href="settings.html"');
    expect(html).toContain('@click="importMore()">Import more</button>');
    expect(html).toContain('x-for="s in pageView().rows"');
  });
});

// vouchers#214: a `changed` preview row carries `was: { full_name, email, classes }`.
describe('changeNote — what an update does to a child already on the list', () => {
  const was = { full_name: 'Leo Smyth', email: 'old@example.com', classes: ['Squad Mon'] };

  test('names the old name, the old email and the classes it adds', async () => {
    const { changeNote } = await import('../students-logic.js');
    expect(changeNote({ full_name: 'Leo Smith', email: 'new@example.com', classes: ['Squad Mon', 'Squad Wed'], was }))
      .toBe('(name was Leo Smyth; email was old@example.com; adds Squad Wed)');
  });

  test('only what differs; an email that was missing says so', async () => {
    const { changeNote } = await import('../students-logic.js');
    expect(changeNote({ full_name: 'Leo Smyth', email: 'old@example.com', classes: ['Squad Wed'], was })).toBe('(adds Squad Wed)');
    expect(changeNote({ full_name: 'Leo Smyth', email: 'a@example.com', classes: [], was: { ...was, email: null } }))
      .toBe('(email was none)');
  });

  test('no `was`, no note', async () => {
    const { changeNote } = await import('../students-logic.js');
    expect(changeNote({ full_name: 'Mia Nguyen', email: 'm@example.com', classes: ['Kids'] })).toBe('');
  });
});

describe('importSummaryText — the database figures win over the preview', () => {
  test('uses confirm result when present, else the preview counts', async () => {
    const { importSummaryText } = await import('../students-logic.js');
    expect(importSummaryText({ new: 5, changed: 2 }, { inserted: 4, updated: 1 })).toBe('Added 4, updated 1.');
    expect(importSummaryText({ new: 5, changed: 2 })).toBe('Added 5, updated 2.');
  });
});
