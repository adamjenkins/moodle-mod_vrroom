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
- **Buttons in a machine's panel** and in the group's panel, and grey badges, can be read in light mode as in dark; the choice
  that is chosen has a ring.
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
