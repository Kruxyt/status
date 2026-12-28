// Saves each product's SellAuth status, one entry per day, into status-history.json
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const { SELLAUTH_API_KEY: key, SELLAUTH_SHOP_ID: shop } = process.env;
if (!key || !shop) throw new Error('Add the SELLAUTH_API_KEY and SELLAUTH_SHOP_ID secrets');

const products = [];
for (let page = 1; page <= 100; page++) {
  const res = await fetch(`https://api.sellauth.com/v1/shops/${shop.trim()}/products?page=${page}&perPage=100`, {
    headers: { Authorization: `Bearer ${key.trim()}`, Accept: 'application/json' },
  });
  if (!res.ok) throw new Error(`SellAuth answered ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const body = await res.json();
  const items = Array.isArray(body) ? body : body.data;
  if (!Array.isArray(items)) throw new Error('Unexpected reply, fields: ' + Object.keys(body).join(', '));
  products.push(...items);
  if (Array.isArray(body) || page >= (body.last_page ?? body.meta?.last_page ?? 1)) break;
}
if (products.length && !products.some(p => 'status_text' in p))
  throw new Error('No status_text in the reply, fields: ' + Object.keys(products[0]).join(', '));

// Higher number = worse. The worst status seen during a day is the one kept.
const rank = s => /^(online|updated|undetected|working)$/i.test(s) ? 1 : /^updating$/i.test(s) ? 2 : /^(detected|offline|down)$/i.test(s) ? 4 : 3;

const file = 'status-history.json';
const today = new Date().toISOString().slice(0, 10);
const oldest = new Date(Date.now() - 89 * 864e5).toISOString().slice(0, 10);
const history = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { since: today, products: {} };

let count = 0;
for (const p of products) {
  const status = (p.status_text || '').trim();
  if (!status) continue;
  const days = (history.products[p.id] ??= {});
  if (!days[today] || rank(status) > rank(days[today])) days[today] = status;
  count++;
}
for (const days of Object.values(history.products))
  for (const d of Object.keys(days)) if (d < oldest) delete days[d];

writeFileSync(file, JSON.stringify(history, null, 1));
console.log(`Recorded ${count} of ${products.length} products for ${today}`);
