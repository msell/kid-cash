# 05: Share one kid’s balance and history

**What to build:** A parent shares one kid’s balance and history using a revocable URL that opens without sign-in.

**Blocked by:** 02 — Record spending; 03 — Adjust a balance with an audit trail

**Status:** resolved

- [x] A household parent can create an unguessable link with a chosen validity duration or no expiration. A parent can revoke or replace it, and the old link stops working.
- [x] The unauthenticated view shows only the selected kid’s balance and read-only ledger. Entries show date, type, and amount. Award and spend descriptions are visible when present.
- [x] Adjustment reasons and other household data are absent from the share response. Invalid, expired, revoked, and replaced links cannot read the ledger.
- [x] The share endpoint validates the token and returns only fields allowed for that kid.

## Answer

Either parent can create a link valid for one, seven, or thirty days, or choose no expiration. The public response includes one kid’s name, balance, ledger dates, entry types and amounts, and award or spend descriptions.

### Verification

- Chrome opened and switched between public share links without a session. The Worker omitted other kids’ data, parent attribution, references, and adjustment reasons.
- The Worker rejected invalid, revoked, replaced, and expired links. A cold replay with the clock advanced retained a link with no expiration and reproduced its public ledger.
