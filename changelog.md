# Changelog

All notable changes to this plugin are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [0.2.13] - 2026-12-31

Version 2026123101. Database: `vrroom_attempts` has two new columns, `seed` and `dayseed`; the new tables `vrroom_paintings` and
`vrroom_strokes`. Released with it: `vrroomruntime_builtin` 0.2.13 (2026123002). Changed templates: `editor_inspector`,
`editor_logic`, `editor_page`, `report_attempt` and `view_page`, and `listview` and `shell` of the runtime. New ones: `paintings`, and
`canvasflat` of the runtime.

### Added

- Random orders (`shuffles` in the graph; `classes/local/graph/shuffles.php` and its twin `shuffles.js`): up to 8 decks of at most 24
  cards. A card holds a task, what appears with it (`shows`) and its own ids, numbers (`things`) and texts (`words`). `take` draws some
  of the cards, `first` and `last` keep their place, `reveal` turns them over one after another or all at once, `clears` takes away
  what came with a card. Every round draws again, and avoids the order before it where another is possible.
- `{card:<order>.next.<name>}`, also `here` and a place from 1, in actions and texts, so that one rule serves every order; the trigger
  `card_done`; the condition `shuffle` in rules, conversations, screens and house rules.
- Guided tours: `tour.pace` `run` (3.2 m/s, 1.8 on stairs, easing out before a stop; avatars get a running step, a figure its `run`
  movement if it has one), `tour.begins` `arrival` (`tourgreet.js`: the guide opens the talk; with `stay` the visitor stands until
  the question is answered, in VR without teleport and stick walking; not in a live room or the list view),
  `tour.after` `stay` (the last stop, and the end of each `lead`, is the guide's post for the rest of the visit; not in a live room)
  and `tour.ways`, 2 to 4 rows of stops instead of `stops`, started by the reply that leads to the first stop of one.
- Tools in the hand: `tool` and `struck` of a thing (`room_tools.php`, `toolrules.js`, `handtools-lazy.js`). `stays` or taken and put
  down; `strike`, `touch`, `wipe`, `light`, `find`; the way of the working part between two frames is tested. Events `<thing>-hit`,
  `-hit-left`, `-hit-right`, `-wrong`, `<tool>-hit`, `-wrong`, `-taken`, `-put`.
- `dark` of a scene (`level`, `glows`), the rule action `dark` (`level`, `fade`, `scene`), `shadows` of a tool, `beams` of a struck
  thing, and the events `<thing>-lit` and `-lit-by-<n>`. `darkness-lazy.js` changes the last step of every material of the room (own
  light down, light of up to 6 torches added); `torches-lazy.js` has everybody's lamps. A pose carries the torch as `lt` (`codec.js`).
  Somebody else's lamp fades in and out over 0.4 s, whatever their browser sends, so that nobody can make a room flash.
  Nothing of it is fetched in an activity without `dark`, a `dark` rule or a tool that lights.
- `lanes` of a scene (`wordlanes-lazy.js`): words or models that come towards the visitor in rounds. Events `<lane>-started`, `-hit`,
  `-wrong`, `-missed`, `-round-<n>`, `-done`.
- The kind `canvas` (`room_canvases.php`, `canvaspaint-lazy.js` and the other `canvas*-lazy.js`). Paintings are kept as strokes in
  `vrroom_paintings` and `vrroom_strokes`, with `mod_vrroom_open_painting`, `mod_vrroom_save_painting` and `mod_vrroom_get_painting`,
  the events `painting_finished` and `painting_viewed`, privacy, backup and reset. PNG and PDF are made in the browser, without a
  library. Limits: 3000 strokes, 1500 points a stroke, 300 000 points a painting, 60 strokes and 1 MiB a request; and how far a
  stroke goes, in widths of its brush (`strokes::MAX_WAY`).
- `far: true` on a thing: Enter and the headset's ray take it past their 6 m and 30 m (`metWithin()`, `isFar` of `createXrInput()`),
  and the help for small targets works for it, also in the middle of the view. What stands before it, however far off, hides it.
- Fixed: the follow view, the seated view, a dance and cut scenes kept the far plane of 300 m the camera has before the first room is
  there; they now take over the whole lens each time they are placed (`viewlens.js`).
- Fixed: people who walk (tours, leading, rounds, the way home) take their height from the walk surface between the corners of their
  path (`onFloor()`), and their legs stand on the floor where they are, not on that of their post. On slopes each foot stands on the
  tread drawn there. A running foot no longer slides while it is down.
- Changed: the walk and the run (`footStep()`, `strideDrop()`): a foot rolls from the heel over the ball and stands still while it is
  flat, the ankles are 13 to 15 cm apart (before 17 to 24), a standing knee bends by 16 degrees at most (before 29), steps of 0.70 m
  at 1.35 m/s (before 0.61). The seat is tucked in between the thighs while they hang and round while somebody sits.
- Changed: the arms of the walk and the run are set by their joints (`armStride()`, `strideArm()`) instead of by a line the hand slides
  along: walking, the upper arm goes about 19 degrees forwards and 16 back and the elbow bends from about 5 degrees behind to 30 in
  front (before always 30 or more), a little after the shoulder; running, the upper arm goes up to 49 degrees back, and the elbow
  stays between 80 and 106 and closes in front, where it opened before. The hand follows loosely with curled fingers and goes
  inwards in front, the chest turns with the arms (`shoulderTurn()`), and people and their two arms differ a little. A hand that
  holds, points or waves does so as before.
- Fixed: a guide on a stair counted the height to the visitor three times and waited for somebody who was close behind already, until
  they gave up and went home (`apart()`).
- The order comes from `vrroom_attempts.seed`, set by the server as the attempt begins; with `same` from `dayseed`, one for all who
  start the activity on one day. Page, list view, marks and reports draw the same. Backups, the privacy export and world files have it;
  a world added to an activity gets its orders renamed where the id is taken. A preview draws anew at every start.
- With `take` the points belong to the places in the order. The attempt report leaves out the tasks that did not come.
- The story check finds a card nobody can finish and one that waits for a card which may come later.
- The section *Random orders* of the room editor (`editor_shuffles-lazy.js`), with the cards among the choices of rules, conditions and
  screens.
- A menu on the left hand in a headset (`xrmenu.js`), opened by *Menu* on the wrist in place of its board: a button that goes round
  the paces the activity and the room allow, the tasks with their hints, *Get a hint* and *Take me there* (a jump in a short fade),
  the moves to dance, the things carried, the sound, the microphone in a live room, the way back to the start, the list view and the exit.
- A guide to the controllers with pictures. It stands before somebody who enters a headset until they close it (new preference
  `mod_vrroom_headsetseen`, in the launch config as `look.headsetseen`), and is in the menu after that. It follows what is there: one
  controller or two, a room without flying, a 360° photo.
- Dancing in a headset: the own avatar dances up to 2.2 m before the visitor, turned to them; the view stays theirs. In a live room the
  others see the move as they do from a screen.
- A board on the right hand in a headset (`exhibitboard.js`) with what the exhibit at hand offers, read from its own description.
- A or X calls the menu before the visitor; held for 2.5 seconds it leaves the headset's view.
- `look.size` on a character, 0.5 to 1.25 (`personsize.js`): eyes, seat, label, click area and talk panel go with it.
- `rules_while_locked` and `quiet_take` in the graph, `withdraw` on a `hide` action, `every_grip` in a thing's `physics`, `title` on a
  reply with `end`; zone and meter ids in `hidden`, `show` and `hide`. All are optional and in the room editor.
- `handle` on a model or a thing to pick up (`room_actions.php`, `worked.js`, `handlesteps.js`): turned, slid, or drawn out as a ring,
  with 1 to 8 named stops, or kept turning (`round`). Tasks, rules and conditions hear `<thing>-at-<stop>`, `<thing>-turning` and
  `<thing>-stopped`. With `moves` a shape key or the size of up to four things follows.
- A bar on the screen with a button for each stop (`actionbar.js`), the same buttons in the list view (`listworked.js`), Enter for the
  next stop and Shift+Enter for the one before.
- The room editor's fields for all this (`editor_handles-lazy.js`), and its stops among the things a task or a rule can name.
- `held` on a thing that can be carried (`room_actions.php`, `held.js`, `heldthings.js`): `level` (`<thing>-tilted`, `-level`,
  `-spilt`), `fast` (`-hasty`), `tips` (`-tipped-<way>`) and `shield` (`-shield-left`, `-shield-right`, `-shield-off`), measured in the
  visitor's own space. What a rule hears is the same from a hand, a key, a button and the list view (`listheld.js`).
- `with` on a thing without physics (`lieswith.js`): it lies on another and goes along, in that thing's frame.
- `button` on any thing: what its button says.
- `gestures` of a room (`bodymoves.js`, `gestures.js`): `ducked`, `leaned-left` and `leaned-right`, with `<id>-over`. The own height is
  learnt, so standing, sitting and a child need no setting. Gestures send and keep nothing of where head and hands are.
- `gestures` of the hands (`handmoves.js`): `arms-up`, `arms-out` and `still`, with `<id>-over`; `arms-down`, `toward` (with `at`, a
  station, thing or person) and `wave`, done in a moment. Told from the height of the eyes, with one hand where there is only one, and
  not while a hand carries something or a panel is open. The story check has a notice for two `toward` less than 15 degrees apart.
- `shadow` of a room (`room_actions.php`, `shadowplay.js`, `shadowroom.js`): a lamp, a sheet, hands and up to 12 things. Tasks and
  rules hear `<shadow>-<thing>-near`, `-far`, `-off`, `<shadow>-hands-one`, `-two`, `-off`. The shadows are drawn by a shader of
  their own that throws each point on the sheet; no light is added. Its fields in the room editor are `editor_shadow-lazy.js`.
- The bar on the screen has the buttons of handles, held things, gestures and the shadow play together, on the keys 1 to 9, and the menu on the hand
  has them in a page of its own.
- The list view's buttons to carry something are there for things of their own too, not for blocks only (`listcarry.js`).
- The room editor's fields for these (`editor_held-lazy.js`). A thing keeps its place in the room when it is laid on another, taken
  off, or when the other is deleted.
- `page` on a parameter of `sim/numbers/machines.json`: the step of Page up and Page down (`bigStep()` in `exhibitpanel.js`; a tenth of the
  way without it). Home and End go to the ends, the same in every browser.
- `words` on an output of a simulation: results of the pizza, the ribbons and the crank that are parts of a whole are read out in words
  (`saidReadout()` in `exhibitreadouts.js`); what is seen stays the figure.
- The field type `wants` for character plugins (`brain::editor_fields()`, `host::FIELD_TYPES`, `editor_goals-lazy.js`): shown only where the
  plugin offers it, kept in the room where it does not.

### Changed

- The thumbsticks in a headset do the same on foot and in the air. The right one goes ahead, back and to either side the way one looks;
  the left one turns, and goes up and down while flying (ahead and back on foot). A single controller goes ahead and back and turns.
- Turning is smooth, up to 90 degrees a second by how far the stick is pushed; it was 30 degrees at a push. With reduced motion asked
  for it still goes in steps of 30 degrees.
- The panel of a talk stands 1.8 to 2.4 m away (0.8 to 1.4 m before) and is about three quarters as large in the view; so is the
  strip for a line in passing. Questions and messages open at 2 m (1.2 m before). Before a wall each comes nearer.
- B or Y says in the headset how one moves now.
- The room editor: the place named in a refused save is a link to its field (`placeOf()` and `fieldAt()` in `editor_words-lazy.js`), and
  the thresholds of a meter are said in words, "rises to 75" (`thresholdInWords()`).
- Following somebody into another room of a live room goes only where one could go oneself: a room one was in before, or one that open doors
  lead to (`mayFollowTo()` in `follow.js`). A teacher takes followers through any door, and a room that no door leads to can be followed into.

### Fixed

- Guided tours: a visitor taken along was carried to the very spot the guide stood on when a stop had no free place, or no path to one at
  that moment (`arrive()` in `tourride.js`). They stay `RIDE.behind` back and look for the way again.
- The Story tab of the room editor showed a code in place of words for a rule that starts the room again.
- *Fly* in a headset stops at walls, floors and roofs and slides along them (`flyFrom()` in `controls.js`, the step of the screen's
  flier, from the visitor's head). Whoever carries their own head into something is not moved, and the stick brings them back out.
- The handles of a simulation's machine can be taken in a headset (`xrinput.js`): with the squeeze or a tracked hand's pinch, by the
  place of the hand when it is at the handle, by the ray from further away, one in each hand. The controller buzzes at each notch
  unless less movement is asked for.
- A simulation cannot move the headset's eyes any more (`holdEyes()` in `xr.js`): the orrery asked the camera for its place while the
  picture was drawn, and all that came after was drawn from the middle of the room, the boards on the hands too.
- An exhibit's follow view in a headset (`xrcarry.js`) puts the head where the view is from, turned to what it follows.
- The board on the wrist hangs on a tracked hand's wrist too, and before the visitor when the hand is not seen (`xrwrist.js`).
- Panels in a headset come nearer before anything that stops the trigger's ray (`inway.js`), not only before the room's own walls.
- `xrinput.js`: people behind a clear pane can be talked to. `xrtalk.js`: a line's time stands still while a notice is in its place.
- A room that begins in the air keeps "Fly through walls" in a headset.
- No outline on scenery that does nothing; the outline is at most 3 cm wider than a thing.
- The arrival's floor under a view over a hole, and its direction before an unseen touch panel.
- `avatarjoin-lazy.js`: hanging cloth keeps its place far from the middle of a room.
- `listcarry.js`: the buttons to carry follow the hidden and locked state. `listmoved.js`: where a moved thing is. `listdrawer.js`: each
  press is told. `listview.js`: the id of an ending is not shown.
- `launch.js`: `end_attempt` waits for the last words, 90 seconds at most. `notices.js`: small lines more than 15 seconds old are
  dropped. `announcer.js`: the banner closes itself.
- The turbofan's text about the high-pressure compressor names the engine's inlet.
- `panels.js`: the heading of the progress panel, which has the keyboard when the panel opens, is no longer replaced a moment later.
- The people list of the room editor is drawn again only once the next field has the focus, so Tab after a change no longer leaves the list.
- A character plugin that does not know `right` or `wants` no longer has the save of the room refused (`host::validate_character()`).

## [0.2.12] - 2026-12-29

Version 2026122900, no database change. Released with it: `vrroomruntime_builtin` 0.2.12 (2026122900). The templates and the
simulations are unchanged. For talking by voice in a headset use `vrroomcharacter_ai` 0.1.4 or later.

### Added

- In a VR headset the thumbsticks walk: forwards and backwards the way one looks, faster with the stick pressed in, sideways turns as
  before. Both sticks do the same, so one hand is enough, and one can look round on the way: ahead is
  where one looked as the stick was pushed, and a turn turns it too. Walls, people and the edge of the floor stop one as on a screen; pointing at the
  floor still works.
- Flying in a headset has a stick for each hand: the left one goes up and down (forwards, backwards) and to either side without a turn,
  the right one forwards and backwards the way one looks, and turns (sideways). Before, the left one flew where its controller pointed and
  the right one went up and down.
- Characters with a brain (AI Characters) are talked to by voice in a headset. The site's AI policy and the microphone are asked for when
  *Enter VR* is pressed. Without a microphone or a speech service they talk from their script. Needs AI Characters 0.1.4 or later.
- A rule can start the room again within the same visit: the action `start_again` with a start point of any room and what the
  student keeps (`keep.items`, `keep.tasks`: `"all"` or a list). All else goes back by itself. Marks are never lost and never earned twice;
  answered questions, hints and a finish are kept, as with a house rule's reset, which now runs the same code. In the room editor
  "Start the room again".
- The condition `{"round": 2, "is": "from"}` (or `"only"`), wherever conditions stand. The report of an attempt says how many rounds
  there were and which tasks were completed in an earlier one.
- Items marked as notes (`"note": true`) have a heading of their own in the bag, in 3D, in a headset and in the list view.
- Meters that wait while the student is away (`"away": "wait"`).
- A room can say how one flies in it: the new room key `flight`, `{speed, allow, ceiling, start}`, each optional (Makers' guide, section 7).
  `speed` is 1 to 100 m/s (5 without it); above 5 the speed grows over a second on a screen and three in a headset, where the edge of the
  view goes dark as on a ride, and for somebody who asks for less movement a headset keeps to 5 m/s until the thumbstick is pressed in.
  `allow: false` is a room without flying; the activity's setting stays the upper limit. `ceiling: "bounds"` lets flight through walls go
  from 5 m under the room's bounds to 50 m over them, not from -5 m to 100 m. `start` puts the visitor in the air, at the room's opening
  view (`"view"`) or at a height over its start point. A room without the key is as it was.

### Changed

- Somebody who flies high sees far things without flicker: the camera's near limit, 5 cm, grows to as much as 80 cm (10 cm in a headset)
  while nothing is near, and is 5 cm again close to things and on foot.
- In a live room the others are seen gliding, not jumping, at the speeds the room allows.

### Fixed

- What a rule gives, takes, shows, hides or moves, the weather it brings and the tasks it opens, when only the clock set it off, appears at
  once, in the 3D view and in the list view. It appeared with the student's next action.
- In a room with meters but no clock, a meter that a rule sets ran on the page from the room's last whole second and not from the
  moment of the student's action, so that it differed from the server's until the next answer.
- What a rule said or did because a meter ran down was lost on the page when it happened just before the server's answer arrived.
- Restoring a course with many room packages no longer fills the server's temporary folder: the copy each package is checked from is
  deleted as soon as it was checked, not at the end of the restore.
- A full disk stops the restore with a message that says so. Before, the restore went on and removed good packages as "missing or not
  the package recorded".

## [0.2.11] - 2026-12-26

Version 2026122600, no database change. Released with it: `vrroomruntime_builtin` 0.2.11 (2026122600). The templates and the
simulations are unchanged. For talking without hands use `vrroomcharacter_ai` 0.1.3 or later, which keeps noise from being sent.

### Added

- The speech bubble of a talk with an AI character shows the talk as a chat: every line of the student's and the character's, with who
  said it, about three turns in sight and the rest to scroll to. The newest line stays in sight unless the student has scrolled up.
  On a small stage (narrower than 576 px or lower than 480 px) the bubble is kept to about half the height: the last lines are in sight,
  and the text box is one line high and grows with what stands in it. The region is `role="log"` and the keyboard scrolls it. A scripted talk's bubble is as it was.
- "Auto send speech", a checkbox beside Speak, on by default and kept for each user (new preference `mod_vrroom_autosend`, in the
  launch config as `look.autosend`). What was heard is sent a second after it stands in the text box, unless the student types or
  clicks there; when the character has answered and no voice sounds, the microphone opens again. It ends when nothing is heard, on
  typing, on Hint, with the talk, or with a press of the button. Switched off, the words wait in the box for Send.
- A character plugin's `listen()` is given `{quiet}`: true when the microphone opened by itself, so that hearing nothing needs no notice.

### Changed

- While it listens, the Speak button says "Stop listening" and does so; what was heard until then waits in the box.
- What is heard is added to a line already begun in the text box; it replaced it.
- After a character's answer the keyboard stays on the microphone button, in the room or in the talk's earlier lines if it was there.
- The licence of the 14 rooms in `environments/builtin/` is now CC BY-SA 4.0.

## [0.2.10] - 2026-12-25

Version 2026122500, with a database change: `vrroom_packages` gains `missing`. New bundled simulation `vrroomsim_phenomena` 0.1.0
(2026122400). Released with it: `vrroomruntime_builtin` 0.2.10 (2026122500). The templates and the other simulations are unchanged.

### Added

- `vrroomsim_phenomena`: 32 exhibits to stop at their named moments, slow down and, where there is something inside, open, each with its
  settings and readouts, in the room editor among the exhibits and in the list view. Body and life: beating heart, breathing, ear, eye,
  muscle, nephron, nerve impulse, leaf, cell division, from DNA to protein. Matter: ice, water and steam, salt dissolving, electrolysis.
  Earth: earthquake waves, subduction zone, volcano, tides. Machines: four-cylinder, two-stroke and Wankel engines, turbofan, steam
  engine, differential, DC motor, three-phase generator, refrigerator, pendulum clock, canal lock. Physics: lenses, ripple tank,
  resonance, throwing a ball. The models of the ear, of breathing and of the heart are made from CC BY 4.0 sources, named in
  `thirdpartylibs.xml`. English only so far.
- **Rides along a line**: a boat, a cart, a whale or a lift carries a visitor from stop to stop, there and back, round or once; it sets
  off when somebody gets on, when a rule sends it or by a timetable. Points, stops and barriers in the room editor; tasks and rules can
  wait for arriving and leaving. With less movement one goes from stop to stop in a short fade, or chooses to ride along. The story
  check warns of a stop without a barrier, one outside the walkable part, and a ride nothing sends.
- **Figures**: a room package can bring people who are not human avatars (`figures`), chosen in the room editor; they talk, greet, walk
  at their own pace and sit, and may be up to 5 m tall.
- Weathers **storm** (soft lightning far off, with the room's own thunder), **mist**, **blowing sand** and **falling ash**, for rooms
  that declare them.
- A room package can bring the sound heard all round its room (MP3 or Ogg), told by its bytes and only with a credit.
- Doors: without a frame, with a light of another colour, or with a picture of the place beyond.
- "Guides speak of this room only", in a room's surroundings; a guide also says when the way on is open.
- **Meters in common**: when a world is added to an activity, its meter can be one with the activity's meter of the same id, as the
  same level or added up. Chosen in the room editor.
- **By keyboard alone, Enter takes what is near**: with nothing to use in the middle of the view it takes the nearest thing in
  front of one, up to 2.5 m away and in plain sight, a bowl on the ground or a bell overhead too. Its outline and its name show
  beforehand which it is, and a screen reader says it. Page Up and Page Down look up and down while walking; at a lectern they
  turn the slides, as before.
- Rule action **Move a thing** (`move`): a thing goes from where it stands to a place, a turn and a size, over up to 60 seconds,
  gently at both ends, once, and stays there, after a reload too. With less movement it is there at once; the list view says so.
- **Somebody who walks with the visitor.** A person's routine "Walk with the visitor" in the room editor, or a rule that sends
  them there: they come along from room to room, a little ahead at the edge of the picture, stand when the visitor stands and
  look where the visitor looks. A rule can leave them at a place of any room, let them join again, or send them home. In a live
  room everybody has their own. The list view says who joins and shows who walks along.
- **Lightning that strikes.** Places of a room can draw it: a thing or a station (in the room editor: "Draws lightning"), a part
  of the room's model or a point (in a package, scene key `strikes`). In a storm a branched bolt, another one each time, comes
  down on one of them now and then; what is struck glows from its tip to its foot and fades, with light on the ground round it
  and the room's thunder after it, later and lower from afar. Nobody is struck, no two strikes come within a second, and
  somebody who asks for less movement sees the glow alone, rising slowly.
- Rule actions **Call a lightning strike** and **Let a place draw lightning** (the next strike can go there); tasks and rules can
  wait for a strike on a place. Everybody in a live room sees the same strikes, and the list view says those of the story.
- The story check warns of a place that names a part of the room's model that is not there or is more than one thing.
- **A figure can stand in a movement of its own**, such as both arms up at a beam: a package names them (`rests`), and the room
  editor offers them for each person under "Stands". They stay in it while they talk and greet.
- **A rule can wait for several tasks**: it starts when the last of them is done, in whatever order.
- **A rule can have a condition** ("If" in the room editor, `when` in a package): it runs only if a task is done, a thing was
  used, a conversation ended so, something is held, a moment of the room clock has come or a course activity is completed, in
  any mixture of not, all and any. It is asked at the moment the rule is triggered, and "Only the first time" is used up only
  by a time the rule really ran. Packages that already carried a `when` had it ignored; it counts from this version on.
- The story check warns of anything in a rule that no rule knows (a slip of the pen), of a condition that cannot be used as it is
  written, and of one that a live room cannot check for the other students. None of them keeps a room from opening or saving.
- **A figure can bring a lighter mesh for afar** (a node `far` in its model, on the same bones and the same points): it is drawn
  instead of the full one where the figure is small in the picture. Figures without one are drawn as before.
- Pictures on a figure (skin, relief) stay sharp where they are seen at a flat angle.
- **A model's animation can play once** and then stand still when a rule starts it, instead of going round and round; for one that
  goes round, the maker can choose the moment at which it stands for people who want less movement.
- **A rule can wait up to 30 seconds** before it does something (it was 10).
- **A sun or moon that fog does not hide.** In the room editor, under the room's surroundings: "Sun or moon", with its direction,
  height, size, colour and soft edge; in a package the room's key `disc`. Hills and houses in front of it cover it, as much as
  they can still be seen themselves.
- **Ring in the middle** is a choice among the view options in the room's toolbar, off to begin with and remembered for each
  person. The ring in the middle of the picture used to be there always.
- A backup made with "Include files" off says in its log which VR rooms leave their files behind.

### Changed

- The ring in the middle of the picture is off to begin with ("Ring in the middle", under Added).
- An exhibit's panel on an upright phone is a sheet at the foot; the picture moves up over it, and walking away folds it to its title.
  A room without tasks shows no task button.
- What lies wholly behind the end of a room's fog is not drawn, where the background has the fog's colour.
- A solid exhibit is not walked through, and a path or a jump does not end inside it.
- The README says how to have a web server compress what a room sends, and why backups need "Include files".

### Fixed

- **A long "About this exhibit" can be read to its end** on a low screen: it scrolls inside the exhibit's panel, with the wheel, a
  finger or the keyboard. So does a long text about a part.
- When opening an exhibit completes the last required task, the progress panel no longer opens as well, half under the exhibit's.
- The roles panel over the room ends above "Leave keyboard control" and scrolls; with many roles it ran out of the room. On a phone
  "Your role" under it keeps clear of the joystick.
- **One tap does one thing.** On a touch screen the tap that opened something in the room also pressed the button that came up under
  the finger.
- **A zone drawn a little above the floor counts.** A visitor whose floor lies up to 10 cm below a zone is in it; more than one
  centimetre was outside, and a required visit could never be made.
- **A closed mouth can be seen on brown and dark skin.** The natural lip colour had the skin's own lightness there; now it always
  differs enough, a lighter rose brown or, on tan skin, a deeper red brown. Fair skins and chosen lip colours stay as they were.
- **Somebody whose computer pauses stays in the live room.** A slow computer, a tab in the background, a locked phone or a server
  that answers late no longer takes them out of the others' picture after seconds: they stand where they stood for up to
  75 seconds and are there again with their browser's next word. After 20 seconds of silence somebody else may have their place in a
  full room. Who closes the page leaves at once, as before.
- A laptop opened again after a longer time goes back into its live room by itself, also when the network takes a moment to come
  back. It could read its own absence as another window having taken over, and stay out.
- Rain and snow can be seen before fog or a sky of about their own colour: they are drawn lighter or darker there.
- After a restore on the same site, a room whose questions sit in the bank of another course can have its settings saved again.
  They named copies of the questions that the restore clears away; the room itself used the right ones.
- A click on a short staircase or slope goes the way of the click from part way up, and so does one on stairs that turn back.
- A click on a steep path, a ramp or a hillside walks to the place clicked. It used to go all the way up or down, as on stairs.
- A guided walk whose end sets off a rule that hides its guide ends without an error.
- Pages in one live room agree better on the time: a slow answer of the server no longer puts a page's clock back by seconds.
- The face of somebody very tall is in the picture as a talk with them opens, also for somebody whose device asks for less movement
  (the view is there at once), and a visitor who walks up to them stops further off.
- The speech bubble of somebody whose head is well in front of their feet, a heron's say, no longer covers their face.
- A room's looping movements (clips named `loop:...`) stand still for somebody whose device asks for less movement. A gate or door
  of the story still opens to its end.
- **A backup without files no longer empties the rooms without a word.** Restored on another site, an activity keeps the names
  of the room packages, pictures, models, sounds and slide decks whose files did not come. Whoever may edit it reads on the
  activity's page what is missing and what helps; students read that the room is not ready. When the same package comes to the
  site (uploaded to the activity, to another one or to the library), the rooms are whole again.
- A room that used an uploaded picture, model or sound was built again from its template when that file was not in the backup, and
  the work done in the room editor was gone. The room now stays as it was made.
- A rule whose condition cannot be read never runs. The room editor and the story check already warned of it.
- One's own lightning, and the storm's, no longer wait behind strikes that others in a live room set off; of several strikes told for
  one place at once, one is shown.
- With the separate Companion service, a condition on a course activity opens for a student who has completed it, and "See yourself"
  shows one's own avatar and name. Only the built-in viewer was told both.
- Names of places that draw lightning and of a ride's stops go through the site's filters, as other names do (several languages).
- A package whose `package.json` has a list where a word belongs is refused with a message instead of an error page.
- A model with points far above any figure, or with a great many meshes for afar, no longer takes long to check or to show.

### Security

- A restored room package or exhibit is read again from its own package file, which must be the one its record names. Its texts,
  its description and its files come from there, not from what else the backup holds.
- A picture in a question's general feedback is not served for an earlier try while the question is open again.
- Live rooms: somebody back after more than 20 seconds of silence gets into a full room neither by listening nor by sending, and rooms
  whose people are only silent count towards the most rooms allowed.
- The privacy metadata names Moodle's messaging, through which reports about people in live rooms go out.

## [0.2.9] - 2026-12-24

Version 2026122402, with database changes: `vrroom` gains `characterai` and `characterhint`; `vrroom_attempts` gains `brains`; a
new table `vrroom_unused` notes since when a room package or an upload is unused. New daily task `clear_unused_files`. New
sub-plugin type `vrroomcharacter` (folder `character/`; none is bundled) and new bundled simulation `vrroomsim_numbers` 0.1.0
(2026122300). Released with it: `vrroomruntime_builtin` 0.2.9 (2026122402) and `vrroomtemplate_escape` 0.2.4 (2026122402: keeps
its own copy of a library room). The other templates and simulations are unchanged for users.

### Added

- Guided tours: a person's Tour in the room editor (stops, what is said and waited for, visitors on their own, with the
  guide or taken along, "Counts as a task", "Try the tour"), for one visitor or a whole live room.
- Directions ("Where is...?"), Lead the way, and a guide's reply about the next open task.
- Rounds with something to do at each stop (look, reach, wipe, work, bend, stretch), a line in passing, or a person who
  stays silent.
- Rule actions on people: show, hide and move them, walk there, leave or come in by a door, fast or slowly.
- Questions of the activity asked in a person's talk, in 3D, in a headset, in the list view and in the editor.
- Lines that come through wrong the first time (garbled, too fast, with static or in another language), with the button "Sorry,
  what was that?"; asking again, asking for slower words and saying that one did not understand are recorded, so that tasks
  can count them.
- Character brains: persona, goals with lead lines, the activity settings Characters (AI or scripted) and Hint button,
  the scripted talk as the fallback, a brain's data in backup, restore and privacy, its own links and settings page.
- Lines read aloud where a character brain offers voices, one voice at a time.
- Headset: talks with people by ray or pinch on a panel beside their head, lines from afar as a strip low in the view, the
  bag as a card, meters as bars on the wrist, and a jump that ends at a wall or a shut door.
- Exhibits with handles for mouse and finger, resting places, goals that tasks wait for (in imported rooms and stories; the
  editor lists them but does not make them), hints, a crank that sets
  other things in the room going; all of it in the list view and by keyboard too.
- `vrroomsim_numbers`: machines for fractions, ratios, decimals and gears, and a crank.
- Painting by the teacher in the room editor: spray can, chalk, brush, marker, marks, words and pictures.
- Rules: a delay of 0 to 10 seconds, "Show an item", turning a thing or a part of it, the trigger "a thing is laid in the
  goal of another", tasks hidden at the start, a finished task kept in the list when a rule hides it, locked names kept back.
- Portals are walked through, with a question before a way of no return.
- For room makers: a thing in a room can be one to ride (a bicycle, a cart).
- Animals in any 3D room: dog, parrot, small birds and hen beside the cat, placed by the teacher.
- Avatars: costumes of ancient Greece, Milan 1490, England 1684, London 1843, workshops of 1880 to 1900, the 1940s and
  Japan 1958, for people and roles. Chosen in the separate plugin VR avatar (`local_vravatar`): five hats (linen cap, peaked
  cap, small hat, school cap, towel), the Shaggy hairstyle, 15 things for the right hand, any colour for skin, hair, eyes
  and clothes, and several parts of one kind worn together.

### Changed

- Room editor: titles only, with the explanations behind Moodle's help icons; a refused save names the task, rule, action and
  field; the list of keys is behind "?" over the preview; after a change Tab goes on to the next field.
- Speech bubbles and panels follow Moodle's light and dark mode; with the separate plugin Accessibility
  (`local_accessibility`) they, the toolbar and the chips follow its colour schemes.
- Speech bubbles and notices keep clear of the meters, the joystick, "Join the live room" and the person who speaks; a
  notice stays as long as it takes to read.
- Drawing: a person in 5 to 7 pieces, fewer triangles far away, rays tested only against the triangles near them, the next room
  made ready while the visitor is still in this one.
- Phone: the live room's join panel is one low bar, buttons are 44 px high, and nothing lies over a machine in use.
- What is locked names the task that comes first, unless that one is hidden from the student.
- Unused room files, photos and models go by a daily task after 30 days without use; a save no longer deletes them, and a save
  that names a missing room file is refused.
- Enter at an exhibit opens its panel and puts the keyboard on its first control; Escape closes the panel and goes back to
  the room. A slider of the number machines that shows a part of a whole is read out in words (3 quarters).
- A long name stands on two lines over a person's head.
- Whoever waves looks at the one who sees it, a person who points at something behind turns half way and shows the whole arm,
  and nobody in the clothes of a time without phones takes one out.
- Room editor: a rate over 1000 a second, and a timer that comes round faster than once a second, are refused.
- Restore leaves out, with a line in the log: a package whose description is over 2 MB, or over 512 KB with more than 20,000
  lists and objects; an exhibit whose .glb has a wrong chunk layout; an exhibit package the disk has no room to unpack.
- The notice before joining a live room says what is not recorded (voice, picture, movements) and what the attempt keeps (the
  live room and when, the actions for tasks, the last place); the privacy metadata names the live room too.
- Listing pictures (`.camp/screenshots/`): nine new ones, all of rooms that come with the plugin.
- `CHANGES.md` holds the newest version only; `.github/workflows/moodle-release.yml` publishes a tagged version on the
  Moodle Marketplace.

### Security

- Uploaded models are checked more strictly, and messages about them are shown as plain text.
- Room packages: `package.json` and the texts hold at most 512 KB together, a package needs its unpacked size free on the disk,
  and a stored package that cannot be read is marked in the library and leaves other rooms alone.
- Rooms and tasks: at most 2 MB each when saved or imported.
- An activity that is restored or copied keeps what an earlier version took in, but for the packages named under Changed.
- Surroundings: a room's own files are loaded only from the site itself.
- Meters and timers: the work they give the server is limited.
- Reports about people: only for those who may see both people, never for the person reported; without another teacher they
  go to a manager or a site administrator.
- Slides: at most 8000 by 8000 pixels a picture, and ten minutes for a PDF.
- Exhibits in live rooms: limits on the records of people who present only by standing at the exhibit.
- Changing the licence of an activity's room package also needs the right to edit its rooms (`mod/vrroom:manage`); the upload
  choice in the settings form asks for the upload right in the activity itself.
- Live rooms: at most four notices at once, invitations from one person at most every 10 seconds, and no pokes from somebody
  muted.

### Fixed

- Source headers: the "This file is part of Moodle" banner in `runtime/builtin/amd/src/mozlightmap.js` (adapted from
  Hubs, still MPL-2.0, its notice and copyright lines kept) and the full header in three files of `tests/js`. Reported
  by Volodymyr Dovhan (`@volodymyrdovhan`) in #1.
- One `thirdpartylibs.xml` at the plugin's root instead of one each in `runtime/builtin` and `sim/orrery`; it also names
  `runtime/builtin/thirdparty/rapier`. Reported by Volodymyr Dovhan (`@volodymyrdovhan`) in #2.
- `tests/js/file_headers.test.mjs` checks both: headers in every PHP and JavaScript file, and the list against the files.
- Attempts: finishing waits for unsent steps, unsent steps outlive a reload in the same tab, and steps refused while the site is
  being upgraded are sent again.
- Import: a world keeps its roles, `roles_alone` and movement; `import_world_package.php --replace` applies the world's settings;
  a room from a newer version comes in without the actions this version does not know.
- Restore keeps a room whose task names a part of the activity's own exhibit package.
- Room editor: other surroundings remove only what the old ones brought, and what moves stands on the new floor.
- Models without normals get them in the viewer and both editors, instead of black squares.
- Follow view: the own figure fades when it would fill the view; the camera slips past posts, and stands further back and
  higher on a phone held upright.
- Avatars: no leg comes through a skirt or a robe; collars, lapels and shoulder
  pieces lie on every body; a chosen tie takes the place of the costume's own; no bald patch under the mouth of a bearded
  face; a head that is a screen shows the whole face; with reduced motion the eyes never stay shut; arms and legs stay on
  the body on a slow computer.
- Live rooms: a character's gestures are seen in the browser that drives the room too, and are not lost when the driver changes.
- A slider in an exhibit's panel no longer loses the keyboard after each press, nor when a person's line goes away.
- Exhibit panel and group panel: the buttons no longer have near white letters on white in light mode; the chosen one has a ring as
  well as a colour. Grey badges in the roles panel and the attempt report have dark letters.
- A person's mouth stops when their line is over, not when the bubble closes.
- A marker over a hole in its floor or over furniture opens after a walk from afar, on its own storey.
- Click walking goes on over shadow strips, and a station clicked from afar opens after a long walk.
- Rods: a slid rod is stopped by walls and by other rods along its whole way.
- Story checker: things shown and items given by rules, and openings said between tasks, no longer read as dead ends; a page
  waits at most two seconds for it.
- Gradebook: a change of the grading method, or of how failed attempts count, updates the grades when the settings are saved;
  overridden and locked grades stay. The update itself regrades nothing.
- Failed attempts: no other try and no hint after the answer that fails the attempt; where the activity waits until a teacher
  deletes the failed attempt, its page no longer promises a new one.
- List view: a Carry button for things whose physics settings were left as they were.
- Costumes have names in the room editor without the separate plugin VR avatar.
- A rule that sends the student to a room that is not there no longer stops what waits its seconds.
- Slides: a deck replaced while it is prepared stays replaced; a preparation that fails or is stopped ends as failed.
- Composer: memory and time are raised before a model is read; over 1.5 million triangles it is refused.
- Live rooms: an activity or group with a `<` in its name can be joined.
- A world package whose description names no format is HTML.
- The room library sorts by licence, and a package's title is escaped once on the licence page and in the names of its links.
- Room editor: the hidden skip links leave no empty line above the preview.
- Uninstalling removes question usages without questions on MySQL and MariaDB too.

Known gaps: not yet tried in VR headsets, Firefox or Safari; live voice still not heard with real voices. The steps of timers are
limited: about 10,000 rounds of a plain timer in two quiet hours, and 300,000 steps in one attempt (a timer of 2 seconds rings
every time in 60 days of half-hour visits, one of 10 seconds in 120).

## [0.2.8] - 2026-12-15

Version 2026121501, with database changes: `vrroom` gains `timepressure`, `failgrade`, `failretry`, `startmood`,
`daycycle` and `weather`; `vrroom_attempts` gains `state`, `failreason` and `relatedid`; a new table
`vrroom_overrides` holds per-student settings. New capability `mod/vrroom:manageoverrides`; new web service functions
`mod_vrroom_get_attempts_summary`, `mod_vrroom_check_story` and `mod_vrroom_composer_save`. Released with it:
`vrroomruntime_builtin` 0.2.8 (2026121501), `vrroomtemplate_escape` 0.2.3 (2026121501: no drawn exit door where a
room's own doorway is the exit), and the new `vrroomsim_orrery` 0.1.0 (2026121300). The other templates and
`vrroomsim_particles` are unchanged. No issues were reported on GitHub for this release.

Known gaps: as 0.2.7; live voice (group talks, one-to-one talks, mutes, ducking) still not heard with real voices.

### Added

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

- **Privacy.** A teacher's export lists the per-student settings they set. Backup and restore carry the new settings.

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

## [0.2.7] - 2026-12-11

Version 2026121100, no database changes. `vrroomruntime_builtin` is released with it at 0.2.7 (version 2026121100;
its `dependencies` are unchanged). The templates and `vrroomsim_particles` are unchanged at the versions 0.2.6 gave
them (`vrroomtemplate_escape` gained only a code comment). The fixes come from the pre-submission review of
2026-12-11 (security audit, release preflight and walkthrough); no issues were reported on GitHub for this release.

Known gaps: as 0.2.6; live voice (group talks, one-to-one talks, mutes, ducking) still not heard with real voices.

### Fixed
- **A character's speech bubble no longer covers the role card or the character's head.** In a role-play room,
  talking to someone drew their speech bubble over "Your role" and its prompt; it now opens below them, as it does
  below the room's buttons, and never over the speaker's head (beside it, or on a phone below it). The speaker's name
  tag is hidden while their bubble is open, since the bubble names them.
  (characters.js `KEEP_CLEAR`, `placeBubble()`'s head box, `showTag()`; tests/js/bubble_place.test.mjs; f12/overlap.py.)
- **Waving hands face the right way.** When an avatar waves, or raises a hand to ask to speak, the open palm now faces
  the people in front of it with the thumb in towards the head; it showed the back of the hand before. (`WAVE_TWIST` 0
  in live/avatarmotion-lazy.js; tests/js/wave.test.mjs.)
- **The room's buttons fit on a phone.** In a live room on a narrow phone (360 to 430 px wide) the bar of buttons ran
  off the screen's left edge, cutting off the microphone, and "Walk" spilled over its neighbours; the bar now takes a
  second row there; the task list and the menus that open under the bar move down with it.
  (runtime/builtin/styles.css; hudlayout.js sets `--vrroom-bar-below`/`--vrroom-pill-below`; measured at 360, 390
  and 430 px.)
- **Grey text on the room's dark panels is readable.** The place and microphone line under each name in the People
  list, and "no hands up" in the raised-hands list, were in a dark grey meant for white pages; they now use the room's
  light grey, a little lighter than before (at least 4.5:1 contrast). (live/hudlive.js, raisehand.js: `vrroom-muted`; styles.css.)
- **With the VR room activity disabled** on a site, its room files (the built-in surroundings and the room library's
  packages) are no longer served. (envfile.php, packagefile.php; `file_serving::module_enabled()`.)

### Changed
- **Tables sort by any column.** The attempts report, the room library and Reports about people sort when a column
  header is clicked, as Moodle's own tables do. (flexible_table; in-memory sorting in `local\table_sort`.)
- **The browser tests' hooks are no longer switched on by developer debugging.** Only a Behat site, or a test site
  whose config.php sets `$CFG->vrroomtesthooks`, gets them. (`config_builder::test_hooks()`.)
- A simulation module's class is checked to be a module before it is made (`local\sim\registry::get()`).
- README: why reports about people are not backed up.

## [0.2.6] - 2026-12-06

Version 2026120600 (2026120500 added RISK_XSS to `mod/vrroom:uploadpackage`; 2026120201, 2026120501 and 2026120502
added columns). The bundled sub-plugins are released with it, each at version 2026120600: `vrroomruntime_builtin`
0.2.6, `vrroomtemplate_blank` 0.1.3, `vrroomtemplate_escape` 0.2.2, `vrroomtemplate_gallery` 0.2.3,
`vrroomtemplate_tour` 0.2.2 and `vrroomsim_particles` 0.1.2 (Moodle 5.3 only; the templates' icons); their
`dependencies` are unchanged. No issues were reported on GitHub for this release.

Known gaps: not tried in a headset; group talks, one-to-one talks, mutes and the ambient ducking not heard with real
voices (tested by what each browser computes, without a voice server); browser runs in Chromium only, not Firefox or
Safari; the exhibits are plain test models.

### Added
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
- Person menu (2026-12-05): `runtime/builtin/amd/src/live/people.js` (the state: `createPeople()`,
  `actionsFor()`, `mutedMarkFor()`, `acceptMessage()` (burst 3, then 1/s), `acceptModerate()` (only from a roster
  `moderate`, never against another moderator except mute/unmute with `teachermute`; a moderator's self-unmute),
  one-to-one talks (`invite()`, `answer()`, `acceptTalk()`, `INVITE_MS` 60 s), group talks (`setGroup()`,
  `groupMembers()`), and `hears()`, the pure who-hears-whom rule), `live/personlive.js` (the controller's side: roster
  with the companion's `getPeerDetails()`, own-state keys `fl`, `nf`, `ot`, `go`, voice routing through
  `voice.setPeerSilenced()`/`setPeerClear()`, and the transport's `setTalkCircle()` or `setOneToOnePartner()`),
  `personmenu.js` (the DOM toolbar, toasts, polite live region), `personview.js` (hover 0.3 s, long press 0.5 s, right
  click, the panel's Actions; following with `follow.js`; Bring; marks through the avatar layer's `setMutedMark()`,
  `setTalkMark()`, `setGroupMark()` and selfview's `mutedMark`/`talkMark`/`groupMark`). In a headset: `xrbar.js`
  (`createXrBar()`: a billboard bar of canvas-texture buttons over an anchor or at the view's lower edge, `barLayout()`,
  ray targets, select), `xrinput.getRays()`; the controller ray on a person for 0.3 s shows the bar over their head,
  and toasts with buttons show at the view's edge. A teacher's own "Mute for everyone" now shows on their own page (the mark, and "Unmute for everyone"
  offered): `acceptModerate()` took the teacher's own id as an unknown sender (found by the four-person run on 5.3,
  test in `live_people.test.mjs`). A message from a headset is a preset (`personquick*` strings): from the
  person's bar, or Reply on a received message. Capability
  `mod/vrroom:moderate`; table `vrroom_reports`, web service `mod_vrroom_report_person` (a peer id, resolved by the
  runtimes' new `base::user_of_peer()`), message provider `report`, page `personreports.php`, privacy, reset; columns
  `teachermute` (0) and `onetoone` (1) with backup and restore (version 2026120502); builtin
  `vrroomruntime_builtin_live_remove`, cache `removed`, roster fields `moderate`, `blocked`, `canmessage`,
  `messageurl` (`room_manager::messaging()`) (vrroomruntime_builtin 2026120500). Tests: `live_people.test.mjs` (the
  4-way hearing matrix as one test), `follow.test.mjs`, `live_codec.test.mjs`, `reports_test.php`,
  `room_manager_test.php` (remove, messaging, user_of_peer), privacy `test_reports`.
- Poking (VR avatar, 2026-12-05): `runtime/builtin/amd/src/poke.js` (`createPoke()`, `isRepeat()`,
  `pokeCounter()`, `shouldPlayPoke()`), created by the viewer only when `config.allowpoke` is on. A click on a seated
  peer (`avatars-lazy` `pokeTarget(ray)`: a mesh hit, or within `POKE_REACH` 0.22 m of the head-to-seat line) pokes it;
  on a scripted character the first click talks and a repeat within `REPEAT_MS` 1000 ms while its bubble is open pokes
  (`characters.js` `env.poke`, `avatarOf(id)`). The avatar flinches additively (`avatarmodel` `poke(point, direction)`,
  `pokeLocal(at, push, ago)`; `avatarmotion` `pokeRegion()`, `pokeWeight()` rise 110 ms and settle 1000 ms,
  `pokeFrame()` capped with tanh). Sent as the own state's `pk` (`{p, at, d, s, n, b}`, the target's own frame) at most
  every 250 ms and played once by each peer; the fifth poke within 3 s shows `.vrroom-poke-bubble` with one of
  `poke_1`..`poke_10`, never the same twice running. Tests: `tests/js/poke.test.mjs`.
- The cape (VR avatar, 2026-12-05): `avatarmodel` `CAPE`, `setFlyMode(mode)` ('fly', 'noclip' or ''), a verlet
  cloth of 10 × 9 cells hung from a collar and two clasps, with drag, gravity and a speed-scaled flutter, kept outside
  the trunk and arms; selfview passes `controls.getMovement()`, peers' `fm`. Tests: `tests/js/flycape.test.mjs`.
- Marks over a person's head (VR avatar, for VRRoom's people features, 2026-12-05): `avatarmodel`
  `setMutedMark(null | 'mine' | 'everyone')` (a crossed-out speaker on a grey or dark red disc), `setTalkMark(on)` (two
  speech bubbles: a one-to-one talk) and `setGroupMark('#rrggbb' | null)` (a ring in the group's colour), `MARKS`,
  `markColour()`. Sprites side by side as the viewer sees them, just above the name tag, growing with the distance
  past `MARKS.near` 2 m (up to ×5) so they stay at least as tall on screen as the tag; the speaking ring goes above
  them while any shows. Never a click target nor a ghost. A microphone its owner switched off shows no mark (the tag's
  dot shows that); 'mine' is "I muted them", seen only by me. The layer's `setMutedMark(peerid, kind)`, `setTalkMark(peerid, on)`,
  `setGroupMark(peerid, colour)` are kept for an avatar built later; selfview polls `env.mutedMark()`,
  `env.talkMark()`, `env.groupMark()`. `peerAt(ray)`: the person a ray hits, standing or seated (`pokeTarget()` is
  seated only). Tests: `tests/js/marks.test.mjs`.
- The ghost (VR avatar, 2026-12-05): in 'noclip' each mesh gets a see-through copy of its material at
  `ghostopacity` (`GHOST`, `ghostOpacity()`: the site's percentage, clamped 30-90) after a depth-only pass (none for
  parts already see-through), restored on landing and on dispose; peers' and the own avatar take `ghostopacity` from
  the config.
- `packagelicence.php` (`form\package_licence`, `package_store::set_licence()`): change the site licence a stored
  package is held under, in its manifest and on every file of it; "As the package states" goes back to the maker's
  statement, an unknown short name is refused. Linked from the room library (`mod/vrroom:managelibrary`) and the
  activity settings' package list (`mod/vrroom:uploadpackage`). Test `package_test::test_licence_changed_after_upload`.
- `pix/icon.svg` for `vrroomruntime_builtin` and the four templates (Plugins overview page).
- Tests: `tests/uninstall_test.php` (`xmldb_vrroom_uninstall()` removes question usages and references, xAPI states,
  every preference `vrroom_user_preferences()` declares and the glb file type; other plugins' rows stay);
  `tests/js/xrinput_cast.test.mjs` (each frame the controller rays test the pick targets and not the room model, which
  select tests once; the fix was 82db494).
- Fob watch (2026-12-04: no mobile phone with clothes of a time without one): with the `tailcoat` outfit (avatarmodel
  `WATCH_OUTFIT`) the `phone` fidget, in the same slot from the
  same seed, runs avatarmotion `watchCheck()` (`fidgetFrame()` body `prop: 'watch'`, frame `watch`): the right hand to
  the waistcoat pocket at the waist, the watch up in the palm at chest height (`WATCH_VIEW`, higher than the phone), the
  head bowed, one tilt and no scrolling, back in the pocket by 4.1 s of the 6.4. The watch (`makeWatch()`: a brass case,
  crown and bow, a pale dial with two hands) and its chain (`makeChain()`/`placeChain()`, a thin brass tube sagging
  from the waistcoat to the bow, laid each frame) are made in code; they show under the phone's rules (seated, not in
  audience seating, not on a tracked, holding or raised hand). Only the Tailcoat costume, not Suit or Waiter. Node test:
  tailcoat shows the watch and chain and never the phone; none, suit and waiter the phone and never the watch;
  audience seating neither.
- Seated idle fidget `phone` (avatarmotion `FIDGETS`, 6.4 s): the right hand takes a phone from the trouser pocket and
  holds it up in front of the chest, palm and screen to the face, the head bowed, the thumb scrolling; leaning back
  against a backrest the person sits up to look. The phone (avatarmodel `makePhone()`, a dark slab with a lit screen,
  made in code) shows in the right hand only while it is out. Never with `sit({audience: true})`: peers get the seat's
  `audience` in `avatars-lazy.js` `sitOrStand()` as See yourself does, so no one checks a phone in audience seating.
  Node test: seated only, never in audience seating, the phone only while it is out.
- Seated life (asked by the avatar plugin): `seats.js` `seatOf()` gives a seat's table (`table: {top, near}`) when a
  visible surface 0.1-0.5 m above the seat lies 0.15-0.6 m in front of it, along the way the seated person faces
  (looked for once per seat, by short downward rays), and whether it has a backrest (`back`: something within 0.3 m
  behind, 0.32 m above the seat) and a wide top (`wide`: the seat's top 0.27 m to both sides, a bench or sofa); See
  yourself passes all three to the own avatar's `sit()`, with `audience`: a room manifest's new optional `audience`
  (true for a lecture hall or theatre; a seat's own `audience` overrides it; the raked lecture hall has it), resolved
  per seat by the registry, so audience seats never get fidgets like checking a phone; the own
  avatar gets idle life (`setIdle(true)`) and the live avatar layer chooses its glances (`watchSelf()`, unwatched
  before it goes). Each is used only when the avatar side has it. Node tests: tables ahead, beside, too far, behind,
  a bar, a rail, hidden; backrests and wide tops on a chair, bench, armchair, sofa, a post, a far wall; the self view's
  table, backrest, width, idle and watching.
- Running and a simpler way to fly. A visitor's pace is walk (2.5 m/s, Shift 5 m/s),
  run (5 m/s without holding anything, Shift 7.5 m/s; click-to-walk routes twice as fast) or fly (free movement where
  they look, up and down, through walls when the activity allows that, 5 m/s, Shift 7.5 m/s). R toggles running, F
  toggles flying (landing on the nearest walkable floor, back at the pace on foot), and the HUD's Walk / Run / Fly
  button goes round the three, on a touch screen too; G still goes round walk, fly with walls and fly through walls.
  In a headset B or Y flies or lands as before, now at 5 m/s, and pressing a stick in flies 1.5 times as fast.
- The pace is the user preference `mod_vrroom_movement` (walk, run or fly), kept for every VR room: a visitor who
  chose run runs from the start, and one who chose fly takes off on arriving at a start point once the opening sweep is
  over (where the activity allows flying; elsewhere they walk). Only the visitor's own choices are stored, not a
  landing at a start point. The privacy provider declares and exports it.
- "Visitors may fly, also through walls" (`allowfly`, Flying in the activity's settings), on by default and off by
  default for a new escape room. With it off visitors walk and run only. When the activity has a time limit or an exit
  (an escape room's door, or a `finish` action in its task graph) the form says so beside the setting. Backed up and
  restored; the graph's own `movement` limit still applies under it.

- Physical things. A grabbable or a model may have `physics` (`body` dynamic or fixed, `shape` box, sphere or cylinder,
  `mass`, `friction`, `bounce`, `calm`, `carry`, `set` {count, spacing} for copies such as rods, `container`
  {capacity, fillmass}, `source` such as water, `plate` {weight, opens}); so may a prop (fixed). Checked by
  `scene_validator::validate_physics()`. The built-in viewer simulates them with Rapier 0.21 (compat build, loaded only
  in a room that has physical things, `rapier-lazy.js`, `thirdpartylibs.xml`), tuned for small bodies so that a
  1 x 1 x 10 cm rod rests, stands on end and three stack without creeping or sinking (`tests/js/physics.test.mjs`).
  Things fall, roll and stack; people walking into them push them; a plate goes down under the weight on it (bodies,
  water, 70 kg a person) and opens its doors, which rise by their height.
- Carrying (`carry.js`): a click or tap picks a thing up within reach (1.2 m seated, 3 m standing), a click on a surface
  puts it down there (calm things square), a click on nothing drops it; X picks up or puts down, Backspace drops,
  P pours, V pushes; in a headset a squeeze picks it up and letting go throws it. A bucket is filled at a tap and
  poured into a tub. The controls guide lists the carrying keys in a physical room.
- One world for everyone in a live room (`live/worldsync.js`, feature `world1`): world messages on the
  state channel (at most 1800 bytes), driven by one browser per room (the one that drives the cat). The first grab
  wins; a newcomer follows for 2.5 s or until the driver's snapshot before it may drive; a driver whose tab is hidden,
  whose headset is off or whose frame rate collapses gives way at once; the room's shared state (plates, fills)
  resets when the room is empty; a teacher has "Reset this room's puzzle" (`canresetroom`). Characters turn to the
  same person for everyone (whoever talks to them, else the nearest within 3 m); what they say stays private. With an
  older companion the room is not shared and says so once.
  Also: a newcomer (whatever its peer id) and an away browser are passed over by the shared
  driver rule until ready, so a newcomer takes the room before it may drive; at most 3 world messages a turn, packed by
  their encoded size, with holds and state in parts when long; a full snapshot as soon as someone comes in; holds of
  someone who left are given back; grabs within 4 m and at most two at once, holds kept near the holder; talk and
  gestures only for the room's characters, from their talker; no `fill` intent; a reset puts things back where they
  started (`physics.load(..., {restart: true})`) and is announced to everyone when it happens; a manager inside an
  attempt is told to reset from Preview. The mesh gives world messages their own share of a peer's state messages.
  The built-in mesh carries world messages. A newcomer waits while someone listed in the room is still linking (at most 20 s) and until the
  whole snapshot has arrived, which is marked on its last message; a lone visitor does not wait; a holder whose link
  only drops keeps a thing for the hold timeout; a new driver learns who talks to whom; a talker who walks away lets
  the character go; a gesture plays once; a room with characters and nothing physical shares whom they face; 2 world
  messages a turn (20 a second).
- Others' avatars are told what each visitor holds (`avatars.setHeld`, agreed with the avatar runtime), so an avatar
  that supports it reaches for the things its visitor carries; again after a reset or a room change.
- Carrying: a thing is picked up as it lies and held as it was turned; J and L turn it, I and K tilt it, U and O roll it
  (15°, Shift 90°), a right-button or Shift drag turns it freely, the wheel or Comma and Period hold it nearer or
  further, Shift and the wheel or Y and H higher or lower, V pushes or throws it (Shift harder), and a quick look round
  as it is dropped throws it. While something is held, a bar of named buttons does the same on touch and by Tab. Put
  down, a thing keeps the orientation it was held in (a cylinder on its side rolls); a calm one goes to the nearest
  square orientation. In a headset the thing turns with the hand from how it was grabbed. Pick up and put down is X
  (E is stepping sideways and never reached carrying).
- The list view says that a plate is done in the 3D room only, and offers no button for it.
- The room editor edits physical things (inspector: body, shape, mass, calm, carrying, sets and their spacing, container,
  source, plate weight and the doors it opens; the existing Duplicate copies a whole set) and warns the maker when a
  required task's target is a physical thing, which only the 3D room can do.
- Worlds: a world file (`vrroom-package/1`, `kind: world`) holds `rooms/<id>/` each laid out as a room package,
  `scenes/<id>.json`, `graph.json`, `files/<area>/...` (the activity's own models, pictures, sounds and 360° photos),
  `exhibits/pkg<n>/` and `world.json` (start room, rooms, links between them). `world_reader` checks every room and
  exhibit exactly as a package upload, every file as the editor's upload, the scenes and the graph as an editor save.
  `world_importer` replaces the activity's rooms (refused once students have attempts) or adds them in the room editor,
  under the editor's lock, renaming clashing ids and everything that points at them; links become portals. Question
  links are cleared on export and imported unlinked, with a notice; a task naming something left out refuses the import
  and names it. Nothing about people is ever exported. `cli/export_room_package.php --world --cmid=N` writes one;
  `cli/import_world_package.php` reads one (adding its rooms; `--replace` replaces the activity's). Backup and restore
  needed no change. A zip whose entries overlap (more packed bytes than the file) is
  refused by both readers before anything is unpacked; two rooms with the same id, or one id in two rooms, are refused;
  a world's editor files are within the site's `maxmodelsize`; the import and the editor's save share one check
  (`editor_manager::check_rooms()`); a library exhibit a world names is copied in as the editor does.

### Changed
- Moving split (2026-12-05): columns `allowrun`, `allownoclip`, `allowpoke` (version 2026120501; the upgrade sets
  `allownoclip = allowfly`, the others 1; backup and restore carry them, `movement::clean_restored()` fills them for older
  backups). Settings Running, Flying (walls stop the flier) and Flying through walls (off by default with an exit or a
  time limit, `movement::graph_reasons()`); walking is always allowed. `movement::allowed()` (replaces `most()`) lists
  the modes, capped by the graph's `movement`; `config_builder` sends `movement: {run, fly, noclip}` and `allowpoke`,
  and still `allowfly` (through walls) for a cached older viewer. Runtime: `controls` paces walk, run, fly, noclip,
  `setAllowedPaces()`, `nearestPace()` (noclip → fly → run → walk), `nextFlight()` (F and a headset's B/Y: fly, noclip,
  land), `movementAllowed(config)`; the preference `mod_vrroom_movement` takes `noclip`. Live: own-state keys `fm`
  ("fly1": 'fly' | 'noclip') and `pk` ("poke1", VR avatar's poke: `{p, at, d, s, n, b}`), `controller.setFlight()` /
  `setPoke()`; `encode()` drops pk, then the last exhibit record, before a whole oversize state. Tests:
  `movement_test` (`allowed`, `clean_restored`), `upgrade_test`, `template_choice_test::test_new_form_moving_defaults`,
  `instance_manager_test`, `backup_restore_test`, `pace.test.mjs`, `live_codec.test.mjs`.
- Site setting `mod_vrroom/ghostopacity` (30-90 %, default 50; 2026-12-05): how solid an avatar flying through walls
  looks; launch config `ghostopacity`, passed to the avatar layer (VR avatar's ghost).
- Room editor layout (G3, 1db99cb): `editor_app` `fitToolbar()` keeps the toolbar on one row, putting the photo-only
  editor's extra Add buttons in its More menu (`vrroom-editor-compact`) when the buttons would wrap (measured, not a
  breakpoint); `editor_view` `setPhotoMode()` sets `vrroom-editor-photoroom` on the editor root, and in a photo room the
  inspector is a full-width panel under the photo with its fields in a grid (`styles.css`). Screenshots before and after
  at 1440 and 390 px were compared.
- The room editor's `info.requirements` kind `reachable` (`reachableOf()`): the rooms reachable by portals from the first
  room, "N of M reachable from the start", met when all are; the event item carries `total`. Node test
  `editor_reachable.test.mjs`.
- Moodle 5.3 only: `requires` 2026100500 (the v5.3.0 tag), `supported` [503, 503] for mod_vrroom and every bundled
  sub-plugin; README.
- Limits (a range is kept only where the code breaks, with the reason at its declaration; the rest are
  warnings). `package_reader`: size above 0 and at most 20 m (a cut plane reaches 2 x size; the live state carries its
  offset to 40 m), warned under 0.02; `time.loop` above 0 and at most 3600 s (codec phase), warned under 0.1;
  `time.speeds` each above 0 and at most 16 (codec rate), warned above 8 of them; `cut.planes` any number, warned above
  1 (only the first is cut); `explode` dist above 0, warned above 5 m; ride speed above 0, warned outside 0.1-5 m/s;
  `inside.scale` above 0, warned under 1. `scene_validator`: alt text any length (`MAX_ALT` advised; the room editor's
  hint above it, `editorpicturealtlong`); characters any number (`MAX_CHARACTERS` advised; the editor's
  `editorcharactersmany` above it). `MAX_CREATURES` and `MAX_PATROLS` (6 + 6) stay: they share the live room's 12 actors
  (codec `MAX_ACTORS`). Tests `exhibit_test::test_ranges_warned_not_refused`, `scene_validator_test::test_characters`.
- Teacher-facing messages: `editor_manager::invalid()` and `instance_manager::invalid()` give `erroreditorinvalidgeneric`
  / `invalidtemplateoutput` as `$a` and the validators' text as debuginfo. Tests
  `editor_manager_test::test_invalid_document_message_is_for_teachers`,
  `instance_manager_test::test_invalid_compile_message_is_for_teachers` (on the unfixed code the teacher saw "scenes must
  be a list").
- `mod/vrroom:uploadpackage` has `RISK_XSS`. Test `uninstall_test::test_uploadpackage_carries_xss_risk` (unfixed: 0).
- PARAM_RAW: the reason is written beside each (`mod_form.php`, `setting_iceurls.php`, the three templates).
- An activity may have any number of rooms (the cap of 20 is gone: no limits beyond safety and format). The room editor's 2 MB document limit is gone too: nothing depended on it (`editor_save` takes
  `PARAM_RAW`, the columns are TEXT); the site's own `post_max_size` and database packet size remain. A set of copies
  has at most 99,999 (the copy-key format) and must stay within 1000 m; physical numbers must fit a 32-bit float
  (Rapier). A tour's photo limit is now its own `MAX_PHOTOS` (20).
- Upgrade: existing escape rooms get `allowfly` 0 unless their graph allowed flying, so they still walk only; every
  other activity gets 1 (flying through walls, as before). Backups from before the setting are restored the same way.
- The how-to-move lines on the activity page and in the room's controls guide name R and F.
- A room may have any number of objects and stations (the caps of 500 and 200 are gone; the constants stay,
  deprecated, for plugins embedding the editor).
- The task pill moves below the room's button bar when the two would meet (a long task, a phone), and picking a thing
  up closes the progress panel so the carry bar's buttons are not under it.
- A "press the plate" task saves: the cross-check of a save, a restore and a world import takes a floor plate as an
  object a task can name (it is not something to collect).
- Walking through a portal into a room others are in no longer resets that room: a browser drives a room only once
  it has loaded it (and its physics engine), a snapshot that arrives before is not counted, and a browser that drove
  the room it leaves says so at once. If the physics engine cannot load, the visitor is told and never drives.
- A room where every visitor's device is too slow no longer freezes: a slow browser lets a faster one drive the room's
  things, and when nobody faster is there the lowest of those present drives anyway (before, each passed the room to
  the other and nobody drove). Whether a device is slow is judged over seconds with a margin, so it does not flip back
  and forth, and a slow driver keeps the room in real time (up to 15 physics steps a frame).
- Someone listed in a room whose link never comes up (a network that blocks direct connections) holds a newcomer up
  for at most the link wait once, not on every room change.
- Things carried or rolled far from where the room's things started land on the floor there; one that falls out of
  the room or past the coordinate bound goes back to where it started. An opened door no longer blocks things.
  A set's copies are built without re-measuring each one (2000 copies in about a tenth of a second), and the room
  editor advises against more than 2000 copies or a gap of 0. Water meshes are freed with the room.
- Pouring on a touch screen (a Pour button on the carry bar, shown for a container) and in a headset (tip the
  container over). A headset grab reaches only as far as the view does. On a phone the carry bar shows icons only,
  each with its name for screen readers. A plate's Opens list offers only things that are not physical.
- Carrying messages are shown, not only announced; B or Y in a walking-only activity no longer stores flying as the
  pace; holding G no longer repeats; leaving the 3D room frees the carry bar's and the reset button's listeners and
  the physics world.
- Switching a new activity's template to Escape chain turns Flying off on the form, and an activity made without the
  setting takes its template's default. An exported world whose names or tasks contain < or > imports again. The
  editor says plainly when a save is larger than the site accepts. The world import's command line reads a relative
  --file from where it was run and checks --user; unpacking stops on a write that fails; a mass too small for a
  32-bit float is refused. The makers' guide has a section on world files.
- Room editor: a physical thing with the standard settings stays physical after saving (an empty `physics` was
  stored as `[]`, which the editor read as not physical), and a task's "Use an object" list names floor plates, so a
  "press the plate" task can be made.

### Fixed
- The cape folded through itself in a strong wind (seen from behind at 5 and 7.5 m/s: a lump at the shoulders and
  sharp points at the hem). Points two apart, and each cell's diagonals, now keep at least 85 % of their length, and the
  sideways flutter is gentler. The test `in a strong wind the cape never folds through itself` counted 1955 cells
  turned over at 5 m/s before the fix and none after.
- A ghost's sleeves were 25 % opaque instead of 50 %: the limbs are handed the body's material each frame, which while
  ghosted was already the ghost's copy, so it was copied and dimmed twice. Each copy now maps back to its original.
- Room editor: a photo room's details showed the placeholder "360° photo" for every photo, because the inspector read
  `asset.variants.mobile`, which `editor_manager::list_assets()` never sent. Assets now carry `previewurl` (the phone
  copy, or the photo itself when it is no wider than `panomobilewidth`; none for a wider photo without copies), which
  the inspector and the outline use. Test `editor_manager_test::test_panorama_preview_url` (failed before the fix:
  `'' ends with "/mod_vrroom/assets/1/variants/mobile.jpg"`).
- 360° photo: mipmapped (`LinearMipmapLinearFilter`, anisotropy 4) in `environment.js` `buildPanorama()`; without
  mipmaps it shimmered where minified (towards the poles, in a headset). Node test in
  `panorama_environment.test.mjs` (unfixed: "mipmaps are generated", false).
- Headset fixed foveation `XR_FOVEATION` 0.3 in `render.js` `configureRenderer()`, not three.js's 1. Node test
  `render_xr.test.mjs` (unfixed: "foveation 1").
- A person's speech bubble (`characters.js` `placeBubble()`): wholly inside the room, and below (or beside) the toolbar
  and the task chip (`.vrroom-hud-buttons`, `.vrroom-progress`) when it would cover them; in the 0.2.4 Marketplace
  screenshot it hid the Walk button. Node test `bubble_place.test.mjs` (unfixed: the bubble over the toolbar; at x 0 it
  ran from -168 to 184 px).
- Stairs (`stairs.js` `stairTarget()`): within 1 mm of `LEVEL` counts as `LEVEL`, so half way up a flight rising exactly
  2 x LEVEL the click decides. Node test in `stairs.test.mjs` (unfixed: from y 0.3 a click below went up).
- Dances no longer jump mid-move (K9, the known gap "Ten of the dances still jump at a moment within their moves"). A
  new node test (`no dance jumps mid-move`) steps every move at 60 fps and fails where a hand, foot, the head or the body
  in the move's frames, or an elbow, knee, ankle or hand of the solved avatar, changes speed faster than 500 m/s² (rad/s²
  for the head). Before the fix it failed on dab, chicken, zombie, Charleston and can-can frames, and on dab, Macarena,
  letters, Charleston and can-can joints. Now it passes. The causes, all in avatarmotion:
  - the dab's hit windows overlapped;
  - the chicken's flaps and the can-can's kicks were |sin| pulses with a kink on each beat (now sin²);
  - the zombie's head turned to its next direction in one frame;
  - the Charleston's swing restarted from 0 on each count, and its feet dropped after count 8;
  - disco's sweep stopped dead at the top (now sin²);
  - three IK elbow flips, where the wrist passed close to its own shoulder or the elbow's side lay along the arm.
    Macarena now takes the wrist round in front of the face to the far hip (and over the shoulder to the nape),
    through a new optional via point per beat in `beatHands()`. The letters' M and C elbows point out, not up.
    The Charleston's swung arms keep the hanging arm's elbow side.
- Distant scenery (2026-12-05: the sky behind the room was one flat colour, and far things came and went as one turned):
  the camera's far plane was
  fixed at 300 m (viewer) and 500 m (room editor), so whatever lay farther was cut away, leaving the scene's sky colour:
  the far side of the SIST courtyard's 250 m sky dome showed as a flat pale dome or polygon, and the Cliffside Meeting
  Room's city across the chasm (up to about 980 m from the balcony) vanished except at the edge of the view, where its
  depth along the view was less. The far plane now follows each room (environment `viewDistance()`: the diameter of
  the room's bounding sphere, at least 300 m and at most 5000 m; in the editor plus the orbit's 120 m), and three.js
  passes it to a headset session. Node test (viewdistance.test.mjs): the dome's far side from the courtyard and the
  city from the balcony lie within the far plane, a small room keeps 300 m.
- Necks (avatarbody `neckBender()`): the neck was an open tube laid straight from the top of the body to a point under
  the head's centre, cut square to that line. When the trunk leaned (most ways of sitting, walking, dances) its top rim
  came out of the head and the room showed through it, a pale or dark wedge that changed with the breathing. It is now
  bent per frame: its foot square to the top of the body, its top 0.55 head radii inside the head and closed, following
  half of the head's nod, turn and tilt, so it bends with the head. Its upper normals turn to the head's down, so under
  the jaw it is lit like the jaw. `neckThickness()` keeps a slim body's neck at 0.92 (it was 0.82). The choker follows
  the bent neck (`userData.at()`). Node test: on three bodies, standing and in the nine ways of sitting, under eight
  head turns, the neck is drawn and opaque, its top is inside the head, it shows for its length (3.4 cm standing,
  2.2 cm seated at least) and it is not thinner than 0.92.
- Necks, round 2: avatarmodel `NECK` is 5.6 cm under the head as drawn (`bodydrop` from `HEAD_RADIUS *
  DESIGNED_HEAD`): the 1.1x drawn head had taken 1.2 of the 5 cm, so 3.8 cm showed. The body hangs 1.8 cm lower; the
  head and the eyes do not move. avatarbody `NECK`: the normals turn to the head's down from the foot (0.35) to under
  the jaw (0.95), so the neck is lit like the face rather than paler; the curve rises half its span out of the body
  (`rise`), so a bowed head's neck curves at the back; the top is kept within 3 cm sideways of the foot (`aside`, at
  most 0.2 head radii back); `userData.at()` goes by length along the curve (the choker sat a little high). avatarmotion `letters`: over a hat the M and the A meet beside its box. The node test's
  minimums are MAVR's: 5 cm standing, 3.5 cm seated. The hat tip's wrist is 2 cm lower (at 4 cm over the
  head's centre the lower shoulder's arm came straight and the elbow flipped).
- The Dance menu said nothing about why it offered only the wave, or why a move was refused. `dance.js`: a line at
  the menu's top (`menuNote()`, read by screen readers through `aria-describedby` and said aloud) for seated
  (`dancenoteseated`: "Sitting down, you can only wave. Stand up for the other moves."; `dancenoteseatedsome`), a
  hand raised (`dancehand`, and no moves), too soon after the last (`dancewait`) and none (`dancenone`); a refused
  choice or a move that cannot play (`dancecannot`) keeps or reopens the menu with the reason, where before these
  were only said to screen readers. The moves sit in their own `role="menu"` list under the line.
- After sitting with See yourself on and standing up, the Dance menu offered only the wave: `selfview.js` `moves()`
  read the own avatar still in its chair. It now starts from a fresh one, as a standing dance already did (`unseat()`).
  Node tests: the menu's reasons; the stood-up avatar's moves.

- Models with WebP textures (glTF `EXT_texture_webp`, which the viewer always showed) are accepted in room and world
  packages and model uploads, and WebP pictures in room packages: a world that walks through a bundled room with WebP
  textures (such as the Town square of the rooms pack) no longer exports as a file its own import refuses.

## [0.2.5] - 2026-12-02

Version 2026120200 (the bundled `vrroomruntime_builtin` 0.2.5 too; the other sub-plugins are unchanged).

### Removed
- Avatar tattoos, completely (2026-12-02, on cultural grounds): the `avatartattoo` module of the built-in viewer is
  gone, with both its sets (the general
  designs and the traditional cultural ones). The appearance keys `tattoo1` to `tattoo4` (with their `at`, `size` and
  `ink`) are no longer allowed, so `cleanAppearance()` drops them like any unknown key: a saved look, or one sent by an
  older client in a live room, that names them is drawn without them, with no error.

### Added
- Two neckwear choices for avatars, in the jewellery group: `pounamu`, a plain pounamu (New Zealand greenstone) toki,
  an adze-blade shape in a deep green with a satin finish, and `bone`, a plain bone drop, each on a dark cord. Plain
  forms only: no figure and no carved pattern. `local_vravatar` 0.2.4 offers them in its designer.
- A twelfth built-in room, **Campsite** (`environments/builtin`, category Outdoors): a riverside camp in a mountain
  valley with tents, a campfire, a kitchen shelter, a ranger's hut, a first-aid gazebo and a jetty, a footbridge and a
  ford across the river, and a track up the hill to a lookout; 13 stations and four role-play pairs (camp briefing,
  ranger, first aid, cooking). Its name, floors and role cards are in `lang/en/vrroom.php`.
- A package (`.vrpack`) carries whatever licence its maker chooses (2026-12-02: all rights reserved, a free licence or
  none stated; the choice is the maker's). `package_reader::LICENCES` (`CC0-1.0`, `CC-BY-4.0`, `CC-BY-SA-4.0`, the only
  licences accepted since the
  package format was added) is gone: package.json's `licence` is optional (missing, null or '' means none stated) or
  any plain text of up to 100 characters (`environment_registry::valid_package_licence()`), kept and shown as
  written, never mapped to another licence (the reader used to default the room's licence to `CC-BY-4.0`). `LICENSE`
  is required only when a licence is stated. No feature depends on the licence.
- Package licences are Moodle licences (2026-12-02: Moodle has licences of its own, and a plugin uses them). New
  `local\packages\licences` over core's `license_manager`: the upload forms
  (`form\package_upload`, the room editor's; `form\library_upload`; `package_form::add_field()`, the templates'
  settings) offer "As the package states" and the site's active licences; `package_store::upload()` takes the choice
  and keeps the site licence it resolves to (an active choice; else the core licence the statement names,
  `licences::MAP`; else `$CFG->sitedefaultlicense`) in the manifest (`moodlelicence`) and on every stored file of the
  package (`files.license`, so core refuses to delete a custom licence in use and backup carries it). No schema
  change. Packages stored before have no `moodlelicence` and are read the same way (`licences::held()`), so nothing
  needs migrating. Display goes through `licences::label()` (core's name, `licencestated` beside a statement it does
  not name; a licence deleted from the site falls back to the statement or "Licence not specified"); the restore of an
  exhibit keeps `moodlelicence` when it reads the manifest again. Lang strings `licencestated`, `packagelicence`,
  `packagelicencefrompackage`. Uploaded
  packages' rooms are checked with that rule (`check_package_room()`); `environment_registry::LICENCES` still applies
  to the rooms of installed room packs, and now includes `All-rights-reserved` (`CLOSED_LICENCE`).
  `environment_registry::credit_line()` shows the credit with the site licence's name (`creditlicence`) in the
  viewer's room credits, the room editor and the room picker; the room library has a Licence column (`librarylicence`,
  `package_store::licence_html()`, linked to the licence's source) and the activity's package list names each
  package's licence (`package_store::licence_label()`).

### Removed
- Every limit on what a maker puts in a package that was not about safety or reading the files (2026-12-02: how large a
  room is, is the maker's choice):
  - Sizes: `package_limits::HARD` and `get()` are gone, with the setting `mod_vrroom/packagemaxsize` (and its lang
    strings): no limit on the `.vrpack`, the unpacked total, the number of files or any one file, and
    `environment_registry::MAX_MODEL_BYTES`, `MAX_WALK_BYTES` and `MAX_EXTRA_BYTES` are gone. The upload forms pass
    `maxbytes` 0, so Moodle's own upload limit applies. `package_reader::read()` raises the time limit and memory
    (`MEMORY_HUGE`) for a large package. Kept: the zip-bomb guard (`package_limits::RATIO`, no entry packed more than
    100 times), and `glb_inspector::MAX_JSON` raised from 4 to 128 MiB (the JSON chunk is decoded whole in memory).
    Open edges of a cuttable part are not counted in a model over 64 MiB (`OPEN_EDGES_BYTES`; it reads the model
    whole); a warning says so.
  - Budgets: triangles, draw calls, nodes, texture side and decoded texture bytes are advice
    (`package_limits::ADVICE`), reported as warnings, never refusals; the 16 KiB cap on glTF extras is gone.
  - package.json: `credits` (was 1-20 makers, names up to 100 characters), `source` (was an https address), `ages`
    (was within 3-19), `subjects` (was a list of ten words, `package_reader::SUBJECTS`, gone) are optional plain text
    of any length; `preview.jpg` is optional and may be `preview.png`; `FACTS.md` is optional for an exhibit;
    `lang/en.json` is not required: texts may be in any language (`package_reader::text()` falls back to the user's
    language, its base, English, then the first language the package has), with no 2000-character cap. An exhibit's
    readouts, rides, ride points and table rows have no count cap, and a readout's unit no length cap.
  - Rooms (`environment_registry::check_room()`, for installed packs and uploaded packages alike): `category` any text
    (one outside `CATEGORIES` is listed under Other), `credit` and `source` optional text; any number of anchors
    (was 4-20, or 2 with `small`), levels (8), links (16), slides (8), slots (64), lecterns (8), stages (8), role-play
    spots (16), stairs (40), stair nodes (30) and perches (8); a stair any width above 0 (was 0.3-6 m; the SIST
    courtyard's flights are 7.2 and 10 m) and any rise; a slot any size above 0 (was 0.1-20 m); `walkclear` any
    distance from 0 (was at most 0.5); role-play texts any length (was 400 characters), in the room and in an
    activity's role-play places, whose cap of 32 (`scene_validator::MAX_ROLEPLACES`, and the room editor's) is gone
    with the lang string `editorroleplacesfull`.
  - Kept because code relies on them, each said where it is declared: 400 seats and 6 creatures per room, and an
    exhibit's 8 layers, 64 parts, 20 markers and hour-long loop (the live state carries them in fixed ranges,
    `runtime/builtin/amd/src/live/codec.js`); a station zone of 1.5-3 m (`zonesize`; the templates' layouts clamp to
    it). Format checks stay (names, JSON shape, file types, glTF without external files or undecodable compression,
    plain text without markup).
- The room editor's exhibit list shows an empty box for an exhibit with no preview picture.

### Fixed
- The command-line room export (`cli/export_room_package.php`, `room_exporter`) wrote any licence other than the three
  Creative Commons ones as `CC-BY-4.0`. It now carries the room's licence as it is (`room_exporter::licence_notice()`:
  the address of a Creative Commons licence, "All rights reserved", or the licence's name), and the room's credit and
  source as they are, with no made-up web address, ages or subjects; a PNG preview goes with it too.

## [0.2.4] - 2026-12-01

Version 2026120100. The code of 0.2.3, marked beta (2026-12-01, with the five other plugins of the suite).

### Changed
- Maturity BETA (was ALPHA) in `version.php` and in the bundled sub-plugins' `version.php`, each at version 2026120100:
  `vrroomruntime_builtin` 0.2.4, `vrroomtemplate_gallery` 0.2.2, `vrroomtemplate_escape` 0.2.1, `vrroomtemplate_tour`
  0.2.1, `vrroomtemplate_blank` 0.1.2, `vrroomsim_particles` 0.1.1; their `dependencies` are unchanged. README and
  `.camp/listing.yml` say beta.
- `tools/` is `export-ignore` (`.gitattributes`, anchored, so `runtime/builtin/tools/` stays): the off-site checker's
  `tools/checker/standin.php` defines Moodle's own globals (`PARAM_NOTAGS`, `PARAM_TEXT`, `clean_param()`, `s()`,
  `get_config()`, `get_string()`, `make_request_directory()`, `core_text`, `core_component`, `coding_exception`) for
  running without a site, which a Plugins directory review flags as unprefixed names. The checker stays in the
  repository and in CI (`tests/local/packages/checker_test.php`); `docs/makers-guide.md` section 11 and the README
  say to run it from a git clone.

## [0.2.3] - 2026-11-29

Version 2026112905 (2026112903 and 2026112904 were release candidates on the test sites only).

### Fixed
- Seated avatars (VR Avatar, bec1bc6): the seat blend held at fully seated (it stepped back every other frame, so a
  seated body swapped between two places 30 times a second); seated feet stay planted while the body breathes.
- Characters on a seat (ca346aa, `characters.js` `eyeOf`, `placeOf().floor`): the eyes SEATED_EYE (0.8 m) above the
  seat, as a seated visitor's (`seats.js`), not 1.25 m; the feet on the seat's floor (its approach's height); the click
  zone, the walker's post and the bubble follow. Node `characterseat.test.mjs`.
- One person a seat (7baa9a2, 2026-11-29): `seats.js` `takenSeats`/`occupantOf`: a seat a character sits on is
  taken as a peer's is (click, select, walk-to arrival, `sitOn`), refused with the character's name (`seattakenby`);
  `characters.js`: a second character meant for a taken seat, or one whose seat a visitor holds at load, stands beside
  it (`besideSeat`); `seats()`; standing up, arriving and the opening view keep clear of characters; the editor notes a
  person on a seat another takes (`editorcharacterseattaken`). Node `seatoccupancy.test.mjs`.
- See yourself (0d6b12a, `selfview.js`, `seats.js` `seatOf().floor`): the own seated avatar is given the floor under the
  seat (its approach's height) in `setGround()` and `sit()`, not null; the avatar kept a ground estimate from an
  earlier, higher seat and planted the feet above the hips (2026-11-29). Node `selfviewseat.test.mjs`. With VR
  Avatar's guard (eeb8804): `sit()` resets the ground estimate, the seated floor is never above the seat, and a seated
  foot is never above its knee or hip.
- Two-place seats (e246022, `seats.js` `placeOn`): the places sharing a seat's node (home kitchen window seat, café and
  fire station sofas) are told apart by the point clicked; a headset's select takes the first free one. Node
  `seatoccupancy.test.mjs`.
- Walking (97cef71, `controls.js` `slideAlong`): a step that would leave the walk floor turns towards its edge (20 to
  85 degrees, shortened by the cosine), one side while the wanted way stays within 20 degrees, changing sides once.
  Measured with walkcheck on the committed rooms: the airport's stair-foot clicks 48 failures of 2,750 → 0 of 2,779;
  the kitchen stair foot's stalls 51 → 41 (the rest head-on or in a nook), no traps or pockets. Node
  `walkslide.test.mjs`.

- The screen face (VR Avatar, 5fcfa71, `avatarmodel`, `avatarface`, `avatarhair`): an appearance without a face key is
  `drawn`; `plate` is a rounded screen of lit coloured glass (the accent when green, teal, cyan, blue, indigo or purple,
  else teal) in a grey frame in front of the face, with no nose or facial hair on it; the plain look's visor band is
  pale glass. The first screen face was so dark that
  it could be taken for skin instead of a screen.

- Rooms (`environments/builtin`, VR EnvRooms, d166afa): post office, café bar and two-storey gallery on walk floors
  without the cut-back's notches; gated on 97cef71's walker (routes post office 0/262, café bar 0/290, gallery 0/244;
  stairs all pass; no keyboard traps; stair-foot clicks 0/6,243, 0/1,386, 0/1,679). Post office: the manager's chair has a
  reachable approach; the mail-bag frame stands clear of the walk behind the counter.
- Listing picture `.camp/screenshots/06-live-room.jpg` retaken (two students in the showcase café): the old one showed
  the first screen face.

### Added
- Points of attention (82dd07b, `characters.js` `attentionOf`): screens, a speaker's head on each stage and at each
  lectern, to the avatar layer and the characters (VR Avatar's `setAttention`). Node `attention.test.mjs`.
- Eyes, fidgets and staggered glances (VR Avatar, ca14fd3): `avatar.getGaze()`.
- Test hooks: `controls.click(ndc)`, the viewer's `clickPoint(point)`.
- Rooms (`environments/builtin`, VR EnvRooms, ad3ba30): airport, escape lab, home kitchen, fire station, hotel and
  restaurant rebuilt with the room kit's rounder cut-back (r² − 1): gated on 97cef71's walker, routes, stairs and
  stair-foot clicks all clean; stops with no wall ahead before → after: escape lab 14 → 10, kitchen 41 → 33, fire
  station 18 → 11, hotel 28 → 11. Airport: belt barriers at z 4.1 either side of the security arch (x 4.50-5.75 and
  2.30-2.98), so the lane is the only way through. Fire station sofa_1 and hotel armchairs_green_1 sit; the airport's
  upstairs café chairs and the restaurant's terrace chairs have reachable approaches.

### Security
- Room package refusals (`package_form::describe()`): each part from the uploaded file (entry names, lang keys) and the
  message passed through `s()`, lines joined with `<br>`; formslib prints a field error as HTML (`{{{error}}}`), as the
  library page already escaped (`library.php`). PHPUnit `package_test::test_refusal_text_is_escaped`.
- Slide decks (`deck_manager::store()`, `deck_upload::validation()`): the `slidesmaxsize` limit on all the files
  together and files only at `/`, on the server (`decktoolarge`, `deckbadupload`); the draft area could be posted with a
  larger size or sub-folders. PHPUnit `deck_manager_test::test_too_large_or_in_a_folder_refused`.
- Room packages of another activity (`environment_registry::pack_owned()`, the room lists' owner rule): refused on an
  editor save (`erroreditorroompackmissing`), missing at launch (`get_pack_room(..., $vrroomid)`) and on the activity
  page; a restore turns a package name the backup does not hold into one that resolves to nothing, unless it is a site library package here (the escape template's
  form uses library rooms without a copy). PHPUnit
  `backup_restore_test::test_backup_restore_unmapped_package_is_dropped`.

### Fixed (release check)
- Restore cuts a slide deck's `error` to its column's 40 characters.
- Privacy: a module's user list leaves out decks and packages whose uploader was erased (`userid > 0`).
- Reason comments on the three `PARAM_RAW` reads (`mod_form.php`, `editor_upload_picture`); GPL headers in both
  `styles.css`.

## [0.2.2] - 2026-11-29

### Fixed
- Home kitchen (`environments/builtin`, VR EnvRooms, 146ae34): the open front-door leaf lies flat against the front wall;
  the front_door station place moves from the doorway (3.1, 0, 4.45) to the hall's east wall (4.95, 0, 3.9); the walk
  floor's cut round the newel is rounder, without the 0.12 x 0.06 m tooth where walkers from the hall stopped.
- Walker: the unstick rule (`unstick()`): held keys or stick moving the walker less than HELD_PROGRESS (5 cm) for
  HELD_FOR (0.5 s) while it stands off the walk mesh put it back at the last position on the mesh (else the nearest
  mesh floor within NEAR_MESH), with the bump; walking into a wall on the mesh does nothing.
- `teleport()`: lands on walk-mesh floor within LAND_WITHIN (1 m) of the level asked for, else the nearest such floor
  within NEAR_MESH (`meshNear()`), else as before (an off-mesh ground point under a gallery put the walker 2.8 m up).
- Creatures (`creaturechase.js`): others within SAME_FLIGHT (1 m) in height count when passing, and touching is
  measured in space, so two cats on one stair flight see each other; the stall watch measures progress along the path
  (`pathLeft()`), so going back and forth on a narrow stair counts as stalled and the cat re-plans (another refuge or a
  rest). Node tests on a 0.6 m stair flight: head-on, three up together.
- Avatar builder (`live/avatarmodel-lazy`): `update()` places the body from the last pose whenever no `setPose()` came
  since the last `update()`, so an avatar posed once (See yourself's, a character at its place) finishes sitting down,
  standing up, a raised hand and a move; `sit()` ends a standing move at once and a move's feet are ignored once a seat
  is set. Node tests: See yourself sat and posed once (612 cases), idempotent placing (256), every move at ten phases.

### Added
- Idle life (VR Avatar): `live/avatarmotion-lazy` `idleClock(seed)` gives each person their own pace for
  `bodyIdle(now, depth, sway)` (`live/avatarbody-lazy`): breathing deeper seated (BREATH_DEPTH), half depth and no
  weight shift under reduced motion. Idle looking (`idleHead()`, `setIdle()`, now on for live peers and characters)
  only after the pose's head has kept still for HEAD_STILL_MS (1.5 s) within 2°, gone at once when it turns, never in
  vr, mr or ar mode or during a gesture or move. `setGlance(point)` (the avatar layer picks someone talking within 8 m,
  else someone walking within 2.5 m, every 300 ms, locally) and `setAttention(points)` on the avatar and the layer.
  Node tests: unsynchronised breathing, the real head and a headset win, idle on equals idle off for every joint but
  the head over a minute (seated, a peer, walking), idempotent with idle on.

## [0.2.1] - 2026-11-29

### Added

- Room manifest key `slides` (`{name, trigger, axis: [x, z], top, bottom}`, at most 8), validated in
  `environment_registry::check_slides()` and passed to the viewer; `slides.js` plays them: a click on the
  trigger node within 1.5 m of the top point rides the walker down (`controls.rideAlong()`, 0.5 s per metre of
  drop plus the approach, 1.5 to 3 s, eased), a walk to the top point first from farther on that floor, a
  fade in VR, nothing but a notice from below. Outline and pointer cursor on the pole, help lines
  `guideslide`/`guideslidetap`.
- Room manifest key `slots` (`{name, kind: frame|board|screen, position, yaw, size: [w, h], node?}`, at most
  64), validated in `environment_registry::check_slots()`, passed to the viewer and to the room editor.
  An image object may name a slot (`slot`) and carry a description (`alt`, at most 1000 characters);
  `scene_formatter::place_in_slot()` puts it where the room has that slot at launch (`fitbox`, `slotkind`),
  and leaves it where it was stored when the room has no such slot. The viewer fits it inside the box keeping
  its shape (a mount in a frame, dark bars on a screen) and hides the slot's `node` (`slotpictures.js`).
  The list view uses `alt` as the picture's alt text. Gallery stations name the slot of their anchor's name.
- Room editor: a picture slot list (`editor_slots.js`, template `editor_slots`) with Fill, Swap, Description,
  Remove, and for pictures whose slot is gone "Put in a slot" and "Keep where it is"; slot outlines in the 3D
  view (`editor_view.js` `setSlots()`), a click on an empty one fills it, a picture file dropped on one is
  stored by the new web service function `mod_vrroom_editor_upload_picture` (registered on upgrade) and put
  there. The inspector has a Description field for pictures.
- Room manifest key `seats` (`{name, position, yaw, approach, trigger?}`, at most 400, standing point
  within 0.8 m), validated in `environment_registry::check_seats()` and passed to the viewer; a seat's number is
  its index plus 1. `seats.js`: a click on a seat (its trigger node, or a room point within 0.45 m of a seat
  without one; after items and pads) or Enter walks to the standing point and sits (`controls.sit()`: a 0.6 s
  ride to seat + 0.8 m eye height, turning to the seat's yaw); a step, the stick or a walk stands up
  (`controls.standUp()`) at the standing point or the nearest free walk-mesh point (rings of 0.25 m up to 3 m,
  0.5 m from people); a teleport or a slide ends the sitting. Headsets: a fade jump to the standing point.
  Help lines `guideseat`/`guideseattap`.
- Live pose key `s` (seat number 1..400, `MAX_SEAT`, transport feature "seats1"; the mesh carries it; the
  controller drops it for a companion without the feature). The avatar layer gets `getSeat()` and
  `seatOf(number)`.
- Presentation screens: table `vrroom_decks` (one deck per screen slot name; files `decksource`, `deckpages`,
  item id = deck id), field `vrroom.presenters`, capability `mod/vrroom:present` (build 2026112702), adhoc task
  `render_deck` (Ghostscript at 150 dpi scaled to 1600 px, the core converter API for PPT/PPTX/ODP, pictures),
  form `deck_upload`, service `mod_vrroom_editor_decks`, settings `slidesmaxsize`/`slidesmaxpages`, launch config
  `decks`/`presenters`/`canpresent`. Room key `lecterns` (`{name, screen, position, yaw, next?, prev?, monitor?}`).
  `screens.js`: the deck on the screen slot (current page ±1 loaded), lectern buttons or Page Down/Up (also ]/[)
  in the lectern's 1.2 m zone, the monitor, announcements; live state key `sl` ("slides1"), taken from senders
  the roster marks `present` (server: `mod/vrroom:present`) or, with presenters = 1, standing at the lectern.
  Backup/restore, duplication, privacy (uploader, anonymised on delete), deletion with the activity; tests.
- `nav.js`: blocked only by what crosses the walker's ray heights (0.5/1.1 m on a walk mesh, 0.4/1.1 flat),
  near-level faces ignored; skinned and morphed meshes read as drawn; room key `walkclear` (0-0.5 m, with a walk
  mesh): the room's own geometry keeps CLEAR - walkclear, and a diagonal past an off-mesh side is allowed.
- Room flag `staff` on a seat or a role-play side: a place for a character, not offered to visitors.
- `controls.js`: on a route walk the yaw eases (time constant 0.15 s, 1.2 m look-ahead) toward the path and
  the pitch to level, until the visitor drags or turns (`route.userlook`); reduced motion turns at once.
  `getLook()`.
- `selfview.js`: "See yourself" while seated: a second camera round the seated head (2 m, 1.2-3 m by the wheel,
  pulled in before walls), the own avatar (live/avatarmodel in the launch config's `selflook`, from the
  avatar_appearance hook) seated; the real camera (and so the live pose) stays at the seated eyes.
- Seats: picked by a seat-sized box (0.5 × 0.55 m, 0.45 below to 0.5 above the surface) the click's ray enters,
  through see-through glass and up to 1.2 m behind the first thing it meets; sitting levels the view.
- Characters: scene `characters` (`{id, name, look: {costume} | {avatar}, place: {position, yaw} | {spot}, routine,
  dialogue: {start, lines: {id: {text, gesture?, replies?: [{text, next} | {text, end}]}}}}`, at most 20, 30 lines,
  4 replies a line), validated in `scene_validator` and formatted at launch; `characters.js`: placed avatars in npc mode
  that idle and face a visitor, a speech bubble on click, tap or Enter with reply buttons (keys 1-4); `interacted` on
  the character's id and on `<id>-<ending>` for an ending reached.
- Room editor: the people list (`editor_characters.js`) with a conversation form per person (`editor_dialogue.js`:
  lines, gestures, replies going to a line or ending the conversation with a named ending, a playable preview,
  warnings for unreached lines); the task panel offers each ending as an interact target; the cross-check, the xAPI
  handler and the attempt report know `<person>-<ending>` (`editor_manager::dialogue_endings()`). Example people of a
  room (`scene\room_characters`, the airport's check-in agent and security officer as lang strings) are an offer in
  the editor ("Add this room's example people"); a scene holds only the people put in it.
- Character routine `patrol` (2-6 points, pause 0-120 s, at most 6 walkers a room): the walker's paths
  (`controls.findPathBetween()`), waiting for and stepping round people, stopping at most 6 s for someone standing in
  front unless talked to. In a live room the walkers travel with the creatures as actors `np<index>` ("actors1",
  `MAX_ACTORS` 12), followers predict ahead up to 0.3 s.
- `live/driver.js`: who drives the shared actors (the lowest peer id that is sending; one silent for 1 s is passed
  over); a hidden tab stops driving (`controller.setTabHidden()`), a returning one follows for 1 s; a pose too large
  drops actors from the end, a state too large its oldest exhibit records.
- Room packages (`.vrpack`, schema `vrroom-package/1`, rooms and exhibits): `packages\package_reader` (zip limits,
  file types, `glb_inspector` budgets, plain texts in `lang/*.json`), `package_store` (an activity's own copies and
  the site library, table `vrroom_packages`), `packagefile.php` (the extracted files), `packagedownload.php` (the
  stored `.vrpack` as an attachment: `mod/vrroom:managelibrary` for the library, `mod/vrroom:manage` for an
  activity's), `library.php` (Room library), uploads in the activity form and the room editor, `room_exporter` and
  `cli/export_room_package.php`, backup and restore, privacy (uploader).
- Exhibits (an interactable kind `exhibit` naming a package): parts and layers, time (clips, loop, speeds, markers),
  cutaway (planes, kept parts, capped cuts), x-ray, explode, readouts (a table over the clip's time or, from a
  simulation, `source: "sim"`, shown as gauges and panel lines, `<item>-readout-<id>` events), going inside (a model
  and walk mesh at walking scale, rides, a still seat); the shared exhibit state `ex` ("exhibit1") under the presenter
  rule; standing places for a group (`exhibitplaces.js`), shown only when they help; walk goals `wg` ("goal1") so
  two people do not take one place; the list view's parts, moments, readout table and inside.
- Sub-plugin type `vrroomsim` (`mod/vrroom/sim/<name>`, interface `local\sim\module`, `local\sim\registry`,
  `plugininfo\vrroomsim`), an exhibit's `sim` block, the record's `v`; the bundled module `vrroomsim_particles`
  (an ideal gas behind a piston, deterministic, pressure counted from the piston hits).
- Role-play places editable per activity (scene `roleplaces`: moved, re-worded, added), with the editor's
  role-play list and markers.
- The lectern: page buttons placed by where they are, a presenter's bar and a bigger view of the slide.
- Raised hands and the floor (`raisehand.js`, state keys `hd` and `qa`, "floor1"): the presenter's list (folded to a
  chip when empty), giving and taking back the floor (heard by all as the stage voice), closing questions; `qa` taken
  only from presenters.
- Dancing (`dance.js`, state key `dn`, "dance1"): the avatar's moves for everyone to see; activity field
  `vrroom.livedance` (upgrade 2026112900, backup and restore).
- The maker's guide (`docs/makers-guide.md`) and the offline checker (`tools/vrpack-check.php`, the plugin's own
  reader with stand-ins for Moodle; `checker_test` keeps the two in step).
- Behat: `picture_slots_and_slides.feature` (slots, slides, who may present).
- Node tests stub Moodle's `core/*` modules (`tests/js/support/amd-resolve.mjs`).

### Fixed

- Cats running into each other (2026-11-29): `creaturechase.passStep()` replaces the wait-for-the-one-
  ahead rule (both waited, then walked through each other): single file behind one going the same way, a step to the
  own right (then left) for one met head-on or standing in the way, and where there is no room (`nav.freeAt()`) the
  one that gives way (`givesWay()`: calm to fleeing, then the higher index) backs off while the other follows; no step
  ends within `TOUCH` (0.3 m) of another. Fleeing creatures choose different refuges (`chooseRefuge(..., taken)`); a
  walk with no progress for 0.5 s (`createStallWatch()`) runs to another refuge (up to 3 times) or rests; path points
  within 0.3 m count as reached (`dropReached()`). Node tests: head-on in a corridor and in a one-cat doorway, two to
  one refuge, three through a doorway, six chased at once.
- The walker could be trapped inside a railing post: the walk-mesh edge fallback moved along x or z without
  an obstacle check (`controls.js` `guardedStand()`), and a walker inside a solid was stopped by its far side
  in every direction (`exitAhead()`: the nearer way out is now always open).

### Changed

- The room editor's modules are `mod_vrroom/editor_*-lazy` (`edit.php` calls `editor_app-lazy`; `editor_app` stays as
  a 456-byte re-export for other plugins, such as assignsubmission_vrtour), and the avatar and creature modules are
  `vrroomruntime_builtin/live/avatar*-lazy`, `live/avatars-lazy` and `live/creature-lazy`: Moodle leaves them out of
  `core/first.js` (about 790 KB less on every page).
- The Dance button (`dance.js`) is a `.vrroom-gbtn.vrroom-hud-icon.vrroom-hud-extra` icon button inserted after
  `vrroom-sound-toggle` (so the More menu carries it on a phone); its moves (`.vrroom-dancemenu`) drop down at the
  stage's top right like the view settings, close on a press elsewhere, and keep the menu keys. While dancing it has
  `aria-pressed="true"` and the name "Stop dancing" (`buttonState()`, node-tested). The view settings toggle's icon is
  a gear.
- three.js is the module `vrroomruntime_builtin/three-lazy` (`runtime/builtin/amd/src/three-lazy.js`, built by
  `tools/build-three.sh`), which Moodle leaves out of `core/first.js` (`lib/classes/requirejs.php`, the `-lazy`
  rule); `first.js` was about 1.18 MB larger with it. Every importer in mod_vrroom and local_vravatar uses the new
  name; `vrroomruntime_builtin/three` stays as a 443-byte re-export for other plugins (mod_vrmakerspace 0.2.0).
- Privacy: the built-in runtime's `livepeers` location has the field `actions` (seat, raised hand, dance move,
  walk goal).
- `soundmute` reads "Mute sounds"; a room without `ambient` requests no sound file.
- The slide's ride lasts 0.5 s per metre of drop plus the approach, 1.5 to 3 s (was 1.2 s).
- Built-in rooms rebuilt with the room kit's safety checks (2026-11-27): walk meshes cut 0.3 m back from
  everything between 0.3 m and 1.9 m above the floor; railings with a knee rail at 0.5 m and a top rail covering
  1.1 m; every flight with a clear landing at least 1.2 m deep at its foot and head; no part crossing another.
  Escape lab: walls 5.4 m (loft under the tie beams 2.1 m), stair 1.1 m wide, blackboard, fume cupboard,
  noticeboard and skeleton re-placed, pendants hung from the roof. Fire station: stair 1.2 m wide with 1.2 m
  landings, the pole its own node `fire-pole` (mat `pole-mat`), slide `fire_pole` declared. Lecture hall: the bin
  at the foot of an aisle moved to the stage. Café, restaurant, hotel, home kitchen, post office: stairs widened
  and given landings, doors left open where the walk mesh ran through them, props moved out of each other.

### Removed

- `ambient.mp3` and the manifest key `ambient` from all eleven built-in rooms (2026-11-27).

## [0.2.0] - 2026-11-27

### Added

- Eleven built-in rooms in `environments/builtin` (pack `vrroom`): two-storey gallery, raked lecture hall,
  terrace garden, escape lab, café bar, fire station, airport, home kitchen, restaurant, hotel, post office.
  The gallery and escape templates offer theirs first for a new activity.
- Room manifest keys `walk`, `levels`, `links`, `view`, `ambient`, `env` and `roleplay` (with `roles`), validated in
  `environment_registry`; a bad optional key is dropped without losing the room. `loop:*` animation clips and
  `clock:*` nodes play in the viewer.
- Viewer: floor following on stairs and ramps, fly and no-clip modes, click-to-walk along a navigation-grid path
  (`nav.js`), "Take me there" on each task, a floor guide to the next station (`guide3d.js`), stopping at a viewing
  distance in front of a station.
- Stations complete by a short look (real time, standing still) or a click; a done card, sparks and markers by
  kind (talk, inspect, puzzle, info).
- Coached first start (`coach.js`), role-play badge and prompt card (`rolecard.js`), one glass style for the HUD,
  a phone layout with a More menu, scroll cues on long lists.
- Rendering: tone mapping, environment light, a small glow pass and a picture-quality setting (`render.js`);
  an establishing sweep to the room's opening view and eased moves (`arrival.js`); room sound.
- Live rooms: avatars with arms and a shaped torso (`live/avatarbody.js`), blinking, mouths that follow the voice,
  larger faces, a floor shadow, name plates that fade with distance; a solo fall-back notice (`live/fallback.js`).
- Run modes can report whether live rooms will work (`base::live_preflight()`, shown by
  `local/runtime/preflight.php` on the settings form and to teachers on the activity page).

### Changed

- The HTTPS notice for headsets is a line in the room's help and one line for teachers, not a notice in the room.

### Fixed

- `db/uninstall.php` deletes the plugin's user preferences.
- The progress list no longer redraws when the "done" pill flash ends (a click on Finish attempt was lost).

## [0.1.4] - 2026-11-23

### Fixed

- In a VR headset with controllers or tracked hands, a room with a titled item (its label is a sprite) made every frame fail before it was drawn, so the headset flickered and items could not be pointed at or selected: `runtime/builtin/amd/src/xrinput.js` now gives the controller ray a camera (three's `Sprite.raycast` needs `Raycaster.camera`).
- `viewer.js`: a frame whose update fails is still drawn (the first error is logged).

## [0.1.3] - 2026-11-15

### Added

- `composer.json` (package `adamjenkins/moodle-mod_vrroom`, type `moodle-mod`, requiring `moodle/moodle` `>=5.2 <5.4` and `moodle/composer-installer` `^1.0`) for installing from Packagist.

## [0.1.2] - 2026-11-10

### Added

- `\mod_vrroom\local\template\field_carry`: keeps the submitted `<template>_*` fields of the
  template switched away from in `$SESSION->mod_vrroom_templatefields` (per form: course plus
  activity or section) and posts them again on the template-switch reload back to it; a form shown
  afresh forgets them. Called from `mod_form.php` on the `vrroom_choosetemplate` no-submit reload.
- Room editor (`amd/src/editor_view.js`, `editor_app.js`): stations (zones), props and
  interactables, including ones hidden at the start, are checked by a downward ray from eye height
  against the environment model; those standing in furniture are listed with the new string
  `editorinfurniture` in the clearance note.
- Built-in runtime: `vrroomruntime_builtin_live_rooms` returns a new `overcapacity` flag per room
  (`room_manager`), and `liveroomlist.mustache` shows the new string `liveroomovercapacity` for
  such rooms.
- Lang strings `editorinfurniture`, `errorattemptfinishbusy` (mod_vrroom) and
  `liveroomovercapacity` (vrroomruntime_builtin).
- New tests `tests/local/template/field_carry_test.php` and additions to
  `tests/local/attempt/attempt_manager_test.php` and the built-in runtime's
  `tests/local/live/room_manager_test.php`.

### Changed

- Built-in runtime `session.js`: the resume position is also saved on `pagehide` and when the
  document becomes hidden, through `navigator.sendBeacon` to `core_xapi_post_state`; an unchanged
  position is not posted again.
- `live/signalling.js` and `session.js` read `wwwroot` and `sesskey` from `core/config` instead
  of the legacy `M.cfg` global.
- `styles.css`: the 3D progress panel border uses `--mds-border-translucent`, falling back to
  `--bs-border-color-translucent` and then the previous colour.

### Fixed

- `attempt_manager::finish()` now runs under a `mod_vrroom` lock (`finish_<attemptid>`, 10 s
  timeout), so concurrent finishes no longer record the completion statements, the
  `attempt_finished` event, the grade and completion twice. A request that cannot get the lock
  throws `errorattemptfinishbusy`; `close_if_abandoned()` treats it like an attempt already closed.

## [0.1.1] - 2026-10-11

### Added

- Camp listing screenshots with captions (`.camp/screenshots/`, `screenshots:` in `.camp/listing.yml`).
- `.gitattributes` with export-ignore rules (`.github`, `.gitattributes`, `.gitignore`, `.camp`,
  `tests`, `node_modules`), which camp's release workflow requires; v0.1.0 failed to publish to
  camp without it.

### Changed

- `$plugin->version` 2026101101, `$plugin->release` 0.1.1. No code changes.

## [0.1.0] - 2026-10-11

ALPHA. First release, Moodle 5.2 and 5.3.

### Added

- camp registry listing (`.camp/listing.yml`) and release workflow
  (`.github/workflows/camp-release.yml`).
- 360° photo rooms (server side): a new environment type `panorama` (`{type:'panorama', file,
  northoffset?, sky?}`; no bounds, lights or shape) and an optional `placement {yaw, pitch, distance?}`
  on every item of a photo room, from which the item's position is derived
  (`\mod_vrroom\local\panorama::placement_position()`). Uploads of kind `panorama` (jpg, png, webp) may
  be any shape (2:1 is best; a wider photo is shown as a band round the horizon, a narrower one
  stretched) and must be within new site settings `panomaxwidth` (16384 px), `panomaxsize` (50 MB); smaller copies
  are made beside the photo at `variants/desktop.*` and `variants/mobile.*` (`panodesktopwidth` 8192 px,
  `panomobilewidth` 4096 px) and sent to the viewer as `environment.variants`. Hotspot media may be
  audio and video as well as images (`content.media[].kind` in the launch config). The room editor's
  save checks every photo, its file list marks 360° photos and hides the copies.
- 360° photo rooms in the built-in viewer: the photo is drawn on a sphere around the viewer (the
  phone or desktop copy chosen by screen and texture limit), with look-around by dragging, keys, mouse
  wheel or pinch zoom, an optional "look by moving your phone" toggle, no walking or teleport, round
  arrow markers to other photos, and live-room avatars on a ring around the centre. Points placed by
  direction (`vrroomruntime_builtin/placement`). Hotspot panels play audio and video. New entry
  `vrroomruntime_builtin/standalone` shows rooms on another plugin's page.
- Room editor photo mode: "New photo room", 360° photos in the surroundings list, look-around in the
  photo, click the photo to move the selected point there, direction/height/distance fields. The editor
  takes an injectable backend (services, upload form, features), so other plugins can reuse it.
  `mod_vrroom/panorama_picker`: a flat-photo direction picker for forms.
- Virtual tour template (`vrroomtemplate_tour`): upload up to 20 360° photos, joined by arrows, and
  stops placed by direction (picked on the photo), with text, picture, audio or video; visit all or in
  order, with points, completion and a grade.
- `\mod_vrroom\local\launch\scene_formatter` (scene formatting moved out of `config_builder`, unchanged
  for VR room) with `standalone_config()`, and public `editor_manager::strip_runtime_keys()` and
  `scene_set_problem()`, so other plugins (the virtual tour assignment submission) can store, check and
  show rooms. `$plugin->version` 2026101100 (new settings, API addition).
- Webcams in built-in live rooms: a Camera button next to the microphone; a person's video shows on
  the face screen of their avatar and fades in and out without reconnecting (one video transceiver per
  connection, `replaceTrack`, about 320×240 at 15 fps). Per-person "Hide video for me". Site setting
  `vrroomruntime_builtin/livevideo` and activity setting `vrroom.livevideo` (both default on;
  `$plugin->version` 2026101000, schema change with upgrade step; built-in run mode 2026101000).
  While the video shows, the avatar's head grows to twice its size, upwards from the neck
  (`avatarmodel.videoHeadScale()`), so the face can be seen across the room.
- Hook `\mod_vrroom\hook\avatar_appearance`, dispatched when the built-in run mode lists the people in
  a live room: an optional plugin (such as local_vravatar) can describe how each avatar looks
  (`vrroom-avatar/1`) and give a profile picture. Without a listener every avatar looks as before.
- The avatar builder (`vrroomruntime_builtin/live/avatarmodel`) draws designed avatars (body, head,
  colours, hair, glasses, hats, a face screen with face, profile picture or webcam): 14 hairstyles and
  10 hair colours, round/square/oval/heart heads, skin tones, eyes, eyebrows, nose, ears and beards
  (all optional keys of `vrroom-avatar/1` whose defaults keep the earlier look); hats adapt to tall hair.
- Costumes: the avatar_appearance hook's `set_appearance()` takes an optional map of asset URLs
  (`outfit`, `hat`; http(s) only), sent to the browser as the peers' `assets`; the avatar builder wears
  body costumes (the head on the costume's neck, accent-tinted materials, lights) and device costumes
  (a PC or TV whose screen shows the face, profile picture or webcam), and model hats. Costume files
  come from an optional plugin such as local_vravatar. `$plugin->version` 2026101001 (API addition).
- Live rooms pass every look field (appearance, picture, assets) through the roster, so costumes
  reach the other people in the room; black and white added to the avatar colours; costume lamps
  are larger with a soft glow.
- A "beam in" effect where an avatar appears in a live room: a soft column of light in the person's
  accent colour and a spreading ring, 1.5 s, no flicker; none with reduced motion
  (`vrroomruntime_builtin/live/spawnflash`).
- Fullscreen: a "Hide controls" button among the room's buttons hides the bar under the room (and
  the live room panel moved in under it) so the room fills the screen; "Show controls" or leaving
  fullscreen brings them back.

### Fixed

- Fullscreen on a phone: an open panel (a sheet at the bottom of the screen) lay over the bar under
  the room, so the reverse and lock checkboxes and the fullscreen button took no clicks. The sheet
  now sits at the bottom of the room, above the bar.

### Changed

- Template choice moved from per-template activity-chooser entries into the settings form
  (Template select reloading the form; `instance_manager::template_lock_reason()` locks it once
  attempts exist or the room is customised, checked again on save). Chooser callbacks removed.
- Escape chain: the story panel follows the start point's yaw (unchanged for the built-in rooms).
- The plain-hall fallback of the viewer is centred on the stored bounds.
- Keyboard: A/D and ←/→ turn; Q/E step sideways (previously the reverse).
- Renamed the plugin from `mod_mavr` to `mod_vrroom` ("VR room"); sub-plugin types
  `vrroomruntime` and `vrroomtemplate`. Never released under the old name.
- `$plugin->supported` widened to `[502, 503]`.

### Added

- A preview figure under the environment selector of the Gallery walk, Escape chain and Empty room
  forms (`\mod_vrroom\form\environment_preview`, template `mod_vrroom/environment_preview`, AMD
  module `mod_vrroom/environment_preview`) and in the room editor's environment field. Simple-room
  previews are `pix/environments/<id>.jpg`; pack rooms use their manifest preview.
  `environment_registry::preview_url()`.
- Small rooms in `vrroom-envpack/1`: optional `zonesize` (1.5 to 3 m, default 3) and `small`
  (2 to 20 anchors instead of 4 to 20). Gallery and escape zones use the room's zone size;
  snapshots store both keys. `$plugin->version` 2026100804 (so a room pack can depend on small-room
  support; no schema or web-service change).
- Sub-plugin type `vrroomenv` (directory `environment/`, room packs) with
  `\mod_vrroom\local\scene\environment_registry` (presets and pack rooms in one key space,
  manifest schema `vrroom-envpack/1`), scene environment type `pack`, the file endpoint
  `envfile.php`, credits on the activity page and a missing-pack warning for teachers. Templates
  store an `envsnapshot` of a pack room's layout. `$plugin->version` 2026100802 (registers the new
  sub-plugin type; no schema or web-service change).
- Viewer and room editor: GLTFLoader plugin for `MOZ_lightmap` (`vrroomruntime_builtin/mozlightmap`,
  MPL-2.0, adapted from Hubs).
- Bar under the 3D room: Fullscreen toggle; user preferences `mod_vrroom_invertx`,
  `mod_vrroom_inverty`, `mod_vrroom_locky` (exported by the privacy provider).
- Collision for walking: 0.3 m body radius against the environment, props and 3D models, with
  wall sliding.
- Activity settings `questionmode` (`once` / `retry`) and `retrypenalty`; both task-graph
  evaluators take them as options; fixtures `question_once_mode`, `question_retry_mode`.
- GitHub Actions workflow (Moodle 5.3; PHP 8.3 + MariaDB 11.4, PHP 8.4 + PostgreSQL 17), with
  extra steps for the bundled sub-plugins' PHPUnit suites and the built-in run mode's AMD lint and
  build check, and the JavaScript fixture tests.
- CI checks for development leftovers (TODO, `@testme`, merge conflict markers), for the files every
  plugin and bundled sub-plugin must ship, and for pending or undefined Behat steps; a newer push
  cancels the run still going for the older one.
- Live mode for the built-in run mode (activity setting *Live mode*, 2 to 6 people per room):
  avatars with head and hand poses, positional voice with mute, push to talk and per-person mute,
  and a participant list. Browser-to-browser WebRTC with signalling relayed by Moodle web services
  (`vrroomruntime_builtin_live_join`, `_live_poll`, `_live_send`, `_live_leave`), tables
  `vrroomruntime_builtin_peers` and `vrroomruntime_builtin_signals`, and the scheduled task
  *Remove expired live room data*.
- Site settings of the built-in run mode: live mode on/off, STUN servers, TURN servers, TURN shared
  secret and TURN credential lifetime (all servers empty by default).
- Group and grouping support: one live room per group; reports filtered by group.
- Several live rooms per activity (or group) for the built-in run mode: activity setting *Live
  mode* gains *On, students open rooms* (`vrroom.livemode` 2) next to *On, fixed rooms* (1), and
  the new setting *Number of rooms* (`vrroom.liverooms`, default 1: the number of fixed rooms, 1 to
  20, or the most rooms students may open, 0 for no limit), backed up and restored. New web
  service `vrroomruntime_builtin_live_rooms` (the rooms with their occupancy); `_live_join` takes
  a room number (0 starts a new room) and returns it. Presences record their room
  (`vrroomruntime_builtin_peers.room`). Run mode capability `multirooms`; run modes without it
  (the companion) keep one room and never store mode 2. `$plugin->version` 2026100803 for
  `mod_vrroom` and 2026100801 for `vrroomruntime_builtin` (schema changes, with upgrade steps).

### Fixed

- The progress panel's redraw is pending work (`core/pending`), so tests no longer click a button that
  is about to be replaced.

- Live mode: when a person cannot be connected to and the site has no STUN or TURN server, the
  participant list says why and to ask the administrator (`liveconnectfailednoservers`); the built-in
  run mode's settings page warns while live mode is on without a usable server
  (`\vrroomruntime_builtin\local\live\config::ice_warning()`).

- A failed activity save drops the course's cached module info without writing to the database
  (`instance_manager::drop_course_cache()`), so on PostgreSQL, where a failed query aborts the
  transaction, the rollback still runs.

- Room editor: a room's name is escaped in the Delete room confirmation (it was placed in the dialogue
  as HTML).
- Restore: a question link to a question bank entry that is not in the backup is kept only for a
  backup of this site whose question the restoring user may use (`bank::validate_entry()`), else
  dropped from the slot and the template settings; question references are forced to the slot area
  and not repeated; the editor's cross-checks and file checks run on the restored rooms (a room that
  fails is rebuilt from its template); attempt state, score, flag, slot map and times, statement verb,
  object type and result fraction are allowlisted; run mode and template must be plugin names.
- Privacy: the live room's rate-limit counters (`ratewindow`, `pollcount`, `signalcount`) are
  declared and exported.

- `lib.php` loads `questionlib.php`: core's `edit_module_post_actions()` calls
  `question_get_default_category()` for `FEATURE_USES_QUESTIONS` modules, which failed for the Blank
  template and customised rooms (their forms never loaded the question library), and a failed add left
  a course modinfo cache naming a deleted course module (invalidcoursemodule on the course page).
  `instance_manager::add_instance()`/`update_instance()` also clear the course cache when they fail.
- Spawning inside walls: per-attempt resume states (`config_builder::resume_stateid()`,
  `vrroom-resume-<attempt id in the letters a to j>` because core takes state ids as PARAM_ALPHAEXT, validated by the xAPI handler against the user's own open attempt,
  removed on finish and delete), resume ignored when the room layout changed, a free-spot search near
  the start point (`vrroomruntime_builtin/spawn`, `controls.findStart()`), a per-person spread in live
  rooms, and the room editor resets the start point to the new surroundings' own start.
- Question mode and retry penalty locked once attempts exist; the right answer and general feedback
  are hidden on a try that can be repeated.
- Attempt start under a per-user lock (concurrent starts resume one attempt); `errorattemptmissing`
  and `errorattemptbusy`; deleting an already deleted attempt redirects with a notice.
- Gallery and Escape numbers validated as finite and storable (points and hint penalty up to
  99999), the time limit capped, over-long hints refused.
- Room editor: unchanged saves no longer mark the room customised; saves under a per-activity lock;
  start points and zone centres must lie inside the room; saves that would strand open attempts are
  refused; uploaded and referenced models must be real glTF 2.0 binaries; teacher-facing messages.
- Live mode: controls inside fullscreen, live-off and finished-attempt states, focus kept when muting,
  counts that leave out the user's own presence.
- Shared materials no longer stay double-sided after a collision check; an ordered gallery no longer
  credits a locked station when teleporting; panels fit phone screens.
- `$plugin->version` 2026100900 (no schema change; new strings, scripts and the scheduled task's
  extra pass).

### Added

- The scheduled task finishes attempts that have every required objective done and no activity for
  24 hours (`attempt_manager::close_if_abandoned()`).

- Restore validates scenes (`scene_validator::validate_set()`), graph versions
  (`graph_validator::validate()`) and settings like the form; invalid or duplicate scenes, graphs,
  slots and attempts are skipped with a restore-log warning, non-UUID statement ids are replaced,
  and a room left invalid is rebuilt from its template or stored as a plain room.
- xAPI handler: statements and states are refused unless the activity is visible to the user and
  the user is actively enrolled (or viewing) the course; the per-attempt statement limit is
  re-counted under a per-attempt lock before each insert.
- Privacy: `vrroom_attempts.requireddone`, `vrroom_events.sceneid` and `statementid` declared (and
  `requireddone` exported); `vrroomruntime_builtin` declares `peerid`, `kind`, `attemptid`,
  `lastsignal` and `type`, and exports received live messages without their payload.
- File serving decisions moved to `\mod_vrroom\local\file_serving` and
  `\mod_vrroom\local\questions\files::get_access()`, with tests (no behaviour change).

### Changed

- The VR room site settings are a category with *General settings* and one page per run mode.

### Added (Phase 1)

- Activity module `mod_vrroom` with two sub-plugin types: run modes (`vrroomruntime`) and templates
  (`vrroomtemplate`).
- Scene documents (`vrroom-scene/1`), task graphs (`vrroom-graph/1`) with objectives (visit a zone,
  interact, answer a question, collect, sequence) and rules, and graph versions so old attempts
  replay under the graph they were played with.
- Built-in run mode `vrroomruntime_builtin`: a three.js viewer bundled in the plugin (desktop and
  touch controls, procedural environments, GLB models and images) and an accessible list view.
- Gallery walk template `vrroomtemplate_gallery`: environment choice (*Gallery hall*, *Courtyard* or
  an uploaded GLB), repeated stations with text, model or image, optional question, required flag
  and points, and an optional visiting order.
- xAPI statements (`vrroom-vocab/1`) through core `core_xapi_statement_post`, validated by the
  activity's xAPI handler (owner, activity, open attempt, locked objectives, batch and attempt
  limits) and stored once per statement id.
- Server-side task-graph evaluator that computes objectives, score and the finished state from the
  stored statements; a JavaScript evaluator with the same behaviour for instant feedback, both
  tested against shared fixtures.
- Question-bank questions in the room, rendered and graded by the question engine.
- Attempts with a maximum number and a grading method (highest, average, last); gradebook
  integration; completion rule *Complete all required objectives*.
- Teacher reports (attempts, objectives, statement timeline) with attempt deletion.
- Privacy provider, backup and restore (including question references and usages), course reset
  and uninstall clean-up.
- Site settings: maximum model file size, statements per request, statements per attempt, launch
  token lifetime.
- Registers the `.glb` file type on installation when the site does not have it.
