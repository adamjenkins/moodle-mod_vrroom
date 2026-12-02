# Making room and exhibit packages for VR room: a maker's guide

This guide is for teachers and hobbyist modellers who want to make their own rooms and exhibits for VR room, the
Moodle activity in which students walk round a 3D room, look at things and answer questions.

A **package** is one file with the extension `.vrpack`. It holds either a **room** (a place to walk round) or an
**exhibit** (a model placed in a room, with tools: point at its parts, play it, cut it open, take it apart, go inside
it, read gauges, run a simulation). A package is only data: models, pictures and texts. It never contains code, so
anyone can make one and a teacher can safely upload one.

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
9. [Budgets and limits](#9-budgets-and-limits)
10. [Licences and credits](#10-licences-and-credits)
11. [Check your package](#11-check-your-package)
12. [Upload, use and download](#12-upload-use-and-download)

---

## 1. Your first package in ten minutes

Start from a package that works, the **test pump**, and change it.

1. **Get the test pump.** It comes with VR room's source code as `tests/fixtures/test-pump-0.3.0.vrpack`. On a site
   where it is already in an activity, a teacher can also download it: open the activity's settings, find "Room files
   of this activity", and choose **Download** beside "Test pump".
2. **Unzip it** into a new folder. You get:
   ```
   package.json      what the package is and how the tools apply to it
   lang/en.json      every text a student sees, in English
   FACTS.md          the fact sheet for teachers: what it shows, how accurate, what is simplified
   LICENSE           the licence text
   preview.jpg       the picture teachers choose it by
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
| `lang/en.json` | Every text a student sees, in English | always |
| `lang/<code>.json` | The same texts in another language (`lang/fr.json`, `lang/ja.json`) | no |
| `LICENSE` | The licence text (section 10) | when `licence` is given |
| `preview.jpg` | A picture of it, at most 1280 × 720 | always |
| `FACTS.md` | The fact sheet: what it shows, to what accuracy, what is simplified | for an exhibit |
| `room.glb` | A room's model | for a room |
| `walk.glb`, `floor.glb` | Where people and creatures can walk in a room | for a room, as its `package.json` says |
| `models/*.glb` | An exhibit's models (and the inside's) | for an exhibit |
| `media/*` | Pictures (`.jpg`, `.png`) | no |

Rules for every file:
- Only these kinds: `.glb`, `.jpg`/`.jpeg`, `.png`, `.json`, `.md`, and the file `LICENSE`.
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
  "licence": "CC0-1.0",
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
| `title` | Its name | a **key** of `lang/en.json`, not the text itself (section 4) |
| `summary` | One or two sentences on what it is for | a key of `lang/en.json` |
| `licence` | The content's licence, as you choose it; leave it out if you state none yet | up to 100 characters, such as `CC-BY-4.0` or `All-rights-reserved` (section 10) |
| `credits` | Who made it | 1 to 20 makers, each `{"name", "role"}`; a name is plain text, at most 100 characters |
| `source` | Where the package's files are kept, so people can report problems | an `https://` address |
| `ages` | Youngest and oldest students it suits | `[youngest, oldest]`, from 3 to 19; default `[5, 19]` |
| `subjects` | Its subjects | from: biology, physics, chemistry, earth, astronomy, engineering, history, languages, maths, other |
| `review` | Who checked its facts, and when | `{"by", "date", "scope"}`, or `{}` for not reviewed yet (it is shown as unreviewed) |
| `requires` | What it needs | optional; `{"sim": {"particles": "1"}}` names a simulation module and its version (section 6.9) |

---

## 4. Texts and languages

Every text a student sees lives in `lang/en.json`, not in `package.json`. In `package.json` you write a **key**, and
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
- `lang/en.json` is always needed. Add `lang/fr.json` and so on with the same keys for other languages. Each
  student sees the texts in the language they use Moodle in (or its main language: `fr` for `fr_ca`), and in English
  where the package has no text for it.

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
- **Few custom properties.** A model may carry at most 16 KB of the extra data tools add (Blender's "Custom
  Properties"). If yours has more, untick "Custom Properties" when exporting.
- **Names matter.** The parts students point at, cut and take apart are the model's **nodes** (Blender's objects), by
  name. Animations are **clips** (Blender's actions), by name. Give them clear names before exporting.
- **An exhibit's origin** is the middle of its base, on the floor; its front faces +Z (towards the viewer).
- **Closed meshes cut cleanly.** A part that can be cut but is not closed (it has open edges) shows gaps when cut.
  That is a warning, not a refusal: close the mesh, or keep that part whole (`cut.keep`).

Sizes and budgets are in section 9.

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

- At most 12 readouts. `unit`: at most 16 characters of plain text.
- `table`: 2 to 200 rows `[seconds, value]`, the seconds rising from 0 to the loop's end. VR room reads between the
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
- `rides`: at most 8 rides along fixed paths, each 2 to 200 points `[x, y, z]` and a `speed` of 0.1 to 5 metres a
  second (slow is kinder). A ride can be left at any moment.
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
| `anchors` | At least 4 places along the walls where stations, pictures and screens can go, each `{position, yaw, name}` |
| `walk`, `walkclear` | The walk mesh (where people can walk), and how far from walls they keep |
| `levels` | Floors of a room with stairs |
| `seats` | Places people can sit, each with where they step up to it (`approach`) |
| `slots` | Places for pictures; `lecterns`, `slides` and `stages` for presentations |
| `roleplay` | Places for role-play roles |
| `creatures`, `floor` | Where creatures (the room's cat) can go |
| `view`, `sky`, `lights`, `lightmap`, `env` | How the room is lit and what is outside it |

- **Texts:** the names of places, levels and seat labels are text keys, in `lang/en.json` like any other.
- **Size:** `room.glb` may be at most 30 MB, like any model, and `walk.glb` and `floor.glb` at most 8 MB each; an
  environment picture is a picture (10 MB). These are ceilings for large rooms and outdoor worlds, not targets: a room
  meant for phones on school Wi-Fi should stay small (the built-in rooms' models are 2 to 11 MB), and the whole
  `.vrpack` must still fit its own limit (section 9).
- **Check against a working room:** the checker runs the same checks as a site does on a built-in room, and names the
  key and the problem.

---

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

## 9. Budgets and limits

The limits are ceilings, not targets. The size limits allow large rooms and outdoor worlds; a room meant for phones on
school Wi-Fi should stay well under them so it loads in seconds. The triangle, draw-call, node and texture limits keep
a room drawing smoothly on a stand-alone headset with the other people's avatars on top.

| What | Most |
|---|---|
| The `.vrpack` file | 50 MB (a site may set less) |
| Everything unpacked | 250 MB, and no file packed more than 100 times smaller than it is |
| Files in the package | 300 |
| One model (`.glb`), a room's `room.glb` included | 30 MB |
| A walk or creature floor (`walk.glb`, `floor.glb`) | 8 MB |
| One picture | 10 MB |
| One text file | 256 KB |
| Triangles | 1,500,000 |
| Draw calls (meshes × materials) | 600 |
| Nodes | 5,000 |
| A texture's side | 4096 pixels |
| All textures, decoded | 256 MB |
| Layers, parts, markers, readouts | 8, 64, 20, 12 |
| Rows of a readout's table | 200 |
| Rides, points of a ride | 8, 200 |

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
- **Credits:** list everyone who made it, with what they did: `{"name": "Ana Silva", "role": "model"}`.
  Teachers see the credits.
- **Source:** `source` is the address where the package's files are kept, so people can tell you about a problem
  (an issues page is ideal).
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
  REFUSED  FACTS.md: is missing: an exhibit needs its fact sheet (what it shows, for teachers)
  WARNING  models/pump.glb Cylinder: is not closed (12 open edges): cut, it shows gaps. ...
```

- **Several packages:** name them all.
- **For a script:** `--json` prints the result as JSON.
- **Exit codes:** 0 when every package can be uploaded, 1 when one would be refused, 2 for wrong use.
- **Needs:** PHP 8.2 or later with the `zip` and `mbstring` extensions.
- **Two differences from a site:**
  - It uses VR room's own size limit; a site may have set a lower one.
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
