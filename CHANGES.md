# Changes

## 0.2.2 (2026-11-29) — ALPHA

Improvements to 0.2.1 for the headset testing on the VR Tools demo site. Needs Moodle 5.2 or 5.3. Upgrade VR room
first; the other VR room plugins' 0.2.1 releases work with it unchanged.

### Known gaps

- **Nothing new has been tried in a headset yet.** Everything below was tested in desktop browsers (and phone-size
  views); headset testing started with 0.2.1.
- **Voice through the companion service at lecture size is unproved.** Live rooms through the companion were tested with
  two or three people, not tens.
- **On Moodle 5.2, live rooms have had no testing with several people;** the testing was on 5.3.
- **The exhibits are plain test models** (a pump, a gas cylinder, a lab bench): they show what exhibits can do, not
  finished teaching material.
- **Start-up:** the room editor now fetches its 15 parts separately when opened. Measured, they arrive within 0.1 to 0.2
  s of each other, and the editor is ready in about 5.5 s on the test server, as before; a room starts in 2 to 3 s
  (before: 3.5 to 3.9 s), and other pages carry 2.7 MB less JavaScript.
- **A rare automated-test failure is Moodle's, not VR room's:** on Moodle 5.3 a page's first load right after the test
  site is reset can fail now and then (a Moodle 5.3 issue; a report for Moodle's tracker is drafted, not yet filed), which stops one
  test; run alone, it passes.
- **Once, on a test build, a seated avatar showed its legs folded upward** in "See yourself". It has not been seen
  again. If you see it, please note the room, the seat and what you did just before.
- **Walking diagonally into some corners of the walkable floor can stop you**, for example round the post at the foot
  of the home kitchen's stairs: turn a little to walk on. Sliding round such corners is planned for 0.2.3. If you are
  ever held in place just off the floor, you are now put back on it after half a second. If you still get caught,
  please note where you stood, where you clicked or which keys you held, and whether it was your avatar or a cat.
- **In the airport, a click on the stairs from one spot near their foot can stop you after a step** instead of taking
  you up: click a little further up the stairs, or walk to them first. A fix is planned for 0.2.3.
- **Two seats may not let you sit**: the fire station's sofa (its first place) and the hotel's green armchair (the first
  one). Choose another seat for now; the rooms are being corrected for 0.2.3.

### New and changed

- **Never held in place**: if you stand just off the walkable floor and your keys or stick get you nowhere for half a
  second, you are put back on the floor where you last walked.
- **Teleports land on the right floor**: a jump to a spot with no floor of its own no longer puts you on a gallery or
  landing above it; you land on the nearest floor at that level.
- **Cats on narrow stairs**: cats meeting on a narrow stair, or going up it together, no longer get caught going back
  and forth. One that cannot get on gives up the stair and goes another way.
- **See yourself sits you down**: the first time you turn See yourself on after sitting, your avatar now sits in the
  chair (it used to stand with its legs sunk into the seat until you turned the view off and on). Sitting down also
  ends a dance at once. Seated characters now sit with their hands on their lap.
- **Avatars are a little more alive**: everyone breathes at their own pace (more visibly when seated), so a room no
  longer breathes in unison. In a live room, someone who keeps their head still for a moment looks round a little and
  glances at whoever starts talking nearby or walks close by. The moment they turn their own head, their avatar shows
  that again, and in a headset the tracked head is never moved. With reduced motion, avatars only breathe.
- **Home kitchen**: the open front door now lies flat against the wall instead of standing in the hall, a station at the
  front door is placed by the hall's wall instead of in the doorway, and the notch in the floor at the foot of the stairs,
  where walkers coming from the hall stopped dead, is gone.
