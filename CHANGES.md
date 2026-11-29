# Changes

## 0.2.2 (unreleased)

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

## 0.2.1 (2026-11-29) — ALPHA

For trying on the VR Tools demo site, with headsets. Needs Moodle 5.2 or 5.3. Install it before the other VR room
plugins' 0.2.1 releases (local_vravatar, vrroomruntime_companion, vrroomenv_rooms), which need it.

### Known gaps

- **Nothing new has been tried in a headset yet.** Everything below was tested in desktop browsers (and phone-size
  views); this release is for the first headset testing.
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
- **Seated, your legs can sink through the chair** the first time you open "See yourself" after sitting down. Switching
  the view off and on puts it right. A fix is being tested for 0.2.2.
- **Once, on a test build, a seated avatar showed its legs folded upward** in "See yourself". It has not been seen
  again. If you see it, please note the room, the seat and what you did just before.
- **Getting caught at the foot of the stairs in the home kitchen** was reported once and has not been reproduced (in
  12,897 clicked walks and 589 keyboard approaches). If it happens, please note where you stood, where you clicked, and
  whether it was your own avatar or a cat. There is no way yet to free a walker who is held in place; one is planned
  for 0.2.2.
- **In the home kitchen, a station placed at the front door stands in the doorway** and can block the hall. Avoid
  that place for now.

### New and changed

- **Cats get round each other**: several cats running away at once no longer run into each other and stop. They
  pass each other, go through doorways and up the stairs one after another, and never stand inside one another.
  Each one runs to a different hiding place, and one that cannot get on soon runs somewhere else.
- **Dance in the toolbar; settings as a gear**: the Dance button is now an icon in the room's toolbar, just right of
  the sound button, and its moves open below it (on a phone, Dance is in the toolbar's More menu). While a move
  plays, the button is pressed and reads "Stop dancing". The view settings button shows a gear instead of a sun-like
  icon that looked like a light or dark mode switch.
- **Lighter pages across the site**: the 3D library, the room editor and the avatar code are now loaded only on
  the pages that use them (a VR room, its editor, a live room, the avatar designer). Before, every page of a site with
  VR room installed carried them (about 2 MB of JavaScript), VR room or not. Live rooms now tell the privacy page that the others in the room see your seat, a
  raised hand, a dance move and where you are walking to.
- **Exhibits: cut open, see through, take apart**: an exhibit can be cut open along a plane while it runs (the cut
  faces drawn solid in the maker's colour), its outer layers made see-through, and its parts moved apart; a
  teacher chooses which of these students have and how it opens. In a live room everyone sees the same cut and the
  same parts apart, and a follower sees whom they follow. In a headset the controller ray points at parts (a card
  over the exhibit) and works a strip of buttons in front of it. The controls fold to a title bar; [ and ] move the
  cut. Clicking an exhibit from across the room first walks you up to it; a small exhibit can stand on a plinth.
  Room and exhibit files no longer used by an activity are removed when it is saved.
- **Exhibits: readouts**: an exhibit can show values that change with its animation (the test pump's cylinder
  pressure), on a gauge beside it with a graph of the whole cycle, and as a line of its controls; every browser in a
  live room reads the same value at the same moment, and the room's list view gives each value at the marked moments.
  Reading a gauge counts as a task event, so a question at a station ("What is the pressure at delivery?") can be
  answered from it and marked by Moodle. A teacher can hide the readouts.
- **Live rooms keep their cat and walking people moving**: when the browser moving them leaves, or its tab goes to
  the background, another takes over within about a second.
- **Less clutter on the floor**: an exhibit's standing places are shown only while its panel is open, the pointer is
  on it, or you are walking to it; otherwise one faint mark in front of it. The room editor shows the selected
  exhibit's places.
- **People who walk around**: in the room editor a person can "Walk between points" (two to six, placed where the
  view is looking) with a pause at each. They walk round the furniture, stop when someone talks to them, and wait
  for or step round a person in their way. In a live room everyone sees them in the same place, also people who come
  in later, and they keep walking when the person whose browser was moving them leaves.
- **Conversations with the people in a room**: in the room editor, "Conversation" under a person gives them more
  lines and the replies a visitor can choose, each going to another line or ending the conversation with an ending
  the teacher names. A preview shows the bubble as a student sees it. A task can ask for an ending ("Check-in agent:
  Checked in"), and the report names it. The list view offers the same conversations. For the airport room the editor offers
  example people to add (a check-in agent and a security officer); no person is in a room unless a teacher adds them.
- **A maker's guide and a checker for packages**: `docs/makers-guide.md` explains how to make room and exhibit
  packages by hand (the format, every key with an example, three worked examples, the limits, licences, uploading and
  downloading). `tools/vrpack-check.php` checks a package on your own computer, without a Moodle site, and gives the
  same refusals and warnings as an upload.
- **The presenter's raised hands fold away**: with no hand up, the list is a small chip (click or focus it for the
  questions switch); it opens by itself when a hand goes up. In a room with no stage or lectern it shows only while a
  hand is up.
- **Simulations in exhibits**: a new kind of plugin, the simulation module, installed by a site administrator. An
  exhibit file names a module and sets its limits; VR room shows the module's controls in the exhibit's panel and its
  outputs on the exhibit's gauges, which tasks can use like any readout. In a live room everyone sees the same
  simulation, also people who come in later; only a presenter's changes are shared. The first module, "Particles in a
  box" (an ideal gas behind a piston), comes with VR room. An exhibit whose module the site lacks says so and still
  shows.
- **Two people stepping up to an exhibit at once go to different places**: in a live room, where each person is
  walking to is shared, so a standing place someone is on the way to counts as taken; when two choose the same place
  in the same moment, one of them is sent on to the next free place.
- **Download a room file**: a room or exhibit file (.vrpack) can be downloaded again exactly as it was uploaded:
  from the site's room library (for those who manage it), and, for those who may edit the activity's room, from
  the activity's settings ("Room files of this activity") and from the chosen exhibit in the room editor.
- **Dance**: a Dance button (beside Stand up) opens the avatar's moves; choosing one plays it, and in a live room
  everyone sees it at the same moment, also people who arrive part way. One move at a time, with a short pause
  before the next; walking, sitting down, standing up or raising a hand ends it. Seated, only the wave. Others' moves
  are not played for people who ask their device for reduced motion. A new activity setting, "Dancing" (on by
  default), takes the button and the moves out of live rooms.
- **Raised hands are easier to find for the presenter**: the hand and microphone signs over the audience keep a
  readable size from the lectern, also at the back of a large hall.
- **Raise your hand**: in a live room, people seated in the audience can raise a hand (their avatar's arm goes up and
  a hand sign shows over it). The presenter sees the hands in the order they went up, can give one person the floor,
  so that everyone hears them as they hear the presenter, and can take it back or lower the hand. A switch closes
  questions for now: the button is greyed out with the reason and any hand up comes down. The floor also ends when
  the person lowers their hand, stands up or leaves, or the presenter leaves. Only someone who may present can give
  the floor or close questions.
- **The lectern**: the slide buttons on a lectern page by where they are, the presenter's left going back and the
  right forward, each with an arrow; standing at a lectern, a bar at the foot of the view gives ◀ Previous, Bigger
  view and Next ▶. Pointing at the lectern's laptop screen (or Bigger view, or a tap on the screen) shows the
  current slide large for the presenter alone: nobody else in the room sees it, and it follows the slides. Escape,
  a second tap or moving the pointer away closes it. A room whose buttons carry their own arrows says so
  ("arrows": true) and the viewer draws none.
- **Role-play places in the room editor, easier to find**: their rings keep a usable size in the Plan and Overview of
  a whole room, and the chosen or pointed-at place shows its role's name.
- **Role-play places in the room editor**: the places where two people stand to role-play (the yellow rings) now
  appear in the room editor like start points: select one, drag it on the floor, turn it, or put it where you stand;
  change its role and what the person standing there is told; add a pair or remove one (a pair's two places go
  together, joined by a dashed line). The changes are this activity's own: the room itself and other activities
  using it do not change, and "Reset to the room's own role-play places" brings the room's back. Roles you leave as
  they were keep the room's translations. Students see the activity's places and role cards, characters placed at a
  role-play place follow it, and backup and restore keep them.
- **Exhibits: standing places for a group**: an exhibit marks places on the floor in front of it, a curved front
  row at the distance it is seen whole from and a back row in the gaps behind, clear of the room's furniture; a
  click on it from afar walks you to the nearest free place (one someone already stands on is not offered). Someone
  whose view stays level gets the back row, from where all of it fits; a presenter gets a place beside it, on the
  side away from its readout boards. Readout boards grow when the back row is far, so they can be read from there.
- **Exhibits: go inside**: an exhibit can have an inside shown at walking scale (a vessel 60 times bigger, say). "Go
  inside" grows the exhibit round you while the view darkens; inside, a bar offers its rides, a still view to watch
  from and the way out. A ride moves slowly at one speed with the horizon level and the head free, and "Leave the
  ride" or Escape stops it at any moment. In a live room the people outside see how many are inside, and those
  inside see each other. Going inside and riding to the end count as task events. A teacher can turn it off. In a
  headset the same choices are a board of buttons where you come in (not yet tried in a headset).
- **Exhibits, fixes**: a readout board faces the viewing spot and stands on the side clear of the room's furniture
  (the editor says when neither side is clear); the exhibit controls show when there is more to scroll.
- **Exhibits, fixes**: clicking an exhibit from across the room now ends looking at all of it (further back for anyone
  whose view stays level); the part card is always whole, with only the controls scrolling in a short view; a cut stays
  on a part that moves apart.
- **Exhibits**: an exhibit file (.vrpack of kind exhibit: a model with named parts, layers and an animation with
  marked moments) can be placed in a room with Add > Exhibit in the room editor, uploaded there or chosen from the
  site library. Students point at a part to read its card, show and hide its layers, and play, pause, slow down,
  scrub and jump to its moments; a teacher chooses which of these students have, the state it opens in and whether
  students may stop following the presenter. In a live room a presenter's changes reach everyone at the same moment
  of the animation, also people who join later (with a vrroom-sync companion server, this needs its update). A
  task can ask students to look at a part ("Look at the outlet valve") or to reach a moment; the list view describes
  the exhibit's parts and moments.
- **Click to walk down narrow passages**: a walk along a narrow strip of floor (a lecture hall's row behind the seats)
  now goes down its middle instead of along its edge, where it used to stop.
- **The lectern's laptop shows the slide**: in a room whose lectern has a monitor (the lecture hall's laptop), the
  presenter sees on it the same page as the wall screen, fitted the same way with black bars, unlit so the room's
  lights cause no glare, and dark until there is a page. At a lectern with slides, a role-play role shows as its
  chip only, so its card does not cover the monitor. In a live room, a page changed by someone else stays for
  everyone (before, the next update from a person who had changed pages earlier could turn everyone back to that
  person's last page).
- **Move round the room in the room editor**: a switch over the 3D preview chooses how you see the room. **Walk**
  walks it as a visitor does (W and S or the arrows walk, A and D turn, drag to look, click the floor to walk
  there, click a staircase to go up or down it, Fly to float above things); **Overview** turns round the whole room
  as before; **Plan** shows one floor from straight above, cut at head height, with a floor list in rooms with
  several floors. After adding something, click where it should go: it stands on the floor there, or a picture,
  text or video hangs on the wall clicked, facing the room. Drag a chosen thing to slide it along the floor or a
  wall; "Put it where I am standing" puts a station or a start point at your feet; choosing a thing in the list
  takes the view to it; "Go to start point" goes back. A hint over the preview says what the current view does,
  and "?" lists every key. The gizmo keys are now 1, 2 and 3 (W, E and R still work outside Walk, where they walk).
  The Overview and the Plan open on the chosen floor's walkable area, not the whole model's ground; "Larger preview"
  makes the editor fill the window (Esc or "Normal size" brings it back), and the preview no longer reaches under
  the page's sticky footer.
- **Upload a room file**: a whole room (a .vrpack room package, with its preview, seats, picture slots and stages)
  can be uploaded where an activity's surroundings are chosen: in the gallery walk and empty-room settings ("Upload a
  room file (.vrpack)") and in the room editor's Surroundings list. The file is checked first and refused with every
  reason when it does not pass (a zip bomb, a file name outside the package, data outside a model, a picture larger
  than 4096 pixels, HTML in a text, Draco or KTX2 compression, with how to fix each). The activity keeps its own copy,
  which backup, restore and duplication carry. Administrators can keep rooms for every teacher in the site's room
  library (Site administration > Plugins > Activity modules > VR room > Room library); an activity that uses one
  copies it, so removing it from the library never changes an activity. New capabilities:
  mod/vrroom:uploadpackage (teachers) and mod/vrroom:managelibrary (managers); new setting: largest room file.
- **Models are checked more closely**: a 3D model (.glb) whose data or pictures lie outside the file, or that needs a
  decoder VR room lacks, is refused when it is uploaded, with the reason.
- **Click to walk arrives**: a click on the floor (or "Take me there") now takes you all the way there instead of
  stopping at a corner, a door jamb or a gap in a room's floor; a walk that meets someone on the stairs waits a
  moment and goes on.
- **Click a staircase to go up or down it**: a click anywhere on a staircase (a step, the rail, its side or its
  underside) walks you all the way up or down it to the landing, facing the way the landing leads. Over a staircase
  the pointer shows an arrow and "Go upstairs" or "Go downstairs"; in a headset the teleport lands on the far
  landing. Walking with the keys or the stick still stops wherever you like. Rooms can also declare their flights.
- **Cats**: a room with a cat (the home kitchen) can have none or up to six, each with its coat ("Surprise me" gives
  each a different one), set in the room editor. A chased cat runs to one of its refuges at random (upstairs,
  downstairs, outside or onto a perch, never just round the corner), and in a live room everyone sees the same cats
  in the same places (with a vrroom-sync companion server, shared cats need the server's update: with an older one
  each person sees their own cats).
- **Never stuck on a balcony**: walking along a railing, a balcony edge or the corner of a stair can no
  longer trap you; the way you came is always open, without switching to fly mode.
- **Slide down the fire station's pole**: upstairs, click (or tap) the pole to slide down to the ground floor
  in one smooth move; in a headset it is a quick fade. From farther away on the upper floor you walk to the
  pole first; from below the pole only says it goes down. Rooms can declare such slides.
- **Picture slots (drop zones)**: rooms can now have places made for pictures (frames on a wall, a
  noticeboard, a screen). In the room editor, the room's slots are listed below the 3D view and outlined in
  it: fill a slot with one of your pictures (or drop a picture file on its outline), change it, take it out,
  or give it a description for people who cannot see it. The picture is fitted inside, keeping its shape;
  framed pictures get a mount. A picture whose slot a room no longer has stays where it was and is offered
  again. Gallery stations fill the room's slot of the same name. Dropping a file needs the plugin's update
  to be installed (it adds a web service function); the Fill button always works.
- **Seats**: in rooms that declare them, click or tap a chair (or look at it and press Enter) to walk over
  and sit down; look around as you like, and take a step (or move the stick) to stand up again, never on top of
  someone else. In a live room the others see you sit, and a seat someone sits on is not offered (with a
  vrroom-sync companion server, seats need the server's update: an older one leaves them out). Look around while
  seated with the mouse, A, D or the arrow keys; W or the Stand up button stands you up. Known limit: in a
  headset, choosing a seat takes you to it but does not sit you down yet.
- **Presentation screen**: in a room with a screen (the lecture hall), upload slides in the room editor (a PDF
  works everywhere; PowerPoint or OpenDocument where the site has a document converter; pictures make a slide
  each). The slides are prepared in the background ("Preparing your slides…") and appear on the screen. At the
  lectern, Page Down and Page Up (or the lectern's buttons) change the slide; it is announced, and in a live room
  everyone sees the same slide. "Who can present" (activity settings): teachers only, or also anyone standing at
  the lectern, for student presentations. The list view shows the slides as pictures. Live slides through a
  vrroom-sync companion server need the server's update. New site settings: largest slide deck and most slides.
- **Walking paths** ("Take me there", click to walk, walking to a seat) now go everywhere the walker itself can:
  upper floors, stairs, row passages and behind counters that paths used to give up on.
- **Walking where you clicked faces the way you go**: on a click-to-walk, "Take me there" or a walk to a seat or
  a station, the view turns smoothly to look along the path, round corners and up stairs. Look round yourself
  during the walk and your look wins. Headsets are not turned.
- **See yourself**: while seated, the "See yourself" button shows you sitting there, from about 2 m away; drag,
  swipe or use the arrow keys to go round, the wheel to come nearer or go farther; Escape or the button again
  returns to your own eyes. Only you see this view.
- The pole slide is a little slower, and takes longer on a taller pole (about 2 s for the fire station).
- The speaker button is now called "Mute sounds": it mutes the chimes and other sound effects (and a room's
  own sound, where a room has one).
- **Removed: the rooms' ambient sound.** The ready-made rooms no longer play a computer-made background sound;
  it did not sound like the places it was meant for.
- **Rooms you can't get stuck in, with proper stairs**: in every ready-made room the floor you can walk on keeps
  clear of walls, railings and furniture, railings have a rail at knee height, and every staircase has room to
  step on and off at the top and the bottom. The escape lab's loft has full head height under the roof (its
  bookcase no longer runs into a rafter) and a wider stair; the fire station's stair no longer starts against a
  wall; the lecture hall's aisle is no longer blocked by a bin; furniture no longer passes through walls or other
  furniture.
