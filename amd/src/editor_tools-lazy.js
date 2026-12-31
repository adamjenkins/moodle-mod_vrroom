// This file is part of Moodle - http://moodle.org/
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
// along with Moodle.  If not, see <http://www.gnu.org/licenses/>.

/**
 * Tools in the hand, what they work on, lanes and canvases in the room editor (room_tools.php and room_canvases.php; what they do
 * is in the runtime's toolrules.js).
 *
 * @module     mod_vrroom/editor_tools-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {itemEvents, laneEvents, lanesOf, struckSpec, toolSpec} from 'vrroomruntime_builtin/toolrules';

/** @var {Object} The limits of room_tools.php and room_canvases.php. */
export const TOOLS = Object.freeze({glows: 60, lanes: 4, words: 200, word: 60, rounds: 10, on: 60, name: 80, paints: 60, marks: 10,
    strokes: 3000});

const HANDS = ['either', 'left', 'right'];
const SIDES = ['', 'left', 'right'];
const DOES = ['strike', 'touch', 'wipe', 'light', 'find'];
const PARTS = ['', 'point', 'line', 'beam'];
const KEEPS = ['take', 'begins', 'stays'];
const SURFACES = ['canvas', 'paper', 'board'];
const PERSONS = ['visit', 'person'];
const BRUSHES = ['round', 'flat', 'fan', 'dry', 'knife', 'wash', 'pencil', 'charcoal', 'chalk', 'marker', 'spray', 'eraser'];

/** The numbers: [least, most, step, what is taken when nothing is said]. */
const NUMBERS = {speed: [0, 10, '0.1', 0], rub: [0.05, 20, '0.05', 0.5], 'for': [0, 30, '0.1', 0], buzz: [0, 1, '0.1', 0.5]};
const PART = {radius: [0.002, 1, '0.005', 0.03], angle: [2, 60, '1', 14], far: [0.1, 30, '0.1', 8]};
const LANE = {from: [3, 20, '0.5', 7], apart: [0.3, 2, '0.1', 0.7], speed: [0.3, 4, '0.1', 1.2], every: [0.8, 20, '0.1', 2.4],
    pass: [0, 1, '0.05', 0], turn: [-360, 360, '1', 0]};
const BEAMS = [1, 6, '1', 1];
const DARK = [0, 1, '0.01', 0];
const ROUND = {take: [1, 100, '1', 10], every: LANE.every, speed: LANE.speed};
/** Which numbers count for what a tool does. */
const COUNTS = {strike: ['speed'], touch: ['speed'], wipe: ['rub'], light: ['for'], find: []};

const NOTWITH = ['physics', 'line', 'handle', 'held', 'with', 'opens'];
const MARK = /^[a-z0-9][a-z0-9_-]{0,31}$/;
const COLOUR = /^#[0-9a-f]{6}$/i;

const words = (prefix, list) => list.map((one) => `${prefix}_${one || 'any'}`);

/** @var {string[]} The strings of the fields. */
export const TOOL_STRINGS = ['editortool', 'editortooladd', 'editortoolhand', ...words('editortoolhand', HANDS), 'editortoolkeeps',
    ...words('editortoolkeeps', KEEPS), 'editortooldoes', ...words('editortooldoes', DOES), 'editortoolpart',
    ...words('editortoolpart', PARTS), 'editortoolfrom', 'editortoolto', 'editortoolradius', 'editortoolangle', 'editortoolfar',
    'editortoolgrip', 'editortoolturn', 'editortoolon', 'editortoolmarks', 'editortoolspeed', 'editortoolrub', 'editortoolfor',
    'editortoolbuzz', 'editortoolsound', 'editortoolwrong', 'editorstruck', 'editorstruckadd', 'editorstruckmark',
    'editorstruckside', ...words('editorstruckside', SIDES), 'editorstruckgone', 'editorstruckunseen', 'editorstruckbeams',
    'editortoolshadows', 'editordark', 'editordarkglow', 'editordarkparts', 'editorlane',
    'editorlaneadd', 'editorlanes', 'editorlanepick', 'editorlaneturn', 'editorlanebegins', 'editorlanefrom', 'editorlaneapart',
    'editorlanespeed', 'editorlaneevery', 'editorlanepass', 'editorlaneleft', 'editorlaneright', 'editorlaneany',
    'editorlanething', 'editorlanethingadd', 'editorlaneround', 'editorlaneroundadd', 'editorlanetake', 'editorcanvassurface',
    ...words('editorcanvassurface', SURFACES), 'editorcanvasground', 'editorcanvasstand', 'editorcanvaspicture',
    'editorcanvaskeeps', ...words('editorcanvaskeeps', PERSONS), 'editorcanvasbrushes', ...words('editorcanvasbrush', BRUSHES),
    'editorcanvaspaints', 'editorcanvasmarks', 'editorname', 'editornothing', 'editorrideremove', 'editorwidth',
    'editorheight', 'editornofile'];

const AXES = ['X', 'Y', 'Z'];

const list = (value) => (Array.isArray(value) ? value : []);
const isObject = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
// (An object without anything in it comes from the server as an empty list.)
const mapOf = (value) => (isObject(value) ? value : {});
const isThere = (value) => !!value && typeof value === 'object';
const within = (raw, [least, most]) => String(raw).trim() !== '' && Number(raw) >= least && Number(raw) <= most;
const nameOf = (thing) => String(thing.name || thing.id);
const split = (raw) => String(raw ?? '').split(/[\s,;]+/).filter(Boolean);
const lines = (raw) => String(raw ?? '').split(/\r?\n/).map((line) => line.trim().slice(0, TOOLS.word)).filter(Boolean);

// Whether a thing is a tool in the hand. (A painting has a tool too: what it is painted with.)
const isTool = (object) => object.kind !== 'paint' && isThere(object.tool);

/**
 * Whether a thing can be a tool in the hand: a model that nothing else moves.
 *
 * @param {Object} object
 * @returns {boolean}
 */
const mayTool = (object) => ['model', 'grabbable'].includes(object.kind) && !object.placement && !isThere(object.struck)
    && !NOTWITH.some((key) => object[key]);

const mayStruck = (object) => ['model', 'grabbable', 'image', 'text', 'hotspot'].includes(object.kind) && !object.placement
    && !isTool(object);

const soundsOf = (scene) => list(scene.interactables).filter((item) => isObject(item) && item.kind === 'media'
    && item.media === 'audio');
const shownThings = (scene) => list(scene.interactables).concat(list(scene.props)).filter((item) => isObject(item) && item.id);
const struckOf = (scene) => list(scene.interactables).filter((item) => isObject(item) && struckSpec(item));
const modelsOf = (scene) => list(scene.interactables).filter((item) => isObject(item)
    && ['model', 'grabbable'].includes(item.kind) && !isTool(item));

// A number: what is usual is not written.
const setNumber = (object, key, raw, [least, most, , usual]) => {
    if (!within(raw, [least, most])) {
        return false;
    }
    if (Number(raw) === usual) {
        delete object[key];
    } else {
        object[key] = Number(raw);
    }
    return true;
};
const setWord = (object, key, raw, all, usual) => {
    if (!all.includes(raw)) {
        return false;
    }
    if (raw === usual) {
        delete object[key];
    } else {
        object[key] = raw;
    }
    return true;
};
const setSwitch = (object, key, raw) => {
    if (raw) {
        object[key] = true;
    } else {
        delete object[key];
    }
    return true;
};
const setSound = (scene, object, key, raw) => {
    if (raw && !soundsOf(scene).some((item) => item.id === raw)) {
        return false;
    }
    if (raw) {
        object[key] = raw;
    } else {
        delete object[key];
    }
    return true;
};
const setThree = (object, key, axis, raw, far) => {
    if (!within(raw, [-far, far])) {
        return false;
    }
    const value = [0, 1, 2].map((i) => Number(list(object[key])[i]) || 0);
    value[axis] = Number(raw);
    object[key] = value;
    return true;
};

/**
 * Change one thing of a tool.
 *
 * @param {Object} scene The room.
 * @param {Object} object The thing (changed).
 * @param {string} path add | remove | keeps | hand | does | kind | from.<0-2> | to.<0-2> | grip.<0-2> | turn.<0-2> | radius |
 *     angle | far | on.<id> | marks | speed | rub | for | buzz | sound | wrong
 * @param {*} raw The value.
 * @returns {boolean} False when the value is not usable (nothing changes)
 */
export const applyTool = (scene, object, path, raw) => { // eslint-disable-line complexity
    const [key, ...rest] = path.split('.');
    const at = rest.join('.');
    if (key === 'add') {
        if (!mayTool(object) || isTool(object)) {
            return false;
        }
        object.tool = {does: 'touch'};
        return true;
    }
    if (!isTool(object)) {
        return false;
    }
    if (key === 'remove') {
        delete object.tool;
        return true;
    }
    const tool = mapOf(object.tool);
    object.tool = tool;
    const part = mapOf(tool.part);
    switch (key) {
        case 'keeps':
            ['begins', 'stays'].forEach((one) => setSwitch(tool, one, raw === one));
            return KEEPS.includes(raw);
        case 'hand':
            return setWord(tool, 'hand', raw, HANDS, 'either');
        case 'does':
            return setWord(tool, 'does', raw, DOES);
        case 'kind':
            if (raw === '') {
                delete tool.part;
                return true;
            }
            tool.part = part;
            return setWord(part, 'kind', raw, PARTS);
        case 'from':
        case 'to':
            return !!part.kind && setThree(part, key, Number(at), raw, 3);
        case 'radius':
        case 'angle':
        case 'far': {
            const kind = part.kind || (toolSpec(object) || {part: {}}).part.kind;
            tool.part = {...part, kind: kind};
            return setNumber(tool.part, key, raw, PART[key]);
        }
        case 'grip':
            return setThree(tool, key, Number(at), raw, 3);
        case 'turn':
            return setThree(tool, key, Number(at), raw, 360);
        case 'on': {
            const on = list(tool.on).filter((id) => id !== at);
            tool.on = raw ? on.concat([at]) : on;
            if (!tool.on.length) {
                delete tool.on;
            }
            return on.length < TOOLS.on;
        }
        case 'marks': {
            const marks = Array.from(new Set(split(String(raw).toLowerCase())));
            if (marks.some((mark) => !MARK.test(mark)) || marks.length > TOOLS.on) {
                return false;
            }
            tool.marks = marks;
            if (!marks.length) {
                delete tool.marks;
            }
            return true;
        }
        case 'shadows':
            return setSwitch(tool, key, raw);
        case 'sound':
        case 'wrong':
            return setSound(scene, tool, key, raw);
    }
    // (What is usual depends on what the tool does: a number that is given is written.)
    return !!NUMBERS[key] && setNumber(tool, key, raw, [...NUMBERS[key].slice(0, 3)]);
};

/**
 * Change one thing of what tools do to a thing.
 *
 * @param {Object} scene The room (changed).
 * @param {Object} object The thing (changed).
 * @param {string} path add | remove | mark | side | gone | unseen | beams
 * @param {*} raw The value.
 * @returns {boolean}
 */
export const applyStruck = (scene, object, path, raw) => {
    if (path === 'add') {
        if (!mayStruck(object) || isThere(object.struck)) {
            return false;
        }
        object.struck = {gone: true};
        return true;
    }
    if (!isThere(object.struck)) {
        return false;
    }
    if (path === 'remove') {
        delete object.struck;
        settleTools({scenes: [scene]});
        return true;
    }
    const struck = mapOf(object.struck);
    object.struck = struck;
    if (path === 'mark') {
        const mark = String(raw).trim().toLowerCase();
        if (mark && !MARK.test(mark)) {
            return false;
        }
        struck.mark = mark;
        if (!mark) {
            delete struck.mark;
        }
        return true;
    }
    if (path === 'beams') {
        return Number.isInteger(Number(raw)) && setNumber(struck, path, raw, BEAMS);
    }
    return path === 'side' ? setWord(struck, 'side', raw, SIDES, '') : ['gone', 'unseen'].includes(path)
        && setSwitch(struck, path, raw);
};

/**
 * Change how dark a room is, or what glows on in it.
 *
 * @param {Object} scene The room (changed).
 * @param {string} path level | parts (names of the room's model) | glow.<id> (a thing)
 * @param {*} raw The value.
 * @returns {boolean}
 */
export const applyDark = (scene, path, raw) => {
    const dark = mapOf(scene.dark);
    const things = new Set(shownThings(scene).map((item) => item.id));
    let glows = list(dark.glows);
    if (path === 'level') {
        if (!setNumber(dark, 'level', raw, DARK)) {
            return false;
        }
    } else if (path === 'parts') {
        glows = glows.filter((name) => things.has(name)).concat(Array.from(new Set(String(raw).split(/[,;\n]+/)
            .map((name) => name.trim().slice(0, TOOLS.glows)).filter((name) => name && !things.has(name)))));
    } else {
        const id = path.slice('glow.'.length);
        glows = glows.filter((name) => name !== id).concat(raw ? [id] : []);
    }
    if (glows.length > TOOLS.glows) {
        return false;
    }
    dark.glows = glows;
    if (!glows.length) {
        delete dark.glows;
    }
    scene.dark = dark;
    if (!Object.keys(dark).length) {
        delete scene.dark;
    }
    return true;
};

/**
 * The fields of how dark a room is.
 *
 * @param {Object} scene The room.
 * @param {Object} str TOOL_STRINGS.
 * @param {Object} make The inspector's builders {field, option}
 * @returns {Object[]}
 */
export const darkFields = (scene, str, make) => {
    const {at, text} = makers(make, str, 'dark');
    const dark = mapOf(scene.dark);
    const things = new Set(shownThings(scene).map((item) => item.id));
    return [at('level', str.editordark, {isrange: true, value: String(dark.level ?? 0), step: DARK[2], min: '0', max: '1'}),
        ...(isThere(scene.dark) ? [text('parts', str.editordarkparts, list(dark.glows).filter((name) => !things.has(name))
            .join(', '), 1000)] : [])];
};

// The words of a lane for one side, written one to a line; a word that was there keeps its mark.
const setLaneWords = (lane, side, raw) => {
    const all = list(lane.things);
    const isOf = (thing) => typeof thing.text === 'string' && (thing.side || '') === side;
    const mine = lines(raw).map((text) => all.find((thing) => isOf(thing) && thing.text === text)
        || {text: text, ...(side ? {side: side} : {})});
    const things = all.filter((thing) => !isOf(thing)).concat(mine);
    if (!things.length || things.length > TOOLS.words) {
        return false;
    }
    lane.things = things;
    return true;
};

const applyLaneList = (scene, lane, key, n, what, raw) => {
    const things = list(lane.things);
    const objects = things.filter((thing) => thing.object);
    const rounds = list(lane.rounds);
    switch (key) {
        case 'thingadd':
            if (!modelsOf(scene).length || things.length >= TOOLS.words) {
                return false;
            }
            lane.things = things.concat([{object: modelsOf(scene)[0].id}]);
            return true;
        case 'thingremove':
            lane.things = things.filter((thing) => thing !== objects[n]);
            return lane.things.length > 0;
        case 'thing':
            if (what === 'side') {
                return !!objects[n] && setWord(objects[n], 'side', raw, SIDES, '');
            }
            if (!objects[n] || !modelsOf(scene).some((item) => item.id === raw)) {
                return false;
            }
            objects[n].object = raw;
            return true;
        case 'roundadd':
            if (rounds.length >= TOOLS.rounds) {
                return false;
            }
            // (One that has none has one round already.)
            lane.rounds = (rounds.length ? rounds : [{}]).concat([{}]).map((round) => mapOf(round));
            return true;
        case 'roundremove':
            lane.rounds = rounds.filter((round, i) => i !== n);
            if (!lane.rounds.length) {
                delete lane.rounds;
            }
            return true;
        case 'round':
            lane.rounds = rounds.map((round) => mapOf(round));
            return !!lane.rounds[n] && !!ROUND[what] && setNumber(lane.rounds[n], what, raw, ROUND[what].slice(0, 3));
    }
    return false;
};

/**
 * Change one thing of a room's lanes.
 *
 * @param {Object} scene The room (changed).
 * @param {string} path add | remove.<n> | at.<n> (where one clicked) | <n>.<key>...
 * @param {*} raw The value.
 * @param {Object} str TOOL_STRINGS.
 * @param {Function} newId (prefix) → a new id
 * @returns {boolean}
 */
export const applyLane = (scene, path, raw, str, newId) => { // eslint-disable-line complexity
    const lanes = list(scene.lanes);
    const [first, second, third, fourth] = path.split('.');
    if (first === 'add') {
        if (lanes.length >= TOOLS.lanes) {
            return false;
        }
        const start = list(scene.spawn).find(isObject) || {};
        scene.lanes = lanes.concat([{id: newId('l'), name: str.editorlane.replace('{$a}', String(lanes.length + 1)),
            at: [0, 1, 2].map((i) => Number(list(start.position)[i]) || 0), turn: Number(start.yaw) || 0,
            things: [{text: str.editorlaneleft, side: 'left'}, {text: str.editorlaneright, side: 'right'}]}]);
        return true;
    }
    const lane = lanes[Number(['remove', 'at'].includes(first) ? second : first)];
    if (!isObject(lane)) {
        return false;
    }
    if (first === 'remove') {
        scene.lanes = lanes.filter((one) => one !== lane);
        if (!scene.lanes.length) {
            delete scene.lanes;
        }
        return true;
    }
    if (first === 'at') {
        if (!Array.isArray(raw) || raw.length !== 3) {
            return false;
        }
        lane.at = raw.map((v) => Math.round(v * 1000) / 1000 + 0);
        return true;
    }
    switch (second) {
        case 'name':
            lane.name = String(raw).trim().slice(0, TOOLS.name) || lane.name;
            return !!String(raw).trim();
        case 'place':
            return setThree(lane, 'at', Number(third), raw, 1000);
        case 'begins':
            return setSwitch(lane, 'begins', raw);
        case 'words':
            return setLaneWords(lane, third === 'any' ? '' : third, raw);
        case 'sound':
        case 'wrong':
            return setSound(scene, lane, second, raw);
    }
    if (LANE[second]) {
        return setNumber(lane, second, raw, LANE[second]);
    }
    return applyLaneList(scene, lane, second, Number(third), fourth, raw);
};

/**
 * Change one thing of a canvas that the inspector's own fields do not know.
 *
 * @param {Object} object The canvas (changed).
 * @param {string} path surface | stand | keeps | brush.<name> | paints | marks
 * @param {*} raw The value.
 * @returns {boolean}
 */
export const applyCanvas = (object, path, raw) => {
    const [key, at] = path.split('.');
    switch (key) {
        case 'surface':
            return setWord(object, 'surface', raw, SURFACES);
        case 'keeps':
            return setWord(object, 'keeps', raw, PERSONS, 'visit');
        case 'stand':
            object.stand = !!raw;
            return true;
        case 'brush': {
            const mine = new Set(list(object.brushes).length ? object.brushes : BRUSHES);
            mine[raw ? 'add' : 'delete'](at);
            if (!mine.size) {
                return false;
            }
            object.brushes = BRUSHES.filter((name) => mine.has(name));
            if (object.brushes.length === BRUSHES.length) {
                delete object.brushes;
            }
            return true;
        }
        case 'paints': {
            const paints = split(raw).map((colour) => colour.toLowerCase());
            if (paints.some((colour) => !COLOUR.test(colour)) || paints.length > TOOLS.paints) {
                return false;
            }
            object.paints = paints;
            if (!paints.length) {
                delete object.paints;
            }
            return true;
        }
        case 'marks': {
            const marks = Array.from(new Set(split(raw).map(Number))).sort((a, b) => a - b);
            if (marks.some((n) => !Number.isInteger(n) || n < 1 || n > TOOLS.strokes) || marks.length > TOOLS.marks) {
                return false;
            }
            object.marks = marks;
            if (!marks.length) {
                delete object.marks;
            }
            return true;
        }
    }
    return false;
};

/**
 * After any change of the document: a tool works on nothing that is gone, plays no sound that is gone, and nothing that is gone
 * comes along a lane.
 *
 * @param {Object} doc The document (changed).
 */
export const settleTools = (doc) => {
    list(doc.scenes).filter(isObject).forEach((scene) => {
        const sounds = new Set(soundsOf(scene).map((item) => item.id));
        const settleSounds = (one) => ['sound', 'wrong'].filter((key) => one[key] && !sounds.has(one[key]))
            .forEach((key) => delete one[key]);
        const struck = new Set(struckOf(scene).map((item) => item.id));
        list(scene.interactables).filter((item) => isObject(item) && isTool(item) && isObject(item.tool)).forEach(({tool}) => {
            settleSounds(tool);
            if (tool.on) {
                tool.on = list(tool.on).filter((id) => struck.has(id));
                if (!tool.on.length) {
                    delete tool.on;
                }
            }
        });
        if (isThere(scene.dark)) {
            // (A thing that is gone; a name with other signs in it is one of the room's model.)
            const there = new Set(shownThings(scene).map((item) => item.id));
            const glows = list(mapOf(scene.dark).glows).filter((name) => there.has(name) || !/^[a-z]+-[a-z0-9]{4,}$/.test(name));
            scene.dark = {...scene.dark, glows: glows};
            if (!glows.length) {
                delete scene.dark.glows;
            }
            if (!Object.keys(scene.dark).length) {
                delete scene.dark;
            }
        }
        if (scene.lanes) {
            const models = new Set(modelsOf(scene).map((item) => item.id));
            scene.lanes = list(scene.lanes).filter(isObject);
            scene.lanes.forEach((lane) => {
                settleSounds(lane);
                lane.things = list(lane.things).filter((thing) => isObject(thing) && (!thing.object || models.has(thing.object)));
            });
            scene.lanes = scene.lanes.filter((lane) => lane.things.length);
            if (!scene.lanes.length) {
                delete scene.lanes;
            }
        }
    });
};

/**
 * What is done with tools, in lanes and on canvases, for tasks and rules (as room_tools::item_events(), lane_events() and
 * room_canvases::item_events()).
 *
 * @param {Object} scene The room.
 * @param {Object} say What each is called, by its ending without a number: {hit, wrong, taken, put, 'struck-hit', 'hit-left',
 *     'hit-right', 'struck-wrong', started, done, 'lane-hit', 'lane-wrong', missed, round, begun, strokes, finished}: with {$a} for
 *     a name (round and strokes: {$a->name} and {$a->n})
 * @returns {Object[]} [{value, label}]
 */
export const toolTargets = (scene, say) => {
    const called = (one, event, kind) => {
        const ending = event.slice(String(one.id).length + 1);
        const [, what, n] = /^(.*?)(?:-(\d+))?$/.exec(ending);
        const word = say[`${kind}-${what}`] || say[what] || ending;
        return {value: event, label: String(word).replace(/\{\$a(->name)?\}/g, () => nameOf(one)).replace('{$a->n}', n || '')};
    };
    return list(scene.interactables).filter(isObject).flatMap((item) => itemEvents(item).map((event) => called(item, event,
        struckSpec(item) ? 'struck' : ''))).concat(lanesOf(scene).flatMap((lane) => laneEvents(lane)
        .map((event) => called(lane, event, 'lane'))));
};

const makers = ({field, option}, str, type) => {
    const at = (path, label, extra) => field(`${type}-${path.replace(/[^A-Za-z0-9]+/g, '-')}`, label, `${type}.${path}`, type,
        extra);
    return {
        at: at,
        title: (path, label, buttons) => at(path, label, {isheading: true, buttons: buttons.map(([name, text, pick]) => ({
            name: `${type}.${name}`, label: text, title: `${label}: ${text}`, pick: !!pick}))}),
        number: (path, label, value, [least, most, step]) => at(path, label, {isnumber: true, value: String(value), step: step,
            min: String(least), max: String(most)}),
        text: (path, label, value, most = '') => at(path, label, {istext: true, value: value || '', maxlength: String(most)}),
        lines: (path, label, value) => at(path, label, {istextarea: true, value: value}),
        tick: (path, label, checked) => at(path, label, {ischeckbox: true, checked: !!checked}),
        choice: (path, label, all, prefix, value) => at(path, label, {isselect: true, options: all.map((one) => option(one,
            str[`${prefix}_${one || 'any'}`], one === value))}),
        sound: (scene, path, label, value) => at(path, label, {isselect: true, options: [option('', str.editornothing, !value)]
            .concat(soundsOf(scene).map((item) => option(item.id, nameOf(item), item.id === value)))}),
        three: (path, label, value, far, step) => AXES.map((name, axis) => at(`${path}.${axis}`, `${label}: ${name}`, {
            isnumber: true, value: String(Number(list(value)[axis]) || 0), step: step, min: String(-far), max: String(far)})),
    };
};

/**
 * The fields of a thing as a tool, or as what tools work on.
 *
 * @param {Object} scene The room.
 * @param {Object} object The thing.
 * @param {Object} str TOOL_STRINGS.
 * @param {Object} make The inspector's builders {field, option}
 * @returns {Object[]}
 */
export const toolFields = (scene, object, str, make) => {
    const fields = [];
    if (isTool(object)) {
        const {title, number, text, tick, choice, sound, three} = makers(make, str, 'tool');
        const tool = mapOf(object.tool);
        const spec = toolSpec({...object, tool: tool});
        const given = mapOf(tool.part);
        const keeps = (tool.stays && 'stays') || (tool.begins && 'begins') || 'take';
        fields.push(title('title', str.editortool, [['remove', str.editorrideremove]]),
            choice('keeps', str.editortoolkeeps, KEEPS, 'editortoolkeeps', keeps),
            choice('hand', str.editortoolhand, HANDS, 'editortoolhand', spec.hand),
            choice('does', str.editortooldoes, DOES, 'editortooldoes', spec.does),
            ...COUNTS[spec.does].map((key) => number(key, str[`editortool${key}`], {speed: spec.speed, rub: spec.rub,
                'for': spec.dwell}[key], NUMBERS[key])),
            choice('kind', str.editortoolpart, PARTS, 'editortoolpart', given.kind || ''),
            ...(given.kind ? [...three('from', str.editortoolfrom, given.from, 3, '0.01'),
                ...three('to', str.editortoolto, given.to, 3, '0.01')] : []),
            ...(spec.part.kind === 'beam' ? ['angle', 'far'] : ['radius', ...(spec.does === 'find' ? ['far'] : [])])
                .map((key) => number(key, str[`editortool${key}`], spec.part[key], PART[key])),
            ...three('grip', str.editortoolgrip, tool.grip, 3, '0.01'),
            ...three('turn', str.editortoolturn, tool.turn, 360, '5'),
            ...struckOf(scene).slice(0, TOOLS.on).map((item) => tick(`on.${item.id}`, `${str.editortoolon}: ${nameOf(item)}`,
                spec.on.includes(item.id))),
            text('marks', str.editortoolmarks, spec.marks.join(', ')),
            sound(scene, 'sound', str.editortoolsound, tool.sound),
            sound(scene, 'wrong', str.editortoolwrong, tool.wrong),
            ...(spec.does === 'light' ? [tick('shadows', str.editortoolshadows, spec.shadows)] : []),
            number('buzz', str.editortoolbuzz, spec.buzz, NUMBERS.buzz));
    } else if (mayTool(object)) {
        fields.push(makers(make, str, 'tool').title('title', str.editortool, [['add', str.editortooladd]]));
    }
    if (isThere(object.struck)) {
        const {title, text, tick, choice, number} = makers(make, str, 'struck');
        const struck = mapOf(object.struck);
        fields.push(title('title', str.editorstruck, [['remove', str.editorrideremove]]),
            text('mark', str.editorstruckmark, struck.mark, 32),
            choice('side', str.editorstruckside, SIDES, 'editorstruckside', struck.side || ''),
            tick('gone', str.editorstruckgone, struck.gone),
            tick('unseen', str.editorstruckunseen, struck.unseen),
            number('beams', str.editorstruckbeams, struck.beams ?? 1, BEAMS));
    } else if (mayStruck(object)) {
        fields.push(makers(make, str, 'struck').title('title', str.editorstruck, [['add', str.editorstruckadd]]));
    }
    if (isThere(scene.dark)) {
        fields.push(makers(make, str, 'dark').tick(`glow.${object.id}`, str.editordarkglow,
            list(mapOf(scene.dark).glows).includes(object.id)));
    }
    return fields;
};

/**
 * The fields of a room's lanes.
 *
 * @param {Object} scene The room.
 * @param {Object} str TOOL_STRINGS.
 * @param {Object} make The inspector's builders {field, option}
 * @returns {Object[]}
 */
export const laneFields = (scene, str, make) => {
    const {at, title, number, text, lines: area, tick, choice, sound, three} = makers(make, str, 'lane');
    const lanes = list(scene.lanes).filter(isObject);
    const fields = [title('title', str.editorlanes, lanes.length < TOOLS.lanes ? [['add', str.editorlaneadd]] : [])];
    lanes.forEach((lane, i) => {
        const things = list(lane.things).filter(isObject);
        const wordsOf = (side) => things.filter((thing) => thing.text && (thing.side || '') === side).map((thing) => thing.text)
            .join('\n');
        const of = (key) => lane[key] ?? LANE[key][3];
        fields.push(title(String(i), nameOf(lane), [[`at.${i}`, str.editorlanepick, true],
            ...(modelsOf(scene).length ? [[`${i}.thingadd`, str.editorlanethingadd]] : []),
            ...(list(lane.rounds).length < TOOLS.rounds ? [[`${i}.roundadd`, str.editorlaneroundadd]] : []),
            [`remove.${i}`, str.editorrideremove]]),
        text(`${i}.name`, str.editorname, lane.name, TOOLS.name),
        area(`${i}.words.left`, str.editorlaneleft, wordsOf('left')),
        area(`${i}.words.right`, str.editorlaneright, wordsOf('right')),
        area(`${i}.words.any`, str.editorlaneany, wordsOf('')),
        ...things.filter((thing) => thing.object).flatMap((thing, n) => {
            const name = str.editorlanething.replace('{$a}', String(n + 1));
            return [title(`${i}.thing.${n}`, name, [[`${i}.thingremove.${n}`, str.editorrideremove]]),
                at(`${i}.thing.${n}.object`, name, {isselect: true, options: modelsOf(scene).map((item) => make.option(item.id,
                    nameOf(item), item.id === thing.object))}),
                choice(`${i}.thing.${n}.side`, `${name}: ${str.editorstruckside}`, SIDES, 'editorstruckside', thing.side || '')];
        }),
        ...three(`${i}.place`, nameOf(lane), lane.at, 1000, '0.1'),
        ...['turn', 'from', 'apart', 'speed', 'every', 'pass'].map((key) => number(`${i}.${key}`, str[`editorlane${key}`], of(key),
            LANE[key])),
        tick(`${i}.begins`, str.editorlanebegins, lane.begins),
        sound(scene, `${i}.sound`, str.editortoolsound, lane.sound),
        sound(scene, `${i}.wrong`, str.editortoolwrong, lane.wrong),
        ...list(lane.rounds).flatMap((round, n) => {
            const name = str.editorlaneround.replace('{$a}', String(n + 1));
            const own = mapOf(round);
            return [title(`${i}.round.${n}`, name, [[`${i}.roundremove.${n}`, str.editorrideremove]]),
                ...Object.keys(ROUND).map((key) => number(`${i}.round.${n}.${key}`, `${name}: ${str[`editorlane${key}`]}`,
                    own[key] ?? (key === 'take' ? Math.min(ROUND.take[3], things.length) : of(key)), ROUND[key]))];
        }));
    });
    return fields;
};

/**
 * The fields of a canvas that no other thing has.
 *
 * @param {Object} object The canvas.
 * @param {Object} str TOOL_STRINGS.
 * @param {Object} make The inspector's builders {field, option}
 * @returns {Object[]}
 */
export const canvasFields = (object, str, make) => {
    const {text, tick, choice} = makers(make, str, 'canvas');
    const brushes = list(object.brushes).length ? object.brushes : BRUSHES;
    return [choice('surface', str.editorcanvassurface, SURFACES, 'editorcanvassurface', object.surface || 'canvas'),
        tick('stand', str.editorcanvasstand, object.stand !== false),
        choice('keeps', str.editorcanvaskeeps, PERSONS, 'editorcanvaskeeps', object.keeps || 'visit'),
        ...BRUSHES.map((name) => tick(`brush.${name}`, `${str.editorcanvasbrushes}: ${str[`editorcanvasbrush_${name}`]}`,
            brushes.includes(name))),
        text('paints', str.editorcanvaspaints, list(object.paints).join(', ')),
        text('marks', str.editorcanvasmarks, list(object.marks).join(', '))];
};

/** What a new canvas is like. */
export const NEW_CANVAS = Object.freeze({width: 0.9, height: 0.65, surface: 'canvas', ground: '#f6f1e6', stand: true});

/**
 * In a 360° photo there are no tools, no lanes and no canvases.
 *
 * @param {Object} scene The room (changed).
 */
export const takeTools = (scene) => {
    delete scene.lanes;
    scene.interactables = list(scene.interactables).filter((item) => !item || item.kind !== 'canvas');
    scene.interactables.filter(isObject).forEach((item) => {
        if (isTool(item)) {
            delete item.tool;
        }
        delete item.struck;
    });
};
