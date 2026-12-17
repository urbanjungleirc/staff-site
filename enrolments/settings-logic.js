// Enrolment term setup — the page's pure logic (vouchers#144, spec vouchers#143).
//
// enrolments/settings.html imports this as a module and publishes it on
// window.enrolmentSettingsLogic. Everything here is unit tested
// (enrolments/test/settings-logic.test.js); the HTML is not.
//
// No business rules live here beyond what a form needs: the Worker validates
// every save again and is the authority. This file only turns typed text into
// the Worker's term body and back, and says in words what still needs fixing.
//
// Times are Perth wall-clock strings (`YYYY-MM-DDTHH:MM`) end to end; the
// Worker converts to UTC. Month and day names are spelled here rather than
// taken from Intl, whose short forms have changed under us before.

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Stripe Checkout cannot expire sooner than 30 minutes, and the hold is its expiry. */
export const HOLD_MINUTES_DEFAULT = 30;
export const HOLD_MINUTES_MIN = 30;
export const HOLD_MINUTES_MAX = 1440;

/** The staff checklist shown beside the plan pickers (spec #143, story 44). */
export const PLAN_CHECKLIST = [
  'Rename both plans for this term, e.g. "Term 1 2027" and "Term 1 2027 – 2 sessions".',
  'Set the start date ("start on specific date") to two weeks before the term starts — the same date as "Plans start on" here.',
  'Set the expiry date ("expire on specific date") to the last day of term.',
  'Under class access, tick only General Gym Entry (1 a day) and Term to Term class.',
  'Set the Term to Term class limit: 1 a week on the 1-session plan, 2 a week on the 2-session plan.',
  'Keep both plans at $0 — payment is taken online, never in Clubworx.',
];

// ── Money ────────────────────────────────────────────────────────────────

/** "250", "250.5", "$1,250.00" → cents; null for anything else. */
export function dollarsToCents(text) {
  const s = String(text ?? '').trim().replace(/^\$/, '').replace(/,/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const [whole, frac = ''] = s.split('.');
  return Number(whole) * 100 + Number(frac.padEnd(2, '0'));
}

/** Cents → "250.00"; '' for null. */
export function centsToDollars(cents) {
  if (cents === null || cents === undefined) return '';
  return `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`;
}

// ── Dates and times ──────────────────────────────────────────────────────

const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function isRealDay(value) {
  const m = DAY_RE.exec(String(value ?? ''));
  if (!m) return false;
  const [y, mo, d] = m.slice(1).map(Number);
  const at = new Date(Date.UTC(y, mo - 1, d));
  return at.getUTCFullYear() === y && at.getUTCMonth() === mo - 1 && at.getUTCDate() === d;
}

/** "8:00" or "08:00", 24-hour. */
export function isTime(value) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(value ?? '').trim());
  return !!m && Number(m[1]) <= 23 && Number(m[2]) <= 59;
}

const padTime = (value) => {
  const [h, m] = String(value).trim().split(':');
  return `${h.padStart(2, '0')}:${m}`;
};

/** "2027-01-12T08:00" → {date, time}. */
export function splitLocal(local) {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/.exec(String(local ?? ''));
  return m ? { date: m[1], time: m[2] } : { date: '', time: '' };
}

/** {date, time} → "2027-01-12T08:00", or null if either is missing or malformed. */
export function joinLocal(date, time) {
  if (!isRealDay(date) || !isTime(time)) return null;
  return `${date}T${padTime(time)}`;
}

function clock(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  const suffix = h < 12 ? 'am' : 'pm';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

const weekdayOf = (day) => {
  const [y, m, d] = day.split('-').map(Number);
  return DAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
};

/** "2027-01-12T08:00" → "Tuesday 12 January 2027, 8:00 am". */
export function perthLabel(local) {
  const { date, time } = splitLocal(local);
  if (!date) return '';
  const [y, m, d] = date.split('-').map(Number);
  return `${weekdayOf(date)} ${d} ${MONTHS[m - 1]} ${y}, ${clock(time)}`;
}

/** "2027-09-01" → "Wed 1 September 2027"; a prompt when unset. */
export function dayLabel(day) {
  if (!isRealDay(day)) return 'Choose a date';
  const [y, m, d] = day.split('-').map(Number);
  return `${weekdayOf(day).slice(0, 3)} ${d} ${MONTHS[m - 1]} ${y}`;
}

/** Weekly sessions → "Tue 4:00 pm · Thu 9:30 am". */
export function sessionSummary(sessions) {
  return (sessions ?? [])
    .map((s) => `${String(s.weekday).slice(0, 3)} ${clock(s.start_time)}`)
    .join(' · ');
}

// ── Form model ───────────────────────────────────────────────────────────

/** An empty form for a new term. */
export function blankForm() {
  return {
    id: null,
    name: '',
    term_starts_on: '',
    term_ends_on: '',
    priority: { date: '', time: '08:00' },
    public: { date: '', time: '08:00' },
    closes: { date: '', time: '21:00' },
    hold_minutes: String(HOLD_MINUTES_DEFAULT),
    waiver_url: '',
    confirmation_email_copy: '',
    plan_one_id: '',
    plan_two_id: '',
    plans_start_on: '',
    classes: [],
  };
}

const classToForm = (c) => ({
  class_name: c.class_name,
  location_name: c.location_name ?? null,
  term_price: centsToDollars(c.term_price_cents),
  second_session_price: centsToDollars(c.second_session_price_cents),
  two_session: c.two_session === true,
  second_session_classes: [...(c.second_session_classes ?? [])],
});

/** A saved term (Worker shape) → the form. */
export function termToForm(term) {
  return {
    id: term.id,
    name: term.name ?? '',
    term_starts_on: term.term_starts_on ?? '',
    term_ends_on: term.term_ends_on ?? '',
    priority: splitLocal(term.priority_opens_at),
    public: splitLocal(term.public_opens_at),
    closes: splitLocal(term.enrolment_closes_at),
    hold_minutes: String(term.hold_minutes ?? HOLD_MINUTES_DEFAULT),
    waiver_url: term.waiver_url ?? '',
    confirmation_email_copy: term.confirmation_email_copy ?? '',
    plan_one_id: term.plan_one?.id ?? '',
    plan_two_id: term.plan_two?.id ?? '',
    plans_start_on: term.plans_start_on ?? '',
    classes: (term.classes ?? []).map(classToForm),
  };
}

const WINDOWS = [
  ['priority', 'Priority enrolment opens', 'priority_opens_at'],
  ['public', 'Public enrolment opens', 'public_opens_at'],
  ['closes', 'Enrolment closes', 'enrolment_closes_at'],
];

/**
 * The form → the Worker's term body, or the list of things to fix (in words).
 * @returns {{payload: object|null, errors: string[]}}
 */
export function formToPayload(form) {
  const errors = [];
  const name = form.name.trim();
  if (!name) errors.push('Give the term a name.');
  if (!isRealDay(form.term_starts_on)) errors.push('Choose the first day of term.');
  if (!isRealDay(form.term_ends_on)) errors.push('Choose the last day of term.');

  const times = {};
  for (const [key, label, field] of WINDOWS) {
    const { date, time } = form[key];
    if (!isRealDay(date)) errors.push(`${label}: choose a date.`);
    else if (!isTime(time)) errors.push(`${label}: enter a time as HH:MM (24-hour), e.g. 08:00.`);
    else times[field] = joinLocal(date, time);
  }

  const holdText = String(form.hold_minutes ?? '').trim();
  const hold = /^\d+$/.test(holdText) ? Number(holdText) : NaN;
  if (!(hold >= HOLD_MINUTES_MIN && hold <= HOLD_MINUTES_MAX)) {
    errors.push(`Hold length must be a whole number of minutes, ${HOLD_MINUTES_MIN} or more (Stripe Checkout cannot expire sooner).`);
  }

  if (String(form.waiver_url ?? '').trim() === '') {
    errors.push('Add the waiver link — families new to Urban Jungle are sent it to sign the waiver.');
  }

  const classes = form.classes.map((c) => {
    const price = dollarsToCents(c.term_price);
    if (price === null) errors.push(`${c.class_name}: enter the term price in dollars.`);
    let second = null;
    if (!c.two_session && String(c.second_session_price ?? '').trim() !== '') {
      second = dollarsToCents(c.second_session_price);
      if (second === null) errors.push(`${c.class_name}: the second-session price is not an amount in dollars.`);
    }
    return {
      class_name: c.class_name,
      location_name: c.location_name ?? null,
      term_price_cents: price,
      second_session_price_cents: second,
      two_session: c.two_session === true,
      second_session_classes: c.two_session ? [] : [...c.second_session_classes],
    };
  });

  if (form.plan_one_id && form.plan_one_id === form.plan_two_id) {
    errors.push('The 1-session and 2-session plans must be two different plans.');
  }

  if (errors.length) return { payload: null, errors };

  const blankToNull = (v) => (String(v ?? '').trim() === '' ? null : String(v).trim());
  return {
    errors: [],
    payload: {
      name,
      term_starts_on: form.term_starts_on,
      term_ends_on: form.term_ends_on,
      ...times,
      hold_minutes: hold,
      waiver_url: blankToNull(form.waiver_url),
      confirmation_email_copy: blankToNull(form.confirmation_email_copy),
      plan_one_id: blankToNull(form.plan_one_id),
      plan_two_id: blankToNull(form.plan_two_id),
      plans_start_on: blankToNull(form.plans_start_on),
      classes,
    },
  };
}

// ── Classes ──────────────────────────────────────────────────────────────

/** Add a Clubworx class to the chosen list, or remove it (and any exception naming it). */
export function toggleChosenClass(chosen, clubworxClass) {
  const name = clubworxClass.name;
  if (chosen.some((c) => c.class_name === name)) {
    return chosen
      .filter((c) => c.class_name !== name)
      .map((c) => ({ ...c, second_session_classes: c.second_session_classes.filter((n) => n !== name) }));
  }
  return [...chosen, {
    class_name: name,
    location_name: null,
    term_price: '',
    second_session_price: '',
    two_session: false,
    second_session_classes: [],
  }];
}

/** Classes that may be offered as another class's second-session exception. */
export function exceptionCandidates(chosen, className) {
  return chosen.map((c) => c.class_name).filter((n) => n !== className);
}

// ── Saved sessions (vouchers#156) ────────────────────────────────────────

const PERTH_OFFSET_MS = 8 * 60 * 60 * 1000; // Perth has no daylight saving.

/**
 * The line beside "Reload classes from Clubworx": when the Worker last read the
 * term's sessions from Clubworx (it does so on every save), in Perth time.
 * `savedTerm` is the Worker's saved term, or null for a term not yet created.
 */
export function classesReadLabel(savedTerm) {
  if (!savedTerm) return 'Classes are read from Clubworx when you save the term.';
  const t = Date.parse(savedTerm.classes_read_at ?? '');
  if (Number.isNaN(t)) return 'Classes not read from Clubworx yet — save the term to read them.';
  const local = new Date(t + PERTH_OFFSET_MS).toISOString().slice(0, 16);
  return `Classes read from Clubworx: ${perthLabel(local)}`;
}
