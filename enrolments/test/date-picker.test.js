import { describe, expect, test } from 'vitest';
import * as calendar from '../../school-booking/calendar.js';
import { datePickerState } from '../date-picker.js';

// A page component as Alpine would hold it: the picker spread into the page's
// own state, with `this` the component.
function page(days = { from: '', to: '' }) {
  return {
    days,
    ...datePickerState({
      calendar: () => calendar,
      read(key) { return this.days[key]; },
      write(key, day) { this.days[key] = day; },
      min(key) { return key === 'to' ? this.days.from : ''; },
    }),
  };
}

describe('the shared date picker', () => {
  test('opens on the month of the chosen day, and a second toggle closes it', () => {
    const p = page({ from: '2027-03-15', to: '' });
    p.toggleDatePicker('from');
    expect(p.datePicker).toBe('from');
    expect(p.monthText()).toBe(calendar.monthLabel(2027, 2));
    p.toggleDatePicker('from');
    expect(p.datePicker).toBeNull();
  });

  test('picking a day writes it through the page and closes the picker', () => {
    const p = page({ from: '2027-03-15', to: '2027-03-20' });
    p.toggleDatePicker('to');
    p.stepMonth(1);
    expect(p.monthText()).toBe(calendar.monthLabel(2027, 3));
    p.pickDay('2027-04-02');
    expect(p.days).toEqual({ from: '2027-03-15', to: '2027-04-02' });
    expect(p.datePicker).toBeNull();
  });

  test('the month grid marks the chosen day and disables days before the page minimum', () => {
    const p = page({ from: '2027-03-15', to: '2027-03-20' });
    p.toggleDatePicker('to');
    const cells = p.monthCells().filter((c) => !c.empty);
    expect(cells.find((c) => c.iso === '2027-03-20').selected).toBe(true);
    expect(cells.find((c) => c.iso === '2027-03-14').disabled).toBe(true);
    expect(cells.find((c) => c.iso === '2027-03-15').disabled).toBe(false);
  });

  test('closing names the picker it means, so a stale close leaves another open', () => {
    const p = page();
    p.toggleDatePicker('from');
    p.closeDatePicker('to');
    expect(p.datePicker).toBe('from');
    p.closeDatePicker('from');
    expect(p.datePicker).toBeNull();
    expect(p.monthCells()).toEqual([]);
  });
});
