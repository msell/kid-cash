# 02: Record spending

**What to build:** A parent records spending from the dashboard and can add context to awards and spends.

**Blocked by:** None. [Ticket 01](01-first-award.md) is resolved.

**Status:** ready-for-agent

- [ ] A spend reduces the kid’s USD balance by the recorded amount. A $5 spend against a $3 balance saves and leaves a balance of −$2.
- [ ] Awards and spends accept an optional description and an effective date that defaults to today on the recording device and can be backdated.
- [ ] The ledger shows the same effective calendar date in different time zones while preserving the actual recording time and parent attribution.
- [ ] Spends use the same server acceptance rules as awards. The entry and updated balance persist across reload.
