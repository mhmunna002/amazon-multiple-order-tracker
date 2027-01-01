/* Amazon Multiple Order Tracker — popup wiring (DOM + chrome APIs).
 *
 * Sections:
 *   1. Constants & state
 *   2. Small helpers
 *   3. Storage (settings + last pasted Order IDs)
 *   4. Live validation + error line
 *   5. Settings panel (gear icon, orderId <-> URL sync)
 *   6. Progress bar
 *   7. Opening tabs (progress + tab group)
 *   8. Copy URLs
 *   9. Init
 */

'use strict';

/* ---------- 1. Constants & state ---------- */

const STORAGE_KEY = 'amazonOrderTrackerSettings';
const IDS_STORAGE_KEY = 'amazonOrderTrackerLastIds';
const TAB_GROUP_TITLE = 'Amazon Orders';
const IDS_SAVE_DELAY_MS = 400;
const COPIED_FEEDBACK_MS = 2000;

const DEFAULT_SETTINGS = {
  trackingUrl: DEFAULT_TRACKING_URL,
  openMode: 'background', // 'background' | 'foreground'
  delayMs: 150,
  maxTabs: 100,
  groupTabs: true,
};

/** Current settings (loaded from storage, defaults otherwise). */
let settings = { ...DEFAULT_SETTINGS };
/** Last parse result: { valid, invalid, duplicates, total }. */
let lastParsed = { valid: [], invalid: [], duplicates: 0, total: 0 };
let isOpening = false;
let saveIdsTimer = null;

/* ---------- 2. Small helpers ---------- */

/** @param {string} id */
const $ = (id) => document.getElementById(id);
/** @param {number} ms */
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/* ---------- 3. Storage ---------- */

function loadSettings() {
  return new Promise((resolve) => {
    chrome.storage.local.get(STORAGE_KEY, (result) => {
      const saved = result[STORAGE_KEY];
      if (saved && typeof saved === 'object') {
        settings = { ...DEFAULT_SETTINGS, ...saved };
      }
      resolve();
    });
  });
}

function saveSettings(showNote) {
  return new Promise((resolve) => {
    chrome.storage.local.set({ [STORAGE_KEY]: settings }, () => {
      if (showNote) {
        const note = $('settingsSaved');
        note.classList.remove('hidden');
        setTimeout(() => note.classList.add('hidden'), 2500);
      }
      resolve();
    });
  });
}

/** The last pasted Order IDs, so the popup reopens with them still there. */
function loadLastIds() {
  return new Promise((resolve) => {
    chrome.storage.local.get(IDS_STORAGE_KEY, (result) => {
      resolve(typeof result[IDS_STORAGE_KEY] === 'string' ? result[IDS_STORAGE_KEY] : '');
    });
  });
}

function saveLastIdsSoon() {
  clearTimeout(saveIdsTimer);
  saveIdsTimer = setTimeout(() => {
    chrome.storage.local.set({ [IDS_STORAGE_KEY]: $('orderIds').value });
  }, IDS_SAVE_DELAY_MS);
}

function applySettingsToForm() {
  $('trackingUrl').value = settings.trackingUrl;
  $('orderIdValue').value = getOrderIdFromUrl(settings.trackingUrl);
  $('orderIdValue').classList.remove('field-error');
  $('openMode').value = settings.openMode;
  $('delayMs').value = settings.delayMs;
  $('maxTabs').value = settings.maxTabs;
  $('groupTabs').checked = settings.groupTabs !== false;
}

function readSettingsFromForm() {
  const delay = parseInt($('delayMs').value, 10);
  const max = parseInt($('maxTabs').value, 10);
  settings = {
    trackingUrl: $('trackingUrl').value.trim() || DEFAULT_TRACKING_URL,
    openMode: $('openMode').value === 'foreground' ? 'foreground' : 'background',
    delayMs: Number.isFinite(delay) ? Math.min(5000, Math.max(0, delay)) : DEFAULT_SETTINGS.delayMs,
    maxTabs: Number.isFinite(max) ? Math.min(500, Math.max(1, max)) : DEFAULT_SETTINGS.maxTabs,
    groupTabs: $('groupTabs').checked,
  };
  return settings;
}

/* ---------- 4. Live validation + error line ---------- */

function showError(message) {
  const line = $('errorLine');
  line.textContent = message;
  line.classList.remove('hidden');
}

function hideError() {
  $('errorLine').classList.add('hidden');
}

function refreshCounts() {
  lastParsed = parseOrderIds($('orderIds').value);
  $('countTotal').textContent = lastParsed.total;
  $('countValid').textContent = lastParsed.valid.length;
  $('countInvalid').textContent = lastParsed.invalid.length;
  $('countDup').textContent = lastParsed.duplicates;

  const list = $('invalidList');
  const items = $('invalidItems');
  if (lastParsed.invalid.length > 0) {
    items.innerHTML = '';
    lastParsed.invalid.forEach((bad) => {
      const li = document.createElement('li');
      li.textContent = bad;
      items.appendChild(li);
    });
    list.classList.remove('hidden');
  } else {
    list.classList.add('hidden');
  }
  $('openAll').disabled = lastParsed.valid.length === 0 || isOpening;
  $('copyUrls').disabled = lastParsed.valid.length === 0;
  hideError();
}

/* ---------- 5. Settings panel ---------- */

/** Show or hide the Settings card (gear icon in the header). */
function setSettingsOpen(open) {
  const card = $('settingsCard');
  const btn = $('settingsToggle');
  card.classList.toggle('hidden', !open);
  btn.classList.toggle('open', open);
  btn.setAttribute('aria-expanded', String(open));
  if (open) {
    card.classList.remove('pop-in');
    void card.offsetWidth; // restart the animation
    card.classList.add('pop-in');
    $('trackingUrl').focus();
    $('trackingUrl').select();
  }
}

/** Fill the orderId box from the URL (runs when the URL is pasted/edited). */
function syncOrderIdBoxFromUrl() {
  const fromUrl = getOrderIdFromUrl($('trackingUrl').value);
  if (fromUrl !== $('orderIdValue').value) {
    $('orderIdValue').value = fromUrl;
  }
  $('orderIdValue').classList.remove('field-error');
}

/** Write the orderId box value into the URL (runs when the box is edited). */
function syncUrlFromOrderIdBox() {
  const box = $('orderIdValue');
  const raw = box.value;
  if (!raw.trim()) {
    box.classList.remove('field-error');
    return;
  }
  const normalized = normalizeOrderId(raw);
  if (!normalized) {
    box.classList.add('field-error'); // not 17 digits yet — leave the URL alone
    return;
  }
  box.classList.remove('field-error');
  try {
    $('trackingUrl').value = buildTrackingUrl($('trackingUrl').value, normalized);
  } catch (err) {
    // URL itself is invalid; Save will report it.
  }
}

/* ---------- 6. Progress bar ---------- */

function setProgress(done, total, label) {
  const wrap = $('progressWrap');
  wrap.classList.remove('hidden');
  $('progressFill').style.width = total > 0 ? Math.round((done / total) * 100) + '%' : '0%';
  $('progressText').textContent = label || ('Opening ' + done + '/' + total + '…');
}

function hideProgress() {
  $('progressWrap').classList.add('hidden');
  $('progressFill').style.width = '0%';
}

/* ---------- 7. Opening tabs ---------- */

/** Group the opened tabs under one "Amazon Orders" group. Best effort only. */
async function groupTabs(tabIds) {
  if (tabIds.length < 2) return;
  try {
    const groupId = await chrome.tabs.group({ tabIds });
    await chrome.tabGroups.update(groupId, { title: TAB_GROUP_TITLE, color: 'orange' });
  } catch (err) {
    // Grouping is a bonus; a failure must not fail the whole batch.
  }
}

async function openAllOrders() {
  if (isOpening) return;
  const parsed = parseOrderIds($('orderIds').value);
  const formSettings = readSettingsFromForm();
  await saveSettings(false);

  if (parsed.valid.length === 0) {
    showError('No valid Order IDs to open. Check the red list above.');
    return;
  }

  // Build every URL up front — a bad base URL fails here, before any tab opens.
  let urls;
  try {
    urls = buildTrackingUrls(formSettings.trackingUrl, parsed.valid);
  } catch (err) {
    setSettingsOpen(true);
    showError(err.message + ' Fix the Main tracking URL in Settings.');
    return;
  }

  const toOpen = urls.slice(0, formSettings.maxTabs);
  const skippedByLimit = urls.length - toOpen.length;

  isOpening = true;
  refreshCounts();
  $('openAll').textContent = 'Opening…';
  setProgress(0, toOpen.length);

  let opened = 0;
  let failed = 0;
  const openedTabIds = [];

  for (let i = 0; i < toOpen.length; i++) {
    try {
      const tab = await chrome.tabs.create({ url: toOpen[i], active: formSettings.openMode === 'foreground' });
      opened++;
      if (tab && tab.id != null) openedTabIds.push(tab.id);
    } catch (err) {
      failed++;
    }
    setProgress(opened + failed, toOpen.length);
    if (i < toOpen.length - 1 && formSettings.delayMs > 0) {
      await sleep(formSettings.delayMs);
    }
  }

  if (formSettings.groupTabs) await groupTabs(openedTabIds);

  isOpening = false;
  $('openAll').textContent = 'Open All Orders';
  refreshCounts();

  if (failed > 0) {
    showError(opened + ' tabs opened, ' + failed + ' failed.');
    setProgress(opened, toOpen.length, opened + ' opened, ' + failed + ' failed.');
  } else if (skippedByLimit > 0) {
    showError(opened + ' tabs opened. ' + skippedByLimit + ' IDs skipped — over the max ' + formSettings.maxTabs + ' per batch. Raise Max tabs in Settings.');
    setProgress(opened, toOpen.length, 'Done — ' + opened + ' tabs opened.');
  } else {
    hideError();
    setProgress(opened, toOpen.length, 'Done — ' + opened + ' tabs opened.');
  }
  setTimeout(hideProgress, 3000);
}

/* ---------- 8. Copy URLs ---------- */

async function copyAllUrls() {
  if (lastParsed.valid.length === 0) return;
  let urls;
  try {
    urls = buildTrackingUrls(readSettingsFromForm().trackingUrl, lastParsed.valid);
  } catch (err) {
    setSettingsOpen(true);
    showError(err.message + ' Fix the Main tracking URL in Settings.');
    return;
  }
  const text = urls.join('\n');
  try {
    await navigator.clipboard.writeText(text);
  } catch (err) {
    // Fallback for browsers where the async clipboard API is unavailable.
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
  const btn = $('copyUrls');
  const original = btn.textContent;
  btn.textContent = 'Copied!';
  setTimeout(() => { btn.textContent = original; }, COPIED_FEEDBACK_MS);
}

/* ---------- 9. Init ---------- */

document.addEventListener('DOMContentLoaded', async () => {
  await loadSettings();
  applySettingsToForm();

  // Restore the last pasted Order IDs.
  $('orderIds').value = await loadLastIds();
  refreshCounts();

  $('orderIds').addEventListener('input', () => {
    refreshCounts();
    saveLastIdsSoon();
  });
  $('orderIds').addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      $('openAll').click();
    }
  });

  $('settingsToggle').addEventListener('click', () => {
    setSettingsOpen($('settingsCard').classList.contains('hidden'));
  });

  // orderId box <-> URL, kept in sync both ways.
  $('trackingUrl').addEventListener('input', syncOrderIdBoxFromUrl);
  $('orderIdValue').addEventListener('input', syncUrlFromOrderIdBox);
  $('orderIdValue').addEventListener('change', () => {
    const normalized = normalizeOrderId($('orderIdValue').value);
    if (normalized) $('orderIdValue').value = normalized;
  });

  $('openAll').addEventListener('click', () => {
    openAllOrders().catch((err) => {
      isOpening = false;
      $('openAll').textContent = 'Open All Orders';
      showError('Something went wrong while opening tabs. ' + (err && err.message ? err.message : String(err)));
    });
  });

  $('copyUrls').addEventListener('click', () => {
    copyAllUrls().catch(() => showError('Could not copy the URLs.'));
  });

  $('clearIds').addEventListener('click', () => {
    $('orderIds').value = '';
    refreshCounts();
    hideError();
    chrome.storage.local.remove(IDS_STORAGE_KEY);
    $('orderIds').focus();
  });

  $('saveSettings').addEventListener('click', async () => {
    syncUrlFromOrderIdBox();
    readSettingsFromForm();
    try {
      buildTrackingUrl(settings.trackingUrl, '111-0000005-0000005'); // validate before saving
      await saveSettings(true);
      applySettingsToForm();
    } catch (err) {
      setSettingsOpen(true);
      showError(err.message + ' Settings were not saved.');
    }
  });

  $('resetSettings').addEventListener('click', async () => {
    settings = { ...DEFAULT_SETTINGS };
    applySettingsToForm();
    await saveSettings(true);
  });
});
