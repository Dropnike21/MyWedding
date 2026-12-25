# Production release handoff

## Release candidate
- Tested code: `4f9f903e04ec8cb34ce2a3a1c952a2d81c4e65da`
- [Passing CI run](https://github.com/Dropnike21/MyWedding/actions/runs/51745212910): 98 regression tests, 8 Chromium viewport/visual checks, 2 Firestore emulator security tests.
- Existing deployed frontend: `fbb5be8eff807b21d4c15b4f938764b026888f26`.
- Firebase production project: `mywedding-1ad09`.
- No existing guest records require migration.

## Before any production write
An authorized Firebase project administrator must perform this step in their own terminal or Cloud Shell. The GitHub integration does not have access to Firebase IAM. Never send login tokens, service account keys or secret values through chat or GitHub.

Review the current published Firestore rules in the Firebase Console, and save a copy securely outside the public repo. The CLI replaces the published rules; if they contain additional changes not in this candidate, reconcile those before proceeding. Confirm the production project ID and permissions. Keep the existing invitation HMAC and Drive OAuth secrets unchanged. Do not recreate or rotate them.

## Deploy only the changed backend

Run in a fresh folder with Git, Node 22 and npm:

```bash
git clone --branch wedding-workflow-review-20261225 https://github.com/Dropnike21/MyWedding.git MyWedding-release
cd MyWedding-release
git checkout --detach 4f9f903e04ec8cb34ce2a3a1c952a2d81c4e65da
npx --yes firebase-tools@14 login --no-localhost
npx --yes firebase-tools@14 projects:list
```

Verify the project `mywedding-1ad09` is in the list. For a local desktop terminal, normal `login` without `--no-localhost` also works.

```bash
npm --prefix functions install --omit=dev
node --check functions/index.js
node --test tests/*.test.mjs
```

If installation or tests fail, stop. After the rules comparison and required staging checks:

```bash
npx --yes firebase-tools@14 deploy --project mywedding-1ad09 --only firestore:rules
npx --yes firebase-tools@14 deploy --project mywedding-1ad09 --only functions:getInvitationDetails,functions:respondToInvitation
```

The two invitation callables are the only modified function behavior. The apparent change after `listPhotoUploads` is the new RSVP deadline helper; the photo listing, Drive uploads, cleanup and camera functions do not need to be redeployed for this candidate. Do not use `--force`, rotate secrets, or approve unexpected function deletion. Stop and report any error.

## After backend success
Confirm both deployments succeeded, without exposing credentials. Keep PR #12 unmerged until the backend is verified and a staging/fictitious-guest check succeeds. Then publish the tested frontend through main and confirm the Pages build, owner access, public visual fallback, media save, invitation verification, RSVP and camera flow. Use a fictional party for tests; do not overwrite actual guest responses.

For rollback, the previous production frontend is the known commit above; use a reviewed revert or release of that tree. Restore rules from the actual pre-deployment backup if needed, not an assumed GitHub copy. Backend rollback should redeploy the previous two callable implementations only after checking their compatibility with any new writes. Do not delete newly created records merely to roll back frontend code.
