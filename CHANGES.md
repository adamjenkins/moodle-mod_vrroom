# Changes

## 0.2.3 (2026-11-29) — ALPHA

Fixes and improvements to 0.2.2 for the headset testing on the VR Tools demo site. Needs Moodle 5.2 or 5.3. Upgrade VR
room first; the other VR room plugins' 0.2.1 releases work with it unchanged.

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
- **On the terrace garden's upper terrace**, the place to stand up from the east bench's last seat is reached only along
  a very narrow strip, so a click on that seat may not walk you there; walk up to it first.
- **Two rooms keep their 0.2.2 walkable floors**: the lecture hall and the terrace garden were not rebuilt in time;
  their small notches round posts and furniture edges are still there.
- **Ten of the dances still jump at a moment within their moves.**
- **Some new motion has only been checked in tests**: crossed ankles and other fidgets in the lap, and glances between
  people in a live room, were not yet seen in a real room.
- **A room holds at most 20 people (characters)**, so a big audience is 20 at most.

### New and changed

- **Security and robustness fixes from the release check**: the reasons a refused room file is not accepted are shown
  as text, never as page code (a file could name its parts with HTML); the site's largest slide deck size and the one
  folder of slides are kept by the server, not only by the file picker; a room cannot use another activity's uploaded
  room file, from the editor or after a restore; restoring a hand-edited backup with an over-long slide error no longer
  stops the restore; the privacy user list no longer names a removed uploader.
- **Seated avatars no longer flicker**: seated hands and legs held still instead of switching between two places many
  times a second, and seated feet stay planted while the avatar breathes.
- **No more feet in your face**: in See yourself, sitting down after sitting somewhere higher (the kitchen landing's
  window seat, then the kitchen table) could fold your avatar's legs up to its face. Your feet now always rest on the
  floor under the seat.
- **Seated people sit at the right height**: characters on a seat now sit on it, with their feet on the floor; before,
  they sat about half a metre too high (a check-in agent looked as if standing behind the desk, a café customer as if on
  the table).
- **One person a seat**: you can no longer sit on a seat one of the room's people sits on; the room tells you who is
  sitting there. A person placed on a seat someone already holds stands beside it, and the room editor notes it.
- **Two-place seats**: on the kitchen's window seat and the café's and fire station's sofas, a click now sits you on
  the half you clicked; before, it always meant the first half (so with someone there, you could not sit beside them).
- **Avatars are a little more alive**: the eyes move and lead a glance; characters and other people fidget now and then
  (a look at the wrist, folded arms, crossed ankles and the like) and stop smoothly for anything real; not everyone in a
  room glances at a speaker at once. Gestures and moves are smoother at their start and end.
- **The screen face is a device now**: the first screen face (near black, with white eyes and a white mouth on a human
  head) read as blackface. An avatar that does not say which face it has is now drawn on the skin, and the screen face is
  a plain rounded screen of lit coloured glass in a grey frame, standing in front of the face, with the face on it as
  display graphics.
- **People look at what matters**: an idle person now and then looks at the room's screen, its stage or its lectern.
- **Walking slides round corners**: walking at an angle into the edge of the walkable floor, a corner of it or the curve
  round a post now slides you along it instead of stopping you dead; in a narrow nook you stop instead of jiggling.
- **The airport stairs**: a click on the stairs from near their foot now takes you all the way up.
- **Smoother walking in nine rooms**: the walkable floors of the airport, escape lab, home kitchen, fire station, hotel,
  restaurant, post office, café bar and two-storey gallery no longer have small notches round posts and furniture edges
  that could stop you dead.
- **Post office**: the manager's chair now has a place you can walk to and sit down from, and the mail-bag frame stands
  clear of the walk behind the counter.
- **Airport security**: belt barriers either side of the security arch, so passengers walk through the metal detector.
- **Seats that would not sit now do**: the fire station's sofa and the hotel lobby's armchairs (the armchairs are a
  little narrower). In the airport's upstairs café and on the restaurant's terrace, every chair has a place you can walk
  to and sit down from.
