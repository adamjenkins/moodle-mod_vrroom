# Making room and exhibit packages for VR room: a maker's guide

This guide is for teachers and hobbyist modellers who want to make their own rooms and exhibits for VR room, the
Moodle activity in which students walk round a 3D room, look at things and answer questions.

A **package** is one file with the extension `.vrpack`. It holds either a **room** (a place to walk round) or an
**exhibit** (a model placed in a room, with tools: point at its parts, play it, cut it open, take it apart, go inside
it, read gauges, run a simulation). A package is only data: models, pictures and texts. It never contains code, so
anyone can make one and a teacher can safely upload one.

**There are no content limits.** What you put in a package is your choice: its size, how many triangles, how many
levels, stairs, seats and stations, which subjects and ages, which language, whether you give credits, a web address
or a licence. VR room checks only what keeps a site safe (no paths out of the package, no zip bombs, no code, no
markup in texts) and what it needs to read the files (the formats below). How large a file a teacher may upload is
the site's own Moodle setting. Where something may load slowly on a phone or headset, the checker says so as advice
(section 9); it never refuses for it.

You need:
- a 3D program that writes glTF binary (`.glb`) files. Blender is free and does.
- a text editor, for the `package.json` and the texts.
- something that makes zip files (every computer has one).
- to check your package before uploading it: PHP 8.2 or later and git, to run VR room's checker
  (`tools/vrpack-check.php` in VR room's source repository; see "Check your package"). It needs no Moodle site.

Contents:
1. [Your first package in ten minutes](#1-your-first-package-in-ten-minutes)
2. [What is in a package](#2-what-is-in-a-package)
3. [package.json: the keys every package has](#3-packagejson-the-keys-every-package-has)
4. [Texts and languages](#4-texts-and-languages)
5. [Models](#5-models)
6. [An exhibit's keys](#6-an-exhibits-keys)
7. [A room's keys](#7-a-rooms-keys)
8. [Worked examples: the test pump, the test vessel and the test gas](#8-worked-examples)
9. [What loads well on phones and headsets](#9-what-loads-well-on-phones-and-headsets)
10. [Licences and credits](#10-licences-and-credits)
11. [Check your package](#11-check-your-package)
12. [Upload, use and download](#12-upload-use-and-download)
13. [World files: several linked rooms with their tasks](#13-world-files-several-linked-rooms-with-their-tasks)

---

## 1. Your first package in ten minutes

Start from a package that works, the **test pump**, and change it.

1. **Get the test pump.** It comes with VR room's source code as `tests/fixtures/test-pump-0.3.0.vrpack`. On a site
   where it is already in an activity, a teacher can also download it: open the activity's settings, find "Room files
   of this activity", and choose **Download** beside "Test pump".
2. **Unzip it** into a new folder. You get:
   ```
   package.json      what the package is and how the tools apply to it
   lang/en.json      every text a student sees (in English here; any language will do)
   FACTS.md          the fact sheet for teachers: what it shows, how accurate, what is simplified (optional)
   LICENSE           the licence text
   preview.jpg       the picture teachers choose it by (optional; a PNG, preview.png, will do)
   models/pump.glb   the model
   ```
3. **Make it yours.** In `package.json`, change `"id"` to your own name for it (for example `"my-pump"`) and
   `"version"` to `"1.0.0"`. In `lang/en.json`, change the `"title"` and `"summary"` texts. In `FACTS.md`, say what
   your exhibit shows.
4. **Zip it again.** Select the *contents* of the folder (not the folder itself) and make a zip. Rename it
   `my-pump-1.0.0.vrpack`.
5. **Check it:** `php moodle-mod_vrroom/tools/vrpack-check.php my-pump-1.0.0.vrpack` (section 11). It says
   `can be uploaded`, or lists what to fix.
6. **Upload it** into an activity (section 12).

Then replace the model with your own. Model it in Blender, give the parts you want students to point at clear object
names (`Cylinder`, `Piston`), export it as glTF binary (section 5), put it in `models/`, and change `"model"`,
`"size"` and the `"parts"` list to match. The checker tells you the node names it finds in your model when a part
name does not match.

---

## 2. What is in a package

A `.vrpack` file is an ordinary zip file. Its files sit at the top of the zip, or in these folders only:

| Path | What | Needed |
|---|---|---|
| `package.json` | What the package is (sections 3, 6, 7) | always |
| `lang/<code>.json` | Every text a student sees, in one language (`lang/en.json`, `lang/ja.json`) | at least one language |
| `LICENSE` | The licence text (section 10) | when `licence` is given |
| `preview.jpg` or `preview.png` | A picture of it (1280 × 720 is plenty) | no |
| `FACTS.md` | The fact sheet: what it shows, to what accuracy, what is simplified | no (teachers find it useful) |
| `room.glb` | A room's model | for a room |
| `walk.glb`, `floor.glb` | Where people and creatures can walk in a room | for a room, as its `package.json` says |
| `models/*.glb` | An exhibit's models (and the inside's) | for an exhibit |
| `media/*` | Pictures (`.jpg`, `.png`) | no |
| A sound beside `room.glb`, such as `waves.mp3` | The sound heard all round a room (`ambient`, section 7) | no |

Rules for every file:
- Only these kinds: `.glb`, `.jpg`/`.jpeg`, `.png`, `.json`, `.md`, `.mp3`, `.ogg` (a room's sound only), and the
  file `LICENSE`.
- Names use letters, digits, dots, dashes and underscores only, at most one folder deep, never `..`. Two names that
  differ only in capital letters count as the same name, and that is refused.
- No other folders than `models/`, `media/` and `lang/`.

---

## 3. package.json: the keys every package has

```json
{
  "schema": "vrroom-package/1",
  "kind": "exhibit",
  "id": "test-pump",
  "version": "0.3.0",
  "title": "title",
  "summary": "summary",
  "licence": "CC-BY-4.0",
  "credits": [{"name": "VR room makers", "role": "model"}],
  "source": "https://github.com/example/vrroom-library",
  "ages": [11, 16],
  "subjects": ["engineering"],
  "review": {},
  "requires": {"vrroom": "2026112801"}
}
```

| Key | What it is | Rules |
|---|---|---|
| `schema` | Which version of this format | always `"vrroom-package/1"` |
| `kind` | `"room"` or `"exhibit"` | |
| `id` | Your name for the package | 1-40 lower-case letters, digits and dashes, starting with a letter |
| `version` | Its version | `x.y.z`, such as `1.0.0`. Raise it when you change the package |
| `title` | Its name | a **key** of your language file, not the text itself (section 4) |
| `summary` | One or two sentences on what it is for | a key of your language file |
| `licence` | The content's licence, as you choose it; leave it out if you state none yet | up to 100 characters, such as `CC-BY-4.0` or `All-rights-reserved` (section 10) |
| `credits` | Who made it; optional | a list of makers, each `{"name", "role"}` in plain text |
| `source` | Where the package comes from, such as its web address; optional | plain text |
| `ages` | Youngest and oldest people it suits; optional | `[youngest, oldest]` in whole years |
| `subjects` | Its subjects; optional | a list of words in plain text, any you like (`"art"`, `"music"`, `"geography"`) |
| `review` | Who checked its facts, and when | `{"by", "date", "scope"}`, or `{}` for not reviewed yet (it is shown as unreviewed) |
| `requires` | What it needs | optional; `{"sim": {"particles": "1"}}` names a simulation module and its version (section 6.9) |

---

## 4. Texts and languages

Every text a student sees lives in a language file such as `lang/en.json`, not in `package.json`. In `package.json` you write a **key**, and
the text goes in the language file under that key:

```json
{
  "title": "Test pump",
  "summary": "A single-cylinder pump: the piston draws water in through one valve and pushes it out through the other.",
  "part_piston": "Piston",
  "part_piston_text": "The piston rises to draw water in and falls to push it out."
}
```

- Keys are lower-case letters, digits and underscores.
- Texts are plain text. Anything that looks like HTML (`<b>`, `<script>`) is refused.
- Write the texts in any language: `lang/ja.json` alone is fine. Add more files with the same keys for other
  languages. Each student sees the texts in the language they use Moodle in (or its main language: `fr` for
  `fr_ca`), else in English, else in the first language the package has.

---

## 5. Models

Models are glTF binary files (`.glb`), in metres, with +Y up.

- **One file each, nothing outside it.** Textures must be inside the `.glb` (Blender: Export, glTF Binary). A model
  that points to a file or an address outside itself is refused.
- **No compression VR room cannot decode.** These are refused, with the fix:
  - Draco mesh compression: re-export without it (Blender: glTF export, untick "Compression"; or run
    `gltf-transform cp in.glb out.glb`, which writes uncompressed geometry).
  - Meshopt compression: re-export without it (`gltf-transform cp in.glb out.glb`; or Blender's glTF export with no
    compression).
  - KTX2 (Basis) textures: re-export with PNG or JPEG textures (`gltf-transform png in.glb out.glb`, or Blender's glTF
    export with images as "JPEG" or "PNG").
- **Textures are PNG, JPEG or WebP.** WebP textures (`EXT_texture_webp`, e.g. `gltf-transform webp in.glb out.glb`)
  are smaller to download and are shown as they are.
- **Names matter.** The parts students point at, cut and take apart are the model's **nodes** (Blender's objects), by
  name. Animations are **clips** (Blender's actions), by name. Give them clear names before exporting.
- **An exhibit's origin** is the middle of its base, on the floor; its front faces +Z (towards the viewer).
- **Closed meshes cut cleanly.** A part that can be cut but is not closed (it has open edges) shows gaps when cut.
  That is a warning, not a refusal: close the mesh, or keep that part whole (`cut.keep`).

What loads well on phones and headsets is in section 9: advice, never a limit.

---

## 6. An exhibit's keys

Besides the keys of section 3, an exhibit has these. Only `model` and `size` are needed; each other key switches on
one of VR room's tools.

### 6.1 model and size

```json
"model": "models/pump.glb",
"size": [0.8, 1.2, 0.6]
```

- `model`: the exhibit's model, `models/<name>.glb`.
- `size`: its width, height and depth in metres, each 0.02 to 20. VR room uses it to place the exhibit, the places
  where a group stands round it, and its gauges.

### 6.2 layers: parts switched on and off together

```json
"layers": [
  {"id": "casing", "title": "layer_casing", "xray": true, "default": true},
  {"id": "moving", "title": "layer_moving", "xray": false, "default": true}
]
```

- At most 8 layers. `id`: lower-case letters, digits and dashes. `title`: a text key.
- `xray: true` lets students make that layer see-through. `default: false` starts it hidden.

### 6.3 parts: what students point at

```json
"parts": [
  {"node": "Piston", "title": "part_piston", "text": "part_piston_text", "layer": "moving"}
]
```

- At most 64 parts. `node`: a node of the model, by name, once. `title` and `text`: text keys (the part's card).
  `layer`: one of the layers' ids, or left out.
- Each part is also something a task can name ("Look at the outlet valve").

### 6.4 time: the model's animation

```json
"time": {
  "clips": ["Stroke"],
  "loop": 2.0,
  "unit": "unit_stroke",
  "speeds": [0.1, 0.25, 0.5, 1],
  "markers": [{"id": "intake", "t": 0.0, "title": "marker_intake"}, {"id": "delivery", "t": 1.0, "title": "marker_delivery"}]
}
```

- `clips`: clips of the model that play together. `loop`: the loop's length in seconds, 0.1 to 3600.
- `unit`: a text key saying what one loop is ("one stroke", "one heartbeat").
- `speeds`: 1 to 8 speeds students choose from, each above 0 and at most 16.
- `markers`: at most 20 named moments within the loop. Students jump to them, and reaching one is a task event.

### 6.5 cut: the cutaway

```json
"cut": {"planes": [{"axis": "z", "min": -0.2, "max": 0.2}], "keep": ["Piston"], "cap": "#c0392b"}
```

- `planes`: 1 to 3 planes, each along `"x"`, `"y"` or `"z"`, moving between `min` and `max` (metres, min below max,
  within the exhibit's size).
- `keep`: part nodes that are never cut (a shaft stays whole). `cap`: the colour of the cut faces, `#rrggbb`.

### 6.6 explode: taking it apart

```json
"explode": {"parts": {"Piston": {"dir": [0, 1, 0], "dist": 0.4}}, "order": "together"}
```

- For each part node that moves: `dir`, the direction it moves (not `[0, 0, 0]`), and `dist`, how far (metres).
- `order`: `"together"` (all at once) or `"staged"` (one after another).

### 6.7 readouts: gauges and values

A readout of the animation is a table of values over the loop's time:

```json
"readouts": [
  {"id": "pressure", "title": "readout_pressure", "unit": "kPa", "source": "clip",
   "table": [[0, 100], [0.5, 66], [1.0, 240], [1.5, 252], [2.0, 100]], "show": ["gauge", "graph", "card"]}
]
```

- Any number of readouts. `unit`: plain text.
- `table`: 2 or more rows `[seconds, value]`, the seconds rising from 0 to the loop's end. VR room reads between the
  rows in a straight line. A clip readout needs the exhibit's `time`.
- `show`: `"gauge"` (a dial beside the exhibit), `"graph"` (the value over the loop, on the gauge) and/or `"card"`
  (a line of the exhibit's panel).
- Reading a readout is a task event ("Read the pressure at delivery"), and its value can be asked in a question.

A readout of a simulation is in 6.9.

### 6.8 inside: going inside at walking scale

```json
"inside": {
  "model": "models/inside.glb", "walk": "models/inside-walk.glb", "scale": 60,
  "entry": {"position": [0, 0, 13], "yaw": 0},
  "rides": [{"id": "along", "title": "ride_along", "path": [[0, 0.2, 12], [0, 1.0, 6], [0, 0.2, -12]], "speed": 1.5}],
  "still": {"position": [0, 0, -13.5], "yaw": 180}
}
```

- `model` and `walk`: the inside's own model and its walk mesh (where people can walk), other models of the package.
- `scale`: how many times bigger the inside is shown, 1 or more. `entry`: where one arrives, `{position, yaw}` in
  degrees, inside the inside's model.
- `rides`: rides along fixed paths, as many as you like, each 2 or more points `[x, y, z]` and a `speed` of 0.1 to 5
  metres a second (slow is kinder). A ride can be left at any moment.
- `still`: a seat with no motion, for students who prefer to watch without moving.

### 6.9 sim: a simulation

A simulation is behaviour no model can carry, such as a gas of bouncing particles. The behaviour is a **simulation
module**, a plugin a site administrator installs. Your package names the module and sets its limits. VR room comes
with one module, **Particles in a box** (`particles`): an ideal gas behind a piston.

```json
"requires": {"sim": {"particles": "1"}},
"sim": {
  "module": "particles",
  "version": 1,
  "box": {"centre": [0, 0.38, 0], "size": [0.596, 0.336, 0.336]},
  "params": {
    "particles": {"min": 50, "max": 300, "default": 150},
    "temperature": {"min": 150, "max": 600, "default": 300},
    "volume": {"min": 0.4, "max": 1, "default": 1}
  }
},
"readouts": [
  {"id": "pressure", "title": "readout_pressure", "unit": "kPa", "source": "sim", "output": "pressure",
   "range": [0, 1000], "show": ["gauge", "card"]}
]
```

- `module`: the module's name. `version`: its major version (1 for `particles`).
- `box`: where the simulation draws, in the exhibit's own frame (metres), within its `size`. For `particles` it is the
  inside of the gas container; the piston moves along its width.
- `params`: limits for each of the module's settings, within the module's own. Students get a slider for each. For
  `particles`:

  | Setting | Unit | The module's range | Starts at |
  |---|---|---|---|
  | `particles` (number of particles) | | 20 to 400 | 150 |
  | `temperature` | K | 100 to 1000 | 300 |
  | `volume` (where the piston is) | L | 0.3 to 1 | 1 |

  Leave a setting out to use the module's range.
- **Readouts of a simulation:** `"source": "sim"`, the module's `output` (`particles` has `pressure` in kPa and
  `meanspeed` in m/s), and `range`, the lowest and highest value its gauge's dial shows. Shown as `"gauge"` and/or
  `"card"`, not `"graph"`.
- **Without the module on a site,** the package is still taken, with a warning. The exhibit shows without its
  simulation and says it "needs the simulation module", and the room editor will not place it until an administrator
  installs the module.
- Say in `FACTS.md` how the readouts are made. For `particles`, the pressure is counted from the particles hitting the
  piston, scaled so that on average it reads the ideal gas law; the mean speed is measured from the particles.

---

## 7. A room's keys

A room package has `"kind": "room"`, the model `room.glb` at the top of the zip, and a `"room"` object. That object
holds the same keys a room of a VR room room pack has in its manifest. A room package and a built-in room are the
same thing to VR room.

The quickest way to see a real one: on a site, a VR room administrator can export any built-in room as a package with
`php mod/vrroom/cli/export_room_package.php --room=vrroom/cafe-bar --out=cafe-bar.vrpack`. Its `package.json` shows
every key in use. The main ones:

```json
"room": {
  "start": {"position": [-1.4, 0, 3.6], "yaw": -40},
  "bounds": {"min": [-7, 0, -5], "max": [7, 5.6, 10]},
  "anchors": [{"position": [-0.6, 0, -4.95], "yaw": 0, "name": "north_wall"}],
  "walk": "walk.glb",
  "seats": [{"name": "bar_stools_1", "position": [3.15, 0.78, -2.65], "yaw": 90, "approach": [2.796, 0, -3.004]}]
}
```

| Key | What it is |
|---|---|
| `start` | Where a visitor arrives, `{position, yaw}` (degrees), inside `bounds` |
| `bounds` | The room's box, `{min, max}` in metres |
| `anchors` | Places along the walls where stations, pictures and screens can go, each `{position, yaw, name}`; as many as you like, or none (a template places as many stations as the room has anchors) |
| `walk`, `walkclear` | The walk mesh (where people can walk), and how far from walls they keep |
| `levels` | Floors of a room with stairs |
| `seats` | Places people can sit, each with where they step up to it (`approach`) |
| `audience` | `true` for audience seating (a lecture hall, a theatre): people seated there never do what an audience shouldn't, such as checking a phone; a seat's own `audience` overrides the room's |
| `slots` | Places for pictures; `lecterns`, `slides` and `stages` for presentations |
| `roleplay` | Places for role-play roles |
| `creatures`, `floor` | Where creatures (the room's cat) can go |
| `props` | Models a thing in the room can be, each `{name, file, size}` (`models/<name>.glb`, at most 200 KB) |
| `figures` | People of another kind: models the room's characters can look like (section 7.1) |
| `view`, `sky`, `lights`, `lightmap`, `env` | How the room is lit and what is outside it |
| `movement` | `"fly"`: one only flies in this room, as in space; it has no floor. The activity's setting does not change that |
| `keepout` | Balls that somebody who flies is kept out of, such as a planet: `[{position, radius}]`, `radius` up to 100 m |
| `flight` | How one flies in this room: `{speed, allow, ceiling, start}`, each optional. `speed` is metres per second, 1 to 100 (5 if left out; in a wide outdoor room 25 to 40 is good); Shift, or the thumbstick pressed in, makes it half as fast again. Above 5 the speed grows softly, and in a headset the edge of the view goes dark meanwhile. `allow` is `false` where nobody may fly; where the activity allows no flying, `true` does not change that. `ceiling`: `"bounds"` lets somebody who flies through walls go from 5 m under `bounds` to 50 m over it; if left out, from -5 m to 100 m whatever the room. `start` puts a visitor in the air on arriving: `"view"` at the `position` of the room's `view`, looking at its `look`, or a number, that many metres (1 to 1000) over the start point. Where they may not fly they start on the ground, so give the room a start point there too. A `start` point other than the room's first is always on the ground |
| `disc` | A sun or moon that the room's fog leaves out: `{yaw, height, size, color, soft}`, each optional. `yaw` is its direction in degrees as a start point's, `height` how many degrees above the horizon it stands (-10 to 90), `size` how many degrees wide it is (0.5 to 60), `soft` how much of it fades towards the edge (0 to 1). What stands in front of it covers it; where the fog has the colour of the sky, only as much as the fog lets it be seen, and the disc ends at the horizon. If the room has a sky dome, name that object `sky`: the disc is drawn just in front of it. The room editor can change it or leave it out |
| `ambient` | A sound heard all round the room, over and over: `{src, gain, credit}`. `src` is an `.mp3` or `.ogg` file beside `room.glb` (`.mp3` plays everywhere), `gain` how loud it is (0 to 1; 0.35 if left out), `credit` who made it and under what terms, which is needed and shown with the room's credits. It starts at the visitor's first click or key, goes quiet with the room's sound button, and drops while somebody speaks. Over 5 MB the checker warns |
| `thunder` | The thunder of a room's `storm` (below), once after each flash: `{src, gain, credit}`, as `ambient`. Use a recording of far thunder; without one the lightning is silent |
| `weathers` | What the room looks like in a weather the activity or a rule turns it to: `[{name, sky, light, fog, tint, dim, particles}]`. `name` is `rain`, `snow`, `autumn`, `winter`, `spring`, `summer`, `storm`, `mist`, `sand` or `ash`; `sky` and `light` are colours, `fog` is `{color, near, far}`, `tint` is `{material: colour}` or `{material: {color, mix}}`, `dim` is how much of the light is left (0.3 to 1). `particles` is where it falls or blows: `{area: {center, size}, follow, keepout}`, in metres; with `follow` the area goes with the visitor, and `keepout` is up to 8 dry boxes `{min, max}`. A `storm` has soft lightning far off, a slow swell of light every 7 to 13 seconds. For somebody who asks for less movement nothing falls or flashes; the light, the sky and the fog stay |

- **Texts:** the names of places, levels and seat labels are text keys, in your language file like any other.
- **Size and counts:** no limit on the size of `room.glb`, `walk.glb`, `floor.glb` or an environment picture, nor on
  how many levels, links, stairs, slots, stages or role-play places a room has, nor on a stair's width. Two counts
  stay, because the live connection between people's browsers carries them in a fixed range: at most 400 seats and 6
  creatures. A station's zone (`zonesize`) is 1.5 to 3 m, the range the templates lay stations out in. See section 9
  for what loads well on phones.
- **Fog:** where a room's fog has the colour of its sky (one plain colour), a model that lies wholly behind the end of
  the fog is not drawn. In a wide outdoor room, cut the ground and the trees into pieces of 20 to 30 m, so that whole
  pieces can be left out: one piece that reaches across the room is drawn from everywhere. The fog hides the sky too; a sun
  or moon to be seen through it is the key `disc`.
- **Check against a working room:** the checker runs the same checks as a site does on a built-in room, and names the
  key and the problem.

### 7.1 figures: people of another kind

A character is a human avatar unless the room brings something else: a fox with a satchel, a pile of stones, a bird on
long legs. List them in `"room"`:

```json
"figures": [
  {"name": "barker", "file": "models/barker.glb", "eye": 1.1, "height": 1.34},
  {"name": "wadewell", "file": "models/wadewell.glb", "eye": 1.95, "height": 2.2, "seat": 0.8}
]
```

A teacher then chooses the figure in the room editor, under Characters. In a scene file it is
`"look": {"figure": "barker"}`; a `costume` or `avatar` beside it is what the person wears if the figure can't be shown.

| Key | What it is |
|---|---|
| `name` | Lower-case letters, digits, `-` and `_`; the editor shows `stone_folk` as "Stone folk" |
| `file` | `models/<name>.glb`, at most 600 KB |
| `eye` | How high its eyes are above its feet, in metres (0.2 to 4.5): visitors and other characters look there |
| `height` | How high its top is, ears and hat included (at most 5): the name and the speech bubble go above it |
| `seat` | Only if it can sit: how high its eyes are above a seat. A figure without it stands beside the seat |
| `rests` | Further animations somebody can stand in, such as `["hold"]` for both arms up at a beam. In the room editor: "Stands". In a scene file: `"look": {"figure": "barker", "rest": "hold"}`. They stay in it while they talk and greet; they still walk with `walk` |

The model:

- **One skinned mesh**, one material, no more than about 7,000 triangles. Colours on the corners (`COLOR_0`) need no
  picture. A room with ten of them still runs on a phone.
- **Pictures**, if you like: 512 × 512 is enough for a person, one for the colours and at most one for the relief. The colours on
  the corners tint the picture, so leave them white where the picture shows, and let every painted patch run on for about 8 pixels
  past its edge. The room keeps the pictures of the last eight figures it has shown.
- **A lighter mesh for afar**, if you like: a second node named `far` beside the first, with the same skin and the same material,
  whose primitive names the same accessors (positions, normals, colours, joints, weights) and has only `indices` of its own, about
  3,000 triangles. VR room draws it instead of the full one from about 7 times the figure's height away, and the full one again
  from 6 times; movements, mouth and eyes run on. Ears, horns and hands must still be there at that distance. Needs this version of
  VR room or a later one: an earlier one draws both.
- It looks towards **+z**, stands with its feet at y = 0, in metres.
- A bone named **`head`**, and the animations **`rest`** and **`walk`** (on the spot). The checker refuses a figure without
  them.
- If it has them, these are used too: the animations `talk`, `hello` (a greeting, also for waving) and `sit`; the bones `jaw`
  (opens while it speaks, by turning about x), `eyel` and `eyer` (blink, by getting flatter in y).
- The glTF scene's `extras` may say more: `{"vrroom": {"pace": 0.9, "jaw": 0.4, "seat": 0.45, "follow": [["tail1", "tail2"]]}}`.
  `pace` is how fast `walk` goes in metres a second; a person of that look goes a round at it (0.3 to 1.6),
  `jaw` how far the jaw opens in radians, `seat` how high the seat is in the
  animation `sit`, and `follow` lists chains of bones that swing a little late, such as a tail or ears.

A click anywhere on it is one on that person, however wide it is: VR room measures the model in `rest` (and in `sit`), in slices
0.2 m high. When a visitor talks to somebody whose face is above the picture, the view looks up to it and comes back after
the talk, unless they have tilted the view themselves; with less movement it is there at once, without a turn. Who walks up to
somebody tall to talk stops further off.

VR room turns the head to whoever it talks to, blinks, moves the jaw with the voice and walks it along its round. Where a
visitor asks for less movement, it only turns its head, opens its mouth while it speaks, and takes its steps when it walks. It can't point with an arm,
dance or wear clothes. If the file can't be loaded, an ordinary avatar stands there, and the editor says so.

**Children, and others who are not as tall as a grown-up.** `"look": {"costume": "showaschool", "size": 0.7}` makes a person or a
figure that many times as tall: 0.5 to 1.25; left out, they are as tall as ever. A grown-up's eyes are 1.6 m above the floor, so
0.7 puts them at 1.12 m. In the room editor: "Size (%)". Eyes, name, speech bubble, what a click meets and how they sit go
with it; the name is as large as everybody's. The build stays a grown-up's, made smaller.

---

### 7.2 tour: a guide who shows visitors round

A character with a conversation (`dialogue`) can give a tour. Each stop is one of the character's own lines:

```json
"tour": {
  "along": "stay",
  "pace": "run",
  "begins": "arrival",
  "after": "stay",
  "stops": [{"line": "hall"}, {"line": "library", "at": [4, 0, -2.5]}]
}
```

| Key | Values | Meaning |
|---|---|---|
| `along` | `own`, `taken`, `stay` | Visitors walk by themselves, are taken along, or must stay with the guide. |
| `pace` | `walk`, `run` | How fast a guide goes who takes visitors along. Without it: `walk`. |
| `begins` | `arrival` | The guide opens the conversation when the visitor comes in. With `stay` the visitor answers before walking off. Leave it out for a guide who waits to be spoken to. |
| `after` | `stay` | After the last stop the guide stays there and can be talked to. Where they lead a visitor (`lead`), they stay too. Leave it out for a guide who goes home. |
| `stops` | 1 to 12 | The stops in order. `at` is where the guide stands; without it, near what the line points at. |
| `ways` | 2 to 4 | Instead of `stops`: several tours, each `{"stops": [...]}`. |

The first reply of a stop leads to the next stop, with at most 3 other lines between them. The first reply of the last stop ends the
conversation. The tour starts with a reply that leads to the first stop.

With `ways`, the reply chooses the tour. This guide asks for the language first:

```json
"dialogue": {"start": "hello", "lines": {
  "hello": {"text": "English or Japanese?", "replies": [
    {"text": "English", "next": "en-hall"}, {"text": "日本語", "next": "ja-hall"}]},
  "en-hall": {"text": "This is the hall.", "replies": [{"text": "Thank you", "end": "Tour_done"}]},
  "ja-hall": {"text": "ここがホールです。", "replies": [{"text": "ありがとう", "end": "Tour_done"}]}
}},
"tour": {"along": "stay", "ways": [{"stops": [{"line": "en-hall"}]}, {"stops": [{"line": "ja-hall"}]}]}
```

A line belongs to one way only. Ways may share an ending, so that one task counts for all of them. A conversation has at most 30 lines.
A tour with `begins` starts again on each visit to the room until its ending is reached. In a live room and in the list view it does
not begin by itself. In a headset the guide asks the first question, and the rest is a conversation without the walk.

A guide who stays (`after`) is at their own place again when the visitor comes back into the room. In a live room they always go home.
When a visitor leaves the tour or the way between two places, the guide goes back to where they stood before.

## 8. Worked examples

These three packages come with VR room in `tests/fixtures/`, made by short scripts. Unzip them to see every file.

### 8.1 The test pump (`test-pump-0.3.0.vrpack`): parts, time, cutaway, explode, readouts

A single-cylinder pump, 0.8 × 1.2 × 0.6 m.
- **Parts and layers:** four parts (Cylinder, Piston, InletValve, OutletValve) in two layers; the casing can go
  see-through.
- **Time:** one clip, Stroke, of 2 seconds, with the moments Intake and Delivery.
- **Cutaway:** a plane along z; the piston is never cut.
- **Explode:** all four parts move apart together.
- **Readouts:** one, the pressure in the cylinder: a table over the stroke, 66 kPa at its lowest and 252 kPa at its
  highest, shown as a gauge with its graph.

Its whole `package.json` is the example in sections 3 and 6.

### 8.2 The test vessel (`test-vessel-0.1.1.vrpack`): going inside

A glass tube with cells in it, 0.7 × 0.5 × 0.4 m. Its `inside` (section 6.8) is the same tube 60 times bigger, 30 m
long and 6 m across. Visitors can walk among the cells, take one ride along it, or watch from a still seat at the far
end.

### 8.3 The test gas (`test-gas-0.1.0.vrpack`): a simulation

A box of gas behind a piston on a stand, 0.8 × 0.6 × 0.45 m. The model is only the box's frame and the stand; the
module `particles` draws the gas and the piston inside `sim.box` (section 6.9). Its fact sheet says what to expect:

| Particles | Temperature | Volume | Pressure |
|---|---|---|---|
| 150 | 300 K | 1 L | 100 kPa |
| 150 | 300 K | 0.5 L | 200 kPa |
| 150 | 600 K | 1 L | 200 kPa |
| 300 | 300 K | 1 L | 200 kPa |
| 300 | 600 K | 0.4 L | 1000 kPa |

---

## 9. What loads well on phones and headsets

None of this is a limit: a package of any size is accepted. It is advice. A room meant for phones on school Wi-Fi
should stay small so it loads in seconds (the built-in rooms' models are 2 to 11 MB), and a room for stand-alone
headsets should stay under these so it draws smoothly with the other people's avatars on top. The checker and an
upload say so, as a warning, when a model is past one of them:

| What | Loads well up to |
|---|---|
| Triangles in one model | 1,500,000 |
| Draw calls (meshes × materials) | 600 |
| Nodes | 5,000 |
| A texture's side | 4096 pixels (past it, some devices show the picture scaled down or not at all) |
| All textures, decoded | 256 MB |

How large a file may be uploaded is the site's own setting (Site administration > Security > Site security settings >
Maximum uploaded file size, and the course's), within the web server's PHP upload limits.

What a package must still be, for safety and so VR room can read it:
- no file packed more than 100 times smaller than it is (that is how zip bombs are made);
- a model's JSON part (its scene description, not its geometry or pictures) at most 128 MB, because the server reads
  it whole;
- an exhibit has at most 8 layers, 64 parts and 20 time markers, and a loop of at most an hour: the live connection
  carries these in a fixed range.

On a model over 64 MB the server does not count a cut part's open edges (it would read the whole model into memory);
the upload says so, and the part may show gaps when cut.

---

## 10. Licences and credits

- **Licence:** a package carries whatever licence you, its maker, choose, or none yet. Write it in `licence` as an id
  or in your own words (up to 100 characters of plain text), and put its terms in the file `LICENSE`. If you do not
  want to choose a licence now, leave `licence` out (or empty): the package is accepted, needs no `LICENSE` file and
  works like any other. On a Moodle site the package is held under one of the site's own licences (Site
  administration > Licence > Licence manager), chosen by whoever uploads it. The default, "As the package states",
  picks the site licence your `licence` names: `CC0-1.0` (Public domain), `All-rights-reserved`, `CC-BY-4.0`,
  `CC-BY-SA-4.0`, `CC-BY-NC-4.0`, `CC-BY-ND-4.0`, `CC-BY-NC-SA-4.0` or `CC-BY-NC-ND-4.0`. Any other licence, or none,
  is held under the site's default (normally "Licence not specified"), and your own words are shown beside it exactly
  as you wrote them. VR room never changes what your package says.
- **Only use what you may.** If your model uses someone else's model, texture or picture, its licence must allow
  yours, and they go in `credits`.
- **Credits:** optional. List whoever made it, with what they did: `{"name": "Ana Silva", "role": "model"}`.
  Teachers see the credits.
- **Source:** optional. Where the package comes from, such as the address where its files are kept, so people can
  tell you about a problem (an issues page is ideal).
- **Review:** if a teacher or scientist checked the facts, say so in `review`: `{"by": "…", "date": "2026-11-29",
  "scope": "the valves and the pressure values"}`. Unreviewed packages are shown as such.

---

## 11. Check your package

VR room has a checker that runs on your own computer, with no Moodle site: `tools/vrpack-check.php` in VR room's
source repository. It runs VR room's own package reader, so it gives exactly the refusals and warnings an upload gives.
It is not in the plugin package that sites install (nor in the repository's "Download ZIP"), so get it with git:

```
git clone https://github.com/adamjenkins/moodle-mod_vrroom.git
php moodle-mod_vrroom/tools/vrpack-check.php my-pump-1.0.0.vrpack
```

Check out the tag of the VR room version your site runs (for example `git -C moodle-mod_vrroom checkout v0.2.5`), so the checker gives that
version's answers.

If all is well:

```
my-pump-1.0.0.vrpack: can be uploaded
```

If not, every problem, with the file and the key it is about:

```
my-pump-1.0.0.vrpack: would be refused
  REFUSED  package.json parts[0].node: must name a node of the model, once (the model has: Cylinder, Piston, ...)
  REFUSED  lang/en.json title: contains HTML (or something that looks like it); texts are shown as plain text, so ...
  WARNING  models/pump.glb Cylinder: is not closed (12 open edges): cut, it shows gaps. ...
```

- **Several packages:** name them all.
- **For a script:** `--json` prints the result as JSON.
- **Exit codes:** 0 when every package can be uploaded, 1 when one would be refused, 2 for wrong use.
- **Needs:** PHP 8.2 or later with the `zip` and `mbstring` extensions.
- **Differences from a site:**
  - A site may limit how large a file may be uploaded (its own Moodle setting); the checker does not.
  - It knows the simulation modules in your copy of VR room, as on a site that installed all of them.

---

## 12. Upload, use and download

- **Into an activity** (a teacher who may upload room files):
  - In the activity's settings, choose "Upload a room file (.vrpack)" in the list where the room is chosen.
  - Or, in the room editor: for a room, Surroundings; for an exhibit, Add > Exhibit, then "Upload an exhibit file
    (.vrpack)".
  - A refused package lists what to fix, as the checker does.
- **Into the site's room library** (an administrator): Site administration > Plugins > Activity modules > VR room >
  Room library, then upload. Every teacher on the site can then choose it.
- **Placing an exhibit:** in the room editor, Add > Exhibit, then pick it. Its panel there sets which tools students
  get and how it opens (paused, cut, apart, the moment it starts at).
- **Download:** the site's room library has a Download button for each package. An activity's settings list "Room
  files of this activity" with Download links, and the room editor has one under the chosen exhibit. Download gives
  the file exactly as it was uploaded.
- **A new version:** upload it again with a higher `version`. An activity keeps its own copy of each package it uses
  (a room or exhibit from the library is copied into the activity when it is placed), so a new version in the
  library does not change the activities that already use the old one.

## 13. World files: several linked rooms with their tasks

A world file is a `.vrpack` like a room package, with `"kind": "world"` in its `package.json`. It holds a whole
activity's world, much as a Moodle course backup holds a course:

- `world.json`: the start room, the rooms (an id and a title each) and the links between them (from a place in one
  room to a start point in another, with a label). Each link becomes a door (a portal) in the room it leaves.
- `rooms/<id>/`: each room's surroundings, laid out exactly as a room package (section 7).
- `scenes/<id>.json`: what stands in each room: stations, objects, physical things, plates and doors, people.
- `graph.json`: the activity's tasks and rules. An activity shows at most 8 meters. A meter with `"common": "same"` or
  `"common": "sum"` is one with the meter of the same id of an activity the world is added to, when that says the same:
  `same` for a level with one range (both need the same `min` and `max`), `sum` for points that add up (the highest
  values are added; no thresholds, and no rule that sets it). Without `common` each world has its own meter.
  A rule has `id`, `on` (its trigger), `actions`, `once` (left out: only the first time) and `when`, a condition as in the
  conversations: `{"objective": "o1"}`, `{"object": "bell"}`, `{"ending": "guard-Yes"}`, `{"has": "key"}`,
  `{"time": "noon", "is": "after"}`, `{"round": 2, "is": "from"}`, `{"shuffle": "chase", "card": "well", "is": "next"}` (below), joined with `not`, `all` and `any`. It is asked at the
  moment of the trigger: a rule whose
  condition does not hold then does nothing, does not run later by itself, and has not used up its `once`. A task that the
  same moment completes counts as done. All rules of one trigger see the same moment, before any of them has run. In a live
  room, a rule that changes a meter of the whole room counts for the others only with a condition on the time alone. Any other
  key does nothing, and the check says so.
  These keys of the graph, a rule or a thing say how the tasks and rules go; without them everything is as it always was:
  - `hidden` lists what is not there at the start, until a rule has `show` for it: things, people, zones, tasks and meters, by id.
    `hide` takes them away again. A hidden zone is no station: it cannot be opened, entered or delivered into, the list view does
    not name it, and the things that stand in it are away with it. A hidden meter runs on without a bar.
  - `{"do": "hide", "target": "o7", "withdraw": true}` takes an optional task that is still open back whole: its points no longer
    count towards the full marks. `show` brings it and its points back. Without `withdraw` it is only out of the list.
  - `"rules_while_locked": true` in the graph: a touch of something whose task is still locked still does nothing for that task,
    but rules on that touch run. When one runs, "locked" is not said.
  - `"quiet_take": true` in the graph: nothing is said when a rule takes an item back.
  - `"every_grip": true` in a thing's `physics`: rules hear each time it is picked up in the room, not the first time only.
    In the room editor "Rules hear every pick-up". Give the rule `"once": false`.
- **The end of a conversation.** A reply that ends one has `end`, a name that tasks and rules ask for and no student sees. With
  a `title` beside it (at most 120 characters) the list view says it: "The conversation has ended: You told her everything".
- **Last words.** When one rule has a `say` and `end_attempt`, the words come first and the attempt ends after them.
- **In the list view** "Open station" and a thing's button tell the rules at each press, the closing one too, when a rule names
  the station or the thing by its id. What people call out closes by itself once there was time to read it.
- `files/` and `exhibits/`: the models, pictures, sounds, 360° photos and exhibits the rooms use.

**Checkpoints in a random order.** `shuffles` in `graph.json` is a list of at most 8 random orders. Each has cards, and a card holds
everything that belongs to one checkpoint, so that all of it follows the order. In the room editor it is "Random orders", under the tasks and rules.

```json
"shuffles": [{
  "id": "chase", "name": "The chase", "take": 4, "last": "roof", "clears": true,
  "cards": [
    {"id": "well", "task": "to-well", "shows": ["z-well", "cat-well"],
     "things": {"caller": "anna", "spot": "s-well"}, "words": {"clue": "She ran down to the well!"}},
    {"id": "roof", "task": "to-roof", "shows": ["z-roof", "cat-roof"],
     "things": {"caller": "ben", "spot": "s-roof"}, "words": {"clue": "Up there, on the roof!"}}
  ]}],
"rules": [
  {"id": "r-first", "on": {"on": "start"}, "actions": [{"do": "say", "text": "{card:chase.next.clue}"}]},
  {"id": "r-next", "on": {"on": "card_done", "shuffle": "chase"},
   "actions": [{"do": "say", "text": "{card:chase.next.clue}", "character": "{card:chase.here.caller}"}]},
  {"id": "r-end", "on": {"on": "card_done", "shuffle": "chase", "place": "last"}, "actions": [{"do": "show", "target": "milk"}]}
]
```

| Key | What it is |
|---|---|
| `cards` | 1 to 24. A card has an `id` and, as it needs them, a `task` (one card each, never a `sequence` or a step of one), `shows`, `things` and `words` |
| `shows` | Things, people, zones and blocks that are there only from this card's turn on. No `hidden` and no rule is needed for them |
| `things`, `words` | At most 12 names of your own (a-z, 0-9 and _): an id or a number in `things`, a text of at most 500 characters in `words` |
| `take` | How many of the cards come in a round; without it all of them. The points then belong to the places, so all these tasks need the same `points` and must all be required or all optional |
| `first`, `last` | A card that always comes first, or last |
| `reveal` | `next` (usual): a card's task and what it shows come when the one before is done. `all`: all at once, done in any order |
| `clears` | `true`: what came with a card goes again as soon as the one after it is done |
| `same` | `true`: everybody who starts the activity on one day has the same orders, for a race against each other in a live room. Without it each visit has its own |

A new order is drawn for every visit and every time the room starts again, and it is never the one just played. The server draws it:
a reload, another device, the list view and the reports show the same, and the page cannot choose. The teacher's preview draws a new one at each opening and restart.

`{card:chase.next.clue}` stands for what the next card has under that name. In the middle can be `next`, `here` (the card done last) or a
place in the order (`1`, `2` ...). `{card:chase.done}` and `{card:chase.all}` are how many are done and how many come. It works in every text of a
room, conversations and screens too, and in any part of an action. An action that asks for a card that is not there, such as the clue after the
last one, is not done.

When the way depends on both ends ("from the well go up the steps"), give each card one text for each place it can be reached from,
`from_well`, `from_roof`, and let the person at the well say `{card:chase.next.from_well}`.

`card_done` is the trigger: for every card, or with `card` for one, or with `place` for the nth or the `last`. Without `card` and `place` the
rule runs every time (`once` left out). Conditions ask `{"shuffle": "chase", "card": "well", "is": "next"}` with `drawn`, `next`, `here` or `done`,
`{"shuffle": "chase", "card": "well", "place": 1}`, or `{"shuffle": "chase", "is": "over"}`. So a story without a race can use a draw as well:
`"take": 1, "reveal": "all"` picks one of several events, and a person says what fits when that card is `drawn`.

For a race add a meter that runs down and a rule that starts the room again when it is empty. A line of a rule that has a card in it is shown but
not read aloud by the AI Characters plugin; for a spoken clue write one rule for each card, with `when` that card is `next`.

**A ride along a line** (a boat, a cart, a whale, a lift) is a thing of the scene: `"kind": "model"` with a `line`. It carries
one visitor from stop to stop; one gets on and off at the stops only. In the room editor it is "Carries visitors along a line".

```json
{"id": "boat", "kind": "model", "file": "assets:7", "position": [0, 0, 0],
 "line": {"points": [[0, 0, 0], [4, 0.4, -10], [6, 0.2, -30]],
          "stops": [{"id": "pier", "at": 0, "name": "Pier", "off": [0, 0, 2], "gate": "pier-bar"},
                    {"id": "island", "at": 2, "name": "Island", "off": [8, 0.2, -31], "gate": "island-bar"}],
          "speed": 2, "goes": "back", "starts": "on", "seat": [0, 1.2, 0], "faces": true}}
```

| Key | What it is |
|---|---|
| `points` | 2 to 64 places in the room, in metres. The thing starts at the first one, whatever its `position` says |
| `stops` | At most 12: `id` (at most 20 letters a-z, digits and dashes), `at` (which point, from 0), `name`, `off` (where one stands after getting off), `gate`. The ends of a line, and the start of a loop, are stops even when none is written there, but then no task can name them |
| `gate` | A thing or prop of the room that is there while the ride is away and gone while it stands at the stop: a barrier, so that nobody walks into the water. The room editor makes one with each stop |
| `speed`, `speeds` | 0.1 to 5 metres a second; `speeds` has one for each point (`null`: as `speed`). In a headset, and by a timetable, never more than 2 |
| `goes` | `back` (there and back), `round` (a loop) or `once` |
| `starts` | `on` (when somebody gets on), `rule` (the action `ride` with `object` and `stop`) or `always` (by a timetable, 5 seconds at each stop; not with `once`) |
| `seat` | The rider's eyes, from the thing's place. Below 1.4 m the others of a live room see them sitting, 0.8 m under their eyes and with their feet no lower than the thing's place; from 1.4 m on standing, as in a lift |
| `faces` | `false`: it keeps its own facing, as a lift does |

The edge of the view is dark while one is carried. Whoever has asked their device for less movement goes from stop to stop in a
short fade, and may choose "Ride along" before it sets off.

In a live room everybody rides for themselves: the boat stands at the pier for whoever is there, while somebody else is out in
theirs. The others see them in a boat all the same. Two who ride at the same place are seen beside each other. One that goes by
a timetable is one and the same for everybody.

In a room with a ride a visitor is 0.4 m wide before its props and its rides, so nobody slips past the end of a barrier: leave
less than 0.4 m between a barrier and the wall, and more than 0.5 m where people are to get through.

Tasks and rules name a stop as `<thing>-at-<stop>` (arrived there, riding) and `<thing>-left-<stop>` (set off from there,
riding): an `interact` task with the target `boat-at-island` is "Take the boat to the island". A thing with a `line` has no
`physics`.

**A thing that hands work.** A lever, a line to pull, a drawer, a pipe that is kept turning, a ring that gives a jar its belly:
a model or a thing to pick up with a `handle`. It stays where it stands; it, or one part of it, moves under the hand. In the room
editor it is "Moved by hand where it stands".

```json
{"id": "lever", "kind": "model", "file": "assets:9", "position": [2, 0, -1],
 "handle": {"kind": "turn", "axis": "x", "part": "Arm", "from": 0, "to": 70,
            "stops": [{"id": "up", "name": "Push the lever up", "at": 0},
                      {"id": "down", "name": "Pull the lever down", "at": 70}]}}
{"id": "pipe", "kind": "model", "file": "assets:10", "position": [0, 1, -1],
 "handle": {"kind": "turn", "axis": "z", "round": true, "runs": 8, "name": "Turn the pipe"}}
```

| Key | What it is |
|---|---|
| `kind` | `turn` about the axis, `slide` along it, or `ring`: drawn out from the axis or pressed in, wherever one takes it |
| `axis` | `x`, `y` or `z`, of the part when there is one, else of the thing |
| `part` | The part of the model that moves, by its name; without it all of the thing |
| `hinge` | `[x, y, z]` from the origin of the part (or the thing) to the axis, when it does not go through that origin |
| `from`, `to` | The two ends: degrees (at most 3600 either way, so three times round is 0 to 1080), metres (at most 2) or, for a ring, its radius in metres (0.02 to 2) |
| `start` | Where it stands at first; without it at `from`. The model is drawn as it stands there |
| `stops` | 1 to 8: `id` (at most 20 letters a-z, digits and dashes), `name`, `at`. Let go, it settles on the nearest |
| `spring` | `true`: let go, it goes back to where it stood at first |
| `round`, `runs`, `name` | No ends and no stops: 30 degrees by hand or one click set it going, and it turns by itself for `runs` seconds (2 to 60, usually 6) after the last push. `name` is what its button says |
| `moves` | At most 4 other things that change with it: `object`, `from` and `to` at the two ends. With `morph` it is that shape key of the model (-2 to 2), without it the thing's size (0.01 to 20, one number or three) |

Name a stop as what one does: the name is a button on the screen and in the list view, so everything a hand does can be done with a
key, a finger or one click as well. A click, Enter or the trigger takes the thing to its next stop, and it stays there, also with
`spring`: so somebody with one hand can pull one line and then the other. In a headset each hand can hold a handle of its own.

Tasks and rules name a stop as `<thing>-at-<stop>` (each time it is passed or reached), a thing that is kept turning as
`<thing>-turning` and `<thing>-stopped`. "Both lines at once" is a meter: +1 at `left-at-pulled`, -1 at `left-at-slack`, the same
for the right one, and a threshold at 2. Half a pull that is let go says nothing.

A handle whose task is still locked does not move and says why. One that is hidden and shown again stands as at first: that is how
a rule puts it back. In a live room everybody has their own. A thing with a `handle` has no `physics` and no `line`.

**A thing carried with care.** `held` says how a thing is carried that `physics` lets one pick up, and what the hand can do with it.
In the room editor it is "In the hand".

```json
{"id": "tray", "kind": "grabbable", "file": "assets:11", "position": [0, 1, -1], "physics": {"mass": 1, "calm": true},
 "held": {"level": {"tilted": 20, "spilt": 40}, "fast": 0.9, "names": {"hasty": "Hurry with the tray"}}}
{"id": "cross", "kind": "grabbable", "file": "assets:12", "position": [1, 1, -1], "physics": {"mass": 1},
 "held": {"tips": [{"way": "away", "name": "Nod"}, {"way": "turned", "name": "Shake his head"}]}}
{"id": "jar", "kind": "model", "file": "assets:13", "position": [2, 1, -1],
 "held": {"shield": {"left": "Hand to its left", "right": "Hand to its right"}}}
{"id": "crab", "kind": "model", "file": "assets:14", "with": "tray", "position": [0.1, 0.03, 0], "button": "Catch the crab"}
```

| Key | What it is | Tasks and rules hear |
|---|---|---|
| `level` | `true`, or from how many degrees it is `tilted` (5 to 60, usually 20) and `spilt` (10 to 100, usually 40) | `<thing>-tilted`, `<thing>-spilt`, `<thing>-level` when it is level again or has been let go |
| `fast` | How fast a hand may go, in metres a second (0.3 to 3). A hand that puts a cup down does about 0.5; 0.9 is a hand that hurries | `<thing>-hasty`, every two seconds at most |
| `tips` | Up to seven movements of the hand, each `way` once, with the `name` of its button: `away`, `back`, `left`, `right`, `turned`, `raised`, `lowered` | `<thing>-tipped-<way>` |
| `shield` | A free hand kept beside it: `left`, `right` or both, each with the name of its button. Also for a thing without `physics` | `<thing>-shield-left`, `<thing>-shield-right`, `<thing>-shield-off` |
| `names` | Buttons in the list view for `tilted`, `spilt` and `hasty`. Without a name such a mistake cannot be made there | |

Taken up crooked, a thing spills nothing: it has to have been level in the hand first. Walking, a ride and a jump are no haste,
running is. On a screen a thing hangs level before the view; running with it makes it sway, after a second it is tilted and after
three it is spilt. The movements are the keys that turn a held thing (I, K, J, L, U, O, Y, H) and buttons with their names, and so is a
hand beside a thing. Give every `tips` and `shield` a name that says what one does.

`with` lays a model or a thing to pick up without `physics` on another thing or block: it goes along wherever that is carried, and
`position` and `rotation` are in the frame of the thing below. At most 12 on one, and nothing on what lies on something. It never falls
off: a rule hides it, or shows it somewhere else as another thing. It can be clicked while the tray is in the hand, and it is
hidden with what it lies on.

`far`, on any thing, makes it one that is reached from afar: `"far": true` for the Earth in the Moon's sky, a clock on a distant tower,
a ship on the horizon. It is clicked, taken with Enter in the middle of the view and pointed at in a headset from any place in the
room and any distance, also when it is very small on the screen; a wall or anything else before it still hides it. Without it Enter
reaches 6 m and a headset's ray 30 m. In the room editor it is "Can be reached from anywhere in the room". A thing painted
into the sky needs something to click: a prop with a clear, flat disc of its size, facing the room, a little nearer than the picture.

`button`, on any thing, is what its button says in the list view and beside the pointer in the room: "Pull the bell rope" in
place of "Use the bell rope". A whole phrase, at most 80 characters. With it the thing has a button in the list view, also when only a rule
waits for it.

**What the body does.** `gestures` is a list of the room, at most 12. In the room editor it is in the settings of the room, under
"Gestures".

```json
"gestures": [
  {"id": "duck", "is": "ducked", "name": "Get down", "after": "Stand up", "zone": "mirror-1"},
  {"id": "peep", "is": "leaned-left", "name": "Look round the corner"},
  {"id": "flutes-in", "is": "toward", "at": "flutes", "name": "Bring in the flutes"}]
```

| Key | What it is |
|---|---|
| `is` | `ducked`: the eyes about a sixth lower than usual, standing, sitting or as a child. `leaned-left`, `leaned-right`: the head 18 cm to the side within a second and a half. `arms-up`: both hands at the height of the shoulders or higher. `arms-down`: down again after that. `arms-out`: both arms out to the sides, low or level. `toward`: one hand held out to something. `wave`: one hand from side to side, about three times. `still`: head and hands keep still |
| `at` | For `toward`, and needed there: the id of the station, thing or person the hand is held out to |
| `name`, `after` | What the button says that does it, and the one that ends it (without `after`: "Stop") |
| `zone` | The station where it counts; without it everywhere in the room |
| `for` | How long it has to last, 0.2 to 10 seconds. Usually 0.25 for `ducked`, 0.2 for leaning, 0.3 for arms up and down, 0.5 for arms out and `toward`, 2 for `still`. A wave has a time of its own |
| `ease` | How far one has to go, 0.5 to 1.5 times as far as usual. Smaller is easier |

Tasks and rules hear the `id` of a gesture, and `<id>-over` when it is over. `arms-down`, `toward` and `wave` are done in a moment and
have no `-over`. In a headset the body does it; the same names are
buttons on the screen, on the keys 1 to 9, in the menu on the hand and in the list view, only while there is something to do. The
view goes down or aside then, so one really sees under a beam and round a corner. A lean is over after eight seconds at the latest,
and a step aside in one's own room counts as one too: never punish it. In augmented reality and in a 360 degree photo there are
only the buttons. The room gets to know that it was done, never how tall somebody is or where their hands are.

What the hands do is told from the height of the eyes, so it is the same for whoever stands or sits, and for somebody with one
controller one hand is enough. Hands that swing, reach for something, scratch a head, talk or put the controllers down are meant to be
no gesture, and neither is a hand that carries something or answers a panel. Some rules of thumb:

- Never let anybody hold their arms up for long: let what they began go on until `arms-down`, or until the next gesture.
- Put what hands are held out to at least 15 degrees apart, seen from where one stands. Only the direction over the floor counts, not
  the height. The story check says when two are closer. Of two that are close the one that is looked at is meant.
- An arm that does not go far enough, or a headset that loses sight of a hand, must cost nothing: no room may be lost because a gesture
  was not seen. The button does the same at any time.

When the room starts again everything of this begins anew without a word: no `-over`, `-level`, `-stopped` or `-off` from the round before
is heard in the new one. While a cut scene plays nothing of it counts, and what a button holds stays held.

**A shadow play.** One for each room: a lamp, a sheet, and what is held between them. In the room editor it is in the settings of the
room, under "Shadow play".

```json
"shadow": {"id": "beam", "lamp": [0, 1.5, 3], "near": 1.2,
  "sheet": {"position": [0, 2.2, -4], "rotation": [0, 0, 0], "size": [5, 3]},
  "hands": {"one": "Hold up a hand", "two": "Hold up both hands"},
  "things": [{"object": "card-dog", "near": "Hold the dog near the lamp", "far": "Hold the dog near the sheet"}]}
```

| Key | What it is |
|---|---|
| `id` | At most 20 characters |
| `lamp` | Where the light comes from, in metres |
| `sheet` | The middle of the sheet, its turn in degrees and its width and height. It can be seen from both sides. The sheet itself is part of the room: this says only where shadows fall |
| `near` | What is nearer to the lamp than this counts as near, 0.2 to 10 metres. Usually 1.2 |
| `hands` | What the buttons for bare hands say: `one`, `two` or both. With only `one`, two hands count as one |
| `things` | At most 12 models or things to pick up, by their ids (at most 38 characters), each with a name for `near`, for `far` or both |

The sheet shows the shadow of the visitor's hands and of whatever they carry, bigger the nearer it is to the lamp. Tracked hands show
their fingers, controllers an open hand. Tasks and rules hear `beam-card-dog-near`, `beam-card-dog-far` and `beam-card-dog-off` after a
good half second in the light or out of it, and `beam-hands-one`, `beam-hands-two` (both hands together) and `beam-hands-off`. Only what
has a name is heard, and `-off`. Which animal the hands make is not told: for a picture that the story needs use a cut-out, or let
people say in a reply what it is. A cut-out is flat, 20 to 40 cm wide, with `physics` so that it can be carried.

The names are buttons too, within four metres of the light, and in the list view. A button holds the thing up in the light until it is
pressed again, so two shadows can be there together, and nobody has to hold an arm up. There is no shadow play in a 360 degree photo.

**A thing that moves when a rule says so.** A stone rolls aside, a lamp comes down, a bridge swings over: once, gently at both
ends, and it stays where it went. In the room editor: the rule action "Move a thing", which starts from where the thing stands
and can take over the place of a start point or of another thing.

```json
{"do": "move", "object": "stone", "position": [2, 0.5, -3], "rotation": [0, 90, 0], "size": 1.5, "over": 8}
```

`position` (metres) and `rotation` (degrees) are as in the thing itself, `size` is a multiple of its own size, `over` is 0 to 60
seconds. At least one of the first three; what is left out stays as it is. It goes the short way round and passes through
whatever is in between; for a way with bends give the thing a `line`. Whoever comes back later finds it there, and so does
whoever has asked their device for less movement, without the journey. In a live room everybody sees it by their own rules, as
with show and hide. The list view says where a thing with a name is now: the station it stands in, or the thing or person with a
name beside it; with none of these, only that it is somewhere else. A thing with a `line`, or one that
is pushed or carried (`physics`), is not moved this way, and people walk (`teleport` with `walk`).

A thing turns about its foot, the point its `position` names, not about its middle. To turn a wheel or a clock's hand about its
middle, give a new `position` with each `rotation`, in steps of at most about 20 degrees: on a longer way the middle sinks.

**Somebody who walks with the visitor.** A person of a room can come along through all rooms of the activity. In the room
editor: a person's routine "Walk with the visitor", or a rule that moves them to "With the visitor".

- From the start: `"routine": {"kind": "companion"}` on the person.
- By a rule: `{"do": "teleport", "character": "harrand", "target": "@visitor"}`. The same action leaves them at a start point or
  zone of any room, where they wait, or sends them back with `"target": "@home"`. With `"walk": true` they go there on foot
  when the place is in the room.
- They walk a little ahead and to one side, at the edge of the picture, tall ones further off, stand when the visitor stands,
  look where the visitor looks, step out of the way and walk faster to catch up. A tall or wide person (section 7.1) goes only
  where they fit; where they do not, they wait and are at the visitor's side again beyond it, while nobody looks. During a ride
  they wait where the visitor got on.
- The visitor can talk to them at any time; their lines (`say`, `passing`) work as anybody's.
- In a live room everybody has a companion of their own and sees nobody else's: whether somebody walks with a visitor
  follows from that visitor's own tasks.
- With less movement they do not walk: they are there once the visitor stands. In the list view "With you" stands beside their
  name.

**Tools in the hand.** A thing (`"kind": "model"` or `"grabbable"`) with `tool` is taken once and then stays in the hand without
squeezing, in the place of the drawn controller. What it works on has `struck`. In the room editor: the thing's "Tool in the hand"
and "Worked on by tools".

```json
{"id": "torch", "kind": "model", "tool": {"hand": "left", "stays": true, "does": "light", "grip": [0, 0, -0.1],
  "part": {"kind": "beam", "from": [0, 0, -0.2], "to": [0, 0, -1], "angle": 14, "far": 8}, "marks": ["clue"]}}
{"id": "letter", "kind": "image", "struck": {"mark": "clue", "unseen": true}}
```

| Key of `tool` | What it is |
|---|---|
| `stays` | `true`: always in the hand. There from the first moment, in every room the visitor goes to, and never put down |
| `begins` | `true`: in the hand at the start, and can be put down. Without either: it lies in the room, is taken, put down (where it lay, or on what the hand is at) and taken again |
| `hand` | `left`, `right` or `either` (as it is when left out) |
| `does` | `strike`, `touch` (as it is when left out), `wipe`, `light` (a beam) or `find` (buzzes more often the nearer it is) |
| `part` | The working part: `kind` `point`, `line` or `beam`, `from` and `to` in the model's own metres, `radius` (0.03), for a beam `angle` (14 degrees to each side for the bright middle, with a soft edge beyond it) and `far` (8 m). Left out: the far end of the model |
| `grip`, `turn` | Where the hand holds it (metres from its origin, for a thing of the room kit the middle of its foot) and how it is turned there (degrees) |
| `on`, `marks` | What it works on: things by their ids, or marks. Neither: everything with `struck` |
| `speed`, `rub`, `for` | The least speed (m/s; 0.8 for `strike`), how far to wipe (0.5 m), how long in the light (0.6 s) |
| `shadows` | Of a torch: `true` for shadows behind what stands in its light, the visitor's own torch only. It costs a second drawing of the room; leave it out for big rooms in a headset |
| `sound`, `wrong`, `buzz` | A sound of the room when right and when wrong; how strong the controller buzzes, 0 to 1 (0.5) |

`struck` has `mark` (a word), `side` (`left` or `right`: the hand it is for), `gone` (it goes away when hit, also after a reload) and
`unseen` (it shows only in the light of a tool) and `beams` (1 to 6: how many torches must shine on it at once).

- Tasks and rules wait for `<thing>-hit`, `<thing>-hit-left`, `<thing>-hit-right`, `<thing>-wrong` (the wrong hand), `<tool>-hit`,
  `<tool>-wrong`, `<tool>-taken` and `<tool>-put`. To count, use a rule with `"once": false` that adds to a meter.
- With light: `<thing>-lit` once it stands in anybody's beam, `<thing>-lit-by-<n>` with as many beams as it asks for (`beams`, 2 or
  more). Somebody who is alone lights it with one torch, held there for five seconds longer.
- `show` and `hide` give a tool and take it away, of either sort.
- One controller is enough. Two tools that are always in the hand are then both in the one hand, and a squeeze at nothing changes
  between them. A tool with its own `hand` counts as that hand whichever hand has it.
- Pointing, the trigger, walking and the menus work as before with a tool in the hand; it is out of sight while the menu is open.
- On a screen a click or touch on a thing uses the tool on it; tools have buttons too, and the list view has a button for each.
- Not together with physics, a line, `handle`, `held`, `with` or a box that opens, and not in a 360° photo.

**A dark room, and torches.** `dark` takes the room's light away: painted light, lamps, sky, pictures, screens and signs alike. In the
room editor: "Darkness" in the settings of the room.

```json
"dark": {"level": 1, "glows": ["exit-lamp", "m-window"]}
```

- `level` goes from 0 (as built) to 1 (almost nothing: one sees shapes within a step or two). It works in every room.
- `glows` names what keeps its own light: things by their ids, or parts and materials of the room's model by their names (60 at most).
- The rule action `{"do": "dark", "level": 0, "fade": 5, "scene": "cellar"}` brings the light back, or takes it, in so many seconds.
  Without `scene` it is every room. It holds until another rule changes it, or the room starts again.
- A tool that does `light` is a real torch: it shows walls, people and things in their own colours. In a live room everybody has
  a torch of their own, and sees where the others shine. Up to six torches light at once, one's own and the nearest; of the others
  one sees the lamp. With `begins` or `stays` everybody comes in with one.
- On a screen the beam follows the mouse inside the view, so that one can look one way and light another; the keys H, K, U and N turn
  it left, right, up and down. On a touch screen it lights what is in the middle.
- The list view is the same in a dark room: everything can be found and done there.

**Lanes.** Words or models come towards the visitor, one after another, each for a tool in the left or the right hand. In the room
editor: "Lanes" in the settings of the room, with a field for the words of each hand, one to a line.

```json
"lanes": [{"id": "l-words", "name": "Verbs left, nouns right", "at": [0, 0, 0], "turn": 0,
  "things": [{"text": "run", "side": "left"}, {"text": "house", "side": "right"}, {"object": "m-ball", "side": "right"}],
  "rounds": [{"take": 8, "every": 2.6, "speed": 1.1}, {"take": 12, "every": 2, "speed": 1.4}], "pass": 0.7}]
```

| Key | What it is |
|---|---|
| `at`, `turn` | Where the visitor stands, and which way they look |
| `things` | 1 to 200: a `text` (60 characters) or an `object` (a model of the room), with `side`, `mark` or both |
| `rounds` | 1 to 10: how many come (`take`), seconds between two (`every`), metres a second (`speed`). They come in another order each time |
| `pass` | The share that must be right, 0 to 1. Below it the round comes again |
| `from`, `apart` | How far away they begin (7 m), and how far left and right are apart (0.7 m) |
| `begins` | `true`: it starts by itself. Otherwise a board stands there to strike or click |
| `sound`, `wrong` | Sounds of the room |

- They come at the height of the visitor's own chest, so children and people who sit reach them, and they stop and sink away
  half a metre before the visitor. With "less movement" they stand within reach until answered.
- A word that none of the visitor's tools is for is rightly let go by.
- Tasks and rules wait for `<lane>-started`, `-hit`, `-wrong`, `-missed`, `-round-<n>` and `-done`. No music is included; a sound of
  the room can play.
- At most 4 lanes in a room.

**A canvas to paint on.** `"kind": "canvas"` is a real one: what a visitor paints stays, is saved while they paint, and is theirs to
keep as PNG or PDF. In the room editor: Add, Canvas.

```json
{"id": "easel", "kind": "canvas", "name": "My painting", "position": [2, 0, -1], "rotation": [0, -30, 0], "width": 0.9,
 "height": 0.65, "surface": "canvas", "ground": "#f6f1e6", "marks": [10, 50], "keeps": "person"}
```

| Key | What it is |
|---|---|
| `width`, `height` | Metres, 0.1 to 6; one side at most 8 times the other |
| `surface`, `ground` | `canvas`, `paper` or `board`, and its colour |
| `stand` | `false`: without the easel, for a canvas on a wall; `position` is then its middle |
| `file` | A picture to paint from, pinned beside it |
| `brushes` | Which lie there: `round`, `flat`, `fan`, `dry`, `knife`, `wash`, `pencil`, `charcoal`, `chalk`, `marker`, `spray`, `eraser`. Left out: all |
| `paints` | Colours that lie there, at most 60. Left out: 34 artists' colours. Any other colour can be mixed or chosen |
| `keeps` | `visit` (as it is when left out), or `person`: the next attempt of the same student goes on with the painting |
| `marks` | At most 10 numbers of strokes that tasks and rules can wait for |

- Tasks and rules wait for `<canvas>-begun`, `<canvas>-strokes-<n>` and `<canvas>-finished`. Nothing judges the picture.
- In a headset the brush touches the canvas (deeper is stronger) or paints from a distance with the trigger; brushes, paints and
  the palette are taken with the hand. On a screen one paints on it in the room, or close up with mouse, finger, pen or keyboard. The list
  view opens the same close-up view.
- Students find their paintings on the activity page, teachers in the report of the attempt: as PNG (300 dpi) or PDF (A4 or A3).
- A painting has at most 3000 strokes, a room at most 6 canvases. In a live room everybody paints on their own.

**Lightning that strikes.** The scene key `strikes` names the places of a room that draw lightning. In a `storm` a bolt comes
down on one of them now and then; the far lightning behind the clouds stays as it is. In the room editor a thing or a station
has "Draws lightning".

```json
"strikes": {"every": [7, 13], "first": 6, "places": [
  {"id": "old-one", "name": "The Old One", "node": "tree-old-one", "glow": "#eafcff", "draws": false, "stays": true},
  {"id": "mast", "name": "The mast", "thing": "m-3"},
  {"id": "far-1", "at": [-70, 2, -95], "often": 3}]}
```

| Key | What it is |
|---|---|
| `every`, `first` | Seconds between two strikes, least and most (4 to 120; `[7, 13]` if left out), and until the first one (2 to 60; 6), which goes to the first place |
| `places` | 1 to 24, each with an `id` (at most 57 characters) and one of `thing` (a thing or station of the room by its id), `node` (a part of the room's model by its name) or `at` (`[x, y, z]`, the foot of the strike) |
| `name` | What the list view and the room editor call it. A place of the story needs one |
| `glow` | The colour of the glow. A `thing` or `node` glows from its highest point down to its foot, whatever its material; a point lights the ground alone |
| `often` | How often compared to the others, 1 to 10 |
| `draws` | `false`: none come down there until a rule says so |
| `stays` | `true`: after the first strike the glow stays, weaker, also after a reload |

A `node` has to be one thing by itself: when it holds the whole forest, the whole forest glows. The room editor's story check
warns of that, and of a name the model does not have. No place may be nearer than 5 m to a start point, and one that somebody
stands near is passed over. Without `thunder` (section 7) a strike is silent.

Rules: `{"do": "strike", "target": "old-one"}` calls one now, in any weather; `{"do": "draw", "target": "old-one", "next": true}`
lets the place draw from now on (`"on": false`: no longer), and with `next` the next strike goes there within 3 to 6 seconds. A
task or rule waits for a strike by the id `<place>-Struck`. A strike the story waits for still comes when the visitor leaves the
page before it and returns.

**What a door looks like.** A door (`"kind": "portal"`) is a frame with a blue light in it, `width` by `height` metres. For a
look of the land's own: `"frame": false` leaves the frame out, so that an arch or two trees of the room's model can stand
there; `"colour": "#d8c27a"` is the light's colour; `"file"` is a picture of the place beyond, which fills the opening (what is
too wide or too high is cut off). In the room editor: the door's Frame, Colour and Picture of the place beyond.

**A room that starts again.** A rule can start the whole activity again for its student, within the same visit: for a story that
goes round and round, or for "back to the beginning". In the room editor: the rule action "Start the room again".

```json
{"id": "midnight", "on": {"on": "meter", "meter": "night", "threshold": "strikes"}, "once": false,
 "actions": [{"do": "say", "text": "The clock strikes twelve."},
             {"do": "start_again", "target": "bench", "keep": {"items": ["n_wren", "n_finch"], "tasks": "all"}}]}
```

| Key | What it is |
|---|---|
| `target` | The start point where the next round begins, in any room |
| `keep.items` | What the student goes on holding: `"all"`, or a list of items. Left out: nothing |
| `keep.tasks` | Which completed tasks stay completed: `"all"`, or a list of tasks. Left out: none |

- Everything else goes back by itself: what was shown, hidden or moved, people, the weather, meters, rules that have run, the
  ends of conversations. The other actions of the same moment come first, whatever their order; then the round ends. `once`
  counts within one round.
- No marks are lost: a task done in an earlier round keeps them, and doing it again brings no more. Answered questions, hints
  used and "finished" stay. The times of the room's clock come once in the whole visit.
- Not on the trigger `start`, not with `delay` or `after`, and not in a rule that changes a meter of the whole room. In a live
  room only the student's own things go back; shared meters and tasks go on for everybody.
- **The round.** `{"round": 2, "is": "from"}` holds from the second round on, `{"round": 1, "is": "only"}` in the first only
  (1 to 50), wherever a condition stands: replies, the first line of a conversation, screens, house rules, rules. A house rule
  that sends the student back to the start begins a new round too.
- **Notes.** An item with `"note": true` is listed under "Notes" in the bag, in 3D, in a headset and in the list view. In all
  else it is an item: a rule gives it, `{"has": "n_wren"}` asks for it, `keep` keeps it.
- **A meter that waits.** `"away": "wait"` on a meter that runs by itself: it stands while the student is away, from leaving the
  room until the next thing they do, and once nothing has been done for 15 minutes. Not for a meter of the whole room.

**Guides who know their own room.** A guide (a person with `guide`) tells a visitor who asks the next open task of the whole
activity. With `"guides": "room"` in a room's scene, the people of that room know only its own tasks and people; when none of
its tasks is open, its guides say that the way on is open, if a door to a later room is. In the room editor: the room's
surroundings, "Guides speak of this room only".

**Make one** from an activity built in the room editor, on the command line of the Moodle server:
`php mod/vrroom/cli/export_room_package.php --world --cmid=<the activity's course module id>`.

**Use one**: in a new activity's settings choose the Empty room, then "Upload a room file (.vrpack)" and the world
file; or, in the room editor, add a world's rooms to the activity's own. On the command line:
`php mod/vrroom/cli/import_world_package.php --cmid=<id> --file=<world.vrpack>` adds its rooms (`--replace` replaces
the activity's rooms and tasks).

**What is not carried**: anything about people (no attempts, names or grades), and questions. A task that answers a
question arrives without its question: choose it again in the room editor (the import says which). Names and notes
are plain text. Every room, file and exhibit in a world is checked as its own upload would be.

