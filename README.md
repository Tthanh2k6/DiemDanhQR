# DiemDanhQR

A phone web app that scans member QR codes with the camera and marks attendance in a Google Sheet through a Google Apps Script web app.

<div align="center">
  <a href="https://tthanh2k6.github.io/DiemDanhQR/">
    <img src="assets/screenshot-mobile.png" alt="The live app on a phone-sized screen: date, camera area and scan mode" width="300" />
  </a>

  <br />

  <p align="center">
    <a href="https://tthanh2k6.github.io/DiemDanhQR/">
      <img src="https://img.shields.io/badge/Live_demo-tthanh2k6.github.io/DiemDanhQR-10B981?style=for-the-badge&logo=pwa&logoColor=white" alt="Live demo" />
    </a>
  </p>

  <p align="center">
    <img src="https://img.shields.io/badge/JavaScript-ES2022-F7DF1E?style=flat-square&logo=javascript&logoColor=111827" alt="JavaScript" />
    <img src="https://img.shields.io/badge/PWA-Offline_Shell-5A0FC8?style=flat-square&logo=pwa&logoColor=white" alt="PWA" />
    <img src="https://img.shields.io/badge/Google_Apps_Script-Webhook_API-4285F4?style=flat-square&logo=google&logoColor=white" alt="Google Apps Script" />
    <img src="https://img.shields.io/badge/Google_Sheets-Data-34A853?style=flat-square&logo=googlesheets&logoColor=white" alt="Google Sheets" />
  </p>
</div>

---

## Overview

DiemDanhQR is a Progressive Web App (PWA) with no server of its own. It reads QR codes through the phone camera and logs attendance in Google Sheets by calling a Google Apps Script (`doGet`) webhook.

What it does:
- Keeps the camera running while requests are in flight. A 3,000 ms per-ID debounce map (`recentScans`) lets an operator scan a line of people quickly.
- Finds or creates the `dd-MM-yyyy` date column on the `Data` sheet, marks `"x"` on the matching member row, and returns JSON `{ "result": "SUCCESS: <full name>" }` (or `"ERROR: ..."`). The script is [`google-apps-script.js`](google-apps-script.js).
- Lists the phone's camera lenses, including `0.6x` ultra-wide lenses, so you can pick one that focuses up close.
- Plays success and error tones with the Web Audio API and reads the attendee's name aloud with the Web Speech API (`speechSynthesis`).
- Installs to the home screen on Android and iOS (`manifest.json` and the `sw.js` service worker).

---

## Setup (Google Sheets and Apps Script)

Requirements: a Google account and a phone browser with camera access.

### 1. Prepare the Google Sheet
Create a Google Sheet with a tab named `Data` and these header columns in Row 1:

| Column | Purpose |
| :--- | :--- |
| A | Member ID (matches the QR code payload, e.g. `GT01`) |
| B | Title / middle prefix (optional) |
| C | Full name |
| D | Notes / reserved |
| E+ | Attendance date columns (`dd-MM-yyyy`), created by the script when you scan |

### 2. Deploy the Google Apps Script webhook
1. In your Google Sheet, click **Extensions → Apps Script**.
2. Paste the contents of [`google-apps-script.js`](google-apps-script.js) and save.
3. Click **Deploy → New deployment**, then the gear next to *Select type* → **Web app**:
   - Execute as: *Me*
   - Who has access: *Anyone* (not *Anyone with Google account*)
4. Click **Deploy → Authorize access**. Google warns that the app is unverified because the script is your own: choose **Go to ... (unsafe)**, tick **Select all**, then **Continue**. The script only asks for this one spreadsheet.
5. Copy the **Web app URL** that ends in `/exec`.
6. Reload the Sheet. A **Điểm danh** menu appears:
   - **Tạo bảng mẫu** creates the `Data` tab with its headers.
   - **Cấp mã cho người chưa có mã** gives an ID (`HS001`, `HS002`, ...) to every name without one.
   - **Kết nối điện thoại** asks for the URL from step 5 the first time, tests it, then shows a QR code. Scan it with the phone camera and the app opens already connected.
   - **In thẻ QR** opens [`the.html`](the.html), which loads the names and prints QR cards on A4.

The link that **Kết nối điện thoại** creates carries a private key (`/exec?key=...`). Without the right key a request can neither mark attendance nor read the names. **Nhập lại link triển khai** replaces a wrong URL. **Đổi khoá** replaces the key and disconnects every phone. A Sheet that never opened this menu item has no key and accepts requests as before, so open it once.

---

## Run locally

Requires Node.js. There are no npm packages; `server.js` uses Node's built-in `http` module.

```powershell
git clone https://github.com/Tthanh2k6/DiemDanhQR.git
cd DiemDanhQR
node server.js
```

Open `http://localhost:8080` in your browser (or double-click `Chay_App.bat` on Windows).

---

## How it works

```mermaid
flowchart LR
    QR["Smartphone Camera\n(html5-qrcode)"] --> PWA["DiemDanhQR PWA\n(3s Debounce Queue)"]
    PWA -->|"GET ?key=...&scannedId=GT01&selectedDate=YYYY-MM-DD"| GAS["Google Apps Script\n(doGet Webhook)"]
    GAS -->|"Find/Create Date Column\n& Mark 'x'"| Sheet[("Google Sheets\n('Data' Tab)")]
    GAS -->|"JSON { result }"| PWA
```

## Repository structure

| File | Role |
| :--- | :--- |
| [`index.html`](index.html), [`style.css`](style.css) | Responsive mobile UI with light/dark theme |
| [`app.js`](app.js) | Camera controller, 3s debounce queue, Web Audio tones, speech output and webhook client |
| [`google-apps-script.js`](google-apps-script.js) | Google Apps Script (`doGet`) backend for Google Sheets |
| [`the.html`](the.html), [`qr.js`](qr.js) | Printable QR cards (A4); QR generator by Kazuhiko Arase, MIT |
| [`tests/`](tests) | `node --test tests/nhanh.test.mjs` (script against an in-memory sheet), `python tests/app_check.py` (app and cards in a browser) |
| [`manifest.json`](manifest.json), [`sw.js`](sw.js) | PWA manifest and offline service worker shell |
| [`server.js`](server.js) | Local static HTTP server for development, no dependencies |

---

Author: Trung Thanh Tran (Trần Trung Thành) · [GitHub `@Tthanh2k6`](https://github.com/Tthanh2k6) · [Upwork Profile](https://www.upwork.com/freelancers/~01ee7c2348cb4b62fe)
