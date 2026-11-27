# 01: Sign in and record the first award

**What to build:** A parent signs in, creates a household, adds a kid, and records an award that persists across reloads.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Use the pnpm workspace layout and backend choices in ADRs 0001–0003. Verify the end-to-end flow through Foldkit, Supabase Auth, and LiveStore.
- [ ] A parent can sign in with a short-lived email code and create one household.
- [ ] The parent can add a kid with an optional positive or negative initial USD balance, tracked to the cent. A nonzero amount appears as an opening balance entry. A zero balance starts with an empty ledger.
- [ ] The dashboard shows the active kid’s balance and offers Award. Selecting the kid opens their ledger.
- [ ] The server checks current household membership, derives the actor from the session, and confirms durable persistence before the web app shows Saved. A failed or offline write is never shown as saved.
- [ ] Reloading shows the award and updated balance. Replaying the household stream yields the same balance and ledger, including parent attribution. Verify unauthorized household reads and writes are denied.
