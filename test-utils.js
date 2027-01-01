/* Tests for utils.js — run: node test-utils.js */
const assert = require('assert');
const { DEFAULT_TRACKING_URL, normalizeOrderId, parseOrderIds, buildTrackingUrl, buildTrackingUrls, getOrderIdFromUrl } = require('./utils.js');

// --- normalizeOrderId ---
assert.strictEqual(normalizeOrderId('111-0000001-0000001'), '111-0000001-0000001');
assert.strictEqual(normalizeOrderId('11100000010000001'), '111-0000001-0000001', 'no hyphens');
assert.strictEqual(normalizeOrderId('Order # 111-0000001-0000001'), '111-0000001-0000001', 'Order # prefix');
assert.strictEqual(normalizeOrderId('order#11100000010000001'), '111-0000001-0000001', 'Order# no space');
assert.strictEqual(normalizeOrderId('  111-0000001-0000001  '), '111-0000001-0000001', 'spaces');
assert.strictEqual(normalizeOrderId('111 - 0000001 - 0000001'), '111-0000001-0000001', 'spaces around hyphens');
assert.strictEqual(normalizeOrderId('111-3491464-680026'), null, '16 digits invalid');
assert.strictEqual(normalizeOrderId('111-0000001-00000016'), null, '18 digits invalid');
assert.strictEqual(normalizeOrderId('abc'), null, 'letters invalid');
assert.strictEqual(normalizeOrderId(''), null, 'empty invalid');

// --- parseOrderIds: the user's example list ---
const example = `111-0000001-0000001
111-0000002-0000002
111-0000003-0000003
111-0000006-0000006
111-0000007-0000007
111-0000008-0000008
111-0000009-0000009`;
let r = parseOrderIds(example);
assert.deepStrictEqual(r.valid, example.split('\n'));
assert.strictEqual(r.invalid.length, 0);
assert.strictEqual(r.duplicates, 0);
assert.strictEqual(r.total, 7);

// duplicates (same ID with and without hyphens) + invalid + empty lines
r = parseOrderIds(`111-0000001-0000001
11100000010000001
Order # 111-0000002-0000002

not-an-id
111-123
111-0000002-0000002`);
assert.deepStrictEqual(r.valid, ['111-0000001-0000001', '111-0000002-0000002']);
assert.deepStrictEqual(r.invalid, ['not-an-id', '111-123']);
assert.strictEqual(r.duplicates, 2);
assert.strictEqual(r.total, 6);

// 70 IDs -> all valid
const many = Array.from({ length: 70 }, (_, i) => '111-' + String(1000000 + i).padStart(7, '0') + '-' + String(2000000 + i).padStart(7, '0')).join('\n');
r = parseOrderIds(many);
assert.strictEqual(r.valid.length, 70);
assert.strictEqual(r.invalid.length, 0);

// --- buildTrackingUrl: only orderId changes ---
const built = buildTrackingUrl(DEFAULT_TRACKING_URL, '111-0000001-0000001');
assert.strictEqual(
  built,
  'https://www.amazon.com/progress-tracker/package?itemId=jnripwlqkjpromp&orderId=111-0000001-0000001&_encoding=UTF8&ref=ab_ppx_yo_dt_b_fed_track_package'
);

// extra params (shipmentId, packageIndex, ref) preserved
const withExtras = buildTrackingUrl(
  'https://www.amazon.com/progress-tracker/package?itemId=abc&orderId=111-0000010-0000010&shipmentId=XYZ&packageIndex=1&ref=ppx&_encoding=UTF8',
  '111-0000009-0000009'
);
assert.ok(withExtras.includes('itemId=abc'));
assert.ok(withExtras.includes('orderId=111-0000009-0000009'));
assert.ok(withExtras.includes('shipmentId=XYZ'));
assert.ok(withExtras.includes('packageIndex=1'));
assert.ok(withExtras.includes('ref=ppx'));
assert.ok(withExtras.includes('_encoding=UTF8'));
assert.ok(!withExtras.includes('111-0000010-0000010'), 'old orderId must be gone');

// URL without orderId param -> appended
assert.ok(buildTrackingUrl('https://www.amazon.com/progress-tracker/package?itemId=abc', '111-0000001-0000001').includes('orderId=111-0000001-0000001'));

// --- buildTrackingUrls: one URL per ID, same base ---
const urls = buildTrackingUrls(DEFAULT_TRACKING_URL, ['111-0000001-0000001', '111-0000002-0000002']);
assert.strictEqual(urls.length, 2);
assert.ok(urls[0].includes('orderId=111-0000001-0000001'));
assert.ok(urls[1].includes('orderId=111-0000002-0000002'));
assert.ok(urls.every((u) => u.includes('itemId=jnripwlqkjpromp') && u.includes('_encoding=UTF8') && u.includes('ref=ab_ppx_yo_dt_b_fed_track_package')));
assert.deepStrictEqual(buildTrackingUrls(DEFAULT_TRACKING_URL, []), []);
assert.throws(() => buildTrackingUrls('bad url', ['111-0000001-0000001']), /Invalid/);
assert.throws(() => buildTrackingUrls('', ['111-0000001-0000001']), /missing/);

// errors
assert.throws(() => buildTrackingUrl('', '111-0000001-0000001'), /missing/);
assert.throws(() => buildTrackingUrl('not a url', '111-0000001-0000001'), /Invalid/);
assert.throws(() => buildTrackingUrl('ftp://example.com/x', '111-0000001-0000001'), /http/);

// --- getOrderIdFromUrl: read the orderId back out of a URL ---
assert.strictEqual(getOrderIdFromUrl(DEFAULT_TRACKING_URL), '111-0000004-0000004');
assert.strictEqual(getOrderIdFromUrl('https://www.amazon.com/progress-tracker/package?itemId=abc'), '');
assert.strictEqual(getOrderIdFromUrl('not a url'), '');
assert.strictEqual(getOrderIdFromUrl(''), '');
// round-trip: change the orderId in the URL, read it back
const changed = buildTrackingUrl(DEFAULT_TRACKING_URL, '111-0000001-0000001');
assert.strictEqual(getOrderIdFromUrl(changed), '111-0000001-0000001');
assert.ok(changed.includes('itemId=jnripwlqkjpromp') && changed.includes('_encoding=UTF8') && changed.includes('ref=ab_ppx_yo_dt_b_fed_track_package'));

console.log('All utils.js tests passed.');
