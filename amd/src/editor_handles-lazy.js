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
 * The room editor's things that hands work (an item's handle, room_actions.php): what moves and how far, the stops it rests at,
 * each with the name of its button, and what else of the room changes with it.
 *
 * @module     mod_vrroom/editor_handles-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {hasLine} from 'mod_vrroom/editor_lines-lazy';

/** @var {Object} The limits of room_actions.php. */
export const HANDLES = Object.freeze({stops: 8, moves: 4, name: 80, hinge: 20, runs: [2, 60], size: [0.01, 20], morph: [-2, 2],
    ends: {turn: [-3600, 3600], slide: [-2, 2], ring: [0.02, 2]}});

/** @var {string[]} The strings of the fields. */
export const HANDLE_STRINGS = ['editorhandle', 'editorhandleat', 'editorhandleaxis', 'editorhandleaxis_x', 'editorhandleaxis_y',
    'editorhandleaxis_z',
    'editorhandlebutton', 'editorhandlechange', 'editorhandlechangeadd', 'editorhandlechangefrom', 'editorhandlechanges',
    'editorhandlechangeshape', 'editorhandlechangething', 'editorhandlechangeto', 'editorhandlefrom', 'editorhandlehinge',
    'editorhandlekind', 'editorhandlekind_ring', 'editorhandlekind_slide', 'editorhandlekind_turn', 'editorhandleon',
    'editorhandleround', 'editorhandleruns', 'editorhandlespring', 'editorhandlestart', 'editorhandlestop', 'editorhandlestopadd',
    'editorhandlestops', 'editorhandleto', 'editorhandleunit_ring', 'editorhandleunit_slide', 'editorhandleunit_turn',
    'editorrideremove', 'logicturnpart'];

const KINDS = ['turn', 'slide', 'ring'];
const AXES = ['x', 'y', 'z'];
const PLACES = ['editorpositionx', 'editorpositiony', 'editorpositionz'];

/** What a handle begins with. */
const ENDS = Object.freeze({turn: [0, 90], slide: [0, 0.3], ring: [0.1, 0.2]});

/** Parts of a millimetre and of a degree are nobody's wish. */
const round3 = (v) => Math.round(v * 1000) / 1000 + 0;
const list = (value) => (Array.isArray(value) ? value : []);
const isObject = (value) => !!value && typeof value === 'object' && !Array.isArray(value);

/**
 * Whether a thing has a handle.
 *
 * @param {Object} object
 * @returns {boolean}
 */
export const hasHandle = (object) => isObject(object) && ['model', 'grabbable'].includes(object.kind) && isObject(object.handle)
    && KINDS.includes(object.handle.kind);

/**
 * Whether a thing can be given one: nothing else moves it.
 *
 * @param {Object} object
 * @returns {boolean}
 */
export const mayHandle = (object) => ['model', 'grabbable'].includes(object.kind) && !hasLine(object) && !object.physics
    && !object.placement;

const newStop = (handle, at, words) => {
    const taken = new Set(list(handle.stops).map((stop) => stop.id));
    let n = 1;
    while (taken.has(`stop-${n}`)) {
        n++;
    }
    return {id: `stop-${n}`, name: words.stop.replace('{$a}', String(n)), at: at};
};

const start = (object, words) => {
    const [from, to] = ENDS.turn;
    const handle = {kind: 'turn', axis: 'x', from: from, to: to, stops: []};
    [from, to].forEach((at) => handle.stops.push(newStop(handle, at, words)));
    object.handle = handle;
};

// What a handle with ends has, and one without.
const ONLYENDS = ['from', 'to', 'start', 'stops', 'spring', 'moves'];
const ONLYROUND = ['round', 'runs', 'name'];

const setRound = (object, on, words) => {
    const {handle} = object;
    const kept = {...handle};
    (on ? ONLYENDS : ONLYROUND).forEach((key) => delete kept[key]);
    if (on) {
        object.handle = {...kept, round: true, runs: 6, name: String(object.name || words.button).slice(0, HANDLES.name)};
        return;
    }
    start(object, words);
    object.handle = {...object.handle, ...kept};
};

/**
 * Give a handle other ends: its stops keep their places between them.
 *
 * @param {Object} handle (changed)
 * @param {number} from
 * @param {number} to
 */
const setEnds = (handle, from, to) => {
    const before = [handle.from, handle.to];
    const over = (at) => round3(from + (to - from) * (Number(at) - before[0]) / (before[1] - before[0]));
    list(handle.stops).forEach((stop) => {
        stop.at = over(stop.at);
    });
    if (handle.start !== undefined) {
        handle.start = over(handle.start);
    }
    handle.from = from;
    handle.to = to;
};

const within = (raw, [a, b]) => String(raw).trim() !== '' && Number(raw) >= Math.min(a, b) && Number(raw) <= Math.max(a, b);

// The middle of the widest gap between two stops, or an end that has none.
const freePlace = (handle) => {
    const [low, high] = [Math.min(handle.from, handle.to), Math.max(handle.from, handle.to)];
    const places = handle.stops.map((stop) => Number(stop.at)).sort((a, b) => a - b);
    const free = [handle.to, handle.from].find((end) => !places.includes(end));
    if (free !== undefined) {
        return free;
    }
    const all = [low, ...places, high];
    const widest = all.slice(1).reduce((best, at, i) => (at - all[i] > best.gap ? {gap: at - all[i], at: all[i]} : best),
        {gap: 0, at: low});
    return round3(widest.at + widest.gap / 2);
};

const applyStop = (handle, n, key, raw) => {
    const stop = handle.stops[n];
    if (!stop) {
        return false;
    }
    if (key === 'name') {
        if (!String(raw).trim()) {
            return false;
        }
        stop.name = String(raw).trim().slice(0, HANDLES.name);
        return true;
    }
    if (key !== 'at' || !within(raw, [handle.from, handle.to])
            || handle.stops.some((other) => other !== stop && Number(other.at) === Number(raw))) {
        return false;
    }
    stop.at = Number(raw);
    return true;
};

// "1.4" or "1.4, 1, 1.4": a size, the same every way or width, height and depth.
const sizeOf = (raw) => {
    const sizes = String(raw).split(/[,;\s]+/).filter((part) => part !== '').map(Number);
    if (![1, 3].includes(sizes.length) || !sizes.every((size) => within(size, HANDLES.size))) {
        return null;
    }
    return sizes.length === 1 ? sizes[0] : sizes;
};

const applyMove = (handle, thing, n, key, raw) => {
    const move = list(handle.moves)[n];
    if (!move) {
        return false;
    }
    if (key === 'object') {
        if (!raw || (!move.morph && raw === thing.id)) {
            return false;
        }
        move.object = String(raw);
        return true;
    }
    if (key === 'morph') {
        const name = String(raw).trim().slice(0, HANDLES.name);
        if (!name && move.object === thing.id) {
            return false;
        }
        if (!!name !== (move.morph !== undefined)) {
            // From a shape to a size, or back: the numbers of the one mean nothing for the other.
            Object.assign(move, name ? {from: 0, to: 1} : {from: 1, to: 1.5});
        }
        if (name) {
            move.morph = name;
        } else {
            delete move.morph;
        }
        return true;
    }
    if (key !== 'from' && key !== 'to') {
        return false;
    }
    const value = move.morph !== undefined ? within(raw, HANDLES.morph) && Number(raw) : sizeOf(raw);
    if (value === false || value === null) {
        return false;
    }
    move[key] = value;
    return true;
};

// The things of a room a handle may change: not its own, whose size would run away from the hand.
const changeables = (scene, object) => list(scene.interactables).concat(list(scene.props)).filter((thing) => isObject(thing)
    && thing.id !== object.id);

/**
 * Change one thing of a handle.
 *
 * @param {Object} scene The room.
 * @param {Object} object The thing (changed).
 * @param {string} path on | kind | axis | part | hinge.<axis> | round | runs | name | from | to | start | spring | stopadd |
 *     stop.<n>.name | stop.<n>.at | stopremove.<n> | moveadd | move.<n>.object | .morph | .from | .to | moveremove.<n>
 * @param {*} raw The value.
 * @param {Object} words {stop: a stop's first name, with {$a} for its number, button: a button's}
 * @returns {boolean} False when the value is not usable (nothing changes)
 */
export const applyHandle = (scene, object, path, raw, words) => { // eslint-disable-line complexity
    const [key, n, what] = path.split('.');
    const at = Number(n);
    if (key === 'on') {
        if (!raw) {
            delete object.handle;
            return true;
        }
        if (hasHandle(object) || !mayHandle(object)) {
            return false;
        }
        start(object, words);
        return true;
    }
    if (!hasHandle(object)) {
        return false;
    }
    const {handle} = object;
    switch (key) {
        case 'kind':
            if (!KINDS.includes(raw)) {
                return false;
            }
            if (handle.round && raw !== 'turn') {
                setRound(object, false, words);
            }
            if (raw !== object.handle.kind) {
                object.handle.kind = raw;
                setEnds(object.handle, ...ENDS[raw]);
            }
            return true;
        case 'axis':
            if (!AXES.includes(raw)) {
                return false;
            }
            handle.axis = raw;
            return true;
        case 'part':
            if (String(raw).trim()) {
                handle.part = String(raw).trim().slice(0, HANDLES.name);
            } else {
                delete handle.part;
            }
            return true;
        case 'hinge': {
            if (!within(raw, [-HANDLES.hinge, HANDLES.hinge])) {
                return false;
            }
            const hinge = Array.isArray(handle.hinge) ? handle.hinge.slice() : [0, 0, 0];
            hinge[at] = Number(raw);
            if (hinge.some((v) => v !== 0)) {
                handle.hinge = hinge;
            } else {
                delete handle.hinge;
            }
            return true;
        }
        case 'round':
            if (!!handle.round !== !!raw && handle.kind === 'turn') {
                setRound(object, !!raw, words);
            }
            return true;
    }
    if (handle.round) {
        if (key === 'runs' && within(raw, HANDLES.runs)) {
            handle.runs = Number(raw);
            return true;
        }
        if (key === 'name' && String(raw).trim()) {
            handle.name = String(raw).trim().slice(0, HANDLES.name);
            return true;
        }
        return false;
    }
    switch (key) {
        case 'from':
        case 'to':
            if (!within(raw, HANDLES.ends[handle.kind]) || Number(raw) === Number(handle[key === 'from' ? 'to' : 'from'])) {
                return false;
            }
            setEnds(handle, key === 'from' ? Number(raw) : handle.from, key === 'to' ? Number(raw) : handle.to);
            return true;
        case 'start':
            if (!within(raw, [handle.from, handle.to])) {
                return false;
            }
            handle.start = Number(raw);
            return true;
        case 'spring':
            if (raw) {
                handle.spring = true;
            } else {
                delete handle.spring;
            }
            return true;
        case 'stopadd':
            if (handle.stops.length >= HANDLES.stops) {
                return false;
            }
            handle.stops.push(newStop(handle, freePlace(handle), words));
            return true;
        case 'stop':
            return applyStop(handle, at, what, raw);
        case 'stopremove':
            if (handle.stops.length < 2 || !handle.stops[at]) {
                return false;
            }
            handle.stops.splice(at, 1);
            return true;
        case 'moveadd': {
            const [first] = changeables(scene, object);
            if (!first || list(handle.moves).length >= HANDLES.moves) {
                return false;
            }
            handle.moves = list(handle.moves).concat([{object: String(first.id), from: 1, to: 1.5}]);
            return true;
        }
        case 'move':
            return applyMove(handle, object, at, what, raw);
        case 'moveremove':
            handle.moves = list(handle.moves).filter((move, i) => i !== at);
            if (!handle.moves.length) {
                delete handle.moves;
            }
            return true;
    }
    return false;
};

/**
 * After any change of the document: what is no longer in the room no longer changes with a handle.
 *
 * @param {Object} doc The document (changed).
 */
export const settleHandles = (doc) => {
    list(doc.scenes).filter(Boolean).forEach((scene) => {
        const there = new Set(list(scene.interactables).concat(list(scene.props)).filter(isObject).map((thing) => thing.id));
        list(scene.interactables).filter((object) => hasHandle(object) && object.handle.moves).forEach(({handle}) => {
            const kept = list(handle.moves).filter((move) => isObject(move) && there.has(move.object));
            if (kept.length) {
                handle.moves = kept;
            } else {
                delete handle.moves;
            }
        });
    });
};

/**
 * What hands do with a room's things, for tasks and rules (as room_actions::item_events()).
 *
 * @param {Object} scene The room.
 * @param {Object} words {turning, stopped}: with {$a} for the name of the button
 * @returns {Object[]} [{value, label}]
 */
export const handleTargets = (scene, words) => list(scene.interactables).filter(hasHandle).flatMap((object) => {
    const {handle} = object;
    const thing = String(object.name || object.id);
    if (handle.round) {
        return ['turning', 'stopped'].map((what) => ({value: `${object.id}-${what}`,
            label: words[what].replace('{$a}', () => String(handle.name || thing))}));
    }
    return list(handle.stops).map((stop) => ({value: `${object.id}-at-${stop.id}`, label: `${thing}: ${stop.name || stop.id}`}));
});

/**
 * The fields of a thing that may have a handle.
 *
 * @param {Object} scene The room.
 * @param {Object} object The thing.
 * @param {Object} str HANDLE_STRINGS and the words of the axes.
 * @param {Object} make The inspector's builders {field(id, label, path, type, extra), option(value, label, selected)}
 * @returns {Object[]}
 */
export const handleFields = (scene, object, str, make) => {
    const {field, option} = make;
    const on = hasHandle(object);
    const at = (path, label, extra) => field(`handle-${path.replace(/\./g, '-')}`, label, `handle.${path}`, 'handle', extra);
    const fields = [at('title', str.editorhandle, {isheading: true}),
        at('on', str.editorhandleon, {ischeckbox: true, checked: on})];
    if (!on) {
        return fields;
    }
    const {handle} = object;
    const text = (path, label, value) => at(path, label, {istext: true, value: value, maxlength: String(HANDLES.name)});
    const number = (path, label, value, [least, most], step) => at(path, label, {isnumber: true, value: String(value), step: step,
        min: String(Math.min(least, most)), max: String(Math.max(least, most))});
    const choice = (path, label, values, chosen) => at(path, label, {isselect: true,
        options: values.map((value) => option(value.value, value.label, value.value === chosen))});
    const button = (name, label, of = '') => ({name: `handle.${name}`, label: label, title: of ? `${of}: ${label}` : label});
    const step = handle.kind === 'turn' ? '1' : '0.01';
    const measured = (words) => words.replace('{$a}', () => str[`editorhandleunit_${handle.kind}`]);
    fields.push(
        choice('kind', str.editorhandlekind, KINDS.map((kind) => ({value: kind, label: str[`editorhandlekind_${kind}`]})),
            handle.kind),
        choice('axis', str.editorhandleaxis, AXES.map((axis) => ({value: axis, label: str[`editorhandleaxis_${axis}`]})),
            handle.axis));
    if (object.kind === 'model') {
        fields.push(text('part', str.logicturnpart, handle.part || ''));
    }
    const hinge = Array.isArray(handle.hinge) ? handle.hinge : [0, 0, 0];
    PLACES.forEach((key, i) => fields.push(number(`hinge.${i}`, `${str.editorhandlehinge}: ${str[key]}`, hinge[i],
        [-HANDLES.hinge, HANDLES.hinge], '0.01')));
    if (handle.kind === 'turn') {
        fields.push(at('round', str.editorhandleround, {ischeckbox: true, checked: !!handle.round}));
    }
    if (handle.round) {
        fields.push(text('name', str.editorhandlebutton, handle.name || ''),
            number('runs', str.editorhandleruns, handle.runs || 6, HANDLES.runs, '1'));
        return fields;
    }
    const ends = [handle.from, handle.to];
    fields.push(
        number('from', measured(str.editorhandlefrom), handle.from, HANDLES.ends[handle.kind], step),
        number('to', measured(str.editorhandleto), handle.to, HANDLES.ends[handle.kind], step),
        number('start', measured(str.editorhandlestart), handle.start ?? handle.from, ends, step),
        at('spring', str.editorhandlespring, {ischeckbox: true, checked: handle.spring === true}),
        at('stops', str.editorhandlestops, {isheading: true,
            buttons: handle.stops.length < HANDLES.stops ? [button('stopadd', str.editorhandlestopadd)] : []}));
    handle.stops.forEach((stop, i) => {
        const name = str.editorhandlestop.replace('{$a}', String(i + 1));
        fields.push(at(`stop.${i}`, name, {isheading: true,
            buttons: handle.stops.length > 1 ? [button(`stopremove.${i}`, str.editorrideremove, name)] : []}),
        text(`stop.${i}.name`, `${name}: ${str.editorhandlebutton}`, stop.name || ''),
        number(`stop.${i}.at`, `${name}: ${measured(str.editorhandleat)}`, stop.at, ends, step));
    });
    const things = changeables(scene, object);
    const moves = list(handle.moves);
    fields.push(at('moves', str.editorhandlechanges, {isheading: true,
        buttons: things.length && moves.length < HANDLES.moves ? [button('moveadd', str.editorhandlechangeadd)] : []}));
    moves.forEach((move, i) => {
        const name = str.editorhandlechange.replace('{$a}', String(i + 1));
        const own = (label) => `${name}: ${label}`;
        // (Its own shape a thing may change, its own size not.)
        const choices = (move.morph !== undefined ? [object] : []).concat(things);
        const value = (size) => (Array.isArray(size) ? size.join(', ') : String(size));
        const end = (key, label) => (move.morph === undefined ? text(`move.${i}.${key}`, own(label), value(move[key]))
            : number(`move.${i}.${key}`, own(label), move[key], HANDLES.morph, '0.05'));
        fields.push(at(`move.${i}`, name, {isheading: true, buttons: [button(`moveremove.${i}`, str.editorrideremove, name)]}),
            choice(`move.${i}.object`, own(str.editorhandlechangething), choices.map((thing) => ({value: String(thing.id),
                label: String(thing.name || thing.id)})), move.object),
            text(`move.${i}.morph`, own(str.editorhandlechangeshape), move.morph || ''),
            end('from', str.editorhandlechangefrom), end('to', str.editorhandlechangeto));
    });
    return fields;
};
