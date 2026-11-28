# 06: Archive and restore a kid profile

**What to build:** A parent archives a kid profile while retaining its ledger and can restore it later.

**Blocked by:** 05 — Share one kid’s balance and history

**Status:** resolved

- [x] A household parent can archive a kid profile. It leaves the active dashboard, and its existing share link is revoked.
- [x] Parents can review the archived ledger with balances, entries, and attribution preserved.
- [x] A household parent can restore the profile to the active dashboard. The old link stays revoked, and a fresh link can be created.

## Answer

Archived kid profiles appear in a separate list with their balances and attributed ledger entries. Archiving revokes the share link in the same ledger event. Restoring the profile allows a fresh link.

### Verification

- Chrome verified that archiving moved the profile out of the active list and preserved the ledger across a reload. The Worker rejected a new award while the profile was archived.
- Restoring the profile allowed a new share link. The old link stayed revoked across restoration and a cold replay.
