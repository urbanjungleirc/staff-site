import { describe, expect, test } from 'vitest';
import {
  FILTERS,
  listPath,
  money,
  sessionsText,
  perthDateTime,
  enrolmentBadge,
  orderBadge,
  attentionNotes,
  canRetry,
  canResendConfirmation,
  csvFilename,
  retryResultText,
  reviewReasonText,
} from '../dashboard-logic.js';

// The enrolments dashboard (enrolments/index.html) shows the Worker's view of a
// term. The shapes below are the Worker's answers as
// payments-worker/test/enrolment-dashboard.test.js pins them.

const TERM = '00000000-0000-4000-8000-000000000001';

describe('FILTERS', () => {
  test('the spec\'s five plus all, in the order staff work through them', () => {
    expect(FILTERS.map((f) => f.key)).toEqual([
      'all', 'needs_follow_up', 'needs_review', 'waiver_outstanding', 'held', 'paid', 'refunded',
    ]);
    expect(FILTERS.find((f) => f.key === 'needs_follow_up').label).toBe('Needs follow-up');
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
    ['expired', 'Hold expired', 'muted'],
    ['released', 'Hold refused', 'muted'],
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
      text: 'Ava Smith · Stone Team: Fri 12 Feb 5:00 pm: Class is full. The frontdesk email about it also failed, so nobody has been told yet.',
    }]);
  });

  test('a follow-up whose frontdesk email went', () => {
    const notes = attentionNotes(order({
      enrolments: [{
        child_name: 'Ava Smith', class_name: 'Stone Team', status: 'needs_follow_up',
        last_error: 'Class is full', follow_up_email_failed: false,
      }],
    }));
    expect(notes).toEqual([{ tone: 'warn', text: 'Ava Smith · Stone Team: Class is full. Frontdesk was emailed the steps.' }]);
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
