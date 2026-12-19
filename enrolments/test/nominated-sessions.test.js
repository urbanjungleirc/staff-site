import { describe, expect, test } from 'vitest';
import {
  addCard,
  termToForm,
  copyToForm,
  removeNominatedSession,
  formToPayload,
  toggleNominatedSession,
  nominatedPickerGroups,
  nominatedSessionCards,
  ALL_LOCATIONS,
  noSessionsWarning,
} from '../settings-logic.js';

// vouchers#200 (spec #194): on a one-day card staff nominate the session groups
// it offers by clicking sessions in the picker — any Clubworx class's.

const PUNKS = 'Punks in the Gym & Team';
const PUNKS_ALT = 'Punks In The Gym';
const row = (class_name, weekday, start_time, location_name = 'Squad Space') => ({
  class_name, weekday, start_time, location_name,
});
const MON = row(PUNKS, 'Monday', '16:00');
const WED = row(PUNKS_ALT, 'Wednesday', '16:00');
const FRI = row(PUNKS, 'Friday', '19:00', 'Main Wall');

const blankCard = () => addCard([])[0];

describe('clicking a session in the picker', () => {
  test('adds it to the card, and the card takes its class when it has none', () => {
    const card = toggleNominatedSession(blankCard(), MON);
    expect(card.nominated_sessions).toEqual([MON]);
    expect(card.class_name).toBe(PUNKS);
  });

  test('adding another keeps the ones already nominated, from any class', () => {
    let card = toggleNominatedSession(blankCard(), MON);
    card = toggleNominatedSession(card, WED);
    card = toggleNominatedSession(card, FRI);
    expect(card.nominated_sessions).toEqual([MON, WED, FRI]);
    expect(card.class_name).toBe(PUNKS);
  });

  test('clicking a nominated session removes only it', () => {
    let card = toggleNominatedSession(blankCard(), MON);
    card = toggleNominatedSession(card, WED);
    card = toggleNominatedSession(card, FRI);
    card = toggleNominatedSession(card, { ...WED, key: 'from the picker', dates: 9 });
    expect(card.nominated_sessions).toEqual([MON, FRI]);
  });

  test('once the card has a class, picking or removing sessions never changes it', () => {
    let card = toggleNominatedSession(blankCard(), MON);
    card = toggleNominatedSession(card, WED);
    card = toggleNominatedSession(card, MON);
    expect(card.class_name).toBe(PUNKS);
    card = toggleNominatedSession(card, WED);
    expect(card.class_name).toBe(PUNKS);
    expect(toggleNominatedSession({ ...blankCard(), class_name: 'Adult Intro' }, WED).class_name).toBe('Adult Intro');
  });

  test('a picker row’s extra fields are not kept on the card', () => {
    const card = toggleNominatedSession(blankCard(), { ...MON, key: 'k', dates: 10, first_date: '2027-02-01' });
    expect(card.nominated_sessions).toEqual([MON]);
  });

  test('a new card starts with no list; clicking every pick off leaves an empty one', () => {
    expect(blankCard().nominated_sessions).toBeNull();
    expect(nominatedSessionCards(blankCard())).toEqual([]);
    const card = toggleNominatedSession(toggleNominatedSession(blankCard(), MON), MON);
    expect(card.nominated_sessions).toEqual([]);
  });
});

const CLASSES = [
  { name: PUNKS, sessions: [
    { weekday: 'Friday', start_time: '19:00', location_name: 'Main Wall', dates: 9 },
    { weekday: 'Monday', start_time: '16:00', location_name: 'Squad Space', dates: 10 },
  ] },
  { name: PUNKS_ALT, sessions: [
    { weekday: 'Wednesday', start_time: '16:00', location_name: 'Squad Space', dates: 10 },
  ] },
  { name: 'Adult Intro', sessions: [
    { weekday: 'Monday', start_time: '18:00', location_name: 'Main Wall', dates: 10 },
  ] },
];

const summary = (groups) => groups.map((g) => [g.weekday, g.sessions.map((s) => `${s.class_name} ${s.start_time}${s.nominated ? ' ✓' : ''}`)]);

describe('the session picker on a one-day card', () => {
  test('lists every class’s sessions by weekday, Monday first, the card’s nominated ones ticked', () => {
    let card = toggleNominatedSession(blankCard(), MON);
    card = toggleNominatedSession(card, WED);
    expect(summary(nominatedPickerGroups(CLASSES, card, ALL_LOCATIONS))).toEqual([
      ['Monday', [`${PUNKS} 16:00 ✓`, 'Adult Intro 18:00']],
      ['Wednesday', [`${PUNKS_ALT} 16:00 ✓`]],
      ['Friday', [`${PUNKS} 19:00`]],
    ]);
  });

  test('the Location filter narrows it', () => {
    const card = toggleNominatedSession(blankCard(), MON);
    expect(summary(nominatedPickerGroups(CLASSES, card, 'Main Wall'))).toEqual([
      ['Monday', ['Adult Intro 18:00']],
      ['Friday', [`${PUNKS} 19:00`]],
    ]);
  });

  test('each row reads with its class, time and location', () => {
    const [monday] = nominatedPickerGroups(CLASSES, blankCard(), ALL_LOCATIONS);
    expect(monday.sessions[0]).toMatchObject({ class_name: PUNKS, start_time: '16:00', location_name: 'Squad Space', nominated: false });
  });
});

// A saved term, as GET /v1/staff/enrolments/terms/:id answers it since vouchers#197.
const SAVED = {
  id: '00000000-0000-4000-8000-000000000001',
  name: 'Term 1 2027',
  term_starts_on: '2027-02-02',
  term_ends_on: '2027-04-09',
  priority_opens_at: '2027-01-12T08:00',
  public_opens_at: '2027-01-19T08:00',
  enrolment_closes_at: '2027-02-09T21:00',
  hold_minutes: 30,
  waiver_url: 'https://urbanjungleirc.com/waiver',
  non_refundable_fee_cents: 5000,
  classes: [
    {
      id: 'o1', display_name: 'Punks', sort_order: 0, class_name: PUNKS, location_name: null,
      term_price_cents: 39500, two_session: false, another_day_price_cents: null, pairs: [], addons: [],
      nominated_sessions: [FRI, MON],
    },
    {
      id: 'o2', display_name: 'Team', sort_order: 1, class_name: PUNKS, location_name: null,
      term_price_cents: 53000, two_session: true, another_day_price_cents: null, addons: [],
      pairs: [{ id: 'p1', main: { ...MON }, partner: { ...FRI } }],
      nominated_sessions: [],
    },
  ],
};

describe('saving and reading back the nominated sessions', () => {
  test('a saved term reads back with its nominated sessions ticked, in staff order', () => {
    const [punks] = termToForm(SAVED).classes;
    expect(punks.nominated_sessions).toEqual([FRI, MON]);
    const ticked = nominatedPickerGroups(CLASSES, punks, ALL_LOCATIONS)
      .flatMap((d) => d.sessions.filter((s) => s.nominated).map((s) => `${s.weekday} ${s.start_time}`));
    expect(ticked).toEqual(['Monday 16:00', 'Friday 19:00']);
  });

  test('a one-day card sends its nominated set, sessions from two differently spelled classes included', () => {
    const form = termToForm(SAVED);
    form.classes[0] = toggleNominatedSession(form.classes[0], { ...WED, key: 'k', nominated: false, dates: 10 });
    const [punks] = formToPayload(form).payload.classes;
    expect(punks.nominated_sessions).toEqual([FRI, MON, WED]);
    expect(punks.class_name).toBe(PUNKS);
  });

  test('the read-back round-trips to the same set', () => {
    expect(formToPayload(termToForm(SAVED)).payload.classes[0].nominated_sessions).toEqual([FRI, MON]);
  });

  test('a one-day card with every session clicked off cannot be saved: pick at least one session', () => {
    const form = termToForm(SAVED);
    form.classes[0] = toggleNominatedSession(toggleNominatedSession(form.classes[0], FRI), MON);
    expect(formToPayload(form).errors).toEqual(['Punks: pick at least one session.']);
  });

  test('a card read with no stored set (its parents see every session of its class) sends none, so the Worker keeps that', () => {
    const none = { ...SAVED, classes: [{ ...SAVED.classes[0], nominated_sessions: [] }] };
    const form = termToForm(none);
    expect(form.classes[0].nominated_sessions).toBeNull();
    const { payload, errors } = formToPayload(form);
    expect(errors).toEqual([]);
    expect(payload.classes[0]).not.toHaveProperty('nominated_sessions');
  });

  test('a two-day card sends no nominated sessions (it sells pairs)', () => {
    expect(formToPayload(termToForm(SAVED)).payload.classes[1]).not.toHaveProperty('nominated_sessions');
  });

  test('a card read without a set (an older read) sends none, so the Worker keeps its class’s sessions', () => {
    const older = { ...SAVED, classes: SAVED.classes.map(({ nominated_sessions: _n, ...c }) => c) };
    expect(formToPayload(termToForm(older)).payload.classes[0]).not.toHaveProperty('nominated_sessions');
  });

  // Jiri, 19 Dec 2026: the old term's sessions are the wrong ones for a new term.
  test('"New term" from another term copies the cards without their sessions or pairs', () => {
    const { id: _id, ...copy } = SAVED;
    const form = copyToForm({ ...copy, classes: copy.classes.map(({ id: _o, ...c }) => c) });
    expect(form.classes[0].nominated_sessions).toEqual([]);
    expect(form.classes[1].pairs).toEqual([]);
    expect(form.classes[0].display_name).toBe(SAVED.classes[0].display_name);
  });

  test('a session no longer in the picker can still be taken off the card', () => {
    const card = { ...blankCard(), nominated_sessions: [FRI, MON] };
    const key = nominatedSessionCards(card)[0].key;
    expect(removeNominatedSession(card, key).nominated_sessions).toEqual([MON]);
  });
});

describe('the card’s nominated sessions, listed under the picker', () => {
  test('as mini-cards in staff order, each naming its class', () => {
    let card = toggleNominatedSession(blankCard(), FRI);
    card = toggleNominatedSession(card, WED);
    expect(nominatedSessionCards(card)).toEqual([
      { key: `${PUNKS}|Friday|19:00|Main Wall`, day: 'Fri', time: '7:00 pm', location: 'Main Wall', class_name: PUNKS },
      { key: `${PUNKS_ALT}|Wednesday|16:00|Squad Space`, day: 'Wed', time: '4:00 pm', location: 'Squad Space', class_name: PUNKS_ALT },
    ]);
  });

  test('none for a card read without a set', () => {
    expect(nominatedSessionCards({ nominated_sessions: null })).toEqual([]);
  });
});

describe('a one-day card’s no-sessions warning follows its picked sessions (vouchers#200)', () => {
  const TUE = row(PUNKS, 'Tuesday', '10:00');

  test('silent when every picked session runs this term, whatever the card’s starting class', () => {
    let card = toggleNominatedSession({ ...blankCard(), class_name: 'Gone from Clubworx' }, MON);
    card = toggleNominatedSession(card, WED);
    expect(noSessionsWarning(card, CLASSES)).toBeNull();
  });

  test('names each picked session with no sessions between the term dates', () => {
    let card = toggleNominatedSession(blankCard(), MON);
    card = toggleNominatedSession(card, TUE);
    expect(noSessionsWarning(card, CLASSES)).toBe(
      `${PUNKS} · Tuesday 10:00 am · Squad Space has no sessions between the term dates, so parents will see "No sessions this term" for it. Check the sessions or the term dates in Clubworx.`,
    );
    card = toggleNominatedSession(card, row('Old Class', 'Friday', '09:00'));
    expect(noSessionsWarning(card, CLASSES)).toMatch(/Tuesday 10:00 am · Squad Space and Old Class · Friday 9:00 am · Squad Space have no sessions .* for them\./);
  });
});
