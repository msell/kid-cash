# 02: Record spending

**What to build:** A parent records spending from the dashboard and can add context to awards and spends.

**Blocked by:** None. [Ticket 01](01-first-award.md) is resolved.

**Status:** resolved

- [x] A spend reduces the kid’s USD balance by the recorded amount. A $5 spend against a $3 balance saves and leaves a balance of −$2.
- [x] Awards and spends accept an optional description and an effective date that defaults to today on the recording device and can be backdated.
- [x] The ledger shows the same effective calendar date in different time zones while preserving the actual recording time and parent attribution.
- [x] Spends use the same server acceptance rules as awards. The entry and updated balance persist across reload.

## Answer

The dashboard records spending and lets parents backdate awards and spends. Both entry types use the same authenticated write path.

### Verification

- Chrome recorded a backdated $5 spend against a $3 balance and showed −$2 after save and reload. The ledger displayed February 29 in Honolulu and Kiritimati. The API preserved the actual recording time and signed-in parent ID.
- An offline submission only showed Saved after a successful retry. Replaying the same request ID returned the same ledger, and reusing it for an award returned 409. Invalid inputs, anonymous requests, and nonmember requests were rejected.
- A backdated award saved without a description and raised the balance by the recorded amount.
