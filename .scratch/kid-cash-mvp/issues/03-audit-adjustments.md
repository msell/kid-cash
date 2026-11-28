# 03: Adjust a balance with an audit trail

**What to build:** A parent corrects a balance from the kid’s ledger while preserving its original history.

**Blocked by:** 01 — Sign in and record the first award

**Status:** resolved

- [x] An adjustment can increase or decrease the balance, requires a reason, and can optionally reference an earlier entry in the same kid’s ledger.
- [x] A linked correction preserves the earlier entry. A standalone correction works without a reference.
- [x] The adjustment records the parent, recording time, and effective date. It appears after reload, and replay produces the corrected balance.

## Answer

Parents can record a signed adjustment from the kid’s ledger, provide a reason and effective date, and optionally link to an existing entry in that ledger. The adjustment adds a new audit entry and leaves the referenced entry intact.

### Verification

- Chrome recorded a linked debit and a standalone credit. Both appeared after reload with the expected balance, and the link opened the original entry.
- The API rejected missing reasons, zero amounts, references to a different kid, and anonymous writes. Repeating the same request preserved a single adjustment and its server-recorded attribution.
- A fresh household Durable Object rebuilt the identical ledger and balance from only the persisted sync-backend events.
