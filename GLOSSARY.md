# Kid Cash

Kid Cash helps parents collaborate on rewarding their kids and tracking what each kid has available.

## Language

**Household**  
The shared space where parents manage kid profiles and track their rewards. Anyone who verifies their email can create a household, and joining an existing household requires an invitation from its owner.

**Parent**  
A member of one household in the MVP who signs in with a short-lived email code, manages kid profiles, and records ledger entries. Removing a parent revokes household access and preserves attribution on their past entries.

**Household owner**  
The parent who created the household and manages invitations and membership.

**Parent invitation**  
A single-use link from the household owner that expires after seven days. It grants household membership when the recipient signs in with the invited email address.

**Kid profile**  
A household record that holds a kid’s reward balances and ledger history. A parent can set the initial money balance when creating the profile.

**Archived kid profile**  
A kid profile removed from the active list by archiving. Archiving revokes its share link. Either parent can review the preserved ledger, restore the profile, and create a fresh link after restoration.

**Initial balance**  
The money balance a parent sets when adding a kid. It can represent money the parents already owe the kid or money the kid already owes.

**Opening balance**  
The ledger entry that records a nonzero initial balance and appears in the share view. A kid profile created with a zero balance starts with an empty ledger.

**Share view**  
A read-only view of one kid’s balance and ledger history that anyone with the share link can open without signing in. Each entry shows its date, type, and amount, and awards and spends show their optional descriptions. Adjustment reasons are visible only to signed-in parents.

**Share link**  
An unguessable URL that grants access to one kid’s share view. The parent creating it chooses how long it stays valid or sets it to never expire. Either parent can revoke or replace it at any time.

**Reward type**  
A kind of reward tracked in its own balance for each kid. Money is the only reward type in the MVP. A later release will let parents define additional reward types.

**Money**  
The MVP reward type, tracked in US dollars to the cent.

**Ledger**  
The record of changes to a kid’s reward balances.

**Ledger entry**  
An opening balance, award, spend, or adjustment that identifies the parent who recorded it and when. Awards and spends can include an optional description.

**Effective date**  
The calendar date under which an entry appears in ledger history. It defaults to today on the recording parent’s device, can be set to an earlier date, and appears as the same date to all viewers.

**Balance**  
The net amount after the opening balance, awards, spending, and adjustments. A positive money balance is what parents owe the kid, and a negative money balance is what the kid borrowed and still owes.

**Award**  
A ledger entry that adds an amount to a kid’s balance.

**Spend**  
A ledger entry that reduces a kid’s balance when a parent pays the kid or covers a purchase for them outside Kid Cash. Parents decide whether to record spending that takes the balance below zero.

**Adjustment**  
A ledger entry a parent records to correct a balance while preserving the original history. Every adjustment requires a reason and may reference an earlier entry.
