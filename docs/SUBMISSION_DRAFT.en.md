# Submission draft — FallGuard (TEST mode)

> **English translation of the Portuguese original; the Portuguese version is the reference. Not reviewed by a native speaker.**

> Draft for human review. **It contains no invented numbers, performance metrics, testimonials or
> results.** Fill in the placeholders before submitting; do not publish anything that has not
> been checked. The final version must reflect only what has been verified.

## Name and short sentence

- Name: **FallGuard** (working name)
- Sentence: *Fall detectors fail silently. FallGuard shows the caregiver when nobody is being
  observed and closes the loop with a person.*

## What it is

FallGuard is an **experimental prototype** for identifying possible falls and coordinating a
response. It does **not** position itself as “one more fall detector”: detectors fail silently
(off the body, no battery, no signal). FallGuard shows the caregiver when nobody is being
observed and closes the loop with a person (received ≠ acknowledged ≠ resolved), combining
visual evidence (pose estimated **locally in the browser**) and inertial evidence (replay of
an IMU series), with a deterministic late-fusion engine and per-modality coverage.

**It is not a medical device**, does not prevent falls, does not trigger real emergency
services and has no clinical validation. Everything runs in test mode, with fictional and
synthetic data. No dataset or human recording is redistributed in the repository.

## The 4 layers

```
1. Accompanied person     Galaxy [LIVE] · Watch [in test] · FallGuard Edge [LIVE]
        ↓
2. Multimodal fusion      Vision [LIVE] · motion [LIVE] · context [experimental]
        ↓
3. FallGuard Intelligence Mobility and trends [synthetic · experimental] · Incidents [LIVE]
        ↓
4. Caregiver              Understandable information and traceable evidence [LIVE]
```

Legend: **LIVE** = worked with a real device · **in test / experimental / synthetic** = not yet validated in real use.
FallGuard Edge = ESP32-C3 + GY-521 board.

## Why one more?

- **It shows when it is not watching:** no signal is not “all fine”; the dashboard shows the gap.
- **It uses what is already at home:** phone, camera with body points only and a low-cost sensor.
- **It closes the loop with a person:** received ≠ acknowledged ≠ resolved.

Problem context (not proof of FallGuard): among people over 90 who fell, 80% could not get up
in at least one fall and 30% stayed on the floor for 1 h or more, and adherence to alarms is low
(Fleming & Brayne, BMJ 2008;337:a2227, doi:10.1136/bmj.a2227); in England, only 6% of 3,091
older people reported using a personal alarm (Nyman & Victor, Ageing & Society 2012,
doi:10.1017/S0144686X12000803). These numbers describe the problem; FallGuard **has not been
clinically validated**.

## How it works

1. **Local capture** — in `/spike.html`, an authorised video or the webcam is processed by
   MediaPipe inside the browser; no frame leaves the device. In `/monitor`, an IMU series is
   analysed locally.
2. **Labelled evidence** — every input is labelled by the manifest (file hash) and always
   shown with a distinct badge and text:
   - **LIVE** — webcam/live capture after explicit permission;
   - **REPLAY** — authorised local file; outside the manifest it appears as an unverified source;
   - **SYNTHETIC** — authorial synthetic fixtures (video and IMU series), never presented as
     human validation.
3. **Deterministic late fusion** — vision and IMU evidence from the same session/subject, with
   valid quality and in the same time window, are associated in the same incident; a divergent
   signal keeps the uncertainty and does not automatically cancel the alert.
4. **Coverage** — the interface shows, per modality, available, degraded, unavailable or
   unknown, and warns "no coverage" when no sensor is observing. Absence of signal never means
   "the person is safe".
5. **Incident lifecycle and caregiver panel** — in `/care` and `/incidents/{id}`, the incident
   appears in real time (SSE): test check-in, test alert, technical receipt, caregiver
   acknowledgement and resolution with reason, all in the append-only timeline.
6. **Privacy** — what leaves the browser is only summarised evidence (numeric features, kind,
   detector version, provenance and timestamps), heartbeats and session actions; no video,
   audio or file name. The test session is ephemeral (expires in 24 h and is deleted with its
   data).

## What was built (for the submission text)

- Web application (React/TypeScript/Vite) with routes `/`, `/demo`, `/monitor`, `/care`,
  `/incidents/{id}`, `/benchmark` and `/spike.html`.
- FastAPI backend on PostgreSQL with semantic evidence validation, idempotency, deterministic
  late fusion, per-modality coverage, incident lifecycle, SSE and a reproducible benchmark
  with synthetic scenarios.
- Docker Compose deployment behind a shared Traefik (nginx + HTTPS), with preflight/smoke
  scripts, per-IP rate limiting and TLS guidance.
- Automated tests (backend against real PostgreSQL, web unit tests and E2E in headless
  Chromium) — exact counts are available via `tools/collect_build_facts.sh`.
- Experimental ESP32-C3 + MPU-6050 firmware **partially exercised in hardware (Wi-Fi, NTP
  and heartbeat v2 accepted; LIVE evidence not exercised)**.

## Limitations (always declare)

- Experimental prototype, no clinical validation and no validation with real people
  (HV-01…HV-08 pending); tests use synthetic fixtures or a fake camera.
- The visual detector and fusion were exercised only with synthetic data; there is no
  licensed paired dataset and no claim of validated fusion gain.
- The board firmware is an experimental prototype, **partially exercised in hardware
  (Wi-Fi, NTP and heartbeat v2 accepted; LIVE evidence not exercised)**; there is no real
  LIVE IMU source in use.
- Full limitations: `docs/LIMITATIONS.md` (Portuguese) and `docs/LIMITATIONS.en.md` (summary).

## Media and figures

Diagrams (architecture, coverage states, incident lifecycle) and **SYNTHETIC**-labelled
screenshots of `/demo`, `/care` and `/monitor`: [docs/MEDIA.md](MEDIA.md) (Portuguese). The
video (human narration) and board photo are added by the PO **outside Git**; the placeholder
with alt text is in `docs/MEDIA.md` and the page stays intact if the files are missing.

## Nexus usage and links (to be filled in)

- [TO FILL: proof of Nexus usage — chosen model/agent, how it was used and an example from the
  build; keep private proof outside the repository]
- [TO FILL: video link — human narration, no AI-generated voice, with real input]
- [TO FILL: deployment link — public demo URL]

## Checklist before submitting

- [ ] Check the final rules (video duration/format, description, submission) in the Submission guide.
- [ ] Review this text removing any unverified statement.
- [ ] Confirm there are no secrets, real domain, personal data or invented Nexus usage.
- [ ] Confirm the `[TO FILL: ...]` placeholders were replaced only with facts.

## Media placeholders (added outside Git by the PO)

The video and the board photo are **not** in this public repository. When available, the PO
adds them outside Git and links them here; the page must keep working if the files are absent.

- Video (demo recording, human narration, real input): `[PO: add video link here]` — alt text:
  "FallGuard demo video — experimental prototype in test mode; no clinical validation".
- Photo of the ESP32-C3 + MPU-6050 board: `[PO: add photo link here]` — alt text:
  "Experimental ESP32-C3 board with MPU-6050 sensor wired for the FallGuard prototype".
