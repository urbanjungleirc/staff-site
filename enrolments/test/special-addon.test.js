import { describe, expect, test } from 'vitest';
import {
  termToForm,
  copyToForm,
  formToPayload,
  setSoldAs,
  newAddon,
  showsSpecialAddon,
  addSpecialAddon,
  removeSpecialAddon,
} from '../settings-logic.js';

// AT MOST ONE SPECIAL ADD-ON PER OPTION (vouchers#185): a one-day card has one
// "Special add-on" section — name, price, Invitation only, the Clubworx class
// and the day(s) it books. A fixed-pair card has none. The Worker body keeps
// `addons` as a list of none or one.

const PG_TEAM = 'Punks in the Gym & Team';
const TEAM_DEV = {
  display_name: 'Team Development', class_name: PG_TEAM, weekdays: ['Friday'],
  price_cents: 18000, invitation_only: true, non_refundable_fee_cents: 5000,
};

const TERM = {
  id: 't1', name: 'Term 2 2027', term_starts_on: '2027-05-28', term_ends_on: '2027-08-06',
  priority_opens_at: '2027-05-12T08:00', public_opens_at: '2027-05-19T08:00', enrolment_closes_at: '2027-06-09T21:00',
  hold_minutes: 30, waiver_url: 'https://urbanjungleirc.com/waiver', plan_one: null, plan_two: null,
  classes: [{
    id: 'o1', class_name: 'Stone Monkeys', display_name: 'Stone Monkeys', term_price_cents: 39500, two_session: false,
    another_day_price_cents: 10000,
    pairs: [], addons: [{ id: 'a1', ...TEAM_DEV }],
  }],
};

describe('the special add-on of a one-day card', () => {
  test('round trip: the one add-on, its id kept, goes back as a list of one', () => {
    const form = termToForm(TERM);
    expect(form.classes[0].addons).toHaveLength(1);
    const { payload, errors } = formToPayload(form);
    expect(errors).toEqual([]);
    expect(payload.classes[0].addons).toEqual([{ id: 'a1', ...TEAM_DEV }]);
  });

  test('a card with no special add-on sends none', () => {
    const form = termToForm({ ...TERM, classes: [{ ...TERM.classes[0], addons: [] }] });
    expect(formToPayload(form).payload.classes[0].addons).toEqual([]);
  });

  test('adding gives the card one blank add-on, and adding again keeps that one', () => {
    const form = termToForm({ ...TERM, classes: [{ ...TERM.classes[0], addons: [] }] });
    const blank = form.classes[0];
    const card = addSpecialAddon(blank);
    expect(blank.addons).toEqual([]);
    expect(card.addons).toHaveLength(1);
    expect(card.addons[0]).toMatchObject({ id: null, display_name: '', class_name: '', weekdays: [], fee: '' });
    card.addons[0].display_name = 'Team Development';
    expect(addSpecialAddon(card).addons.map((a) => a.display_name)).toEqual(['Team Development']);
  });

  test('removing it leaves the card with none', () => {
    const form = termToForm(TERM);
    const had = form.classes[0];
    form.classes[0] = removeSpecialAddon(had);
    expect(formToPayload(form).payload.classes[0].addons).toEqual([]);
    expect(had.addons).toHaveLength(1);
  });

  test('the section shows on a one-day card and is hidden on a fixed-pair card, which sends no add-on', () => {
    const form = termToForm(TERM);
    expect(showsSpecialAddon(form.classes[0])).toBe(true);
    form.classes[0] = setSoldAs(form.classes[0], 'fixed_pair');
    const card = form.classes[0];
    expect(showsSpecialAddon(card)).toBe(false);
    card.pairs = [{ id: null, key: 'k',
      main: { class_name: PG_TEAM, weekday: 'Monday', start_time: '17:00', location_name: null },
      partner: { class_name: PG_TEAM, weekday: 'Wednesday', start_time: '17:00', location_name: null } }];
    expect(formToPayload(form).payload.classes[0].addons).toEqual([]);
    expect(showsSpecialAddon(setSoldAs(card, 'one_day'))).toBe(true);
  });

  test('an add-on with no class or no day is refused, in words', () => {
    const noClass = termToForm(TERM);
    noClass.classes[0].addons[0].class_name = '';
    expect(formToPayload(noClass).errors).toEqual(['Stone Monkeys: Team Development — choose the Clubworx class it books.']);

    const noDay = termToForm(TERM);
    noDay.classes[0].addons[0].weekdays = [];
    expect(formToPayload(noDay).errors).toEqual(['Stone Monkeys: Team Development — choose the session it books.']);
  });

  test('a second add-on on one card is refused, in words', () => {
    const form = termToForm(TERM);
    form.classes[0].addons.push({ ...newAddon(), display_name: 'Comp Prep', class_name: PG_TEAM, weekdays: ['Friday'], price: '100' });
    expect(formToPayload(form).errors).toEqual(['Stone Monkeys: a card takes one special add-on — remove the others.']);
  });

  test('copy-from-last-term carries it: Stone Monkeys\' Team Development on the Friday of "Punks in the Gym & Team"', () => {
    const { id: _t, ...copiedTerm } = TERM;
    const copy = {
      ...copiedTerm,
      from: { id: 't1', name: 'Term 2 2027' },
      classes: [{ ...TERM.classes[0], id: undefined, addons: [{ ...TEAM_DEV }] }],
    };
    const form = copyToForm(copy);
    expect(form.classes[0].addons).toHaveLength(1);
    expect(form.classes[0].addons[0].id).toBeNull();
    expect(form.classes[0].addons[0]).toMatchObject({
      display_name: 'Team Development', class_name: PG_TEAM, weekdays: ['Friday'], price: '180.00', invitation_only: true,
    });
    expect(showsSpecialAddon(form.classes[0])).toBe(true);
    // Dates are blank on a copy; once set, the add-on saves as a new one (no id).
    const dated = { ...form, ...termToForm(TERM), id: null, classes: form.classes };
    const { payload, errors } = formToPayload(dated);
    expect(errors).toEqual([]);
    expect(payload.classes[0].addons).toEqual([TEAM_DEV]);
  });
});
