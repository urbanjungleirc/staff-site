// The portal's own confirm box, in place of the browser's window.confirm
// (vouchers#178): staff pages use no native dialogs. The look is
// enrolments/controls.css (.confirm-*); each page carries the markup.
//
// Spread into an Alpine component: `...confirmDialogState()`, then
// `if (!(await this.askConfirm(text, 'Retry'))) return;`.
// Plain methods only — a getter would be evaluated once by the spread.

export function confirmDialogState() {
  return {
    // { text, okLabel, resolve } while a question is open.
    confirmBox: null,

    /** Opens the box; resolves true on the OK button, false on Cancel or Escape. */
    askConfirm(text, okLabel = 'Confirm') {
      // A second question answers the first "no", so no caller waits forever.
      if (this.confirmBox) this.confirmBox.resolve(false);
      return new Promise((resolve) => {
        this.confirmBox = { text, okLabel, resolve };
      });
    },

    answerConfirm(ok) {
      const box = this.confirmBox;
      if (!box) return;
      this.confirmBox = null;
      box.resolve(ok === true);
    },
  };
}
