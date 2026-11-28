# 01: Sign in and record the first award

**What to build:** A parent signs in, creates a household, adds a kid, and records an award that persists across reloads.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] Use the pnpm workspace layout and backend choices in ADRs 0001–0003. Verify the end-to-end flow through Foldkit, Supabase Auth, and LiveStore.
- [x] A parent can sign in with a short-lived email code and create one household.
- [x] The parent can add a kid with an optional positive or negative initial USD balance, tracked to the cent. A nonzero amount appears as an opening balance entry. A zero balance starts with an empty ledger.
- [x] The dashboard shows the active kid’s balance and offers Award. Selecting the kid opens their ledger.
- [x] The server checks current household membership, derives the actor from the session, and confirms durable persistence before the web app shows Saved. A failed or offline write is never shown as saved.
- [x] Reloading shows the award and updated balance. Replaying the household stream yields the same balance and ledger, including parent attribution. Verify unauthorized household reads and writes are denied.

## Verification

- A Chrome run through Foldkit, Supabase Auth and Postgres, and Wrangler's SQLite-backed LiveStore Durable Objects covered the six-digit email code, one household per parent, positive, negative and zero opening balances, and award persistence after reload. An offline attempt did not display Saved. Retrying online saved the award once.
- A fresh household Durable Object rebuilt the exact balances and ledger entries from only the persisted sync-backend event stream, including effective dates, recording times, and parent attribution.
- Anonymous reads and writes returned 401. Signed-in nonmembers and a previously authorized parent making a new request after membership removal received 403. The server used the session parent ID even when the request supplied a different parent ID. Repeating the same award request left the ledger unchanged.
- `pnpm typecheck` and `pnpm build` passed. Verification used isolated local services and a Worker deployment dry run.
