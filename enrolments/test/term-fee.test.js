import { describe, expect, test } from 'vitest';
import {
  blankForm, termToForm, formToPayload, copyToForm, addCard, newAddon, inheritedFeeNote,
} from '../settings-logic.js';

// THE NON-REFUNDABLE FEE (vouchers#184): set once for the term at the top of
// the page ($50 on a new term). A card or its special add-on may override it
// under Advanced; an empty override means "use the term's" and is sent as null.

const PUNKS = 'Punks in the Gym';
const ADDON = (fee) => ({
  id: 'a1', display_name: 'Team Development', class_name: PUNKS, weekdays: ['Friday'],
  price_cents: 18000, invitation_only: true, non_refundable_fee_cents: fee,
});

// A saved term as the Worker answers it: a $60 term fee, one card with no
// override and an add-on overriding it, one card overriding it with $0.
const SAVED = {
  id: 't1',
  name: 'Term 1 2027',
  term_starts_on: '2027-02-02',
  term_ends_on: '2027-04-09',
  priority_opens_at: '2027-01-12T08:00',
  public_opens_at: '2027-01-19T08:00',
  enrolment_closes_at: '2027-02-09T21:00',
  hold_minutes: 30,
  waiver_url: 'https://urbanjungleirc.com/waiver',
  non_refundable_fee_cents: 6000,
  classes: [
    {
      id: 'c1', class_name: 'Stone Monkeys', term_price_cents: 25000, two_session: false,
      non_refundable_fee_cents: null, addons: [ADDON(4000)],
    },
    {
      id: 'c2', class_name: 'Wombats', term_price_cents: 22000, two_session: false,
      non_refundable_fee_cents: 0, addons: [ADDON(null)],
    },
  ],
};

describe('the term fee and the overrides in the form', () => {
  test('a new term starts with the $50 term fee; a new card and a new add-on start with no override', () => {
    expect(blankForm().fee).toBe('50.00');
    expect(addCard([]).at(-1).fee).toBe('');
    expect(newAddon().fee).toBe('');
  });

  test('a saved term fills the term fee; an empty override stays empty, a set one (even $0) is shown', () => {
    const form = termToForm(SAVED);
    expect(form.fee).toBe('60.00');
    expect(form.classes.map((c) => c.fee)).toEqual(['', '0.00']);
    expect(form.classes.map((c) => c.addons[0].fee)).toEqual(['40.00', '']);
  });

  test('round trip: the term fee is sent in cents, an empty override as null (inherit), a set one as cents', () => {
    const { payload, errors } = formToPayload(termToForm(SAVED));
    expect(errors).toEqual([]);
    expect(payload.non_refundable_fee_cents).toBe(6000);
    expect(payload.classes.map((c) => c.non_refundable_fee_cents)).toEqual([null, 0]);
    expect(payload.classes.map((c) => c.addons[0].non_refundable_fee_cents)).toEqual([4000, null]);
  });

  test('a term saved before the term fee existed shows $50', () => {
    const { non_refundable_fee_cents: _gone, ...old } = SAVED;
    expect(termToForm(old).fee).toBe('50.00');
  });

  test.each([
    ['blank', ''],
    ['not dollars', 'fifty'],
  ])('a term fee that is %s is named as a problem', (_label, text) => {
    const form = termToForm(SAVED);
    form.fee = text;
    const { payload, errors } = formToPayload(form);
    expect(payload).toBeNull();
    expect(errors).toContain('Enter the term\'s non-refundable fee in dollars, e.g. 50.');
  });

  test('an override that is not dollars is named as a problem', () => {
    const form = termToForm(SAVED);
    form.classes[0].fee = 'lots';
    form.classes[1].addons[0].fee = 'some';
    const { errors } = formToPayload(form);
    expect(errors).toContain('Stone Monkeys: the non-refundable fee is not an amount in dollars.');
    expect(errors).toContain('Wombats: Team Development — the non-refundable fee is not an amount in dollars.');
  });

  test('the note beside an empty override names the term\'s fee as typed', () => {
    const form = termToForm(SAVED);
    expect(inheritedFeeNote(form)).toBe('Leave empty to use the term’s fee ($60.00).');
    form.fee = 'fifty';
    expect(inheritedFeeNote(form)).toBe('Leave empty to use the term’s fee.');
  });
});

describe('copy-from-last-term carries the fee', () => {
  test('the term fee and every override, set or empty', () => {
    const form = copyToForm({
      from: { id: 't1', name: 'Term 1 2027' },
      non_refundable_fee_cents: 6000,
      classes: SAVED.classes.map(({ id: _id, ...c }) => ({ ...c, addons: c.addons.map(({ id: _a, ...a }) => a) })),
    });
    expect(form.fee).toBe('60.00');
    expect(form.classes.map((c) => c.fee)).toEqual(['', '0.00']);
    expect(form.classes.map((c) => c.addons[0].fee)).toEqual(['40.00', '']);
  });

  test('a copy without a term fee starts at $50', () => {
    expect(copyToForm({ from: { id: 't1', name: 'x' }, classes: [] }).fee).toBe('50.00');
  });
});
