# Changes

## 0.2.12 (2026-12-29) — BETA

Needs Moodle 5.3 (5.3.0 or later). Walking, flying and talking in a VR headset; rooms that can start again; rooms made for flying.
No database change. For talking with AI characters by voice in a headset, use the plugin AI Characters (vrroomcharacter_ai) 0.1.4 or
later.

### New

- **Walk with the thumbsticks in a headset.** Push either stick forwards or backwards to walk the way you look, press it in to go
  faster, push it sideways to turn. Pointing at the floor still works.
- **Fly with one stick for each hand.** The left stick goes up, down and to either side; the right one goes forwards and backwards and
  turns you. So somebody who is seated can turn right round.
- **Talk with AI characters by voice in a headset.** The site's AI policy and the microphone are asked for when you press Enter VR.
  Without a microphone or a speech service the characters talk from their script.
- **A rule can start the room again** within the same visit, and the teacher chooses what the student keeps. Marks are never lost and
  never earned twice. Rules can ask which round it is, and the report says how many rounds there were.
- **Notes.** Items marked as notes have a heading of their own in the bag and in the list view.
- **Meters can wait** while the student is away.
- **Rooms can say how one flies in them:** the speed, how high, whether at all, and whether the visit begins in the air.

### Changed

- High up in a large room, far things no longer flicker.
- In a live room the others glide instead of jumping when they move fast.

### Fixed

- **Rules set off by the clock** show at once what they give, hide, move or open. It showed only with the student's next action.
- **Meters in a room without a clock** no longer differ for a moment between the page and the server.
- **What a rule said when a meter ran out** is no longer lost now and then.
- **Restoring a course with many room packages** no longer fills the server's temporary folder. If the disk is full all the same, the
  restore stops and says so; before, it went on and left out good rooms.

### Known gaps

- The new controls and the voice in a headset were tried with a simulated headset, not yet with a real one.
- A headset's browser gives the microphone and VR only to sites with HTTPS.
