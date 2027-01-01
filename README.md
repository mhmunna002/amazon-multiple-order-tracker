# Amazon Multiple Order Tracker — Chrome Extension

Paste multiple Amazon Order IDs, click one button, and open each order-tracking page in its own tab. Built for e-commerce operations where checking many orders one by one wastes time.

**Version:** 1.1.0 · Manifest V3 · No server, no account — no data leaves your browser.

## Features

- Paste a list of Order IDs (one per line); live counter shows Total / Valid / Invalid / Duplicates
- One click opens every tracking page in its own tab, grouped under one **Amazon Orders** tab group
- Progress bar while tabs open; **Copy URLs** copies all generated tracking URLs
- Settings (saved in Chrome Storage): main tracking URL, order ID value, tab delay, max tabs, tab grouping on/off
- Order ID parsing is forgiving: hyphens optional, `Order #` prefix stripped, spaces removed, duplicates removed, invalid IDs listed and never opened
- Only the `orderId` parameter of the tracking URL is replaced — all other parameters are preserved
- Last pasted IDs are remembered between popup opens; **Clear** removes them

## Install (Load unpacked)

1. Download or clone this repository.
2. Open Chrome and go to `chrome://extensions`.
3. Turn on **Developer mode** (top-right switch).
4. Click **Load unpacked** and select the folder containing `manifest.json`.
5. Pin the extension icon in the toolbar if you like.

## How to use

1. Paste Order IDs into the text area, one per line (format `XXX-XXXXXXX-XXXXXXX`).
2. Click **Open All Orders** (or press **Ctrl+Enter**).
3. Use the gear icon for Settings if you need a different tracking URL or tab behaviour.

## Files

| File | What it does |
| --- | --- |
| `manifest.json` | Manifest V3 config (permissions: `tabs`, `storage`, `tabGroups`) |
| `popup.html` / `popup.css` | Popup layout and design |
| `popup.js` | Popup wiring: settings, tab opening, progress, tab group, copy |
| `utils.js` | Pure logic: ID parsing/validation, URL building |
| `test-utils.js` | Node tests for `utils.js` (`node test-utils.js`) |
| `icons/` | Extension icons (16 / 48 / 128 px) |

## Privacy

Everything runs locally in your browser. Settings and pasted IDs are stored with `chrome.storage.local` on your own machine. Nothing is sent to any server.

---

Built by [Mehedi Hasan Munna](https://mehedihasanmunna.com) — Business Automation Developer & E-commerce Expert.
