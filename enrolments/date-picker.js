// The house date picker's state and actions, shared by the enrolment pages
// (review S6: settings.html and students.html each carried a copy). The look is
// enrolments/controls.css; the month maths is school-booking/calendar.js.
//
// Spread into an Alpine component: `...datePickerState({ calendar, read, write, min })`.
// `read(key)` / `write(key, day)` / `min(key)` run with `this` = the component,
// so each page says where its days live; `calendar()` returns the calendar
// module (looked up at call time, since the page loads it as a module global).
// Plain methods only — a getter would be evaluated once by the spread.

export function datePickerState({ calendar, read, write, min = () => '' }) {
  return {
    datePicker: null,
    dpYear: 2027,
    dpMonth: 0,

    toggleDatePicker(key) {
      if (this.datePicker === key) {
        this.datePicker = null;
        return;
      }
      this.datePicker = key;
      const cal = calendar();
      const on = cal.monthOf(read.call(this, key)) ?? cal.monthOf(cal.todayInPerth() ?? '');
      this.dpYear = on?.year ?? new Date().getFullYear();
      this.dpMonth = on?.month ?? new Date().getMonth();
    },

    closeDatePicker(key) {
      if (key && this.datePicker !== key) return;
      this.datePicker = null;
    },

    stepMonth(delta) {
      const next = calendar().shiftMonth(this.dpYear, this.dpMonth, delta);
      this.dpYear = next.year;
      this.dpMonth = next.month;
    },

    monthText() {
      return calendar().monthLabel(this.dpYear, this.dpMonth);
    },

    monthCells() {
      const key = this.datePicker;
      if (!key) return [];
      const cal = calendar();
      return cal.monthGrid(this.dpYear, this.dpMonth, {
        selected: read.call(this, key),
        today: cal.todayInPerth() ?? '',
        min: min.call(this, key),
        max: '',
      });
    },

    pickDay(day) {
      const key = this.datePicker;
      if (!day || !key) return;
      write.call(this, key, day);
      this.datePicker = null;
    },
  };
}
