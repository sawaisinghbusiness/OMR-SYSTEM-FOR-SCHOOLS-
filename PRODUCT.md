# Bhaskar OMR desk

An operational examination workspace for Bhaskar Classes, Barmer. Scan physical answer sheets, match roll numbers against a test roster, review uncertain readings and export ranked results. Single-institute trial. No unsupported accuracy promises, live WhatsApp delivery or payment features.

Current delivery: an offline Windows desktop application, with native scan-folder selection, a private embedded checking worker, local SQLite/files, computer-bound activation, backup/recovery and individual Test Performance Statement PDFs. No hosted database or storage service is required. See backend `docs/OFFLINE-DESKTOP-REVIEW.md` for the authoritative built/pending boundary. Browser mode remains a development convenience.

Physical template capacity and scored questions are separate: 100 printed positions can support an 80-question test. Empty-answer deductions and a marked fifth option have separate semantics. First run requires a local student CSV import. Results must be finalised before individual PDFs are enabled; answer-key changes invalidate finalisation.

The supplied reference has 100 questions, five numbered choices, five roll digits and a two-digit T.NO. Fifth-option policy is explicit. Generated templates have square markers and a version fingerprint. Old printed forms are not calibrated by this implementation.
