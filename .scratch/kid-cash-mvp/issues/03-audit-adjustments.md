# 03: Adjust a balance with an audit trail

**What to build:** A parent corrects a balance from the kid’s ledger while preserving its original history.

**Blocked by:** 01 — Sign in and record the first award

**Status:** ready-for-agent

- [ ] An adjustment can increase or decrease the balance, requires a reason, and can optionally reference an earlier entry in the same kid’s ledger.
- [ ] A linked correction preserves the earlier entry. A standalone correction works without a reference.
- [ ] The adjustment records the parent, recording time, and effective date. It appears after reload, and replay produces the corrected balance.
