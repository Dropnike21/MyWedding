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

## Guest-facing navigation and configurable visuals
- The production frontend hotfix is commit `fbb5be8eff807b21d4c15b4f938764b026888f26`. Ordinary guests see Home and Your invitation; use the direct organizer link `#planner` to sign in. The technical blueprint is not in the navigation. Navigation visibility is not an authorization boundary; Firestore owner/organizer permissions remain essential.
- New media documents live at `publicWeddingMedia/{slot}`, separate from private planning records. Deploy the revised Firestore rules before using the visual editor. Each slot accepts an allowlisted local photo or compressed JPEG data, with a 180,000-character limit; the palette accepts at most eight validated HEX colors. No image upload modifies the repository or private photo archive.
- Event Setup → Website & invitation visuals: select a placement, choose a library photograph or upload, preview and publish. Guest Guide → Website & invitation visuals: cover, two attire references, and color palette. Unconfigured attire references and palette stay hidden. Choose the wedding dress code and publish only images you have permission to share. Visuals are publicly readable by direct slot path, even though the guide interface requires a valid invitation to load its visuals.
- Staging checks: sign in as owner, publish and restore each slot; verify visitor/guest/coordinator/finance cannot write media; reject unknown slot, extra fields, oversized payload, external image URL and invalid palette; confirm live update in a second guest browser. Confirm production Firebase authorization and App Check before release. Browser fixtures exercise synthetic data and do not prove live Firestore security.
