import { describe, expect, test } from 'vitest';
import {
  termToForm, formToPayload, copyToForm, addCard, moveCard, removeOption,
  SOLD_AS, soldAs, setSoldAs, classPickerGroups, classWhen, sharesPlacesNote,
} from '../settings-logic.js';

// The settings page as one card per enrolment option (vouchers#180, spec
// vouchers#179): cards in the order parents see them, moved with arrows; each
// sold as one day a week or a fixed pair of days; the Clubworx class picked
// from a list grouped by weekday. A prefactor: the Worker body is unchanged.

const SHARED = 'Punks in the Gym & Team';
const MON = { class_name: SHARED, weekday: 'Monday', start_time: '17:00', location_name: null };
const WED = { class_name: SHARED, weekday: 'Wednesday', start_time: '17:00', location_name: null };

// A saved term, as GET /v1/staff/enrolments/terms/:id answers it: one-day
// options (one with a named add-on), and a two-day option with pairs.
const SAVED = {
  id: '00000000-0000-4000-8000-000000000001',
  name: 'Term 1 2027',
  term_starts_on: '2027-02-02',
  term_ends_on: '2027-04-09',
  priority_opens_at: '2027-01-12T08:00',
  public_opens_at: '2027-01-19T08:00',
  enrolment_closes_at: '2027-02-09T21:00',
  hold_minutes: 30,
  mid_term_online: false,
  waiver_url: 'https://urbanjungleirc.com/waiver',
  confirmation_email_copy: null,
  plan_one: { id: '41', name: 'Term 1 2027' },
  plan_two: { id: '42', name: 'Term 1 2027 – 2 sessions' },
  plans_start_on: '2027-01-19',
  classes: [
    {
      id: 'o1', display_name: 'Wombats', ages: '4–7 years', description: 'Climbing games.', sort_order: 0,
      invitation_only: false, non_refundable_fee_cents: 5000, class_name: 'Wombats', location_name: null,
      term_price_cents: 25000, two_session: false, another_day_price_cents: 10000, another_day_same_weekday: true, pairs: [], addons: [],
    },
    {
      id: 'o2', display_name: 'Stone Monkeys', ages: '8–12 years', description: null, sort_order: 1,
      invitation_only: false, non_refundable_fee_cents: 5000, class_name: 'Stone Monkeys', location_name: null,
      term_price_cents: 39500, two_session: false, another_day_price_cents: 10000, another_day_same_weekday: false, pairs: [],
      addons: [{
        id: 'a1', display_name: 'Team Development', class_name: SHARED, weekdays: ['Friday'],
        price_cents: 18000, invitation_only: true, non_refundable_fee_cents: 5000,
      }],
    },
    {
      id: 'o3', display_name: 'Punks', ages: '12–17 years', description: null, sort_order: 2,
      invitation_only: false, non_refundable_fee_cents: 5000, class_name: SHARED, location_name: null,
      term_price_cents: 39500, two_session: false, another_day_price_cents: 9000, another_day_same_weekday: false, pairs: [], addons: [],
    },
    {
      id: 'o4', display_name: 'Team', ages: '12–17 years', description: 'Invitation only.', sort_order: 3,
      invitation_only: true, non_refundable_fee_cents: 7550, class_name: SHARED, location_name: null,
      term_price_cents: 53000, two_session: true, another_day_price_cents: null, another_day_same_weekday: false, addons: [],
      pairs: [{ id: 'p1', main: { ...MON }, partner: { ...WED } }],
    },
  ],
};

describe('the card form round-trips to the same Worker body', () => {
  test('one-day options, a named add-on and a two-day option with pairs', () => {
    const { errors, payload } = formToPayload(termToForm(SAVED));
    expect(errors).toEqual([]);
    expect(payload).toEqual({
      name: 'Term 1 2027',
      term_starts_on: '2027-02-02',
      term_ends_on: '2027-04-09',
      priority_opens_at: '2027-01-12T08:00',
      public_opens_at: '2027-01-19T08:00',
      enrolment_closes_at: '2027-02-09T21:00',
      hold_minutes: 30,
      mid_term_online: false,
      waiver_url: 'https://urbanjungleirc.com/waiver',
      confirmation_email_copy: null,
      plan_one_id: '41',
      plan_two_id: '42',
      plans_start_on: '2027-01-19',
      // A term saved before vouchers#184 shows, and saves, the $50 term fee.
      non_refundable_fee_cents: 5000,
      classes: SAVED.classes.map(({ addons, pairs, ...o }) => ({
        ...o,
        pairs: pairs.map((p) => ({ ...p })),
        addons: addons.map((a) => ({ ...a })),
      })),
    });
  });

  test('cards open in the order parents see them: sort order, then the list', () => {
    const shuffled = { ...SAVED, classes: [SAVED.classes[3], SAVED.classes[1], SAVED.classes[0], SAVED.classes[2]] };
    expect(termToForm(shuffled).classes.map((c) => c.display_name))
      .toEqual(['Wombats', 'Stone Monkeys', 'Punks', 'Team']);
    const tied = { ...SAVED, classes: SAVED.classes.map((c) => ({ ...c, sort_order: 0 })).reverse() };
    expect(termToForm(tied).classes.map((c) => c.display_name))
      .toEqual(['Team', 'Punks', 'Stone Monkeys', 'Wombats']);
  });

  test('a copied term opens in the same order', () => {
    const copy = { classes: [SAVED.classes[2], SAVED.classes[0]].map(({ id, ...c }) => c) };
    expect(copyToForm(copy).classes.map((c) => c.display_name)).toEqual(['Wombats', 'Punks']);
  });
});

describe('card order from the arrows', () => {
  const sortOrders = (form) => formToPayload(form).payload.classes.map((c) => [c.display_name, c.sort_order]);

  test('moving a card up or down changes the sort order sent on save', () => {
    const form = termToForm(SAVED);
    form.classes = moveCard(form.classes, form.classes[3], -1);
    expect(sortOrders(form)).toEqual([['Wombats', 0], ['Stone Monkeys', 1], ['Team', 2], ['Punks', 3]]);
    form.classes = moveCard(form.classes, form.classes[0], 1);
    expect(sortOrders(form)).toEqual([['Stone Monkeys', 0], ['Wombats', 1], ['Team', 2], ['Punks', 3]]);
  });

  test('the first card cannot move up nor the last down', () => {
    const { classes } = termToForm(SAVED);
    expect(moveCard(classes, classes[0], -1)).toEqual(classes);
    expect(moveCard(classes, classes[3], 1)).toEqual(classes);
  });

  test('a card added goes last, and removing one closes the gap', () => {
    const form = termToForm(SAVED);
    form.classes = addCard(form.classes);
    Object.assign(form.classes[4], { display_name: 'Squad', class_name: 'Squad', term_price: '100' });
    form.classes = removeOption(form.classes, form.classes[1]);
    expect(sortOrders(form)).toEqual([['Wombats', 0], ['Punks', 1], ['Team', 2], ['Squad', 3]]);
  });
});

describe('a new card', () => {
  test('starts with no class, sold as one day a week, using the term’s fee, and sends no id', () => {
    const [card] = addCard([]);
    expect(card).toMatchObject({
      id: null, class_name: '', display_name: '', two_session: false, fee: '', pairs: [], addons: [],
    });
    expect(soldAs(card)).toBe('one_day');
    expect(addCard([])[0].key).not.toBe(card.key);
  });

  test('cannot be saved until its Clubworx class is chosen', () => {
    const form = termToForm(SAVED);
    form.classes = addCard(form.classes);
    form.classes[4].term_price = '100';
    expect(formToPayload(form).errors).toEqual(['A new option: choose its Clubworx class.']);
    form.classes[4].display_name = 'Squad';
    expect(formToPayload(form).errors).toEqual(['Squad: choose its Clubworx class.']);
  });

  test('two cards may pick the same class: they become two options on it', () => {
    const form = termToForm(SAVED);
    form.classes = addCard(form.classes);
    Object.assign(form.classes[4], { display_name: 'Punks Saturday', class_name: SHARED, term_price: '200' });
    const { errors, payload } = formToPayload(form);
    expect(errors).toEqual([]);
    expect(payload.classes.filter((c) => c.class_name === SHARED).map((c) => c.display_name))
      .toEqual(['Punks', 'Team', 'Punks Saturday']);
  });
});

describe('Sold as', () => {
  test('the two choices, in words', () => {
    expect(SOLD_AS.map((s) => s.label)).toEqual(['One day a week', 'Fixed pair of days']);
  });

  test('switching to a fixed pair sends the pairs and no add-ons; switching back sends the add-ons and no pairs', () => {
    const form = termToForm(SAVED);
    const monkeys = form.classes[1];
    monkeys.pairs = [{ id: null, key: 'k', main: { ...MON }, partner: { ...WED } }];

    form.classes[1] = setSoldAs(monkeys, 'fixed_pair');
    expect(soldAs(form.classes[1])).toBe('fixed_pair');
    expect(soldAs(monkeys)).toBe('one_day');
    let sent = formToPayload(form).payload.classes[1];
    expect(sent).toMatchObject({ two_session: true, addons: [] });
    expect(sent.pairs).toHaveLength(1);

    form.classes[1] = setSoldAs(form.classes[1], 'one_day');
    expect(soldAs(form.classes[1])).toBe('one_day');
    sent = formToPayload(form).payload.classes[1];
    expect(sent).toMatchObject({ two_session: false, pairs: [] });
    expect(sent.addons.map((a) => a.display_name)).toEqual(['Team Development']);
  });
});

// The class list as GET /v1/staff/enrolments/clubworx/classes returns it.
const CLUBWORX = [
  { name: SHARED, sessions: [
    { weekday: 'Wednesday', start_time: '17:00', location_name: 'Squad Space' },
    { weekday: 'Monday', start_time: '17:00', location_name: 'Squad Space' },
  ] },
  { name: 'Stone Monkeys', sessions: [
    { weekday: 'Saturday', start_time: '09:00', location_name: 'Main Wall' },
    { weekday: 'Monday', start_time: '16:30', location_name: 'Main Wall' },
    { weekday: 'Saturday', start_time: '10:30', location_name: 'Main Wall' },
  ] },
  { name: 'Wombats', sessions: [{ weekday: 'Monday', start_time: '16:00', location_name: 'Squad Space' }] },
  { name: 'Holiday camp', sessions: [] },
];

describe('the Clubworx class picker', () => {
  const rows = (groups) => groups.map((g) => [g.weekday, g.classes.map((c) => `${c.name} — ${c.when}`)]);

  test('grouped by weekday, Monday first, each day by start time; each class labelled with its days and times', () => {
    expect(rows(classPickerGroups(CLUBWORX))).toEqual([
      ['Monday', [
        'Wombats — Monday 4:00 pm',
        'Stone Monkeys — Monday 4:30 pm · Saturday 9:00 am · Saturday 10:30 am',
        `${SHARED} — Monday 5:00 pm · Wednesday 5:00 pm`,
      ]],
      ['Wednesday', [`${SHARED} — Monday 5:00 pm · Wednesday 5:00 pm`]],
      ['Saturday', ['Stone Monkeys — Monday 4:30 pm · Saturday 9:00 am · Saturday 10:30 am']],
      ['No sessions this term', ['Holiday camp — No sessions this term']],
    ]);
  });

  test('a card\'s saved class not among those read stays at the top, so it is never silently dropped', () => {
    expect(rows(classPickerGroups(CLUBWORX, 'Old class'))[0])
      .toEqual(['Saved choice', ['Old class — Not in the sessions read for this term']]);
    expect(rows(classPickerGroups([], 'Old class'))).toEqual([['Saved choice', ['Old class — ']]]);
    expect(classPickerGroups([], '')).toEqual([]);
  });

  test('the chosen class reads with its days and times on the card', () => {
    expect(classWhen('Wombats', CLUBWORX)).toBe('Monday 4:00 pm');
    expect(classWhen('Old class', CLUBWORX)).toBe('');
  });
});

describe('the staff-only "Shares places with" note', () => {
  test('appears exactly when another option in the term uses the same Clubworx class', () => {
    const { classes } = termToForm(SAVED);
    expect(classes.map((c) => sharesPlacesNote(classes, c))).toEqual([
      null, null, 'Shares places with Team', 'Shares places with Punks',
    ]);
  });

  test('names every other option on the class; a card with no class shares nothing', () => {
    const classes = addCard(addCard(termToForm(SAVED).classes));
    Object.assign(classes[4], { display_name: '', class_name: SHARED });
    expect(sharesPlacesNote(classes, classes[2])).toBe(`Shares places with Team and ${SHARED}`);
    expect(sharesPlacesNote(classes, classes[5])).toBeNull();
  });

  // vouchers#202: places are counted per Clubworx session, so cards share places
  // when they nominate a session group in common, not merely a class.
  const withExtraCard = () => {
    const classes = addCard(termToForm(SAVED).classes);
    Object.assign(classes[4], { display_name: 'Punks Wednesday', class_name: SHARED });
    return classes;
  };

  test('two cards on the same class with no nominated session in common share nothing; a session in common shares', () => {
    const classes = withExtraCard();
    classes[2].nominated_sessions = [{ ...MON }];
    classes[4].nominated_sessions = [{ ...WED }];
    // Team's pair runs on both days, so it still shares with each.
    expect(sharesPlacesNote(classes, classes[2])).toBe('Shares places with Team');
    expect(sharesPlacesNote(classes, classes[4])).toBe('Shares places with Team');

    classes[4].nominated_sessions = [{ ...WED }, { ...MON }];
    expect(sharesPlacesNote(classes, classes[2])).toBe('Shares places with Team and Punks Wednesday');
  });

  test('a session nominated from a differently named class shares with that class\'s cards', () => {
    const classes = termToForm(SAVED).classes;
    classes[0].nominated_sessions = [{ class_name: 'Wombats', weekday: 'Monday', start_time: '16:00', location_name: null }, { ...WED }];
    expect(sharesPlacesNote(classes, classes[0])).toBe('Shares places with Punks and Team');
    expect(sharesPlacesNote(classes, classes[2])).toBe('Shares places with Wombats and Team');
  });

  test('a two-day card shares through its pairs: no pair on a shared session, no note', () => {
    const classes = termToForm(SAVED).classes;
    classes[2].nominated_sessions = [{ ...MON, start_time: '18:00' }];
    expect(sharesPlacesNote(classes, classes[3])).toBeNull();
  });

  test('is never sent to the Worker', () => {
    const { payload } = formToPayload(termToForm(SAVED));
    expect(JSON.stringify(payload)).not.toMatch(/[Ss]hares places/);
  });
});
