// Pure helpers for enrolments/index.html — the enrolments dashboard
// (vouchers#149, spec vouchers#143): paths, labels, badges and the notes that
// tell staff what needs doing. The Worker filters, searches and re-checks
// everything; nothing here decides who may do what.

// The page opens on Needs attention, then Paid (vouchers#186). "Needs attention"
// is the Worker's needs_follow_up view: a follow-up or a failed parent
// confirmation — both staff work. The enrolment badge keeps "Needs follow-up".
export const FILTERS = [
  { key: 'needs_follow_up', label: 'Needs attention' },
  { key: 'paid', label: 'Paid' },
  { key: 'needs_review', label: 'New contact to check' },
  { key: 'waiver_outstanding', label: 'Waiver outstanding' },
  { key: 'held', label: 'Held' },
  // Children whose parent acknowledged an invitation-only option or add-on (vouchers#182).
  { key: 'invitation', label: 'Invitation only' },
  { key: 'refunded', label: 'Refunded' },
  { key: 'all', label: 'All' },
];

export const DEFAULT_STATUS = 'needs_follow_up';

/** The chip a term opens on: Needs attention while any family needs it, else Paid. */
export const openingStatus = (counts) => (Number(counts?.needs_follow_up) > 0 ? DEFAULT_STATUS : 'paid');

const BASE = '/v1/staff/enrolments';

/** The list (or CSV) path for a term and the current view. */
export function listPath(termId, { q = '', status = 'all' } = {}, csv = false) {
  const params = new URLSearchParams();
  const query = String(q ?? '').trim();
  if (query) params.set('q', query);
  if (status && status !== 'all') params.set('status', status);
  const qs = params.toString();
  return `${BASE}/terms/${encodeURIComponent(termId)}/enrolments${csv ? '.csv' : ''}${qs ? `?${qs}` : ''}`;
}

export const money = (cents) => `$${(Number(cents || 0) / 100).toFixed(2)}`;

const SHORT_DAY = {
  Monday: 'Mon', Tuesday: 'Tue', Wednesday: 'Wed', Thursday: 'Thu', Friday: 'Fri', Saturday: 'Sat', Sunday: 'Sun',
};

/** "17:30" → "5:30 pm" */
function clock(hhmm) {
  const [h, m] = String(hhmm).split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
}

/** Weekly slots → "Tue 5:30 pm, Thu 5:30 pm". */
export function sessionsText(sessions) {
  return (Array.isArray(sessions) ? sessions : [])
    .map((s) => `${SHORT_DAY[s.weekday] ?? s.weekday} ${clock(s.start_time)}`).join(', ');
}

// Spelled in code, not Intl: ICU changed "Sep" to "Sept" once already.
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const PERTH_OFFSET_MS = 8 * 60 * 60 * 1000; // no daylight saving

/** An instant → "13 Jan, 10:10 am" on Perth's wall clock. */
export function perthDateTime(iso) {
  const ms = Date.parse(iso ?? '');
  if (Number.isNaN(ms)) return '';
  const d = new Date(ms + PERTH_OFFSET_MS);
  const hhmm = `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}, ${clock(hhmm)}`;
}

// Tones map to literal classes in index.html (Tailwind's CDN only sees those):
// ok = emerald, warn = amber, error = rose, info = sky, muted = neutral.
const ENROLMENT_BADGES = {
  held: { label: 'Held', tone: 'info' },
  paid: { label: 'Paid — booking', tone: 'info' },
  fulfilled: { label: 'Booked', tone: 'ok' },
  needs_follow_up: { label: 'Needs follow-up', tone: 'warn' },
  refunded: { label: 'Refunded', tone: 'error' },
  released: { label: 'Hold released', tone: 'muted' },
};

const ORDER_BADGES = {
  held: { label: 'Hold — not paid yet', tone: 'info' },
  paid: { label: 'Paid', tone: 'ok' },
  // Both are checkouts that never became a payment (vouchers#178): expired =
  // the parent left Stripe Checkout; released = the places could not be held.
  expired: { label: 'Unfinished — not paid', tone: 'muted' },
  released: { label: 'Unfinished — places not held', tone: 'muted' },
  refunded: { label: 'Refunded', tone: 'error' },
};

/**
 * The families to show, and the unfinished checkouts (expired or released —
 * never paid) folded behind one "N unfinished checkouts" toggle (vouchers#178).
 * A search hides nothing: staff looking for one family must find it.
 */
export function splitOrders(orders, { query = '' } = {}) {
  const list = orders ?? [];
  if (String(query ?? '').trim()) return { shown: list, unfinished: [] };
  const unfinished = (o) => o.status === 'expired' || o.status === 'released';
  return { shown: list.filter((o) => !unfinished(o)), unfinished: list.filter(unfinished) };
}

// ── One row per child (vouchers#186) ─────────────────────────────────────
// Built from the list response: a child's lines (its option and any second day
// or add-on) in one family's order make one row. The other children come from
// the order's `family` — every line, unfiltered (vouchers#179) — so an open
// row names the whole family whatever the view or search.

// Most urgent first: a child's row shows the first of these its lines have.
const URGENCY = ['needs_follow_up', 'held', 'paid', 'fulfilled', 'refunded', 'released'];
const urgency = (status) => {
  const i = URGENCY.indexOf(status);
  return i === -1 ? URGENCY.length : i;
};

const lineText = (e) => {
  const days = sessionsText(e.sessions);
  return days ? `${e.class_name} · ${days}` : e.class_name;
};

/** An order's lines → [key, lines] per child, in child order; each child's option line first. */
function byChild(order, lines) {
  const children = new Map();
  for (const e of lines ?? []) {
    const key = `${order.id}:${Number.isInteger(e.child_index) ? e.child_index : e.child_name}`;
    if (!children.has(key)) children.set(key, []);
    children.get(key).push(e);
  }
  for (const list of children.values()) {
    list.sort((a, b) => (a.kind === 'primary' ? 0 : 1) - (b.kind === 'primary' ? 0 : 1));
  }
  return [...children];
}

/** What names a child in a list: its key, name, options with days, and most urgent status. */
const childSummary = (key, lines) => ({
  key,
  child_name: lines[0].child_name,
  option: lines.map(lineText).join(' + '),
  status: lines.map((e) => e.status).sort((a, b) => urgency(a) - urgency(b))[0],
});

/** The view's orders → one row per child, each with its lines, family and other children. */
export function childRows(orders) {
  const rows = [];
  for (const order of orders ?? []) {
    const inView = byChild(order, order.enrolments).map(([key, lines]) => ({
      ...childSummary(key, lines),
      order,
      email: order.email,
      lines,
      price_cents: lines.reduce((sum, e) => sum + Number(e.price_cents || 0), 0),
      waiver_outstanding: lines.some((e) => e.waiver_outstanding === true),
      needs_review: lines.some((e) => e.needs_review === true),
      invitation_acknowledged: lines.some((e) => e.invitation_acknowledged === true),
    }));
    const shownKeys = new Set(inView.map((r) => r.key));
    // A Worker before vouchers#179 sends no family: fall back to the lines in view.
    const family = byChild(order, order.family ?? order.enrolments)
      .map(([key, lines]) => ({ ...childSummary(key, lines), in_view: shownKeys.has(key) }));
    for (const row of inView) {
      row.others = family.filter((c) => c.key !== row.key);
      rows.push(row);
    }
  }
  return rows;
}

export const enrolmentBadge = (status) => ENROLMENT_BADGES[status] ?? { label: String(status), tone: 'muted' };
export const orderBadge = (status) => ORDER_BADGES[status] ?? { label: String(status), tone: 'muted' };

const sentence = (s) => String(s ?? '').trim().replace(/[.\s]+$/, '');

/** What a family's card should tell staff to do, most urgent first. */
export const attentionNotes = (order) => [...orderNotes(order), ...lineNotes(order.enrolments)];

/** What one child's row should tell staff: the family's failed confirmation, then that child's lines. */
export const rowNotes = (row) => [...orderNotes(row.order), ...lineNotes(row.lines)];

function orderNotes(order) {
  return order?.confirmation_failed
    ? [{ tone: 'error', text: `The parent's confirmation email was not sent (${sentence(order.last_error)}). Resend it.` }]
    : [];
}

// One booking part of an old row's last_error: "Fri 4 Jun 7:00 pm: <Clubworx's message>".
const DATED_PART = /^([A-Z][a-z]{2}) (\d{1,2} [A-Z][a-z]{2}) (\d{1,2}:\d{2} [ap]m): (.+)$/s;

/**
 * An old row's ungrouped last_error ("label: message; label: message") in the
 * grouped form the Worker now writes (vouchers#230): the dates refused with one
 * Clubworx message listed once. Other parts (membership, a string the Worker
 * already grouped) stay as they are, in place.
 */
function groupedError(lastError) {
  const parts = String(lastError ?? '').split('; ');
  const out = [];
  const byMessage = new Map();
  for (const part of parts) {
    const m = DATED_PART.exec(part);
    if (!m) { out.push(part); continue; }
    const [, weekday, date, time, message] = m;
    if (!byMessage.has(message)) {
      const group = [];
      byMessage.set(message, group);
      out.push({ message, group });
    }
    const slots = byMessage.get(message);
    const last = slots[slots.length - 1];
    if (last && last.weekday === weekday && last.time === time) last.dates.push(date);
    else slots.push({ weekday, time, dates: [date] });
  }
  return out.map((p) => (typeof p === 'string' ? p
    : `Not booked: ${p.group.map((s) => `${s.weekday} ${s.dates.join(', ')} ${s.time}`).join(', ')} — Clubworx: "${p.message}"`))
    .join('; ');
}

function lineNotes(lines) {
  const notes = [];
  for (const e of lines ?? []) {
    if (e.status !== 'needs_follow_up') continue;
    const what = `${e.child_name} · ${e.class_name}: ${sentence(groupedError(e.last_error)) || 'a background step failed'}.`;
    notes.push({
      tone: 'warn',
      text: e.follow_up_email_failed ? `${what} The frontdesk email also failed.` : `${what} Frontdesk emailed.`,
    });
  }
  const reviewed = new Set();
  for (const e of lines ?? []) {
    if (!e.needs_review || reviewed.has(e.child_name)) continue;
    reviewed.add(e.child_name);
    if (needsProfile(e)) {
      notes.push({ tone: 'warn', text: profileNoteText(e) });
      continue;
    }
    notes.push({
      tone: 'warn',
      text: `${e.child_name}: a new Clubworx contact was made — ${reviewReasonText(e.review_reason)}. `
        + 'Check it is not a duplicate, then mark it reviewed.',
    });
  }
  const owing = new Set();
  for (const e of lines ?? []) {
    if (e.waiver_outstanding && !owing.has(e.child_name)) {
      owing.add(e.child_name);
      notes.push({ tone: 'info', text: `${e.child_name} still owes a waiver.` });
    }
  }
  return notes;
}

// ── Choose Clubworx profile (ADR 0022, vouchers#216) ─────────────────────
// After payment, a public-window child whose name matched Clubworx profiles it
// could not be sure of waits for staff to pick one (or Create new). Nothing is
// created and nothing booked until then; Retry and Mark done stay hidden, as
// they would skip the choice.

export const needsProfile = (enrolment) => enrolment?.review_reason === 'possible_match' && !enrolment?.contact_key;

export const profileNoteText = (enrolment) => {
  const n = Array.isArray(enrolment.review_candidates) ? enrolment.review_candidates.length : 0;
  return `${enrolment.child_name}: ${n === 1 ? 'a Clubworx profile' : `${n || 'several'} Clubworx profiles`} may be this child — `
    + 'press Choose Clubworx profile to pick the right one, or Create new. The membership and dates wait for it.';
};

/** One candidate as staff read it: name · email · membership. */
export const candidateLabel = (c) =>
  `${c?.name || 'No name'} · ${c?.email || 'no email'} · ${c?.member ? 'current member' : 'no current membership'}`;

export const profileConfirmText = (enrolment, candidate) => (candidate
  ? `Use ${candidateLabel(candidate)} for ${enrolment.child_name}?\n\nTheir membership and dates are then set up on that profile.`
  : `Create a new Clubworx profile for ${enrolment.child_name}?\n\nOnly if none of the possible matches is this child.`);

export const profileResultText = (enrolment, res) => {
  const what = res?.create_new ? 'A new Clubworx profile will be made' : 'Profile chosen';
  return res?.queued === false
    ? `${what} for ${enrolment.child_name}. Setup is queued for the hourly sweep (the queue refused just now).`
    : `${what} for ${enrolment.child_name}; the membership and dates are being set up.`;
};

export const canRetry = (enrolment) => enrolment?.status === 'needs_follow_up' && !needsProfile(enrolment);
export const canResendConfirmation = (order) => order?.status === 'paid';

// Staff fixed a follow-up by hand in Clubworx (perhaps another session): close
// it without any Clubworx call. Retry would book the original dates again.
export const canMarkDone = (enrolment) => enrolment?.status === 'needs_follow_up' && !needsProfile(enrolment);

export const doneConfirmText = (enrolment) =>
  `Mark ${enrolment.child_name} (${enrolment.class_name}) as done?\n\n`
  + 'Only if you have fixed it by hand in Clubworx — nothing more will be booked. '
  + 'If you changed nothing, use Retry instead.';

export const doneResultText = (enrolment) => `${enrolment.child_name} is marked done (fixed by hand).`;

/** The download name the Worker chose. */
export function csvFilename(disposition) {
  const m = /filename="([^"]+)"/.exec(String(disposition ?? ''));
  return m ? m[1] : 'uj-enrolments.csv';
}

export function retryResultText(enrolment, result) {
  return result?.queued
    ? `Retrying ${enrolment.child_name} in the background. It shows as Booked once it works; refresh in a minute or two.`
    : `${enrolment.child_name} will be retried — ${sentence(result?.message)}.`;
}

// #150's reasons (migration 042) for making a new contact rather than reusing one.
const REVIEW_REASONS = {
  no_match: 'no Clubworx contact had this name',
  several_matches: 'several Clubworx contacts have this name',
  email_differs: 'a Clubworx contact has this name but a different email',
  possible_match: 'several Clubworx profiles may be this child',
};

export const reviewReasonText = (reason) => REVIEW_REASONS[reason] ?? 'it was made by the online enrolment';

// ── Refunds (vouchers#151) ───────────────────────────────────────────────
// A display gate only: the Worker re-checks REFUND_ALLOWED_EMAILS on every
// refund. `me` is GET /v1/staff/me (null when that call failed → hidden).

export const canRefund = (order, me) => me?.can_refund === true
  && order?.status === 'paid' && Boolean(order?.stripe_payment_intent);

/** What a refund hands back: the rest of the order (Stripe refunds the remaining charge). */
export const refundAmountCents = (order) => Math.max(0, Number(order?.total_cents || 0) - Number(order?.refunded_cents || 0));

const amountText = (cents) => (cents / 100).toFixed(2);

/** The typed confirmation: the exact amount plus a reason for the audit log. */
export function refundCheck({ typed, reason }, order) {
  return typedAmountCheck({ typed, reason }, refundAmountCents(order));
}

function typedAmountCheck({ typed, reason }, cents) {
  const want = amountText(cents);
  const cleaned = String(typed ?? '').trim().replace(/^\$/, '');
  const asNumber = cleaned === '' ? NaN : Number(cleaned);
  if (!Number.isFinite(asNumber) || asNumber.toFixed(2) !== want) {
    return { ok: false, problem: `Type the refund amount, ${want}, to confirm.` };
  }
  if (!String(reason ?? '').trim()) {
    return { ok: false, problem: 'Say why you are refunding (it goes in the audit log).' };
  }
  return { ok: true, problem: '' };
}

export function refundResultText(order, result) {
  if (result?.already_refunded) {
    return { tone: 'info', text: 'This order was already refunded. Nothing more was sent to Stripe.' };
  }
  const pending = result?.refund?.status === 'pending' ? ' (pending — the bank settles it in a few days)' : '';
  return { tone: 'ok', text: `Refunded ${money(result?.refund?.amount_cents)} to ${order.email} through Stripe${pending}.` };
}

/**
 * "Child — Class" for each line the admin must withdraw in Clubworx by hand; a
 * line refund (vouchers#174) adds the weekly sessions to cancel.
 */
export const clubworxWithdrawLines = (result) => (result?.clubworx_withdraw ?? [])
  .map((w) => {
    const slots = sessionsText(w.sessions);
    return `${w.child_name} — ${w.class_name}${slots ? ` (${slots})` : ''}`;
  });

// ── One line's refund, keeping its non-refundable fee (vouchers#174) ──────
// The Worker computes the amount (GET …/enrolments/:id/refund, the preview) and
// re-checks REFUND_ALLOWED_EMAILS; the page only shows it and asks for it typed.

const LINE_REFUNDABLE = new Set(['paid', 'fulfilled', 'needs_follow_up']);

export const canRefundLine = (enrolment, order, me) => canRefund(order, me) && LINE_REFUNDABLE.has(enrolment?.status);

/**
 * The confirm box's sentence, from the Worker's preview. A child's line
 * includes its add-on (vouchers#172): the preview's price is the whole line's
 * and `addons` names what is refunded with it.
 */
export function lineRefundSummary(preview, order) {
  if (!(preview?.amount_cents > 0)) {
    return `Nothing to refund for ${preview?.child_name}: the ${money(preview?.fee_cents)} non-refundable fee covers the whole price. The line is only marked refunded.`;
  }
  const addons = (preview.addons ?? []).map((a) => a.name);
  const what = addons.length ? `${preview.option_name} with ${addons.join(' and ')}` : preview.option_name;
  return `Refund ${money(preview.amount_cents)} to ${order.email} for ${preview.child_name} `
    + `(${what}, ${money(preview.price_cents)} less the ${money(preview.fee_cents)} non-refundable fee) through Stripe.`;
}

/** The typed confirmation for a line: the preview's exact amount plus a reason. */
export function lineRefundCheck({ typed, reason }, preview) {
  if (!Number.isInteger(preview?.amount_cents)) return { ok: false, problem: 'Still working out the amount…' };
  return typedAmountCheck({ typed, reason }, preview.amount_cents);
}

export function lineRefundResultText(enrolment, order, result) {
  if (result?.already_refunded) {
    return { tone: 'info', text: `${enrolment.child_name} was already refunded. Nothing more was sent to Stripe.` };
  }
  const refund = result?.refund ?? {};
  if (!(refund.amount_cents > 0)) {
    return { tone: 'ok', text: `${enrolment.child_name} is marked refunded. Nothing went to Stripe: the ${money(refund.fee_kept_cents)} fee covers the whole price.` };
  }
  const pending = refund.status === 'pending' ? ' (pending — the bank settles it in a few days)' : '';
  return {
    tone: 'ok',
    text: `Refunded ${money(refund.amount_cents)} to ${order.email} for ${enrolment.child_name} through Stripe (${money(refund.fee_kept_cents)} fee kept)${pending}.`,
  };
}
