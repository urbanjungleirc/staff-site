// Pure helpers for enrolments/students.html — the current-student list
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
  return `Looking up parent emails: ${p.members_left ?? 0} left of ${plural(found, 'student')}.`;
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

/** The preview in one sentence. */
export function previewHeadline(counts) {
  const c = counts ?? {};
  const parts = [];
  if (c.new) parts.push(`${c.new} new`);
  if (c.changed) parts.push(`${c.changed} changed`);
  if (c.removed) parts.push(`${c.removed} removed`);
  if (c.unchanged) parts.push(`${c.unchanged} unchanged`);
  if (c.kept_manual) parts.push(`${c.kept_manual} kept as fixed by hand`);
  const what = parts.length ? `${parts.join(', ')}.` : 'No students found.';
  const fix = c.unresolved ? `${c.unresolved} need fixing before the window opens.` : 'Nothing to fix.';
  return `${what} ${fix}`;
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
  if (!EMAIL_RE.test(email)) errors.push('Give the parent\'s email address.');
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
