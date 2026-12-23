// The SLS shop orders page's decisions, pure and unit tested. The page is
// index.html; the data is GET /v1/staff/merch through the payments proxy.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const PERTH_OFFSET_MS = 8 * 60 * 60 * 1000;

export const money = (cents) => `$${(cents / 100).toFixed(2)}`;

/** A stored timestamp as "22 Dec, 3:05 pm" in Perth. */
export function perthStamp(iso) {
  const t = Date.parse(iso ?? '');
  if (Number.isNaN(t)) return '';
  const d = new Date(t + PERTH_OFFSET_MS);
  const h = d.getUTCHours();
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}, ${h % 12 || 12}:${String(d.getUTCMinutes()).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
}

/** Perth "2027-01-10" as "10 Jan 2027". */
export function dayText(day) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day ?? '');
  return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}` : 'Choose a date';
}

export const FILTERS = [
  { key: 'waiting', label: 'To collect', test: (o) => o.status === 'paid' && !o.collected_at },
  { key: 'collected', label: 'Collected', test: (o) => o.status === 'paid' && !!o.collected_at },
  { key: 'problem', label: 'Email problem', test: (o) => o.status === 'paid' && !!emailProblem(o) },
  { key: 'refunded', label: 'Refunded', test: (o) => o.status === 'refunded' },
  { key: 'all', label: 'All', test: () => true },
];

export function emailProblem(order) {
  if (order.email_error) return order.email_error;
  return order.confirmation_sent_at ? '' : 'Confirmation email not sent';
}

/** Does the order hold this product? No product chosen = every order. */
const holds = (order, productId) => !productId || order.items.some((i) => i.product_id === productId);

/** Orders in one filter, holding one product (or any), that match a search of name, email, mobile or order number. */
export function findOrders(orders, filterKey, query = '', productId = null) {
  const { test } = FILTERS.find((f) => f.key === filterKey);
  const q = query.trim().toLowerCase();
  const digits = q.replace(/\D/g, '');
  const phoneSearch = digits.length >= 3 && /^[+\d\s()-]+$/.test(q);
  return orders.filter((o) => test(o) && holds(o, productId) && (!q
    || [o.customer_name, o.customer_email, o.order_number].some((v) => v.toLowerCase().includes(q))
    || (phoneSearch && o.customer_phone.replace(/\D/g, '').includes(digits))));
}

/** Who the "ready for pickup" button would email: everyone waiting, or only those who ordered one product. */
export const readyToSend = (orders, productId = null) =>
  orders.filter((o) => o.status === 'paid' && !o.ready_sent_at && !o.collected_at && holds(o, productId));

/** The email covers a whole order, so say how many of these also wait on something else. */
export const mixedOrders = (orders, productId) =>
  (productId ? orders.filter((o) => o.items.some((i) => i.product_id !== productId)).length : 0);

/** The products people have ordered, by today's name, for the filter above the tabs. */
export function orderedProducts(orders, products = []) {
  const names = new Map();
  for (const o of orders) for (const i of o.items) if (!names.has(i.product_id)) names.set(i.product_id, i.name);
  const position = (id) => { const n = products.findIndex((p) => p.id === id); return n < 0 ? products.length : n; };
  return [...names].map(([id, name]) => ({ id, name: products.find((p) => p.id === id)?.name ?? name }))
    .sort((a, b) => position(a.id) - position(b.id));
}

export function chunk(list, size) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/**
 * What the supplier needs: paid orders only, a table per product with a row per
 * colour and a column per size ("All" where a product has none). Grouped by the
 * names on the ORDERS, so a product renamed or switched off since still counts.
 * Sizes follow the product's order, then any the product no longer lists.
 */
export function supplierTotals(orders, products = [], productId = null) {
  const found = new Map();
  for (const o of orders) {
    if (o.status !== 'paid') continue;
    for (const i of o.items) {
      if (productId && i.product_id !== productId) continue;
      const colour = i.colour ?? 'All';
      const size = i.size ?? 'All';
      const key = `${i.product_id} ${i.name}`;
      if (!found.has(key)) found.set(key, { key, name: i.name, productId: i.product_id, counts: new Map(), sizes: new Set(), total: 0 });
      const one = found.get(key);
      if (!one.counts.has(colour)) one.counts.set(colour, {});
      const row = one.counts.get(colour);
      row[size] = (row[size] || 0) + i.quantity;
      one.sizes.add(size);
      one.total += i.quantity;
    }
  }
  return [...found.values()].map((one) => {
    const listed = products.find((p) => p.id === one.productId)?.sizes ?? [];
    const sizes = [...listed, ...[...one.sizes].filter((s) => !listed.includes(s))];
    return {
      key: one.key,
      name: one.name,
      sizes,
      total: one.total,
      rows: [...one.counts].map(([colour, bySize]) => ({
        colour,
        counts: sizes.map((s) => bySize[s] || 0),
        total: Object.values(bySize).reduce((a, b) => a + b, 0),
      })),
      sizeTotals: sizes.map((s) => [...one.counts.values()].reduce((a, r) => a + (r[s] || 0), 0)),
    };
  });
}

/** The figures in the header, for one product or everything. */
export function summary(orders, productId = null) {
  const paid = orders.filter((o) => o.status === 'paid' && holds(o, productId));
  const items = paid.flatMap((o) => o.items).filter((i) => !productId || i.product_id === productId);
  return {
    orders: paid.length,
    items: items.reduce((n, i) => n + i.quantity, 0),
    taken: money(items.reduce((n, i) => n + i.quantity * i.unit_price_cents, 0)),
  };
}

// ── Setup forms ─────────────────────────────────────────────────────────────

/** Perth "2027-01-20T17:00" as "20 Jan 2027, 17:00". */
export function untilText(local) {
  const [day = '', time = ''] = (local ?? '').split('T');
  return day ? `${dayText(day)}, ${time}` : '';
}

/** What customers see for a product, and its colour. */
export function productBadge(p) {
  return {
    open: { tone: 'text-emerald-800', text: 'On sale' },
    sold_out: { tone: 'text-rose-800', text: 'Sold out' },
    closed: { tone: 'text-sky-800', text: 'Orders closed' },
    offline: { tone: 'text-amber-800', text: 'Offline' },
  }[p.state];
}

/** "12 of 50 sold. Until 20 Jan 2027, 17:00." */
export function productFacts(p) {
  const sold = p.max_quantity === null ? `${p.sold} sold, no limit.` : `${p.sold} of ${p.max_quantity} sold.`;
  return `${sold} ${p.available_until ? `Until ${untilText(p.available_until)}.` : 'No end date.'}`;
}

export function shopNotice(products) {
  const open = products.filter((p) => p.state === 'open').map((p) => p.name);
  return open.length
    ? { tone: 'ok', text: `On sale now: ${open.join(', ')}.` }
    : { tone: 'warn', text: 'Nothing is on sale right now. Tick a product online in Setup.' };
}

export const shopForm = (shop) => ({
  title: shop.title,
  intro: shop.intro,
  pickup_note: shop.pickup_note,
  sponsors: shop.sponsors.map((s) => ({ name: s.name ?? '', image_url: s.image_url, link_url: s.link_url ?? '' })),
});

export function productForm(p) {
  const [day = '', time = ''] = (p?.available_until ?? '').split('T');
  return {
    id: p?.id ?? null,
    name: p?.name ?? '',
    description: p?.description ?? '',
    price: p ? (p.price_cents / 100).toFixed(2) : '',
    sizes: (p?.sizes ?? []).join(', '),
    colours: (p?.colours ?? []).map((c) => ({ name: c.name, hex: c.hex, image_url: c.image_url ?? '' })),
    image_url: p?.image_url ?? '',
    sort_order: p?.sort_order ?? 0,
    is_online: p?.is_online ?? false,
    day,
    time: time || '17:00',
    max: p?.max_quantity ?? '',
  };
}

export function productBody(form) {
  const price = String(form.price).trim().replace(/^\$/, '');
  if (!/^\d+(\.\d{1,2})?$/.test(price)) return { error: 'Enter the price in dollars, for example 35 or 35.50.' };
  const time = form.time.trim().padStart(5, '0');
  if (form.day && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return { error: 'Enter the time as HH:MM, for example 17:00.' };
  const max = String(form.max ?? '').trim();
  if (max && !/^[1-9]\d*$/.test(max)) return { error: 'Enter the most to sell as a whole number, or leave it blank for no limit.' };
  return {
    body: {
      ...(form.id ? { id: form.id } : {}),
      name: form.name,
      description: form.description,
      price_cents: Math.round(Number(price) * 100),
      sizes: form.sizes.split(',').map((s) => s.trim()).filter(Boolean),
      colours: form.colours,
      image_url: form.image_url,
      sort_order: Number.parseInt(form.sort_order, 10) || 0,
      is_online: form.is_online,
      available_until: form.day ? `${form.day}T${time}` : null,
      max_quantity: max ? Number(max) : null,
    },
  };
}
