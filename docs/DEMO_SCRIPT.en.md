# Demo video script (PRD §14)

> **English translation of the Portuguese original; the Portuguese version is the reference. Not reviewed by a native speaker.**

Guide for recording the public demo. **No invented metrics**: only show numbers that appear
on screen at recording time (e.g. benchmark counts) and say they come from SYNTHETIC
scenarios. Narration must be by a **real person** (AI-generated voice is forbidden by the
official rules and makes the submission ineligible). Speak in your native language.

## Positioning and central moment

Positioning: **fall detectors fail silently**; FallGuard shows when nobody is being observed
and closes the loop with a person. No claim of superior detection, prevention or clinical
validation.

**Central moment of the video (LIVE):** with the ESP32-C3 + MPU-6050 board on and `/care`
showing v2 coverage (ACCEL/GYRO) as **Available** (real heartbeat, C06/C07), turn the board off
live and show the dashboard go **Available → Degraded → No coverage** (C06/C07, LIVE) — no
signal is not “all fine”. Then show the test alert cycle (received ≠ acknowledged ≠ resolved).
No performance numbers are invented.

## Suggested time per scene

Editing target ~4 min (adjust to the official duration in the Submission guide; **do not**
invent measured times — this is only a recording script). Cut only dead time.

| Scene | Screen | Suggested time | Content |
|---|---|---|---|
| 1 | Camera/speech + `/` | 0:00–0:20 | Problem: older person living alone, caregiver; prototype warning |
| 2 | Repository/`git log` | 0:20–0:50 | Step by step of the build and use of Nexus (model/agent) |
| 3 | `/` (home) | 0:50–1:00 | Hero, 3 steps, LIVE/REPLAY/SYNTHETIC badges and warning |
| 4 | `/demo` | 1:00–1:25 | Isolated session, manual test help request and the "Run one-click SYNTHETIC demo" button (goes to `/care`) |
| 5 | `/spike.html` | 1:25–2:10 | Real/labelled input, quality, evidence and delivery state |
| 6 | `/monitor` | 2:10–2:35 | SYNTHETIC IMU replay, window analysis and delivery |
| 7 | `/care` | 2:35–3:15 | Coverage, real-time incident, check-in, acknowledge, resolve |
| 8 | `/incidents/{id}` | 3:15–3:30 | Timeline: evidence, fusion, transitions and actor |
| 9 | `/benchmark` | 3:30–3:50 | SYNTHETIC label, denominators, errors and limitations |
| 10 | Closing speech | 3:50–4:15 | Mandatory Nexus sentence + example; closing and limitations |

## Before recording (checklist)

- [ ] Confirm the final rules in the Submission guide (duration, format, submission).
- [ ] Decide the authorised real input: **HV-01 still pending**. PRD §14 leaves open whether
      an authorised replay counts as "real input"; until confirmed, prefer a safe authorised
      recording with consent (e.g. a controlled transition onto a mat, **no provoked physical
      fall** — PRD §2) registered in the manifest.
- [ ] Open the browser in a clean window, with no tabs showing tokens/credentials.
      Do not show DevTools with `localStorage` or the contents of `.env`.
- [ ] Keep the "TEST MODE · experimental prototype · no clinical validation" banner visible.
- [ ] Do not promise prevention, diagnosis, universal detection, 24/7 or real emergency response.
- [ ] If using the synthetic fixture as support, say out loud that it is SYNTHETIC.

## Where each input label appears

| Screen | Label | What to show/say |
|---|---|---|
| `/` | `LIVE`, `REPLAY`, `SYNTHETIC` badges in the 3 steps | Explain that every input is labelled |
| `/spike.html` | `InputModeBadge` + "REPLAY/SYNTHETIC/LIVE input" text in the source identity block; status "REPLAY · …" or "LIVE · webcam" | When choosing a video: label and provenance come from the **manifest** (hash); a file outside the manifest appears as REPLAY from an **unverified source**. Webcam appears as **LIVE** after explicit permission |
| `/monitor` | Badge in the "Input" block (`SYNTHETIC`, `REPLAY` or `LIVE`) + ID/provenance | Synthetic IMU fixture: **SYNTHETIC** badge and provenance `manifest:synthetic-imu-impact-v1@sha256:…` |
| `/benchmark` | `SYNTHETIC` badge + "Input: SYNTHETIC" | Make clear the scenarios are synthetic and do not measure clinical performance |
| `/care` and `/incidents/{id}` | Timeline shows each evidence's `input_mode` (`LIVE`/`REPLAY`/`SYNTHETIC`) | Read the mode together with the source and detector |

## Mandatory structure (4 sections)

### Section 1 — The problem

- Home screen `/` (optional) or direct speech to camera.
- Who is affected: older person living alone and family caregiver.
- Task they face today: knowing that a possible incident happened, understanding the evidence
  and whether someone received/acknowledged the request — without confusing "no signal" with
  "no risk".
- Say: experimental prototype, not a medical device, does not replace supervision.

### Section 2 — Step by step and Nexus usage

- Briefly show the public repository and `git log --oneline` (without opening secrets).
- Tell how Nexus (Nexus Auto) and the code agent were used in development: ADRs, vertical
  slice, tests, audit fixes, documentation.
- Cite the chosen model/agent as shown in the Nexus panel (see `docs/BUILD_EVIDENCE.md`, still
  with `PENDING` fields — fill in before recording).
- Do not read consumption/cost numbers aloud if the private screenshot is not redacted.

### Section 3 — Working demo with real input

Suggested sequence of screens and actions (do not cut to look faster; cut only dead time):

1. **`/` (home):** show the prototype warning and the 3-step explanation; click "Open the demo".
2. **`/demo`:** show the isolated session created without login (fictional subject, no personal
   data). Optional: click "Ask for help (test, no sensors)" and show the test incident created.
3. **`/spike.html`:** (a) show the model status and the webcam button; (b) choose the
   authorised video — read aloud the **REPLAY** or **SYNTHETIC** label and the manifest
   provenance; (c) or enable the webcam (**LIVE**) and stop afterwards, showing the camera is
   released; (d) if candidate evidence appears, show the delivery state ("received by the
   server → incident …" or "DELIVERY FAILED" if the backend is down). Do not force detection:
   if the real input does not generate a candidate, say it is an honest negative result.
4. **`/care` (from the one-click flow):** guided alternative — in `/demo`, click "Run
   one-click SYNTHETIC demo": it sends a visual and an IMU evidence in the same window
   (fusion), opens `/care` with the incident in CHECK_IN and the timeline shows
   `fusion:candidate_pair` and the **SYNTHETIC** badges; "Restart demo" clears the state.
   State out loud that this is SYNTHETIC data, not real detection.
5. **`/monitor`:** choose the synthetic IMU fixture (`data/samples/synthetic-imu-impact.csv`,
   generated by `npm run fixtures`). Show the **SYNTHETIC** badge, the window analysis
   (effective rate, acceleration/angular peak, recovery) and the delivery. Optional: also show
   an invalid window (gap) as **INVALID** with reason (RF07).
6. **`/care`:** show sensor coverage (AVAILABLE/DEGRADED/UNAVAILABLE/NO COVERAGE) and the
   incident in real time. Demonstrate the cycle: test check-in ("I'm fine" or "I need help"),
   automatic technical receipt in the panel, "Acknowledge alert" (say it does not mean
   attendance) and "Record resolution" with reason.
7. **`/incidents/{id}`:** open the full timeline: evidence (source, mode, detector, quality),
   fusion (rules used) and transitions with actor, rule and time.
8. **`/benchmark`:** show the **SYNTHETIC** badge, denominators (6 FALL / 6 ADL), TP/FP/FN/TN
   matrix, errors per scenario, reproduction command and limitations. Say these are synthetic
   scenarios and there is no licensed dataset nor human validation yet.
9. (Optional) **Degraded coverage:** stop the spike camera/tab and show `/care` change to
   UNAVAILABLE/NO COVERAGE while the incident stays open.

Do not show: session token, `localStorage`, `.env` file, panel screenshots with unredacted
sensitive data.

### Section 4 — Favourite Nexus feature

- Say exactly, **with a human voice** (AI-generated narration is forbidden): **"My favorite
  feature about Fireworks Nexus is…"** and complete it with the feature chosen by the owner.
- End with **a concrete example from the build** (e.g. show a real commit/file and how the
  agent helped implement/fix it), without inventing numbers.

## Closing (mandatory)

- Reinforce: experimental prototype; **not a medical device**; no clinical validation; no real
  emergency contact was triggered; limitations in `docs/LIMITATIONS.md`.
- Show the public demo link (when published by the PO) and the public repository.

## Pending before the final recording

- HV-01 (authorised real input crossing pose → detector → evidence → incident → /care).
- HV-08 (video with human narration checked against the Submission guide).
- Fill in `docs/BUILD_EVIDENCE.md` (Nexus usage, model/agent, private screenshot).
- Confirm duration/format and submission steps in the Submission guide.
