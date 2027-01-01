/* Amazon Multiple Order Tracker — pure logic (no DOM, no chrome APIs).
   Kept separate so it can be unit-tested with Node. */

'use strict';

const DEFAULT_TRACKING_URL =
  'https://www.amazon.com/progress-tracker/package?itemId=jnripwlqkjpromp&orderId=111-0000004-0000004&_encoding=UTF8&ref=ab_ppx_yo_dt_b_fed_track_package';

/** Strip "Order #", spaces and any other non-digit / non-hyphen characters. */
function cleanOrderId(raw) {
  let s = String(raw == null ? '' : raw).trim();
  s = s.replace(/^order\s*#\s*/i, '');
  s = s.replace(/[^0-9-]/g, '');
  return s;
}

/**
 * Normalize one raw line to the canonical 17-digit form XXX-XXXXXXX-XXXXXXX.
 * Hyphens are optional in the input. Returns null when the line is not a
 * valid Amazon Order ID (must contain exactly 17 digits).
 */
function normalizeOrderId(raw) {
  const digits = cleanOrderId(raw).replace(/-/g, '');
  if (!/^\d{17}$/.test(digits)) return null;
  return digits.slice(0, 3) + '-' + digits.slice(3, 10) + '-' + digits.slice(10, 17);
}

/**
 * Parse pasted text (one Order ID per line).
 * Returns { valid, invalid, duplicates, total }.
 * - Empty lines are ignored.
 * - Duplicates are removed (counted, first occurrence kept).
 * - Invalid lines are collected separately, never opened.
 */
function parseOrderIds(text) {
  const lines = String(text == null ? '' : text).split(/\r?\n/);
  const valid = [];
  const invalid = [];
  const seen = new Set();
  let duplicates = 0;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const normalized = normalizeOrderId(trimmed);
    if (!normalized) {
      invalid.push(trimmed);
      continue;
    }
    if (seen.has(normalized)) {
      duplicates++;
      continue;
    }
    seen.add(normalized);
    valid.push(normalized);
  }

  return { valid, invalid, duplicates, total: valid.length + invalid.length + duplicates };
}

/**
 * Build a tracking URL for one Order ID.
 * Only the `orderId` query parameter is replaced; every other parameter
 * (itemId, _encoding, shipmentId, packageIndex, ref, ...) is preserved.
 * If the base URL has no orderId parameter, one is appended.
 * Throws on a missing / non-http(s) base URL.
 */
function buildTrackingUrl(baseUrl, orderId) {
  const raw = String(baseUrl == null ? '' : baseUrl).trim();
  if (!raw) throw new Error('Main tracking URL is missing.');
  let url;
  try {
    url = new URL(raw);
  } catch (e) {
    throw new Error('Invalid tracking URL.');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('Tracking URL must start with http:// or https://');
  }
  url.searchParams.set('orderId', orderId);
  return url.toString();
}

/**
 * Build one tracking URL per Order ID.
 * Throws on a missing / invalid base URL (nothing is built then).
 */
function buildTrackingUrls(baseUrl, orderIds) {
  return orderIds.map((orderId) => buildTrackingUrl(baseUrl, orderId));
}

/**
 * Read the current `orderId` value out of a tracking URL.
 * Returns '' when the URL is invalid or has no orderId parameter.
 */
function getOrderIdFromUrl(baseUrl) {
  try {
    const url = new URL(String(baseUrl == null ? '' : baseUrl).trim());
    return url.searchParams.get('orderId') || '';
  } catch (e) {
    return '';
  }
}

/* Expose for the popup and for Node tests. */
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { DEFAULT_TRACKING_URL, cleanOrderId, normalizeOrderId, parseOrderIds, buildTrackingUrl, buildTrackingUrls, getOrderIdFromUrl };
}
