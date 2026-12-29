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
 * The shadow play of a room in the room editor (the scene key shadow, room_actions.php and the runtime's shadowplay.js): where the
 * lamp and the sheet are, and what is held between them, with the words of its buttons.
 *
 * @module     mod_vrroom/editor_shadow-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {NEAR, shadowEvents, shadowOf} from 'vrroomruntime_builtin/shadowplay';

/** @var {Object} The limits of room_actions.php. */
export const SHADOW = Object.freeze({name: 80, id: 20, thing: 38, things: 12, side: [0.2, 50], furthest: 1000, apart: 0.5,
    near: [0.2, 10]});

/** @var {Object} A new shadow play: the lamp behind the start point, the sheet before it (metres). */
const NEW = Object.freeze({behind: 1, ahead: 4, height: 1.5, size: Object.freeze([4, 3])});

/** @var {number} Where a click is no higher above the start point (m), it was on the floor: the height stays as it is. */
const FLOOR = 0.3;

const PLACE = ['editorpositionx', 'editorpositiony', 'editorpositionz'];
const TURN = ['editorrotationx', 'editorrotationy', 'editorrotationz'];

/** @var {string[]} The strings of the fields. */
export const SHADOW_STRINGS = ['editorshadow', 'editorshadowadd', 'editorshadowfar', 'editorshadowhand', 'editorshadowhands',
    'editorshadowhandsname', 'editorshadowheight', 'editorshadowlamp', 'editorshadowlamppick', 'editorshadownear',
    'editorshadownearname', 'editorshadownewthing', 'editorshadowsheet', 'editorshadowsheetpick', 'editorshadowthing',
    'editorshadowthingadd', 'editorshadowturn', 'editorshadowwidth', 'editorhandlechangething', 'editorrideremove', ...PLACE,
    ...TURN];

const list = (value) => (Array.isArray(value) ? value : []);
const isObject = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const within = (raw, [least, most]) => String(raw).trim() !== '' && Number(raw) >= least && Number(raw) <= most;
const wordsOf = (raw) => String(raw ?? '').trim().slice(0, SHADOW.name);
const rounded = (v) => Math.round(v * 1000) / 1000 + 0;
const nameOf = (thing) => String(thing.name || thing.id);

/**
 * The things of a room whose shadows can count.
 *
 * @param {Object} scene The room.
 * @returns {Object[]}
 */
export const shadowThings = (scene) => list(scene.interactables).filter((item) => isObject(item) && !item.placement
    && ['model', 'grabbable'].includes(item.kind) && item.id !== 'hands' && String(item.id).length <= SHADOW.thing);

const freeThings = (scene) => shadowThings(scene)
    .filter((item) => !list(scene.shadow && scene.shadow.things).some((thing) => thing && thing.object === item.id));

/**
 * Whether lamp and sheet are so that there is a shadow at all, as room_actions::validate_light() says.
 *
 * @param {Object} shadow
 * @param {number[]} shadow.lamp
 * @param {Object} shadow.sheet
 * @param {number} [shadow.near]
 * @returns {boolean}
 */
const isLight = ({lamp, sheet, near = NEAR}) => {
    const [x, y] = list(sheet.rotation).map((v) => v * Math.PI / 180);
    const faces = [Math.sin(y || 0), -Math.sin(x || 0) * Math.cos(y || 0), Math.cos(x || 0) * Math.cos(y || 0)];
    const from = lamp.map((v, i) => v - sheet.position[i]);
    return Math.abs(faces.reduce((sum, v, i) => sum + v * from[i], 0)) >= SHADOW.apart && near < Math.hypot(...from);
};

// With nothing left to be held into the light there is no shadow play.
const tidy = (scene) => {
    const {shadow} = scene;
    ['hands', 'things'].filter((key) => shadow[key] && !Object.keys(shadow[key]).length).forEach((key) => delete shadow[key]);
    if (!shadow.hands && !shadow.things) {
        delete scene.shadow;
    }
};

/**
 * A new shadow play for a room: one stands at the start point, in the light.
 *
 * @param {Object} scene The room.
 * @param {Object} str SHADOW_STRINGS.
 * @param {Function} newId (prefix) → a new id
 * @returns {Object}
 */
const shadowFor = (scene, str, newId) => {
    const start = list(scene.spawn).find(isObject) || {};
    const from = [0, 1, 2].map((i) => Number(list(start.position)[i]) || 0);
    const yaw = Number(start.yaw) || 0;
    const [x, z] = [-Math.sin(yaw * Math.PI / 180), -Math.cos(yaw * Math.PI / 180)];
    const along = (way) => [from[0] + x * way, from[1] + NEW.height, from[2] + z * way].map(rounded);
    // (Short: what is done there has an id of this one's and the thing's.)
    return {id: newId('s').slice(0, 10), lamp: along(-NEW.behind),
        sheet: {position: along(NEW.ahead), rotation: [0, yaw, 0], size: NEW.size.slice()},
        hands: {two: str.editorshadowhandsname}};
};

const applyThing = (scene, key, n, what, raw, str) => {
    const {shadow} = scene;
    const things = list(shadow.things);
    const free = freeThings(scene);
    if (key === 'thingadd') {
        if (!free.length || things.length >= SHADOW.things) {
            return false;
        }
        shadow.things = things.concat([{object: String(free[0].id), near: str.editorshadownewthing}]);
        return true;
    }
    const thing = things[n];
    if (!isObject(thing)) {
        return false;
    }
    if (key === 'thingremove') {
        shadow.things = things.filter((one) => one !== thing);
        tidy(scene);
        return true;
    }
    if (what === 'object') {
        if (thing.object !== raw && !free.some((item) => String(item.id) === raw)) {
            return false;
        }
        thing.object = String(raw);
        return true;
    }
    if (what !== 'near' && what !== 'far') {
        return false;
    }
    if (wordsOf(raw)) {
        thing[what] = wordsOf(raw);
        return true;
    }
    if (!thing[what === 'near' ? 'far' : 'near']) {
        return false;
    }
    delete thing[what];
    return true;
};

/**
 * Change one thing of a room's shadow play.
 *
 * @param {Object} scene The room (changed).
 * @param {string} path add | remove | lamp | lamp.<0-2> | sheet | sheet.<0-2> | turn.<0-2> | width | height | near |
 *     hands.<one|two> | thingadd | thingremove.<n> | thing.<n>.<object|near|far>
 * @param {*} raw The value; [x, y, z] where one clicked for lamp and sheet.
 * @param {Object} str SHADOW_STRINGS.
 * @param {Function} newId (prefix) → a new id
 * @returns {boolean} False when the value is not usable (nothing changes)
 */
export const applyShadow = (scene, path, raw, str, newId) => { // eslint-disable-line complexity
    const [key, at, what] = path.split('.');
    if (key === 'add') {
        if (scene.shadow) {
            return false;
        }
        scene.shadow = shadowFor(scene, str, newId);
        return true;
    }
    const {shadow} = scene;
    if (!isObject(shadow)) {
        return false;
    }
    if (key === 'remove') {
        delete scene.shadow;
        return true;
    }
    if (key.startsWith('thing')) {
        return applyThing(scene, key, Number(at), what, raw, str);
    }
    if (key === 'hands') {
        const other = isObject(shadow.hands) ? shadow.hands : {};
        if (!['one', 'two'].includes(at)) {
            return false;
        }
        if (wordsOf(raw)) {
            shadow.hands = {...other, [at]: wordsOf(raw)};
            return true;
        }
        if (!other[at === 'one' ? 'two' : 'one'] && !list(shadow.things).length) {
            return false;
        }
        delete other[at];
        tidy(scene);
        return true;
    }
    // Where the light is: tried first on a copy.
    const next = {lamp: list(shadow.lamp).slice(), near: shadow.near, sheet: {position: list(shadow.sheet.position).slice(),
        rotation: (shadow.sheet.rotation || [0, 0, 0]).slice(), size: list(shadow.sheet.size).slice()}};
    const place = key === 'lamp' ? next.lamp : next.sheet.position;
    switch (key) {
        case 'lamp':
        case 'sheet':
            if (at === undefined) {
                if (!Array.isArray(raw) || raw.length !== 3) {
                    return false;
                }
                const start = list(scene.spawn).find(isObject) || {};
                const isFloor = raw[1] - (Number(list(start.position)[1]) || 0) < FLOOR;
                [raw[0], isFloor ? place[1] : raw[1], raw[2]].forEach((v, i) => {
                    place[i] = rounded(v);
                });
            } else {
                if (!within(raw, [-SHADOW.furthest, SHADOW.furthest])) {
                    return false;
                }
                place[Number(at)] = Number(raw);
            }
            break;
        case 'turn':
            if (!within(raw, [-360, 360])) {
                return false;
            }
            next.sheet.rotation[Number(at)] = Number(raw);
            break;
        case 'width':
        case 'height':
            if (!within(raw, SHADOW.side)) {
                return false;
            }
            next.sheet.size[key === 'width' ? 0 : 1] = Number(raw);
            break;
        case 'near':
            if (!within(raw, SHADOW.near)) {
                return false;
            }
            next.near = Number(raw);
            break;
        default:
            return false;
    }
    if (!isLight(next)) {
        return false;
    }
    Object.assign(shadow, {lamp: next.lamp, sheet: next.sheet});
    if (next.near === undefined || next.near === NEAR) {
        delete shadow.near;
    } else {
        shadow.near = next.near;
    }
    return true;
};

/**
 * After any change of the document: a thing that is gone, or is no thing to hold up any more, is held into no light.
 *
 * @param {Object} doc The document (changed).
 */
export const settleShadow = (doc) => {
    list(doc.scenes).filter((scene) => isObject(scene) && isObject(scene.shadow)).forEach((scene) => {
        const {shadow} = scene;
        if (shadow.things) {
            const may = new Set(shadowThings(scene).map((item) => String(item.id)));
            shadow.things = list(shadow.things).filter((thing) => isObject(thing) && may.has(String(thing.object)));
        }
        tidy(scene);
    });
};

/**
 * What is held into the light in a room, for tasks and rules (as room_actions::shadow_events()).
 *
 * @param {Object} scene The room.
 * @param {Object} words {off (with {$a} for a name), handsoff}
 * @returns {Object[]} [{value, label, thing: its id, or '' for the hands}]
 */
export const shadowTargets = (scene, words) => {
    const spec = shadowOf(scene);
    return (spec ? spec.casters : []).flatMap((caster) => shadowEvents(spec, caster).map((event) => {
        const named = caster.ways.find(({way}) => way === event.way);
        const off = caster.id === 'hands' ? String(words.handsoff) : String(words.off).replace('{$a}', () => caster.name);
        return {value: event.id, label: named ? named.name : off, thing: caster.id === 'hands' ? '' : caster.id};
    }));
};

/**
 * The fields of a room's shadow play.
 *
 * @param {Object} scene The room.
 * @param {Object} str SHADOW_STRINGS.
 * @param {Object} make The inspector's builders
 * @param {Function} make.field (id, label, path, type, extra)
 * @param {Function} make.option (value, label, selected)
 * @returns {Object[]}
 */
export const shadowFields = (scene, str, {field, option}) => {
    const at = (path, label, extra) => field(`shadow-${path.replace(/\./g, '-')}`, label, `shadow.${path}`, 'shadow', extra);
    const button = (name, label, of, pick = false) => ({name: `shadow.${name}`, label: label, title: `${of}: ${label}`,
        pick: pick});
    const title = (path, label, buttons) => at(path, label, {isheading: true, buttons: buttons});
    const number = (path, label, value, [least, most], step = '0.1') => at(path, label, {isnumber: true, value: String(value),
        step: step, min: String(least), max: String(most)});
    const text = (path, label, value) => at(path, label, {istext: true, value: value || '', maxlength: String(SHADOW.name)});
    const {shadow} = scene;
    if (!isObject(shadow)) {
        return [title('title', str.editorshadow, [button('add', str.editorshadowadd, str.editorshadow)])];
    }
    const three = (path, name, keys, values, limits, step) => keys.map((key, axis) => number(`${path}.${axis}`,
        `${name}: ${str[key]}`, list(values)[axis] ?? 0, limits, step));
    const far = [-SHADOW.furthest, SHADOW.furthest];
    const {sheet} = shadow;
    const hands = isObject(shadow.hands) ? shadow.hands : {};
    const things = list(shadow.things);
    const free = freeThings(scene);
    const fields = [
        title('title', str.editorshadow, [button('remove', str.editorrideremove, str.editorshadow)]
            .concat(free.length && things.length < SHADOW.things
                ? [button('thingadd', str.editorshadowthingadd, str.editorshadow)] : [])),
        title('lamp', str.editorshadowlamp, [button('lamp', str.editorshadowlamppick, str.editorshadowlamp, true)]),
        ...three('lamp', str.editorshadowlamp, PLACE, shadow.lamp, far),
        number('near', str.editorshadownear, shadow.near ?? NEAR, SHADOW.near),
        title('sheet', str.editorshadowsheet, [button('sheet', str.editorshadowsheetpick, str.editorshadowsheet, true)]),
        ...three('sheet', str.editorshadowsheet, PLACE, sheet.position, far),
        ...three('turn', str.editorshadowturn, TURN, sheet.rotation, [-360, 360], '1'),
        number('width', str.editorshadowwidth, list(sheet.size)[0], SHADOW.side),
        number('height', str.editorshadowheight, list(sheet.size)[1], SHADOW.side),
        text('hands.one', str.editorshadowhand, hands.one),
        text('hands.two', str.editorshadowhands, hands.two),
    ];
    things.forEach((thing, i) => {
        const name = str.editorshadowthing.replace('{$a}', String(i + 1));
        const all = shadowThings(scene).filter((item) => item.id === thing.object).concat(free);
        fields.push(title(`thing.${i}`, name, [button(`thingremove.${i}`, str.editorrideremove, name)]),
            at(`thing.${i}.object`, `${name}: ${str.editorhandlechangething}`, {isselect: true,
                options: all.map((item) => option(String(item.id), nameOf(item), item.id === thing.object))}),
            text(`thing.${i}.near`, `${name}: ${str.editorshadownearname}`, thing.near),
            text(`thing.${i}.far`, `${name}: ${str.editorshadowfar}`, thing.far));
    });
    return fields;
};
