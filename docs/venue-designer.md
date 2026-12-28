# Venue & Seating Designer — foundation milestone

This draft is an isolated SVG geometry editor in Wedding Studio, visible to owners and coordinators. It uses metric dimensions, multiple floors, a wedding object catalog, independent table dimensions and capacity, per-side chair counts, stable object/seat IDs, grid snapping, drag, pan, zoom, properties, undo/redo, locking, duplicate and JSON draft export/import. No actual venue measurements are assumed. Drafts exist only within the mounted editor; export before leaving. No guest information is included in drafts.

## Integration contract for the next milestone

- Keep existing guest and table records untouched until migration has been tested and explicitly approved.
- Approved venue geometry should be the authoritative table/seat catalog; draft alternatives must never rewrite current assignments.
- Store stable table and seat IDs in private, versioned records. Existing name-based table assignments need an explicit migration report, including ambiguous names and unmatched guests.
- Use one canonical seat-assignment model; the Guest List and designer should edit that model, with transaction-backed conflict prevention and no duplicate occupancy.
- Guest party counts, RSVP and check-in remain independent; changing attendance must not silently reassign seats.
- Protect occupied seats on table removal, capacity changes and publishing; retain IDs on non-destructive geometry changes.
- Owner/coordinator write access; deny public, anonymous and finance-only access to new venue documents. Verify emulator rules before deploying.
- No personal guest data in exported geometry drafts or supplier blueprints.
- The prototype does not yet implement wall drawing by endpoints, trace-image import, presets, individual guest assignments, cloud persistence, approved scenarios, collision detection, print export or accessibility/egress certification. These are subsequent milestones; chair spacing is advisory only.

## Release boundary

This is a development prototype, not a production seating migration. Do not publish until the tests are reviewed. No backend deployment is included.
