# Sync via a polling, standalone Google Apps Script

Submissions reach the app through a single standalone Apps Script that the teacher installs and authorizes once in her own Google account; every 5 minutes it reads all Connected Forms with `FormApp.openById` and POSTs new Submissions to the app, authenticated by `SYNC_SECRET`. We chose this because the app is self-hosted by a non-programmer teacher, and any approach that requires a Google Cloud project, an OAuth client and a consent screen is a setup step she cannot be expected to complete. The app therefore never holds Google credentials, and data arrives minutes late rather than instantly.

## Considered Options

- **Google Forms API with OAuth, pulled by the app** — rejected: needs a GCP project, OAuth client and token refresh per deployment, plus a scheduled job in the app.
- **Per-Form `onFormSubmit` installable trigger** — rejected: instant, but the script must be set up per Form (no connecting Forms from the app UI) and missed deliveries are never retried.
- **Google Sheets as an intermediate store** — rejected: adds a second copy of the data and the same credential problem to read it.
