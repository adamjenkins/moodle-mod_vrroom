# Changes

## 0.2.5 (2026-12-02) — BETA

Needs Moodle 5.2 or 5.3. Upgrade VR room first, then VR avatar (`local_vravatar` 0.2.4 needs this release).

### New and changed

- **Avatar tattoos are gone.** After consultation on cultural grounds they have been removed completely. Avatars that
  had tattoos keep the rest of their look.
- **Two new pendants for avatars:** a pounamu (New Zealand greenstone) toki and a plain bone pendant, each on a cord,
  in plain forms with no carving. VR avatar 0.2.4 offers them.
- **A new built-in room, Campsite** (under Outdoors): a riverside camp in a mountain valley, with tents, a campfire, a
  kitchen shelter, a ranger's hut, a first-aid gazebo and a jetty, a footbridge and a ford across the river, and a track
  up the hill to a lookout. It has 13 places for stations and four role-play pairs (camp briefing, ranger, first aid,
  cooking).
- **An uploaded room or exhibit carries whatever licence its maker chooses, or none yet.** Before, VR room accepted
  only three Creative Commons licences for a package, which wrongly made makers give their own work away. A package's
  licence is now the maker's own statement: an id such as `CC-BY-NC-4.0`, `All-rights-reserved`, or their own words,
  with the terms in its `LICENSE` file. A maker may also leave the licence out for now; the package then needs no
  `LICENSE` file. Nothing a package can do depends on its licence, and the package itself is never changed.
- **Package licences use Moodle's licence manager** (Site administration > Licence). Whoever uploads a room or exhibit
  (in the room editor, the activity's settings or the site's room library) picks one of the site's licences; the
  default, "As the package states", picks the site licence the package names (CC0, CC BY, CC BY-SA, CC BY-NC and the
  other Creative Commons 4.0 licences, All rights reserved), and otherwise the site default, normally "Licence not
  specified". The licence is shown by Moodle's name for it, with the maker's own words beside it when they say
  something else, in the room's credits, the room editor, the room picker, the room library (linked to the licence's
  page) and the activity's package list. Backup, restore and duplicating an activity keep it.
- **Larger rooms and worlds can be uploaded.** A room's model (`room.glb`) may now be up to 30 MB, like any model in a
  package (it was 5 MB), its walk and creature floors up to 8 MB (were 1 MB), and an environment picture or room sound
  up to 10 MB (was 1 MB). The limits on triangles, draw calls, nodes and textures are unchanged. These are ceilings: a
  room meant for phones on school Wi-Fi should still stay small. The command-line room export keeps a room's own licence and no longer
  turns another licence into CC BY.

### Known gaps

- **0.2.3's to 0.2.5's changes have not been tried in a headset yet.** They were tested in desktop browsers (and
  phone-size views); headset testing started with 0.2.1.
- **A person's conversation bubble can cover the left end of the room's toolbar** (seen at one desktop size); to be
  fixed in a later release.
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

For what earlier releases changed, see `changelog.md`.
