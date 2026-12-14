# Server-authoritative Sync contract, idempotent by responseId

On each contact the server tells the script, per Connected Form, its watermark (latest stored submission time), an overlap window and the `responseId`s already stored in that window; the script sends pending Submissions oldest-first and stops at the first failed request, and the server stores each batch in one transaction, keeping at most one Submission per `responseId`, with a daily full reconciliation. The server is the only source of truth for what is stored — the script's local cache (see ADR-0004) only decides *whether* to contact the app. We chose this so that missed deliveries recover automatically and a database restore or reconnect can never leave the script and the app disagreeing. **Correctness depends on ascending send order and stop-on-failure: do not parallelize sending or skip failed batches**, or Submissions will be lost silently. Because the contract lives in a script pasted into each teacher's account, changing it means every teacher must replace `Sync.gs`; requests carry `contractVersion` / `X-Sync-Script-Version`, and policy knobs (overlap, batch size, full scan) are server-controlled so they can change without a script update.

## Considered Options

- **Re-send everything on every contact, dedupe on the server** — rejected: wastes Apps Script runtime and database compute.
- **Script-side cursor or delivered-id set as the source of truth** — rejected: Script Properties' 9 KB per-value limit, and it goes wrong after a database restore.
- **Server returns all stored ids on every contact** — rejected: payload grows without bound.
