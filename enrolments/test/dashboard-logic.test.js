import { describe, expect, test } from 'vitest';
import {
  FILTERS,
  listPath,
  money,
  sessionsText,
  perthDateTime,
  enrolmentBadge,
  orderBadge,
  splitOrders,
  attentionNotes,
  canRetry,
  canResendConfirmation,
  csvFilename,
  retryResultText,
  canMarkDone,
  doneConfirmText,
  doneResultText,
  reviewReasonText,
  canRefund,
  refundAmountCents,
  refundCheck,
  refundResultText,
  clubworxWithdrawLines,
  DEFAULT_STATUS,
  openingStatus,
  childRows,
  rowNotes,
} from '../dashboard-logic.js';

// The enrolments dashboard (enrolments/index.html) shows the Worker's view of a
// term. The shapes below are the Worker's answers as
// payments-worker/test/enrolment-dashboard.test.js pins them.

const TERM = '00000000-0000-4000-8000-000000000001';

describe('FILTERS', () => {
  test('Needs attention, then Paid, then the rest; All last (vouchers#186)', () => {
    expect(FILTERS.map((f) => f.key)).toEqual([
      'needs_follow_up', 'paid', 'needs_review', 'waiver_outstanding', 'held', 'invitation', 'refunded', 'all',
    ]);
    // The Worker's needs_follow_up view: follow-ups and failed confirmations — all staff work.
    expect(FILTERS.find((f) => f.key === 'needs_follow_up').label).toBe('Needs attention');
  });

  test('the default chip is Needs attention', () => {
    expect(DEFAULT_STATUS).toBe('needs_follow_up');
    expect(FILTERS.find((f) => f.key === DEFAULT_STATUS).label).toBe('Needs attention');
  });

  test('an Invitation only chip whose list and CSV ask the Worker for the invitation view (vouchers#182)', () => {
    expect(FILTERS.find((f) => f.key === 'invitation').label).toBe('Invitation only');
    expect(listPath(TERM, { status: 'invitation' }, true))
      .toBe(`/v1/staff/enrolments/terms/${TERM}/enrolments.csv?status=invitation`);
  });
});

describe('listPath', () => {
  test.each([
    [{}, false, `/v1/staff/enrolments/terms/${TERM}/enrolments`],
    [{ status: 'all', q: '   ' }, false, `/v1/staff/enrolments/terms/${TERM}/enrolments`],
    [{ status: 'needs_follow_up' }, false, `/v1/staff/enrolments/terms/${TERM}/enrolments?status=needs_follow_up`],
    [{ q: ' Ava Smith ' }, false, `/v1/staff/enrolments/terms/${TERM}/enrolments?q=Ava+Smith`],
    [{ q: 'a&b', status: 'paid' }, true, `/v1/staff/enrolments/terms/${TERM}/enrolments.csv?q=a%26b&status=paid`],
  ])('%j csv=%s', (view, csv, expected) => {
    expect(listPath(TERM, view, csv)).toBe(expected);
  });
});

describe('money', () => {
  test.each([[42000, '$420.00'], [0, '$0.00'], [12345, '$123.45'], [null, '$0.00']])('%s → %s', (c, s) => {
    expect(money(c)).toBe(s);
  });
});

describe('sessionsText', () => {
  test('weekly slots, short day and 12-hour clock', () => {
    expect(sessionsText([
      { weekday: 'Tuesday', start_time: '17:30', location_name: 'Main' },
      { weekday: 'Thursday', start_time: '09:05', location_name: 'Main' },
    ])).toBe('Tue 5:30 pm, Thu 9:05 am');
  });
  test('noon and midnight', () => {
    expect(sessionsText([{ weekday: 'Saturday', start_time: '12:00' }, { weekday: 'Sunday', start_time: '00:15' }]))
      .toBe('Sat 12:00 pm, Sun 12:15 am');
  });
  test('none', () => {
    expect(sessionsText(null)).toBe('');
  });
});

describe('perthDateTime — month names spelled in code, Perth wall clock', () => {
  test.each([
    ['2027-01-13T02:10:00.000Z', '13 Jan, 10:10 am'],
    ['2027-09-30T16:30:00.000Z', '1 Oct, 12:30 am'],
    [null, ''],
    ['nonsense', ''],
  ])('%s → %s', (iso, expected) => {
    expect(perthDateTime(iso)).toBe(expected);
  });
});

describe('enrolmentBadge', () => {
  test.each([
    ['held', 'Held', 'info'],
    ['paid', 'Paid — booking', 'info'],
    ['fulfilled', 'Booked', 'ok'],
    ['needs_follow_up', 'Needs follow-up', 'warn'],
    ['refunded', 'Refunded', 'error'],
    ['released', 'Hold released', 'muted'],
    ['something-new', 'something-new', 'muted'],
  ])('%s', (status, label, tone) => {
    expect(enrolmentBadge(status)).toEqual({ label, tone });
  });
});

describe('orderBadge', () => {
  test.each([
    ['held', 'Hold — not paid yet', 'info'],
    ['paid', 'Paid', 'ok'],
    ['expired', 'Unfinished — not paid', 'muted'],
    ['released', 'Unfinished — places not held', 'muted'],
    ['refunded', 'Refunded', 'error'],
  ])('%s', (status, label, tone) => {
    expect(orderBadge(status)).toEqual({ label, tone });
  });
});

describe('attentionNotes', () => {
  const order = (over = {}) => ({
    status: 'paid', confirmation_failed: false, last_error: null, enrolments: [], ...over,
  });

  test('a paid family whose confirmation never went', () => {
    expect(attentionNotes(order({ confirmation_failed: true, last_error: 'confirmation email failed: provider down' })))
      .toEqual([{ tone: 'error', text: 'The parent\'s confirmation email was not sent (confirmation email failed: provider down). Resend it.' }]);
  });

  test('a follow-up whose frontdesk email failed says so: nobody was told', () => {
    const notes = attentionNotes(order({
      enrolments: [{
        child_name: 'Ava Smith', class_name: 'Stone Team', status: 'needs_follow_up',
        last_error: 'Fri 12 Feb 5:00 pm: Class is full', follow_up_email_failed: true,
      }],
    }));
    expect(notes).toEqual([{
      tone: 'warn',
      text: 'Ava Smith · Stone Team: Not booked: Fri 12 Feb 5:00 pm — Clubworx: "Class is full". The frontdesk email also failed.',
    }]);
  });

  // vouchers#230: an old row's "label: message; label: message" reads grouped,
  // the dates that share one Clubworx message listed once.
  const followUpNote = (last_error) => attentionNotes(order({
    enrolments: [{ child_name: 'Ava Smith', class_name: 'Punks', status: 'needs_follow_up', last_error, follow_up_email_failed: false }],
  }))[0].text;
  const NO_MEMBERSHIP = 'Sorry, it looks like you do not have a current membership.';

  test('an old row: five dates refused for one reason read as one line', () => {
    const old = ['4 Jun', '11 Jun', '18 Jun', '25 Jun', '2 Jul'].map((d) => `Fri ${d} 7:00 pm: ${NO_MEMBERSHIP}`).join('; ');
    expect(followUpNote(old)).toBe(
      `Ava Smith · Punks: Not booked: Fri 4 Jun, 11 Jun, 18 Jun, 25 Jun, 2 Jul 7:00 pm — Clubworx: "${NO_MEMBERSHIP}". Frontdesk emailed.`,
    );
  });

  test('an old row: the membership part stays first, dates group by message', () => {
    const old = `membership: Plan not found; Tue 1 Jun 5:00 pm: Class is full; Fri 4 Jun 7:00 pm: ${NO_MEMBERSHIP}; Tue 8 Jun 5:00 pm: Class is full`;
    expect(followUpNote(old)).toBe(
      'Ava Smith · Punks: membership: Plan not found; Not booked: Tue 1 Jun, 8 Jun 5:00 pm — Clubworx: "Class is full"; '
      + `Not booked: Fri 4 Jun 7:00 pm — Clubworx: "${NO_MEMBERSHIP}". Frontdesk emailed.`,
    );
  });

  test('a row the Worker already grouped is shown as it is', () => {
    const grouped = `Not booked: Fri 4 Jun, 11 Jun 7:00 pm — Clubworx: "${NO_MEMBERSHIP}"`;
    expect(followUpNote(grouped)).toBe(`Ava Smith · Punks: ${grouped}. Frontdesk emailed.`);
  });

  test('a follow-up whose frontdesk email went', () => {
    const notes = attentionNotes(order({
      enrolments: [{
        child_name: 'Ava Smith', class_name: 'Stone Team', status: 'needs_follow_up',
        last_error: 'Class is full', follow_up_email_failed: false,
      }],
    }));
    expect(notes).toEqual([{ tone: 'warn', text: 'Ava Smith · Stone Team: Class is full. Frontdesk emailed.' }]);
  });

  test('a new student who owes a waiver', () => {
    expect(attentionNotes(order({
      enrolments: [{ child_name: 'Ben Jones', class_name: 'Team', status: 'fulfilled', waiver_outstanding: true }],
    }))).toEqual([{ tone: 'info', text: 'Ben Jones still owes a waiver.' }]);
  });

  test('one waiver note per child, however many lines', () => {
    expect(attentionNotes(order({
      enrolments: [
        { child_index: 0, child_name: 'Ben Jones', class_name: 'Team', status: 'fulfilled', waiver_outstanding: true },
        { child_index: 0, child_name: 'Ben Jones', class_name: 'Stone Team', status: 'paid', waiver_outstanding: true },
      ],
    }))).toHaveLength(1);
  });

  test('a new contact to check, with why', () => {
    expect(attentionNotes(order({
      enrolments: [{
        child_index: 0, child_name: 'Ben Jones', class_name: 'Team', status: 'fulfilled',
        needs_review: true, review_reason: 'several_matches',
      }],
    }))).toEqual([{
      tone: 'warn',
      text: 'Ben Jones: a new Clubworx contact was made — several Clubworx contacts have this name. Check it is not a duplicate, then mark it reviewed.',
    }]);
  });

  test('nothing to do', () => {
    expect(attentionNotes(order({ enrolments: [{ child_name: 'A', class_name: 'B', status: 'fulfilled' }] }))).toEqual([]);
  });
});

describe('rowNotes — one child row\'s notes (vouchers#186)', () => {
  test('the family\'s failed confirmation, then only this child\'s lines', () => {
    const order = {
      status: 'paid', confirmation_failed: true, last_error: 'confirmation email failed: provider down',
      enrolments: [
        { child_index: 0, child_name: 'Ava Smith', class_name: 'Wombats', status: 'fulfilled', waiver_outstanding: true },
        { child_index: 1, child_name: 'Ben Smith', class_name: 'Team', status: 'fulfilled', waiver_outstanding: true },
      ],
    };
    const row = { order, lines: [order.enrolments[1]] };
    expect(rowNotes(row)).toEqual([
      { tone: 'error', text: 'The parent\'s confirmation email was not sent (confirmation email failed: provider down). Resend it.' },
      { tone: 'info', text: 'Ben Smith still owes a waiver.' },
    ]);
  });
});

describe('canRetry / canResendConfirmation', () => {
  test('retry only a needs_follow_up enrolment', () => {
    expect(canRetry({ status: 'needs_follow_up' })).toBe(true);
    for (const s of ['held', 'paid', 'fulfilled', 'refunded', 'released']) expect(canRetry({ status: s })).toBe(false);
  });
  test('resend only for a paid order', () => {
    expect(canResendConfirmation({ status: 'paid' })).toBe(true);
    for (const s of ['held', 'expired', 'released', 'refunded']) expect(canResendConfirmation({ status: s })).toBe(false);
  });
});

describe('mark done (fixed by hand) — vouchers B5', () => {
  test('only a needs_follow_up enrolment can be marked done', () => {
    expect(canMarkDone({ status: 'needs_follow_up' })).toBe(true);
    for (const s of ['held', 'paid', 'fulfilled', 'refunded', 'released']) expect(canMarkDone({ status: s })).toBe(false);
  });
  test('the confirm says no Clubworx call is made and Retry is the other way', () => {
    const text = doneConfirmText({ child_name: 'Ava Smith', class_name: 'Wombats' });
    expect(text).toBe('Mark Ava Smith (Wombats) as done?\n\nOnly if you have fixed it by hand in Clubworx — nothing more will be booked. '
      + 'If you changed nothing, use Retry instead.');
  });
  test('result', () => {
    expect(doneResultText({ child_name: 'Ava Smith' })).toBe('Ava Smith is marked done (fixed by hand).');
  });
});

describe('csvFilename', () => {
  test('from the Worker\'s Content-Disposition', () => {
    expect(csvFilename('attachment; filename="uj-enrolments-term-1-2027.csv"')).toBe('uj-enrolments-term-1-2027.csv');
  });
  test('a fallback when the header is missing', () => {
    expect(csvFilename(null)).toBe('uj-enrolments.csv');
  });
});

describe('retryResultText', () => {
  test('queued', () => {
    expect(retryResultText({ child_name: 'Ava Smith' }, { queued: true }))
      .toBe('Retrying Ava Smith in the background. It shows as Booked once it works; refresh in a minute or two.');
  });
  test('the queue refused; the sweep will pick it up', () => {
    expect(retryResultText({ child_name: 'Ava Smith' }, { queued: false, message: 'Queued for the hourly sweep instead' }))
      .toBe('Ava Smith will be retried — Queued for the hourly sweep instead.');
  });
});

describe('reviewReasonText', () => {
  test.each([
    ['no_match', 'no Clubworx contact had this name'],
    ['several_matches', 'several Clubworx contacts have this name'],
    ['email_differs', 'a Clubworx contact has this name but a different email'],
    [null, 'it was made by the online enrolment'],
  ])('%s', (reason, text) => {
    expect(reviewReasonText(reason)).toBe(text);
  });
});

// Refunds (vouchers#151). The Worker answers GET /v1/staff/me with can_refund
// and POST orders/:id/refund with { refunded, already_refunded, refund,
// order, clubworx_withdraw } (payments-worker/test/enrolment-refund.test.js).

describe('canRefund', () => {
  const paid = { status: 'paid', stripe_payment_intent: 'pi_1' };
  test('an admin sees it on a paid order with a Stripe payment', () => {
    expect(canRefund(paid, { can_refund: true })).toBe(true);
  });
  test('hidden until /me says yes, and when /me failed', () => {
    expect(canRefund(paid, { can_refund: false })).toBe(false);
    expect(canRefund(paid, null)).toBe(false);
    expect(canRefund(paid, { can_refund: 'true' })).toBe(false);
  });
  test.each(['held', 'expired', 'released', 'refunded'])('hidden on a %s order', (status) => {
    expect(canRefund({ ...paid, status }, { can_refund: true })).toBe(false);
  });
  test('hidden without a Stripe payment on record', () => {
    expect(canRefund({ status: 'paid', stripe_payment_intent: null }, { can_refund: true })).toBe(false);
  });
});

describe('refundAmountCents', () => {
  test('what is left of the order', () => {
    expect(refundAmountCents({ total_cents: 52000, refunded_cents: 0 })).toBe(52000);
    expect(refundAmountCents({ total_cents: 52000, refunded_cents: 2000 })).toBe(50000);
    expect(refundAmountCents({ total_cents: 52000 })).toBe(52000);
  });
});

describe('refundCheck', () => {
  const order = { total_cents: 52000, refunded_cents: 0 };
  test.each(['520.00', '520', '$520.00', ' $520 '])('typing the amount "%s" with a reason passes', (typed) => {
    expect(refundCheck({ typed, reason: 'Moving interstate' }, order)).toEqual({ ok: true, problem: '' });
  });
  test('a different amount is refused', () => {
    expect(refundCheck({ typed: '52.00', reason: 'x' }, order))
      .toEqual({ ok: false, problem: 'Type the refund amount, 520.00, to confirm.' });
  });
  test('nothing typed yet is refused', () => {
    expect(refundCheck({ typed: '', reason: 'x' }, order).ok).toBe(false);
  });
  test('a reason is required', () => {
    expect(refundCheck({ typed: '520.00', reason: '   ' }, order))
      .toEqual({ ok: false, problem: 'Say why you are refunding (it goes in the audit log).' });
  });
});

describe('refundResultText', () => {
  test('a new refund', () => {
    expect(refundResultText({ email: 'parent@example.com' }, {
      already_refunded: false, refund: { amount_cents: 52000, status: 'succeeded' },
    })).toEqual({ tone: 'ok', text: 'Refunded $520.00 to parent@example.com through Stripe.' });
  });
  test('a pending card refund says it settles later', () => {
    expect(refundResultText({ email: 'parent@example.com' }, {
      already_refunded: false, refund: { amount_cents: 52000, status: 'pending' },
    })).toEqual({
      tone: 'ok',
      text: 'Refunded $520.00 to parent@example.com through Stripe (pending — the bank settles it in a few days).',
    });
  });
  test('already refunded: nothing more went to Stripe', () => {
    expect(refundResultText({ email: 'parent@example.com' }, { already_refunded: true, refund: null }))
      .toEqual({ tone: 'info', text: 'This order was already refunded. Nothing more was sent to Stripe.' });
  });
});

describe('clubworxWithdrawLines', () => {
  test('one line per child and class', () => {
    expect(clubworxWithdrawLines({
      clubworx_withdraw: [
        { child_name: 'Ava Smith', class_name: 'Youth Squad', contact_key: 'ck_ava' },
        { child_name: 'Ben Smith', class_name: 'Kids Club', contact_key: null },
      ],
    })).toEqual(['Ava Smith — Youth Squad', 'Ben Smith — Kids Club']);
  });
  test('none when nothing was refunded this time', () => {
    expect(clubworxWithdrawLines({ clubworx_withdraw: [] })).toEqual([]);
    expect(clubworxWithdrawLines(null)).toEqual([]);
  });
});

describe('splitOrders (vouchers#178)', () => {
  const orders = [
    { id: 1, status: 'paid' }, { id: 2, status: 'expired' }, { id: 3, status: 'held' },
    { id: 4, status: 'released' }, { id: 5, status: 'refunded' },
  ];

  test('unfinished checkouts (expired or released) go behind the toggle, the rest keep their order', () => {
    const { shown, unfinished } = splitOrders(orders);
    expect(shown.map((o) => o.id)).toEqual([1, 3, 5]);
    expect(unfinished.map((o) => o.id)).toEqual([2, 4]);
  });

  test('a search shows every match: nothing is hidden', () => {
    const { shown, unfinished } = splitOrders(orders, { query: 'smith' });
    expect(shown).toHaveLength(5);
    expect(unfinished).toEqual([]);
  });
});

describe('openingStatus — opens on Needs attention, then Paid (vouchers#186)', () => {
  test('Needs attention while any family needs it', () => {
    expect(openingStatus({ needs_follow_up: 2, paid: 40 })).toBe('needs_follow_up');
  });
  test('Paid when nobody needs attention', () => {
    expect(openingStatus({ needs_follow_up: 0, paid: 40 })).toBe('paid');
    expect(openingStatus(undefined)).toBe('paid');
  });
});

describe('childRows — one row per child (vouchers#186)', () => {
  const tue = { weekday: 'Tuesday', start_time: '16:00' };
  const fri = { weekday: 'Friday', start_time: '17:00' };
  const sat = { weekday: 'Saturday', start_time: '09:00' };
  const smith = {
    id: 'o1', email: 'pat@example.com', status: 'paid', confirmation_failed: false,
    enrolments: [
      { id: 'e1', child_index: 0, child_name: 'Ava Smith', kind: 'primary', class_name: 'Stone Monkeys', sessions: [tue], price_cents: 42000, status: 'fulfilled' },
      { id: 'e2', child_index: 1, child_name: 'Ben Smith', kind: 'primary', class_name: 'Wombats', sessions: [sat], price_cents: 30000, status: 'needs_follow_up', waiver_outstanding: true },
      { id: 'e3', child_index: 0, child_name: 'Ava Smith', kind: 'second', class_name: 'Team Development', sessions: [fri], price_cents: 20000, status: 'fulfilled' },
    ],
  };
  const jones = {
    id: 'o2', email: 'sam@example.com', status: 'held',
    enrolments: [
      { id: 'e4', child_index: 0, child_name: 'Cy Jones', kind: 'primary', class_name: 'Team', sessions: [tue, fri], price_cents: 50000, status: 'held' },
    ],
  };

  test('orders become one row per child, in order then child order, each carrying its lines and family', () => {
    const rows = childRows([smith, jones]);
    expect(rows.map((r) => [r.key, r.child_name, r.email])).toEqual([
      ['o1:0', 'Ava Smith', 'pat@example.com'],
      ['o1:1', 'Ben Smith', 'pat@example.com'],
      ['o2:0', 'Cy Jones', 'sam@example.com'],
    ]);
    expect(rows[0].order).toBe(smith);
    expect(rows[0].lines.map((e) => e.id)).toEqual(['e1', 'e3']);
  });

  test('option and day: each line\'s option with its days; price is the child\'s lines together', () => {
    const [ava, ben, cy] = childRows([smith, jones]);
    expect(ava.option).toBe('Stone Monkeys · Tue 4:00 pm + Team Development · Fri 5:00 pm');
    expect(ava.price_cents).toBe(62000);
    expect(ben.option).toBe('Wombats · Sat 9:00 am');
    expect(cy.option).toBe('Team · Tue 4:00 pm, Fri 5:00 pm');
  });

  test('the status is the child\'s most urgent line', () => {
    const [ava, ben, cy] = childRows([smith, jones]);
    expect(ava.status).toBe('fulfilled');
    expect(ben.status).toBe('needs_follow_up');
    expect(cy.status).toBe('held');
    const mixed = { id: 'o3', email: 'x@example.com', enrolments: [
      { id: 'a', child_index: 0, child_name: 'Dee', kind: 'primary', class_name: 'Punks', sessions: [], price_cents: 1, status: 'refunded' },
      { id: 'b', child_index: 0, child_name: 'Dee', kind: 'second', class_name: 'Punks', sessions: [], price_cents: 1, status: 'paid' },
    ] };
    expect(childRows([mixed])[0].status).toBe('paid');
  });

  test('the family\'s other children are attached, without the child itself', () => {
    const [ava, ben, cy] = childRows([smith, jones]);
    expect(ava.others).toEqual([{ key: 'o1:1', child_name: 'Ben Smith', option: 'Wombats · Sat 9:00 am', status: 'needs_follow_up', in_view: true }]);
    expect(ben.others.map((o) => o.child_name)).toEqual(['Ava Smith']);
    expect(cy.others).toEqual([]);
  });

  test('flags a child row for a waiver, a new contact or an invitation on any of its lines', () => {
    const [ava, ben] = childRows([smith, jones]);
    expect(ben.waiver_outstanding).toBe(true);
    expect(ava.waiver_outstanding).toBe(false);
    expect(ava.needs_review).toBe(false);
    const invited = { ...jones, enrolments: [{ ...jones.enrolments[0], invitation_acknowledged: true, needs_review: true }] };
    const [cy] = childRows([invited]);
    expect(cy.invitation_acknowledged).toBe(true);
    expect(cy.needs_review).toBe(true);
  });

  test('the other children come from the whole family the Worker sends, not only this view (vouchers#179)', () => {
    // Under Needs attention only Ben's line is listed; Ava (booked) and Cleo (held) are not.
    const view = {
      ...smith,
      enrolments: [smith.enrolments[1]],
      family: [
        { child_index: 0, child_name: 'Ava Smith', kind: 'primary', class_name: 'Stone Monkeys', sessions: [tue], status: 'fulfilled' },
        { child_index: 1, child_name: 'Ben Smith', kind: 'primary', class_name: 'Wombats', sessions: [sat], status: 'needs_follow_up' },
        { child_index: 0, child_name: 'Ava Smith', kind: 'second', class_name: 'Team Development', sessions: [fri], status: 'fulfilled' },
        { child_index: 2, child_name: 'Cleo Smith', kind: 'primary', class_name: 'Punks', sessions: [sat], status: 'held' },
      ],
    };
    const rows = childRows([view]);
    expect(rows.map((r) => r.child_name)).toEqual(['Ben Smith']);
    expect(rows[0].others).toEqual([
      { key: 'o1:0', child_name: 'Ava Smith', option: 'Stone Monkeys · Tue 4:00 pm + Team Development · Fri 5:00 pm', status: 'fulfilled', in_view: false },
      { key: 'o1:2', child_name: 'Cleo Smith', option: 'Punks · Sat 9:00 am', status: 'held', in_view: false },
    ]);
  });

  test('a line without a child index groups by name; no orders, no rows', () => {
    const old = { id: 'o9', email: 'z@example.com', enrolments: [
      { id: 'a', child_name: 'Eve', kind: 'primary', class_name: 'Wombats', sessions: [], price_cents: 1, status: 'paid' },
      { id: 'b', child_name: 'Eve', kind: 'second', class_name: 'Wombats', sessions: [], price_cents: 1, status: 'paid' },
    ] };
    expect(childRows([old]).map((r) => [r.key, r.lines.length, r.option])).toEqual([['o9:Eve', 2, 'Wombats + Wombats']]);
    expect(childRows(null)).toEqual([]);
  });
});
