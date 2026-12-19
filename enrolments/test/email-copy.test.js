import { describe, expect, test } from 'vitest';
import { STANDARD_WELCOME, emailPreviewBody } from '../settings-logic.js';

// vouchers#207: the confirmation email copy is formatted text, previewed through
// the Worker, with a standard welcome staff can insert into an empty box.

describe('STANDARD_WELCOME', () => {
  test('splits before / after the class details with a --- line', () => {
    expect(STANDARD_WELCOME.split('\n')).toContain('---');
  });

  test('carries the medical form, waiver, Q&A and Contact links', () => {
    expect(STANDARD_WELCOME).toContain('[medical form](https://www.urbanjungleirc.com/medical-form)');
    expect(STANDARD_WELCOME).toContain(
      '[waiver](https://app.clubworx.com/websites/urban-jungle-indoor-rock-climbing-1/waivers/urban-jungle-indoor-rock-climbing-waiver-2-1/signed_waivers/new)',
    );
    expect(STANDARD_WELCOME).toContain(
      '[View Q&A](https://www.urbanjungleirc.com/squad#faq) [Contact us](mailto:frontdesk@urbanjungleirc.com)',
    );
  });
});

describe('emailPreviewBody', () => {
  test('sends the unsaved name, waiver link and copy as the term', () => {
    const form = { name: 'Term 1 2027', waiver_url: 'https://example.com/w', confirmation_email_copy: 'Hi **there**', id: 9 };
    expect(emailPreviewBody(form)).toEqual({
      term: { name: 'Term 1 2027', waiver_url: 'https://example.com/w', confirmation_email_copy: 'Hi **there**' },
    });
  });

  test('missing fields become empty text', () => {
    expect(emailPreviewBody({})).toEqual({ term: { name: '', waiver_url: '', confirmation_email_copy: '' } });
  });
});
