# 04: Invite and remove a parent

**What to build:** The household owner invites a parent to collaborate and can later revoke their access.

**Blocked by:** 01 — Sign in and record the first award

**Status:** resolved

- [x] Only the household owner manages invitations and membership. An invitation is single-use, expires after seven days, and can be redeemed only by a parent signed in with the invited email.
- [x] A parent account can belong to only one household.
- [x] An invited parent can manage kid profiles and record ledger entries. Both parents see the shared ledger and can identify who recorded an entry.
- [x] Removing the invited parent revokes household reads, sync, and writes, including a save attempted from an already-open page. Their past entries retain attribution.

## Answer

The owner creates an invitation link to send to the invited parent. The parent signs in with the invited email and accepts the link to join. The household shows who recorded each entry after the parent loses access.

### Verification

- Chrome and the Worker API verified email-bound, single-use redemption, one household per account, owner-only membership changes, and a shared ledger.
- Removing a parent denied subsequent reads and writes and rejected a save whose request body finished arriving after removal. Existing entries still showed the former parent’s email.
- The Supabase invitation procedure rejected an expired invitation and issued new invitations with a seven-day lifetime.
