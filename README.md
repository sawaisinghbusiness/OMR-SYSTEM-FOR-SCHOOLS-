# Bhaskar OMR desk

Current edition: **offline Windows desktop**. The backend's `desktop.py` hosts this UI, the checking API and its worker in one application. No Supabase/Render account or hosted storage is needed. See backend `docs/OFFLINE-DESKTOP-REVIEW.md`, `docs/START-HERE-HI.md` and the current section of this repo's `HANDOVER.md`. Browser-only startup below is for development, not customer installation.

Plain HTML/CSS/JavaScript admin workspace. Run `node server.cjs` and open http://localhost:3500. Backend is the separate BACKEND-FOR-OMR-SYSTEM-WEB repository.

Local connection defaults to http://127.0.0.1:8100. Enter the random local admin token you configured in the backend .env file. No backend secrets belong in this repository. For production edit public config.js, use real Supabase Auth or an existing Firebase token bridge, and follow the backend deployment guide. The local trial is not connected to the live coaching student database.

Workflow: import student CSV → create test → download template → save set keys → upload PDF/ZIP → review uncertainty/duplicates → view/export results. Existing printed stock requires a calibrated template; the current engine reads its generated version-one forms.
