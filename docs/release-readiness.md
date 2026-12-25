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
