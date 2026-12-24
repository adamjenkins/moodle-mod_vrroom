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
 * A house rule's cut scene (the rule's reset show 'cutscene'; plan 6.5): a few seconds told in fixed shots, then the
 * visitor lands on the rule's start point. Scenes are scripts (data: see THROWN_OUT, and the schema in validateScript())
 * in a registry, played by one player: the built-in 'airport-thrown-out', and an activity's own scenes made in the room
 * editor (scene.cutscenes, registered by the viewer). In the airport scene the airport's guards walk up and take
 * the visitor by the arms (seen from a camera in the hall), and outside the front doors (a second camera) the doors open,
 * the guards push the visitor out, the visitor falls and sits on the pavement, the guards go back in, the doors shut, and
 * the visitor gets up and says the rule's line.
 *
 * The room gives the places (its places: cameras [{name, position, look}], doors [{name, clip, nodes, duration}]),
 * the guards are the rule's enforcers the room has (characters.js script()), and the visitor is their own avatar,
 * borrowed from "See yourself" (selfview.js lend()); the poses are VR Avatar's act(): armhold, push, fall, standup. The
 * cameras never move during a shot. The scene can be skipped after its first second (Escape, a click or a tap); a skip
 * still lands. Not in a headset, and not where the room lacks a place: there the viewer shows the fade (can()).
 * Only this visitor sees it; others in a live room see the visitor land.
 *
 * @module     vrroomruntime_builtin/cutscene
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {entryOf} from 'vrroomruntime_builtin/actions';

/** @var {number} The scene can be skipped after this long (ms). */
export const SKIP_AFTER = 1000;

/** @var {number} Standing eye height above the feet (m), as the viewer's EYE. */
const EYE = 1.6;

/** @var {number} How far beside the visitor a guard holds their arm (m), as the avatar's ACTIONS.heldwalk.beside. */
const BESIDE = 0.5;

/** @var {number} How far a stumble carries the visitor (m) and over how long (ms), as ACTIONS.stumble. */
const STUMBLE = Object.freeze({travel: 1.0, lurch: 850});

/** @var {number} How far the guards walk the visitor towards the doors in the hall at most (m). */
const HALL_WALK = 2.0;

/** @var {number[]} Where the walk out begins and ends by default, along the way out from the doorway (m: inside < 0 < outside). */
const WALK_OUT = Object.freeze([-2.4, 0.4]);

/** @var {number} How fast a guard turns (degrees a second): never a snap, at any frame rate. */
const GUARD_TURN = 360;

/**
 * A cut scene as data (a script): what the room must have, the places it uses, who moves where and how they face, what
 * they do when, and which shot films each stretch. Times are ms from the start.
 *
 * - needs: {cameras: [names], doors: n}: the room's places it cannot play without.
 * - marks: points worked out as it starts. {along: m}: on the way out through the doors (inside < 0 < outside);
 *   {walk: m}: from where the visitor stands towards the doors, at most m, stopping 3 m short and halving until the
 *   way is clear. Always there: start (the visitor's feet), post (each guard's own place).
 * - dirs: the way they go, used for facing and for "beside": hall (the visitor to the doors) and out (through them).
 * - moves: {who: visitor|guards, from, to, path: [a] or [a, b], over (ms for the path; to - from by default), face}.
 *   The visitor and the guards each have a move from 0; a move lasts until the next of theirs begins. A path point
 *   is a mark, or {beside: visitor|<mark>, dir} (side by side: a guard at its own side), or for the visitor
 *   {stumble: mark, dir} (from the mark along the dir as far as the stumble carries them). Face: a dir (its heading),
 *   {turn: dir} (from their own heading to the dir's over the move), {going: dir} (towards where they go while still
 *   on their way along the path, then the dir), {back: dir} (the dir's heading turned round). Guards turn at most
 *   GUARD_TURN a second; the visitor turns as the face says.
 * - cues: {at, who, act, when}: a pose (act: heldwalk held by the guards, shove on the visitor, stumble, standup), or
 *   {at, door: open|close|shut, instant}, {at, say: line}, {at, end: true}. A cue runs once, the first frame at or after
 *   its time, before the moves of that frame, or after them (when: after).
 * - shots: {from, to, shot}: grab (the room's grab camera, else the hall shot, on the visitor), walk (each stretch of
 *   the walk's camera, else the hall shot, on everyone), outside (the shot outside, fixed at the doors), shove (from
 *   the side, else outside). Who is filmed outside: the visitor, and the guards until guardsout.
 */
export const THROWN_OUT = Object.freeze({
    name: 'airport-thrown-out',
    needs: {cameras: ['hall_security', 'doors_outside'], doors: 1},
    marks: {hallend: {walk: 2.0}, outstart: {along: -2.4}, outend: {along: 0.4}, inside: {along: -1.4}},
    guardsout: 6300,
    moves: [
        // The guards take the visitor's arms, then walk them towards the doors in the hall.
        {who: 'visitor', from: 0, to: 1500, path: ['start'], face: {turn: 'hall'}},
        {who: 'guards', from: 0, to: 3300, over: 1500, path: ['post', {beside: 'visitor', dir: 'hall'}], face: {going: 'hall'}},
        {who: 'visitor', from: 1500, to: 3300, path: ['start', 'hallend'], face: 'hall'},
        // Outside through the opening doors, held, to the shove; the visitor stumbles out and sits, facing away.
        {who: 'visitor', from: 3300, to: 5600, over: 1700, path: ['outstart', 'outend'], face: 'out'},
        {who: 'visitor', from: 5600, to: 11200, path: [{stumble: 'outend', dir: 'out'}], face: 'out'},
        {who: 'guards', from: 3300, to: 5300, path: [{beside: 'visitor', dir: 'out'}], face: 'out'},
        {who: 'guards', from: 5300, to: 6300, path: [{beside: 'outend', dir: 'out'}], face: 'out'},
        // The guards go back in.
        {who: 'guards', from: 6300, to: 11200, over: 1200, path: [{beside: 'outend', dir: 'out'}, {beside: 'inside', dir: 'out'}],
            face: {back: 'out'}},
    ],
    cues: [
        {at: 1500, who: 'visitor', act: 'heldwalk', when: 'after'},
        {at: 3300, door: 'close', instant: true},
        {at: 3300, door: 'open'},
        {at: 5300, who: 'guards', act: 'shove'},
        {at: 5600, who: 'visitor', act: 'stumble'},
        {at: 7600, door: 'shut', when: 'after'},
        {at: 9000, who: 'visitor', act: 'standup', when: 'after'},
        {at: 9800, say: 'line', when: 'after'},
        {at: 11200, end: true, when: 'after'},
    ],
    shots: [
        {from: 0, to: 1500, shot: 'grab'},
        {from: 1500, to: 3300, shot: 'walk'},
        {from: 3300, to: 5000, shot: 'outside'},
        {from: 5000, to: 6300, shot: 'shove'},
        {from: 6300, to: 11200, shot: 'outside'},
    ],
});

/** @var {Map} The cut scenes, by name: their scripts (the registry). */
const SCENES = new Map([['airport-thrown-out', THROWN_OUT]]);

/**
 * A cut scene's script by name, or null.
 *
 * @param {string} name
 * @returns {Object|null}
 */
export const sceneOf = (name) => SCENES.get(String(name)) || null;

/**
 * The airport scene's beats (ms from the start), from its script: the guards take the visitor's arms (grab), walk them
 * towards the doors in the hall (hall), then outside to the shove; the guards go back in (back, inside) and the doors
 * shut; the visitor gets up and says the line.
 */
export const BEATS = Object.freeze({
    grab: 1500, hall: 3300, shove: 5300, back: 6300, inside: 7500, shut: 7600, standup: 9000, line: 9800, end: 11200,
});

/** @var {string[]} The doorway shots a script can name (they need the room's doors). */
const SHOTS = ['grab', 'walk', 'outside', 'shove'];

/** @var {string[]} The ways through the room's doors (they need the room's doors; no named way may take these names). */
const DOORWAY_DIRS = Object.freeze(['hall', 'out']);

/** @var {string[]} The kinds of a cue: each cue has exactly one (in cutscene_script.php's CUE_KEYS order). */
const CUE_KINDS = Object.freeze(['act', 'gesture', 'dance', 'say', 'door', 'end']);

/** @var {string[]} The kinds of a room's place a mark may name ('<kind>:<name>'). */
export const PLACE_KINDS = Object.freeze(['spawn', 'spot', 'anchor', 'roleplay', 'zone']);

/** @var {Object} The most a script may have. */
export const LIMITS = Object.freeze({figures: 12, moves: 60, cues: 80, shots: 30, time: 60000, say: 300, title: 100});

/** @var {RegExp} A mark's or a direction's name. */
const NAME = /^[a-z][a-z0-9_]{0,31}$/;

/** @var {RegExp} A person of the scene (a character's id), as scene_validator's ids. */
const PERSON = /^[A-Za-z0-9_-]{1,64}$/;

/** @var {RegExp} A place of the room a mark names: '<kind>:<name>', a role-play place's side ':a' or ':b'. */
const PLACE = /^(spawn|spot|anchor|zone):[A-Za-z0-9_-]{1,64}$|^roleplay:[A-Za-z0-9_-]{1,64}(:[ab])?$/;
/** @var {RegExp} A scene object's id a mark may stand at ({object: id}). */
const OBJECT_ID = /^[A-Za-z0-9_.#-]{1,64}$/;

/**
 * @var {string[]} The mod_vrroom lang string ids validateScript() and registerScene() can return (the editor prefetches
 *     them). The same ids as cutscene_script.php wherever the check is the same, so a teacher sees one wording and a
 *     translator one string; an id of its own only where this check differs from the server's (or has no twin).
 */
export const PROBLEM_KEYS = Object.freeze([
    'cutcheck_act_cue', 'cutcheck_beside_names_mark_person', 'cutcheck_camera_names_camera_needs', 'cutcheck_cue_at_when',
    'cutcheck_cue_kind', 'cutcheck_cues_list_most_cues', 'cutcheck_cues_script_exactly_one', 'cutcheck_dance_cue',
    'cutcheck_door_cue', 'cutcheck_end_true', 'cutcheck_face_towards_names_mark', 'cutcheck_face_way_turn_going',
    'cutcheck_gesture_cue', 'cutcheck_mark_name_pattern', 'cutcheck_mark_post_beside_dir', 'cutcheck_mark_shape',
    'cutcheck_move_who_times', 'cutcheck_moves_list_most_moves', 'cutcheck_moves_moves_so_needs',
    'cutcheck_moves_visitor_needs_move', 'cutcheck_names_mark', 'cutcheck_names_mark_person_scene',
    'cutcheck_needs_cameras_doors', 'cutcheck_needs_times_0_ms', 'cutcheck_object_names_object_scene',
    'cutcheck_offset_x_z', 'cutcheck_path_one_two_points', 'cutcheck_place_kind_name_kind', 'cutcheck_point_dir',
    'cutcheck_say_cue', 'cutcheck_scene_name_word', 'cutcheck_script_figures_most', 'cutcheck_script_object',
    'cutcheck_shot_doorway', 'cutcheck_shot_view', 'cutcheck_shots_list_most_shots', 'cutcheck_side_1_1',
    'cutcheck_stumble_names_mark', 'cutcheck_target_names_mark_person', 'cutcheck_title_text_most_characters',
    'cutcheck_uses_doors', 'cutcheck_way_name',
]);

/**
 * Whether a value is a plain object.
 *
 * @param {*} v
 * @returns {boolean}
 */
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * Whether a value is a time in a script (ms, 0 to LIMITS.time).
 *
 * @param {*} v
 * @returns {boolean}
 */
const isTime = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= LIMITS.time;

/**
 * Whether a value is a point of n numbers.
 *
 * @param {*} v
 * @param {number} n
 * @returns {boolean}
 */
const isPoint = (v, n) => Array.isArray(v) && v.length === n && v.every((x) => typeof x === 'number' && Number.isFinite(x));

/**
 * A script's mark names (with start and post), the problems of its marks added to errors.
 *
 * @param {Object} script
 * @param {boolean} doorway Whether the script needs the room's doors.
 * @param {Array<{key: string, a: *}>} errors Problems (mod_vrroom lang ids and values).
 * @returns {Set} the names
 */
const marksOf = (script, doorway, errors) => {
    const marks = new Set(['start', 'post']);
    Object.entries(isObj(script.marks) ? script.marks : {}).forEach(([name, mark]) => {
        if (!NAME.test(name)) {
            errors.push({key: 'cutcheck_mark_name_pattern', a: `marks.${name}`});
        }
        if (isObj(mark) && (typeof mark.along === 'number' || typeof mark.walk === 'number')) {
            if (!doorway) {
                errors.push({key: 'cutcheck_uses_doors', a: `marks.${name}`});
            }
        } else if (isObj(mark) && (typeof mark.place === 'string' || typeof mark.object === 'string')) {
            if (typeof mark.place === 'string' ? !PLACE.test(mark.place) : !OBJECT_ID.test(mark.object)) {
                errors.push(typeof mark.place === 'string'
                    ? {key: 'cutcheck_place_kind_name_kind', a: {where: `marks.${name}`, list: PLACE_KINDS.join(', ')}}
                    : {key: 'cutcheck_object_names_object_scene', a: `marks.${name}`});
            }
            if (mark.offset !== undefined && !isPoint(mark.offset, 2)) {
                errors.push({key: 'cutcheck_offset_x_z', a: `marks.${name}`});
            }
        } else if (!(isObj(mark) && isPoint(mark.at, 3))) {
            errors.push({key: 'cutcheck_mark_shape', a: `marks.${name}`});
        }
        marks.add(name);
    });
    return marks;
};

/**
 * A script's needs ({} when it names none), the problems of its title and needs added to errors.
 *
 * @param {Object} script
 * @param {Array<{key: string, a: *}>} errors Problems (mod_vrroom lang ids and values).
 * @returns {Object}
 */
const needsProblems = (script, errors) => {
    if (script.title !== undefined && (typeof script.title !== 'string' || script.title.length > LIMITS.title)) {
        errors.push({key: 'cutcheck_title_text_most_characters', a: LIMITS.title});
    }
    const needs = isObj(script.needs) ? script.needs : {};
    if (!Array.isArray(needs.cameras) || !Number.isInteger(needs.doors) || needs.doors < 0) {
        errors.push({key: 'cutcheck_needs_cameras_doors'});
    }
    return needs;
};

/**
 * What is wrong with a pose, gesture or dance cue, or null.
 *
 * @param {Object} c The cue.
 * @param {string} where
 * @param {Object} k {marks, figure, one}
 * @returns {{key: string, a: *}|null} a problem (a mod_vrroom lang id and its value)
 */
const motionProblem = (c, where, k) => {
    if (c.act !== undefined && (!entryOf('act', c.act) || !k.figure(c.who) || (c.target !== undefined && !k.one(c.target)))) {
        return {key: 'cutcheck_act_cue', a: where};
    }
    if (c.gesture !== undefined && (!entryOf('gesture', c.gesture) || !k.figure(c.who))) {
        return {key: 'cutcheck_gesture_cue', a: where};
    }
    if (c.gesture !== undefined && c.target !== undefined && !(k.marks.has(c.target) || k.one(c.target))) {
        return {key: 'cutcheck_target_names_mark_person', a: where};
    }
    if (c.dance !== undefined && (!entryOf('move', c.dance) || !k.figure(c.who))) {
        return {key: 'cutcheck_dance_cue', a: where};
    }
    return null;
};

/**
 * What is wrong with a cue, or null.
 *
 * @param {*} c The cue.
 * @param {string} where
 * @param {Object} k {marks, figure, one, doorway}
 * @returns {{key: string, a: *}|null} a problem (a mod_vrroom lang id and its value)
 */
const cueProblem = (c, where, k) => {
    if (!isObj(c) || !isTime(c.at) || (c.when !== undefined && c.when !== 'before' && c.when !== 'after')) {
        return {key: 'cutcheck_cue_at_when', a: where};
    }
    if (CUE_KINDS.filter((kind) => c[kind] !== undefined).length !== 1) {
        return {key: 'cutcheck_cue_kind', a: {where: where, list: CUE_KINDS.join(', ')}};
    }
    if (c.door !== undefined && (!['open', 'close', 'shut'].includes(c.door) || !k.doorway)) {
        return {key: 'cutcheck_door_cue', a: where};
    }
    if (c.say !== undefined && c.say !== 'line' && !(isObj(c.say) && typeof c.say.text === 'string'
        && c.say.text.length > 0 && c.say.text.length <= LIMITS.say && (c.who === undefined || k.one(c.who)))) {
        return {key: 'cutcheck_say_cue', a: where};
    }
    if (c.end !== undefined && c.end !== true) {
        return {key: 'cutcheck_end_true', a: where};
    }
    return motionProblem(c, where, k);
};

/**
 * What is wrong with a shot, or null.
 *
 * @param {*} sh The shot.
 * @param {string} where
 * @param {Object} k {cameras, one, doorway}
 * @returns {{key: string, a: *}|null} a problem (a mod_vrroom lang id and its value)
 */
const shotProblem = (sh, where, k) => {
    if (!isObj(sh) || !isTime(sh.from) || !isTime(sh.to) || sh.to <= sh.from) {
        return {key: 'cutcheck_needs_times_0_ms', a: {where: where, max: LIMITS.time}};
    }
    if (sh.shot !== undefined) {
        return SHOTS.includes(sh.shot) && k.doorway ? null : {key: 'cutcheck_shot_doorway', a: where};
    }
    if (sh.camera !== undefined) {
        return k.cameras.includes(sh.camera) ? null : {key: 'cutcheck_camera_names_camera_needs', a: where};
    }
    const view = sh.view;
    const looks = isObj(view) && (isPoint(view.look, 3) || (isObj(view.look) && k.one(view.look.who)));
    return looks && isPoint(view.position, 3) ? null : {key: 'cutcheck_shot_view', a: where};
};

/**
 * Check a script (schema v2, DESIGN-cutscene-editor.md "The contract"): the problems in it, or [] when it can be played.
 * The figures are the visitor, the guards (the rule's enforcers) and the scene's people by id; whether those people and
 * the places named are in the room is the server's check (cutscene_script.php) and the player's (a missing one stands
 * still).
 *
 * @param {*} script
 * @returns {Array<{key: string, a: *}>} the problems as {key, a}: a mod_vrroom lang string id (PROBLEM_KEYS) and its
 *     value, rendered by vrroomruntime_builtin/problems; [] when it can be played
 */
export const validateScript = (script) => {
    const errors = [];
    if (!isObj(script)) {
        return [{key: 'cutcheck_script_object'}];
    }
    const needs = needsProblems(script, errors);
    const doorway = Number.isInteger(needs.doors) && needs.doors > 0;
    const cameras = Array.isArray(needs.cameras) ? needs.cameras : [];
    const marks = marksOf(script, doorway, errors);
    // What a way, a beside, a stumble, a facing or a target may name: a mark or the student's start, never "post" (every
    // figure has its own; it is a path point only), as cutscene_script.php.
    const points = new Set([...marks].filter((m) => m !== 'post'));
    const figure = (who) => who === 'visitor' || who === 'guards' || (typeof who === 'string' && PERSON.test(who)
        && !marks.has(who));
    const one = (who) => figure(who) && who !== 'guards';
    const dirs = new Set(doorway ? DOORWAY_DIRS : []);
    Object.entries(isObj(script.dirs) ? script.dirs : {}).forEach(([name, d]) => {
        if (!NAME.test(name) || DOORWAY_DIRS.includes(name)) {
            errors.push({key: 'cutcheck_way_name', a: {where: `dirs.${name}`, list: DOORWAY_DIRS.join(' or ')}});
        }
        ['from', 'to'].forEach((end) => {
            if (!isObj(d) || !(points.has(d[end]) || one(d[end]))) {
                errors.push({key: 'cutcheck_names_mark_person_scene', a: {where: `dirs.${name}`, end: end}});
            }
        });
        dirs.add(name);
    });
    const point = (p, where, who) => {
        if (typeof p === 'string') {
            if (!marks.has(p)) {
                errors.push({key: 'cutcheck_names_mark', a: {where: where, mark: String(p)}});
            }
        } else if (isObj(p) && (p.beside !== undefined || p.stumble !== undefined)) {
            const at = p.beside !== undefined ? p.beside : p.stumble;
            if (at !== 'visitor' && !points.has(at) && !(p.beside !== undefined && one(at) && at !== who)) {
                errors.push(p.beside !== undefined
                    ? {key: 'cutcheck_beside_names_mark_person', a: where}
                    : {key: 'cutcheck_stumble_names_mark', a: where});
            }
            if (!dirs.has(p.dir)) {
                errors.push({key: 'cutcheck_point_dir', a: where});
            }
            if (p.side !== undefined && p.side !== 1 && p.side !== -1) {
                errors.push({key: 'cutcheck_side_1_1', a: where});
            }
        } else {
            errors.push({key: 'cutcheck_mark_post_beside_dir', a: where});
        }
    };
    const facing = (f, where) => {
        if (isObj(f) && f.towards !== undefined) {
            if (!(points.has(f.towards) || one(f.towards))) {
                errors.push({key: 'cutcheck_face_towards_names_mark', a: where});
            }
            return;
        }
        const dir = isObj(f) ? f.turn || f.going || f.back : f;
        if (!dirs.has(dir)) {
            errors.push({key: 'cutcheck_face_way_turn_going', a: where});
        }
    };
    const moves = Array.isArray(script.moves) ? script.moves : [null];
    if (moves.length > LIMITS.moves) {
        errors.push({key: 'cutcheck_moves_list_most_moves', a: LIMITS.moves});
    }
    const figures = new Set(['visitor']);
    moves.forEach((m, i) => {
        const where = `moves[${i}]`;
        if (!isObj(m) || !figure(m.who) || !isTime(m.from) || !isTime(m.to) || m.to <= m.from
            || (m.over !== undefined && !(isTime(m.over) && m.over > 0))) {
            errors.push({key: 'cutcheck_move_who_times', a: where});
            return;
        }
        figures.add(m.who);
        if (!Array.isArray(m.path) || m.path.length < 1 || m.path.length > 2) {
            errors.push({key: 'cutcheck_path_one_two_points', a: where});
        } else {
            m.path.forEach((p, j) => point(p, `${where}.path[${j}]`, m.who));
        }
        facing(m.face, where);
    });
    figures.forEach((who) => {
        if (!(Array.isArray(script.moves) && script.moves.some((m) => isObj(m) && m.who === who && m.from === 0))) {
            errors.push(who === 'visitor' ? {key: 'cutcheck_moves_visitor_needs_move'}
                : {key: 'cutcheck_moves_moves_so_needs', a: who});
        }
    });
    const cues = Array.isArray(script.cues) ? script.cues : [];
    if (cues.length > LIMITS.cues) {
        errors.push({key: 'cutcheck_cues_list_most_cues', a: LIMITS.cues});
    }
    cues.forEach((c, i) => {
        const problem = cueProblem(c, `cues[${i}]`, {marks: points, figure: figure, one: one, doorway: doorway});
        if (problem) {
            errors.push(problem);
        }
        if (isObj(c) && c.who !== undefined && figure(c.who)) {
            figures.add(c.who);
        }
    });
    if (cues.filter((c) => isObj(c) && c.end === true).length !== 1) {
        errors.push({key: 'cutcheck_cues_script_exactly_one'});
    }
    const shots = Array.isArray(script.shots) ? script.shots : [null];
    if (shots.length > LIMITS.shots) {
        errors.push({key: 'cutcheck_shots_list_most_shots', a: LIMITS.shots});
    }
    shots.forEach((sh, i) => {
        const problem = shotProblem(sh, `shots[${i}]`, {cameras: cameras, one: one, doorway: doorway});
        if (problem) {
            errors.push(problem);
        }
    });
    if (figures.size > LIMITS.figures) {
        errors.push({key: 'cutcheck_script_figures_most', a: {count: figures.size, max: LIMITS.figures}});
    }
    return errors;
};

/**
 * A script without the cues for actions the library does not have (a room from a newer version): the rest still plays.
 *
 * @param {*} script
 * @returns {*}
 */
const withoutUnknown = (script) => {
    if (!isObj(script) || !Array.isArray(script.cues)) {
        return script;
    }
    const unknown = (kind, name) => typeof name === 'string' && !entryOf(kind, name);
    return Object.assign({}, script, {cues: script.cues.filter((c) => !isObj(c)
        || !(unknown('act', c.act) || unknown('gesture', c.gesture) || unknown('move', c.dance)))});
};

/**
 * Add a cut scene to the registry, or replace one: only a script that validates, but for cues with an action the library
 * does not have, which are left out.
 *
 * @param {string} name A word, as a rule's reset.cutscene names it.
 * @param {Object} script
 * @returns {Array<{key: string, a: *}>} the script's problems as {key, a}: a mod_vrroom lang string id (PROBLEM_KEYS)
 *     and its value, rendered by vrroomruntime_builtin/problems; [] when registered
 */
export const registerScene = (name, script) => {
    const playable = withoutUnknown(script);
    const errors = /^[a-z][a-z0-9_-]{0,63}$/.test(String(name)) ? validateScript(playable)
        : [{key: 'cutcheck_scene_name_word'}];
    if (!errors.length) {
        SCENES.set(String(name), playable);
    }
    return errors;
};

/**
 * The scene's own people a script moves or cues (not the visitor or the guards), in the order first named.
 *
 * @param {Object} script
 * @returns {string[]} their ids
 */
export const figuresOf = (script) => {
    const found = [];
    const add = (who) => {
        if (typeof who === 'string' && who !== 'visitor' && who !== 'guards' && !found.includes(who)
            && !(script.marks && Object.prototype.hasOwnProperty.call(script.marks, who)) && who !== 'start' && who !== 'post') {
            found.push(who);
        }
    };
    (script.moves || []).forEach((m) => {
        add(m.who);
        (m.path || []).forEach((p) => add(p && p.beside));
        add(m.face && m.face.towards);
    });
    (script.cues || []).forEach((c) => {
        add(c.who);
        add(c.target);
    });
    Object.values(script.dirs || {}).forEach((d) => {
        add(d.from);
        add(d.to);
    });
    (script.shots || []).forEach((sh) => add(sh.view && sh.view.look && sh.view.look.who));
    return found;
};

/**
 * Yaw (degrees) that faces from one floor point to another (forward is (−sin yaw, −cos yaw)).
 *
 * @param {number[]} from [x, y, z]
 * @param {number[]} to [x, y, z]
 * @returns {number}
 */
export const yawTowards = (from, to) => (Math.atan2(-(to[0] - from[0]), -(to[2] - from[2])) * 180 / Math.PI) || 0;

/**
 * The shortest turn from one yaw to another (degrees, -180..180).
 *
 * @param {number} from Degrees.
 * @param {number} to Degrees.
 * @returns {number}
 */
export const angleTo = (from, to) => ((((to - from) % 360) + 540) % 360) - 180;

/**
 * A point between two (t 0..1, clamped).
 *
 * @param {number[]} a
 * @param {number[]} b
 * @param {number} t
 * @returns {number[]}
 */
export const lerp = (a, b, t) => {
    const k = Math.max(0, Math.min(1, t));
    return [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * k);
};

/**
 * One of a room's cameras by its name, or null.
 *
 * @param {Object|null} places The room's places.
 * @param {string} name The camera's name.
 * @returns {Object|null} {name, position, look}
 */
export const cameraOf = (places, name) => {
    const list = places && Array.isArray(places.cameras) ? places.cameras : [];
    const camera = list.find((c) => c && c.name === name);
    return camera && Array.isArray(camera.position) && Array.isArray(camera.look) ? camera : null;
};

/**
 * A cut scene's own cameras from a room's set: each beat's camera named cutscene_<set>_<beat> first, then the room's
 * unprefixed cutscene_<beat>. The walk is taken whole from one of them: the set's walk cameras and its dolly end when it
 * has any walk camera, else the unprefixed ones, so a dolly never runs from one set's start to another's end.
 *
 * @param {Object|null} places The room's places.
 * @param {string} set The rule's camera set (reset.cameras), or '' for the unprefixed cameras.
 * @returns {Object} {grab, shove, walk: [camera], walkend}
 */
export const cameraSet = (places, set) => {
    const prefixes = set ? [`cutscene_${set}_`, 'cutscene_'] : ['cutscene_'];
    const beat = (name) => prefixes.map((prefix) => cameraOf(places, prefix + name)).find((c) => c !== null) || null;
    const walksOf = (prefix) => [1, 2, 3].map((n) => cameraOf(places, `${prefix}walk_${n}`)).filter((c) => c !== null);
    const walkprefix = prefixes.find((prefix) => walksOf(prefix).length > 0) || 'cutscene_';
    return {grab: beat('grab'), shove: beat('shove'), walk: walksOf(walkprefix),
        walkend: cameraOf(places, `${walkprefix}walk_1_end`)};
};

/**
 * Whether a room's places can show a scene.
 *
 * @param {string} name The scene.
 * @param {Object|null} places The room's places.
 * @returns {boolean}
 */
export const placesFit = (name, places) => {
    const script = sceneOf(name);
    if (!script || ((!places || typeof places !== 'object') && script.needs.doors > 0)) {
        return false;
    }
    places = places && typeof places === 'object' ? places : {};
    const doors = Array.isArray(places.doors) ? places.doors : [];
    return script.needs.cameras.every((c) => cameraOf(places, c) !== null) && doors.length >= script.needs.doors;
};

/**
 * Where the airport scene happens: the doorway, a point inside it and the landing outside, and which way is out.
 *
 * @param {number[]} doorway The doors' middle [x, y, z].
 * @param {number[]} landing The landing's feet [x, y, z] (outside the doors).
 * @returns {{inside: number[], doorway: number[], outside: number[], out: number[]}}
 */
export const doorwayPlan = (doorway, landing) => {
    let dx = landing[0] - doorway[0];
    let dz = landing[2] - doorway[2];
    const length = Math.hypot(dx, dz) || 1;
    dx /= length;
    dz /= length;
    const floor = landing[1];
    return {
        inside: [doorway[0] - dx * 1.2, floor, doorway[2] - dz * 1.2],
        doorway: [doorway[0], floor, doorway[2]],
        outside: [doorway[0] + dx * Math.min(2.2, length), floor, doorway[2] + dz * Math.min(2.2, length)],
        out: [dx, 0, dz],
    };
};

/**
 * Where a tracking camera may sit, from the middle of the people it shows: in front of them to one side (their faces
 * and the way they go), then side-on; far first, then nearer.
 *
 * @param {number[]} dir The way they go [x, 0, z] (a unit).
 * @returns {number[][]} offsets [x, y, z] in the order to try
 */
export const trackOffsets = (dir) => {
    const perp = [-dir[2], 0, dir[0]];
    const offsets = [];
    [[3.6, 1.5], [3.6, 2.3], [2.8, 1.5], [2.8, 2.3], [4.5, 2.3], [2.0, 1.6]].forEach(([distance, height]) =>
        [1, -1].forEach((side) => [[0.75, 0.65], [0.4, 0.9], [0.95, 0.3], [0, 1]].forEach(([across, ahead]) => {
            const v = [perp[0] * side * across + dir[0] * ahead, 0, perp[2] * side * across + dir[2] * ahead];
            const length = Math.hypot(v[0], v[2]) || 1;
            offsets.push([v[0] / length * distance, height, v[2] / length * distance]);
        })));
    return offsets;
};

/** @var {number} How far a dolly camera keeps from the visitor (m). */
export const DOLLY = 1.8;

/**
 * Where a dolly camera stands for a visitor: on the straight rail from start to end, the first point that is `distance`
 * from them (at the start while they are further off, at the end once they come nearer than that to it).
 *
 * @param {number[]} start The rail's start.
 * @param {number[]} end The rail's end.
 * @param {number[]} target The visitor's feet.
 * @param {number} distance How far to keep (DOLLY).
 * @returns {number[]} the camera's position
 */
export const dollyAt = (start, end, target, distance) => {
    // Along the rail (on the ground): how far along the visitor is, and how far off it.
    const dx = end[0] - start[0];
    const dz = end[2] - start[2];
    const length = Math.hypot(dx, dz);
    if (length === 0) {
        return start.slice();
    }
    const ux = dx / length;
    const uz = dz / length;
    const along = (target[0] - start[0]) * ux + (target[2] - start[2]) * uz;
    const off = Math.abs((target[0] - start[0]) * uz - (target[2] - start[2]) * ux);
    // The point ahead of them that is `distance` away, kept on the rail.
    const ahead = along + Math.sqrt(Math.max(0, distance * distance - off * off));
    const t = Math.min(1, Math.max(0, ahead / length));
    return [start[0] + (end[0] - start[0]) * t, start[1] + (end[1] - start[1]) * t, start[2] + (end[2] - start[2]) * t];
};

/**
 * Where the shove is filmed from: out in front of the doors, about 32° to one side, so the nearer guard's arms are
 * seen in profile reaching the visitor's back and the lurch comes towards the camera (dead in front, the visitor's
 * body hides the hands; side-on, the three stand in a row and hide one another).
 *
 * @param {number[]} dir The way they go [x, 0, z] (a unit).
 * @returns {number[][]} offsets [x, y, z] in the order to try
 */
export const shoveOffsets = (dir) => {
    const perp = [-dir[2], 0, dir[0]];
    const offsets = [];
    // About 32° off the way out (tan 32° = 0.62), then 26° and 38°; close enough that they fill half the frame.
    [[2.4, 2.0], [2.1, 1.9], [2.8, 2.2], [2.4, 1.7]].forEach(([distance, height]) => [1, -1].forEach((side) =>
        [[0.53, 0.85], [0.44, 0.9], [0.62, 0.79]].forEach(([across, ahead]) => {
            const v = [perp[0] * side * across + dir[0] * ahead, 0, perp[2] * side * across + dir[2] * ahead];
            const length = Math.hypot(v[0], v[2]) || 1;
            offsets.push([v[0] / length * distance, height, v[2] / length * distance]);
        })));
    return offsets;
};

/**
 * Create the cut-scene player of a room view.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} env {camera (the visitor's, for its lens), canvas, places() (the room's places or null), isXr(),
 *     standing() ({position [x, y, z] feet, yaw degrees}), spawnAt(id) ([x, y, z] or null), nodeAt(name) ([x, y, z] in
 *     the world, or null), objectAt(id) (optional: a scene object's place [x, y, z], or null), door(clip, how, seconds),
 *     lend() (Promise of the own avatar), giveBack(), characters
 *     {script(id, at, facing) (facing: an item's rotation y, 0 facing +Z: half a turn from the yaws here), release(id),
 *     avatarOf(id), placeOf(id), facingOf(id) (optional: its facing now, as script's)}, say(text, at, who) (a line in a
 *     bubble by the head of whoever stands with their feet at at: who is a person's id, or null for the visitor),
 *     hush() (closes a speech bubble still open), finish(land) (the end: land() behind a fade),
 *     blocked(a, b) (optional: whether a wall or a fixed thing is between two points; without it the room's named
 *     cameras are used), log(error) (optional: told once when the own avatar's update throws)}
 * @returns {Object} {can(rule), play(rule, landing) → Promise, playing(), camera(), update(nowms), skip(), dispose()}
 */
export const createCutScene = (THREE, env) => {
    const view = new THREE.PerspectiveCamera(env.camera.fov, env.camera.aspect, env.camera.near, env.camera.far);
    // An avatar whose update threw (a part of its look that breaks): kept still from then on, so the scene still plays
    // and every frame is still drawn. Logged once.
    let frozen = null;
    const tick = (avatar, nowms) => {
        if (!avatar || avatar === frozen) {
            return;
        }
        try {
            avatar.update(nowms);
        } catch (error) {
            frozen = avatar;
            if (typeof env.log === 'function') {
                env.log(error);
            }
        }
    };
    let run = null;

    const shot = (camera) => {
        view.position.set(camera.position[0], camera.position[1], camera.position[2]);
        view.aspect = env.camera.aspect;
        view.fov = env.camera.fov;
        view.updateProjectionMatrix();
        view.lookAt(camera.look[0], camera.look[1], camera.look[2]);
        view.updateMatrixWorld(true);
    };

    const poseSelf = (avatar, at, yaw) => {
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw * Math.PI / 180, 0, 'YXZ'));
        if (avatar.setGround) {
            avatar.setGround(at[1]);
        }
        avatar.setPose({h: [at[0], at[1] + (avatar.eyes || EYE), at[2], q.x, q.y, q.z, q.w], l: null, r: null}, '3d');
    };

    const end = () => {
        if (!run || run.ending) {
            return;
        }
        const ending = run;
        ending.ending = true;
        env.canvas.removeEventListener('pointerdown', onSkip);
        window.removeEventListener('keydown', onKey, true);
        hush();
        env.finish(() => {
            if (ending.door) {
                env.door(ending.door.clip, 'rest', 0);
            }
            ending.guards.concat(ending.figures).forEach((g) => env.characters.release(g.id));
            env.giveBack();
            ending.land();
            run = null;
            ending.resolve();
        });
    };
    // A warning still open, or the line, closes: the scene is not drawn from the camera a bubble follows.
    const hush = () => {
        if (typeof env.hush === 'function') {
            env.hush();
        }
    };
    let lastshots = null;
    let rejected = [];
    const skippable = () => run && !run.ending && Date.now() - run.start >= SKIP_AFTER;
    const onSkip = () => {
        if (skippable()) {
            end();
        }
    };
    const onKey = (e) => {
        if (run && e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            onSkip();
        }
    };

    const middle = (points) => [0, 1, 2].map((i) => points.reduce((sum, p) => sum + p[i], 0) / points.length);
    // How big somebody is beside an avatar: by their eyes, which a figure has at a height of its own (figure.js). A point
    // where somebody stands carries it as its fourth number; without one they are an avatar's size.
    const sized = (p, avatar) => {
        const size = avatar && Number(avatar.eyes) > 0 ? avatar.eyes / EYE : 1;
        return size === 1 ? p : [p[0], p[1], p[2], size];
    };
    const sizeOf = (p) => p[3] || 1;
    const biggest = (points) => Math.max(1, ...points.map(sizeOf));
    const chest = (p) => [p[0], p[1] + 1.2 * sizeOf(p), p[2]];
    const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
    // Whether someone stands in the way of the line from the eye to a person (seen from above, within a body's width).
    const hides = (eye, target, other) => {
        const dx = target[0] - eye[0];
        const dz = target[2] - eye[2];
        const length2 = dx * dx + dz * dz || 1;
        const u = ((other[0] - eye[0]) * dx + (other[2] - eye[2]) * dz) / length2;
        if (u <= 0 || u >= 1) {
            return false;
        }
        return Math.hypot(eye[0] + dx * u - other[0], eye[2] + dz * u - other[2]) < 0.4;
    };
    // How well a camera sees the people: each seen (chest and head clear) counts, the first (the visitor) twice, and
    // only if nobody else stands in front of them.
    const head = (p) => [p[0], p[1] + EYE * sizeOf(p), p[2]];
    // Across the line of sight from the eye to p, a unit on the ground.
    const across = (eye, p) => {
        const dx = p[0] - eye[0];
        const dz = p[2] - eye[2];
        const length = Math.hypot(dx, dz) || 1;
        return [-dz / length, 0, dx / length];
    };
    const aside = (p, side, metres, height) => [p[0] + side[0] * metres, p[1] + height, p[2] + side[2] * metres];
    // The visitor is seen whole: head, chest, waist and knees, and either side of chest and waist (a thin barrier post,
    // its tape or a sign edge in front of them is in the way), with nobody in front.
    const whole = (eye, p, others) => {
        const side = across(eye, p);
        const size = sizeOf(p);
        const by = (metres, height) => aside(p, side, metres * size, height * size);
        return [head(p), chest(p), by(0, 0.9), by(0, 0.45), by(0.22, 1.2), by(-0.22, 1.2), by(0.22, 0.9), by(-0.22, 0.9)]
            .every((q) => !env.blocked(eye, q))
            && others.every((other) => !hides(eye, p, other));
    };
    // Nothing near the camera fills the edge of the frame (a pillar beside the lens): the lines to points 1.3 m
    // either side of the group are clear.
    const edges = (eye, points) => {
        const centre = middle(points);
        const side = across(eye, centre);
        return [1, -1].filter((s) => !env.blocked(eye, aside(centre, side, 1.3 * s, 1.2))).length / 2;
    };
    // Someone else right by the lens (a guard walking past it) fills the frame however clear the lines are.
    const NEAR_LENS = 1.6;
    const byLens = (eye, points) => points.slice(1).some((p) => Math.hypot(p[0] - eye[0], p[2] - eye[2]) < NEAR_LENS);
    // The visitor seen whole counts most (4), then each guard (1), then a clear frame edge (1/2 each): no clean edge
    // makes up for losing the visitor.
    const VISITOR = 4;
    const seen = (eye, points, framed = true) => {
        if (byLens(eye, points)) {
            return 0;
        }
        return points.reduce((score, p, i) => {
            if (i === 0) {
                return score + (whole(eye, p, points.slice(1)) ? VISITOR : 0);
            }
            return score + (!env.blocked(eye, chest(p)) && !env.blocked(eye, head(p)) ? 1 : 0);
        }, framed ? edges(eye, points) : 0);
    };
    const best = (points) => VISITOR + points.length - 1 + 1;

    /**
     * The shot for a stretch of the scene: a named camera that sees everyone at each moment given, or a tracking
     * offset from their middle that does, or the named camera anyway.
     *
     * @param {Object|null} named The room's camera for it {position, look}.
     * @param {number[][][]} moments The people's feet at a few moments.
     * @param {number[]} dir The way they go.
     * @param {boolean} namedfirst Try the named camera first.
     * @param {number[][]} offsets The tracking offsets to try (trackOffsets() by default).
     * @returns {Object} {named} or {offset}
     */
    /**
     * A room's own camera for a beat (cutscene_grab, cutscene_walk_N, cutscene_shove), if it sees everyone at each
     * moment given; else null, and the beat's scored shot is used.
     *
     * @param {Object|null} named The camera.
     * @param {number[][][]} moments The people's feet at a few moments.
     * @param {Function|null} eyeOf Where the camera stands for the visitor's feet (a dolly on its rail), or null.
     * @returns {Object|null} {named, aim: true, score, total}
     */
    const authored = (named, moments, eyeOf = null) => {
        if (!named || typeof env.blocked !== 'function') {
            return null;
        }
        const eye = (people) => (eyeOf ? eyeOf(people[0]) : named.position);
        // The people only (the visitor whole, each guard, nobody by the lens): the rest of the frame is the room
        // author's choice.
        const total = moments.reduce((sum, people) => sum + best(people) - 1, 0);
        const score = moments.reduce((sum, people) => sum + seen(eye(people), people, false), 0);
        if (score === total) {
            return {named: named, aim: true, score: score, total: total};
        }
        // Why not, kept for shots() (a room author placing cameras needs to know which moment and whom it misses).
        rejected.push({name: named.name, score: score, total: total, misses: moments.map((people) => ({
            lens: byLens(eye(people), people), visitor: whole(eye(people), people[0], people.slice(1)),
            guards: people.slice(1).map((p) => !env.blocked(eye(people), chest(p)) && !env.blocked(eye(people), head(p))),
            at: people[0].map((v) => Math.round(v * 100) / 100)}))});
        return null;
    };

    // Further off and higher by as much as the biggest is bigger than an avatar, so that their head is in the picture too.
    const offsetFor = (offset, size) => offset.map((v) => v * size);

    const pickShot = (named, moments, dir, namedfirst, offsets = null) => {
        if (typeof env.blocked !== 'function') {
            return {named: named};
        }
        const size = biggest(moments.flat());
        const total = moments.reduce((sum, people) => sum + best(people), 0);
        const namedscore = named ? moments.reduce((sum, people) => sum + seen(named.position, people), 0) : -1;
        if (namedfirst && namedscore === total) {
            return {named: named};
        }
        // The first that sees everyone at every moment, else the one that sees most.
        let pick = named ? {named: named, score: namedscore} : null;
        for (const offset of offsets || trackOffsets(dir)) {
            // Stop counting once this camera can no longer beat the best so far (each moment is many rays).
            let score = 0;
            let left = total;
            for (const people of moments) {
                if (pick && score + left <= pick.score) {
                    break;
                }
                score += seen(add(middle(people), offsetFor(offset, size)), people);
                left -= best(people);
            }
            if (!pick || score > pick.score) {
                pick = {offset: offset, size: size, score: score};
            }
            if (score === total) {
                break;
            }
        }
        return Object.assign(pick || {named: named}, {total: total});
    };

    const film = (pick, people) => {
        if (pick.named && pick.aim) {
            // A room's own shot for this beat: where it stands is the room's (or on its rail), where it looks follows
            // the people.
            const centre = middle(people);
            const position = pick.rail ? dollyAt(pick.rail.start, pick.rail.end, people[0], DOLLY) : pick.named.position;
            shot({position: position, look: [centre[0], centre[1] + biggest(people), centre[2]]});
            return;
        }
        if (pick.named) {
            shot(pick.named);
            return;
        }
        const centre = middle(people);
        // As big as whoever is in it at any time, so that it does not jump as they come and go.
        shot({position: add(centre, offsetFor(pick.offset, pick.size)), look: [centre[0], centre[1] + pick.size, centre[2]]});
    };

    // Beside someone walking along dir: side 1 is their right.
    const besideOf = (p, dir, side) => [p[0] - dir[2] * side * BESIDE, p[1], p[2] + dir[0] * side * BESIDE];
    const along = (plan, metres) => [plan.doorway[0] + plan.out[0] * metres, plan.doorway[1],
        plan.doorway[2] + plan.out[2] * metres];

    /**
     * The scene's fixed points and shots, worked out as it starts.
     *
     * @param {Object} r The run.
     */
    const stage = (r) => {
        r.staged = true;
        r.marks = {start: r.from};
        placeMarks(r);
        if (!r.plan) {
            rejected = [];
            lastshots = {from: r.from, rejected: rejected};
            namedWays(r);
            return;
        }
        const plan = r.plan;
        const todoor = [plan.doorway[0] - r.from[0], 0, plan.doorway[2] - r.from[2]];
        const far = Math.hypot(todoor[0], todoor[2]) || 1;
        const hdir = [todoor[0] / far, 0, todoor[2] / far];
        const walkmark = Object.values(r.script.marks).find((m) => typeof m.walk === 'number');
        let walk = Math.max(0, Math.min(walkmark ? walkmark.walk : HALL_WALK, far - 3));
        const knee = (p) => [p[0], p[1] + 0.5, p[2]];
        const reach = (m) => [r.from[0] + hdir[0] * m, r.from[1], r.from[2] + hdir[2] * m];
        while (walk > 0.3 && typeof env.blocked === 'function' && env.blocked(knee(r.from), knee(reach(walk)))) {
            walk /= 2;
        }
        const hallend = reach(walk);
        // The marks: on the way out through the doors, and the walk's end.
        Object.entries(r.script.marks).forEach(([name, mark]) => {
            if (typeof mark.walk === 'number' || typeof mark.along === 'number') {
                r.marks[name] = typeof mark.walk === 'number' ? hallend : along(plan, mark.along);
            }
        });
        namedWays(r);
        const outstart = r.marks.outstart || along(plan, WALK_OUT[0]);
        const outend = r.marks.outend || along(plan, WALK_OUT[1]);
        const landed = along(plan, WALK_OUT[1] + STUMBLE.travel);
        const guardAt = (side) => (r.guards.find((g) => g.side === side) || {}).avatar;
        const trio = (p, dir) => [sized(p, r.avatar)].concat([1, -1].map((side) => sized(besideOf(p, dir, side), guardAt(side))));
        r.hdir = hdir;
        r.hallend = hallend;
        r.outstart = outstart;
        r.outend = outend;
        // While the guards come up (a quarter, half and three quarters of the way), holding at the start, and every
        // eighth of the walk (a thin post can cross the line between two samples further apart).
        const coming = (k) => [sized(r.from, r.avatar)].concat(r.guards.map((g) =>
            sized(lerp(g.home, besideOf(r.from, hdir, g.side), k), g.avatar)));
        r.hallshot = pickShot(r.cameras.hall, [coming(0.25), coming(0.5), coming(0.75)].concat(
            [0, 1, 2, 3, 4, 5, 6, 7, 8].map((k) => trio(lerp(r.from, hallend, k / 8), hdir))), hdir, false);
        r.outshot = pickShot(r.cameras.outside, [trio(outend, plan.out), [sized(landed, r.avatar)]], plan.out, false);
        const lurched = along(plan, WALK_OUT[1] + STUMBLE.travel / 2);
        // The room's own shots, where it names them and they see everyone: the grab, each stretch of the walk, the
        // shove.
        rejected = [];
        r.grabshot = authored(r.cameras.grab, [coming(0.25), coming(0.5), coming(0.75), trio(r.from, hdir)]);
        const parts = r.cameras.walk.length;
        // The first walk camera may run on a rail to cutscene_walk_1_end (a dolly backing away as the three come,
        // DOLLY from the visitor), checked at more moments since it moves; a rail through a wall is not used.
        const rail = r.cameras.walkend && r.cameras.walk.length
            && !env.blocked(r.cameras.walk[0].position, r.cameras.walkend.position)
            && !env.blocked(r.cameras.walkend.position, r.cameras.walk[0].position)
            ? {start: r.cameras.walk[0].position, end: r.cameras.walkend.position} : null;
        r.walkshots = r.cameras.walk.map((camera, i) => {
            const steps = rail && i === 0 ? [0, 1, 2, 3, 4, 5, 6, 7, 8].map((j) => j / 8) : [0, 1, 2, 3].map((j) => j / 3);
            const moments = steps.map((j) => trio(lerp(r.from, hallend, (i + j) / parts), hdir));
            if (rail && i === 0) {
                const pick = authored(camera, moments, (p) => dollyAt(rail.start, rail.end, p, DOLLY));
                return pick ? Object.assign(pick, {rail: rail}) : null;
            }
            return authored(camera, moments);
        });
        lastshots = {hall: r.hallshot, out: r.outshot, grab: r.grabshot, walk: r.walkshots, rejected: rejected,
            from: r.from, hallend: hallend};
        const shoving = [trio(outend, plan.out), [sized(lurched, r.avatar)].concat(trio(outend, plan.out).slice(1))];
        r.shoveshot = lastshots.shove = authored(r.cameras.shove, shoving)
            || pickShot(null, shoving, plan.out, false, shoveOffsets(plan.out));
    };

    /**
     * Where a scene object stands, on the floor of the run, or null.
     *
     * @param {Object} r The run.
     * @param {string} id The object's id.
     * @returns {number[]|null} [x, y, z]
     */
    const objectAt = (r, id) => {
        const at = typeof env.objectAt === 'function' ? env.objectAt(id) : null;
        return Array.isArray(at) ? [at[0], r.from[1], at[2]] : null;
    };

    /**
     * A room's place by its reference ('<kind>:<name>', a role-play place's side ':a' or ':b'), or null.
     *
     * @param {Object} r The run.
     * @param {string} ref
     * @returns {number[]|null} [x, y, z]
     */
    const placeAt = (r, ref) => {
        const [kind, name, side] = String(ref).split(':');
        const lists = {spawn: 'spawns', spot: 'spots', anchor: 'anchors', roleplay: 'roleplay', zone: 'zones'};
        const list = Array.isArray(r.places[lists[kind]]) ? r.places[lists[kind]] : [];
        const entry = list.find((e) => e && e.name === name);
        if (!entry) {
            return null;
        }
        if (kind === 'zone') {
            return Array.isArray(entry.min) && Array.isArray(entry.max) ? [(entry.min[0] + entry.max[0]) / 2,
                Math.max(entry.min[1], r.from[1]), (entry.min[2] + entry.max[2]) / 2] : null;
        }
        const where = kind === 'roleplay' ? entry[side === 'b' ? 'b' : 'a'] : entry;
        const position = where && Array.isArray(where.position) ? where.position.map(Number) : null;
        // A spot is where a thing hangs or stands: the mark is the floor under it.
        return position ? [position[0], kind === 'spot' ? r.from[1] : position[1], position[2]] : null;
    };

    /**
     * The script's marks at places of the room and at points clicked in it; a place the room lacks is the visitor's
     * own (they stand still rather than walk off somewhere).
     *
     * @param {Object} r The run.
     */
    const placeMarks = (r) => {
        Object.entries(r.script.marks || {}).forEach(([name, mark]) => {
            let at = null;
            if (typeof mark.place === 'string' || typeof mark.object === 'string') {
                at = typeof mark.place === 'string' ? placeAt(r, mark.place) : objectAt(r, mark.object);
                if (at && Array.isArray(mark.offset)) {
                    at = [at[0] + mark.offset[0], at[1], at[2] + mark.offset[1]];
                }
            } else if (Array.isArray(mark.at)) {
                at = mark.at.slice(0, 3);
            } else {
                return;
            }
            r.marks[name] = at || r.from;
        });
    };

    /**
     * Where a mark or a person is now (a person: where they were placed last, else their own place).
     *
     * @param {Object} r The run.
     * @param {string} ref
     * @returns {number[]|null}
     */
    const refAt = (r, ref) => (Object.prototype.hasOwnProperty.call(r.marks, ref) ? r.marks[ref] : r.at[ref] || null);

    /**
     * What is looked at or pointed at in a person: their chest, by their own height; at a mark, as high as an avatar's.
     *
     * @param {Object} r The run.
     * @param {string} ref
     * @param {number[]} at Where it is.
     * @returns {number[]}
     */
    const chestOf = (r, ref, at) => chest(sized(at, Object.prototype.hasOwnProperty.call(r.marks, ref) ? null
        : avatarsOf(r, ref)[0]));

    /**
     * The script's named ways (dirs: from a mark or a person to another), fixed as the scene starts.
     *
     * @param {Object} r The run.
     */
    const namedWays = (r) => {
        r.dirs = {};
        Object.entries(r.script.dirs || {}).forEach(([name, d]) => {
            const a = refAt(r, d.from) || r.from;
            const b = refAt(r, d.to) || r.from;
            const length = Math.hypot(b[0] - a[0], b[2] - a[2]);
            r.dirs[name] = length > 1e-6 ? [(b[0] - a[0]) / length, 0, (b[2] - a[2]) / length] : [0, 0, 1];
        });
    };

    /**
     * The avatars a cue is for: the visitor's, each guard's, or one person's.
     *
     * @param {Object} r The run.
     * @param {string} who
     * @returns {Object[]}
     */
    const avatarsOf = (r, who) => {
        if (who === 'visitor' || who === undefined) {
            return [r.avatar];
        }
        if (who === 'guards') {
            return r.guards.map((g) => g.avatar);
        }
        const f = r.figures.find((g) => g.id === who);
        return f && f.avatar ? [f.avatar] : [];
    };

    const heldwalk = (r) => {
        if (r.held) {
            return;
        }
        r.held = true;
        const left = r.guards.find((g) => g.side < 0);
        const right = r.guards.find((g) => g.side > 0);
        r.avatar.act('heldwalk', {by: [left ? left.avatar : null, right ? right.avatar : null], backwards: false});
    };

    // The shot at a moment in the hall: the room's own for the grab or the stretch of the walk, else the scored one.
    const hallShot = (r, t, stretch) => {
        const k = Math.min(0.999, Math.max(0, (t - stretch.from) / (stretch.to - stretch.from)));
        return r.walkshots[Math.floor(k * r.walkshots.length)] || r.hallshot;
    };

    /**
     * Place a guard, turning towards a yaw (as yawTowards) at most GUARD_TURN a second from where it faced, and hand it
     * to the characters in their own way of facing (an item's rotation y: half a turn more).
     *
     * @param {Object} r The run.
     * @param {Object} g The guard {id}.
     * @param {number[]} at Its feet.
     * @param {number} want The yaw it turns to.
     * @param {number} t Milliseconds since the scene began.
     */
    const faceGuard = (r, g, at, want, t) => {
        r.faced = r.faced || {};
        let was = r.faced[g.id];
        if (!was) {
            const facing = typeof env.characters.facingOf === 'function' ? Number(env.characters.facingOf(g.id)) : NaN;
            const fallback = want === null ? 0 : want;
            was = {yaw: Number.isFinite(facing) ? facing - 180 : fallback, t: t};
        }
        if (want === null) {
            want = was.yaw;
        }
        const most = GUARD_TURN * Math.max(0, t - was.t) / 1000;
        const yaw = was.yaw + Math.max(-most, Math.min(most, angleTo(was.yaw, want)));
        r.faced[g.id] = {yaw: yaw, t: t};
        env.characters.script(g.id, at, yaw + 180);
    };

    /**
     * The move of someone at a moment: the last of theirs that has begun (a move holds its end until the next).
     *
     * @param {Object} r The run.
     * @param {string} who visitor or guards
     * @param {number} t
     * @returns {Object|null}
     */
    const moveAt = (r, who, t) => {
        let found = null;
        r.script.moves.forEach((m) => {
            if (m.who === who && t >= m.from && (!found || m.from >= found.from)) {
                found = m;
            }
        });
        return found;
    };

    const dirOf = (r, name) => {
        if (name === 'hall' || name === 'out') {
            return name === 'hall' ? r.hdir : r.plan.out;
        }
        return r.dirs[name] || [0, 0, 1];
    };
    const progress = (m, t) => (t - m.from) / (m.over || m.to - m.from);

    /**
     * How far the visitor's stumble has carried them: by their avatar's own lurch, or over STUMBLE's time; kept once
     * they stand up.
     *
     * @param {Object} r The run.
     * @param {number} t
     * @param {number} from When the stumble began.
     * @returns {number}
     */
    const stumbled = (r, t, from) => {
        if (!r.stood) {
            r.travel = r.stumbling && typeof r.avatar.actTravel === 'function' ? r.avatar.actTravel()
                : STUMBLE.travel * Math.min(1, (t - from) / STUMBLE.lurch);
        }
        return r.travel;
    };

    /**
     * Where a path puts someone at a moment.
     *
     * @param {Object} r The run.
     * @param {Object} m The move.
     * @param {number} t
     * @param {Object|null} g The guard, or null for the visitor.
     * @param {number[]} self The visitor's feet this frame (for "beside the visitor").
     * @returns {number[]}
     */
    const pathAt = (r, m, t, g, self) => {
        const point = (p) => {
            if (typeof p === 'string') {
                if (p === 'post') {
                    return g ? g.home : r.from;
                }
                return r.marks[p];
            }
            if (p.stumble !== undefined) {
                const base = r.marks[p.stumble];
                const dir = dirOf(r, p.dir);
                const travel = stumbled(r, t, m.from);
                return [base[0] + dir[0] * travel, base[1], base[2] + dir[2] * travel];
            }
            const by = p.beside === 'visitor' ? self : refAt(r, p.beside) || self;
            return besideOf(by, dirOf(r, p.dir), g ? g.side || p.side || 1 : p.side || 0);
        };
        const a = point(m.path[0]);
        return m.path.length > 1 ? lerp(a, point(m.path[1]), progress(m, t)) : a;
    };

    /**
     * The yaw a move's face asks for.
     *
     * @param {Object} r The run.
     * @param {Object} m The move.
     * @param {number} t
     * @param {number[]} at Where they are.
     * @param {number[]|null} going Where they go (a path's end), for {going}.
     * @returns {number}
     */
    const faceAt = (r, m, t, at, going) => {
        const f = m.face;
        if (f && typeof f === 'object' && f.towards !== undefined) {
            const target = f.towards === 'visitor' ? r.at.visitor : refAt(r, f.towards);
            return target && Math.hypot(target[0] - at[0], target[2] - at[2]) > 0.05 ? yawTowards(at, target) : null;
        }
        if (typeof f === 'string') {
            return yawTowards([0, 0, 0], dirOf(r, f));
        }
        if (f.back) {
            const dir = dirOf(r, f.back);
            return yawTowards([0, 0, 0], [-dir[0], 0, -dir[2]]);
        }
        const yaw = yawTowards([0, 0, 0], dirOf(r, f.turn || f.going));
        if (f.turn && m.who !== 'visitor') {
            return yaw;
        }
        if (f.turn) {
            return r.fromyaw + angleTo(r.fromyaw, yaw) * Math.min(1, (t - m.from) / (m.to - m.from));
        }
        return progress(m, t) < 1 && going && Math.hypot(going[0] - at[0], going[2] - at[2]) > 0.05 ? yawTowards(at, going) : yaw;
    };

    /**
     * Play one of the doorway scene's own poses (THROWN_OUT), as they always played: the visitor walked by the guards,
     * shoved by them, stumbling and standing up.
     *
     * @param {Object} r The run.
     * @param {Object} c The cue.
     * @returns {boolean} whether it was one
     */
    const ownPose = (r, c) => {
        const who = c.who === undefined ? 'visitor' : c.who;
        const own = c.target === undefined;
        if (c.act === 'heldwalk' && who === 'visitor' && own) {
            heldwalk(r);
        } else if (c.act === 'shove' && who === 'guards' && own) {
            r.guards.forEach((g) => g.avatar.act('shove', {target: r.avatar, side: g.side > 0 ? 'right' : 'left'}));
        } else if (c.act === 'stumble' && who === 'visitor') {
            r.stumbling = r.avatar.act('stumble') > 0;
        } else if (c.act === 'standup' && who === 'visitor') {
            r.stood = true;
            r.avatar.act('standup');
        } else {
            return false;
        }
        return true;
    };

    /**
     * Play any other pose, a gesture, a dance or a figure's own words.
     *
     * @param {Object} r The run.
     * @param {Object} c The cue.
     * @returns {boolean} whether it was one
     */
    const otherCue = (r, c) => {
        const who = c.who === undefined ? 'visitor' : c.who;
        if (c.act) {
            // At a person when it names one (a shove, an arm held).
            const target = c.target !== undefined ? avatarsOf(r, c.target)[0] || null : null;
            avatarsOf(r, who).forEach((a) => a.act(c.act, target ? {target: target} : {}));
        } else if (c.gesture) {
            const at = c.target !== undefined ? refAt(r, c.target) : null;
            avatarsOf(r, who).filter((a) => typeof a.gesture === 'function').forEach((a) => a.gesture(c.gesture,
                at ? {target: chestOf(r, c.target, at)} : {}));
        } else if (c.dance) {
            avatarsOf(r, who).filter((a) => typeof a.move === 'function').forEach((a) => a.move(c.dance));
        } else if (c.say && typeof c.say === 'object') {
            const at = who === 'visitor' ? r.at.visitor : refAt(r, who);
            if (at) {
                env.say(c.say.text, at.slice(), who === 'visitor' ? null : who);
            }
        } else {
            return false;
        }
        return true;
    };

    /**
     * Run the cues that are due: those at or before now, of this phase, once each.
     *
     * @param {Object} r The run.
     * @param {number} t
     * @param {string} phase before or after (the moves)
     * @param {number[]} self The visitor's feet (for the line).
     */
    const cues = (r, t, phase, self) => {
        r.script.cues.forEach((c, i) => {
            if (r.cued[i] || t < c.at || (c.when === 'after' ? 'after' : 'before') !== phase || r.ending) {
                return;
            }
            r.cued[i] = true;
            if (ownPose(r, c) || otherCue(r, c)) {
                return;
            }
            if (c.door) {
                env.door(r.door.clip, c.door, c.instant ? 0 : r.door.duration);
            } else if (c.say === 'line') {
                if (r.line) {
                    env.say(r.line, self.slice());
                }
            } else if (c.end) {
                end();
            }
        });
    };

    /**
     * The shot of the stretch now, and who it films.
     *
     * @param {Object} r The run.
     * @param {number} t
     * @param {number[]} self The visitor's feet.
     * @param {number[][]} guards Where the guards are, in order.
     */
    const filmAt = (r, t, self, guards) => {
        const stretch = r.script.shots.find((sh) => t >= sh.from && t < sh.to) || r.script.shots[r.script.shots.length - 1];
        if (stretch.camera !== undefined) {
            const named = cameraOf(r.places, stretch.camera);
            if (named) {
                shot(named);
                return;
            }
        }
        if (stretch.view) {
            const look = stretch.view.look;
            const target = Array.isArray(look) ? look : refAt(r, look.who === 'visitor' ? 'visitor' : look.who);
            let at = self;
            if (Array.isArray(look)) {
                at = look;
            } else if (target) {
                at = chestOf(r, look.who, target);
            }
            shot({position: stretch.view.position, look: at});
            return;
        }
        if (!r.plan) {
            // A camera the room no longer has: the view stays where it was.
            return;
        }
        const me = sized(self, r.avatar);
        const people = [me].concat(t < r.script.guardsout ? guards.map((at, i) => sized(at, r.guards[i].avatar)) : []);
        const outend = r.marks.outend ? sized(r.marks.outend, r.avatar) : me;
        switch (stretch.shot) {
            case 'grab':
                film(r.grabshot || r.hallshot, [me]);
                return;
            case 'walk':
                film(hallShot(r, t, stretch), people);
                return;
            case 'shove':
                if (r.shoveshot && (r.shoveshot.offset || r.shoveshot.aim)) {
                    film(r.shoveshot, [outend].concat(r.guards.map((g) =>
                        sized(besideOf(outend, r.plan.out, g.side), g.avatar))));
                    return;
                }
        }
        // Fixed where it was chosen (at the doors), not following them from inside the building.
        film(r.outshot, r.outshot.offset ? [outend] : people);
    };

    /**
     * One frame of a scene: the cues due, everyone placed and turned as their moves say, the shot, the later cues.
     *
     * @param {number} t Milliseconds since it began.
     */
    const frame = (t) => {
        const r = run;
        if (!r.staged) {
            stage(r);
        }
        cues(r, t, 'before', null);
        const vm = moveAt(r, 'visitor', t);
        const self = pathAt(r, vm, t, null, null);
        r.at.visitor = self;
        const selfyaw = faceAt(r, vm, t, self, null);
        if (selfyaw !== null) {
            r.selfyaw = selfyaw;
        } else if (r.selfyaw === undefined) {
            r.selfyaw = r.fromyaw;
        }
        poseSelf(r.avatar, self, r.selfyaw);
        const gm = moveAt(r, 'guards', t);
        const guards = !gm ? [] : r.guards.map((g) => {
            const at = pathAt(r, gm, t, g, self);
            const going = gm.path.length > 1 ? pathAt(r, Object.assign({}, gm, {path: [gm.path[1]]}), t, g, self) : null;
            faceGuard(r, g, at, faceAt(r, gm, t, at, going), t);
            return at;
        });
        // The scene's own people, each as their moves say (one who has none yet stays where they are).
        r.figures.forEach((g) => {
            const m = moveAt(r, g.id, t);
            if (!m) {
                return;
            }
            const at = pathAt(r, m, t, g, self);
            const going = m.path.length > 1 ? pathAt(r, Object.assign({}, m, {path: [m.path[1]]}), t, g, self) : null;
            faceGuard(r, g, at, faceAt(r, m, t, at, going), t);
            r.at[g.id] = at;
        });
        filmAt(r, t, self, guards);
        cues(r, t, 'after', self);
    };

    return {
        /**
         * Whether a rule's cut scene can be shown here now.
         *
         * @param {Object} rule A rule of houserules.js rulesOf().
         * @returns {boolean}
         */
        can(rule) {
            const name = rule && rule.reset ? String(rule.reset.cutscene || '') : '';
            return !run && !env.isXr() && placesFit(name, env.places());
        },

        /**
         * Show a rule's cut scene, then land on the landing start point.
         *
         * @param {Object} rule The rule.
         * @param {string|null} landing The start point's id.
         * @param {Function} land Puts the visitor there (called behind the last fade).
         * @returns {Promise} done when the visitor has landed
         */
        play(rule, landing, land) {
            const places = env.places() || {};
            const script = sceneOf(rule.reset.cutscene);
            // A scene through the room's doors (the airport's) needs them and the landing outside; others neither.
            let door = null;
            let plan = null;
            if (script && script.needs.doors > 0) {
                door = places.doors[0];
                const nodes = (Array.isArray(door.nodes) ? door.nodes : []).map((n) => env.nodeAt(n)).filter(Boolean);
                const landat = (landing && env.spawnAt(landing)) || null;
                if (!nodes.length || !landat) {
                    return Promise.reject(new Error('cutscene: the room lacks its doors or the landing'));
                }
                plan = doorwayPlan([0, 1, 2].map((i) => nodes.reduce((sum, p) => sum + p[i], 0) / nodes.length), landat);
            }
            const standing = env.standing();
            const from = standing.position.slice(0, 3);
            const fromyaw = Number(standing.yaw) || 0;
            const yaw = fromyaw * Math.PI / 180;
            const across = [Math.cos(yaw), 0, -Math.sin(yaw)];
            const guards = (Array.isArray(rule.enforcers) ? rule.enforcers : []).map((id) => ({id: id,
                avatar: env.characters.avatarOf(id)}))
                .filter((g) => g.avatar && typeof g.avatar.act === 'function').slice(0, 2)
                .map((g, i) => Object.assign(g, {side: i === 0 ? 1 : -1, home: null, holding: false}));
            // The scene's own people it moves or cues (not the guards), as far as the room has them.
            const figures = figuresOf(script || {}).filter((id) => !guards.some((g) => g.id === id))
                .map((id) => ({id: id, avatar: env.characters.avatarOf(id) || null, side: 0, home: null}))
                .filter((g) => g.avatar || env.characters.placeOf(g.id));
            hush();
            return env.lend().then((avatar) => new Promise((resolve) => {
                guards.concat(figures).forEach((g) => {
                    g.home = env.characters.placeOf(g.id) || from;
                });
                const at = {visitor: from};
                figures.forEach((g) => {
                    at[g.id] = g.home;
                });
                run = {rule: rule, script: script, cued: [], avatar: avatar, guards: guards, figures: figures, at: at,
                    places: places, from: from, fromyaw: fromyaw, across: across,
                    cameras: Object.assign({hall: cameraOf(places, 'hall_security'),
                        outside: cameraOf(places, 'doors_outside')}, cameraSet(places, rule.reset.cameras)),
                    door: door ? {clip: String(door.clip), duration: Number(door.duration) || 1.2} : null,
                    plan: plan, line: String(rule.reset.line || ''), land: land,
                    start: Date.now(), resolve: resolve, ending: false};
                env.canvas.addEventListener('pointerdown', onSkip);
                window.addEventListener('keydown', onKey, true);
            }));
        },

        /**
         * Whether a cut scene is showing (the room is drawn from camera(); the visitor's controls wait).
         *
         * @returns {boolean}
         */
        playing: () => !!run,

        /**
         * The shots the last scene chose, with how well each saw the people (for tests and checks of a room).
         *
         * @returns {Object|null} {hall, out, shove}, each {named} or {offset}, with score and total
         */
        shots: () => lastshots,

        /**
         * The camera to draw from while playing.
         *
         * @returns {Object}
         */
        camera: () => view,

        /**
         * Each frame while playing.
         *
         * @param {number} nowms Milliseconds (performance.now()).
         */
        update(nowms) {
            if (!run || run.ending) {
                if (run && run.avatar) {
                    tick(run.avatar, nowms);
                }
                return;
            }
            const avatar = run.avatar;
            frame(Date.now() - run.start);
            tick(avatar, nowms);
        },

        /** Skip to the end (it still lands), when it may be skipped. */
        skip: onSkip,

        /** Release everything. */
        dispose() {
            env.canvas.removeEventListener('pointerdown', onSkip);
            window.removeEventListener('keydown', onKey, true);
            if (run) {
                run.guards.concat(run.figures).forEach((g) => env.characters.release(g.id));
                env.giveBack();
                run = null;
            }
        },
    };
};
