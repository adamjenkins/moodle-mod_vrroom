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
 * The room editor's things in the hand (an item's held, with and button) and a room's gestures (room_actions.php): what must be
 * kept level or not hurried, what the ways to tip it mean, a hand beside it, what it lies on, and what the body does.
 *
 * @module     mod_vrroom/editor_held-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {MOVES, moveEvents, movesOf} from 'vrroomruntime_builtin/bodymoves';
import {heldEvents, heldSpec, WAYS} from 'vrroomruntime_builtin/held';
import {hasHandle} from 'mod_vrroom/editor_handles-lazy';
import {hasLine} from 'mod_vrroom/editor_lines-lazy';

/** @var {Object} The limits of room_actions.php. */
export const HELD = Object.freeze({tilted: [5, 60], spilt: [10, 100], fast: [0.3, 3], name: 80, lying: 12, gestures: 12,
    'for': [0.2, 10], ease: [0.5, 1.5]});

/** What is taken when the author has not said: held.js LEVEL, and a hand that hurries. */
const LEVEL = Object.freeze({tilted: 20, spilt: 40});
const FAST = 0.9;

const SIDES = ['left', 'right'];
const KINDS = Object.keys(MOVES);
const kindWord = (is) => `editorgesturekind_${is.replace('-', '')}`;

/** @var {string[]} The strings of the fields. */
export const HELD_STRINGS = ['editorgesture', 'editorgestureadd', 'editorgestureafter', 'editorgestureat', 'editorgestureease',
    'editorgesturefor', 'editorgestureis', 'editorgestures', ...KINDS.map(kindWord), 'editorheld', 'editorheldbutton',
    'editorheldfast', 'editorheldfastfrom', 'editorheldhastyname', 'editorheldlevel', 'editorheldon', 'editornothing',
    ...SIDES.map((side) => `editorheldshield_${side}`), 'editorheldspilt', 'editorheldspiltname', 'editorheldtilted',
    'editorheldtiltedname', 'editorheldtip', 'editorheldtipadd', 'editorheldtips', 'editorheldway',
    ...WAYS.map((way) => `editorheldway_${way}`), 'editorhandlebutton', 'editornozone', 'editorrideremove', 'editorzone'];

const list = (value) => (Array.isArray(value) ? value : []);
const isObject = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const within = (raw, [least, most]) => String(raw).trim() !== '' && Number(raw) >= least && Number(raw) <= most;
const wordsOf = (raw) => String(raw ?? '').trim().slice(0, HELD.name);
const nameOf = (thing) => String(thing.name || thing.id);
const isHeldKind = (object) => isObject(object) && ['model', 'grabbable'].includes(object.kind);

/**
 * Whether a thing can be carried, as the runtime decides (held.js).
 *
 * @param {Object} object
 * @returns {boolean}
 */
const isCarried = (object) => {
    const spec = heldSpec({...object, held: {fast: FAST}});
    return !!spec && spec.carried;
};

/*
 * Places on another thing. A thing that lies on one has its place and turn in the frame of that one, whatever its size
 * (lieswith.js); the turns of a document are degrees about x, then y, then z of the thing itself.
 */

const multiply = ([ax, ay, az, aw], [bx, by, bz, bw]) => [aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz];
const inverse = ([x, y, z, w]) => [-x, -y, -z, w];
const rotate = (v, q) => multiply(multiply(q, [...v, 0]), inverse(q)).slice(0, 3);
const numbers = (value) => (Array.isArray(value) && value.length === 3 ? value.map((v) => Number(v) || 0) : [0, 0, 0]);
const rounded = (vector, digits) => vector.map((v) => Math.round(v * 10 ** digits) / 10 ** digits + 0);

const turnOf = (degrees) => numbers(degrees).map((v) => v * Math.PI / 360)
    .map((half, axis) => [0, 1, 2].map((i) => (i === axis ? Math.sin(half) : 0)).concat([Math.cos(half)]))
    .reduce(multiply);

const degreesOf = ([x, y, z, w]) => {
    const sine = Math.max(-1, Math.min(1, 2 * (x * z + w * y)));
    // Looking straight along y, x and z turn about the same line: all of it is x then.
    const angles = Math.abs(sine) < 0.9999999
        ? [Math.atan2(2 * (w * x - y * z), 1 - 2 * (x * x + y * y)), Math.asin(sine),
            Math.atan2(2 * (w * z - x * y), 1 - 2 * (y * y + z * z))]
        : [Math.atan2(2 * (y * z + w * x), 1 - 2 * (x * x + z * z)), Math.asin(sine), 0];
    return angles.map((angle) => angle * 180 / Math.PI);
};

/**
 * A place in the room, in the frame of the thing below it.
 *
 * @param {Object} below The thing below {position, rotation}.
 * @param {Object} place {position, rotation (degrees)} in the room.
 * @returns {Object} {position, rotation}
 */
export const placeOn = (below, place) => {
    const back = inverse(turnOf(below.rotation));
    const from = numbers(below.position);
    return {position: rounded(rotate(numbers(place.position).map((v, i) => v - from[i]), back), 3),
        rotation: rounded(degreesOf(multiply(back, turnOf(place.rotation))), 1)};
};

/**
 * A place in the frame of the thing below it, in the room.
 *
 * @param {Object} below The thing below {position, rotation}.
 * @param {Object} place {position, rotation (degrees)} in its frame.
 * @returns {Object} {position, rotation}
 */
export const placeOff = (below, place) => {
    const turn = turnOf(below.rotation);
    const from = numbers(below.position);
    return {position: rounded(rotate(numbers(place.position), turn).map((v, i) => v + from[i]), 3),
        rotation: rounded(degreesOf(multiply(turn, turnOf(place.rotation))), 1)};
};

/**
 * What a thing lies on.
 *
 * @param {Object} scene The room.
 * @param {Object} object The thing.
 * @returns {Object|null} The thing below
 */
export const belowOf = (scene, object) => {
    if (!scene || !object || !object.with) {
        return null;
    }
    return list(scene.interactables).concat(list(scene.props))
        .find((thing) => isObject(thing) && thing !== object && thing.id === object.with) || null;
};

/**
 * What a thing may lie on: nothing that lies on something itself, when nothing lies on it.
 *
 * @param {Object} scene The room.
 * @param {Object} object The thing.
 * @returns {Object[]}
 */
export const carriers = (scene, object) => {
    const lying = list(scene.interactables).filter((thing) => isObject(thing) && thing.with && thing !== object);
    if (lying.some((thing) => thing.with === object.id)) {
        return [];
    }
    return list(scene.interactables).filter(isHeldKind).concat(list(scene.props).filter(isObject)).filter((thing) => !thing.with
        && thing.id !== object.id && lying.filter((one) => one.with === thing.id).length < HELD.lying);
};

/**
 * Put a thing onto another, or off it: it stays where it is seen.
 *
 * @param {Object} scene The room.
 * @param {Object} object The thing (changed).
 * @param {string} on The id of the other; '' for none.
 * @returns {boolean} False when that is no thing to lie on
 */
export const layOnThing = (scene, object, on) => {
    const target = on ? carriers(scene, object).find((thing) => thing.id === on) : null;
    if (on && !target) {
        return false;
    }
    const before = belowOf(scene, object);
    if (before) {
        Object.assign(object, placeOff(before, object));
    }
    delete object.with;
    if (target) {
        Object.assign(object, placeOn(target, object), {'with': on});
    }
    return true;
};

/**
 * Whether a thing may lie on another: nothing else moves it.
 *
 * @param {Object} object
 * @returns {boolean}
 */
export const mayLie = (object) => isHeldKind(object) && !object.physics && !object.placement && !hasLine(object);

const HELDPARTS = ['level', 'fast', 'tips', 'shield'];

// Nothing is kept that says nothing, and no name of a thing that cannot be done.
const tidy = (object) => {
    const {held} = object;
    if (!isObject(held)) {
        return;
    }
    if (isObject(held.names)) {
        Object.entries({tilted: 'level', spilt: 'level', hasty: 'fast'}).filter(([, needs]) => held[needs] === undefined)
            .forEach(([name]) => delete held.names[name]);
    }
    ['names', 'shield', 'tips'].filter((key) => held[key] && !Object.keys(held[key]).length).forEach((key) => delete held[key]);
    if (!HELDPARTS.some((key) => held[key] !== undefined)) {
        delete object.held;
    }
};

const applyLevel = (held, key, raw) => {
    if (key === 'level') {
        if (raw) {
            held.level = held.level || true;
        } else {
            delete held.level;
        }
        return true;
    }
    const level = {...LEVEL, ...(isObject(held.level) ? held.level : {})};
    if (!held.level || !within(raw, HELD[key])) {
        return false;
    }
    level[key] = Number(raw);
    if (level.spilt <= level.tilted) {
        return false;
    }
    held.level = Object.keys(LEVEL).some((one) => level[one] !== LEVEL[one]) ? level : true;
    return true;
};

const applyTip = (held, key, n, what, raw, str) => {
    const tips = list(held.tips);
    const free = WAYS.filter((way) => !tips.some((tip) => tip.way === way));
    if (key === 'tipadd') {
        if (!free.length) {
            return false;
        }
        held.tips = tips.concat([{way: free[0], name: str[`editorheldway_${free[0]}`]}]);
        return true;
    }
    const tip = tips[n];
    if (!tip) {
        return false;
    }
    if (key === 'tipremove') {
        tips.splice(n, 1);
        return true;
    }
    if (what === 'way') {
        if (!free.includes(raw)) {
            return false;
        }
        if (tip.name === str[`editorheldway_${tip.way}`]) {
            tip.name = str[`editorheldway_${raw}`];
        }
        tip.way = raw;
        return true;
    }
    if (what !== 'name' || !wordsOf(raw)) {
        return false;
    }
    tip.name = wordsOf(raw);
    return true;
};

// A name that may be empty.
const setWords = (object, key, raw) => {
    if (wordsOf(raw)) {
        object[key] = wordsOf(raw);
    } else {
        delete object[key];
    }
};

/**
 * Change one thing of how a thing is held, what it lies on or what its button says.
 *
 * @param {Object} scene The room.
 * @param {Object} object The thing (changed).
 * @param {string} path button | on | level | tilted | spilt | fast | fastfrom | name.<tilted|spilt|hasty> | shield.<left|right> |
 *     tipadd | tipremove.<n> | tip.<n>.way | tip.<n>.name
 * @param {*} raw The value.
 * @param {Object} str HELD_STRINGS.
 * @returns {boolean} False when the value is not usable (nothing changes)
 */
export const applyHeld = (scene, object, path, raw, str) => { // eslint-disable-line complexity
    if (!isHeldKind(object)) {
        return false;
    }
    const [key, at, what] = path.split('.');
    if (key === 'button') {
        setWords(object, 'button', raw);
        return true;
    }
    if (key === 'on') {
        return (!raw || mayLie(object)) && layOnThing(scene, object, String(raw || ''));
    }
    if (key !== 'shield' && !isCarried(object)) {
        return false;
    }
    const held = isObject(object.held) ? object.held : {};
    let isDone = false;
    switch (key) {
        case 'level':
        case 'tilted':
        case 'spilt':
            isDone = applyLevel(held, key, raw);
            break;
        case 'fast':
            if (raw) {
                held.fast = held.fast || FAST;
            } else {
                delete held.fast;
            }
            isDone = true;
            break;
        case 'fastfrom':
            isDone = held.fast !== undefined && within(raw, HELD.fast);
            held.fast = isDone ? Number(raw) : held.fast;
            break;
        case 'name':
            held.names = isObject(held.names) ? held.names : {};
            setWords(held.names, at, raw);
            isDone = true;
            break;
        case 'shield':
            if (SIDES.includes(at)) {
                held.shield = isObject(held.shield) ? held.shield : {};
                setWords(held.shield, at, raw);
                isDone = true;
            }
            break;
        case 'tipadd':
        case 'tipremove':
        case 'tip':
            isDone = applyTip(held, key, Number(at), what, raw, str);
            break;
    }
    if (isDone) {
        object.held = held;
        tidy(object);
    }
    return isDone;
};

/**
 * What a hand can be held out to: the zones, things and people of a room (as room_places::pointable()).
 *
 * @param {Object} scene The room.
 * @returns {Object[]}
 */
const aimsOf = (scene) => ['zones', 'interactables', 'characters'].flatMap((key) => list(scene[key]))
    .filter((one) => isObject(one) && one.id);

// What a gesture of this kind does not have goes; what it needs is there.
const settleKind = (scene, gesture) => {
    const kind = MOVES[gesture.is] || {};
    if (!kind.at) {
        delete gesture.at;
    } else if (!aimsOf(scene).some((one) => String(one.id) === gesture.at)) {
        gesture.at = String(aimsOf(scene)[0].id);
    }
    if (kind.moment) {
        delete gesture.after;
    }
    if (!kind.lasts || gesture.for === kind.lasts) {
        delete gesture.for;
    }
};

/**
 * Change one thing of a room's gestures.
 *
 * @param {Object} scene The room (changed).
 * @param {string} path add | remove.<n> | <n>.is | .name | .after | .at | .zone | .for | .ease
 * @param {*} raw The value.
 * @param {Object} str HELD_STRINGS.
 * @param {Function} newId (prefix) → a new id
 * @returns {boolean} False when the value is not usable (nothing changes)
 */
export const applyGesture = (scene, path, raw, str, newId) => { // eslint-disable-line complexity
    const gestures = list(scene.gestures);
    const [first, second] = path.split('.');
    if (first === 'add') {
        if (gestures.length >= HELD.gestures) {
            return false;
        }
        const is = KINDS.find((kind) => !gestures.some((one) => one && one.is === kind)
            && (!MOVES[kind].at || aimsOf(scene).length)) || KINDS[0];
        const added = {id: newId('g'), is: is, name: str[kindWord(is)]};
        settleKind(scene, added);
        scene.gestures = gestures.concat([added]);
        return true;
    }
    const gesture = gestures[Number(first === 'remove' ? second : first)];
    if (!isObject(gesture)) {
        return false;
    }
    if (first === 'remove') {
        scene.gestures = gestures.filter((one) => one !== gesture);
        if (!scene.gestures.length) {
            delete scene.gestures;
        }
        return true;
    }
    switch (second) {
        case 'is':
            if (!KINDS.includes(raw) || (MOVES[raw].at && !aimsOf(scene).length)) {
                return false;
            }
            if (KINDS.includes(gesture.is) && gesture.name === str[kindWord(gesture.is)]) {
                gesture.name = str[kindWord(raw)];
            }
            gesture.is = raw;
            settleKind(scene, gesture);
            return true;
        case 'name':
            if (!wordsOf(raw)) {
                return false;
            }
            gesture.name = wordsOf(raw);
            return true;
        case 'at':
            if (!(MOVES[gesture.is] || {}).at || !aimsOf(scene).some((one) => String(one.id) === raw)) {
                return false;
            }
            gesture.at = raw;
            return true;
        case 'after':
            setWords(gesture, 'after', raw);
            return true;
        case 'zone':
            if (!raw) {
                delete gesture.zone;
                return true;
            }
            if (!list(scene.zones).some((zone) => zone && zone.id === raw)) {
                return false;
            }
            gesture.zone = String(raw);
            return true;
        case 'for':
        case 'ease':
            if (!within(raw, HELD[second]) || (second === 'for' && !(MOVES[gesture.is] || {}).lasts)) {
                return false;
            }
            if (Number(raw) === (second === 'ease' ? 1 : (MOVES[gesture.is] || {}).lasts)) {
                delete gesture[second];
            } else {
                gesture[second] = Number(raw);
            }
            return true;
    }
    return false;
};

/**
 * Everything of a room off what it lies on, where it is seen: in a 360° photo nothing lies on anything, and nothing is held or
 * worked.
 *
 * @param {Object} scene The room (changed).
 */
export const takeOff = (scene) => {
    list(scene.interactables).filter(isObject).forEach((object) => {
        if (object.with) {
            layOnThing(scene, object, '');
        }
        delete object.held;
        delete object.handle;
    });
};

/**
 * After any change of the document: what lay on a thing that is gone stays where it was seen, what can no longer be carried is not
 * tilted, a gesture counts everywhere when its place is gone, and a hand is held out to nothing that is gone.
 *
 * @param {Object} before The document as it was.
 * @param {Object} doc The document (changed).
 */
export const settleHeld = (before, doc) => {
    list(doc.scenes).filter(isObject).forEach((scene) => {
        const old = list(before && before.scenes).find((one) => isObject(one) && one.id === scene.id);
        list(scene.interactables).filter(isObject).forEach((object) => {
            if (object.with && (!belowOf(scene, object) || !mayLie(object))) {
                const below = belowOf(scene, object) || belowOf(old, object);
                if (below) {
                    Object.assign(object, placeOff(below, object));
                }
                delete object.with;
            }
            if (isObject(object.held) && !isCarried(object)) {
                ['level', 'fast', 'tips'].forEach((key) => delete object.held[key]);
                tidy(object);
            }
        });
        list(scene.gestures).filter((gesture) => isObject(gesture) && gesture.zone
            && !list(scene.zones).some((zone) => zone && zone.id === gesture.zone)).forEach((gesture) => delete gesture.zone);
        if (list(scene.gestures).some((gesture) => isObject(gesture) && gesture.at)) {
            const aims = new Set(aimsOf(scene).map((one) => String(one.id)));
            scene.gestures = scene.gestures.filter((gesture) => !isObject(gesture) || !gesture.at || aims.has(String(gesture.at)));
            if (!scene.gestures.length) {
                delete scene.gestures;
            }
        }
    });
};

/**
 * What is done in a room with things in the hand and with the body, for tasks and rules (as room_actions::item_events()).
 *
 * @param {Object} scene The room.
 * @param {Object} words {tilted, level, spilt, hasty, shieldoff, over}: with {$a} for a name
 * @returns {Object[]} [{value, label}]
 */
export const heldTargets = (scene, words) => {
    const say = (word, name) => String(words[word]).replace('{$a}', () => name);
    return list(scene.interactables).map((object) => heldSpec(object)).filter(Boolean).flatMap((spec) => {
        const thing = spec.name || spec.id;
        return heldEvents(spec).map((event) => {
            const what = event.id.slice(spec.id.length + 1).replace('-', '');
            return {value: event.id, label: event.name ? `${thing}: ${event.name}` : say(what, thing)};
        });
    }).concat(movesOf(scene).flatMap((move) => {
        const [done, over] = moveEvents(move);
        return [{value: done, label: move.name}].concat(over ? [{value: over, label: move.after || say('over', move.name)}] : []);
    }));
};

// The inspector's builders for one group of fields.
const builders = (type, make) => {
    const {field, option} = make;
    const at = (path, label, extra) => field(`${type}-${path.replace(/\./g, '-')}`, label, `${type}.${path}`, type, extra);
    return {
        title: (path, label, buttons = []) => at(path, label, {isheading: true, buttons: buttons}),
        box: (path, label, checked) => at(path, label, {ischeckbox: true, checked: checked}),
        text: (path, label, value) => at(path, label, {istext: true, value: value || '', maxlength: String(HELD.name)}),
        number: (path, label, value, [least, most], step) => at(path, label, {isnumber: true, value: String(value), step: step,
            min: String(least), max: String(most)}),
        choice: (path, label, values, chosen) => at(path, label, {isselect: true,
            options: values.map(([value, name]) => option(value, name, value === chosen))}),
        button: (name, label, of = '') => ({name: `${type}.${name}`, label: label, title: of ? `${of}: ${label}` : label}),
    };
};

/**
 * The fields of a thing for the hand.
 *
 * @param {Object} scene The room.
 * @param {Object} object The thing.
 * @param {Object} str HELD_STRINGS.
 * @param {Object} make The inspector's builders {field(id, label, path, type, extra), option(value, label, selected)}
 * @returns {Object[]}
 */
export const heldFields = (scene, object, str, make) => {
    if (!isHeldKind(object) || object.placement) {
        return [];
    }
    const {title, box, text, number, choice, button} = builders('held', make);
    const fields = [title('title', str.editorheld)];
    if (!hasHandle(object) && !hasLine(object)) {
        fields.push(text('button', str.editorheldbutton, object.button));
    }
    const under = mayLie(object) ? carriers(scene, object) : [];
    if (under.length) {
        fields.push(choice('on', str.editorheldon, [['', str.editornothing]]
            .concat(under.map((thing) => [String(thing.id), nameOf(thing)])), String(object.with || '')));
    }
    const held = isObject(object.held) ? object.held : {};
    const shield = isObject(held.shield) ? held.shield : {};
    const names = isObject(held.names) ? held.names : {};
    if (isCarried(object)) {
        fields.push(box('level', str.editorheldlevel, !!held.level));
        if (held.level) {
            const level = {...LEVEL, ...(isObject(held.level) ? held.level : {})};
            fields.push(number('tilted', str.editorheldtilted, level.tilted, HELD.tilted, '1'),
                number('spilt', str.editorheldspilt, level.spilt, HELD.spilt, '1'),
                text('name.tilted', str.editorheldtiltedname, names.tilted),
                text('name.spilt', str.editorheldspiltname, names.spilt));
        }
        fields.push(box('fast', str.editorheldfast, held.fast !== undefined));
        if (held.fast !== undefined) {
            fields.push(number('fastfrom', str.editorheldfastfrom, held.fast, HELD.fast, '0.1'),
                text('name.hasty', str.editorheldhastyname, names.hasty));
        }
    }
    SIDES.forEach((side) => fields.push(text(`shield.${side}`, str[`editorheldshield_${side}`], shield[side])));
    if (isCarried(object)) {
        const tips = list(held.tips);
        fields.push(title('tips', str.editorheldtips, tips.length < WAYS.length ? [button('tipadd', str.editorheldtipadd)] : []));
        tips.forEach((tip, i) => {
            const name = str.editorheldtip.replace('{$a}', String(i + 1));
            const ways = WAYS.filter((way) => way === tip.way || !tips.some((other) => other.way === way));
            fields.push(title(`tip.${i}`, name, [button(`tipremove.${i}`, str.editorrideremove, name)]),
                choice(`tip.${i}.way`, `${name}: ${str.editorheldway}`, ways.map((way) => [way, str[`editorheldway_${way}`]]),
                    tip.way),
                text(`tip.${i}.name`, `${name}: ${str.editorhandlebutton}`, tip.name));
        });
    }
    return fields;
};

/**
 * The fields of a room's gestures.
 *
 * @param {Object} scene The room.
 * @param {Object} str HELD_STRINGS.
 * @param {Object} make The inspector's builders, as for heldFields().
 * @returns {Object[]}
 */
export const gestureFields = (scene, str, make) => {
    const {title, text, number, choice, button} = builders('gesture', make);
    const gestures = list(scene.gestures);
    const fields = [title('title', str.editorgestures,
        gestures.length < HELD.gestures ? [button('add', str.editorgestureadd)] : [])];
    const zones = list(scene.zones).filter(isObject).map((zone) => [String(zone.id), nameOf(zone)]);
    const aims = aimsOf(scene).map((one) => [String(one.id), nameOf(one)]);
    gestures.forEach((gesture, i) => {
        if (!isObject(gesture)) {
            return;
        }
        const name = str.editorgesture.replace('{$a}', String(i + 1));
        const own = (label) => `${name}: ${label}`;
        fields.push(title(`${i}`, name, [button(`remove.${i}`, str.editorrideremove, name)]),
            choice(`${i}.is`, own(str.editorgestureis), KINDS.filter((kind) => !MOVES[kind].at || aims.length)
                .map((kind) => [kind, str[kindWord(kind)]]), gesture.is),
            text(`${i}.name`, own(str.editorhandlebutton), gesture.name));
        const kind = MOVES[gesture.is] || {};
        if (kind.at) {
            fields.push(choice(`${i}.at`, own(str.editorgestureat), aims, String(gesture.at || '')));
        }
        if (!kind.moment) {
            fields.push(text(`${i}.after`, own(str.editorgestureafter), gesture.after));
        }
        if (zones.length) {
            fields.push(choice(`${i}.zone`, own(str.editorzone), [['', str.editornozone]].concat(zones),
                String(gesture.zone || '')));
        }
        // (A wave has a time of its own.)
        if (kind.lasts !== 0) {
            fields.push(number(`${i}.for`, own(str.editorgesturefor), gesture.for ?? kind.lasts ?? '', HELD.for, 'any'));
        }
        fields.push(number(`${i}.ease`, own(str.editorgestureease), gesture.ease ?? 1, HELD.ease, '0.1'));
    });
    return fields;
};
