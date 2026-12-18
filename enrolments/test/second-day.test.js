import { describe, expect, test } from 'vitest';
import {
  addCard,
  copyToForm,
  formToPayload,
  setAllowSecondDay,
  setSoldAs,
  secondDayPreview,
  termToForm,
} from '../settings-logic.js';

// SECOND DAY (vouchers#183): "another day of the same class" is priced on each
// one-day card. Its "Allow a second day" tick is off by default; ticking it
// shows the price, filled in from the other cards' price. Unticked, or sold as
// a fixed pair of days, the card sends no second-day price (none offered).

const TERM = {
  id: 't1', name: 'Term 2 2027', term_starts_on: '2027-05-28', term_ends_on: '2027-08-06',
  priority_opens_at: '2027-05-12T08:00', public_opens_at: '2027-05-19T08:00', enrolment_closes_at: '2027-06-09T21:00',
  hold_minutes: 30, waiver_url: 'https://urbanjungleirc.com/waiver', plan_one: null, plan_two: null,
  classes: [
    { id: 'o1', class_name: 'Wombats', display_name: 'Wombats', term_price_cents: 25000, two_session: false,
      another_day_price_cents: 10000, pairs: [], addons: [] },
    { id: 'o2', class_name: 'Stone Monkeys', display_name: 'Stone Monkeys', term_price_cents: 39500, two_session: false,
      another_day_price_cents: 12000, pairs: [], addons: [] },
    { id: 'o3', class_name: 'Punks in the Gym', display_name: 'Punks', term_price_cents: 39500, two_session: false,
      another_day_price_cents: null, pairs: [], addons: [] },
  ],
};

const prices = (payload) => payload.classes.map((c) => c.another_day_price_cents);

describe('the second-day price on each card', () => {
  test('round trip: each card keeps its own price, and a card without one stays unticked', () => {
    const form = termToForm(TERM);
    expect(form).not.toHaveProperty('another_day_price');
    expect(form.classes.map((c) => [c.allow_second_day, c.second_day_price]))
      .toEqual([[true, '100.00'], [true, '120.00'], [false, '']]);
    const { payload, errors } = formToPayload(form);
    expect(errors).toEqual([]);
    expect(payload).not.toHaveProperty('another_day_price_cents');
    expect(prices(payload)).toEqual([10000, 12000, null]);
  });

  test('a new card does not allow a second day', () => {
    const [card] = addCard([]);
    expect(card).toMatchObject({ allow_second_day: false, second_day_price: '' });
  });

  test('ticking "Allow a second day" fills the price in from the other cards', () => {
    const form = termToForm(TERM);
    const punks = form.classes[2];
    form.classes[2] = setAllowSecondDay(form.classes, punks, true);
    expect(form.classes[2]).toMatchObject({ allow_second_day: true, second_day_price: '100.00' });
    // A new card: the one passed in is left as it was.
    expect(punks.allow_second_day).toBe(false);
    expect(prices(formToPayload(form).payload)).toEqual([10000, 12000, 10000]);
  });

  test('a price already typed is kept; with no other card priced the price starts blank', () => {
    const form = termToForm(TERM);
    form.classes[2].second_day_price = '90';
    form.classes[2] = setAllowSecondDay(form.classes, form.classes[2], true);
    expect(form.classes[2].second_day_price).toBe('90');

    const cards = addCard([]);
    cards[0] = setAllowSecondDay(cards, cards[0], true);
    expect(cards[0]).toMatchObject({ allow_second_day: true, second_day_price: '' });
  });

  test('unticking sends no second-day price; ticking again brings the typed price back', () => {
    const form = termToForm(TERM);
    form.classes[1] = setAllowSecondDay(form.classes, form.classes[1], false);
    expect(prices(formToPayload(form).payload)).toEqual([10000, null, null]);
    form.classes[1] = setAllowSecondDay(form.classes, form.classes[1], true);
    expect(prices(formToPayload(form).payload)).toEqual([10000, 12000, null]);
  });

  test('a card sold as a fixed pair of days sends no second-day price', () => {
    const form = termToForm(TERM);
    const card = setSoldAs(form.classes[0], 'fixed_pair');
    form.classes[0] = card;
    card.pairs = [{ id: null, key: 'k',
      main: { class_name: 'Wombats', weekday: 'Tuesday', start_time: '16:00', location_name: null },
      partner: { class_name: 'Wombats', weekday: 'Thursday', start_time: '16:00', location_name: null } }];
    expect(formToPayload(form).payload.classes[0].another_day_price_cents).toBeNull();
  });

  test('a ticked card needs its price in dollars', () => {
    const form = termToForm(TERM);
    form.classes[0].second_day_price = 'a lot';
    form.classes[2].allow_second_day = true;
    expect(formToPayload(form).errors).toEqual([
      'Wombats: enter the second-day price in dollars.',
      'Punks: enter the second-day price in dollars.',
    ]);
  });

  test('copy-from-last-term carries each card\'s second-day price', () => {
    const copy = { from: { id: 't1', name: 'Term 2 2027' }, classes: TERM.classes.map(({ id, ...c }) => c) };
    const form = copyToForm(copy);
    expect(form.classes.map((c) => [c.allow_second_day, c.second_day_price]))
      .toEqual([[true, '100.00'], [true, '120.00'], [false, '']]);
  });
});

describe('secondDayPreview — what parents see, with this card\'s price (vouchers#179)', () => {
  test('whole dollars as the parent page shows them; cents when there are any', () => {
    expect(secondDayPreview({ second_day_price: '100' })).toBe('“Add a second day? +$100”');
    expect(secondDayPreview({ second_day_price: '95.50' })).toBe('“Add a second day? +$95.50”');
  });

  test('no price while the price is blank or not an amount', () => {
    expect(secondDayPreview({ second_day_price: '' })).toBe('“Add a second day?”');
    expect(secondDayPreview({ second_day_price: 'abc' })).toBe('“Add a second day?”');
  });
});
