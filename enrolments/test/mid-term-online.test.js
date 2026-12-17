import { describe, expect, test } from 'vitest';
import { blankForm, termToForm, formToPayload } from '../settings-logic.js';

// The "Mid-term enrolment online" tick and the price note beside it
// (vouchers#159). The Worker owns the price rule and its note
// (payments-worker src/enrolment-price.js, served once with the term list);
// the page only shows it, so the two cannot drift.

const savedTerm = (over = {}) => ({
  id: 't1',
  name: 'Term 1 2027',
  term_starts_on: '2027-02-02',
  term_ends_on: '2027-04-09',
  priority_opens_at: '2027-01-12T08:00',
  public_opens_at: '2027-01-19T08:00',
  enrolment_closes_at: '2027-02-09T21:00',
  hold_minutes: 30,
  waiver_url: 'https://urbanjungleirc.com/waiver',
  classes: [],
  ...over,
});

describe('the mid-term tick', () => {
  test('is off for a new term', () => {
    expect(blankForm().mid_term_online).toBe(false);
    expect(formToPayload({ ...blankForm(), ...termToForm(savedTerm()), mid_term_online: false }).payload.mid_term_online).toBe(false);
  });

  test('loads from the saved term and is sent back as true or false', () => {
    const form = termToForm(savedTerm({ mid_term_online: true }));
    expect(form.mid_term_online).toBe(true);
    expect(formToPayload(form).payload.mid_term_online).toBe(true);
  });

  test('a term from a Worker that does not send it yet loads off', () => {
    expect(termToForm(savedTerm()).mid_term_online).toBe(false);
  });
});
