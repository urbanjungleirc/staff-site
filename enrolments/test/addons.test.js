import { describe, expect, test } from 'vitest';
import {
  blankForm,
  termToForm,
  formToPayload,
  toggleChosenClass,
  newAddon,
  addonProblem,
  addonWeekdays,
  lateStartWarning,
} from '../settings-logic.js';

// ADD-ONS (vouchers#172): an optional second weekly session on a one-day
// option. The term has one "another day of the same class" price for every
// one-day option; an option may also list named add-ons, each pointing at a
// Clubworx class and weekdays with its own price, invitation-only toggle and
// non-refundable fee — Team Development on Stone Monkeys, on the Friday Punks session.

const PUNKS = 'Punks in the Gym';
const TEAM_DEV = {
  id: 'a1', display_name: 'Team Development', class_name: PUNKS, weekdays: ['Friday'],
  price_cents: 18000, invitation_only: true, non_refundable_fee_cents: 5000,
};

// The term's session groups (saved_classes / the Clubworx read).
const CLASSES = [
  { name: 'Stone Monkeys', sessions: [
    { weekday: 'Tuesday', start_time: '16:00', location_name: 'Main', dates: 10, first_date: '2027-06-01' },
  ] },
  { name: PUNKS, sessions: [
    { weekday: 'Monday', start_time: '17:00', location_name: 'Squad Space', dates: 9, first_date: '2027-06-07' },
    { weekday: 'Friday', start_time: '17:00', location_name: 'Squad Space', dates: 10, first_date: '2027-05-28' },
  ] },
];

const TERM = {
  id: 't1', name: 'Term 2 2027', term_starts_on: '2027-05-28', term_ends_on: '2027-08-06',
  priority_opens_at: '2027-05-12T08:00', public_opens_at: '2027-05-19T08:00', enrolment_closes_at: '2027-06-09T21:00',
  hold_minutes: 30, waiver_url: 'https://urbanjungleirc.com/waiver', plan_one: null, plan_two: null,
  another_day_price_cents: 10000,
  classes: [{
    id: 'o1', class_name: 'Stone Monkeys', display_name: 'Stone Monkeys', term_price_cents: 39500, two_session: false,
    pairs: [], addons: [{ ...TEAM_DEV }],
  }],
};

describe('add-ons on the form', () => {
  test('the term-wide "another day" price and an option\'s named add-ons survive the round trip, ids kept', () => {
    const form = termToForm(TERM);
    expect(form.another_day_price).toBe('100.00');
    expect(form.classes[0].addons).toEqual([{
      id: 'a1', key: 'a1', display_name: 'Team Development', class_name: PUNKS, weekdays: ['Friday'],
      price: '180.00', invitation_only: true, fee: '50.00',
    }]);
    const { payload, errors } = formToPayload(form);
    expect(errors).toEqual([]);
    expect(payload.another_day_price_cents).toBe(10000);
    expect(payload.classes[0].addons).toEqual([TEAM_DEV]);
    expect(payload.classes[0]).not.toHaveProperty('second_session_price_cents');
    expect(payload.classes[0]).not.toHaveProperty('second_session_classes');
  });

  test('no "another day" price is sent as none; a new term starts without one', () => {
    expect(blankForm().another_day_price).toBe('');
    const form = termToForm({ ...TERM, another_day_price_cents: null });
    expect(form.another_day_price).toBe('');
    expect(formToPayload(form).payload.another_day_price_cents).toBeNull();
  });

  test('a new option has no add-ons; a new add-on starts blank with the $50 fee', () => {
    expect(toggleChosenClass([], 'Wombats')[0].addons).toEqual([]);
    expect(newAddon()).toMatchObject({
      id: null, display_name: '', class_name: '', weekdays: [], price: '', invitation_only: false, fee: '50.00',
    });
    expect(newAddon().key).not.toBe(newAddon().key);
  });

  test('a two-day option sends no add-ons', () => {
    const form = termToForm(TERM);
    form.classes[0].two_session = true;
    form.classes[0].pairs = [{ id: null, key: 'k', main: { class_name: PUNKS, weekday: 'Monday', start_time: '17:00', location_name: null },
      partner: { class_name: PUNKS, weekday: 'Friday', start_time: '17:00', location_name: null } }];
    expect(formToPayload(form).payload.classes[0].addons).toEqual([]);
  });

  test('names what is wrong with an add-on, in words', () => {
    const form = termToForm(TERM);
    form.another_day_price = 'a lot';
    form.classes[0].addons = [
      { ...newAddon(), class_name: PUNKS, weekdays: ['Friday'], price: '100' },
      { ...newAddon(), display_name: 'Extra', weekdays: ['Friday'], price: '100' },
      { ...newAddon(), display_name: 'Extra two', class_name: PUNKS, price: '100' },
      { ...newAddon(), display_name: 'Extra three', class_name: PUNKS, weekdays: ['Friday'], price: 'free', fee: 'none' },
    ];
    expect(formToPayload(form).errors).toEqual([
      'The "another day" price is not an amount in dollars.',
      'Stone Monkeys: give each add-on a name.',
      'Stone Monkeys: Extra — choose the Clubworx class it books.',
      'Stone Monkeys: Extra two — tick at least one weekday.',
      'Stone Monkeys: Extra three — enter its price in dollars.',
      'Stone Monkeys: Extra three — the non-refundable fee is not an amount in dollars.',
    ]);
  });

  test('two add-ons of one option cannot share a name', () => {
    const form = termToForm(TERM);
    form.classes[0].addons.push({ ...form.classes[0].addons[0], id: null, key: 'k2', display_name: 'team development' });
    expect(formToPayload(form).errors).toEqual(['Stone Monkeys: "team development" is the name of two add-ons — give each its own name.']);
  });
});

describe('an add-on against the sessions read for the term', () => {
  test('its weekday choices are the days its class runs, Monday first', () => {
    expect(addonWeekdays(PUNKS, CLASSES)).toEqual(['Monday', 'Friday']);
    expect(addonWeekdays('Nobody', CLASSES)).toEqual([]);
  });

  test('fine when its class runs on one of its weekdays', () => {
    expect(addonProblem(TEAM_DEV, CLASSES)).toBeNull();
  });

  test('flagged when its class has no sessions on its weekdays (the Worker refuses the save)', () => {
    expect(addonProblem({ ...TEAM_DEV, weekdays: ['Wednesday', 'Thursday'] }, CLASSES))
      .toBe(`${PUNKS} has no sessions on Wednesday or Thursday in the sessions read for this term — choose other days.`);
    expect(addonProblem({ ...TEAM_DEV, class_name: 'Nobody' }, CLASSES))
      .toBe('Nobody has no sessions on Friday in the sessions read for this term — choose other days.');
  });

  test('not checked before sessions are read; a missing class or day is asked for', () => {
    expect(addonProblem({ ...TEAM_DEV, weekdays: ['Sunday'] }, [])).toBeNull();
    expect(addonProblem({ ...TEAM_DEV, class_name: '' }, CLASSES)).toBe('Choose the Clubworx class it books.');
    expect(addonProblem({ ...TEAM_DEV, weekdays: [] }, CLASSES)).toBe('Tick at least one weekday.');
  });

  test('the late-start warning counts an add-on\'s sessions on its weekdays', () => {
    const form = { ...termToForm(TERM), plans_start_on: '2027-06-01' };
    // Team Development's Friday 28 May is before the plans start; Punks' Monday is not an add-on day.
    expect(lateStartWarning(form, CLASSES)).toMatch(/\(Fri 28 May\)/);
    form.classes[0].addons[0].weekdays = ['Monday'];
    expect(lateStartWarning(form, CLASSES)).toBeNull();
  });
});
