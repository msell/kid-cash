# 05: Share one kid’s balance and history

**What to build:** A parent shares one kid’s balance and history using a revocable URL that opens without sign-in.

**Blocked by:** 02 — Record spending; 03 — Adjust a balance with an audit trail

**Status:** ready-for-agent

- [ ] A household parent can create an unguessable link with a chosen validity duration or no expiration. A parent can revoke or replace it, and the old link stops working.
- [ ] The unauthenticated view shows only the selected kid’s balance and read-only ledger. Entries show date, type, and amount. Award and spend descriptions are visible when present.
- [ ] Adjustment reasons and other household data are absent from the share response. Invalid, expired, revoked, and replaced links cannot read the ledger.
- [ ] The share endpoint validates the token and returns only fields allowed for that kid.
