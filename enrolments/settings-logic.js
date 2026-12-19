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
    mid_term_online: false,
    waiver_url: '',
    confirmation_email_copy: '',
    plan_one_id: '',
    plan_two_id: '',
    plans_start_on: '',
    // The term's non-refundable fee (vouchers#184), top of the page; cards and add-ons may override it.
    fee: NON_REFUNDABLE_FEE_DEFAULT,
    classes: [],
  };
}

/** The non-refundable fee a new term starts with (vouchers#169; the term's since vouchers#184). */
export const NON_REFUNDABLE_FEE_DEFAULT = '50.00';

/** The term fee a term saved before vouchers#184 (or a copy without one) shows. */
const termFee = (cents) => centsToDollars(cents ?? 5000);

/** The note beside an empty fee override (vouchers#184): what it falls back to. */
export function inheritedFeeNote(form) {
  const cents = dollarsToCents(form?.fee);
  return cents === null
    ? 'Leave empty to use the term’s fee.'
    : `Leave empty to use the term’s fee ($${centsToDollars(cents)}).`;
}

/** A fee override as typed (vouchers#184): '' = the term's (null); a bad amount goes on `errors`. */
function feeOverrideCents(text, problem, errors) {
  const s = String(text ?? '').trim();
  if (s === '') return null;
  const cents = dollarsToCents(s);
  if (cents === null) errors.push(problem);
  return cents;
}

const classToForm = (c) => ({
  // An enrolment option (vouchers#169): what parents buy, pointing at one Clubworx class.
  id: c.id ?? null,
  display_name: c.display_name ?? c.class_name,
  ages: c.ages ?? '',
  description: c.description ?? '',
  invitation_only: c.invitation_only === true,
  // Its fee override (vouchers#184): '' = the term's.
  fee: centsToDollars(c.non_refundable_fee_cents),
  class_name: c.class_name,
  location_name: c.location_name ?? null,
  term_price: centsToDollars(c.term_price_cents),
  two_session: c.two_session === true,
  // "Allow a second day" and its price (vouchers#183): the option's another-day price.
  allow_second_day: c.another_day_price_cents !== null && c.another_day_price_cents !== undefined,
  second_day_price: centsToDollars(c.another_day_price_cents),
  // "Allow two sessions on the same day" (vouchers#201): off unless stored on.
  same_day_second: c.another_day_same_weekday === true,
  // A two-day option's pairs (vouchers#171), each with its saved id.
  pairs: (c.pairs ?? []).map((p) => ({
    id: p.id ?? null, key: p.id ?? nextPairKey(), main: p.main ? { ...p.main } : null, partner: p.partner ? { ...p.partner } : null,
  })),
  // A one-day option's special (named) add-on (vouchers#172, #185): a list of
  // none or one, with its saved id.
  addons: (c.addons ?? []).map((a) => ({
    id: a.id ?? null,
    key: a.id ?? nextAddonKey(),
    display_name: a.display_name ?? '',
    class_name: a.class_name ?? '',
    weekdays: [...(a.weekdays ?? [])],
    price: centsToDollars(a.price_cents),
    invitation_only: a.invitation_only === true,
    fee: centsToDollars(a.non_refundable_fee_cents), // '' = the term's (vouchers#184)
  })),
  // A one-day option's nominated session groups (vouchers#200), staff's order;
  // null when the read has none, so the save leaves the option's stored set.
  nominated_sessions: nominatedGroups(c),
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
    mid_term_online: term.mid_term_online === true,
    waiver_url: term.waiver_url ?? '',
    confirmation_email_copy: term.confirmation_email_copy ?? '',
    plan_one_id: term.plan_one?.id ?? '',
    plan_two_id: term.plan_two?.id ?? '',
    plans_start_on: term.plans_start_on ?? '',
    fee: termFee(term.non_refundable_fee_cents),
    classes: inOptionOrder(term.classes).map(classToForm),
  };
}

/**
 * Options in the order parents see them (vouchers#180): sort order, then their
 * place in the Worker's list — the Worker's own order. The cards keep this
 * order, and the save writes each card's position as its sort order.
 */
const inOptionOrder = (classes) => (classes ?? [])
  .map((c, i) => ({ c, i }))
  .sort((a, b) => (a.c.sort_order ?? 0) - (b.c.sort_order ?? 0) || a.i - b.i)
  .map(({ c }) => c);

/**
 * "New term" started from another term (vouchers#176): the Worker's copy
 * (terms/:id/copy — options with their second-day prices, pairs, add-ons, no ids) → a
 * new term's form, checkout and membership plans included. Dates, windows and the
 * plans' start date stay blank; every option, pair and
 * add-on gets a fresh key and no id, so the save creates them anew.
 */
export function copyToForm(copy) {
  return {
    ...blankForm(),
    fee: termFee(copy?.non_refundable_fee_cents),
    // Checkout and the membership plans rarely change (Jiri, 19 Dec 2026); a copy
    // from a Worker before that carries none and keeps the blank form's.
    ...(copy?.hold_minutes != null ? { hold_minutes: String(copy.hold_minutes) } : {}),
    ...(copy?.mid_term_online != null ? { mid_term_online: copy.mid_term_online === true } : {}),
    ...(copy?.waiver_url ? { waiver_url: copy.waiver_url } : {}),
    ...(copy?.confirmation_email_copy ? { confirmation_email_copy: copy.confirmation_email_copy } : {}),
    ...(copy?.plan_one?.id ? { plan_one_id: copy.plan_one.id } : {}),
    ...(copy?.plan_two?.id ? { plan_two_id: copy.plan_two.id } : {}),
    classes: inOptionOrder(copy?.classes).map((c) => {
      const option = classToForm({ ...c, id: null });
      newOptionSeq += 1;
      return {
        ...option,
        key: `new-${newOptionSeq}`,
        // The old term's sessions and pairs are the wrong ones for a new term (Jiri,
        // 19 Dec 2026): staff pick them from the new term's sessions.
        ...(option.two_session || option.nominated_sessions === null ? {} : { nominated_sessions: [] }),
        pairs: [],
        addons: option.addons.map((a) => ({ ...a, id: null })),
      };
    }),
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

  // The term's non-refundable fee (vouchers#184): required.
  const termFeeCents = dollarsToCents(form.fee);
  if (termFeeCents === null) errors.push('Enter the term\'s non-refundable fee in dollars, e.g. 50.');

  const classes = form.classes.map((c, position) => {
    // A two-day card is its pairs (vouchers#230): no class picker, so it saves its
    // first pair's main class, or keeps the stored one while it has no pairs.
    const className = c.two_session ? (c.pairs?.[0]?.main?.class_name || c.class_name) : c.class_name;
    const displayName = String(c.display_name ?? '').trim() || className;
    const label = displayName || 'A new option';
    if (!c.two_session && (Array.isArray(c.nominated_sessions) ? !c.nominated_sessions.length : !String(c.class_name ?? '').trim())) {
      // A one-day card offers its picked sessions (vouchers#200); the Worker refuses none, in these words.
      errors.push(`${label}: pick at least one session.`);
    } else if (!c.two_session && !String(c.class_name ?? '').trim()) errors.push(`${label}: choose its Clubworx class.`);
    const price = dollarsToCents(c.term_price);
    if (price === null) errors.push(`${label}: enter the term price in dollars.`);
    const pairs = c.two_session ? (c.pairs ?? []) : [];
    if (c.two_session && pairs.length === 0) {
      errors.push(`${label}: add at least one pair of sessions — an option sold two days a week needs one.`);
    }
    if (pairs.some((p) => !p.main || !p.partner)) errors.push(`${label}: choose both sessions of each pair.`);
    if (pairs.some((p) => p.main && p.partner && groupKey(p.main) === groupKey(p.partner))) {
      errors.push(`${label}: a pair’s two sessions are the same session — choose two different days or times.`);
    }
    const fee = feeOverrideCents(c.fee, `${label}: the non-refundable fee is not an amount in dollars.`, errors);
    const textOrNull = (v) => (String(v ?? '').trim() === '' ? null : String(v).trim());
    const addons = c.two_session ? [] : addonsToPayload(label, c.addons ?? [], errors);
    // The second-day price (vouchers#183): only a one-day card with the tick sends one.
    let anotherDay = null;
    if (!c.two_session && c.allow_second_day === true) {
      anotherDay = dollarsToCents(c.second_day_price);
      if (anotherDay === null) errors.push(`${label}: enter the second-day price in dollars.`);
    }
    return {
      ...(c.id ? { id: c.id } : {}),
      display_name: displayName,
      ages: textOrNull(c.ages),
      description: textOrNull(c.description),
      sort_order: position, // the card's place on the page (vouchers#180)
      invitation_only: c.invitation_only === true,
      non_refundable_fee_cents: fee,
      class_name: className,
      location_name: c.location_name ?? null,
      term_price_cents: price,
      two_session: c.two_session === true,
      another_day_price_cents: anotherDay,
      another_day_same_weekday: sameDaySecondOf(c),
      pairs: pairs.map((p) => ({ ...(p.id ? { id: p.id } : {}), main: { ...p.main }, partner: { ...p.partner } })),
      addons,
      ...nominatedToPayload(c),
    };
  });

  // Display names are unique in a term (the Worker refuses a repeat, any case).
  const seenNames = new Set();
  for (const c of classes) {
    if (!c.display_name) continue; // a new card with no name or class: already named above
    const key = c.display_name.toLowerCase();
    if (seenNames.has(key)) errors.push(`"${c.display_name}" is the name of two options — give each option its own name.`);
    seenNames.add(key);
  }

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
      mid_term_online: form.mid_term_online === true,
      waiver_url: blankToNull(form.waiver_url),
      confirmation_email_copy: blankToNull(form.confirmation_email_copy),
      plan_one_id: blankToNull(form.plan_one_id),
      plan_two_id: blankToNull(form.plan_two_id),
      plans_start_on: blankToNull(form.plans_start_on),
      non_refundable_fee_cents: termFeeCents,
      classes,
    },
  };
}

/**
 * A one-day card's nominated sessions (vouchers#200) as session groups, or null:
 * a two-day card, or one with no set (read with none stored, or never picked).
 * The form keeps an empty set once every pick is clicked off.
 */
function nominatedGroups(c, { keepEmpty = false } = {}) {
  if (c.two_session === true || !Array.isArray(c.nominated_sessions)) return null;
  if (!keepEmpty && c.nominated_sessions.length === 0) return null;
  return c.nominated_sessions.map(groupFromRow);
}

/**
 * A one-day card's nominated sessions → `{nominated_sessions}`; nothing for a
 * two-day card or one with no set (the Worker then keeps the option's stored set).
 */
function nominatedToPayload(c) {
  const nominated = nominatedGroups(c, { keepEmpty: true });
  return nominated ? { nominated_sessions: nominated } : {};
}

/**
 * An option's special add-on (vouchers#172, #185) → the Worker's shape, a list
 * of none or one; what is wrong goes on `errors`, in words.
 */
function addonsToPayload(label, addons, errors) {
  if (addons.length > 1) errors.push(`${label}: a card takes one special add-on — remove the others.`);
  return addons.map((a) => {
    const name = String(a.display_name ?? '').trim();
    if (!name) errors.push(`${label}: give each add-on a name.`);
    const at = `${label}: ${name || 'an add-on'} —`;
    if (name && !String(a.class_name ?? '').trim()) errors.push(`${at} choose the Clubworx class it books.`);
    if (name && (a.weekdays ?? []).length === 0) errors.push(`${at} choose the session it books.`);
    const price = dollarsToCents(a.price);
    if (name && price === null) errors.push(`${at} enter its price in dollars.`);
    const fee = feeOverrideCents(a.fee, `${at} the non-refundable fee is not an amount in dollars.`, name ? errors : []);
    return {
      ...(a.id ? { id: a.id } : {}),
      display_name: name,
      class_name: String(a.class_name ?? '').trim(),
      weekdays: TIMETABLE_DAYS.filter((d) => (a.weekdays ?? []).includes(d)),
      price_cents: price,
      invitation_only: a.invitation_only === true,
      non_refundable_fee_cents: fee,
    };
  });
}

// ── Option cards (vouchers#169, #180) ────────────────────────────────────

let newOptionSeq = 0;

/** A new enrolment option (vouchers#169); `key` tells unsaved cards apart. */
function newOption(className, displayName) {
  newOptionSeq += 1;
  return {
    id: null,
    key: `new-${newOptionSeq}`,
    display_name: displayName,
    ages: '',
    description: '',
    invitation_only: false,
    fee: '', // no override: the term's (vouchers#184)
    class_name: className,
    location_name: null,
    term_price: '',
    two_session: false,
    allow_second_day: false,
    second_day_price: '',
    same_day_second: false, // vouchers#201
    pairs: [],
    addons: [],
    nominated_sessions: null, // none picked yet: the first click starts the card's list (vouchers#200)
  };
}

let pairSeq = 0;
const nextPairKey = () => `pair-${(pairSeq += 1)}`;

/** A new pair for a two-day option (vouchers#171), neither session chosen yet; `key` tells unsaved pairs apart. */
export function newPair() {
  return { id: null, key: nextPairKey(), main: null, partner: null };
}

let addonSeq = 0;
const nextAddonKey = () => `addon-${(addonSeq += 1)}`;

/** A new named add-on for a one-day option (vouchers#172), blank, using the term's fee; `key` tells unsaved add-ons apart. */
export function newAddon() {
  return {
    id: null, key: nextAddonKey(), display_name: '', class_name: '', weekdays: [], price: '',
    invitation_only: false, fee: '', // no override: the term's (vouchers#184)
  };
}

/** Whether a card shows its "Special add-on" section: one-day cards only (vouchers#185). */
export const showsSpecialAddon = (option) => option?.two_session !== true;

/** The card with its special add-on, blank; a card that has one is returned as it is (vouchers#185). */
export function addSpecialAddon(option) {
  return (option.addons ?? []).length ? option : { ...option, addons: [newAddon()] };
}

/** The card without its special add-on (vouchers#185). */
export function removeSpecialAddon(option) {
  return { ...option, addons: [] };
}

/** A card's stable key: the option's id, or the key it was given when added. */
export const optionKey = (option) => option.id ?? option.key;

/**
 * "Add a card": a new option at the end, sold as one day a week, its Clubworx
 * class and name blank for staff to fill in. Picking a class another card
 * already uses makes a second option on it (Team beside Punks).
 */
export function addCard(chosen) {
  return [...chosen, newOption('', '')];
}

/**
 * Removing a card asks twice (Jiri, 19 Dec 2026): the confirm box, then the
 * card's name typed — "remove" for a card with no name yet.
 */
export function removeCardPhrase(option) {
  return String(option?.display_name ?? '').trim() || 'remove';
}

export function removeCardConfirmed(option, typed) {
  return String(typed ?? '').trim().toLowerCase() === removeCardPhrase(option).toLowerCase();
}

/** Remove one option. */
export function removeOption(chosen, option) {
  return chosen.filter((c) => c !== option);
}

/**
 * The up (-1) and down (+1) arrows: the cards with `option` moved one place.
 * Unchanged at either end. The save sends each card's position as its sort order.
 */
export function moveCard(chosen, option, step) {
  const from = chosen.indexOf(option);
  const to = from + step;
  if (from === -1 || to < 0 || to >= chosen.length) return chosen;
  const out = [...chosen];
  [out[from], out[to]] = [out[to], out[from]];
  return out;
}

/** How a card is sold: the option's one-day or two-day kind, in words. */
export const SOLD_AS = [
  { value: 'one_day', label: 'One day a week' },
  { value: 'fixed_pair', label: 'Fixed pair of days' },
];

export const soldAs = (option) => (option?.two_session === true ? 'fixed_pair' : 'one_day');

/**
 * The card sold another way. Its pairs and add-ons are kept on the card, but
 * only a fixed pair's pairs and a one-day card's add-ons are sent on save.
 */
export function setSoldAs(option, value) {
  return { ...option, two_session: value === 'fixed_pair' };
}

/**
 * The card with "Allow a second day" ticked or not (vouchers#183). Ticking it
 * on a card whose price is blank fills in the first other ticked card's price,
 * so today's one price is typed once. Unticking keeps the typed price for a
 * later tick. `options` = all the cards, to find that price.
 */
export function setAllowSecondDay(options, option, on) {
  const next = { ...option, allow_second_day: on === true };
  if (next.allow_second_day && String(next.second_day_price ?? '').trim() === '') {
    const other = options.find((o) => o !== option && o.allow_second_day && !o.two_session
      && dollarsToCents(o.second_day_price) !== null);
    if (other) next.second_day_price = other.second_day_price;
  }
  return next;
}

/**
 * The parent page's second-day question with this card's price, as that page
 * writes money ("+$100", "+$95.50"); no price while it is blank or not an amount.
 */
export function secondDayPreview(option) {
  const cents = dollarsToCents(option?.second_day_price);
  const price = cents === null ? '' : ` +$${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`;
  return `“Add a second day?${price}”`;
}

/** The card with "Allow two sessions on the same day" ticked or not (vouchers#201). */
export function setSameDaySecond(option, on) {
  return { ...option, same_day_second: on === true };
}

/**
 * "Allow two sessions on the same day" as the save sends it (vouchers#201):
 * on only on a one-day card that allows a second day.
 */
const sameDaySecondOf = (c) => !c.two_session && c.allow_second_day === true && c.same_day_second === true;

/**
 * The second-day line under "Allow a second day" (vouchers#201): which of the
 * card's sessions parents may add, whether the day picked first is included,
 * and the parent page's question. The sessions are the card's nominated ones;
 * a card with none on the page uses its class's from the term read (`classes`,
 * the Worker's `{name, sessions}`). It warns when no second day can be offered.
 */
export function secondDayNote(option, classes = []) {
  const nominated = option?.nominated_sessions ?? [];
  const sessions = [...(nominated.length ? nominated
    : (classes ?? []).find((c) => c.name === option?.class_name)?.sessions ?? [])].sort(bySlot);
  const sameDay = option?.same_day_second === true;
  const list = sessions.length ? ` (${[...new Set(sessions.map(sessionWhen))].join(' · ')})` : '';
  const when = sameDay ? 'the same day included' : 'on a different day from the one picked first';
  return `Parents may add another of this card’s sessions${list}, ${when}: ${secondDayPreview(option)}.`
    + (sessions.length ? noSecondDay(sessions, sameDay) : '');
}

/** Why no second day can be offered from these sessions, or '' (vouchers#201). */
function noSecondDay(sessions, sameDay) {
  if (sessions.length < 2) return ' No second day can be offered: this card has one session.';
  const days = new Set(sessions.map((s) => s.weekday));
  if (sameDay || days.size > 1) return '';
  return ` No second day can be offered: every session is on ${[...days][0]} — tick “Allow two sessions on the same day” or add a session on another day.`;
}

const andList = (names) => (names.length < 2 ? names.join('')
  : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

const trimmedGroup = (g) => ({ ...g, class_name: String(g?.class_name ?? '').trim() });

/**
 * The session groups a card sells, for "Shares places with" (vouchers#202):
 * a two-day card's pair groups; a one-day card's nominated sessions. A one-day
 * card without a nominated list yet (not loaded, or a new card) sells every
 * group of its class, as the Worker defaults it: `{ wholeClass }`.
 */
function placesOf(option) {
  if (option?.two_session) {
    const groups = (option.pairs ?? []).flatMap((p) => [p.main, p.partner]).filter(Boolean);
    return { groups: groups.map(trimmedGroup) };
  }
  if (Array.isArray(option?.nominated_sessions)) return { groups: option.nominated_sessions.map(trimmedGroup) };
  return { wholeClass: String(option?.class_name ?? '').trim() };
}

function sharePlaces(a, b) {
  if (a.wholeClass !== undefined && b.wholeClass !== undefined) return a.wholeClass !== '' && a.wholeClass === b.wholeClass;
  if (a.wholeClass !== undefined) return a.wholeClass !== '' && b.groups.some((g) => g.class_name === a.wholeClass);
  if (b.wholeClass !== undefined) return sharePlaces(b, a);
  const keys = new Set(a.groups.map(groupKey));
  return b.groups.some((g) => keys.has(groupKey(g)));
}

/**
 * The staff-only note on a card that has a session group in common with
 * another option in the term — they share its places (vouchers#202; a class
 * in common is not enough) — or null. Never sent to parents.
 */
export function sharesPlacesNote(options, option) {
  const mine = placesOf(option);
  const others = (options ?? [])
    .filter((o) => o !== option && sharePlaces(mine, placesOf(o)))
    .map((o) => String(o.display_name ?? '').trim() || o.class_name);
  return others.length ? `Shares places with ${andList(others)}` : null;
}

// ── The Clubworx class list, laid out like the timetable (vouchers#157) ──

/** Monday first, as the timetable reads. */
const TIMETABLE_DAYS = [...DAYS.slice(1), DAYS[0]];
const dayRank = (weekday) => {
  const i = TIMETABLE_DAYS.indexOf(weekday);
  return i === -1 ? TIMETABLE_DAYS.length : i;
};
const bySlot = (a, b) => dayRank(a.weekday) - dayRank(b.weekday)
  || String(a.start_time).localeCompare(String(b.start_time));

/**
 * The Worker's classes (`{name, sessions:[{weekday, start_time, location_name}]}`)
 * → one entry per weekday that has sessions, Monday first, each day's session
 * groups sorted by start time (then class name, then location). A class that
 * runs on several days appears under each of them. Every row carries its
 * `class_name`, so ticking any row can pick the class.
 *
 * `location` (null for All) and `search` (part of a class name, any case)
 * narrow the list; both must match. Days left empty are dropped.
 *
 * @returns {{weekday: string, sessions: object[]}[]}
 */
export function groupSessionsByWeekday(classes, { location = null, search = '' } = {}) {
  const needle = String(search ?? '').trim().toLowerCase();
  if (location === ALL_LOCATIONS) location = null;
  const rows = [];
  for (const c of classes ?? []) {
    if (needle && !String(c.name).toLowerCase().includes(needle)) continue;
    for (const s of c.sessions ?? []) {
      if (location && (s.location_name ?? null) !== location) continue;
      const row = { ...s, class_name: c.name, location_name: s.location_name ?? null };
      rows.push({ ...row, key: groupKey(groupFromRow(row)) });
    }
  }
  rows.sort((a, b) => bySlot(a, b)
    || a.class_name.localeCompare(b.class_name)
    || String(a.location_name ?? '').localeCompare(String(b.location_name ?? '')));
  const days = [];
  for (const row of rows) {
    const last = days[days.length - 1];
    if (last && last.weekday === row.weekday) last.sessions.push(row);
    else days.push({ weekday: row.weekday, sessions: [row] });
  }
  return days;
}

/** A session row under its weekday heading → "4:00 pm · Squad Space". */
export function slotLabel(session) {
  return [clock(session.start_time), session.location_name].filter(Boolean).join(' · ');
}

/** The location choice that shows every location; the default. */
export const ALL_LOCATIONS = 'All';

/**
 * The location combobox's choices (vouchers#193): "All locations" first — the
 * default, every session shown — then each location the sessions read name,
 * A–Z. Read from the sessions, never a room name written here, so a room
 * renamed in Clubworx needs no code change.
 *
 * @returns {{value: string, label: string}[]}
 */
export function locationChoices(classes) {
  const names = new Set();
  for (const c of classes ?? []) {
    for (const s of c.sessions ?? []) if (s.location_name) names.add(s.location_name);
  }
  return [
    { value: ALL_LOCATIONS, label: 'All locations' },
    ...[...names].sort((a, b) => a.localeCompare(b)).map((n) => ({ value: n, label: n })),
  ];
}

/**
 * The class list to lay out: what was just read from Clubworx, or — when this
 * page has not read it — the saved term's session groups (`saved_classes`,
 * same shape, from the Worker), so cards and the pair pickers still follow
 * the timetable.
 */
export function classesForLayout(clubworxClasses, savedTerm) {
  if (clubworxClasses?.length) return clubworxClasses;
  return savedTerm?.saved_classes ?? [];
}

/**
 * The save's warnings (vouchers#198): a session group left with no sessions
 * still saves, and the Worker's response names each one. Shown after the save,
 * never blocking it; [] when there are none.
 */
export function saveWarnings(response) {
  const list = Array.isArray(response?.warnings) ? response.warnings : [];
  return list.filter((w) => typeof w === 'string' && w.trim() !== '');
}

// ── A one-day card's nominated sessions (vouchers#200) ───────────────────

/** Whether `group` (a picker row or a session group) is among the card's nominated sessions. */
export function isNominated(option, group) {
  const key = groupKey(groupFromRow(group));
  return (option?.nominated_sessions ?? []).some((g) => groupKey(g) === key);
}

/**
 * The card with `row` (a picker row) nominated, or un-nominated when it already
 * was; the others stay. A card with no class yet takes the first picked
 * session's as its starting class; once it has one, it keeps it.
 */
export function toggleNominatedSession(option, row) {
  const group = groupFromRow(row);
  const current = option.nominated_sessions ?? [];
  const nominated = isNominated(option, group)
    ? current.filter((g) => groupKey(g) !== groupKey(group))
    : [...current, group];
  const className = String(option.class_name ?? '').trim() ? option.class_name : (nominated[0]?.class_name ?? option.class_name);
  return { ...option, nominated_sessions: nominated, class_name: className };
}

/** The card without one of its nominated sessions (by mini-card key), even one the picker no longer lists. */
export function removeNominatedSession(option, key) {
  return { ...option, nominated_sessions: (option.nominated_sessions ?? []).filter((g) => groupKey(g) !== key) };
}

/** The card's nominated sessions as mini-cards, staff's order, each with its class (listed under the picker). */
export function nominatedSessionCards(option) {
  return (option?.nominated_sessions ?? []).map((g) => ({
    key: groupKey(g),
    day: String(g.weekday).slice(0, 3),
    time: clock(g.start_time),
    location: g.location_name ?? null,
    class_name: g.class_name,
  }));
}

/**
 * The one-day card's session picker: every class's session groups by weekday
 * (groupSessionsByWeekday), narrowed by `location` (vouchers#193), each row
 * marked `nominated` when the card offers it.
 */
export function nominatedPickerGroups(classes, option, location = null) {
  return groupSessionsByWeekday(classes, { location }).map((day) => ({
    ...day,
    sessions: day.sessions.map((s) => ({ ...s, nominated: isNominated(option, s) })),
  }));
}

// ── Pairs of a two-day option (vouchers#171) ─────────────────────────────

/** A row of groupSessionsByWeekday → a session group as the Worker stores it. */
export function groupFromRow(row) {
  return {
    class_name: row.class_name,
    weekday: row.weekday,
    start_time: row.start_time,
    location_name: row.location_name ?? null,
  };
}

/** A session group's id in the grouped list (a row's `key`, and a pair group's); '' for none. */
export function groupKey(group) {
  if (!group) return '';
  return `${group.class_name}|${group.weekday}|${group.start_time}|${group.location_name ?? ''}`;
}

/** "Punks in the Gym · Thursday 4:00 pm · Squad Space" */
export function groupLabel(group) {
  if (!group) return 'Choose a session';
  return [group.class_name, `${group.weekday} ${clock(group.start_time)}`, group.location_name]
    .filter(Boolean).join(' · ');
}

/** The loaded session group a pair group names, or undefined. */
function findGroup(group, classes) {
  const c = (classes ?? []).find((x) => x.name === group.class_name);
  return (c?.sessions ?? []).find((s) => groupKey(groupFromRow({ ...s, class_name: c.name })) === groupKey(group));
}

/**
 * What is wrong with a pair, in words, or null. Checked against the loaded
 * class list only when there is one (the Worker re-checks on save).
 */
export function pairProblem(pair, classes) {
  if (!pair?.main || !pair?.partner) return 'Choose both sessions of this pair.';
  if (groupKey(pair.main) === groupKey(pair.partner)) return 'Choose two different sessions — these are the same.';
  if (!classes?.length) return null;
  const missing = [pair.main, pair.partner].find((g) => !findGroup(g, classes));
  return missing ? `${groupLabel(missing)} is not in the sessions read for this term — choose another.` : null;
}

/**
 * A pair's session count and first date for both days, e.g. "Mon 4:00 pm — 9
 * sessions from 7 Jun · Wed 4:00 pm — 10 sessions from 2 Jun", and `differ`
 * when the two counts differ (a public holiday or the term's start day leaves
 * one day short). Null until both groups are chosen and found in `classes`.
 */
export function pairCounts(pair, classes) {
  if (!pair?.main || !pair?.partner) return null;
  const found = [pair.main, pair.partner].map((g) => findGroup(g, classes));
  if (found.some((f) => !f)) return null;
  const part = (g, f) => {
    const from = isRealDay(f.first_date)
      ? ` from ${Number(f.first_date.slice(8))} ${MONTHS[Number(f.first_date.slice(5, 7)) - 1].slice(0, 3)}`
      : '';
    return `${String(g.weekday).slice(0, 3)} ${clock(g.start_time)} — ${f.dates} session${f.dates === 1 ? '' : 's'}${from}`;
  };
  return {
    text: `${part(pair.main, found[0])} · ${part(pair.partner, found[1])}`,
    differ: found[0].dates !== found[1].dates,
  };
}

// ── Add-ons of a one-day option (vouchers#172) ───────────────────────────

/** The weekdays a Clubworx class runs in `classes` (the loaded list), Monday first: an add-on's day choices. */
export function addonWeekdays(className, classes) {
  const c = (classes ?? []).find((x) => x.name === className);
  const days = new Set((c?.sessions ?? []).map((s) => s.weekday));
  return TIMETABLE_DAYS.filter((d) => days.has(d));
}

/**
 * What is wrong with an add-on, in words, or null. Its class is checked against
 * the loaded class list only when there is one (the Worker refuses the save of
 * an add-on whose class has no saved sessions on its weekdays).
 */
export function addonProblem(addon, classes) {
  if (!String(addon?.class_name ?? '').trim()) return 'Choose the Clubworx class it books.';
  if (!(addon.weekdays ?? []).length) return 'Choose the session it books.';
  if (!classes?.length) return null;
  const runs = addonWeekdays(addon.class_name, classes);
  if (addon.weekdays.some((d) => runs.includes(d))) return null;
  const days = TIMETABLE_DAYS.filter((d) => addon.weekdays.includes(d)).join(' or ');
  return `${addon.class_name} has no sessions on ${days} in the sessions read for this term — choose another session.`;
}

/**
 * The add-on with the class picked in the class picker under `weekday`: that
 * pick is the day it books (vouchers#189), so there is no separate day choice.
 * A pick under a heading that is not a day ("Saved choice", "No sessions this
 * term") keeps the saved days of the same class, and clears them for another.
 */
export function chooseAddonSession(addon, className, weekday) {
  const weekdays = TIMETABLE_DAYS.includes(weekday)
    ? [weekday]
    : (addon.class_name === className ? [...(addon.weekdays ?? [])] : []);
  return { ...addon, class_name: className, weekdays };
}

/** What the add-on books, e.g. "Friday 7:00 pm"; its saved days before sessions are read; '' when unchosen. */
export function addonWhen(addon, classes) {
  const days = addon?.weekdays ?? [];
  if (!addon?.class_name || !days.length) return '';
  const c = (classes ?? []).find((x) => x.name === addon.class_name);
  const read = [...(c?.sessions ?? [])].filter((x) => days.includes(x.weekday)).sort(bySlot).map(sessionWhen);
  return read.length ? [...new Set(read)].join(' · ') : TIMETABLE_DAYS.filter((d) => days.includes(d)).join(' · ');
}

/**
 * Every pair and add-on of the form whose sessions are missing from `classes`
 * (the sessions just read from Clubworx), in words naming its option — so a
 * term copied from the last one is fixed before saving (vouchers#176). Empty
 * until the sessions are read.
 */
export function copyProblems(form, classes) {
  if (!classes?.length) return [];
  const problems = [];
  for (const c of form?.classes ?? []) {
    const option = String(c.display_name ?? '').trim() || c.class_name;
    for (const a of c.two_session ? [] : (c.addons ?? [])) {
      const problem = addonProblem(a, classes);
      if (problem) problems.push(`${option} — add-on ${String(a.display_name ?? '').trim() || a.class_name}: ${problem}`);
    }
    for (const p of c.two_session ? (c.pairs ?? []) : []) {
      const problem = pairProblem(p, classes);
      if (problem) problems.push(`${option} — pair ${groupLabel(p.main)} + ${groupLabel(p.partner)}: ${problem}`);
    }
  }
  return problems;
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


// ── Late-start warning (vouchers#168) ────────────────────────────────────

/**
 * A warning, in words, when "Plans start on" is later than the term's first
 * class, or null. The first class is the earliest session of the term's
 * options, their pairs and add-ons: of the sessions read from Clubworx on this
 * page and not yet saved (`readClasses`) when there are any, else of the saved
 * ones (`savedClasses` = the saved term's `saved_classes`); before sessions
 * are read it is the first day of term. Our own date only — the Clubworx
 * plan's start date is not read. Never blocks saving.
 */
export function lateStartWarning(form, savedClasses, readClasses) {
  const plans = form?.plans_start_on;
  if (!isRealDay(plans)) return null;
  // The options' classes, and the classes of their pairs' sessions (vouchers#171).
  const chosen = new Set((form.classes ?? []).flatMap((c) => [
    c.class_name,
    ...(c.two_session ? (c.pairs ?? []).flatMap((p) => [p.main?.class_name, p.partner?.class_name]) : []),
  ].filter(Boolean)));
  // A one-day option's add-ons, on their weekdays only (vouchers#172).
  const addonDays = new Map();
  for (const c of form.classes ?? []) {
    for (const a of c.two_session ? [] : (c.addons ?? [])) {
      if (!a.class_name) continue;
      addonDays.set(a.class_name, new Set([...(addonDays.get(a.class_name) ?? []), ...(a.weekdays ?? [])]));
    }
  }
  const counts = (c, s) => chosen.has(c.name) || (addonDays.get(c.name)?.has(s.weekday) ?? false);
  const firsts = classesForLayout(readClasses, { saved_classes: savedClasses })
    .flatMap((c) => (c.sessions ?? []).filter((s) => counts(c, s)).map((s) => s.first_date))
    .filter(isRealDay)
    .sort();
  const first = firsts[0] ?? (isRealDay(form.term_starts_on) ? form.term_starts_on : null);
  if (!first || plans <= first) return null;
  const [, m, d] = first.split('-').map(Number);
  return `The membership starts after the first class (${weekdayOf(first).slice(0, 3)} ${d} ${MONTHS[m - 1]}) — children won’t be covered for it.`;
}

// ── vouchers#178 ─────────────────────────────────────────────────────────

const sessionWhen = (s) => `${s.weekday} ${clock(s.start_time)}`;

/**
 * An option whose sessions have none between the term dates, in words, or
 * null — the cause of "No sessions this term" on the parent page. A one-day
 * card with picked sessions (vouchers#200) is judged by those, each named;
 * any other card by its Clubworx class. Silent until sessions have been read
 * (here or saved with the term).
 */
export function noSessionsWarning(option, classes) {
  if (!classes?.length) return null;
  const picked = option?.two_session ? [] : (option?.nominated_sessions ?? []);
  if (picked.length) {
    const running = new Set(classes.flatMap((c) => (c.sessions ?? []).map((x) => groupKey({ ...x, class_name: c.name }))));
    const none = picked.filter((g) => !running.has(groupKey(g))).map(groupLabel);
    if (!none.length) return null;
    const [have, it] = none.length === 1 ? ['has', 'it'] : ['have', 'them'];
    return `${andList(none)} ${have} no sessions between the term dates, so parents will see "No sessions this term" for ${it}. Check the sessions or the term dates in Clubworx.`;
  }
  if (!option?.class_name) return null;
  const c = classes.find((x) => x.name === option.class_name);
  if (c?.sessions?.length) return null;
  return `${option.class_name} has no sessions between the term dates, so parents will see "No sessions this term" and cannot pick it. Check the class name or the term dates in Clubworx.`;
}

// ── The card's Clubworx class picker (vouchers#180) ──────────────────────

/** A class's days and start times, Monday first, e.g. "Monday 4:30 pm · Saturday 9:00 am"; '' if not in `classes`. */
export function classWhen(name, classes) {
  const c = (classes ?? []).find((x) => x.name === name);
  return [...new Set([...(c?.sessions ?? [])].sort(bySlot).map(sessionWhen))].join(' · ');
}

/**
 * The card's class picker (a combobox, never a native select): the classes
 * grouped by the weekdays they run, Monday first, each day's classes by their
 * start time that day. A class on several days is under each; every entry
 * reads with all its days and times. Classes with no sessions in the term come
 * last. The card's own class leads, under "Saved choice", when the list does
 * not hold it, so a saved choice is never silently dropped.
 *
 * `location` (null or ALL_LOCATIONS for every location; vouchers#193) keeps
 * only the sessions there: a class is listed under the days it runs at that
 * location, and classes with no sessions there are left out. Each entry still
 * reads with all its days and times.
 *
 * @returns {{weekday: string, classes: {name: string, when: string}[]}[]}
 */
export function classPickerGroups(classes, current = '', location = null) {
  if (location === ALL_LOCATIONS) location = null;
  const byDay = new Map();
  const idle = [];
  for (const c of classes ?? []) {
    const when = classWhen(c.name, classes);
    if (!c.sessions?.length) {
      if (!location) idle.push({ name: c.name, when: 'No sessions this term' });
      continue;
    }
    for (const s of c.sessions) {
      if (location && (s.location_name ?? null) !== location) continue;
      const day = byDay.get(s.weekday) ?? new Map();
      const seen = day.get(c.name);
      if (!seen || String(s.start_time) < String(seen.start_time)) day.set(c.name, { name: c.name, when, start_time: s.start_time });
      byDay.set(s.weekday, day);
    }
  }
  const groups = [...byDay.keys()]
    .sort((a, b) => dayRank(a) - dayRank(b))
    .map((weekday) => ({
      weekday,
      classes: [...byDay.get(weekday).values()]
        .sort((a, b) => String(a.start_time).localeCompare(String(b.start_time)) || a.name.localeCompare(b.name))
        .map(({ name, when }) => ({ name, when })),
    }));
  if (idle.length) groups.push({ weekday: 'No sessions this term', classes: idle.sort((a, b) => a.name.localeCompare(b.name)) });
  if (current && !(classes ?? []).some((c) => c.name === current)) {
    groups.unshift({ weekday: 'Saved choice', classes: [{ name: current, when: classes?.length ? 'Not in the sessions read for this term' : '' }] });
  }
  return groups;
}

// ── Layout A (vouchers#189) ──────────────────────────────────────────────

/** Typed dollars as a heading writes money: "$395", "$530.50"; null when not an amount. */
const headingMoney = (text) => {
  const cents = dollarsToCents(text);
  return cents === null ? null : `$${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`;
};

/**
 * A class card's heading strip, read without opening the card: its name (the
 * class's while unnamed), ages, how it is sold with its price, the second-day
 * price when allowed, the special add-on's name, and whether it is by
 * invitation. Each part null/'' when it does not apply.
 */
export function cardHeading(option) {
  const pair = option?.two_session === true;
  const price = headingMoney(option?.term_price);
  const secondDay = !pair && option?.allow_second_day === true ? headingMoney(option.second_day_price) : null;
  const addon = pair ? null : (option?.addons ?? [])[0];
  const addonName = String(addon?.display_name ?? '').trim();
  return {
    name: String(option?.display_name ?? '').trim() || String(option?.class_name ?? '').trim() || 'New card',
    ages: String(option?.ages ?? '').trim(),
    sold: `${pair ? 'Fixed pair' : 'One day a week'} · ${price ?? 'no price yet'}`,
    secondDay: secondDay ? `2nd day ${secondDay}` : null,
    addon: addonName ? `+ ${addonName}${addon.invitation_only ? ' (invite)' : ''}` : null,
    invitationOnly: option?.invitation_only === true,
  };
}

/**
 * The problem a card's heading strip names (amber, ⚠ in the section menu), in
 * a few words, or null; the first found. Sessions, pairs and add-ons are
 * judged against `classes` (layout classes) once there are any. The fuller
 * wording stays inside the card and in the save's list.
 */
export function cardProblem(option, classes) {
  if (!String(option?.class_name ?? '').trim()) return 'No Clubworx class chosen';
  if (noSessionsWarning(option, classes)) return 'No Clubworx sessions this term';
  if (dollarsToCents(option.term_price) === null) return 'No term price';
  if (option.two_session === true) {
    if (!(option.pairs ?? []).length) return 'No pairs yet';
    if (option.pairs.some((p) => pairProblem(p, classes))) return 'A pair needs fixing';
    return null;
  }
  if ((option.addons ?? []).some((a) => addonProblem(a, classes))) return 'The special add-on needs fixing';
  return null;
}

/**
 * A card's class's sessions this term as mini-cards — short weekday (the page
 * sets it bold), start time, location — Monday to Sunday, then by start time.
 * Empty for a class with none, or not in `classes`.
 *
 * @returns {{key: string, day: string, time: string, location: string|null}[]}
 */
export function sessionCards(className, classes) {
  const c = (classes ?? []).find((x) => x.name === className);
  return [...(c?.sessions ?? [])].sort(bySlot).map((s) => ({
    key: `${s.weekday}|${s.start_time}|${s.location_name ?? ''}`,
    day: String(s.weekday).slice(0, 3),
    time: clock(s.start_time),
    location: s.location_name ?? null,
  }));
}

/** "2027-05-31" → "Mon 31 May", with " 2027" when `withYear`. */
const shortDay = (day, withYear = false) => {
  const [y, m, d] = day.split('-').map(Number);
  return `${weekdayOf(day).slice(0, 3)} ${d} ${MONTHS[m - 1].slice(0, 3)}${withYear ? ` ${y}` : ''}`;
};

/**
 * The term bar's status (vouchers#189): where enrolment stands at `now` (a
 * Date; compared in Perth time) for the SAVED term — what parents see — and
 * one line of its term dates and window dates, each in the tense `now` puts
 * it in. `term` is the Worker's saved term, or null for one not yet saved.
 *
 * @returns {{label: string, tone: 'new'|'upcoming'|'open'|'closed', line: string}}
 */
export function termStatus(term, now = new Date()) {
  if (!term) return { label: 'Not saved yet', tone: 'new', line: '' };
  const here = new Date(now.getTime() + PERTH_OFFSET_MS).toISOString().slice(0, 16);
  const priority = splitLocal(term.priority_opens_at);
  const pub = splitLocal(term.public_opens_at);
  const closes = splitLocal(term.enrolment_closes_at);
  const passed = (local) => !!local && here >= local;
  const [p, o, c] = [term.priority_opens_at, term.public_opens_at, term.enrolment_closes_at].map(passed);
  const [label, tone] = c ? ['Closed', 'closed'] : o ? ['Enrolment open', 'open']
    : p ? ['Priority enrolment open', 'open'] : ['Not open yet', 'upcoming'];

  const parts = [];
  if (isRealDay(term.term_starts_on) && isRealDay(term.term_ends_on)) {
    const sameYear = term.term_starts_on.slice(0, 4) === term.term_ends_on.slice(0, 4);
    parts.push(`${shortDay(term.term_starts_on, !sameYear)} – ${shortDay(term.term_ends_on, true)}`);
  }
  if (priority.date) parts.push(`Priority ${p ? 'opened' : 'opens'} ${shortDay(priority.date)}`);
  if (pub.date) parts.push(`Public ${o ? 'opened' : 'opens'} ${shortDay(pub.date)}`);
  if (closes.date) parts.push(`${c ? 'Closed' : 'Closes'} ${shortDay(closes.date)}`);
  return { label, tone, line: parts.join(' · ') };
}

/** JSON with every object's keys sorted, so a card rebuilt by a spread reads the same. */
const stableJson = (value) => JSON.stringify(value, (_k, v) => (v && typeof v === 'object' && !Array.isArray(v)
  ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]]))
  : v));

/**
 * The form as loaded or last saved (vouchers#189), to tell unsaved changes by
 * and to Discard back to: a string, so later edits cannot reach it.
 */
export function formSnapshot(form) {
  return stableJson(form);
}

/** Whether the form differs from `snapshot` — the unsaved-changes bar and the leave-page warning. False with no snapshot. */
export function formChanged(form, snapshot) {
  if (!snapshot) return false;
  return stableJson(form) !== snapshot;
}

/** Discard: a fresh form as it was when `snapshot` was taken. */
export function restoreForm(snapshot) {
  return JSON.parse(snapshot);
}

/**
 * The standard welcome (vouchers#207): the Clubworx "Welcome to Youth Squad" email
 * in the confirmation email format. Offered when the box is empty. No per-child
 * placeholders. Text above `---` goes before the class details, below goes after.
 */
export const STANDARD_WELCOME = `We're so excited to have you in the **Youth Squad** this term! Whether you're returning or joining us for the first time, get ready to push your limits, learn new skills and have a great time on the walls.

---

## Safety first

1. If this is your first class with us, please complete the [medical form](https://www.urbanjungleirc.com/medical-form) before your session.
2. Please make sure you've filled out our [waiver](https://app.clubworx.com/websites/urban-jungle-indoor-rock-climbing-1/waivers/urban-jungle-indoor-rock-climbing-waiver-2-1/signed_waivers/new) if you haven't already.

Our coaches can't wait to work with you! They've prepared sessions full of fun challenges, technique-building and plenty of encouragement to help you reach your climbing goals.

Find out more about the Youth Squad program on our [Squad page](https://www.urbanjungleirc.com/squad).

[View Q&A](https://www.urbanjungleirc.com/squad#faq) [Contact us](mailto:frontdesk@urbanjungleirc.com)

We're looking forward to a fantastic term with you. Let's climb higher, together!

Climb high, aim higher!
**The Urban Jungle Team**`;

/** The email-preview request (vouchers#207): the unsaved form's name, waiver link and copy, so staff see what parents would get. */
export function emailPreviewBody(form) {
  return {
    term: {
      name: form?.name ?? '',
      waiver_url: form?.waiver_url ?? '',
      confirmation_email_copy: form?.confirmation_email_copy ?? '',
    },
  };
}
