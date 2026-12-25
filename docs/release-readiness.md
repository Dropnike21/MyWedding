# Wedding Studio release readiness

This branch changes financial planning, invitation distribution and deadline tracking without migrating existing records. New fields are optional. Existing invitations are not automatically marked as sent.

## Funding assumptions
Cash available is a current, manually entered amount reserved for unpaid civil-wedding costs, not lifetime contributions. Monthly Angela and Joseph contributions are planned amounts from the first of each future month, not payments or confirmed savings. Overdue payments fall into the current month. Undated balances remain separate; the funding gap includes them. The future garden fund is independent.

## Release gates
1. Run `node --test tests/*.test.mjs` on Node 22. No Firebase credentials are required for these source and calculation tests.
2. Preview on a desktop and a narrow phone viewport. Check photos, navigation, payment editor, funding inputs, RSVP filters, action-center links, keyboard navigation and browser console.
3. On an isolated Firebase staging project, deploy the revised Functions and rules. Exercise owner, finance, coordinator, anonymous guest and unauthenticated roles. Never paste Firebase credentials into the public repository.
4. With a fictional guest, create and copy an invitation, verify invalid/replaced links fail, adjust seat allowance, confirm online and check the organizer Refresh attendance action. Confirm Mark sent changes only delivery metadata, not RSVP or transmission. Test Messenger-only mode.
5. Test guest camera access and revocation, photo upload to private Drive, Sheet audit logging, concurrent device use and safe cleanup. Do not use actual guest records for destructive tests.
6. Review source and merge only after successful checks. Production frontend and Functions must be coordinated; GitHub Pages does not deploy Firebase Functions. Keep a backup and rollback reference.

## Pending
No live Firebase or browser end-to-end test is asserted by this document. Invitation delivery is tracked manually; no automated Messenger transmission, scheduled reminder or recurring financial transfer is implemented.

## Batch 4: contribution ledger, suppliers and reception logistics
- Deploy updated Firestore rules **before** the new frontend: new `contributions` and `tables` collections must be readable by the appropriate organizers. Old deployed rules will deny these reads. No existing record migration is required; new collections start empty.
- Confirm owner and finance can write actual deposits/withdrawals; coordinator cannot read or write contribution ledger. Owners/coordinators manage tables and guest check-ins. Verify anonymous guests cannot read these collections. The ledger is historical, not an automatic bank or cash reconciliation, and receipts are reference URLs only.
- Test alternative quotations excluded from forecasts, booked suppliers retained, and existing scheduled obligations cannot be hidden by switching to Comparison only. Confirm quotation and contract references.
- Register reception tables, assign guest parties, test over-capacity warnings, unassigned guests, check-in counts, dietary notes, and archived tables. Table-name assignments and check-in are manual; party-level dietary notes are not meal counts. Capacity alerts are advisory rather than a reservation lock.

## Batch 5: reporting, day operations and RSVP deadline
- Deploy the revised rules and Functions before the frontend. RSVP deadline is optional and enforced until the end of the selected day in Philippine time (UTC+8). Owner/coordinator manual attendance entry remains available for exceptions; camera access is not controlled by the RSVP deadline.
- Test all CSV report types in Excel/Sheets; verify text beginning with spreadsheet formula characters remains literal. Confirm owner-only full backup control and role-filtered report options. Report files reflect loaded records and may contain private financial or dietary information. Existing Firestore read roles are unchanged by report UI restrictions.
- Test timeline order, delayed supplier arrival and completed activity statuses, check-in counts and the mobile/desktop section picker. Day dashboard reflects manual status updates, not automatic GPS arrival detection.
- On staging test an invitation before and after cutoff, Messenger-only mode, a missing deadline, tentative/confirmed labels, and verify historical responses remain visible after cutoff.

## Budget intelligence and save reliability
- Contingency remaining is the allocated reserve less projected contingency costs. The budget headroom after reserve subtracts only the unused reserve, not the full allocation twice. Booked/ordered outstanding balances are separated from estimates; unmatched category amounts and orphan paid transactions are flagged.
- Saving uses a revision guard so an earlier write cannot mark a later queued edit as synced. Unsaved changes remain in the open tab; retry is shown on error, and closing or signing out while unsaved is guarded. Queued writes check the signed-in organizer identity. This is not offline persistence or a guarantee against closing the browser.
- Verify pending saves, network interruption, retry, role-restricted savings inputs, concurrent organizer updates, and retry of public projection on staging. Browser layout tests use synthetic content with networking disabled; they do not validate live authentication.
