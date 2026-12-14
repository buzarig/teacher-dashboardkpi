# Demo deployment checklist

Developer checklist for the demo deployment. The demo is set up exactly like the Teacher's own installation, plus seed data. It is also where the items that can only be checked against real Google, Vercel and Neon services (V1–V7) are verified.

## 1. Set up the demo like the Teacher's setup

- [ ] Follow `README.md` steps 1–5 as the Teacher would, with no shortcuts:
  - Deploy Button → a new copy of the repository and a new Vercel project;
  - Neon through the deploy flow: Free plan, region Europe (Frankfurt) `aws-eu-central-1`;
  - `ADMIN_PASSWORD` in the deploy form; `SYNC_SECRET` generated on the Forms page, set in Vercel, then Redeploy;
  - your own standalone Apps Script project with `apps-script/Sync.gs`, the Script Properties `APP_URL` and `SYNC_SECRET`, `checkSetup`, `installTrigger`;
  - your own test Google Form, connected in the app by its editor link, then `syncNow`.
- [ ] The schema was created by the Vercel build (build log shows the migrator); no command was run by hand.

## 2. Seed data

- [ ] After cloning, run `npm run setup:local` once. It keeps local tool files out of commits in this clone.
- [ ] In a local clone linked to the demo project (`vercel link`), run `vercel env pull .env.local`.
- [ ] Run `npm run seed`. Check that the printed target database host is the demo Neon database before confirming.
  - Run it only against the demo database, never against a Teacher's database.
  - The seed is never run by a build or deploy step; it is a manual developer command only.
  - Re-running replaces the previous seed data and keeps real Submissions.
- [ ] Submit the test Form under your own name, not a seed Student's name, so that real and seed data do not mix when the seed is re-run.

## 3. Items to verify on the demo (V1–V7)

| ID | What | How | Fallback if false | Done |
|---|---|---|---|---|
| V1 | Editing a Submission in Google Forms updates `FormResponse.getTimestamp()` | Edit a test Submission; check that the next run detects it and the Dossier shows the new Answers | The daily full reconciliation re-sends Submissions with a different timestamp; if the timestamp does not change at all, edits are not detected (document as a limitation) | [ ] |
| V2 | `getItemResponses()` omits unanswered questions | Submit with an optional question left empty | None needed; the app stores what is returned | [ ] |
| V3 | Inclusiveness of `getResponses(timestamp)` | Not needed for correctness (overlap window plus the list of already stored ids) | — | [ ] |
| V4 | The "Google hasn't verified this app" screen during authorization | Take the screenshot for the README during `checkSetup` | — | [ ] |
| V5 | Neon compute suspends between heartbeats; monthly CU-hours match the budget | Neon console → Monitoring over a few idle hours (see section 7) | Lower `idleTimeoutMillis`; check for stray connections | [ ] |
| V6 | Deploy Button parameter `stores` vs `products` adds the Neon step | Click both variants once (see section 5) | README fallback: Vercel → Storage → Connect Database → Neon | [ ] |
| V7 | `Utilities.computeDigest` + `base64EncodeWebSafe`, `getKeys`/`setProperties` behave as used in `Sync.gs` | First real run; inspect the Script Properties | Store full `responseId`s with a lower cap | [ ] |

## 4. End-to-end check

- [ ] Fill in the test Form as a student. After the next Sync (within about 10 minutes, or at once after `syncNow`), the Submission appears in the matching Dossier.
- [ ] The "last Sync" indicator in the app updates after that Sync.

## 5. Deploy Button variants (V6)

- [ ] Test the README link as committed (parameter `stores`).
- [ ] Test the same link with the parameter name `stores` replaced by `products` (the form used by Neon's own template), with the same encoded value.
- [ ] Keep the variant that shows the Neon step in the README. If neither does, keep the README's "Storage → Connect Database → Neon" fallback as the main path.

## 6. README screenshots

- [ ] Fill every screenshot placeholder in `README.md`: `grep -n "TODO: додати знімок" README.md` lists them.
- [ ] Save each image under `docs/screenshots/` with the file name used by its image link, then remove the TODO comment below it.
- [ ] Hide secret values (`SYNC_SECRET`, the password) and real student data in every screenshot. Use the demo with seed data.
- [ ] Include the "unverified app" authorization screen (V4) and the `syncNow` function dropdown with the Run button.

## 7. Neon CU-hours (V5)

- [ ] Leave the demo idle (no Submissions, no app use) for a few hours.
- [ ] Neon console → Monitoring: compute should run briefly around each hourly heartbeat and suspend in between. Expect about 2 hours of uptime per idle day at 0.25 CU.
- [ ] After a few days of normal use, check that the projected monthly CU-hours stay well below the 100 CU-hour Free allowance (a typical month is estimated at about 30 CU-hours).

## 8. Before the first public push

Run these checks before the repository is first pushed to the public GitHub repository.

- [ ] The history contains none of the local working documents (the paths listed under "local working material" in `.gitignore`). This must print nothing:

  ```sh
  git log --all --stat -- $(sed -n '/^# local working material/,$p' .gitignore | grep -v '^#')
  ```

- [ ] No commit message matches the deny-list: from the repository root, run the `run:` script of the `deny-list` step in `.github/workflows/ci.yml` with `DENY_LIST_B64` set to the value in that step. Without the event variables it checks every commit reachable from `HEAD`; repeat it for every branch that will be pushed.
- [ ] If either check finds anything, rewrite the still-unpublished history (for example, recreate the initial commit without the local working documents), then force-push once.
