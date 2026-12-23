import { describe, expect, test } from 'vitest';
import {
  chunk, dayText, findOrders, mixedOrders, orderedProducts, perthStamp, productBody, productFacts, productForm, readyToSend,
  shopNotice, summary, supplierTotals,
} from '../logic.js';

const item = (over = {}) => ({ product_id: 'p1', name: 'Regular', colour: 'Black', size: 'M', quantity: 1, unit_price_cents: 3500, ...over });
const order = (over = {}) => ({
  id: 'o1', order_number: 'SLS-1001', status: 'paid', customer_name: 'Alex Sample', customer_email: 'alex@example.com',
  customer_phone: '0400 123 456', items: [item()], total_cents: 3500, confirmation_sent_at: 'x', ready_sent_at: null,
  collected_at: null, email_error: null, ...over,
});

describe('orders', () => {
  test('finds by name, email, number, and a mobile typed without spaces', () => {
    const list = [order(), order({ id: 'o2', order_number: 'SLS-1002', customer_name: 'Bo', customer_email: 'bo@x.com', customer_phone: '0411 999 000' })];
    for (const q of ['alex', 'ALEX@', 'sls-1001', '0400123']) expect(findOrders(list, 'all', q).map((o) => o.id)).toEqual(['o1']);
  });

  test('an order number is not read as part of a mobile', () => {
    expect(findOrders([order({ customer_phone: '0400 100 200', order_number: 'SLS-1009' })], 'all', 'sls-100200')).toEqual([]);
  });

  test('filters: a refunded order is in Refunded only; a missing confirmation is a problem', () => {
    const list = [order(), order({ id: 'c', collected_at: 'x' }), order({ id: 'r', status: 'refunded' }), order({ id: 'e', confirmation_sent_at: null })];
    const ids = (f) => findOrders(list, f).map((o) => o.id);
    expect(ids('waiting')).toEqual(['o1', 'e']);
    expect(ids('collected')).toEqual(['c']);
    expect(ids('refunded')).toEqual(['r']);
    expect(ids('problem')).toEqual(['e']);
  });

  test('ready email skips anyone already told, collected or refunded', () => {
    const list = [order(), order({ ready_sent_at: 'x' }), order({ collected_at: 'x' }), order({ status: 'refunded' })];
    expect(readyToSend(list)).toHaveLength(1);
    expect(chunk([1, 2, 3], 2)).toEqual([[1, 2], [3]]);
  });

  test('times are Perth', () => {
    expect(perthStamp('2026-12-22T07:05:00Z')).toBe('22 Dec, 3:05 pm');
    expect(perthStamp('2026-12-22T16:30:00Z')).toBe('23 Dec, 12:30 am');
    expect(dayText('2027-01-10')).toBe('10 Jan 2027');
  });
});

describe('supplier totals', () => {
  test('counts paid items by product, colour and size, in the product\'s size order', () => {
    const totals = supplierTotals([
      order({ items: [item({ quantity: 2 }), item({ size: 'S' }), item({ colour: 'White', size: 'S', quantity: 3 })] }),
      order({ status: 'refunded', items: [item({ quantity: 50 })] }),
    ], [{ id: 'p1', sizes: ['S', 'M', 'L'] }]);
    expect(totals).toEqual([{
      key: 'p1 Regular', name: 'Regular', sizes: ['S', 'M', 'L'], total: 6, sizeTotals: [4, 2, 0],
      rows: [{ colour: 'Black', counts: [1, 2, 0], total: 3 }, { colour: 'White', counts: [3, 0, 0], total: 3 }],
    }]);
  });

  test('still counts a size the product no longer lists', () => {
    expect(supplierTotals([order({ items: [item({ size: '3XL' })] })], [{ id: 'p1', sizes: ['S'] }])[0])
      .toMatchObject({ sizes: ['S', '3XL'], total: 1 });
  });

  test('a product with no colours or sizes is one number', () => {
    expect(supplierTotals([order({ items: [item({ product_id: 'p2', name: 'Sticker', colour: null, size: null, quantity: 3 })] })])[0])
      .toMatchObject({ sizes: ['All'], total: 3, rows: [{ colour: 'All', counts: [3], total: 3 }] });
  });

  test('one product at a time: orders, totals, figures, and who else is waiting', () => {
    const mixed = order({ id: 'm', items: [item(), item({ product_id: 'p2', name: 'Sticker', unit_price_cents: 500, quantity: 2 })], total_cents: 4500 });
    const list = [order(), mixed];
    expect(orderedProducts(list, [{ id: 'p2', name: 'Sticker' }, { id: 'p1', name: 'Jersey' }])).toEqual([{ id: 'p2', name: 'Sticker' }, { id: 'p1', name: 'Jersey' }]);
    expect(findOrders(list, 'all', '', 'p2').map((o) => o.id)).toEqual(['m']);
    expect(readyToSend(list, 'p2')).toHaveLength(1);
    expect([mixedOrders(list, 'p1'), mixedOrders(list, null)]).toEqual([1, 0]);
    expect(supplierTotals(list, [], 'p2').map((t) => t.name)).toEqual(['Sticker']);
    expect(summary(list, 'p2')).toEqual({ orders: 1, items: 2, taken: '$10.00' });
  });

  test('summary leaves refunds out', () => {
    expect(summary([order(), order({ status: 'refunded' })])).toEqual({ orders: 1, items: 1, taken: '$35.00' });
  });
});

describe('setup', () => {
  test('the last day and the limit round-trip, and both can be blank', () => {
    const product = { name: 'Tee', description: '', price_cents: 3500, sizes: ['S'], colours: [], available_until: '2027-01-10T17:00', max_quantity: 50, is_online: true };
    const form = productForm(product);
    expect(productBody(form).body).toMatchObject(product);
    expect(productBody({ ...form, time: '9:00' }).body.available_until).toBe('2027-01-10T09:00');
    expect(productBody({ ...form, day: '', max: '' }).body).toMatchObject({ available_until: null, max_quantity: null });
    expect(productBody({ ...form, time: '25:00' }).error).toBeTruthy();
    for (const max of ['0', '1.5', '-2', 'x']) expect(productBody({ ...form, max }).error).toBeTruthy();
    expect(productForm(null).is_online).toBe(false);
  });

  test('says what is on sale and how much has gone', () => {
    expect(shopNotice([{ name: 'Tee', state: 'open' }, { name: 'Old', state: 'offline' }])).toEqual({ tone: 'ok', text: 'On sale now: Tee.' });
    expect(shopNotice([{ name: 'Tee', state: 'closed' }]).tone).toBe('warn');
    expect(productFacts({ sold: 12, max_quantity: 50, available_until: '2027-01-20T17:00' })).toBe('12 of 50 sold. Until 20 Jan 2027, 17:00.');
    expect(productFacts({ sold: 0, max_quantity: null, available_until: null })).toBe('0 sold, no limit. No end date.');
  });

  test('dollars become cents exactly', () => {
    const form = { ...productForm(null), name: 'Tee' };
    expect(productBody({ ...form, price: '$35' }).body.price_cents).toBe(3500);
    expect(productBody({ ...form, price: '19.99' }).body.price_cents).toBe(1999);
    for (const price of ['', '35.555', 'abc', '-1']) expect(productBody({ ...form, price }).error).toBeTruthy();
    expect(productBody({ ...form, price: '35', sizes: ' S, M ,,L' }).body.sizes).toEqual(['S', 'M', 'L']);
  });
});
