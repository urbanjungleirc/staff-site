// Pure helpers for enrolments/students.html — the priority list
// (vouchers#145, spec vouchers#143). Wording for the import's progress and
// preview, and the add/fix form rules. The Worker re-checks everything.

/** The Worker's Clubworx pace: 40 calls a minute. */
const SECONDS_PER_CALL = 1.5;

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** One line saying where a running import has got to. */
export function progressText(imp) {
  const p = imp?.progress ?? {};
  const found = p.students_found ?? 0;
  if (imp?.status !== 'reading') return `Read ${plural(found, 'student')} from Clubworx.`;
  if ((p.rosters_left ?? 0) > 0) {
    const base = `Reading class bookings: ${plural(p.rosters_left, 'class date')} left.`;
    return found > 0 ? `${base} ${plural(found, 'student')} found so far.` : base;
  }
  return `Reading each child's email from their Clubworx profile: ${p.members_left ?? 0} left of ${plural(found, 'student')}.`;
}

/** Whole minutes the rest of a run will take at the pace (rounded up). */
export function minutesLeft(imp) {
  const p = imp?.progress ?? {};
  const calls = (p.rosters_left ?? 0) + (p.members_left ?? 0);
  return Math.ceil((calls * SECONDS_PER_CALL) / 60);
}

/** How long to wait before continuing a paused run (Clubworx busy or down). */
export function pauseDelayMs(imp) {
  if (!imp?.paused) return 0;
  const s = Number(imp.paused.retry_after_seconds);
  return (Number.isFinite(s) && s > 0 ? s : 10) * 1000;
}

/**
 * The preview in one sentence. An import adds new children and updates the
 * ones already imported; it never removes anyone (vouchers#214).
 */
export function previewHeadline(counts) {
  const c = counts ?? {};
  const parts = [];
  if (c.new) parts.push(`${c.new} new`);
  if (c.changed) parts.push(`${c.changed} updated`);
  if (c.unchanged) parts.push(`${c.unchanged} unchanged`);
  if (c.kept_manual) parts.push(`${c.kept_manual} kept as fixed by hand`);
  const what = parts.length ? `${parts.join(', ')}.` : 'No students found.';
  const fix = c.unresolved ? `${c.unresolved} need fixing before the window opens.` : 'Nothing to fix.';
  return `${what} ${fix}`;
}

/**
 * A `changed` preview row against its `was` (vouchers#214): the old name, the
 * old email and the classes the import adds — only what differs.
 */
export function changeNote(row) {
  const was = row?.was;
  if (!was) return '';
  const parts = [];
  if (tidy(was.full_name) !== tidy(row.full_name)) parts.push(`name was ${was.full_name}`);
  if (String(was.email ?? '').toLowerCase() !== String(row.email ?? '').toLowerCase()) {
    parts.push(`email was ${was.email || 'none'}`);
  }
  const added = (row.classes ?? []).filter((c) => !(was.classes ?? []).includes(c));
  if (added.length) parts.push(`adds ${added.join(', ')}`);
  return parts.length ? `(${parts.join('; ')})` : '';
}

/**
 * After a confirmed import: what the database reports (`result` from confirm),
 * else the confirmed preview's counts.
 */
export function importSummaryText(counts, result) {
  const added = result?.inserted ?? counts?.new ?? 0;
  const updated = result?.updated ?? counts?.changed ?? 0;
  return `Added ${added}, updated ${updated}.`;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const tidy = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();

/** The add/fix form → the Worker's body, or the reasons it can't be sent. */
export function validateStudentForm(form) {
  const fullName = tidy(form?.full_name);
  const email = String(form?.email ?? '').trim().toLowerCase();
  const contactKey = String(form?.contact_key ?? '').trim() || null;
  const errors = [];
  if (fullName.split(' ').filter(Boolean).length < 2) errors.push('Give the child\'s first and last name.');
  if (!EMAIL_RE.test(email)) errors.push("Give the child's email from their Clubworx profile.");
  if (errors.length) return { payload: null, errors };
  return { payload: { full_name: fullName, email, contact_key: contactKey }, errors: [] };
}

/** A list row → the fix form. */
export function studentToForm(student) {
  return {
    full_name: student?.full_name ?? '',
    email: student?.email ?? '',
    contact_key: student?.contact_key ?? '',
  };
}

/** The Worker's problem list as one sentence. */
export function problemsText(problems) {
  if (!problems?.length) return '';
  const text = problems.join('; ');
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
}

export function sourceLabel(source) {
  return source === 'import' ? 'From Clubworx' : 'Added by hand';
}

// ── The list: search and pages (vouchers#214) ──────────────────────────────

/** The rows whose child name or email contains `query` (any case); blank → all. */
export function searchStudents(students, query) {
  const q = tidy(query).toLowerCase();
  const list = students ?? [];
  if (!q) return list;
  return list.filter((s) => tidy(s.full_name).toLowerCase().includes(q)
    || String(s.email ?? '').toLowerCase().includes(q));
}

export const STUDENTS_PER_PAGE = 50;

/**
 * One page of the (searched) list, 1-based, with "Showing 51–100 of 212".
 * A page past the end — the search narrowed the list — becomes the last page.
 */
export function studentPage(rows, page) {
  const list = rows ?? [];
  const pages = Math.max(1, Math.ceil(list.length / STUDENTS_PER_PAGE));
  const at = Math.min(Math.max(1, Math.floor(Number(page)) || 1), pages);
  const start = (at - 1) * STUDENTS_PER_PAGE;
  const shown = list.slice(start, start + STUDENTS_PER_PAGE);
  return {
    rows: shown,
    page: at,
    pages,
    hasPrevious: at > 1,
    hasNext: at < pages,
    text: shown.length ? `Showing ${start + 1}–${start + shown.length} of ${list.length}` : '',
  };
}

/**
 * What staff see after a manual add or fix: the Worker's Clubworx contact
 * lookup (vouchers#162) in words, with a tone by severity — 'ok' (emerald)
 * when the key is known, 'warn' (amber) when staff can fix it here, 'error'
 * (rose) when only the desk can. `lookup` is null when staff typed the key.
 */
export function savedMessage(verb, fullName, lookup) {
  const done = `${verb === 'fixed' ? 'Fixed' : 'Added'} ${fullName}`;
  if (!lookup) return { tone: 'ok', message: `${done}.` };
  switch (lookup.result) {
    case 'found':
      return { tone: 'ok', message: `${done} and found their Clubworx contact.` };
    case 'no_match':
      return { tone: 'warn', message: `${done}. No Clubworx contact called ${fullName}. Check the spelling, or add them in Clubworx and save again.` };
    case 'email_differs':
      return { tone: 'warn', message: `${done}. ${fullName} is in Clubworx with ${lookup.email}. If that's the right address, change it here and save again.` };
    case 'several':
      return { tone: 'error', message: `${done}. Several Clubworx contacts are called ${fullName}, so we can't tell which. Enrol this child at the desk.` };
    case 'unavailable':
      return { tone: 'warn', message: `${done}. Couldn't reach Clubworx; the student is saved, try saving again.` };
    default:
      return { tone: 'warn', message: `${done}. No Clubworx contact key was found.` };
  }
}

// ── Source sessions (vouchers#211) ─────────────────────────────────────────
// Staff tick the dated Clubworx sessions the import reads, from a short
// window (kids are booked into every date of their term, so a week or two
// covers everyone). The Worker lists them (GET …/import-sessions) and keeps
// only ticked ids it finds in the window again.

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];

/** 'YYYY-MM-DD' → "Monday 31 May" (a calendar day, no clock involved). */
export function sessionDayHeading(day) {
  const at = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(at.getTime())) return String(day ?? '');
  return `${WEEKDAYS[at.getUTCDay()]} ${at.getUTCDate()} ${MONTHS[at.getUTCMonth()]}`;
}

/** The location filter's "everything" value, as on the settings page. */
export const ALL_LOCATIONS = 'All';

const atLocation = (sessions, location) => (sessions ?? [])
  .filter((s) => !location || location === ALL_LOCATIONS || s.location_name === location);

/**
 * The listed sessions at `location`, grouped by day (earliest first) with a
 * "Monday 31 May" heading, each day's sessions by start time.
 */
export function importSessionGroups(sessions, location) {
  const byDate = new Map();
  for (const s of atLocation(sessions, location)) {
    if (!byDate.has(s.date)) byDate.set(s.date, []);
    byDate.get(s.date).push(s);
  }
  return [...byDate.keys()].sort().map((date) => ({
    date,
    heading: sessionDayHeading(date),
    sessions: byDate.get(date).sort((a, b) => String(a.start_time).localeCompare(String(b.start_time))),
  }));
}

/** The location combobox: "All locations", then each location the list names. */
export function importLocationChoices(sessions) {
  const names = new Set((sessions ?? []).map((s) => s.location_name).filter(Boolean));
  return [
    { value: ALL_LOCATIONS, label: 'All locations' },
    ...[...names].sort((a, b) => a.localeCompare(b)).map((n) => ({ value: n, label: n })),
  ];
}

/** Tick or untick one session (ids, in the order ticked). */
export function toggleTick(ticked, eventId) {
  return ticked.includes(eventId) ? ticked.filter((id) => id !== eventId) : [...ticked, eventId];
}

/** Whether every one of `sessions` is ticked (never for none). */
export function allTicked(ticked, sessions) {
  return sessions.length > 0 && sessions.every((s) => ticked.includes(s.event_id));
}

/** "Tick all" for a day or for everything shown: ticks them, or unticks them when all already are. */
export function tickAll(ticked, sessions) {
  const ids = sessions.map((s) => s.event_id);
  if (allTicked(ticked, sessions)) return ticked.filter((id) => !ids.includes(id));
  return [...ticked, ...ids.filter((id) => !ticked.includes(id))];
}

/**
 * The ticks the list still shows. Choosing a location unticks the sessions it
 * hides, so a hidden session is never imported (Jiri, 19 Dec 2026).
 */
export function keepShown(ticked, shown) {
  const ids = new Set(shown.map((s) => s.event_id));
  return ticked.filter((id) => ids.has(id));
}

/** One tick-all button per location the list shows: its sessions, locations A–Z. */
export function locationTickGroups(shown) {
  const by = new Map();
  for (const s of shown) {
    if (!s.location_name) continue;
    if (!by.has(s.location_name)) by.set(s.location_name, []);
    by.get(s.location_name).push(s);
  }
  return [...by.keys()].sort((a, b) => a.localeCompare(b)).map((location) => ({ location, sessions: by.get(location) }));
}

/** The Worker takes at most this many ticked sessions per import. */
export const MAX_IMPORT_SESSIONS = 80;

export function tickedCountText(n) {
  return n ? `${plural(n, 'session')} ticked.` : 'No sessions ticked.';
}

export function importButtonLabel(n) {
  return `Import from ${plural(n, 'session')}`;
}

/** The window the page opens with: the last 7 days up to `today` ('YYYY-MM-DD', Perth). */
export function defaultImportWindow(today) {
  const at = new Date(`${today}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() - 6);
  return { from: at.toISOString().slice(0, 10), to: today };
}

/**
 * The import's start body: the window the sessions were listed for and the
 * ticked ids that list holds (a tick from an earlier list is dropped), or the
 * reason it can't be sent.
 */
export function importStartBody(listedWindow, ticked, sessions) {
  const listedIds = new Set((sessions ?? []).map((s) => s.event_id));
  const eventIds = ticked.filter((id) => listedIds.has(id));
  if (!eventIds.length) return { body: null, error: 'Tick at least one session to import from.' };
  if (eventIds.length > MAX_IMPORT_SESSIONS) {
    return {
      body: null,
      error: `Tick at most ${MAX_IMPORT_SESSIONS} sessions (${eventIds.length} ticked). A week or two of sessions covers everyone.`,
    };
  }
  return { body: { from: listedWindow.from, to: listedWindow.to, event_ids: eventIds }, error: '' };
}
