# Venue & Seating Designer — foundation milestone

This draft is an isolated SVG geometry editor in Wedding Studio, visible to owners and coordinators. It uses metric dimensions, multiple floors, a wedding object catalog, independent table dimensions and capacity, per-side chair counts, stable object/seat IDs, grid snapping, drag, pan, zoom, properties, undo/redo, locking, duplicate and JSON draft export/import. No actual venue measurements are assumed. Working drafts stay in memory while navigating Studio. Explicit cloud Save uses a private, revision-checked Firestore document; export JSON is the fallback. No guest information is included in geometry drafts.

## Integration contract for the next milestone

- Keep existing guest and table records untouched until migration has been tested and explicitly approved.
- Approved venue geometry should be the authoritative table/seat catalog; draft alternatives must never rewrite current assignments.
- Store stable table and seat IDs in private, versioned records. Existing name-based table assignments need an explicit migration report, including ambiguous names and unmatched guests.
- Use one canonical seat-assignment model; the Guest List and designer should edit that model, with transaction-backed conflict prevention and no duplicate occupancy.
- Guest party counts, RSVP and check-in remain independent; changing attendance must not silently reassign seats.
- Protect occupied seats on table removal, capacity changes and publishing; retain IDs on non-destructive geometry changes.
- Owner/coordinator write access; deny public, anonymous and finance-only access to new venue documents. Verify emulator rules before deploying.
- No personal guest data in exported geometry drafts or supplier blueprints.
- The prototype does not yet implement wall drawing by endpoints, trace-image import, presets, individual guest assignments, approved scenarios, collision detection, print export or accessibility/egress certification. These are subsequent milestones; chair spacing is advisory only.

## Release boundary

This is a development prototype, not a production seating migration. Do not publish until the tests are reviewed. New private venueDrafts rules must pass emulator validation and be deployed before cloud saving is available. The production website and existing assignments remain unchanged.

## Draft persistence milestone

The single working draft is capped at 350 KB UTF-8 client-side, with server-side field, length, actor and monotonic revision checks. Cloud saves use transactions and reject stale revisions; there is no silent last-writer-wins overwrite. The geometry payload is validated by the editor, not parsed by rules. Draft saving is separate from existing planning writes. The next milestone must use a separate approved assignment model with transactional seat occupancy, and an explicit legacy migration report.

If a save conflicts or cloud access is unavailable, retain the in-memory draft, export a copy, and explicitly reload. Reload and sign-out ask before discarding unsaved geometry. No automatic merge of two layouts is attempted.

## Draft seating milestone

The editor reads minimal guest fields from the authorized Studio session, supports selecting individual chairs and assigning a remaining party to free seats at one object, and stores only guest and seat IDs in the private revisioned draft. Geometry JSON exports intentionally exclude assignments. Occupied seats cannot disappear without explicit release; import warns before clearing draft assignments. RSVP status is advisory and never silently releases seats. The official Guest List and existing table records remain unchanged. Guest assignments are not yet authoritative, and concurrent official edits require a separate transactional publication/migration design.

Browser coverage exercises synthetic parties on desktop and mobile, occupied-chair protection, release and undo, and separate geometry and assignment payloads. No private data is used in automated fixtures.

## Shared working-draft interface

Guest profiles have a separate draft seat selector: choose floor and furniture, then exact numbered seats. Both interfaces use the same session state and revision-checked cloud document. Legacy table names remain official until an approved migration is implemented. The migration preview matches exact normalized unique names, reports ambiguities and insufficient capacity, skips declined parties and already assigned guests, and applies only explicit, complete suggested draft allocations. No automatic publication or replacement of existing tables. Draft assignments are not included in supplier geometry exports.

## Architecture and reusable furniture

Two-point wall drawing creates a metric rectangular wall at the measured midpoint and rotation; default thickness 0.2 m can be edited. Measure mode is a temporary two-point distance guide, not a persisted object. Presets store furniture geometry, chair dimensions, per-side configuration and capacity, never occupant or seat IDs. Instantiation creates fresh IDs. Moving an unlocked object between floors preserves its ID and all seat IDs; the destination center is clamped to the floor. Quarter-turn rotation and all mutations participate in undo/redo. These are basic architectural tools, not structural or egress certification. Wall openings, multi-selection, trace images and drag-resize handles remain future work.

## Direct manipulation and diagnostics

Unlocked selected objects have center-based resize and rotation handles. Grid snap rounds dimensions to 0.1 m and rotation to 15 degrees. Multi-select mode toggles objects and supports center alignment, equal center spacing and duplication with new IDs. Check layout highlights conservative oriented rectangular footprints including generated table chairs. Curved furniture may generate false positives; walls may intersect intentionally, door/window/entrance/aisle/dance zones are excluded. No egress, path-width or structural certification. The checks are opt-in and advisory. Reference-image tracing and persistent grouping are not implemented in this milestone.

## Blueprint tracing references

Each floor may contain a local PNG/JPEG image (input up to 15 MB), decoded and flattened to white, re-encoded as bounded JPEG data and stored as part of private working geometry. Each compressed data URL is limited to 110,000 characters and the aggregate to 220,000; the existing overall cloud geometry limit still applies. Original image files, metadata and filenames are not persisted. Use a clear cropped plan to retain legibility. Only JPEG data URLs are accepted in geometry imports, not remote URLs or SVG. Fit, opacity, visibility and manual reference positioning are editable. Two-point metric calibration scales the image uniformly about its first point, not the floor or furniture. Undo/redo includes reference edits; references are included in geometry exports, so share only when authorized by the venue. No PDF import, automatic wall tracing, perspective correction or guaranteed survey accuracy.

## Named alternatives

Six private revisioned slots (`venueAlternatives/layout-1` through `layout-6`) store named copies of geometry (including references) and guest/seat IDs, separately from `venueDrafts/working`. Opening the panel fetches the list on demand; replacing a slot requires explicit confirmation and a matching revision. Restoring loads the exact listed revision and replaces the working draft only after confirmation; it is undoable and unsaved until Save draft. Changes made during asynchronous restore prevent the restore. The Guest List continues to use the working draft, not all snapshots. No official publication, automatic synchronization between alternatives, or deletion of saved slots is provided. Slots can be explicitly replaced; the same existing geometry and assignment size caps apply to each. Rules deny non-organizers and reject invalid slots, unexpected fields and stale revisions.

## Approved seating snapshot foundation

The owner-only `reviewVenuePublication` callable reads the saved working draft, current approved revision and guest records inside a transaction. The server independently validates geometry and seat occupancy; its geometry model must match the browser model byte for byte (regression test). First approval blocks incomplete legacy allocations for active non-declined parties; all approvals block missing confirmed seats, unknown guests, duplicate seats and over-reservation. Pending unassigned seats, extra reserved seats and declined parties occupying seats are advisory. Preview fingerprints the exact saved draft, approved revision and relevant guest fields; publish requires the same fingerprint, draft revision and explicit confirmation. A changed guest record or concurrent approval forces another review. The server atomically writes `venueApproved/current` and retains the previous snapshot in `venueApproved/previous`. Clients cannot write either record directly. No guest, table or invitation records are rewritten. Owner/coordinator guest profiles show the latest approved snapshot separately from editable draft seating. Legacy tables, reports and operations still require cutover to approved seating; no automatic rollback interface yet. New rules and callable require deployment and live integration verification before release. Review caps: 1000 guest records, 2000 assignments and existing payload size limits. No layout safety certification.

## Supplier and coordinator exports

Working geometry and approved snapshots can generate numbered floor drawings (SVG, PNG and browser print-to-PDF). Supplier exports omit custom floor/object labels, reference imagery, internal IDs and all guest information. Floor numbering and object tags match the object schedule; furniture inventory includes generated table chairs separately and groups by floor, type, dimensions and capacity. A separate private approved seating CSV lists each numbered seat once, includes guest party and RSVP, and excludes contacts, codes and party attendance counts. It is available only in authorized approved Reports. CSV cells are formula escaped. Print is A4 landscape fit-to-page with a metric scale bar, not a fixed architectural print scale. Users must verify on-site measurements and clearances. Exports do not mutate any planning records.

## Wedding-day seating map

The owner/coordinator Operations screen renders a read-only approved floor plan, aggregate table status, assigned/free chair outlines, guest search across floors and selected-table party details. Split or partially seated parties have party-level counts, not guessed per-chair arrival. Refresh fetches the approved snapshot and current guest fields from the server without updating the planner shadow or write queue; a failed refresh explicitly labels the displayed snapshot stale. Check-in opens the existing Guest List record rather than adding a competing write path. It first refreshes guest records from the server, checks organizer identity, the pending save queue, the planning revision and active view, then adopts those records only if still safe to do so. Removed guests require map refresh. The map is manually refreshed, not a live listener, and reads layout and guests separately. No furniture editing or seat reassignment from Operations.

## Workspace refinement

Toolbar actions are grouped by task, the furniture library has searchable labels and simple SVG symbols, and the two side panels can be hidden independently. Focus canvas is an in-page full-viewport workspace, not native browser fullscreen; Exit focus or Escape leaves it. Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z work within the designer outside text inputs. Seat and guest lookup use maps, and pointer drag redraws are coalesced per animation frame. Full floor rendering still occurs per frame; performance at maximum supported layout sizes needs additional benchmarking. No seating, role or storage rules change in this phase.

## Release readiness checklist

- Exact release commit must pass regression, browser and Firestore emulator checks. Browser fixtures must remove the organizer shell's aria-hidden attribute when simulating authenticated access.
- Large reception browser smoke fixture: 60 tables, 600 chairs, 300 assignments; test payload caps, initial mount ceiling and seat identity after rotation/undo. CI time is not a measured mobile frame rate.
- Clean working drafts are re-read on entry; dirty drafts are preserved and stale saves rejected by transaction revision. A failed read disables cloud save until reload succeeds. Offline geometry export excludes assignments; do not treat it as a complete seating backup.
- Before deployment, back up Firestore and identify the currently deployed rules and function versions. Deploy only the new reviewVenuePublication callable and compatible rules from the tested release commit. Keep PR draft until CI and backend smoke checks are complete.
- Use a staging Firebase project or emulator for publish tests: unauthenticated, anonymous, finance and coordinator calls denied; owner preview and publication; stale token rejected; previous snapshot retained. Do not publish synthetic guest or layout records in production.
- After production rollout, verify organizer access, Guest List, venue draft save/reload, existing guest RSVP/camera/invitation flows, and read-only seating status without creating an approved layout. Approval of real seating remains an explicit owner action.
- Rollback: revert frontend release via a new main commit, restore prior rules only after checking compatibility with stored private venue records; retain approved snapshots and all guest/table records. Do not delete venue records or blindly restore a stale full database backup.

Remaining gates: actual callable integration test in a staging/emulator environment, review of concurrent guest check-in writes, manual real-device UX verification, and production deployment. No automatic migration or approval is performed by release itself.

### Attendance and callable release checks

Manual check-in changes now use a transaction to compare the current guest attendance and reservation fields with the organizer's loaded record before committing the entire save. A stale count is rejected; unrelated guest notes are not overwritten by the attendance guard. On conflict, preserve any other unsaved edits in a private backup and reload the latest record; automatic conflict merging is not provided. Older deployed clients and direct authorized writes do not use this new client guard. Emulator tests cover simultaneous owner/coordinator transactions and invoke the actual approval callable handler with synthetic authentication contexts against a separate demo project. This is not a live Firebase transport or production deployment test.
