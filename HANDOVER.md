# Start here

## Current direction: offline desktop, superseding the cloud plan below

The current product installs on Windows and stores tests, roster and scans locally. Read backend `docs/OFFLINE-DESKTOP-REVIEW.md`, `docs/DESKTOP-BUILD.md`, `docs/OWNER-ACTIVATION.md` and the latest section of `docs/VERIFICATION.md` first. Supabase/Render credentials are **not required** for this edition. The older developer/cloud instructions below remain historical context.

Desktop entry: backend `desktop.py`. UI extensions: `desktop-ui.js` and `desktop.css`; `app.js` retains the evaluation/review workflow. Installed mode obtains its random session through the native bridge, disables `/local-session`, verifies a signed device licence, and starts its own API/worker/scanner intake. Customer data lives in `%LOCALAPPDATA%/Bhaskar OMR`.

The trial now separates template capacity from scored questions, adds an empty-answer penalty distinct from marked option 5, requires explicit T.NO. verification for relevant review findings, finalises results against the saved key revision and generates individual **Test Performance Statement** PDFs. Native backup and packaged recovery are available. First run needs a student CSV import.

Build 0.2.0 was frozen and its real executable passed eight workflow checks on the development computer. Inno compiled a setup, but Windows Application Control blocked starting that unsigned installer; installation, clean-machine compatibility and signed distribution remain unverified. No security policy was changed. Physical USB scanning, old circular-marker stock and automatic WhatsApp sending remain pending. Do not report those as working based on synthetic tests.

Preserve the same issuer public key when rebuilding. The private issuer key is outside both OMR repos; see the owner guide. Never bundle `.env`, student data, activation files or issuer tools.

## Earlier developer/browser setup

Local frontend: http://localhost:3500. Local backend: http://127.0.0.1:8100. Click **Open local trial**; this obtains a loopback-only session from the backend, without exposing a cloud secret. The local mode is disabled by production settings. Manual local-token entry remains available under Advanced details.

Open the labelled **Hindi practice · synthetic trial** test. Four sheets initially require review: duplicate roll on pages 1 and 5, double mark on page 3, faint answer/unknown roll on page 4. Page 2 scores 195.5 (98 correct, one wrong, one blank). Exclude one duplicate; verify the other; use the fixture truth before correcting flagged answers. Roll 10004 is available in the trial roster for the unknown-roll example. Samples are synthetic, not student records.

Backend folder: `C:/Users/ADMIN/Desktop/BACKEND FOR OMR SYSTEM`.
Read backend `docs/ARCHITECTURE.md`, `docs/DEPLOYMENT.md`, `docs/VERIFICATION.md`, and `docs/schema.sql`.

Production pending: backend database connection, Supabase backend secret, private bucket, chosen admin auth mode and Render service configuration. Never put backend secrets into public config.js. Existing Firebase integration requires a server-side service account and an authenticated token bridge; it has not been inserted into the coaching website.

Current OMR format: generated 50/100/120-question A4, numbered four/five options, 4–6 roll digits, two-digit test number, sets A–D, four square markers and fingerprint. Old circular-marker stock needs a separate measured calibration before use. The 200-question two-page workflow and WhatsApp delivery are pending.

## USB scanner follow-up

Answer-key upload is now the primary entry, followed by editable answers and explicit confirmation. Student upload accepts up to 100 separate files and retries only unsuccessful ones. Read backend docs/SCANNER.md for USB folder intake and optional NAPS2 direct-start setup. Local scanner connector runs on 127.0.0.1:8101; the page can pair with it from Upload sheets. Actual scanner hardware/driver verification remains pending.


## KV format update · 18 November 2026

Read backend docs/KV-REAL-SCAN-VALIDATION.md first. The supplied KV100 A–D sheets have 8 roll columns, CLASS and SECTION, distinct from the generated Bhaskar format. Select KV explicitly; match the printed class and save keys for the section. Importing a roster is optional only when explicit roll-only mode is selected. The competitor evaluation CSV is a comparison reference, never an official answer key or runtime input. Real scans and evaluation exports are local-only ignored files.
