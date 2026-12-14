# "Quiet" Sync to stay within the Neon Free compute allowance

The Sync script checks Google every 5 minutes but contacts the app only when it has new or edited Submissions, when a Form's error state changes, or when 60 minutes have passed since the last contact (heartbeat); the app warns about a broken Sync only after 2 hours without contact. We chose this because Neon Free gives 100 CU-hours per project per month and suspends compute only after 5 idle minutes, so contacting the app every 5 minutes would keep the database awake all month (≈180 CU-hours) and suspend the teacher's app until the next month; quiet mode is estimated at ≈30–56 CU-hours. A paid database was ruled out by the project owner. Consequences that look like bugs but are intended: "last Sync" routinely shows up to 60 minutes ago, and a newly connected or disconnected Form takes effect within about an hour unless the teacher runs `syncNow` by hand in the Apps Script editor. On a paid database this policy can be relaxed without touching the contract in ADR-0002.

## Considered Options

- **Contact the app on every 5-minute run** — rejected: exhausts Neon Free mid-month.
- **Paid Neon plan (or Railway Hobby)** — rejected: the teacher should not pay for hosting.
- **Slower trigger (15–30 min) contacting every run** — rejected: up to 30 minutes latency and still ≈60–90 CU-hours.
- **"Sync now" button calling an Apps Script web app** — rejected: extra deployment step, a public endpoint, and likely blocked by university Google Workspace policies.
