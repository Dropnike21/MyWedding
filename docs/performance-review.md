# Performance and usability review

## Reproducible static-entry benchmark
Run the Wedding checks workflow. The browser job checks out the pre-resource-optimization revision `1fb7d236da778f77364dc669f15ada7d6eba20ed` and runs `tests/performance-benchmark.mjs`. Download the website-performance artifact for raw samples and medians. It tests three cold runs per version on mobile and desktop viewports, alternating baseline and candidate on the same runner. Chromium emulates 80 ms latency and 200,000 bytes/s download. External services and feature modules are stubbed; no real guest or organizer data is used.

The photo byte metric counts unique requested bundled photo file sizes, not actual wire traffic. Timings are lab observations, not Firebase response times or real-world Core Web Vitals. Timing thresholds are deliberately not hard gates on variable shared runners. Deterministic route-specific image budgets are hard gates.

## Owner acceptance checklist (real devices)
- Open an existing private invitation in Messenger. Verify that the browser prompt is clear, RSVP remains accessible, and the copied link opens the same invitation in a regular browser.
- Verify the personalized name, seat count, date, venue, RSVP status and invitation cover. Do not expose the private link in screenshots.
- Use the RSVP shortcut and save a test guest response. Check the confirmation and Studio attendance.
- On the test invitation, take several photographs, confirm the frame count and both private Drive copies, and check the offline failure indicator. Do not close the browser with pending uploads.
- In Studio, verify role-appropriate navigation, image placement grid, reuse hints, and a deliberate test visual replacement and restoration. Published visuals are public.
- Check invitation management independently of photo archive loading, including refresh and navigating away while a request is pending.
- Test slow mobile connectivity and normal Wi-Fi; record perceived wait time and screenshots with private data redacted. Routine operations should not obscure the full page.
- Verify keyboard focus, reduced motion, mobile portrait and landscape, and desktop resizing.
- Do not reset planning data or delete real guest photos for acceptance testing.

## Release discipline
Publish frontend changes only after regression, browser and Firestore emulator checks pass. No backend deployment is required for this benchmark. A successful synthetic test is not a substitute for live device acceptance or actual network measurement.
