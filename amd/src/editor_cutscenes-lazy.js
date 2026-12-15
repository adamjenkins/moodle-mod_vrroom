// This file is part of Moodle - https://moodle.org/
//
// Moodle is free software: you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.
//
// Moodle is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU General Public License for more details.
//
// You should have received a copy of the GNU General Public License
// along with Moodle.  If not, see <https://www.gnu.org/licenses/>.

/**
 * The room editor's cut scenes (the scene's 'cutscenes': [{id, title, script}]; runtime cutscene.js plays them): a
 * teacher makes a few seconds of film in the room by choosing who is in it, what each of them does and when (walk to
 * a place or beside someone, face a way, a place or a person, a pose, a gesture or a dance, a line to say), and which
 * camera films each stretch, then previews the draft in the room viewer. A house rule's reset can show one.
 *
 * The first half of this module is the model: pure functions on an editor scene ({id, title, needs, marks, dirs,
 * guardsout, moves, cues, shots}), each returning a new scene, never changing the one given, and toScript() turning
 * one into the script the player reads (DESIGN-cutscene-editor.md "The contract"). The second half is the panel
 * (init) and the cut scene chooser other panels mount (picker). Every control is a labelled form control; nothing
 * needs a drag. Every change is one undoable step of the editor model; the save checks the whole room.
 *
 * @module     mod_vrroom/editor_cutscenes-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {getStrings} from 'core/str';
import {findScene} from 'mod_vrroom/editor_model-lazy';
import {ACTS, DANCES, GESTURES, PROBLEM_KEYS, sceneOf, validateScript} from 'vrroomruntime_builtin/cutscene';
import {text as problemText} from 'vrroomruntime_builtin/problems';

/** @var {string[]} The built-in cut scenes, by name (cutscene.js registry). */
export const BUILTINS = Object.freeze(['airport-thrown-out']);

/** @var {Object} The most a script and an activity may have (the contract's limits). */
export const LIMITS = Object.freeze({figures: 12, moves: 60, cues: 80, shots: 30, time: 60000, say: 300, title: 100,
    scenes: 20});

/** @var {RegExp} A mark's or a way's name. */
const NAME = /^[a-z][a-z0-9_]{0,31}$/;

/** @var {RegExp} A cut scene's id. */
const SCENE_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** @var {RegExp} The name part of a room place a mark may name (cutscene.js PLACE). */
const PLACE_NAME = /^[A-Za-z0-9_-]{1,64}$/;

/** @var {string[]} The kinds of the room's places, in the order the place list shows them. */
const PLACE_KINDS = ['spawn', 'spot', 'anchor', 'roleplay', 'zone', 'object'];

/** @var {string[]} The doorway shots (they need the room's doors). */
const DOORWAY_SHOTS = ['grab', 'walk', 'outside', 'shove'];

/** @var {string[]} The ways a doorway scene has without naming them. */
const DOORWAY_DIRS = ['hall', 'out'];

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const list = (v) => (Array.isArray(v) ? v : []);
const copy = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

/**
 * An editor scene from scratch: no marks, no beats, no shots.
 *
 * needs.cameras holds the room cameras the scene keeps by name besides those its shots name (the airport keeps its
 * hall and outside cameras, which its doorway shots film from); needsOf() adds the shots' cameras and works out the
 * doors.
 *
 * @param {string} id The cut scene's id.
 * @param {string} title The teacher's name for it.
 * @returns {Object}
 */
export const blankScene = (id, title) => ({id: String(id || ''), title: String(title || ''),
    needs: {cameras: []}, marks: {}, dirs: {}, guardsout: null, moves: [], cues: [], shots: []});

/**
 * Set the room cameras the scene keeps by name (besides those its shots name).
 *
 * @param {Object} scene The editor scene.
 * @param {Object} needs {cameras: [names]} (doors are worked out from what the scene uses).
 * @returns {Object} the new scene
 */
export const setNeeds = (scene, needs) => Object.assign({}, scene, {needs: {cameras: list(needs && needs.cameras)
    .filter((c) => typeof c === 'string' && c !== '').filter((c, i, all) => all.indexOf(c) === i)}});

/**
 * The cameras named by a script's shots.
 *
 * @param {Object} script
 * @returns {string[]}
 */
const shotCameras = (script) => list(script.shots).filter((s) => isObj(s) && typeof s.camera === 'string')
    .map((s) => s.camera);

/**
 * An editor scene from a script (a stored one, or a built-in's).
 *
 * @param {Object} script
 * @param {string} id
 * @param {string} title
 * @returns {Object}
 */
export const fromScript = (script, id, title) => {
    const s = isObj(script) ? copy(script) : {};
    const shotcams = shotCameras(s);
    const kept = list(isObj(s.needs) ? s.needs.cameras : []).filter((c) => !shotcams.includes(c));
    return {id: String(id || ''), title: String(title !== undefined ? title : (s.title || '')),
        needs: {cameras: kept}, marks: isObj(s.marks) ? s.marks : {}, dirs: isObj(s.dirs) ? s.dirs : {},
        guardsout: typeof s.guardsout === 'number' ? s.guardsout : null,
        moves: list(s.moves), cues: list(s.cues), shots: list(s.shots)};
};

/**
 * An editor scene made from a built-in cut scene: its beats, to change.
 *
 * @param {string} name A built-in's name (BUILTINS).
 * @param {string} id The new scene's id.
 * @param {string} title Its title.
 * @returns {Object|null} null for a name that is not a built-in
 */
export const fromBuiltin = (name, id, title) => {
    const script = BUILTINS.includes(name) ? sceneOf(name) : null;
    return script ? fromScript(script, id, title) : null;
};

/**
 * The place list's reference of a mark at a place ('<kind>:<name>') or at a scene object ('object:<id>'), or null.
 *
 * @param {*} mark
 * @returns {string|null}
 */
const refOfMark = (mark) => {
    if (isObj(mark) && typeof mark.place === 'string') {
        return mark.place;
    }
    return isObj(mark) && typeof mark.object === 'string' ? `object:${mark.object}` : null;
};

/**
 * The mark at a place of the list: a scene object's is {object: id} (its id stands alone, for the id registry),
 * any other {place: ref}.
 *
 * @param {string} ref
 * @returns {Object}
 */
const markOfRef = (ref) => (String(ref).startsWith('object:') ? {object: String(ref).slice(7)} : {place: String(ref)});

/**
 * Add a mark (a point the beats name), or replace the one of that name in place.
 *
 * @param {Object} scene
 * @param {string} name /^[a-z][a-z0-9_]{0,31}$/, not start or post.
 * @param {Object} mark {along} | {walk} | {place, offset?} | {object, offset?} | {at}
 * @returns {Object} the new scene (the same one when the name is not a mark's name)
 */
export const addMark = (scene, name, mark) => {
    if (!NAME.test(String(name)) || name === 'start' || name === 'post' || !isObj(mark)) {
        return scene;
    }
    const marks = Object.assign({}, scene.marks);
    const m = {};
    ['along', 'walk', 'place', 'object', 'offset', 'at'].forEach((k) => {
        if (mark[k] !== undefined) {
            m[k] = copy(mark[k]);
        }
    });
    marks[name] = m;
    return Object.assign({}, scene, {marks: marks});
};

/**
 * Add a named way (for facing and for "beside"): from a mark or a person to a mark or a person.
 *
 * @param {Object} scene
 * @param {string} name /^[a-z][a-z0-9_]{0,31}$/, not hall or out.
 * @param {string} from A mark or a figure (not the guards).
 * @param {string} to A mark or a figure (not the guards).
 * @returns {Object} the new scene
 */
export const addDir = (scene, name, from, to) => {
    if (!NAME.test(String(name)) || DOORWAY_DIRS.includes(name)) {
        return scene;
    }
    const dirs = Object.assign({}, scene.dirs);
    dirs[name] = {from: String(from), to: String(to)};
    return Object.assign({}, scene, {dirs: dirs});
};

/**
 * A move with its keys in the script's order (who, from, to, over, path, face).
 *
 * @param {Object} move
 * @returns {Object}
 */
const moveOf = (move) => {
    const m = {who: move.who, from: move.from, to: move.to};
    if (move.over !== undefined) {
        m.over = move.over;
    }
    m.path = copy(list(move.path));
    m.face = copy(move.face);
    return m;
};

/**
 * Add a move (who goes where, facing which way, from when to when).
 *
 * @param {Object} scene
 * @param {Object} move {who, from, to, over?, path, face}
 * @returns {Object} the new scene
 */
export const addMove = (scene, move) => Object.assign({}, scene, {moves: list(scene.moves).concat([moveOf(move)])});

/** @var {string[]} A cue's keys in the script's order. */
const CUE_KEYS = ['at', 'who', 'act', 'gesture', 'dance', 'say', 'door', 'end', 'target', 'instant', 'when'];

/**
 * Add a cue (a pose, a gesture, a dance, a line, the doors, the end).
 *
 * @param {Object} scene
 * @param {Object} cue
 * @returns {Object} the new scene
 */
export const addCue = (scene, cue) => {
    const c = {};
    CUE_KEYS.forEach((k) => {
        if (cue[k] !== undefined) {
            c[k] = copy(cue[k]);
        }
    });
    return Object.assign({}, scene, {cues: list(scene.cues).concat([c])});
};

/**
 * Add a shot (which camera films from when to when).
 *
 * @param {Object} scene
 * @param {Object} shot {from, to} and one of shot, camera, view.
 * @returns {Object} the new scene
 */
export const addShot = (scene, shot) => {
    const s = {from: shot.from, to: shot.to};
    ['shot', 'camera', 'view'].forEach((k) => {
        if (shot[k] !== undefined) {
            s[k] = copy(shot[k]);
        }
    });
    return Object.assign({}, scene, {shots: list(scene.shots).concat([s])});
};

/** @var {Object} The scene's list of each kind of beat. */
const KIND_LIST = {move: 'moves', moves: 'moves', cue: 'cues', cues: 'cues', shot: 'shots', shots: 'shots'};

/**
 * Remove a beat: a move, a cue or a shot by its place in its list, or a mark or a way by its name.
 *
 * @param {Object} scene
 * @param {string} kind move, cue, shot (or moves, cues, shots), mark or dir.
 * @param {number|string} index The beat's index in its list (in the order added); a mark's or a way's name.
 * @returns {Object} the new scene
 */
export const removeBeat = (scene, kind, index) => {
    if (kind === 'mark' || kind === 'dir') {
        const key = kind === 'mark' ? 'marks' : 'dirs';
        const rest = Object.assign({}, scene[key]);
        delete rest[index];
        return Object.assign({}, scene, {[key]: rest});
    }
    const key = KIND_LIST[kind];
    if (!key) {
        return scene;
    }
    return Object.assign({}, scene, {[key]: list(scene[key]).filter((b, i) => i !== Number(index))});
};

/**
 * Give a beat new times: a move or a shot from and to (a move's over shortened to fit), a cue its time.
 *
 * @param {Object} scene
 * @param {string} kind move, cue or shot.
 * @param {number} index
 * @param {number} from ms (a cue's at).
 * @param {number} to ms (moves and shots).
 * @returns {Object} the new scene
 */
export const retimeBeat = (scene, kind, index, from, to) => {
    const key = KIND_LIST[kind];
    if (!key || !list(scene[key])[index]) {
        return scene;
    }
    const beats = list(scene[key]).slice();
    const b = Object.assign({}, beats[index]);
    if (key === 'cues') {
        b.at = from;
    } else {
        b.from = from;
        b.to = to;
        if (key === 'moves' && b.over !== undefined && b.over >= to - from) {
            delete b.over;
        }
    }
    beats[index] = key === 'moves' ? moveOf(b) : b;
    return Object.assign({}, scene, {[key]: beats});
};

/**
 * Set when the guards leave the outside shot (doorway scenes), or clear it.
 *
 * @param {Object} scene
 * @param {number|null} ms
 * @returns {Object} the new scene
 */
export const setGuardsOut = (scene, ms) => Object.assign({}, scene,
    {guardsout: typeof ms === 'number' && Number.isFinite(ms) ? ms : null});

/**
 * Set when the scene ends: its one end cue, at that time.
 *
 * @param {Object} scene
 * @param {number} ms
 * @returns {Object} the new scene
 */
export const setEnd = (scene, ms) => {
    const others = list(scene.cues).filter((c) => !(isObj(c) && c.end === true));
    return addCue(Object.assign({}, scene, {cues: others}), {at: ms, end: true, when: 'after'});
};

/**
 * Take a figure out of the scene: their moves and cues, and shots that keep them in frame.
 *
 * @param {Object} scene
 * @param {string} who
 * @returns {Object} the new scene
 */
export const removeFigure = (scene, who) => Object.assign({}, scene, {
    moves: list(scene.moves).filter((m) => m.who !== who),
    cues: list(scene.cues).filter((c) => c.who !== who),
    shots: list(scene.shots).filter((s) => !(isObj(s.view) && isObj(s.view.look) && s.view.look.who === who)),
});

/**
 * The figures of a scene, in the order they first appear: the visitor always first.
 *
 * @param {Object} scene An editor scene or a script.
 * @returns {string[]}
 */
export const figuresIn = (scene) => {
    const out = ['visitor'];
    list(scene.moves).concat(list(scene.cues)).forEach((b) => {
        if (isObj(b) && typeof b.who === 'string' && !out.includes(b.who)) {
            out.push(b.who);
        }
    });
    return out;
};

/**
 * Whether a script uses the room's doors: a doorway mark, a door cue, a doorway shot, or the hall or out way.
 *
 * @param {Object} script
 * @returns {boolean}
 */
const usesDoors = (script) => {
    const doorDir = (d) => DOORWAY_DIRS.includes(d);
    const pointDoor = (p) => isObj(p) && doorDir(p.dir);
    const faceDoor = (f) => (isObj(f) ? doorDir(f.turn) || doorDir(f.going) || doorDir(f.back) : doorDir(f));
    return Object.values(isObj(script.marks) ? script.marks : {}).some((m) => isObj(m)
            && (m.along !== undefined || m.walk !== undefined))
        || list(script.cues).some((c) => isObj(c) && c.door !== undefined)
        || list(script.shots).some((s) => isObj(s) && s.shot !== undefined)
        || list(script.moves).some((m) => isObj(m) && (faceDoor(m.face) || list(m.path).some(pointDoor)));
};

/**
 * What a script needs of the room: the cameras it keeps by name and those its shots name, and one door when it uses
 * the doorway (a doorway mark, a door cue, a doorway shot or the hall or out way).
 *
 * @param {Object} script
 * @returns {{cameras: string[], doors: number}}
 */
export const needsOf = (script) => {
    const cameras = list(isObj(script.needs) ? script.needs.cameras : []).slice();
    shotCameras(script).forEach((c) => {
        if (!cameras.includes(c)) {
            cameras.push(c);
        }
    });
    return {cameras: cameras, doors: usesDoors(script) ? 1 : 0};
};

/**
 * The script of an editor scene, as the player and the server read it: keys in the order needs, marks, dirs (only
 * when there are any), guardsout (only when set), moves, cues, shots; every list in the order added. The title is the
 * cut scene's own (scene.cutscenes[].title), not the script's.
 *
 * @param {Object} scene
 * @returns {Object}
 */
export const toScript = (scene) => {
    const script = {needs: null, marks: copy(isObj(scene.marks) ? scene.marks : {})};
    if (isObj(scene.dirs) && Object.keys(scene.dirs).length) {
        script.dirs = copy(scene.dirs);
    }
    if (typeof scene.guardsout === 'number') {
        script.guardsout = scene.guardsout;
    }
    script.moves = list(scene.moves).map(moveOf);
    script.cues = copy(list(scene.cues));
    script.shots = copy(list(scene.shots));
    script.needs = needsOf(Object.assign({}, script, {needs: scene.needs}));
    return script;
};

/**
 * A stored cut scene from an editor scene: {id, title, script}.
 *
 * @param {Object} scene
 * @returns {Object}
 */
export const toEntry = (scene) => ({id: scene.id, title: String(scene.title || '').slice(0, LIMITS.title),
    script: toScript(scene)});

/** @var {Object} The words of the list view, in English (the panel passes the lang strings: editorcutsceneword_*). */
export const DEFAULT_WORDS = Object.freeze({
    stay: '{$a->from} to {$a->to} s: {$a->who} stays {$a->at}, facing {$a->face}.',
    walk: '{$a->from} to {$a->to} s: {$a->who} walks from {$a->a} to {$a->b}, facing {$a->face}.',
    act: '{$a->at} s: {$a->who}: {$a->what}.',
    acttarget: '{$a->at} s: {$a->who}: {$a->what}, at {$a->target}.',
    say: '{$a->at} s: {$a->who} says "{$a->text}"',
    line: '{$a->at} s: {$a->who} says the rule\'s line.',
    door: '{$a->at} s: the doors {$a->what}.',
    end: '{$a->at} s: the end.',
    shot: '{$a->from} to {$a->to} s: camera: {$a->what}.',
    student: 'the student',
    guards: 'the guards',
    start: 'where the student stands',
    post: 'their own place',
    beside: 'beside {$a}',
    stayat: 'at {$a}',
    object: 'the {$a}',
    stumble: 'a stumble on from {$a}',
    markat: 'a point in the room',
    markin: 'inside the doors',
    markout: 'outside the doors',
    markwalk: 'part way to the doors',
    dirhall: 'the way to the doors',
    dirout: 'the way out through the doors',
    dirnamed: 'the way from {$a->from} to {$a->to}',
    faceway: 'along {$a}',
    faceturn: 'turning to {$a}',
    facegoing: 'where they walk, then {$a}',
    faceback: 'with their back to {$a}',
    facetowards: 'towards {$a}',
    doorsopen: 'open',
    doorsclose: 'close',
    doorsclosenow: 'close at once',
    doorsshut: 'shut',
    shotgrab: 'the doorway: taking the student\'s arms',
    shotwalk: 'the doorway: the walk to the doors',
    shotoutside: 'the doorway: outside the doors',
    shotshove: 'the doorway: the shove',
    shotcamera: 'room camera {$a}',
    shotview: 'a view placed in the editor',
    shotviewwho: 'a view placed in the editor, on {$a}',
});

/**
 * An id or a name as words: "hose_racks" → "Hose racks".
 *
 * @param {string} id
 * @returns {string}
 */
export const readable = (id) => {
    const words = String(id).replace(/[_-]+/g, ' ').trim();
    return words.charAt(0).toUpperCase() + words.slice(1);
};

/**
 * Fill a lang string's {$a} or {$a->name}.
 *
 * @param {string} text
 * @param {*} values A value for {$a}, or an object for {$a->name}.
 * @returns {string}
 */
const fill = (text, values) => (isObj(values)
    ? Object.keys(values).reduce((t, k) => t.split(`{$a->${k}}`).join(String(values[k])), String(text))
    : String(text).split('{$a}').join(String(values)));

/**
 * Seconds from ms, as the list view writes them: 1500 → "1.5".
 *
 * @param {number} ms
 * @returns {string}
 */
const secs = (ms) => String(Math.round(Number(ms) / 100) / 10);

/**
 * The parts of a scene in words: a figure, a mark, a way, a path point, a facing.
 *
 * @param {Object} scene An editor scene or a script.
 * @param {Object} names As beatsInWords().
 * @returns {Object} {w (the words), who(f), mark(name), ref(r), dir(d), point(p), face(f), pose(name)}
 */
export const wordsOf = (scene, names = {}) => {
    const w = Object.assign({}, DEFAULT_WORDS, names.words || {});
    // The student and the guards as a sentence names them (lower case), not as the figure list labels them.
    const who = (f) => ({visitor: w.student, guards: w.guards})[f] || (names.who && names.who[f]) || readable(f);
    const marks = isObj(scene.marks) ? scene.marks : {};
    const mark = (name) => {
        if (name === 'start') {
            return w.start;
        }
        if (name === 'post') {
            return w.post;
        }
        const m = marks[name];
        const at = refOfMark(m);
        if (at) {
            return (names.placewords && names.placewords[at]) || (names.places && names.places[at])
                || readable(at.split(':')[1] || at);
        }
        if (isObj(m) && m.at !== undefined) {
            return w.markat;
        }
        if (isObj(m) && m.along !== undefined) {
            return m.along < 0 ? w.markin : w.markout;
        }
        if (isObj(m) && m.walk !== undefined) {
            return w.markwalk;
        }
        return readable(name);
    };
    const ref = (r) => (marks[r] !== undefined || r === 'start' || r === 'post' ? mark(r) : who(r));
    const dirs = isObj(scene.dirs) ? scene.dirs : {};
    const dir = (d) => {
        if (d === 'hall') {
            return w.dirhall;
        }
        if (d === 'out') {
            return w.dirout;
        }
        return isObj(dirs[d]) ? fill(w.dirnamed, {from: ref(dirs[d].from), to: ref(dirs[d].to)}) : readable(d);
    };
    const point = (p) => {
        if (typeof p === 'string') {
            return mark(p);
        }
        if (isObj(p) && p.beside !== undefined) {
            return fill(w.beside, ref(p.beside));
        }
        if (isObj(p) && p.stumble !== undefined) {
            return fill(w.stumble, mark(p.stumble));
        }
        return '?';
    };
    const face = (f) => {
        if (isObj(f) && f.towards !== undefined) {
            return fill(w.facetowards, ref(f.towards));
        }
        if (isObj(f) && f.turn !== undefined) {
            return fill(w.faceturn, dir(f.turn));
        }
        if (isObj(f) && f.going !== undefined) {
            return fill(w.facegoing, dir(f.going));
        }
        if (isObj(f) && f.back !== undefined) {
            return fill(w.faceback, dir(f.back));
        }
        return fill(w.faceway, dir(f));
    };
    const pose = (n) => (names.poses && names.poses[n]) || readable(n);
    return {w: w, who: who, mark: mark, ref: ref, dir: dir, point: point, face: face, pose: pose};
};

/**
 * The whole scene in words, one line per beat, in time order (a move or a shot by its start, a cue by its time; at the
 * same time moves first, then cues, then shots, each in the order added).
 *
 * @param {Object} scene An editor scene or a script.
 * @param {Object} names {who: {figure: name}, places: {'<kind>:<name>': label}, words: (DEFAULT_WORDS keys),
 *     poses: {name: words} (act, gesture and dance names in words)}; all optional.
 * @returns {Object[]} [{at (ms), kind ('move', 'cue' or 'shot'), index, who, text}]
 */
export const beatsInWords = (scene, names = {}) => {
    const {w, who, ref, point, face, pose} = wordsOf(scene, names);
    const lines = [];
    list(scene.moves).forEach((m, i) => {
        if (!isObj(m)) {
            return;
        }
        const path = list(m.path);
        const values = {from: secs(m.from), to: secs(m.to), who: who(m.who), face: face(m.face)};
        const text = path.length > 1
            ? fill(w.walk, Object.assign(values, {a: point(path[0]), b: point(path[1])}))
            : fill(w.stay, Object.assign(values, {at: path[0] === 'start' || (isObj(path[0]) && path[0].beside !== undefined)
                ? point(path[0]) : fill(w.stayat, point(path[0]))}));
        lines.push({at: m.from, kind: 'move', order: 0, index: i, who: m.who, text: text});
    });
    list(scene.cues).forEach((c, i) => {
        if (!isObj(c)) {
            return;
        }
        const at = secs(c.at);
        let text;
        let figure = c.who;
        if (c.end === true) {
            text = fill(w.end, {at: at});
        } else if (c.door !== undefined) {
            const what = c.door === 'close' && c.instant ? w.doorsclosenow : w[`doors${c.door}`] || c.door;
            text = fill(w.door, {at: at, what: what});
        } else if (c.say !== undefined) {
            figure = c.who || 'visitor';
            text = c.say === 'line' ? fill(w.line, {at: at, who: who(figure)})
                : fill(w.say, {at: at, who: who(figure), text: isObj(c.say) ? c.say.text : String(c.say)});
        } else {
            const what = pose(c.act || c.gesture || c.dance);
            text = c.target !== undefined ? fill(w.acttarget, {at: at, who: who(c.who), what: what, target: ref(c.target)})
                : fill(w.act, {at: at, who: who(c.who), what: what});
        }
        lines.push({at: c.at, kind: 'cue', order: 1, index: i, who: figure, text: text});
    });
    list(scene.shots).forEach((s, i) => {
        if (!isObj(s)) {
            return;
        }
        let what;
        if (s.shot !== undefined) {
            what = w[`shot${s.shot}`] || s.shot;
        } else if (s.camera !== undefined) {
            what = fill(w.shotcamera, s.camera);
        } else {
            const look = isObj(s.view) ? s.view.look : null;
            what = isObj(look) && look.who ? fill(w.shotviewwho, who(look.who)) : w.shotview;
        }
        lines.push({at: s.from, kind: 'shot', order: 2, index: i, who: '', text: fill(w.shot, {from: secs(s.from),
            to: secs(s.to), what: what})});
    });
    lines.sort((a, b) => a.at - b.at || a.order - b.order || a.index - b.index);
    return lines.map(({at, kind, index, who: figure, text}) => ({at, kind, index, who: figure, text}));
};

/**
 * A mark's or a way's name not yet taken, from a base: "hose_racks", then "hose_racks2"...
 *
 * @param {string} base
 * @param {Object|Set|string[]} taken Names taken (an object's keys, a set or a list).
 * @returns {string}
 */
export const nameFor = (base, taken) => {
    const has = (n) => {
        if (taken instanceof Set) {
            return taken.has(n);
        }
        if (Array.isArray(taken)) {
            return taken.includes(n);
        }
        return isObj(taken) && Object.prototype.hasOwnProperty.call(taken, n);
    };
    let clean = String(base).toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 28);
    clean = /^[a-z]/.test(clean) ? clean : `p_${clean}`.slice(0, 28);
    clean = clean.replace(/_+$/, '') || 'p';
    let name = clean;
    for (let n = 2; has(name) || ['start', 'post', 'hall', 'out'].includes(name); n++) {
        name = `${clean}${n}`;
    }
    return name;
};

/**
 * Where a figure is at a time: the last point of their last move begun by then (the student's start, or a person's or
 * the guards' own post, before any).
 *
 * @param {Object} ed The editor scene.
 * @param {string} who The figure.
 * @param {number} at The time (ms).
 * @returns {*} the path point
 */
export const endOf = (ed, who, at) => {
    let found = null;
    ed.moves.forEach((m) => {
        if (m.who === who && m.from <= at && (!found || m.from >= found.from)) {
            found = m;
        }
    });
    const path = found ? list(found.path) : [];
    if (path.length) {
        return copy(path[path.length - 1]);
    }
    return who === 'visitor' ? 'start' : 'post';
};

/**
 * A figure walking to beside someone: side by side along the way from where the figure is to them, the way added to the
 * scene unless it has one already.
 *
 * @param {Object} ed The editor scene.
 * @param {string} who The figure who walks.
 * @param {string} value The person or mark they end beside.
 * @param {number} at When the walk starts (ms).
 * @returns {{ed: Object, point: Object}} the scene with the way, and the path point
 */
export const besideWay = (ed, who, value, at) => {
    const from = endOf(ed, who, at);
    // A way runs between points of the scene: a mark, the student's start or one person. "post" is none (every figure
    // has its own, and the server refuses it), so a person at their post goes from themselves, and the guards, who are
    // two, from the student's start.
    let fromref = who !== 'guards' ? who : 'start';
    if (typeof from === 'string' && from !== 'post') {
        fromref = from;
    }
    const found = Object.keys(ed.dirs).find((d) => ed.dirs[d].from === fromref && ed.dirs[d].to === value);
    const dir = found || nameFor(`${fromref}_to_${value}`, Object.keys(ed.dirs));
    const next = found ? ed : addDir(ed, dir, fromref, value);
    return {ed: next, point: {beside: value, dir: dir}};
};

/**
 * A cut scene's id not yet taken, from its title: "Helmet on" → "helmet-on", then "helmet-on-2"...
 *
 * @param {string} title
 * @param {string[]} taken The activity's cut scene ids.
 * @returns {string}
 */
export const sceneIdFor = (title, taken) => {
    const clean = String(title).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 56)
        .replace(/-+$/, '') || 'cutscene';
    let id = clean;
    for (let n = 2; taken.includes(id) || BUILTINS.includes(id) || !SCENE_ID.test(id); n++) {
        id = `${clean}-${n}`;
    }
    return id;
};

/**
 * When a cut scene is deleted, a house rule whose reset showed it goes back to a fade (a rule must name a cut scene
 * there is).
 *
 * @param {Object} scene The room's scene (changed in place).
 * @param {string} id The cut scene gone.
 * @returns {number} how many rules changed
 */
export const forgetCutscene = (scene, id) => {
    let changed = 0;
    list(scene.houserules).forEach((r) => {
        if (isObj(r) && isObj(r.reset) && r.reset.cutscene === id) {
            r.reset = Object.assign({}, r.reset, {show: 'fade'});
            delete r.reset.cutscene;
            changed++;
        }
    });
    return changed;
};

/**
 * The places of a room a mark can name, and its cameras and doors, from the room's definition (the editor's presets
 * entry: spawns, spots, anchors, zones and roleplay, each also read under places; cameras and doors under places or at
 * the top) and the scene's objects. A place whose name is not a word ([A-Za-z0-9_-]) is left out (the script cannot
 * name it).
 *
 * @param {Object|null} def The room's definition.
 * @param {Object} scene The room's scene (its interactables and props are the objects).
 * @returns {{places: Object[], cameras: string[], doors: number}} places [{ref, kind, name, role?, place?}]
 */
export const roomOf = (def, scene) => {
    const d = isObj(def) ? def : {};
    const under = isObj(d.places) ? d.places : {};
    const of = (...keys) => {
        for (const k of keys) {
            if (Array.isArray(under[k])) {
                return under[k];
            }
            if (Array.isArray(d[k])) {
                return d[k];
            }
        }
        return [];
    };
    const places = [];
    const seen = new Set();
    const push = (p) => {
        if (PLACE_NAME.test(p.name) && !seen.has(p.ref)) {
            seen.add(p.ref);
            places.push(p);
        }
    };
    const named = (kind, items) => items.forEach((it) => {
        const name = isObj(it) ? String(it.name || it.id || '') : '';
        push({ref: `${kind}:${name}`, kind: kind, name: name});
    });
    named('spawn', of('spawns', 'spawn'));
    // A room's spots (not the editor's character spots, which carry 'spot': role-play sides and seats).
    named('spot', of('spots').filter((s) => isObj(s) && s.spot === undefined));
    named('anchor', of('anchors'));
    // Role-play places: both sides, by their roles.
    const pairs = of('roleplay');
    if (pairs.length) {
        pairs.forEach((pair) => {
            const name = isObj(pair) ? String(pair.name || '') : '';
            ['a', 'b'].forEach((side, i) => {
                if (isObj(pair[side])) {
                    const role = isObj(list(pair.roles)[i]) ? String(pair.roles[i].name || '') : '';
                    push({ref: `roleplay:${name}:${side}`, kind: 'roleplay', name: name, side: side, role: role,
                        place: String(pair.label || '')});
                }
            });
        });
    } else {
        list(d.spots).filter((s) => isObj(s) && /^roleplay:[^:]+:[ab]$/.test(String(s.spot))).forEach((s) => {
            const [, name, side] = String(s.spot).split(':');
            push({ref: s.spot, kind: 'roleplay', name: name, side: side, role: String(s.role || ''),
                place: String(s.place || '')});
        });
    }
    named('zone', of('zones'));
    list(scene && scene.interactables).concat(list(scene && scene.props)).forEach((o) => {
        if (isObj(o) && o.id) {
            push({ref: `object:${o.id}`, kind: 'object', name: String(o.id), label: String(o.name || o.id)});
        }
    });
    places.sort((a, b) => PLACE_KINDS.indexOf(a.kind) - PLACE_KINDS.indexOf(b.kind));
    const cameras = of('cameras').map((c) => (isObj(c) ? String(c.name || '') : '')).filter((c) => c !== '');
    return {places: places, cameras: cameras, doors: of('doors').length};
};

/** @var {string[]} The pose, gesture and dance names that have words in the lang file. */
const ACT_WORDS = ['armhold', 'push', 'fall', 'standup', 'heldwalk', 'shove', 'stumble'];
const GESTURE_WORDS = ['wave', 'point', 'nod', 'shake', 'shrug', 'beckon', 'handover'];
const DANCE_WORDS = ['wave', 'hattip', 'dab', 'horseride', 'macarena', 'letters', 'chicken', 'zombie', 'moonwalk',
    'twist', 'runningman', 'charleston', 'cancan', 'sprinkler', 'robot', 'disco', 'shuffle', 'spin', 'jump'];

/** @var {string[]} The words of the list view (editorcutsceneword_<key>). */
const WORD_KEYS = Object.keys(DEFAULT_WORDS);

/** @var {string[]} Lang strings (mod_vrroom), with the script check's problems (PROBLEM_KEYS), so none shows as an id. */
const STRINGS = ['editorcutscenes', 'editorcutscenes_help', 'editorcutscenechoose', 'editorcutscenenone',
    'editorcutscenenew', 'editorcutscenenewtitle', 'editorcutscenefromairport', 'editorcutscenebuiltinairport',
    'editorcutscenedelete', 'editorcutscenedeleted', 'editorcutscenetitle', 'editorcutsceneempty', 'editorcutscenemax',
    'editorcutscenefigures', 'editorcutscenestudent', 'editorcutsceneguards', 'editorcutscenebeatsof',
    'editorcutscenenobeats', 'editorcutscenekind', 'editorcutscenekind_walk', 'editorcutscenekind_stand',
    'editorcutscenekind_turn', 'editorcutscenekind_act', 'editorcutscenekind_gesture', 'editorcutscenekind_dance',
    'editorcutscenekind_say', 'editorcutscenekind_line', 'editorcutscenekind_door', 'editorcutscenewhere',
    'editorcutsceneface', 'editorcutscenewhat', 'editorcutscenetext', 'editorcutscenetarget', 'editorcutscenenoone',
    'editorcutscenestart', 'editorcutscenelength', 'editorcutsceneadd', 'editorcutsceneremove',
    'editorcutsceneremovebeat', 'editorcutsceneadded', 'editorcutsceneremoved', 'editorcutsceneplaces',
    'editorcutsceneplaceadd', 'editorcutsceneplacehere', 'editorcutsceneplaceclicked', 'editorcutsceneplacenone',
    'editorcutsceneplace_spawn', 'editorcutsceneplace_spot', 'editorcutsceneplace_anchor', 'editorcutsceneplace_zone',
    'editorcutsceneplace_object', 'editorcutsceneplace_roleplay', 'editorcutsceneplace_roleplayside',
    'editorcutscenebeside', 'editorcutscenenoface', 'editorcutscenescenerow', 'editorcutsceneend',
    'editorcutsceneguardsout', 'editorcutscenecameras', 'editorcutscenecamera', 'editorcutscenecamerahere',
    'editorcutscenecameraherewho', 'editorcutscenecameranamed', 'editorcutscenenocamera', 'editorcutscenelist',
    'editorcutsceneproblems', 'editorcutsceneok', 'editorcutscenepreview', 'editorcutscenepreview_help',
    'editorcutscenepreviewnone', 'editorcutscenecopyof']
    .concat(WORD_KEYS.map((k) => `editorcutsceneword_${k}`))
    .concat(ACT_WORDS.map((k) => `editorcutsceneact_${k}`))
    .concat(GESTURE_WORDS.map((k) => `editorcutscenegesture_${k}`))
    .concat(DANCE_WORDS.map((k) => `editorcutscenedance_${k}`))
    .concat(PROBLEM_KEYS);

/** @var {Object} The built-ins' lang strings. */
const BUILTIN_TITLES = {'airport-thrown-out': 'editorcutscenebuiltinairport'};

/** @var {string} The sessionStorage key of a draft to preview (the cmid follows): the viewer plays it once at load. */
export const PREVIEW_KEY = 'mod_vrroom_cutscene_preview_';

/** @var {Object} The words of each loaded lang string (shared by panels and pickers). */
const words = {};

/** @var {Promise|null} The lang strings, loaded once. */
let loading = null;

/**
 * Load the lang strings once.
 *
 * @returns {Promise<Object>}
 */
const loadStrings = () => {
    if (!loading) {
        loading = getStrings(STRINGS.map((key) => ({key: key, component: 'mod_vrroom'}))).then((values) => {
            STRINGS.forEach((key, i) => {
                words[key] = values[i];
            });
            return words;
        });
    }
    return loading;
};

/**
 * The cut scenes a rule's reset can show: the built-ins and the activity's own, by title.
 *
 * @param {Object} scene The room's scene.
 * @returns {Array[]} [[name, title]]
 */
const choicesOf = (scene) => BUILTINS.map((n) => [n, words[BUILTIN_TITLES[n]] || readable(n)])
    .concat(list(scene && scene.cutscenes).filter((c) => isObj(c) && c.id)
        .map((c) => [String(c.id), String(c.title || '').trim() || readable(c.id)]));

/**
 * A cut scene chooser: a labelled select of the built-in cut scenes and the activity's own, by title, and '' for none.
 * VR Room's story editor and the house rules mount it.
 *
 * @param {HTMLElement} container Where it goes (appended).
 * @param {Object} options {scene (the room's scene), current (a name or ''), onChange(name), key (data-key, optional),
 *     label (the label's text, optional)}
 * @returns {{element: HTMLElement, set: Function, refresh: Function}}
 */
export const picker = (container, options) => {
    let scene = options.scene || {};
    let current = String(options.current || '');
    const wrap = document.createElement('label');
    wrap.className = 'vrroom-cutscene-picker d-flex flex-column small me-2 mb-1';
    const text = document.createElement('span');
    const select = document.createElement('select');
    select.className = 'form-select form-select-sm';
    if (options.key) {
        select.dataset.key = options.key;
    }
    wrap.append(text, select);
    const draw = () => {
        text.textContent = options.label || words.editorcutscenechoose || '';
        const choices = [['', words.editorcutscenenone || '']].concat(choicesOf(scene));
        // A name no longer offered (a deleted scene) stays shown, so the select says what is stored.
        if (current && !choices.some(([v]) => v === current)) {
            choices.push([current, readable(current)]);
        }
        select.replaceChildren();
        choices.forEach(([v, label]) => select.add(new Option(label, v, false, v === current)));
    };
    select.addEventListener('change', () => {
        current = select.value;
        if (typeof options.onChange === 'function') {
            options.onChange(current);
        }
    });
    draw();
    loadStrings().then(() => {
        draw();
        return null;
    }).catch(() => null);
    if (container) {
        container.append(wrap);
    }
    return {
        element: wrap,
        set: (name) => {
            current = String(name || '');
            draw();
        },
        refresh: (next) => {
            scene = next || scene;
            draw();
        },
    };
};

/**
 * Seconds typed into a field as ms within the scene's time, or null.
 *
 * @param {string} value
 * @returns {number|null}
 */
const msOf = (value) => {
    const n = Number(value);
    return String(value).trim() !== '' && Number.isFinite(n) ? Math.min(LIMITS.time, Math.max(0, Math.round(n * 1000)))
        : null;
};

/**
 * Set up the cut scenes panel.
 *
 * @param {HTMLElement} region Where it goes.
 * @param {Object} model The editor model.
 * @param {Object} context The editor context {presets, info: {cutscenepreviewurl?}}
 * @param {Object} deps {announce(text), viewPose() → {position, look, feet?}|null (the editor's 3D view now),
 *     lastPoint() → [x, y, z]|null (the point last clicked in the room), cmid, previewUrl}; all but announce optional.
 * @returns {{refresh: Function}}
 */
export const init = (region, model, context, deps) => {
    const str = words;
    let ready = false;
    // The cut scene being edited (its id), and each figure's chosen kind of beat to add.
    let currentid = '';
    const kinds = new Map();
    const sceneNow = () => model.getActiveScene();
    const defOf = (scene) => {
        const env = scene && scene.environment;
        return env && env.type === 'pack' ? (context.presets || {})[`${env.pack}/${env.room}`] || null : null;
    };
    const entriesOf = (scene) => list(scene && scene.cutscenes).filter(isObj);
    const entryOf = (scene) => {
        const entries = entriesOf(scene);
        return entries.find((e) => e.id === currentid) || entries[0] || null;
    };
    const announce = (text) => (deps && deps.announce ? deps.announce(text) : null);
    const pose = () => (deps && typeof deps.viewPose === 'function' ? deps.viewPose() : null);
    const clicked = () => (deps && typeof deps.lastPoint === 'function' ? deps.lastPoint() : null);
    const r3 = (n) => Math.round(Number(n) * 1000) / 1000;
    const point3 = (p) => (Array.isArray(p) && p.length >= 3 && p.slice(0, 3).every((n) => Number.isFinite(Number(n)))
        ? p.slice(0, 3).map(r3) : null);

    const change = (label, mutate) => {
        const scene = sceneNow();
        if (!scene) {
            return false;
        }
        return model.transact(label, (draft) => {
            const target = findScene(draft, scene.id);
            return target ? mutate(target) : false;
        });
    };
    /**
     * Change the cut scene being edited through the model functions: fn gets its editor scene and returns the new one
     * (or null for no change).
     *
     * @param {Function} fn
     * @returns {boolean}
     */
    const update = (fn) => change(str.editorcutscenes, (target) => {
        const entries = entriesOf(target);
        const i = entries.findIndex((e) => e.id === currentid);
        if (i < 0) {
            return false;
        }
        const next = fn(fromScript(entries[i].script, entries[i].id, entries[i].title));
        if (!next) {
            return false;
        }
        target.cutscenes = entries.slice();
        target.cutscenes[i] = toEntry(next);
        return true;
    });

    // The names everything is shown by.
    const namesOf = (scene, room) => {
        const who = {visitor: str.editorcutscenestudent, guards: str.editorcutsceneguards};
        list(scene.characters).forEach((c) => {
            if (isObj(c) && c.id) {
                who[c.id] = String(c.name || c.id);
            }
        });
        const places = {};
        // In a sentence a scene object is "the Fire helmet", not the place list's "By the object: Fire helmet".
        const placewords = {};
        room.places.forEach((p) => {
            places[p.ref] = placeLabel(p);
            placewords[p.ref] = p.kind === 'object' ? fill(str.editorcutsceneword_object, p.label || p.name) : places[p.ref];
        });
        const w = {};
        WORD_KEYS.forEach((k) => {
            w[k] = str[`editorcutsceneword_${k}`];
        });
        const poses = {};
        ACTS.concat(GESTURES, DANCES).forEach((n) => {
            poses[n] = poseWords(n);
        });
        return {who: who, places: places, placewords: placewords, words: w, poses: poses};
    };
    const poseWords = (n, kind = '') => {
        const k = kind || ['act', 'gesture'].find((c) => str[`editorcutscene${c}_${n}`]) || 'dance';
        return str[`editorcutscene${k}_${n}`] || readable(n);
    };
    const placeLabel = (p) => {
        if (p.kind === 'roleplay') {
            const place = p.place || readable(p.name);
            return p.role ? fill(str.editorcutsceneplace_roleplay, {place: place, role: p.role})
                : fill(str.editorcutsceneplace_roleplayside, {place: place, side: String(p.side || '').toUpperCase()});
        }
        return fill(str[`editorcutsceneplace_${p.kind}`] || '{$a}', p.label || readable(p.name));
    };

    // Form controls: each labelled.
    const el = (tag, cls, text) => {
        const e = document.createElement(tag);
        if (cls) {
            e.className = cls;
        }
        if (text !== undefined) {
            e.textContent = text;
        }
        return e;
    };
    const field = (labeltext, control) => {
        const wrap = el('label', 'd-flex flex-column small me-2 mb-1');
        wrap.append(labeltext, control);
        return wrap;
    };
    const select = (key, options, value, onchange) => {
        const s = el('select', 'form-select form-select-sm');
        s.dataset.key = key;
        options.forEach(([v, label]) => s.add(new Option(label, v, false, v === value)));
        if (onchange) {
            s.addEventListener('change', () => onchange(s.value));
        }
        return s;
    };
    const input = (key, value, onchange, type = 'text', attrs = {}) => {
        const i = el('input', 'form-control form-control-sm');
        i.type = type;
        i.value = value;
        i.dataset.key = key;
        Object.assign(i, attrs);
        if (onchange) {
            i.addEventListener('change', () => onchange(i.value));
        }
        return i;
    };
    const seconds = (key, ms, onchange) => input(key, ms === null || ms === undefined ? '' : String(ms / 1000), onchange,
        'number', {min: 0, max: LIMITS.time / 1000, step: 0.1});
    const button = (action, text, onclick, cls = 'btn btn-sm btn-outline-secondary') => {
        const b = el('button', cls, text);
        b.type = 'button';
        b.dataset.action = action;
        b.addEventListener('click', onclick);
        return b;
    };

    // The cut scenes of the activity: New, Start from the airport, Delete, the title.
    const addScene = (ed, label) => {
        const scene = sceneNow();
        if (!scene || entriesOf(scene).length >= LIMITS.scenes) {
            announce(str.editorcutscenemax);
            return;
        }
        const id = sceneIdFor(ed.title, entriesOf(scene).map((e) => e.id));
        ed.id = id;
        if (change(label, (target) => {
            target.cutscenes = entriesOf(target).concat([toEntry(ed)]);
            return true;
        })) {
            currentid = id;
            refresh();
            announce(fill(str.editorcutsceneadded, ed.title));
        }
    };
    const removeScene = (entry) => {
        if (change(str.editorcutscenedelete, (target) => {
            target.cutscenes = entriesOf(target).filter((e) => e.id !== entry.id);
            forgetCutscene(target, entry.id);
            return true;
        })) {
            currentid = '';
            announce(fill(str.editorcutscenedeleted, entry.title || entry.id));
        }
    };

    // The beats' choices.
    const marksOf = (ed) => Object.keys(ed.marks);
    const oneFigures = (figs, except) => figs.filter((f) => f !== 'guards' && f !== except);
    const whereChoices = (ed, who, room, names) => {
        const say = wordsOf(ed, names);
        const out = [['mark:start', say.w.start]];
        if (who !== 'visitor') {
            out.push(['mark:post', say.w.post]);
        }
        marksOf(ed).forEach((m) => out.push([`mark:${m}`, say.mark(m)]));
        const marked = new Set(marksOf(ed).map((m) => refOfMark(ed.marks[m])).filter(Boolean));
        room.places.filter((p) => !marked.has(p.ref)).forEach((p) => out.push([`place:${p.ref}`, placeLabel(p)]));
        oneFigures(figuresIn(ed), who).forEach((f) => out.push([`beside:${f}`, fill(str.editorcutscenebeside,
            say.who(f))]));
        const here = pose();
        if (here && point3(here.feet)) {
            out.push(['here', str.editorcutsceneplacehere]);
        }
        if (point3(clicked())) {
            out.push(['clicked', str.editorcutsceneplaceclicked]);
        }
        return out;
    };
    // A mark in words (as the list view says it).
    const markWord = (ed, m, names) => wordsOf(ed, names).mark(m);
    const faceChoices = (ed, who, names, doorway) => {
        const say = wordsOf(ed, names);
        const out = [];
        const towards = (r) => out.push([JSON.stringify({towards: r}), say.face({towards: r})]);
        marksOf(ed).forEach(towards);
        towards('start');
        oneFigures(figuresIn(ed), who).forEach(towards);
        (doorway ? DOORWAY_DIRS : []).concat(Object.keys(ed.dirs)).forEach((d) => {
            [d, {turn: d}, {going: d}, {back: d}].forEach((f) => out.push([JSON.stringify(f), say.face(f)]));
        });
        return out;
    };
    // When a figure's beats end (the default start of the next).
    const lastOf = (ed, who) => ed.moves.filter((m) => m.who === who).map((m) => m.to)
        .concat(ed.cues.filter((c) => c.who === who && c.end === undefined).map((c) => c.at)).reduce((a, b) => Math.max(a, b),
            0);
    /**
     * A where choice made into a path point, adding the mark or the way it needs.
     *
     * @param {Object} ed
     * @param {string} who
     * @param {string} choice
     * @param {number} at
     * @param {Object} room
     * @returns {{ed: Object, point: *}|null}
     */
    const pointOf = (ed, who, choice, at, room) => {
        const [kind, ...rest] = String(choice).split(':');
        const value = rest.join(':');
        if (kind === 'mark') {
            return {ed: ed, point: value};
        }
        if (kind === 'place') {
            const p = room.places.find((x) => x.ref === value);
            const existing = marksOf(ed).find((m) => refOfMark(ed.marks[m]) === value);
            if (existing) {
                return {ed: ed, point: existing};
            }
            const name = nameFor(p ? `${p.name}${p.side ? `_${p.side}` : ''}` : value, ed.marks);
            return {ed: addMark(ed, name, markOfRef(value)), point: name};
        }
        if (kind === 'here' || kind === 'clicked') {
            const at3 = point3(kind === 'here' ? (pose() || {}).feet : clicked());
            if (!at3) {
                return null;
            }
            const name = nameFor('point', ed.marks);
            return {ed: addMark(ed, name, {at: at3}), point: name};
        }
        if (kind === 'beside') {
            return besideWay(ed, who, value, at);
        }
        return null;
    };

    // One beat added from a figure's form.
    const addBeatFrom = (who, form, room) => {
        const val = (k) => {
            const c = form.querySelector(`[data-name="${k}"]`);
            return c ? c.value : '';
        };
        const kind = val('kind');
        const start = msOf(val('start'));
        const length = msOf(val('length'));
        if (start === null) {
            return;
        }
        let label = '';
        const ok = update((ed) => {
            let next = ed;
            if (kind === 'walk' || kind === 'stand' || kind === 'turn') {
                const to = Math.min(LIMITS.time, start + Math.max(100, length || 1000));
                let path;
                if (kind === 'turn') {
                    path = [endOf(ed, who, start)];
                } else {
                    const made = pointOf(ed, who, val('where'), start, room);
                    if (!made) {
                        return null;
                    }
                    next = made.ed;
                    path = kind === 'walk' ? [endOf(ed, who, start), made.point] : [made.point];
                }
                let face;
                try {
                    face = JSON.parse(val('face'));
                } catch (e) {
                    return null;
                }
                next = addMove(next, {who: who, from: start, to: to, path: path, face: face});
            } else if (kind === 'act' || kind === 'gesture' || kind === 'dance') {
                const cue = {at: start, who: who, [kind]: val('what')};
                if (kind !== 'dance' && val('target')) {
                    cue.target = val('target');
                }
                next = addCue(next, cue);
            } else if (kind === 'say') {
                const text = val('text').trim().slice(0, LIMITS.say);
                if (!text) {
                    return null;
                }
                next = addCue(next, {at: start, who: who, say: {text: text}});
            } else if (kind === 'line') {
                next = addCue(next, {at: start, who: who, say: 'line'});
            } else if (kind === 'door') {
                const door = val('what');
                next = addCue(next, door === 'closenow' ? {at: start, door: 'close', instant: true} : {at: start, door: door});
            } else {
                return null;
            }
            const names = namesOf(sceneNow(), room);
            const lines = beatsInWords(next, names);
            const added = lines.filter((l) => !beatsInWords(ed, names).some((o) => o.text === l.text));
            label = added.length ? added[0].text : '';
            return next;
        });
        if (ok) {
            announce(fill(str.editorcutsceneadded, label));
        }
    };

    // A figure's add form: the kind, then the fields that kind needs.
    // The add form's where and which way to face (a walk, a stand, a turn): false when there is nothing to face.
    const placeFields = (form, {ed, who, room, names, doorway, kind, k, named}) => {
        let addable = true;
        if (kind === 'walk' || kind === 'stand') {
            form.append(field(str.editorcutscenewhere, named(select(k('where'), whereChoices(ed, who, room, names), ''),
                'where')));
        }
        if (kind === 'walk' || kind === 'stand' || kind === 'turn') {
            const faces = faceChoices(ed, who, names, doorway);
            if (faces.length) {
                form.append(field(str.editorcutsceneface, named(select(k('face'), faces, ''), 'face')));
            } else {
                addable = false;
                form.append(el('p', 'small text-warning-emphasis mb-1 me-2', str.editorcutscenenoface));
            }
        }
        return addable;
    };

    // The add form's pose, gesture, dance or door, whom or what at, and the words said.
    const detailFields = (form, {ed, who, names, kind, k, named}) => {
        if (kind === 'act' || kind === 'gesture' || kind === 'dance' || kind === 'door') {
            const source = ({act: ACTS, gesture: GESTURES, dance: DANCES})[kind] || ['open', 'close', 'closenow', 'shut'];
            const opts = kind === 'door' ? source.map((n) => [n, names.words[`doors${n}`]])
                : source.map((n) => [n, poseWords(n, kind)]);
            form.append(field(str.editorcutscenewhat, named(select(k('what'), opts, ''), 'what')));
        }
        if (kind === 'act' || kind === 'gesture') {
            const targets = [['', str.editorcutscenenoone]].concat(oneFigures(figuresIn(ed), who)
                .map((f) => [f, names.who[f] || readable(f)]));
            if (kind === 'gesture') {
                marksOf(ed).forEach((m) => targets.push([m, markWord(ed, m, names)]));
            }
            form.append(field(str.editorcutscenetarget, named(select(k('target'), targets, ''), 'target')));
        }
        if (kind === 'say') {
            form.append(field(str.editorcutscenetext, named(input(k('text'), '', null, 'text',
                {maxLength: LIMITS.say}), 'text')));
        }
    };

    const addForm = (ed, who, room, names, doorway) => {
        const form = el('div', 'd-flex flex-wrap align-items-end vrroom-cutscene-addbeat');
        form.dataset.figure = who;
        const k = (n) => `${currentid}-${who}-add-${n}`;
        const one = who !== 'guards';
        const doorkinds = doorway ? ['door'] : [];
        const kindlist = who === 'scene' ? doorkinds
            : ['walk', 'stand', 'turn', 'act', 'gesture', 'dance'].concat(one ? ['say', 'line'] : []);
        if (!kindlist.length) {
            return form;
        }
        const kind = kindlist.includes(kinds.get(who)) ? kinds.get(who) : kindlist[0];
        const kindselect = select(k('kind'), kindlist.map((x) => [x, str[`editorcutscenekind_${x}`]]), kind, (v) => {
            kinds.set(who, v);
            const again = addForm(ed, who, room, names, doorway);
            form.replaceWith(again);
            const focus = again.querySelector('[data-name="kind"]');
            if (focus) {
                focus.focus();
            }
        });
        kindselect.dataset.name = 'kind';
        form.append(field(str.editorcutscenekind, kindselect));
        const named = (control, name) => {
            control.dataset.name = name;
            return control;
        };
        const addable = placeFields(form, {ed, who, room, names, doorway, kind, k, named});
        detailFields(form, {ed, who, names, kind, k, named});
        form.append(field(str.editorcutscenestart, named(seconds(k('start'), who === 'scene' ? 0 : lastOf(ed, who)),
            'start')));
        if (kind === 'walk' || kind === 'stand' || kind === 'turn') {
            form.append(field(str.editorcutscenelength, named(seconds(k('length'), 1500), 'length')));
        }
        const add = button('vrroom-cutscene-addbeat', str.editorcutsceneadd, () => addBeatFrom(who, form, room),
            'btn btn-sm btn-secondary mb-1');
        add.dataset.key = k('button');
        add.disabled = !addable;
        form.append(add);
        return form;
    };

    // One beat in a figure's list: its words, its times, Remove.
    const beatRow = (ed, line) => {
        const li = el('li', 'd-flex flex-wrap align-items-end py-1 border-bottom');
        const k = (n) => `${currentid}-${line.kind}-${line.index}-${n}`;
        const textid = `${region.id || 'vrroom-editor-cutscenes'}-${k('text')}`;
        const text = el('span', 'me-2 mb-1 flex-grow-1', line.text);
        text.id = textid;
        li.append(text);
        const beat = ({move: ed.moves, cue: ed.cues})[line.kind] ? ({move: ed.moves, cue: ed.cues})[line.kind][line.index]
            : ed.shots[line.index];
        const isCue = line.kind === 'cue';
        const startms = isCue ? beat.at : beat.from;
        const start = seconds(k('start'), startms, (v) => {
            const ms = msOf(v);
            if (ms !== null) {
                update((e) => retimeBeat(e, line.kind, line.index, ms, isCue ? 0 : Math.min(LIMITS.time,
                    ms + (beat.to - beat.from))));
            }
        });
        start.setAttribute('aria-describedby', textid);
        li.append(field(str.editorcutscenestart, start));
        if (!isCue) {
            const length = seconds(k('length'), beat.to - beat.from, (v) => {
                const ms = msOf(v);
                if (ms !== null && ms > 0) {
                    update((e) => retimeBeat(e, line.kind, line.index, beat.from, Math.min(LIMITS.time, beat.from + ms)));
                }
            });
            length.setAttribute('aria-describedby', textid);
            li.append(field(str.editorcutscenelength, length));
        }
        const remove = button('vrroom-cutscene-removebeat', str.editorcutsceneremove, () => {
            if (update((e) => removeBeat(e, line.kind, line.index))) {
                announce(fill(str.editorcutsceneremoved, line.text));
            }
        }, 'btn btn-sm btn-outline-danger mb-1');
        remove.setAttribute('aria-label', fill(str.editorcutsceneremovebeat, line.text));
        remove.dataset.key = k('remove');
        li.append(remove);
        return li;
    };

    // The figures: the student always; the guards and the room's people ticked in or out.
    const figuresBox = (ed, scene, names) => {
        const box = el('fieldset', 'small mb-2');
        box.append(el('legend', 'h6 mb-1', str.editorcutscenefigures));
        const now = figuresIn(ed);
        const people = [['visitor', names.who.visitor], ['guards', names.who.guards]].concat(list(scene.characters)
            .filter((c) => isObj(c) && /^[A-Za-z0-9_-]{1,64}$/.test(String(c.id)) && c.id !== 'visitor' && c.id !== 'guards')
            .map((c) => [String(c.id), names.who[c.id]]));
        people.forEach(([who, name]) => {
            const label = el('label', 'form-check form-check-inline');
            const cb = el('input', 'form-check-input');
            cb.type = 'checkbox';
            cb.checked = now.includes(who);
            cb.disabled = who === 'visitor' || (!cb.checked && now.length >= LIMITS.figures);
            cb.dataset.key = `${currentid}-figure-${who}`;
            cb.addEventListener('change', () => {
                const on = cb.checked;
                if (update((e) => (on ? addMove(e, {who: who, from: 0, to: 1000, path: ['post'],
                    face: {towards: 'visitor'}}) : removeFigure(e, who)))) {
                    announce(fill(on ? str.editorcutsceneadded : str.editorcutsceneremoved, name));
                }
            });
            label.append(cb, el('span', 'form-check-label', name));
            box.append(label);
        });
        return box;
    };

    // The places the scene's beats name: each with Remove, and Add a place.
    const placesBox = (ed, room, names) => {
        const box = el('fieldset', 'small mb-2');
        box.append(el('legend', 'h6 mb-1', str.editorcutsceneplaces));
        const ul = el('ul', 'list-unstyled mb-1');
        marksOf(ed).forEach((m) => {
            const li = el('li', 'd-flex align-items-center gap-2');
            const word = markWord(ed, m, names);
            li.append(el('span', '', word));
            const remove = button('vrroom-cutscene-removeplace', str.editorcutsceneremove, () => {
                if (update((e) => removeBeat(e, 'mark', m))) {
                    announce(fill(str.editorcutsceneremoved, word));
                }
            }, 'btn btn-sm btn-link p-0');
            remove.setAttribute('aria-label', fill(str.editorcutsceneremovebeat, word));
            remove.dataset.key = `${currentid}-mark-${m}-remove`;
            li.append(remove);
            ul.append(li);
        });
        if (!marksOf(ed).length) {
            ul.append(el('li', 'text-body-secondary', str.editorcutsceneplacenone));
        }
        box.append(ul);
        const choices = whereChoices(ed, 'visitor', room, names).filter(([v]) => /^(place|here|clicked):?/.test(v));
        if (choices.length) {
            const row = el('div', 'd-flex flex-wrap align-items-end');
            const s = select(`${currentid}-placeadd`, choices, '');
            row.append(field(str.editorcutsceneplaceadd, s));
            row.append(button('vrroom-cutscene-addplace', str.editorcutsceneadd, () => {
                const label = (choices.find(([v]) => v === s.value) || ['', ''])[1];
                if (update((e) => {
                    const made = pointOf(e, 'visitor', s.value, 0, room);
                    return made ? made.ed : null;
                })) {
                    announce(fill(str.editorcutsceneadded, label));
                }
            }, 'btn btn-sm btn-secondary mb-1'));
            box.append(row);
        }
        return box;
    };

    // The camera row: each shot, and Add a shot.
    const camerasBox = (ed, room, names, lines, doorway) => {
        const box = el('section', 'mb-2');
        const h = el('h4', 'h6 mb-1', str.editorcutscenecameras);
        h.id = `${region.id || 'vrroom-editor-cutscenes'}-cameras`;
        box.append(h);
        const ul = el('ul', 'list-unstyled mb-1');
        ul.setAttribute('aria-labelledby', h.id);
        // A timeline: the rows are in time order, which is their meaning (not a sortable table).
        lines.filter((l) => l.kind === 'shot').forEach((l) => ul.append(beatRow(ed, l)));
        box.append(ul);
        const opts = room.cameras.map((c) => [JSON.stringify({camera: c}), fill(str.editorcutscenecameranamed, c)]);
        if (pose() && point3(pose().position) && point3(pose().look)) {
            opts.push([JSON.stringify({here: true}), str.editorcutscenecamerahere]);
            oneFigures(figuresIn(ed), '').forEach((f) => opts.push([JSON.stringify({here: true, who: f}),
                fill(str.editorcutscenecameraherewho, names.who[f] || readable(f))]));
        }
        if (doorway) {
            DOORWAY_SHOTS.forEach((s) => opts.push([JSON.stringify({shot: s}), names.words[`shot${s}`]]));
        }
        if (!opts.length) {
            box.append(el('p', 'small text-body-secondary mb-1', str.editorcutscenenocamera));
            return box;
        }
        const form = el('div', 'd-flex flex-wrap align-items-end');
        const which = select(`${currentid}-shot-which`, opts, '');
        const last = ed.shots.reduce((a, s) => Math.max(a, s.to), 0);
        const start = seconds(`${currentid}-shot-start`, last);
        const length = seconds(`${currentid}-shot-length`, 2000);
        form.append(field(str.editorcutscenecamera, which), field(str.editorcutscenestart, start),
            field(str.editorcutscenelength, length));
        form.append(button('vrroom-cutscene-addshot', str.editorcutsceneadd, () => {
            const from = msOf(start.value);
            const len = msOf(length.value);
            if (from === null || !len) {
                return;
            }
            const choice = JSON.parse(which.value);
            const shot = {from: from, to: Math.min(LIMITS.time, from + len)};
            if (choice.here) {
                const p = pose();
                if (!p || !point3(p.position) || !point3(p.look)) {
                    return;
                }
                shot.view = {position: point3(p.position), look: choice.who ? {who: choice.who}
                    : point3(p.look)};
            } else {
                Object.assign(shot, choice);
            }
            if (update((e) => (from < shot.to ? addShot(e, shot) : null))) {
                announce(fill(str.editorcutsceneadded, which.options[which.selectedIndex].text));
            }
        }, 'btn btn-sm btn-secondary mb-1'));
        box.append(form);
        return box;
    };

    // The list view: the whole scene in words, in time order; only lines that changed are replaced, so a screen
    // reader says what was added rather than the whole list again.
    let listview = null;
    const drawList = (lines) => {
        if (!listview) {
            listview = el('ol', 'small mb-2 vrroom-cutscene-list');
            listview.setAttribute('aria-live', 'polite');
            listview.setAttribute('aria-relevant', 'additions text');
            // It scrolls: reachable by keyboard.
            listview.tabIndex = 0;
        }
        const want = lines.map((l) => l.text);
        Array.from(listview.children).forEach((li) => {
            if (!want.includes(li.textContent)) {
                li.remove();
            }
        });
        want.forEach((text, i) => {
            const at = listview.children[i];
            if (!at || at.textContent !== text) {
                listview.insertBefore(el('li', '', text), at || null);
            }
        });
        while (listview.children.length > want.length) {
            listview.lastElementChild.remove();
        }
        return listview;
    };

    // Preview: the draft into sessionStorage, the viewer opened in a new tab (it plays the draft once at load).
    const previewUrl = () => String((context.info && context.info.cutscenepreviewurl) || context.cutscenepreviewurl
        || (deps && deps.previewUrl) || '');
    const cmidOf = () => Number((deps && deps.cmid) || context.cmid || (context.info && context.info.cmid) || 0);
    const preview = (entry, scene) => {
        const url = previewUrl();
        if (!url) {
            return;
        }
        const rules = list(scene.houserules);
        // The guards, the line and the camera set of the rule that shows it (else the first rule), as the reset would.
        const rule = rules.find((r) => isObj(r) && isObj(r.reset) && r.reset.cutscene === entry.id) || rules[0] || null;
        const reset = rule && isObj(rule.reset) ? rule.reset : {};
        try {
            window.sessionStorage.setItem(PREVIEW_KEY + cmidOf(), JSON.stringify({id: entry.id, title: entry.title,
                script: entry.script, scene: scene.id, rule: rule ? rule.id : '',
                enforcers: rule ? list(rule.enforcers) : [], line: String(reset.line || ''),
                cameras: String(reset.cameras || ''), landing: reset.landing || null, made: Date.now()}));
        } catch (e) {
            return;
        }
        const target = new URL(url, window.location.href);
        target.searchParams.set('cutscenepreview', '1');
        // Not noopener: a tab opened that way gets no copy of this tab's sessionStorage. The opener is cut after.
        const tab = window.open(target.href, '_blank');
        if (tab) {
            tab.opener = null;
        }
    };

    // The chooser of the activity's cut scenes, New, and the copy of the airport throw-out.
    const chooser = (entries) => {
        const top = el('div', 'd-flex flex-wrap align-items-end mb-2');
        if (entries.length) {
            top.append(field(str.editorcutscenechoose, select('cutscene-choose', entries.map((e) => [e.id,
                String(e.title || '').trim() || readable(e.id)]), currentid, (v) => {
                currentid = v;
                refresh();
            })));
        } else {
            top.append(el('p', 'small text-body-secondary mb-1 me-2', str.editorcutsceneempty));
        }
        const full = entries.length >= LIMITS.scenes;
        const newbutton = button('vrroom-cutscene-new', str.editorcutscenenew,
            () => addScene(blankScene('', str.editorcutscenenewtitle), str.editorcutscenenew),
            'btn btn-sm btn-secondary mb-1 me-2');
        newbutton.dataset.key = 'cutscene-new';
        newbutton.disabled = full;
        const airport = button('vrroom-cutscene-fromairport', str.editorcutscenefromairport,
            () => addScene(fromBuiltin('airport-thrown-out', '', fill(str.editorcutscenecopyof, str.editorcutscenebuiltinairport)),
                str.editorcutscenefromairport),
            'btn btn-sm btn-outline-secondary mb-1 me-2');
        airport.dataset.key = 'cutscene-fromairport';
        airport.disabled = full;
        top.append(newbutton, airport);
        return top;
    };

    // What stops the scene playing, in words, and the Preview button (only when nothing does).
    const problemsAndPreview = (entry, scene) => {
        const out = [];
        // What stops it playing, in words.
        const problems = validateScript(entry.script);
        const ph = el('h4', 'h6 mb-1', problems.length ? str.editorcutsceneproblems : str.editorcutsceneok);
        out.push(ph);
        if (problems.length) {
            const ul = el('ul', 'small text-warning-emphasis mb-2 vrroom-cutscene-problems');
            problems.forEach((p) => ul.append(el('li', '', problemText(p, str))));
            out.push(ul);
        }

        // Preview.
        const foot = el('div', 'd-flex flex-wrap align-items-center gap-2');
        const url = previewUrl();
        const play = button('vrroom-cutscene-preview', str.editorcutscenepreview, () => preview(entry, scene),
            'btn btn-sm btn-primary');
        play.dataset.key = `${currentid}-preview`;
        play.disabled = !url || problems.length > 0;
        const help = el('span', 'small text-body-secondary', url ? str.editorcutscenepreview_help
            : str.editorcutscenepreviewnone);
        help.id = `${region.id || 'vrroom-editor-cutscenes'}-previewhelp`;
        play.setAttribute('aria-describedby', help.id);
        foot.append(play, help);
        out.push(foot);
        return out;
    };

    const refresh = () => {
        if (!ready) {
            return;
        }
        const scene = sceneNow();
        const env = scene && scene.environment;
        const room = !!env && env.type !== 'panorama';
        const focused = region.contains(document.activeElement) && document.activeElement.dataset
            ? document.activeElement.dataset.key : '';
        region.classList.toggle('d-none', !room);
        region.replaceChildren();
        if (!room) {
            return;
        }
        const heading = el('h3', 'h6 mt-2 mb-1', str.editorcutscenes);
        heading.id = (region.id || 'vrroom-editor-cutscenes') + '-heading';
        region.setAttribute('aria-labelledby', heading.id);
        region.append(heading, el('p', 'small text-body-secondary mb-1', str.editorcutscenes_help));
        const entries = entriesOf(scene);
        const entry = entryOf(scene);
        currentid = entry ? entry.id : '';
        const roomnow = roomOf(defOf(scene), scene);
        const names = namesOf(scene, roomnow);

        region.append(chooser(entries));
        if (!entry) {
            listview = null;
            restore(focused);
            return;
        }
        const ed = fromScript(entry.script, entry.id, entry.title);
        const doorway = roomnow.doors > 0 || needsOf(toScript(ed)).doors > 0;
        const lines = beatsInWords(ed, names);

        const titlerow = el('div', 'd-flex flex-wrap align-items-end mb-2');
        titlerow.append(field(str.editorcutscenetitle, input(`${currentid}-title`, entry.title || '', (v) => {
            change(str.editorcutscenetitle, (target) => {
                const e = entriesOf(target).find((x) => x.id === currentid);
                if (!e) {
                    return false;
                }
                e.title = v.trim().slice(0, LIMITS.title);
                return true;
            });
        }, 'text', {maxLength: LIMITS.title})));
        const del = button('vrroom-cutscene-delete', str.editorcutscenedelete, () => removeScene(entry),
            'btn btn-sm btn-outline-danger mb-1');
        del.dataset.key = `${currentid}-delete`;
        titlerow.append(del);
        region.append(titlerow);

        region.append(figuresBox(ed, scene, names), placesBox(ed, roomnow, names));

        // Each figure's beats, then the scene's own (doors, end, guards out).
        figuresIn(ed).forEach((who) => {
            const section = el('section', 'mb-2 vrroom-cutscene-figure');
            section.dataset.figure = who;
            const h = el('h4', 'h6 mb-1', fill(str.editorcutscenebeatsof, names.who[who] || readable(who)));
            h.id = `${region.id || 'vrroom-editor-cutscenes'}-${currentid}-${who}`;
            section.append(h);
            const ul = el('ul', 'list-unstyled mb-1');
            ul.setAttribute('aria-labelledby', h.id);
            // A timeline: the rows are in time order, which is their meaning (not a sortable table).
            const mine = lines.filter((l) => l.kind !== 'shot' && l.who === who);
            mine.forEach((l) => ul.append(beatRow(ed, l)));
            if (!mine.length) {
                ul.append(el('li', 'small text-body-secondary', str.editorcutscenenobeats));
            }
            section.append(ul, addForm(ed, who, roomnow, names, doorway));
            region.append(section);
        });
        const scenerow = el('section', 'mb-2 vrroom-cutscene-figure');
        const sh = el('h4', 'h6 mb-1', str.editorcutscenescenerow);
        sh.id = `${region.id || 'vrroom-editor-cutscenes'}-${currentid}-scene`;
        scenerow.append(sh);
        const sceneul = el('ul', 'list-unstyled mb-1');
        sceneul.setAttribute('aria-labelledby', sh.id);
        lines.filter((l) => l.kind === 'cue' && ed.cues[l.index].door !== undefined).forEach((l) => sceneul
            .append(beatRow(ed, l)));
        scenerow.append(sceneul);
        const times = el('div', 'd-flex flex-wrap align-items-end');
        const end = ed.cues.find((c) => c.end === true);
        times.append(field(str.editorcutsceneend, seconds(`${currentid}-end`, end ? end.at : null, (v) => {
            const ms = msOf(v);
            if (ms !== null) {
                update((e) => setEnd(e, ms));
            }
        })));
        if (doorway && figuresIn(ed).includes('guards')) {
            times.append(field(str.editorcutsceneguardsout, seconds(`${currentid}-guardsout`, ed.guardsout, (v) => {
                update((e) => setGuardsOut(e, msOf(v)));
            })));
        }
        scenerow.append(times, addForm(ed, 'scene', roomnow, names, doorway));
        region.append(scenerow);

        region.append(camerasBox(ed, roomnow, names, lines, doorway));

        // The whole scene in words.
        const lh = el('h4', 'h6 mb-1', str.editorcutscenelist);
        lh.id = `${region.id || 'vrroom-editor-cutscenes'}-list`;
        const ol = drawList(lines);
        ol.setAttribute('aria-labelledby', lh.id);
        region.append(lh, ol);

        region.append(...problemsAndPreview(entry, scene));
        restore(focused);
    };
    const restore = (focused) => {
        if (focused) {
            const again = region.querySelector(`[data-key="${CSS.escape(focused)}"]`);
            if (again) {
                again.focus();
            }
        }
    };

    loadStrings().then(() => {
        ready = true;
        refresh();
        return null;
    }).catch(() => null);
    model.on('change', refresh);
    model.on('scene', () => {
        currentid = '';
        listview = null;
        refresh();
    });
    return {refresh: refresh};
};
