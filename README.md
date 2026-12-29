# VR room — virtual-reality rooms for Moodle

VR room is a Moodle activity that puts students in a 3D room they explore in the browser, on a
computer or a phone. Students walk between stations, look at models, images and texts, and answer
questions from the course question bank. Everything they do is recorded as xAPI statements, and
the grade and activity completion are calculated from those statements on the server, so the
activity runs without a teacher present.

Every activity also has a **list view** that shows the same stations, texts and questions as an
ordinary page section. It works with a keyboard and a screen reader, and it is used automatically
when a browser cannot show 3D.

## Requirements

- Moodle 5.3 (`$plugin->requires` 5.3.0, `$plugin->supported = [503, 503]`), which continuous integration tests. Moodle 5.2 is no longer supported.
- A browser with WebGL for the 3D room. The list view needs nothing special.
- No external services: the 3D viewer (three.js) is bundled in the plugin and makes no calls to
  other sites. With a separate character brain plugin, what students say to an AI character goes to the AI service set up
  there. Live mode (below) connects the participants' browsers directly to each other; STUN
  and TURN servers are used only if an administrator adds them.
- Voice in live mode needs HTTPS (browsers allow the microphone only on secure pages).

## Installation

1. Copy this repository to `public/mod/vrroom` in your Moodle code (Moodle 5.x keeps plugins under
   `public/`).
2. Visit *Site administration > Notifications* to install it.
3. Optionally review *Site administration > Plugins > Activity modules > VR room*. *General settings*:
   maximum model file size, statements per request, statements per attempt and the launch token
   lifetime. *Built-in viewer*: live mode on or off for the site (on by default), and optional
   STUN and TURN servers (none by default).

The plugin includes these sub-plugins, which install with it:

| Sub-plugin | Path | Purpose |
|---|---|---|
| `vrroomruntime_builtin` | `runtime/builtin` | The built-in viewer: 3D room and list view, inside Moodle. |
| `vrroomtemplate_gallery` | `template/gallery` | The *Gallery walk* template. |
| `vrroomtemplate_escape` | `template/escape` | The *Escape chain* template. |
| `vrroomtemplate_tour` | `template/tour` | The *Virtual tour* template (360° photos). |
| `vrroomtemplate_blank` | `template/blank` | The *Empty room* template. |
| `vrroomsim_particles` | `sim/particles` | The simulation *Particles in a box*. |
| `vrroomsim_orrery` | `sim/orrery` | The simulation *Sun, Earth and Moon*. |
| `vrroomsim_numbers` | `sim/numbers` | Machines for fractions, ratios, decimals and gears. |
| `vrroomsim_phenomena` | `sim/phenomena` | Thirty-two phenomena to stop, slow down and open, from the beating heart to the jet engine. |

On installation the plugin registers the `.glb` file type (`model/gltf-binary`) if the site does
not have it yet, so teachers can upload 3D models. Uninstalling the plugin removes it again.

**Compressed answers.** What a room holds is sent to the browser as JSON, about 1 MB for an activity of 50 rooms; a web server
that compresses JSON sends about a fifth of that. In nginx this is `gzip on;` with `application/json` in `gzip_types`; as
installed it compresses HTML only.

## Using it

1. In a course, add a **VR room** activity and choose its **Template** at the top of the settings:
   **Gallery walk** (the default), **Escape chain**, **Virtual tour** or **Empty room**. Choosing another template shows
   its settings straight away. The template can be changed until students have attempts or the room
   has been edited in the room editor.
2. Fill in the template's form. For a gallery walk: an environment (*Gallery hall*, *Courtyard*, one of the
   fourteen ready-made rooms that come with the plugin, or your own GLB model) and stations with a title, a text, optionally a 3D model or an image, and
   optionally a question from the course question banks. An escape chain has puzzles with key or
   question locks, hints and an optional time limit.
3. Choose a grading method (highest, average or last attempt), the number of attempts, how
   questions are answered (*One try per question*, or *Try again until correct* with a share of the
   points lost per wrong try), and the completion rule *Complete all required objectives* if wanted.
4. Optionally open the **Room editor** tab to move things, add objects, zones and tasks, or build a
   room from scratch.

Students open the activity, enter the 3D room (or the list view), visit the stations and answer the
questions. A question opens once its station has been visited. When they finish the attempt the
grade goes to the gradebook and completion is updated. Teachers see each student's attempts,
objectives and recorded statements under *Reports* and can delete attempts there.

### Controls in the 3D room

- Computer: W and S or the up and down arrows to walk (Shift to go faster), A and D or the left
  and right arrows to turn, Q and E to step sideways, drag to look around, click
  the floor to walk there, click a station's marker to open it, Page Up and Page Down to look up and down, Enter to
  open what is in the middle of the screen or, with nothing there, the nearest thing in front of you (its outline and name show which).
- Touch screen: the stick at the bottom left to move, drag to look around, tap to walk or open.
- Walls, furniture and 3D models stop you; you slide along them instead of walking through.
- **Fullscreen** is a button over the room. **View settings** (the gear; on a phone under *More*) has three drag settings, saved as the user's Moodle
  preferences so they apply in every VR room and on every device: *Reverse left/right drag*,
  *Reverse up/down drag* and *Lock up/down drag* (the view stays level). *Ring in the middle* is saved the same way.
- On a VR headset (and, as extras, AR on Android phones and mixed reality on passthrough headsets)
  *Enter VR* / *Enter AR* / *Enter mixed reality* buttons appear. They need HTTPS. In VR the
  right thumbstick walks or flies forwards, backwards and sideways; the left one turns, and goes up and down in the air. Pressed in,
  a stick is faster; the trigger jumps to the place pointed at; B or Y flies and lands. *Menu* on the back of the left hand has the
  tasks, walking, running and flying, dancing, the sound, the list view and a guide to the controllers.

## What is included

The current release is 0.2.13 (BETA); `CHANGES.md` lists what it adds and its known gaps. The code includes:

- The activity with scenes, task graph (objectives and rules), attempts, grading and completion.
- The built-in viewer for desktop and phone browsers, with WebXR for VR headsets (and AR and mixed
  reality as extras), and the accessible list view.
- Four templates: Gallery walk, Escape chain, Virtual tour and Empty room; a room and task editor.
- A room composer that builds a room in the browser from a kit of parts (levels, stairs, ceilings and roofs, props from
  room packs) or from an uploaded `.glb` model, and can copy it to the site's room library.
- A story editor in the browser (conversations, screens, rules, announcements, house rules, weather, items, people and
  cut scenes), a story checker that finds dead ends, and a story library of whole activities to use in a course.
- Room mechanics: meters, attempts a room can fail, a room clock and time of day, house rules with zones a student may
  not enter yet, weather and seasons, rules that start the room again and keep what the teacher
  chooses, and per-student settings (time pressure, group tasks alone).
- Question-bank questions graded by Moodle's question engine, in either question mode.
- Live mode for small groups (below), built in.
- Fourteen ready-made rooms (among them an airport, a café, a kitchen, a fire station, a campsite and a space room), and room
  packs (below), whose rooms templates and the room editor offer next to them.
- xAPI statements through Moodle's xAPI web service, validated and stored by the activity.
- Teacher reports, privacy provider, backup and restore, course reset and clean uninstall. Reports about people sent
  from a live room's person menu are not backed up (they concern people in the room at that time, not the course's
  content); course reset and the privacy API remove them.
- **Backups: leave "Include files" ticked.** Room packages, models, pictures, sounds and slides are files; a backup made without
  them restores rooms that cannot be entered. The activity's page then names what is missing. Back up again with "Include
  files", or upload the same package to the site, and the room is whole again.
- Rooms with seats, stairs, picture slots, presentation screens with a lectern, and role-play places a teacher
  can move and re-word.
- Room and exhibit packages (below), with exhibits that can be taken apart, cut open, seen through, played in time,
  read off gauges and gone inside, and simulation modules for exhibits (the bundled "Particles in a box", "Sun,
  Earth and Moon" in the Space room, machines for fractions, ratios, decimals and gears, worked by mouse, finger or keyboard, and
  thirty-two phenomena, among them the beating heart, breathing, engines, tides and a volcano).
- Rides (a boat, a cart, a lift) that carry a visitor from stop to stop, lightning that strikes chosen places in a storm, and rules
  that wait for several tasks, have a condition, or move a thing.
- People in a room who talk with the visitor in conversations with choices, ask the activity's questions, give directions,
  lead the way, walk with the visitor from room to room, take visitors on a guided tour and have something to do on their rounds; cats, a dog, a parrot, birds, a hen.
- Paint on walls and floors: marks, words and pictures.
- In live rooms: raising a hand and giving someone the floor, dancing, and everyone seeing the same exhibits,
  slides, cats and walking people; shared meters and tasks, roles with a limit, group tasks, and things too heavy for
  one person carried together.

Separate, optional: the **companion** run mode (`vrroomruntime_companion` plus the
`vrroom-companion` container stack) for larger live rooms. Not yet built: Hubs integration,
spatial analytics and Moodle app support.

Separate, optional: a **character brain** (sub-plugin type `vrroomcharacter`, installed at `mod/vrroom/character/<name>`)
lets a person in a room talk freely with an AI towards goals the teacher sets. None is bundled; without one, people follow
their scripted conversations.

## Room packs

A room pack is a sub-plugin of type `vrroomenv`, installed at `mod/vrroom/environment/<name>`. It
holds 3D rooms (a GLB model and a preview image each) and an `environments.json` manifest
(schema `vrroom-envpack/1`) giving each room's start point, walkable area, places for stations and
credit line. The pack `vrroomenv_rooms` ("Bundled rooms", 20 more rooms) is a separate
plugin; VR room works without it. A small room may declare smaller station areas
(`zonesize`, 1.5 to 3 m) and as few as 2 places for stations (`small`).

Teachers pick a room in the activity form (Gallery walk, Escape chain, Empty room) or in the room
editor; rooms are grouped by category. A picture of the chosen room, with its credit and number of
places, is shown under the list and changes as soon as another room is chosen, before saving.
Room files are served to logged-in users by `envfile.php`. If a room's pack is not installed (for example after a restore onto another site),
students see a plain hall of the same size and teachers see a warning on the activity page. The
credits of the rooms an activity uses are shown on its activity page.

## Room and exhibit packages

A package (`.vrpack`, a zip of models, pictures and texts, never code) holds one room or one exhibit. Teachers
upload packages into their activities, administrators into the site's room library (Site administration > Plugins >
Activity modules > VR room > Room library), and both can download them again unchanged. Exhibits can name a
simulation module (sub-plugin type `vrroomsim`, installed at `mod/vrroom/sim/<name>`); VR room includes four
(see *Installation*).

To make packages by hand, read the maker's guide, [`docs/makers-guide.md`](docs/makers-guide.md). To check a package
on your own computer, without a Moodle site, run `php tools/vrpack-check.php <file.vrpack>` in a git clone of this
repository: it gives the same refusals and warnings as an upload. The checker (`tools/`) is left out of the plugin
package that sites install, since it stands in for a few Moodle functions to run without a site.

## Live mode

A teacher can turn on **Live mode** in the activity settings (*Live mode* section). Then people
who are working on the activity at the same time can meet in live rooms of up to six (the teacher
chooses 2 to 6 per room): they see each other as simple avatars in the 3D room, in VR and in mixed reality
(someone in AR is not shown to the others), and can talk to each other. Each person still makes their own attempt and gets their own grade. The room itself is
shared: physical things (who carries what, where it lies), containers' fills, floor plates and the doors they open,
and whom the room's characters face are the same for everyone in it. A floor plate's task ("press the plate") counts
for everyone present when it goes down; other tasks (a visit, a question) count only for the person who did
them. For collecting things the teacher chooses each person's own count or one for the whole room, and a group task needs
several people at once. There are two kinds of live mode:

- **On, fixed rooms**: the activity has the number of rooms the teacher sets (1 to 20). Students
  choose a room with space from a list that shows how full each room is.
- **On, students open rooms**: students join a room with space or start a new one, up to the
  number of rooms the teacher sets (1 to 20, or no limit). A room closes when the last person
  leaves.

Teachers see the same list, can join any room with space and count towards its occupancy. In
group mode each group has its own rooms, and students join only rooms of their own groups.
Activities that had live mode on before rooms existed keep one fixed room. The companion run mode
has one live room per activity (or group).

Live mode is part of this plugin and **needs no companion service or other server**. The
companion run mode is only for what live mode does not do well on its own: rooms of up to about 50
people, server-based voice, and keeping participants' IP addresses from each other.

How it works and what it discloses:

- The browsers connect **directly to each other** (WebRTC). Moodle only passes the connection
  messages between them, through web-service polling; no other service is contacted by default.
  Because the connection is direct, **each participant can see the IP addresses of the others**.
  The activity page says so in its live room panel, and the privacy metadata
  lists it.
- Without STUN or TURN servers, live mode usually works only when everyone is on the same
  network. An administrator can add STUN and TURN servers (with a TURN REST shared secret, for
  example coturn's `static-auth-secret`) under *Site administration > Plugins > Activity modules
  > VR room > Built-in viewer*, or turn live mode off for the whole site there.
- What the others in a live room see of you: your name, your avatar, where you are and look, your voice and camera
  while they are on, the seat you sit on, a raised hand, a dance move, where you are walking to (so two people do
  not take the same standing place), what you pick up, carry, turn, put down or push, and which character you talk to. A presenter's slide, exhibit controls and who has the floor are seen by all.
- Voice, camera pictures, movements and messages are not stored. What stays with a student's attempt is which live room they
  were in and when, the actions that count for tasks, and the last place they were at. The list of who is in a room now
  loses a person when they leave or their browser says nothing for 75 seconds, and connection messages go when delivered or
  after 60 seconds.
- Voice needs HTTPS. On a plain-HTTP site avatars and the participant list work, but browsers
  refuse the microphone.

Tested so far: two students joining the same room and seeing each other (in two browsers on one
machine), and the server rules in PHPUnit (rooms and groups kept apart, the size limit, rate and
size limits, expiry). Not yet tested: real voice between people, participants on different
networks (where TURN may be needed), and avatars on VR headsets.

## Trust model

The browser only reports what the student did (entered a station, opened an object). It never sends
scores. The server replays the attempt's recorded actions through the activity's task graph to
compute objectives and the grade, rejects actions on objectives that are still locked, and grades
questions only with the question engine. Actions reported by the browser are labelled as such in the
reports.

In a live room the physical world is simulated by one browser in the room (the driver, chosen by the server's order
of arrival, not by the browsers) and the others show what it sends. So **a shared puzzle is as trustworthy as the
browsers in the room**: a modified browser that is the driver can put every floor plate down, and everyone present
then records the plate's task. Do not use a plate task as the only evidence for a high-stakes grade.

## Licence

GNU GPL v3 or later; see `LICENSE`. Bundled third-party code is listed in
`thirdpartylibs.xml`. The rooms in `environments/builtin/` are © Adam Jenkins and under
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Some code (grading and reporting, and parts of the viewer, headset support, live rooms and avatars) was adapted from
[mod_gear](https://moodle.org/plugins/mod_gear) by Boban Blagojevic (GPL v3); the files concerned
carry his copyright line. The viewer's `MOZ_lightmap` loader plugin
(`runtime/builtin/amd/src/mozlightmap.js`, baked lighting of Hubs rooms) is adapted from
[Hubs](https://github.com/Hubs-Foundation/hubs) (`src/components/gltf-model-plus.js`) and is under
the Mozilla Public License 2.0, as its header says.
