import { describe, expect, test } from 'vitest';
import {
  canRefundLine,
  lineRefundCheck,
  lineRefundSummary,
  lineRefundResultText,
  clubworxWithdrawLines,
} from '../dashboard-logic.js';

// Refund one child's line, keeping its non-refundable fee (vouchers#174). The
// Worker answers GET /v1/staff/enrolments/enrolments/:id/refund with a preview
// and POST with { refunded, already_refunded, refund: { id, amount_cents,
// fee_kept_cents, status }, enrolment, order, clubworx_withdraw } —
// payments-worker/test/enrolment-line-refund.test.js pins both.

const ADMIN = { can_refund: true };
const ORDER = { id: 'o1', email: 'parent@example.com', status: 'paid', stripe_payment_intent: 'pi_123' };
const AVA = { id: 'e1', child_name: 'Ava Smith', class_name: 'Punks in the Gym & Team', status: 'fulfilled' };
const PREVIEW = {
  enrolment_id: 'e1', child_name: 'Ava Smith', option_name: 'Team',
  price_cents: 53000, fee_cents: 5000, amount_cents: 48000, refundable: true, already_refunded: false,
};

describe('canRefundLine', () => {
  test.each(['paid', 'fulfilled', 'needs_follow_up'])('shown to an admin on a %s line of a paid order', (status) => {
    expect(canRefundLine({ ...AVA, status }, ORDER, ADMIN)).toBe(true);
  });
  test('hidden from everyone else, and when /v1/staff/me failed', () => {
    expect(canRefundLine(AVA, ORDER, { can_refund: false })).toBe(false);
    expect(canRefundLine(AVA, ORDER, null)).toBe(false);
  });
  test.each(['held', 'released', 'refunded'])('hidden on a %s line', (status) => {
    expect(canRefundLine({ ...AVA, status }, ORDER, ADMIN)).toBe(false);
  });
  test('hidden when the order is not paid or has no Stripe payment', () => {
    expect(canRefundLine(AVA, { ...ORDER, status: 'refunded' }, ADMIN)).toBe(false);
    expect(canRefundLine(AVA, { ...ORDER, stripe_payment_intent: null }, ADMIN)).toBe(false);
  });
});

describe('lineRefundSummary', () => {
  test('says what goes back and what is kept, before confirming', () => {
    expect(lineRefundSummary(PREVIEW, ORDER))
      .toBe('Refund $480.00 to parent@example.com for Ava Smith (Team, $530.00 less the $50.00 non-refundable fee) through Stripe.');
  });
  test('a child\'s line with an add-on shows the whole line\'s total and names the add-on', () => {
    const preview = {
      ...PREVIEW, child_name: 'Ben Smith', option_name: 'Punks', price_cents: 57500, amount_cents: 52500,
      addons: [{ enrolment_id: 'e2', name: 'Team Development', price_cents: 18000 }],
    };
    expect(lineRefundSummary(preview, ORDER))
      .toBe('Refund $525.00 to parent@example.com for Ben Smith (Punks with Team Development, $575.00 less the $50.00 non-refundable fee) through Stripe.');
  });
  test('a line cheaper than its fee refunds nothing', () => {
    expect(lineRefundSummary({ ...PREVIEW, price_cents: 3000, fee_cents: 3000, amount_cents: 0 }, ORDER))
      .toBe('Nothing to refund for Ava Smith: the $30.00 non-refundable fee covers the whole price. The line is only marked refunded.');
  });
});

describe('lineRefundCheck', () => {
  test.each(['480', '480.00', '$480.00'])('accepts the exact amount typed as %s with a reason', (typed) => {
    expect(lineRefundCheck({ typed, reason: 'Not invited to Team' }, PREVIEW)).toEqual({ ok: true, problem: '' });
  });
  test('asks for the amount', () => {
    expect(lineRefundCheck({ typed: '530.00', reason: 'x' }, PREVIEW))
      .toEqual({ ok: false, problem: 'Type the refund amount, 480.00, to confirm.' });
  });
  test('asks for a reason', () => {
    expect(lineRefundCheck({ typed: '480.00', reason: '  ' }, PREVIEW))
      .toEqual({ ok: false, problem: 'Say why you are refunding (it goes in the audit log).' });
  });
  test('not before the preview has loaded', () => {
    expect(lineRefundCheck({ typed: '0', reason: 'x' }, null).ok).toBe(false);
  });
});

describe('lineRefundResultText', () => {
  test('a new refund names the child and the fee kept', () => {
    expect(lineRefundResultText(AVA, ORDER, {
      already_refunded: false, refund: { id: 're_1', amount_cents: 48000, fee_kept_cents: 5000, status: 'succeeded' },
    })).toEqual({ tone: 'ok', text: 'Refunded $480.00 to parent@example.com for Ava Smith through Stripe ($50.00 fee kept).' });
  });
  test('pending says it settles later', () => {
    expect(lineRefundResultText(AVA, ORDER, {
      already_refunded: false, refund: { id: 're_1', amount_cents: 48000, fee_kept_cents: 5000, status: 'pending' },
    }).text).toBe('Refunded $480.00 to parent@example.com for Ava Smith through Stripe ($50.00 fee kept) (pending — the bank settles it in a few days).');
  });
  test('nothing sent to Stripe for a zero amount', () => {
    expect(lineRefundResultText(AVA, ORDER, {
      already_refunded: false, refund: { id: null, amount_cents: 0, fee_kept_cents: 3000, status: null },
    })).toEqual({ tone: 'ok', text: 'Ava Smith is marked refunded. Nothing went to Stripe: the $30.00 fee covers the whole price.' });
  });
  test('already refunded', () => {
    expect(lineRefundResultText(AVA, ORDER, { already_refunded: true, refund: null }))
      .toEqual({ tone: 'info', text: 'Ava Smith was already refunded. Nothing more was sent to Stripe.' });
  });
});

describe('clubworxWithdrawLines — a line refund lists its sessions', () => {
  test('child, class and the weekly sessions to cancel', () => {
    expect(clubworxWithdrawLines({
      clubworx_withdraw: [{
        child_name: 'Ava Smith', class_name: 'Punks in the Gym & Team', contact_key: 'ck_ava',
        sessions: [{ weekday: 'Monday', start_time: '17:00' }, { weekday: 'Wednesday', start_time: '17:00' }],
      }],
    })).toEqual(['Ava Smith — Punks in the Gym & Team (Mon 5:00 pm, Wed 5:00 pm)']);
  });
});
