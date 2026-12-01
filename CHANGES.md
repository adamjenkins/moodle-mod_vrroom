# Changes

## 0.2.4 (2026-12-01) — BETA

VR room is now beta: the code of 0.2.3, marked beta, with the off-site package checker moved out of the package.
Needs Moodle 5.2 or 5.3. Upgrade VR room first; the other VR room plugins' current releases work with it unchanged.

### New and changed

- **Maturity: beta**, for VR room and its bundled parts (the built-in viewer, the templates and "Particles in a box").
- **The package checker is no longer in the plugin package**: `tools/vrpack-check.php`, which checks a room or exhibit
  package on your own computer, is now only in VR room's source repository (get it with `git clone`; the maker's guide
  says how). It stands in for a few of Moodle's own functions to run without a site, which a plugin installed on a site
  should not carry. Nothing on a site used it.

### Known gaps

- **0.2.3's changes have not been tried in a headset yet.** They were tested in desktop browsers (and phone-size
  views); headset testing started with 0.2.1.
- **Voice through the companion service at lecture size is unproved.** Live rooms through the companion were tested with
  two or three people, not tens.
- **On Moodle 5.2, live rooms have had no testing with several people;** the testing was on 5.3.
- **The exhibits are plain test models** (a pump, a gas cylinder, a lab bench): they show what exhibits can do, not
  finished teaching material.
- **Start-up:** the room editor now fetches its 15 parts separately when opened. Measured, they arrive within 0.1 to 0.2
  s of each other, and the editor is ready in about 5.5 s on the test server, as before; a room starts in 2 to 3 s
  (0.2.2: 3.5 to 3.9 s), and other pages carry 2.7 MB less JavaScript.
- **A rare automated-test failure is Moodle's, not VR room's:** on Moodle 5.3 a page's first load right after the test
  site is reset can fail now and then (a Moodle 5.3 issue; a report for Moodle's tracker is drafted, not yet filed), which stops one
  test; run alone, it passes.
- **On the terrace garden's upper terrace**, the place to stand up from the east bench's last seat is reached only along
  a very narrow strip, so a click on that seat may not walk you there; walk up to it first.
- **Two rooms keep their 0.2.2 walkable floors**: the lecture hall and the terrace garden were not rebuilt in time;
  their small notches round posts and furniture edges are still there.
- **Ten of the dances still jump at a moment within their moves.**
- **Some new motion has only been checked in tests**: crossed ankles and other fidgets in the lap, and glances between
  people in a live room, were not yet seen in a real room.
- **A room holds at most 20 people (characters)**, so a big audience is 20 at most.

For what 0.2.3 changed (seated avatars, one person a seat, smoother walking and the release check's security fixes),
see `changelog.md`.
