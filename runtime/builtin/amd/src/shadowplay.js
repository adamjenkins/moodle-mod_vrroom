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
// along with Moodle.  If not, see <http://www.gnu.org/licenses/>.


/**
 * A shadow play (a room's "shadow", room_actions.php): a lamp, a sheet, and the shadows of the visitor's hands and of cut-outs.
 * Whether something is in the light, and how near to the lamp, is told here from numbers; the picture is shadowroom.js.
 *
 *     beam-dog-near, beam-dog-far, beam-dog-off; beam-hands-one, beam-hands-two, beam-hands-off
 *
 * Nearer to the lamp a shadow is bigger, as with any lamp. Which animal a hand makes is not told: nobody could be sure of it.
 *
 * @module     vrroomruntime_builtin/shadowplay
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number} What is nearer (m) to the lamp than this is near, when the author has not said. */
export const NEAR = 1.2;

/** @var {number} So much (m) further than that it must go to be far, and back: no flicker between the two. */
const BETWEEN = 0.075;

/** @var {number} So long (s) it must be in the light, and out of it. */
const LASTS = 0.7;
const GONE = 0.5;

/** @var {number} Two hands so near (m) to each other make one shadow. */
const TOGETHER = 0.25;

/** @var {number} Nearer (m) than this to the lamp, or to the sheet, nothing casts a shadow. */
const LEAST = 0.02;

const EPSILON = 1e-6;
const wordsOf = (value) => (typeof value === 'string' ? value : '');
const isObject = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const isPlace = (value) => Array.isArray(value) && value.length === 3 && value.every((v) => Number.isFinite(Number(v)));

/**
 * A room's shadow play, read.
 *
 * @param {Object|null} scene The room.
 * @returns {Object|null} {id, lamp: [x, y, z], sheet: {position, rotation (degrees), size: [w, h]}, near (m), casters: [{id: a
 *     thing's, or 'hands', name, ways: [{way: near, far, one or two, name (what its button says)}]}]}; null when the room has none
 */
export const shadowOf = (scene) => {
    const shadow = scene && isObject(scene.shadow) ? scene.shadow : null;
    const sheet = shadow && isObject(shadow.sheet) ? shadow.sheet : null;
    if (!sheet || !shadow.id || !isPlace(shadow.lamp) || !isPlace(sheet.position) || !Array.isArray(sheet.size)) {
        return null;
    }
    const items = (Array.isArray(scene.interactables) ? scene.interactables : []).filter((item) => item && item.id);
    const waysOf = (names, ways) => ways.filter((way) => wordsOf(names[way])).map((way) => ({way: way, name: names[way]}));
    const casters = (Array.isArray(shadow.things) ? shadow.things : []).filter(isObject).map((thing) => {
        const item = items.find((one) => String(one.id) === String(thing.object));
        return item ? {id: String(item.id), name: String(item.name || ''), ways: waysOf(thing, ['near', 'far'])} : null;
    }).concat(isObject(shadow.hands) ? [{id: 'hands', name: '', ways: waysOf(shadow.hands, ['one', 'two'])}] : [])
        .filter((caster) => caster && caster.ways.length);
    return {id: String(shadow.id), lamp: shadow.lamp.map(Number), near: Number(shadow.near) || NEAR, casters: casters,
        sheet: {position: sheet.position.map(Number), rotation: isPlace(sheet.rotation) ? sheet.rotation.map(Number) : [0, 0, 0],
            size: [Number(sheet.size[0]) || 1, Number(sheet.size[1]) || 1]}};
};

/**
 * What a caster is in tasks and rules (as room_actions::shadow_events()).
 *
 * @param {Object} spec shadowOf().
 * @param {Object} caster One of its casters.
 * @returns {Object[]} [{id, way ('' for the end), name (the author's, or '')}]
 */
export const shadowEvents = (spec, caster) => caster.ways.map(({way, name}) => ({id: `${spec.id}-${caster.id}-${way}`, way: way,
    name: name})).concat([{id: `${spec.id}-${caster.id}-off`, way: '', name: ''}]);

/**
 * The shadow an event is of.
 *
 * @param {Object} scene The room.
 * @param {string} event The event's id.
 * @returns {Object|null} {spec, caster, name (what is done, or '')}
 */
export const shadowBy = (scene, event) => {
    const spec = shadowOf(scene);
    for (const caster of spec ? spec.casters : []) {
        const found = shadowEvents(spec, caster).find((one) => one.id === event);
        if (found) {
            return {spec: spec, caster: caster, name: found.name};
        }
    }
    return null;
};

/**
 * Where the shadow of a point falls.
 *
 * @param {number[]} lamp [x, y, z] in the frame of the sheet: its middle is 0, it faces along z.
 * @param {number[]} point The point, in the same frame.
 * @returns {number[]|null} [x, y] on the sheet; null when the point is not between the two
 */
export const fallsOn = (lamp, point) => {
    const side = Math.sign(lamp[2]);
    const deep = (lamp[2] - point[2]) * side;
    if (!side || deep < LEAST || point[2] * side < LEAST) {
        return null;
    }
    const by = Math.abs(lamp[2]) / deep;
    return [0, 1].map((i) => lamp[i] + (point[i] - lamp[i]) * by);
};

/**
 * Whether a point is in the light that falls on the sheet.
 *
 * @param {Object} beam {lamp: [x, y, z] in the frame of the sheet, size: [w, h]}
 * @param {number[]} point In the same frame.
 * @returns {boolean}
 */
export const isLit = (beam, point) => {
    const at = fallsOn(beam.lamp, point);
    return !!at && at.every((v, i) => Math.abs(v) <= beam.size[i] / 2);
};

/**
 * How a thing is in the light.
 *
 * @param {Object} beam {lamp, size, near}
 * @param {number[]} point The thing's middle, in the frame of the sheet.
 * @param {string} was near, far or '': how it was.
 * @returns {string} near, far or ''
 */
export const thingWay = (beam, point, was) => {
    if (!isLit(beam, point)) {
        return '';
    }
    const far = Math.hypot(...point.map((v, i) => v - beam.lamp[i]));
    const edge = {near: BETWEEN, far: -BETWEEN}[was] || 0;
    return far <= beam.near + edge ? 'near' : 'far';
};

/**
 * How bare hands are in the light.
 *
 * @param {Object} beam {lamp, size}
 * @param {number[][]} points The free hands, in the frame of the sheet.
 * @returns {string} one, two or ''
 */
export const handsWay = (beam, points) => {
    const lit = points.filter((point) => isLit(beam, point));
    if (lit.length > 1 && Math.hypot(...lit[0].map((v, i) => v - lit[1][i])) <= TOGETHER) {
        return 'two';
    }
    return lit.length ? 'one' : '';
};

/**
 * One caster, over time: what is said of it.
 *
 * @param {string[]} ways Those the author has named.
 * @param {Function} say fn(way or 'off')
 * @returns {Object}
 */
export const createCaster = (ways, say) => {
    let now = '';
    let chosen = false;
    let next = '';
    let lasted = 0;
    // Two hands are a hand too, where the author has a name for one only.
    const nameOf = (way) => {
        const named = way === 'two' && !ways.includes('two') ? 'one' : way;
        return ways.includes(named) ? named : '';
    };
    const go = (way) => {
        next = '';
        lasted = 0;
        if (way !== now) {
            now = way;
            say(way || 'off');
        }
    };
    return {
        /**
         * @param {string} way How it is seen in the light now, or ''.
         * @param {number} dt Seconds.
         */
        step(way, dt) {
            if (chosen) {
                return;
            }
            const seen = nameOf(way);
            lasted = seen === next ? lasted + dt : dt;
            next = seen;
            if (seen !== now && lasted >= (seen ? LASTS : GONE) - EPSILON) {
                go(seen);
            }
        },

        /**
         * A button: it is held up there, or taken away again.
         *
         * @param {string} way
         * @returns {string} How it is now, or ''
         */
        choose(way) {
            const goal = chosen && now === way ? '' : way;
            chosen = !!goal;
            go(goal);
            return now;
        },

        /** @returns {string} near, far, one, two or '' */
        way: () => now,

        /** @returns {string} The same, when a button holds it there. */
        chosen: () => (chosen ? now : ''),

        /** The light is out of reach, or the thing is gone. */
        end() {
            chosen = false;
            go('');
        },

        /**
         * As the page was left: without a word.
         *
         * @param {string} way
         */
        restore(way) {
            now = ways.includes(way) ? way : '';
            chosen = !!now;
        },

        /** The room starts again: without a word. */
        clear() {
            now = '';
            chosen = false;
            next = '';
            lasted = 0;
        },
    };
};
