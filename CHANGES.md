# Changes

## 0.2.9 (2026-12-24) — BETA

Needs Moodle 5.3 (5.3.0 or later). People in a room can walk, guide, work and talk; machines are worked by hand; tasks
and rules can do more; walls can be painted. The upgrade changes the database and runs on install.

### New

- **Guided tours.** A person takes a visitor, or a whole live room, from stop to stop, on foot or carried along. The
  teacher sets the stops, what is said at each and what it waits for, and can make the tour a task.
- **People who know the way.** Ask a person "Where is...?" and they point at the place, or walk there with you. A person
  set as a guide says what to do next.
- **People with something to do.** On their rounds people look round, reach, wipe, work, bend down or stretch, stop for
  whoever talks to them and give way. Rules can show, hide or move them, or send them through a door.
- **Questions inside a talk.** A person can ask one of the activity's questions. The replies are its answers, graded as
  usual, and the talk goes on by right or wrong.
- **Asking again is part of the talk.** A line can come through garbled, too fast or in another language the first time. The
  student asks for it again, and a task can count that.
- **Talks with an AI (needs an extra plugin).** With a character brain installed, a person can talk freely towards goals the
  teacher sets, with a Hint button if the teacher wants one. With voices set up there, lines are read aloud. The scripted
  talk stays and steps in when the AI cannot answer. One setting switches the whole activity between AI and script.
- **Talks in a headset.** Point at a person to talk to them on a panel beside their head. Notes, meters and Exit are within
  reach of a hand.
- **Machines worked by hand.** Handles, wheels and cranks turn and slide by mouse or finger; the sliders in the
  machine's panel do the same by keyboard, and the list view has them too. A new set teaches fractions,
  ratios, decimals and gears. In rooms and stories you import, a machine can have goals that count as tasks.
- **Paint on walls and floors.** In the room editor a teacher paints with spray can, chalk, brush or marker, and adds
  ready-made marks, words and pictures.
- **More for rules.** An action can wait up to 10 seconds, turn a part of a thing or show an item. A rule can answer a thing
  laid in the wrong place. A task can stay hidden until a rule shows it, and the names of locked tasks can be kept back.
- **Portals are walked through**, and one with no way back asks first.
- **Animals.** A dog, a parrot, small birds and a hen join the cat, in any 3D room. You put them where you like, on a table
  too, and they stay still for whoever has asked for less motion.
- **Avatars.** Historical costumes, from ancient Greece to 1958, for the people in a room, and a role can dress the
  student who takes it. With the separate plugin VR avatar also five more hats, a hairstyle, things to hold in the right
  hand (a tray, a clipboard, a lantern, keys and more), and any colour for skin, hair, eyes and clothes.

### Changed

- **The room editor shows titles only.** Explanations wait behind Moodle's help icon. A refused save says in the page's own
  words which task, rule or field is wrong.
- **Dark mode and colour schemes.** Speech bubbles and panels follow Moodle's light and dark mode. With the separate
  plugin Accessibility (`local_accessibility`), they and the toolbar follow its colour schemes.
- **Faster rooms.** People, machines and large rooms take less work to draw, and the next room is made ready ahead.
- **On a phone** nothing covers the machine you work at, and the joystick stays under your thumb.
- **Locked things say what comes first**, by the task's name.
- **Unused files** of an activity are deleted by a daily task once nothing has used them for 30 days, no longer by a save.
- **Timers and meters.** The editor refuses a meter that loses more than 1000 a second, and a timer that starts again more
  than once a second. An activity you restore or copy keeps the ones it has.
- **Restoring an activity** now also leaves out a room or exhibit package when its description is too large to be read here,
  its 3D model file is damaged, or the disk has no room to unpack it. The restore log then names the package.
- **Live rooms say what is kept.** The notice before joining now names it: which live room a student was in and when, what
  they did for the tasks and the place where they left off. Voice, pictures and movements are not recorded.

### Security

Update soon if teachers on your site use files made by others, or if you use live rooms. Found in our own audit.

- **Uploaded models, room packages and slides** are checked more strictly, and messages about them are shown as plain
  text. A damaged or oversized file is refused in words and no longer slows other rooms.
- **A room's own files** (3D models, pictures, sounds) are loaded only from your own site, whatever an imported or
  restored room says.
- **Reports about people** follow separate groups. A person who is reported neither sees nor closes that report.
- **Rooms with timers and meters** use a limited amount of the server's work.
- **In live rooms** one person can no longer fill the page with messages and invitations, and pokes from somebody you
  muted are not shown.

### Fixed

- **Every source file has its header.** Four files lacked all or part of the Moodle header, among them the adapted
  `mozlightmap.js`, which stays under the Mozilla Public License 2.0. Reported by Volodymyr Dovhan (`@volodymyrdovhan`) in #1.
- **The third-party libraries are listed at the plugin's root.** `thirdpartylibs.xml` names every bundled library and
  picture in one place; before, two sub-plugins had a list of their own. Reported by Volodymyr Dovhan
  (`@volodymyrdovhan`) in #2.
- **A finished attempt has every step.** Finishing waits until all steps are saved. Steps not yet sent survive a reload of the
  page and a site upgrade.
- **Trying other surroundings in the editor** keeps the role-play places and machines a teacher made or changed, and puts
  everything on the floor of the new room.
- **Stories and copies come in whole.** An imported story keeps its roles, and a restored activity keeps a room whose
  tasks use its own exhibit package.
- **3D models without surface directions** are no longer drawn with black squares.
- **The follow view** is no longer filled by your own back near a wall, and slips past posts. On a phone held upright the
  camera stands further back and higher, so your own figure no longer hides the way.
- **Avatars.** Legs no longer come through skirts and robes, and collars and shoulder pieces lie on the body.
- **Machines and other exhibits with sliders** can be worked by keyboard alone.
- **A person's mouth** stops when their line is over, not when the bubble closes.
- **The story checker** raises fewer false alarms.
- **Another grading method, or another worth of a failed attempt,** reaches the gradebook when you save the settings; this
  can also change who counts as having completed the activity. The update itself changes no grade. If your gradebook is out
  of date from an earlier change, choose another method, save, choose the right one again and save.
- **Failed attempts.** An answer that fails the attempt closes the room and says why, with no other try and no hint. Where
  the activity waits until a teacher deletes the failed attempt, its page now says so.
- **Things a student can pick up** can now be carried in the list view too, when the teacher left their physics settings as
  they were.
- **Costumes have names** in the room editor on sites without the separate plugin VR avatar.
- **Slides replaced while they are being prepared** stay replaced, and slides that cannot be prepared say why.
- **Large models.** A room can be composed from a model of up to 1.5 million triangles; a larger one is refused in words.
- **Live rooms** can be joined when an activity or a group has a `<` in its name.

### Known gaps

- Beta. Tested in desktop browsers (Chromium) and at phone size; not yet tried in VR headsets, Firefox or Safari.
- Live voice has not been tried by people talking to each other across networks.
- A timer that rings every few seconds is summed up when a student has been away for over two hours, and one that also does
  many things at each ring can pause while nobody does anything; it goes on with the student's next action.
- In a room with a timer that rings, the page can play the last ring again instead of the line a student's action causes.


## 0.2.8 (2026-12-15) — BETA

Needs Moodle 5.3 (5.3.0 or later). The room composer, the story editor and checker, the story library, room
mechanics, house rules, shared state in live rooms, weather and seasons, and the Space room with its orrery. This
release changes the database (the upgrade runs on install). No issues were reported on GitHub for this release.

### New

- **Make a room in the browser (room composer).** A teacher builds a room from a kit of parts (floors, walls,
  doors, windows, furniture), with levels, stairs with landings and railings, flat ceilings and roofs, a start
  point, spots and a PA speaker, and saves it as the activity's room. A room can also be made from an uploaded
  `.glb` model, which gets its own walk floor. Props from installed room packs are offered in a Props palette.
  A composed room can be copied to the site's room library and reopened from any activity. Without WebGL the
  tools, levels and parts list still work.
- **Edit the story in the browser (Story tab).** Conversations that open by condition, the room's screens changed
  by condition (with clock times and a live preview), rules that start at a clock time, announcements from the PA,
  house rules, weather changes, items a student carries and shows, people placed, posed and dressed part by part,
  their patrol points set by clicking in the 3D view, and room labels placed by clicking. A cut-scene editor makes
  a room's cut scenes from figures, moves, poses, gestures and dances, with a preview.
- **Story checker.** Finds a story's dead ends before a student does, and warns when a seat, a pole or a teleport
  pad sets a student down inside a closed zone. A teacher can dismiss
  a warning that is fine by design. "Preview from here" starts the teacher preview of the unsaved story from a time,
  a task or a person.
- **Story library.** A gallery of whole activities to use in a course or download, opened from a section's "Add
  content" menu ("VR room from a story"). The airport and the campground are the first two stories.
- **Room mechanics.** Meters that run down (with a time-pressure setting), a threshold trigger, and attempts the
  room can fail, with a grade for a failed attempt, a retry setting and the reason recorded. Carrying pieces into
  zones, a room clock with time of day, room parts driven by a meter, and cut scenes the room plays.
- **House rules.** Zones a student may not walk into yet ("No entry until…", which can wait on a completed course
  activity), with warnings from a guard, a step back, and a reset with its own cut scene filmed by the cameras a
  teacher chooses.
- **Live rooms share more.** A meter can be one for the whole room or each person's own (the teacher chooses). Room
  collect tasks count everyone's work. Roles have a limit, and a full role says who has it. Group tasks need
  2 to 8 people at once, and things too heavy for one are carried together, each person holding a grip point.
- **Per-student settings.** A teacher can give a student their own time pressure, or let them do group tasks alone
  (new capability `mod/vrroom:manageoverrides`; the overrides table sorts by any column).
- **Weather and seasons.** A room can declare rain, snow or autumn, with fog, tints and falling particles; the
  campground has all four seasons. A rule can change the weather, and the list view says the weather in effect.
- **New rooms.** A Space room with Sun, Earth and Moon (the new `vrroomsim_orrery` simulation: true motions,
  seasons, eclipses that match NASA's within a minute from 1800 to 2200, NASA maps credited), and a rods table for a
  rods lesson. The airport and fire station are ready for house rules, and the campsite has day, dusk, night and a fire.
- **Follow view.** Press T (or its button) to walk a step behind your own avatar, at three distances.
- **Teacher preview with controls.** A side panel that explains the house rules and drives the room (room time,
  meters, jump to a time).

### Changed

- **Avatars.** Faces have form; collars, neck rings and capes fit the body. Clothes drape over a chair or the floor
  when seated. Layered parts (hair, face, hems) no longer flicker at a distance. A seat is sat on from the front.
  People in a live room no longer walk into each other.
- **Picking things up.** A thing is held by the point it was taken by. In a headset a tracked hand pinches a rod.
  A rod put down near another snaps flush beside it, and near a table's edge it lies along it.
- **Keyboard.** A room keeps the keyboard once clicked into and gives it back on Escape; a chip says how. The
  editor has skip links, long lists are one tab stop, and items say their place ("3 of 16").
- **Room labels** in the 3D view are drawn facing the visitor, stay readable from afar, and the nearer of two that
  overlap is drawn.
- **Room files** get a new address whenever they change, so browsers stop showing old rooms.
- **Live rooms** are named after their activity ("Airport: live room 1").

### Fixed

- **Switching to the list view and back no longer hangs or slows the page.** The room took its listeners and the
  exhibit panel with it when it stopped only in part, and its GPU memory and keep-alive timers grew with each switch.
- **Live rooms never have two drivers** when a teacher or a slow browser joins late, and things held survive a short
  stall or a tab switch.
- **On a phone** the live room's Join button, the seated bar and the keyboard chip stay clear of the page's own
  buttons and the sticky footer.

### Security

- **A story's description can no longer carry a script link.** A story uploaded to the site's story library could
  give its description in Markdown with a `javascript:` link, kept as it was and shown, unclean, as the description of
  every VR room made from the story. A Markdown description is now turned into HTML and cleaned before it is kept.
  The story library came after 0.2.7, so no release had this.
- **The room editor's preview and story check refuse another activity's uploaded room**, as saving always did.
- **The rooms' cross-check offers only the parts of exhibit packages the activity may use**, and copying a composed
  room to the library is refused while the VR room activity is disabled on the site.

### Privacy

- A teacher's export lists the per-student settings they set. Backup and restore carry the new settings.

### Known gaps

The same as 0.2.7: not tried in a headset; group talks, one-to-one talks, mutes and the ambient ducking not heard with
real voices; browser runs in Chromium only.

## 0.2.7 (2026-12-11) — BETA

Needs Moodle 5.3 (5.3.0 or later). Fixes from a review before the Moodle Plugins directory submission; no new features
and no database changes. No issues were reported on GitHub for this release.

### Changed and fixed

- **A character's speech bubble no longer covers the role card or the character's head.** In a role-play room,
  talking to someone drew their speech bubble over "Your role" and its prompt; it now opens below them, as it does
  below the room's buttons, and never over the speaker's head (beside it, or on a phone below it). The speaker's name
  tag is hidden while their bubble is open, since the bubble names them.
- **Waving hands face the right way.** When an avatar waves, or raises a hand to ask to speak, the open palm now faces
  the people in front of it with the thumb in towards the head; it showed the back of the hand before.
- **The room's buttons fit on a phone.** In a live room on a narrow phone (360 to 430 px wide) the bar of buttons ran
  off the screen's left edge, cutting off the microphone, and "Walk" spilled over its neighbours; the bar now takes a
  second row there; the task list and the menus that open under the bar move down with it.
- **Grey text on the room's dark panels is readable.** The place and microphone line under each name in the People
  list, and "no hands up" in the raised-hands list, were in a dark grey meant for white pages; they now use the room's
  light grey, a little lighter than before (at least 4.5:1 contrast).
- **Tables sort by any column.** The attempts report, the room library and Reports about people sort when a column
  header is clicked, as Moodle's own tables do.
- **The browser tests' hooks are no longer switched on by developer debugging.** Only a Behat site, or a test site
  whose config.php sets `$CFG->vrroomtesthooks`, gets them.
- **With the VR room activity disabled** on a site, its room files (the built-in surroundings and the room library's
  packages) are no longer served.

### Known gaps

The same as 0.2.6 (below): not tried in a headset; group talks, one-to-one talks, mutes and the ambient ducking not
heard with real voices (tested by what each browser computes, without a voice server); browser runs in Chromium only.

## 0.2.6 (2026-12-06) — BETA

Needs Moodle 5.3 (5.3.0 or later); Moodle 5.2 is no longer supported. Shared worlds need vrroom-sync with `world1` when rooms run on the companion.

### New and changed

- **A person menu in live rooms.** Point at someone (or long-press them on a touch screen, or use "Actions" beside their
  name in the live panel) for a small bar of buttons: Follow, Message (a short message only they see, kept nowhere),
  Message in Moodle, Invite to a one-to-one talk, Hear clearly, Mute for me, and Report to the teacher. Moodle's block
  list is respected: you can't message someone who blocked you. A left click still pokes. In a headset, point the
  controller at a person for the bar over their head and press the trigger on a button; a message there is one of
  five short ones ("Come here, please", "Can you help me?", "Thanks!", "Follow me", "One moment"), as a headset has no
  keyboard. Messages, invitations and teachers' notices show at the bottom of the view.
- **One-to-one talks.** Two people who accept hear only each other, clearly, and nobody else hears them, until either
  ends it or leaves; everyone sees a mark over the two, never what they say. A new setting, One-to-one talks (on by
  default), allows them. With the companion voice server the server enforces it; otherwise each browser does.
- **Teachers in live rooms** (new capability Moderate live rooms): Bring everyone here, Everyone follow me (each
  student can stop), Mute for everyone (the muted person and everyone else see a crossed-out speaker over them), and
  Remove from the room (they can come back once the room has emptied). A teacher is never removed, and mutes another
  teacher only with the new setting Teachers may mute other teachers (off by default); a muted teacher can unmute
  themselves. Mutes last the visit only.
- **The browser tests' hooks are off on ordinary sites.** The room page's test object (which can act for the visitor
  and read the others in a live room) is built only on a Behat site, with developer debugging, or where config.php sets
  `$CFG->vrroomtesthooks` for a test site's own browser runs.
- **Group talk orbs.** A new object in the room editor's Add menu: a softly glowing orb with a group name ("Group A")
  and a colour. A student touches it and presses Join, and their group hears only itself, without the next group's
  voices; touching it again (or Leave) goes back to the room, and walking more than 8 m away leaves the talk. A teacher
  joins an orb with one touch, or from Group talks in the live panel, which lists every orb with how many are in it,
  and hops between groups in one step. A panel in the corner names the members with a dot while each speaks, marks a
  teacher, and says when someone joins or leaves (screen readers hear it too); in a headset it hangs below the view.
  Members wear a ring in the orb's colour over their heads. Needs the live room.
- **The room's ambient sound ducks** to half while someone you can hear is speaking, so voices come through over
  rain or a busy café; it comes back gently after. Voices you muted, or that a group or one-to-one talk keeps from
  you, don't duck it.
- **Reports to the teacher** arrive as Moodle notifications and are listed on a new page, Reports about people, where
  a teacher marks each one handled. The reported person's privacy export shows only that a report was made, not by
  whom or why.
- **Walk, run, fly, and fly through walls.** R toggles running, F flies (walls stop you), then flies through walls, then
  lands, and the HUD's Walk / Run / Fly button goes round them all; the choice is kept for every VR room. Three new
  settings, Running, Flying and Flying through walls, say which a room allows (walking always is). Flying through walls
  is off by default in an escape room, or where the tasks have an exit or a time limit. Activities from before keep how
  they moved: where flying was allowed, both kinds of flying are.
- **Avatars react to pokes** is a new setting, on by default, for VR avatar's pokes.
- **Ghost opacity when flying through walls** (site administration, VR room settings): how see-through an avatar is
  while its visitor flies through walls, 50% by default.
- **Poking (VR avatar).** Click someone's seated avatar and it flinches where it was touched (head, chest, shoulder,
  arm or leg), and everyone in a live room sees it. Poke the same person five times in a row and they say "Hey, quit
  poking me!" or one of nine other complaints in a speech bubble. A scripted character talks when clicked, as before;
  only quick clicks while it talks poke it. The "Avatars react to pokes" setting turns it off.
- **A red superhero's cape** while flying, in either kind of flying: it wraps over the shoulders from a collar to two
  gold clasps, hangs when hovering and streams out and flutters behind as you fly faster.
- **A ghost when flying through walls**: the avatar, cape and all, is half see-through (the site's Ghost opacity), and
  is exactly as before when it flies normally or lands.
- **Things that fall, roll, stack and can be pushed**, at true size down to rods 1 cm across.
- **Carrying**: pick things up, carry them, turn them about every axis, hold them nearer, further, higher or lower, put
  them down as held, drop, push or throw them, fill a bucket at a tap and pour it. Every action has a key (X picks up
  and puts down, Backspace drops, V pushes, P pours, J/L, I/K and U/O turn) and a button on the bar shown while
  something is held, for touch screens.
- **Plates and doors**: a plate goes down under enough weight (things, water, people) and opens its doors. A "press the
  plate" task counts for everyone in the room when the plate goes down.
- **One world for everyone in a live room**: everyone sees the same things in the same places, who holds what, the same
  doors open, and characters turning to the same person. A teacher can reset a room's puzzle.
- **Worlds**: a world file holds several linked rooms with their tasks; upload it with the Empty room or in the room
  editor, and export an activity as one with `cli/export_room_package.php --world`.
- **Checking a phone**: a seated avatar left idle now and then takes a phone from a pocket, looks at it for a few
  seconds and puts it away. Never in audience seating: a lecture hall, a theatre or any room or seat its manifest marks
  `audience`.
- **A fob watch with tails**: an avatar in the Tailcoat costume takes a pocket watch on a chain from the waistcoat
  pocket instead of the phone, reads it in the palm and puts it back.
- **The Dance menu says why** it offers only the wave (sitting down: "Sitting down, you can only wave. Stand up for
  the other moves.") or nothing (a hand raised, too soon after the last move), in a line at its top that screen readers
  also say; a refused move keeps the menu open with the reason. After standing up from a seat with See yourself on, the
  menu offers every standing move again (it offered only the wave).
- **Necks**: an avatar's neck always shows now, joined to the head and the shoulders, and bends as the head nods, turns
  and tilts. Leaning forward or sideways on a seat, it used to show a cut-off edge with the room seen through it. It is
  longer on every body (the head and eyes stay where they were; the body hangs a little lower), thicker on the slim
  body, and shaded like the face. In the arm-letters dance the hands meet beside a hat instead of in it.
- **Distant scenery stays in view**: a room's sky and far scenery (a city across a canyon, the far side of a sky dome)
  are no longer cut away into a flat patch of sky colour; how far the camera sees now follows the room's size.
- **Moodle 5.3 only.** VR room and its parts now need Moodle 5.3.0 or later; Moodle 5.2 is no longer supported.
- **A package's licence can be changed after upload**: "Change the licence" beside each package in the site's room
  library and in the activity's list of its packages. Before, the only way was to upload the package again.
- **More is allowed in an exhibit, with a warning instead of a refusal**: a size under 2 cm, a loop under 0.1 s, more
  than 8 speeds, more than one cut plane, a part exploded more than 5 m, a ride slower than 0.1 or faster than 5 m/s,
  an inside shown smaller than the exhibit, and a picture's description longer than 1000 characters. Only what the live
  room cannot carry is still refused (a size over 20 m, a loop over an hour, a speed over 16 times).
- **Any number of people (characters) in a room.** Over 20, the room editor warns that the room may run slowly on
  phones and headsets; before, the room could not be saved.
- **Clearer messages when a room cannot be saved or built**: teachers get a plain message, and the technical details
  go into the debugging information instead of the message.
- **Headsets**: the 360° photo no longer shimmers where it is seen shrunk, and fixed foveation is moderate instead of
  the strongest, so fine lines at the edge of the view no longer crawl as you turn your head.
- **A person's conversation bubble no longer covers the room's toolbar or the task list**, and stays wholly inside the
  room at the edges of the view.
- **Stairs**: half way up a flight that rises 1.2 m, a click above now goes up and a click below goes down (before, one
  way was taken whichever was clicked).
- **Uploading room packages** (`mod/vrroom:uploadpackage`) is now marked as a risk of cross-site scripting in the
  permissions, as the package's texts and models are shown to everyone who opens the room.
- The built-in viewer and the four templates have their own icons on the Plugins overview page.
- **The room editor**: its toolbar stays on one row (the photo editor's extra Add buttons go in its More menu when
  they would not fit), and in a photo room the details are under the photo, which gets the editor's whole width.
- **The room editor shows the 360° photo** in a photo room's details (it showed a grey "360° photo" box for every
  photo).

### Known gaps

- **Not tried in a headset: the changes since 0.2.3**, this release's included. They were tested in desktop browsers
  and at phone size only.
- **Not heard with real voices:** group talk orbs, one-to-one talks, Mute for everyone and the ambient sound's ducking
  were tested by what each browser computes it should hear (who hears whom, the duck level), in two-browser runs
  without a voice server; nobody has yet listened to them through a real voice connection.
- **Tested in Chromium only:** this release's browser runs used Chromium; Firefox and Safari were not tried.
- **Voice through the companion service at lecture size is unproved.** Live rooms through the companion were tested with
  two or three people, not tens.
- **The exhibits are plain test models** (a pump, a gas cylinder, a lab bench): they show what exhibits can do, not
  finished teaching material.
- **Start-up:** the room editor now fetches its 15 parts separately when opened. Measured, they arrive within 0.1 to 0.2
  s of each other, and the editor is ready in about 5.5 s on the test server, as before; a room starts in 2 to 3 s
  (0.2.2: 3.5 to 3.9 s), and other pages carry 2.7 MB less JavaScript.
- **A rare automated-test failure comes from Moodle itself:** right after the test site is reset, a page's first load
  can fail now and then, which stops one test; run alone, it passes. Part of it is a Moodle core bug, MDL-90681, fixed
  in Moodle 5.3.2 and 5.2.6, so sites on older 5.3 builds may still see it. The rest is under investigation.
- **On the terrace garden's upper terrace**, the place to stand up from the east bench's last seat is reached only along
  a very narrow strip, so a click on that seat may not walk you there; walk up to it first.
- **Two rooms keep their 0.2.2 walkable floors**: the lecture hall and the terrace garden were not rebuilt in time;
  their small notches round posts and furniture edges are still there.
- **Some new motion has only been checked in tests**: crossed ankles and other fidgets in the lap, and glances between
  people in a live room, were not yet seen in a real room.
- **On a phone, the room editor's toolbar takes two or three rows**, so the photo starts below the first screen;
  scroll down to it.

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
- **No more limits on what a maker puts in a package.** VR room no longer refuses a room or exhibit for its size
  (the 50 MB package limit and every file, triangle, draw-call, node and texture limit are gone), for how many
  stations, levels, links, stairs, picture places, stages or role-play places a room has, for a stair's width, or for
  leaving out credits, a web address, subjects, ages, a preview picture, a fact sheet or English texts. Subjects and
  ages are the maker's own words; texts may be in any language. Only what keeps a site safe (no paths out of the
  package, no zip bombs, no markup in texts) and what VR room needs to read the files is still checked, plus two
  counts the live connection carries in a fixed range (400 seats, 6 creatures). How large a file may be uploaded is
  now the site's own Moodle setting; the "Largest room package" setting is gone. What may load slowly on phones and
  headsets is still said, as a warning, never a refusal. The maker's guide says which checks remain and why.
- **The command-line room export** keeps a room's own licence, credit and source as they are; it no longer turns
  another licence into CC BY or makes up a web address, ages or subjects.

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
- **Some new motion has only been checked in tests**: crossed ankles and other fidgets in the lap, and glances between
  people in a live room, were not yet seen in a real room.
- **A room holds at most 20 people (characters)**, so a big audience is 20 at most.

For what earlier releases changed, see `changelog.md`.
