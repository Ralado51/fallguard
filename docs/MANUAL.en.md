# User manual — FallGuard

> **Warning:** FallGuard is an experimental prototype. It is not a medical device, has no
> clinical validation, does not prevent falls and does not trigger emergency services.
> Everything runs in **test mode**.

This manual explains how to use FallGuard day to day. It is also available in Portuguese in
[MANUAL.md](MANUAL.md).

## Contents

- [What FallGuard is](#what-fallguard-is)
- [Getting started](#getting-started)
- [Connecting devices](#connecting-devices)
- [Reading the dashboard](#reading-the-dashboard)
- [When an incident happens](#when-an-incident-happens)
- [Asking for help and "I am fine"](#asking-for-help-and-i-am-fine)
- [Email and WhatsApp notices](#email-and-whatsapp-notices)
- [Privacy and limitations](#privacy-and-limitations)
- [Common problems](#common-problems)
- [Details for evaluators](#details-for-evaluators)

## What FallGuard is

FallGuard is an experimental prototype that identifies possible falls, alerts the caregiver
and shows when monitoring stops working.

It combines signals from a phone, camera, FallGuard Edge board and Wear OS watch, and explains
each decision in the dashboard.

Everything runs in test mode, with team test data.

**Warning:** experimental prototype · no clinical validation · does not prevent falls · does
not trigger emergency services.

## Getting started

1. Open **/care**. If there is no session, FallGuard creates a test session.
2. A v1.2 test session is valid for **30 days**.
3. The demo carries **Ms. Cleusa**'s name and uses **team test data**.
4. In the dashboard you will find the **Diary**, **Insights**, **Sensors** and incident pages.
5. In the top corner, switch the language between **Português (BR)** and **English** whenever
   you need.

## Connecting devices

Open **/care** and click the **Sensors** chip in the header to see the QR code and pairing
links. The same QR code works for the phone in the browser and for the Android app. The
ambient camera has its own link in the same modal.

### Phone in the browser

1. In **/care**, click **Sensors**.
2. Point the phone camera at the QR code or copy the link.
3. Open the link in the phone browser.
4. Tap **Start** (or the start button on the capture screen) and keep the screen on.

### Android app

1. Install the FallGuard debug APK on the device. It is a debug build and is not in an app
   store.
2. Open the **FallGuard** app.
3. Tap **Ler QR do painel** (Read dashboard QR) and point at the QR code in **/care → Sensors**.
4. If you prefer, use **Colar link do QR** (Paste QR link) or fill in the fields manually.
5. Check the data and tap **Iniciar coleta** (Start collection).
6. To stop, tap **Parar coleta** (Stop collection).

### Wear OS watch

1. Install the watch debug app over **wireless debugging** (`adb pair`, `adb connect`,
   `adb install`; the commands are in `wear/README.md`).
2. In the phone app, after reading the QR code, tap **Enviar ao relógio** (Send to watch).
3. On the watch, the screen shows **Aguardando o celular** (Waiting for phone) and then
   **Pronto** (Ready).
4. Tap **Iniciar** (Start) on the watch. To stop, tap **Parar** (Stop).
5. The watch receives the session from the phone and keeps the session data in memory only.

### Ambient camera

1. Open **/spike** (or `/spike.html`) from the ambient camera link in **Sensors**.
2. Place the phone or notebook on a fixed spot facing the circulation area.
3. Tap **Ligar câmera** (Turn on camera) and allow camera access.
4. The image is analyzed on the device itself: only body points are drawn and **no image
   leaves the device**.
5. To stop, tap **Parar** (Stop).

### FallGuard Edge board

1. The FallGuard Edge board (ESP32-C3 + GY-521) is a bench proof of concept.
2. The **help button** sends a test help request to the dashboard.
3. The **"I am fine" button** sends the test check-in for the last known incident.
4. The board needs Wi-Fi, NTP and a test session configured. The physical buttons still depend
   on hardware validation.

## Reading the dashboard

- **Diary:** shows alerts and no-coverage periods, day by day. Use the filters **All**,
  **Falls and alerts**, **Help request**, **No coverage** and **Mobility (experimental)**.
- **Insights:** shows what the agents did during the week, attention items, records and the
  origin of the data.
- **Sensors chip:** in the header, each device type appears with an icon, name and dot.
  - **Filled green dot = active.**
  - **Hollow gray dot = no signal.**
  - **"×2" = two devices of the same type.** The tooltip and the modal list each device with
    its state.
  - Hover to see **active** or **no signal for X min**. Click to open the modal with the QR
    code and the device list.
  - Below 1440 px only the icon and dot appear; at 390 px, only the dots.
- **No coverage:** when no device is active, the amber badge **No coverage** appears.
  **No coverage never means "everything is fine".** Absence of signal is not safety.

## When an incident happens

1. FallGuard may ask the person for confirmation (test check-in).
2. If the person answers **I am fine (test)**, the incident is resolved.
3. If the person asks for help or does not answer within the test time, a test alert is sent
   to the dashboard.
4. In the dashboard, the alert appears in the Diary and on the incident page.
5. The caregiver taps **I saw the alert** and then **Resolved**, recording the reason.
6. In **How FallGuard decided**, the incident page shows the steps — coverage, evidence,
   fusion, alert and notices — with the rules used at each step.

**Received ≠ seen ≠ resolved.** Seeing the alert is not the same as resolving the incident.

## Asking for help and "I am fine"

- On **/care**, use **Ask for help (test)** to create a test alert without sensors. The same
  request is in the session menu.
- On the incident page or active alert, use **I am fine (test)** or **I need help (test)** when
  the check-in is available.
- On the FallGuard Edge board, the help button and the "I am fine" button do the same test
  request or check-in.
- None of this triggers real emergency services.

## Email and WhatsApp notices

- When an incident opens, FallGuard may send test notices by email and WhatsApp.
- Notices go **only to team email addresses and phone numbers**.
- WhatsApp uses the **360dialog sandbox**, which has a fixed limit of **200 messages** and may
  be exhausted.
- The dashboard shows the status of each delivery: **sent**, **queued** or **failed**. The
  failure reason appears in **View technical details**.
- If the sandbox limit is reached, the delivery appears as **failed** with the reason
  **sandbox limit reached**.
- **Sent** does not mean **received** or **acknowledged**.

## Privacy and limitations

- The ambient camera analyzes posture on the device itself. Only body points are drawn and no
  image goes to the server.
- Browser capture and the camera do not send video; the browser sends features only.
- **Mobility** (steps, cadence, trends) is **experimental** and is fed only by browser
  capture. The native Android and Wear OS apps **do not feed mobility**.
- The badges mean:
  - **LIVE:** worked with a real device or input.
  - **REPLAY:** playback of an authorized file.
  - **SYNTHETIC:** data generated for testing.
- No badge is clinical validation. The debug Android app built without
  `-PfgLiveCapture=true` sends evidence labeled **SYNTHETIC**.
- The prototype has no clinical validation, does not prevent falls, does not replace human
  supervision and does not trigger emergency services.
- The Wear OS watch and the FallGuard Edge board are still experimental.

## Common problems

- **Black camera:** check whether another tab or app is using the camera; allow camera access
  in the browser settings; reload the page and tap **Turn on camera** again. Use an updated
  browser and keep the page open.
- **Device does not appear in Sensors:** confirm that the device started collection and is in
  the same session. The chip only shows devices that have already sent a signal. Reload the
  dashboard or open **Sensors** to see the state; without a signal, the device may appear with
  a hollow dot.
- **Expired session:** v1.2 test sessions last 30 days. If the session expires, open **/care**
  to create another one and pair the devices again.
- **Notice did not arrive:** check the status in the dashboard (sent, queued or failed).
  WhatsApp uses the 360dialog sandbox with a 200-message limit and may be exhausted; notices
  go only to team addresses and numbers. Also check the spam folder.
- **Android app blocked by Play Protect or Automatic Blocker:** the APK is a debug build and
  is not in the Play Store. If installation is blocked, allow installing unknown apps for
  that file or temporarily disable verification, and install only the APK built by the team.
  Do not download an APK from another source.
- **Watch does not receive the session:** in the phone app, tap **Send to watch** with the app
  open; confirm that the watch is paired and has the FallGuard app installed.

## Details for evaluators

- [Technology (/technology)](/technology)
- [Benchmark (/benchmark)](/benchmark)
- [README on GitHub](https://github.com/Ralado51/fallguard/blob/main/README.md)
- [Traceability (TRACEABILITY) on GitHub](https://github.com/Ralado51/fallguard/blob/main/docs/TRACEABILITY.md)
- [Limitations (LIMITATIONS) on GitHub](https://github.com/Ralado51/fallguard/blob/main/docs/LIMITATIONS.md)

The README explains how to run the project locally. TRACEABILITY shows the status of each
requirement and the tests. LIMITATIONS lists what has not been verified yet. The
**/technology** page and **/benchmark** are on the site itself.
