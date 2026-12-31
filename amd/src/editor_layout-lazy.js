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
 * The room editor's layout rules, as plain functions on scene documents (no Moodle imports, so
 * tests/js/editor_layout.test.mjs runs them in Node).
 *
 * - Start points, zones, blocks and objects stay inside the room's walkable bounds.
 * - A station is a zone plus the objects that name it in their 'zone' key (and the template's
 *   plinth block "p-<id>" of zone "z-<id>"): moving the zone moves all of them.
 * - Changing a room's surroundings puts the first start point at the new room's own start and
 *   moves what lies outside the new bounds inside them.
 * - What the tasks refer to, so that nothing they need can be deleted.
 *
 * @module     mod_vrroom/editor_layout-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {forgetPlaces, targets} from 'mod_vrroom/editor_dialogue-lazy';
import {handleTargets} from 'mod_vrroom/editor_handles-lazy';
import {heldTargets} from 'mod_vrroom/editor_held-lazy';
import {shadowTargets} from 'mod_vrroom/editor_shadow-lazy';
import {toolTargets} from 'mod_vrroom/editor_tools-lazy';
import {isExhibitUntouched, isPlaceUntouched, rideTargets} from 'mod_vrroom/editor_model-lazy';

/**
 * How far (metres) start points and zone centres stay inside the bounds: the 3D room's own
 * walking margin (vrroomruntime_builtin/controls MARGIN), so a student can stand there.
 */
export const INSET = 0.3;

/**
 * How far (metres) blocks and objects may stand outside the walkable bounds: pictures and boards
 * hang on the walls, which lie a little outside the area students walk in.
 */
export const WALLSLACK = 1;

/** How far (metres) below the floor (y = 0) a thing may go: a rug or a sunken step, no more. */
export const SINK = 0.5;

/** Rule actions whose target is a thing or a start point. */
const TARGETACTIONS = ['show', 'hide', 'play_media', 'teleport', 'start_again'];

/**
 * Round to 3 decimals.
 *
 * @param {number} value Value.
 * @returns {number}
 */
const r3 = (value) => Math.round(value * 1000) / 1000;

/**
 * Whether a value is a vector of three finite numbers.
 *
 * @param {*} value Value.
 * @returns {boolean}
 */
const isVector = (value) => Array.isArray(value) && value.length === 3 && value.every((v) => Number.isFinite(Number(v)));

/**
 * A list, or an empty one.
 *
 * @param {*} value Value.
 * @returns {Array}
 */
const list = (value) => (Array.isArray(value) ? value : []);

/**
 * The walkable bounds of a room, or null when it has none usable.
 *
 * @param {Object|null} scene Scene document (or an environment: anything with 'bounds').
 * @returns {Object|null} {min: number[3], max: number[3]}
 */
export const boundsOf = (scene) => {
    let bounds = null;
    if (scene && scene.environment) {
        bounds = scene.environment.bounds;
    } else if (scene) {
        bounds = scene.bounds;
    }
    if (!bounds || !isVector(bounds.min) || !isVector(bounds.max)) {
        return null;
    }
    const min = bounds.min.map(Number);
    const max = bounds.max.map(Number);
    if (min[0] > max[0] || min[2] > max[2]) {
        return null;
    }
    return {min: min, max: max};
};

/**
 * The key of an object's position.
 *
 * @param {string} kind spawn, zone, prop or interactable.
 * @returns {string} 'center' for zones, else 'position'.
 */
export const positionKey = (kind) => (kind === 'zone' ? 'center' : 'position');

/**
 * How far inside (positive) or outside (negative) the bounds a kind of thing must stay.
 *
 * @param {string} kind spawn, zone, prop, interactable, or roleplace and character (they stand inside, as a start point).
 * @returns {number}
 */
export const insetFor = (kind) => (['spawn', 'zone', 'roleplace', 'character'].includes(kind) ? INSET : -WALLSLACK);

/**
 * A floor point (x and z) moved inside bounds.
 *
 * @param {number[]} point [x, y, z].
 * @param {Object} bounds {min, max}.
 * @param {number} inset Metres inside (positive) or outside (negative) the bounds.
 * @returns {Object} {point: number[3], clamped: boolean}
 */
export const clampPoint = (point, bounds, inset) => {
    const p = point.map(Number);
    const out = p.slice();
    [0, 2].forEach((i) => {
        let lo = bounds.min[i] + inset;
        let hi = bounds.max[i] - inset;
        if (lo > hi) {
            // A room narrower than twice the inset: its middle.
            lo = hi = (bounds.min[i] + bounds.max[i]) / 2;
        }
        out[i] = r3(Math.min(Math.max(p[i], lo), hi));
    });
    const clamped = out[0] !== r3(p[0]) || out[2] !== r3(p[2]);
    return {point: clamped ? out : p, clamped: clamped};
};

/**
 * Whether a thing stands where its kind is allowed.
 *
 * @param {string} kind spawn, zone, prop or interactable.
 * @param {Object} object The thing.
 * @param {Object|null} bounds {min, max}, or null (anything goes).
 * @returns {boolean}
 */
export const isInside = (kind, object, bounds) => {
    const p = object ? object[positionKey(kind)] : null;
    if (!bounds || !isVector(p) || object.kind === 'paint' || object.with) {
        return true;
    }
    return !clampPoint(p, bounds, insetFor(kind)).clamped;
};

/**
 * Move a thing inside the bounds of its room (changes it).
 *
 * @param {string} kind spawn, zone, prop or interactable.
 * @param {Object} object The thing.
 * @param {Object|null} bounds {min, max}, or null (nothing to do).
 * @returns {boolean} Whether it had to be moved.
 */
export const keepInside = (kind, object, bounds) => {
    const key = positionKey(kind);
    // A painting stays on the wall it is painted on, wherever that is, and what lies on another thing goes with that.
    if (!bounds || !object || !isVector(object[key]) || object.kind === 'paint' || object.with) {
        return false;
    }
    const result = clampPoint(object[key], bounds, insetFor(kind));
    const height = clampHeight(kind, object, result.point);
    if (result.clamped || height.clamped) {
        object[key] = height.point;
    }
    return result.clamped || height.clamped;
};

/**
 * A point's height kept where its kind works: a zone must reach down to the floor (y = 0, where the
 * 3D room tests the walker's feet), and nothing may sink below the floor.
 *
 * @param {string} kind spawn, zone, prop or interactable.
 * @param {Object} object The thing (a zone's size is read from it).
 * @param {number[]} point [x, y, z].
 * @returns {Object} {point: number[3], clamped: boolean}
 */
export const clampHeight = (kind, object, point) => {
    const out = point.slice();
    let lo = -SINK;
    let hi = Infinity;
    if (kind === 'zone' && isVector(object.size)) {
        // The floor may lie on the zone's top or bottom face: the 3D room counts the faces as inside.
        const half = Math.abs(Number(object.size[1])) / 2;
        lo = -half;
        hi = half;
    }
    out[1] = r3(Math.min(Math.max(Number(point[1]) || 0, lo), hi));
    return {point: out, clamped: out[1] !== r3(Number(point[1]) || 0)};
};

/**
 * The objects and blocks that belong to a zone's station.
 *
 * @param {Object} scene Scene document.
 * @param {string} zoneid Zone id.
 * @returns {Object[]} [{kind: 'interactable'|'prop', object}]
 */
export const stationMembers = (scene, zoneid) => {
    const members = list(scene.interactables).filter((item) => item && item.zone === zoneid)
        .map((item) => ({kind: 'interactable', object: item}));
    // The gallery and escape templates put a plinth "p-<station>" under the model of zone "z-<station>".
    if (typeof zoneid === 'string' && zoneid.startsWith('z-')) {
        const plinth = `p-${zoneid.slice(2)}`;
        list(scene.props).filter((prop) => prop && prop.id === plinth)
            .forEach((prop) => members.push({kind: 'prop', object: prop}));
    }
    return members;
};

/**
 * Move a zone's station across the floor by the same amount as the zone (changes the scene).
 *
 * @param {Object} scene Scene document.
 * @param {string} zoneid Zone id.
 * @param {number[]} delta [dx, dy, dz].
 * @param {Object|null} bounds {min, max} to keep the members inside, or null.
 * @returns {Object[]} The members moved (as stationMembers() returns them).
 */
export const moveStation = (scene, zoneid, delta, bounds) => {
    if (!isVector(delta) || delta.every((v) => Number(v) === 0)) {
        return [];
    }
    const members = stationMembers(scene, zoneid).filter((m) => isVector(m.object.position) && !m.object.with);
    // Across the floor only: a zone's height says where feet count, its markers keep their own height.
    members.forEach((m) => {
        m.object.position = m.object.position.map((v, i) => (i === 1 ? Number(v) : r3(Number(v) + Number(delta[i]))));
        keepInside(m.kind, m.object, bounds);
    });
    return members;
};

/**
 * Where a point of old surroundings goes in new ones: the same place relative to the bounds.
 *
 * @param {number[]} point [x, y, z].
 * @param {Object|null} from Old bounds.
 * @param {Object} to New bounds.
 * @returns {number[]}
 */
const mapPoint = (point, from, to) => {
    const p = point.map(Number);
    if (!from) {
        return p;
    }
    const out = p.slice();
    [0, 2].forEach((i) => {
        const span = from.max[i] - from.min[i];
        const t = span > 0 ? (p[i] - from.min[i]) / span : 0.5;
        out[i] = r3(to.min[i] + Math.min(Math.max(t, 0), 1) * (to.max[i] - to.min[i]));
    });
    return out;
};

/**
 * The key of some surroundings: 'preset:<id>', 'preset:<pack>/<room>', 'file:<contextid>/<itemid>/<path>' or ''.
 *
 * @param {Object|null} env The environment.
 * @returns {string}
 */
export const envKey = (env) => {
    const e = env && typeof env === 'object' ? env : {};
    if (e.type === 'pack') {
        return `preset:${e.pack}/${e.room}`;
    }
    if (e.type === 'preset') {
        return `preset:${e.preset}`;
    }
    if (e.type === 'model' && e.file && typeof e.file === 'object') {
        return 'file:' + JSON.stringify(e.file);
    }
    return '';
};

/**
 * Every placed thing of a scene with its kind: start points, zones, blocks, objects and role-play places.
 *
 * @param {Object} scene Scene.
 * @returns {Array<{kind: string, object: Object}>}
 */
const placedThings = (scene) => [].concat(
    list(scene.spawn).map((o) => ({kind: 'spawn', object: o})),
    list(scene.zones).map((o) => ({kind: 'zone', object: o})),
    list(scene.props).map((o) => ({kind: 'prop', object: o})),
    list(scene.interactables).map((o) => ({kind: 'interactable', object: o})),
    list(scene.roleplaces).map((o) => ({kind: 'roleplace', object: o})),
).filter((t) => t.object && typeof t.object === 'object' && t.object.id && isVector(t.object[positionKey(t.kind)])
    && !t.object.with);

/**
 * Where each placed thing is: {'<kind>:<id>': {position, yaw}}.
 *
 * @param {Object} scene Scene.
 * @returns {Object}
 */
export const placementsOf = (scene) => {
    const out = {};
    placedThings(scene).forEach(({kind, object}) => {
        out[`${kind}:${object.id}`] = {position: object[positionKey(kind)].map(Number), yaw: object.yaw};
    });
    return out;
};

/**
 * Whether two positions are the same to the millimetre.
 *
 * @param {number[]} a
 * @param {number[]} b
 * @returns {boolean}
 */
const samePlace = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length
    && a.every((v, i) => Math.abs(Number(v) - Number(b[i])) < 0.0005);

/**
 * The points a person walks between, or null for one who stays in place.
 *
 * @param {Object} person A person of the room.
 * @returns {Array|null}
 */
const patrolOf = (person) => {
    const points = person.routine && person.routine.kind === 'patrol' ? list(person.routine.points) : [];
    return points.length && points.every(isVector) ? points : null;
};

/**
 * The spots of the room a walker looks at, one for each point of the round (null: a thing, a person or nothing).
 *
 * @param {Object} person A person of the room.
 * @returns {Array}
 */
const looksOf = (person) => (patrolOf(person) || []).map((point, i) => {
    const stop = list(person.routine.stops)[i];
    return stop && isVector(stop.look) ? stop.look.map(Number) : null;
});

/**
 * The people of a room who have a place.
 *
 * @param {Object} scene Scene.
 * @returns {Object[]}
 */
const peopleOf = (scene) => list(scene.characters).filter((c) => c && c.id && c.place && isVector(c.place.position));

/**
 * The animals the scene places itself, by a key of their own (they have no id): their turn in the list and their kind.
 *
 * @param {Object} scene Scene.
 * @returns {Array<{key: string, animal: Object}>}
 */
const animalsOf = (scene) => list(scene.creatures)
    .map((animal, i) => ({key: `animal:${i}:${animal && animal.kind}`, animal: animal}))
    .filter(({animal}) => animal && animal.kind && isVector(animal.position));

/**
 * Where everything of a room is, people included: {'<kind>:<id>': {position, yaw} or, for a person, {position, place, points,
 * looks}, for an animal {position, points (its further perches)}}.
 *
 * @param {Object} scene Scene.
 * @returns {Object}
 */
const layoutOf = (scene) => {
    const out = placementsOf(scene);
    peopleOf(scene).forEach((person) => {
        const points = patrolOf(person);
        out[`character:${person.id}`] = {position: person.place.position.map(Number), place: {...person.place},
            points: points ? points.map((point) => point.map(Number)) : null, looks: looksOf(person)};
    });
    animalsOf(scene).forEach(({key, animal}) => {
        out[key] = {position: animal.position.map(Number), points: list(animal.perches).map((perch) => perch.map(Number))};
    });
    return out;
};

/**
 * Whether something is still where it was: a person's walk too, and the spots they look at on it.
 *
 * @param {Object} a A place of layoutOf().
 * @param {Object} b Another.
 * @returns {boolean}
 */
const sameSpot = (a, b) => {
    const walk = a.points || [];
    const other = b.points || [];
    const looks = b.looks || [];
    return samePlace(a.position, b.position) && walk.length === other.length && walk.every((p, i) => samePlace(p, other[i]))
        && (a.looks || []).every((look, i) => !look || !looks[i] || samePlace(look, looks[i]));
};

/**
 * Whether something remembered still stands where the editor put it.
 *
 * @param {Object} back An entry of the memory: {placements, left}.
 * @param {Object} now layoutOf() the scene.
 * @param {string} key The thing's key.
 * @returns {boolean}
 */
const isUntouched = (back, now, key) => !!back.placements[key] && list(back.left[key]).some((place) => sameSpot(place, now[key]));

/**
 * Put back what still stands where the editor put it (changes the scene).
 *
 * @param {Object} scene Scene.
 * @param {Object} back An entry of the memory: {placements, left}.
 * @param {Object} now layoutOf() the scene.
 * @returns {Object[]} What was put back.
 */
const putBack = (scene, back, now) => {
    const untouched = (key) => isUntouched(back, now, key);
    const restored = [];
    placedThings(scene).forEach(({kind, object}) => {
        const key = `${kind}:${object.id}`;
        if (untouched(key)) {
            const then = back.placements[key];
            object[positionKey(kind)] = then.position.slice();
            if (then.yaw !== undefined) {
                object.yaw = then.yaw;
            }
            restored.push(object);
        }
    });
    peopleOf(scene).forEach((person) => {
        const key = `character:${person.id}`;
        if (untouched(key)) {
            const then = back.placements[key];
            person.place = {...then.place, position: then.position.slice()};
            if (then.points) {
                person.routine.points = then.points.map((point) => point.slice());
                looksOf(person).forEach((look, i) => {
                    if (look && then.looks[i]) {
                        person.routine.stops[i].look = then.looks[i].slice();
                    }
                });
            }
            restored.push(person);
        }
    });
    return restored;
};

/**
 * Remember a switch of surroundings: where things were in the old ones, and where the editor has put each since. A place it
 * put something at is not one the teacher chose, so the next switches are followed too; earlier places stay known, as an
 * undo brings them back.
 *
 * @param {Map} memory The editor's memory, by envKey().
 * @param {string} from The old surroundings.
 * @param {Object} before layoutOf() the room before the switch.
 * @param {Object} after The same after it.
 */
const remember = (memory, from, before, after) => {
    memory.forEach((entry) => {
        Object.keys(entry.left).forEach((key) => {
            const known = entry.left[key];
            if (before[key] && after[key] && known.some((place) => sameSpot(place, before[key]))
                    && !known.some((place) => sameSpot(place, after[key]))) {
                known.push(after[key]);
            }
        });
    });
    const left = {};
    Object.keys(after).forEach((key) => {
        left[key] = [after[key]];
    });
    memory.set(from, {placements: before, left: left});
};

/** @var {number} A thing this little (m) above or below its floor is left alone. */
const FLOORSLACK = 0.05;
/** @var {number} How far (m) from a spot without a floor one is looked for. */
const FLOORSEARCH = 6;
/** @var {number} So near (m) in height a floor is of the storey one looks for. */
const STOREY = 1;
/** @var {number} So much (m) the two sides of a pair may differ in height: one on a low stage. */
const PAIRSTEP = 0.7;
/** @var {number} A step this high (m) at most from one bit of floor to the next between two people. */
const FLOORSTEP = 0.3;
/** @var {number} How far (m) a free place to stand is looked for. */
const STANDSEARCH = 12;
/** @var {number} So near (m) to the middle of a thing of unknown size one may stand on it. */
const PODIUM = 1.5;
/** @var {number} So far (m) over the edge of a block one still stands on it. */
const PODIUMEDGE = 0.2;
/** @var {number} So near (m) another place is taken. */
const CROWDED = 0.6;

/**
 * The floors of some surroundings.
 *
 * @param {Object|null} walk Their walk mesh (createWalk()), or null when it is not there.
 * @param {Array<{y: number}>} [levels] The heights of their floors; without both, the floor is flat at 0.
 * @returns {Object} {at(x, z, y) → the height of the floor there nearest to y, or of the nearest floor where there is none;
 *     under(x, z, y) → of the one a thing at height y stands on or hangs over; here(x, z, y, within) → of the one
 *     right there that near to y, or null (null itself where only heights are known)}
 */
export const floorOf = (walk, levels) => {
    const heights = list(levels).map((level) => Number(level && level.y)).filter(Number.isFinite);
    const flat = heights.length ? heights : [0];
    const isHeight = (y) => y !== null && y !== undefined && Number.isFinite(y);
    const closest = (ys, y) => ys.slice().sort((a, b) => Math.abs(a - y) - Math.abs(b - y))[0];
    const search = (x, z, y, within) => {
        for (let away = 0; away <= FLOORSEARCH; away += 0.25) {
            const found = Array.from({length: away ? 16 : 1}, (v, i) => i * Math.PI / 8)
                .map((a) => walk.heightAt(x + away * Math.cos(a), z + away * Math.sin(a), y, within)).filter(isHeight);
            if (found.length) {
                return closest(found, y);
            }
        }
        return null;
    };
    const at = (x, z, y) => {
        // The storey one looks for, a little further off, before another one right here.
        const found = walk ? [STOREY, Infinity].reduce((y0, within) => (y0 === null ? search(x, z, y, within) : y0), null) : null;
        return found === null ? closest(flat, y) : found;
    };
    const here = walk ? (x, z, y, within) => {
        const found = walk.heightAt(x, z, y, within);
        return isHeight(found) ? found : null;
    } : null;
    return {at: at, here: here, under: (x, z, y) => {
        if (walk) {
            const below = walk.heightBelow(x, z, y + FLOORSLACK);
            return isHeight(below) ? below : at(x, z, y);
        }
        const lower = flat.filter((one) => one <= y + FLOORSLACK);
        return lower.length ? Math.max(...lower) : closest(flat, y);
    }};
};

/**
 * A point brought into new surroundings: inside their bounds when it is outside, and on the floor there.
 *
 * @param {number[]} point Where it was.
 * @param {number[]} inside Where it is in the new surroundings, its height still the old one.
 * @param {Object|null} floors {from, to} (floorOf()); null: the height stays.
 * @param {boolean} [stands] Whether it stands on the floor; else it is as high above it as before.
 * @returns {number[]}
 */
const onFloor = (point, inside, floors, stands = false) => {
    if (!floors) {
        return inside;
    }
    const [x, y, z] = point.map(Number);
    const was = floors.from.under(x, z, y);
    const height = floors.to.at(inside[0], inside[2], was) + (stands ? 0 : y - was);
    return Math.abs(height - inside[1]) > FLOORSLACK ? [inside[0], r3(height), inside[2]] : inside;
};

/**
 * Whether two points differ.
 *
 * @param {number[]} a
 * @param {number[]} b
 * @returns {boolean}
 */
const hasMoved = (a, b) => !samePlace(a.map(Number), b.map(Number));

/**
 * The nearest free place where people can stand in new surroundings: on the floor, on one storey, as they stood to each other,
 * with nothing between them.
 *
 * @param {number[][]} points Where they would be: one, or the two sides of a pair.
 * @param {number} y The height of the floor that the first stood on.
 * @param {Object} room {bounds, floors ({from, to}), taken ([{at}]: where others stand already)}
 * @returns {Object|null} {points, turn (degrees that the pair is turned by)}; null: there is none
 */
const findStand = (points, y, room) => {
    const {bounds, floors, taken} = room;
    const here = floors.to.here;
    const inset = insetFor('character');
    const isFree = (point) => !clampPoint(point, bounds, inset).clamped
        && !taken.some(({at}) => Math.hypot(...point.map((v, i) => v - at[i])) < CROWDED);
    const isOpen = (a, b) => {
        const steps = Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / 0.1);
        let floor = a[1];
        for (let i = 1; i <= steps; i++) {
            const next = here(a[0] + (b[0] - a[0]) * i / steps, a[2] + (b[2] - a[2]) * i / steps, floor, FLOORSTEP);
            if (next === null) {
                return false;
            }
            floor = next;
        }
        return Math.abs(floor - b[1]) < FLOORSTEP;
    };
    const [first, ...others] = points;
    const stand = (x, z, angle, within) => {
        const height = here(x, z, y, within);
        if (height === null) {
            return null;
        }
        const found = [[r3(x), r3(height), r3(z)]];
        others.forEach((other) => {
            const [dx, dz] = [other[0] - first[0], other[2] - first[2]];
            const to = [r3(x + dx * Math.cos(angle) + dz * Math.sin(angle)), 0,
                r3(z - dx * Math.sin(angle) + dz * Math.cos(angle))];
            const floor = here(to[0], to[2], height, PAIRSTEP);
            if (floor !== null) {
                found.push([to[0], r3(floor), to[2]]);
            }
        });
        return found.length === points.length && found.every(isFree)
            && found.slice(1).every((point) => isOpen(found[0], point)) ? found : null;
    };
    // The nearest first; a pair is turned only where that saves more than a metre.
    const tries = [];
    for (let away = 0; away <= STANDSEARCH; away += 0.25) {
        (others.length ? [0, 45, -45, 90, -90, 135, -135, 180] : [0]).forEach((turn) => {
            tries.push({away: away, turn: turn, cost: away + (turn ? 1 : 0)});
        });
    }
    tries.sort((a, b) => a.cost - b.cost);
    for (const within of [STOREY, Infinity]) {
        for (const {away, turn} of tries) {
            for (let i = 0; i < (away ? 16 : 1); i++) {
                const way = i * Math.PI / 8;
                const found = stand(first[0] + away * Math.cos(way), first[2] + away * Math.sin(way), turn * Math.PI / 180, within);
                if (found) {
                    return {points: found, turn: turn};
                }
            }
        }
    }
    return null;
};

/**
 * Whether a point is on a thing the teacher placed, seen from above: a block by its size, a model (of unknown size) by nearness.
 *
 * @param {number[]} point
 * @param {Object} thing {at, size (null: unknown), yaw (radians)}
 * @returns {boolean}
 */
const isOver = (point, thing) => {
    const {at, size, yaw} = thing;
    const [dx, dz] = [point[0] - at[0], point[2] - at[2]];
    if (!size) {
        return Math.hypot(dx, dz) < PODIUM;
    }
    return Math.abs(dx * Math.cos(yaw) - dz * Math.sin(yaw)) <= size[0] / 2 + PODIUMEDGE
        && Math.abs(dx * Math.sin(yaw) + dz * Math.cos(yaw)) <= size[2] / 2 + PODIUMEDGE;
};

/**
 * Where people stand in new surroundings.
 *
 * @param {number[][]} was Where they stood: one, or the two sides of a pair.
 * @param {number[][]} inside Where they are inside the new bounds, their heights still the old ones.
 * @param {Object} room {bounds, floors, taken, props (what the teacher placed, where it was: isOver())}
 * @returns {Object} {points, turn, nofloor (no free place was found)}
 */
const standAt = (was, inside, room) => {
    const {floors, props} = room;
    if (!floors) {
        return {points: inside, turn: 0, nofloor: false};
    }
    const under = was.map((point) => floors.from.under(point[0], point[2], point[1]));
    const isUp = was.some((point, i) => point[1] - under[i] > FLOORSLACK
        && props.some((thing) => isOver(point, thing)));
    if (isUp) {
        // On a podium of the teacher's: as high above the floor as before.
        return {points: inside.map((point, i) => onFloor(was[i], point, floors)), turn: 0, nofloor: false};
    }
    const found = floors.to.here ? findStand(inside, under[0], room) : null;
    if (found) {
        return {points: found.points.map((point, i) => (samePlace([point[0], 0, point[2]], [inside[i][0], 0, inside[i][2]])
            && Math.abs(point[1] - inside[i][1]) <= FLOORSLACK ? inside[i] : point)), turn: found.turn, nofloor: false};
    }
    return {points: inside.map((point, i) => onFloor(was[i], point, floors, true)), turn: 0, nofloor: !!floors.to.here};
};

/**
 * A yaw turned by some degrees, from -180 to 180.
 *
 * @param {number} yaw
 * @param {number} by
 * @returns {number}
 */
const turned = (yaw, by) => r3((((Number(yaw) || 0) + by + 540) % 360 + 360) % 360 - 180);

/**
 * Bring people who would stand or walk outside the new surroundings inside, and everybody onto the floor there (changes the
 * scene).
 *
 * @param {Object} scene Scene.
 * @param {Object|null} oldbounds The old bounds.
 * @param {Object} bounds The new ones.
 * @param {Set} kept Who was put back already.
 * @param {Object} room {bounds, floors, taken, props (standAt()), homes (fitRolePlaces())}.
 * @returns {Array<{kind: string, object: Object, nofloor: boolean}>} Who was moved.
 */
const fitPeople = (scene, oldbounds, bounds, kept, room) => {
    const inset = insetFor('character');
    const outside = (point) => clampPoint(point, bounds, inset).clamped;
    const anywhere = Object.assign({}, room, {taken: []});
    const rows = peopleOf(scene).filter((person) => !kept.has(person)).map((person) => {
        const points = patrolOf(person);
        const all = outside(person.place.position) || (points && points.some(outside));
        const inside = (point) => (all ? clampPoint(mapPoint(point, oldbounds, bounds), bounds, inset).point : point.map(Number));
        const was = person.place.position.map(Number);
        // A seat is no podium: where it is gone, one stands on the floor.
        const props = String(person.place.spot || '').startsWith('seat:') ? [] : room.props;
        return {person: person, points: points, all: all, inside: inside, was: was, props: props, stand: room.homes.get(person)};
    });
    // Whoever stands well stays, also close to others, as the teacher put them; then the others look for a place of their own.
    const settled = [];
    rows.filter((row) => !row.stand).forEach((row) => {
        const to = row.inside(row.was);
        const near = room.taken.filter((one) => !one.was || Math.hypot(...one.was.map((v, i) => v - row.was[i])) >= CROWDED);
        const stand = standAt([row.was], [to], Object.assign({}, room, {taken: near, props: row.props}));
        if (stand.nofloor || (stand.points[0][0] === to[0] && stand.points[0][2] === to[2])) {
            row.stand = stand;
            settled.push({at: stand.points[0]});
        }
    });
    rows.filter((row) => !row.stand).forEach((row) => {
        row.stand = standAt([row.was], [row.inside(row.was)],
            Object.assign({}, room, {taken: room.taken.concat(settled), props: row.props}));
        settled.push({at: row.stand.points[0]});
    });
    return rows.filter(({person, points, all, inside, was, stand}) => {
        const place = stand.points[0];
        // On a round one may come by where others stand.
        const walk = (points || []).map((point) => (samePlace(point, was) ? place.slice()
            : standAt([point.map(Number)], [inside(point)], anywhere).points[0]));
        if (!all && !stand.nofloor && !stand.turn && !hasMoved(place, was)
                && !walk.some((point, i) => hasMoved(point, points[i]))) {
            return false;
        }
        person.place = {...person.place, position: place.slice()};
        if (stand.turn) {
            person.place.yaw = turned(person.place.yaw, stand.turn);
        }
        if (points) {
            looksOf(person).forEach((look, i) => {
                if (look) {
                    person.routine.stops[i].look = onFloor(look, inside(look), room.floors);
                }
            });
            person.routine.points = walk;
        }
        return true;
    }).map(({person, stand}) => ({kind: 'character', object: person, nofloor: stand.nofloor}));
};

/**
 * Whether a person stands on a role-play place.
 *
 * @param {Object} person
 * @param {Object} place
 * @param {number[]} at Where the place is, or was.
 * @returns {boolean}
 */
const isOnPlace = (person, place, at) => person.place.spot === `roleplay:${place.pair}:${place.side}`
    && samePlace(person.place.position, at);

/**
 * Bring role-play places outside the new surroundings inside, and all onto the floor there (changes the scene). The two sides
 * of a pair move as one, to the nearest free place, so that they stand as far apart, and look at each other, as before; only a
 * room too small for that brings them closer. Whoever stands on a place comes along.
 *
 * @param {Object} scene Scene.
 * @param {Object|null} oldbounds The old bounds.
 * @param {Object} bounds The new ones.
 * @param {Set} kept What was put back already, or is the new surroundings' own.
 * @param {Object} room {bounds, floors, taken, props (standAt()), homes (a Map to fill: who stands on a place → {points, turn,
 *     nofloor} of it)}.
 * @returns {Array<{kind: string, object: Object, nofloor: boolean}>} What was moved.
 */
const fitRolePlaces = (scene, oldbounds, bounds, kept, room) => {
    const pairs = new Map();
    list(scene.roleplaces).filter((place) => place && isVector(place.position) && !kept.has(place)).forEach((place) => {
        pairs.set(place.pair, (pairs.get(place.pair) || []).concat([place]));
    });
    const moved = [];
    pairs.forEach((places) => {
        const before = places.map((place) => place.position.map(Number));
        const shift = (by) => places.forEach((place) => {
            place.position = place.position.map((v, i) => r3(Number(v) + by[i]));
        });
        if (!places.every((place) => isInside('roleplace', place, bounds))) {
            shift(mapPoint(before[0], oldbounds, bounds).map((v, i) => v - before[0][i]));
            places.forEach((place) => {
                const inside = clampPoint(place.position, bounds, insetFor('roleplace')).point;
                shift(inside.map((v, i) => v - place.position[i]));
            });
            places.forEach((place) => keepInside('roleplace', place, bounds));
        }
        const stand = standAt(before, places.map((place) => place.position.map(Number)), room);
        room.taken.push(...stand.points.map((point, i) => ({at: point, was: before[i]})));
        places.forEach((place, i) => {
            const {nofloor} = stand;
            peopleOf(scene).filter((person) => !kept.has(person) && isOnPlace(person, place, before[i])).forEach((person) => {
                if (patrolOf(person)) {
                    room.homes.set(person, {points: [stand.points[i]], turn: stand.turn, nofloor: nofloor});
                    return;
                }
                person.place = {...person.place, position: stand.points[i].slice()};
                if (stand.turn) {
                    person.place.yaw = turned(person.place.yaw, stand.turn);
                }
                kept.add(person);
            });
            place.position = stand.points[i];
            place.yaw = stand.turn ? turned(place.yaw, stand.turn) : place.yaw;
            if (nofloor || stand.turn || hasMoved(place.position, before[i])) {
                moved.push({kind: 'roleplace', object: place, nofloor: nofloor});
            }
        });
    });
    return moved;
};

/**
 * Put the animals back where they were in these surroundings, or bring those outside them inside and all onto the floor there
 * (changes the scene). They have no names, so the note to the teacher does not list them.
 *
 * @param {Object} scene Scene.
 * @param {Object|null} oldbounds The old bounds.
 * @param {Object|null} bounds The new ones, or null (anything goes).
 * @param {Object|null} back What is remembered of these surroundings: {placements, left}.
 * @param {Object|null} now layoutOf() the scene before the switch.
 * @param {Object|null} floors {from, to} (floorOf()).
 */
const fitAnimals = (scene, oldbounds, bounds, back, now, floors) => {
    const fitted = (point, kind) => (bounds ? onFloor(point, clampPoint(point, bounds, insetFor(kind)).clamped
        ? clampPoint(mapPoint(point, oldbounds, bounds), bounds, insetFor(kind)).point : point, floors) : point);
    animalsOf(scene).forEach(({key, animal}) => {
        const then = back && isUntouched(back, now, key) ? back.placements[key] : null;
        animal.position = then ? then.position.slice() : fitted(animal.position, 'character');
        if (list(animal.perches).length) {
            animal.perches = then ? then.points.map((perch) => perch.slice())
                : animal.perches.map((perch) => fitted(perch, 'prop'));
        }
    });
};

/**
 * Fit a room's contents to new surroundings (changes the scene; its environment is already the new one).
 *
 * The first start point goes to the new surroundings' own start (when they have one). Every other
 * start point, zone, block, object and person that lies outside the new bounds is moved to the same place
 * relative to the old bounds, then kept inside; a zone takes its station along, a person their walk.
 *
 * With options.memory (a Map kept by the editor) and the keys of the old and new surroundings (envKey()), a switch
 * back to surroundings the room was in before, after any number of others, puts back everything the switches moved and the
 * teacher has not moved since, the first start point and the people included.
 *
 * With options.floors everything also comes onto the floor of the new surroundings, or as high above it as it was above the old
 * one; what the new surroundings themselves brought (options.own) is left as it came.
 *
 * @param {Object} scene Draft scene with its new environment.
 * @param {Object|null} oldbounds The bounds of the old surroundings.
 * @param {Object|null} start {position, yaw} of the new surroundings, or null.
 * @param {Object} [options] {memory: Map, from: old key, to: new key, floors: {from, to} (floorOf()), own: {roleplaces, exhibits}}.
 * @returns {Object} {start: boolean (the first start point was set), moved: [{kind, object,
 *     nofloor (a place, a person or a start point: no free
 *     floor was found for it)}], restored: [objects]}
 */
export const fitToEnvironment = (scene, oldbounds, start, options = {}) => {
    const bounds = boundsOf(scene);
    const result = {start: false, moved: [], restored: []};
    const memory = options && options.memory instanceof Map ? options.memory : null;
    const before = memory ? layoutOf(scene) : null;
    const back = memory && options.to ? memory.get(options.to) : null;
    if (back) {
        result.restored = putBack(scene, back, before);
    }
    // The same surroundings chosen again: everything is on its floor already.
    const floors = options && options.floors && !(options.from && options.from === options.to) ? options.floors : null;
    fitAnimals(scene, oldbounds, bounds, back, before, floors);
    const kept = new Set(result.restored);
    list(scene.roleplaces).filter((place) => isPlaceUntouched(place, options.own)).forEach((place) => kept.add(place));
    list(scene.interactables).filter((item) => isExhibitUntouched(item, options.own)).forEach((item) => kept.add(item));
    const stays = list(scene.roleplaces).filter((place) => kept.has(place) && isVector(place.position));
    const room = {bounds: bounds, floors: floors, homes: new Map(), taken: stays.map((place) => ({at: place.position.map(Number)})),
        props: placedThings(scene).filter(({kind, object}) => kind === 'prop'
            || (kind === 'interactable' && ['model', 'grabbable', 'exhibit'].includes(object.kind)))
            .map(({kind, object}) => ({at: object.position.map(Number), yaw: Number(list(object.rotation)[1]) * Math.PI / 180 || 0,
                size: kind === 'prop' && isVector(object.size) ? object.size.map(Number) : null}))};
    peopleOf(scene).forEach((person) => {
        const under = stays.find((place) => isOnPlace(person, place, place.position));
        if (under) {
            room.homes.set(person, {points: [under.position.map(Number)], turn: 0, nofloor: false});
        }
    });
    const spawns = list(scene.spawn);
    if (start && isVector(start.position) && spawns.length && spawns[0] && !kept.has(spawns[0])) {
        const yaw = Number(start.yaw);
        spawns[0].position = start.position.map((v) => r3(Number(v)));
        spawns[0].yaw = Number.isFinite(yaw) ? yaw : 0;
        result.start = true;
    }
    const done = () => {
        if (memory && options.from) {
            remember(memory, options.from, before, layoutOf(scene));
        }
        return result;
    };
    if (!bounds) {
        return done();
    }
    const fit = (kind, object) => {
        const key = positionKey(kind);
        if (!object || kept.has(object) || !isVector(object[key]) || object.kind === 'paint' || object.with) {
            return false;
        }
        const was = object[key].map(Number);
        const inside = isInside(kind, object, bounds);
        if (!inside) {
            object[key] = mapPoint(was, oldbounds, bounds);
            keepInside(kind, object, bounds);
        }
        const stand = kind === 'spawn' ? standAt([was], [object[key].map(Number)], Object.assign({}, room, {taken: []})) : null;
        object[key] = stand ? stand.points[0] : onFloor(was, object[key], floors);
        const nofloor = !!stand && stand.nofloor;
        if (inside && !nofloor && !hasMoved(object[key], was)) {
            return false;
        }
        result.moved.push({kind: kind, object: object, nofloor: nofloor});
        return true;
    };
    spawns.forEach((spawn, i) => {
        if (i > 0 || !result.start) {
            fit('spawn', spawn);
        }
    });
    const carried = new Set();
    list(scene.zones).forEach((zone) => {
        if (!zone || !isVector(zone.center)) {
            return;
        }
        const before = zone.center.map(Number);
        if (fit('zone', zone)) {
            const delta = zone.center.map((v, i) => Number(v) - before[i]);
            // Up or down with it only for another floor: else a zone's height says where feet count (moveStation()).
            const up = floors ? delta[1] : 0;
            moveStation(scene, zone.id, delta, bounds).forEach((m) => {
                m.object.position[1] = r3(m.object.position[1] + up);
                carried.add(m.object);
                result.moved.push(m);
            });
        }
    });
    list(scene.props).forEach((prop) => {
        if (!carried.has(prop)) {
            fit('prop', prop);
        }
    });
    list(scene.interactables).forEach((item) => {
        if (!carried.has(item)) {
            fit('interactable', item);
        }
    });
    result.moved.push(...fitRolePlaces(scene, oldbounds, bounds, kept, room),
        ...fitPeople(scene, oldbounds, bounds, kept, room));
    return done();
};

/**
 * The tasks and rules that refer to things, rooms or start points.
 *
 * Hidden-at-start entries are not listed: they are dropped with the thing (see forgetIds()).
 *
 * @param {Object} doc Document (with 'graph').
 * @param {Set<string>} ids Ids of zones, objects, blocks, start points and people.
 * @param {Set<string>} [sceneids] Ids of rooms.
 * @returns {Object[]} [{type: 'objective'|'rule', index: number, title: string}]
 */
export const graphReferences = (doc, ids, sceneids = new Set()) => {
    const graph = doc && doc.graph && typeof doc.graph === 'object' ? doc.graph : {};
    // A ride along a line goes with its stops, a thing with what hands do with it, the hand held out to it and its shadow, a
    // gesture with its end: tasks and rules name them by ids of their own.
    const stops = list(doc && doc.scenes).filter(Boolean).flatMap((scene) => {
        const gone = {interactables: list(scene.interactables).filter((item) => item && ids.has(String(item.id)))};
        gone.gestures = list(scene.gestures).filter((gesture) => gesture
            && [gesture.id, gesture.at].some((id) => ids.has(String(id))));
        gone.lanes = list(scene.lanes).filter((lane) => lane && ids.has(String(lane.id)));
        const isPlayGone = !!scene.shadow && ids.has(String(scene.shadow.id));
        const cast = shadowTargets(scene, {off: '', handsoff: ''}).filter((one) => isPlayGone || ids.has(one.thing));
        return rideTargets(gone, {at: '', left: '', stop: ''}).concat(handleTargets(gone, {turning: '', stopped: ''}),
            heldTargets(gone, {}), toolTargets(gone, {}), cast);
    });
    const all = new Set([...ids, ...stops.map((stop) => stop.value)]);
    const has = (value) => value !== null && value !== undefined && all.has(String(value));
    const found = [];
    list(graph.objectives).forEach((o, index) => {
        if (!o || typeof o !== 'object') {
            return;
        }
        const uses = (o.type === 'visit_zone' && (has(o.zone) || sceneids.has(String(o.scene))))
            || (o.type === 'interact' && has(o.target))
            || (o.type === 'collect' && list(o.targets).some(has));
        if (uses) {
            found.push({type: 'objective', index: index, title: typeof o.title === 'string' ? o.title.trim() : ''});
        }
    });
    list(graph.rules).forEach((rule, index) => {
        if (!rule || typeof rule !== 'object') {
            return;
        }
        const on = rule.on && typeof rule.on === 'object' ? rule.on : {};
        const trigger = on.on === 'event' && on.id !== null && on.id !== undefined
            && (on.type === 'scene' ? sceneids.has(String(on.id)) : has(on.id));
        const acts = list(rule.actions).some((a) => a && ((TARGETACTIONS.includes(a.do) && has(a.target))
            || (a.do === 'teleport' && has(a.character)) || (a.do === 'ride' && has(a.object))));
        if (trigger || acts) {
            found.push({type: 'rule', index: index, title: ''});
        }
    });
    return found;
};

/**
 * The tasks and rules that wait for a talk with somebody: with them at all, for one of its endings, or for what it counts.
 * A rule that only shows, hides or moves them is not among these.
 *
 * @param {Object} doc Document (with 'graph').
 * @param {Object} person The person, who talks.
 * @returns {Object[]} As graphReferences().
 */
export const talkReferences = (doc, person) => {
    const graph = doc && doc.graph && typeof doc.graph === 'object' ? doc.graph : {};
    const rules = list(graph.rules).map((rule) => (rule && typeof rule === 'object' ? {...rule, actions: []} : rule));
    return graphReferences({graph: {...graph, rules: rules}}, new Set(targets([person]).map((target) => target.value)));
};

/**
 * Drop ids from the tasks' hidden-at-start list, and from what people's lines point at (changes the document).
 *
 * @param {Object} doc Draft document.
 * @param {Set<string>} ids Ids that are gone.
 */
export const forgetIds = (doc, ids) => {
    forgetPlaces(doc.scenes, Array.from(ids, String));
    if (doc.graph && Array.isArray(doc.graph.hidden)) {
        doc.graph.hidden = doc.graph.hidden.filter((id) => !ids.has(String(id)));
    }
    if (doc.graph && Array.isArray(doc.graph.shuffles)) {
        doc.graph.shuffles.flatMap((shuffle) => (shuffle && shuffle.cards) || [])
            .filter((card) => card && Array.isArray(card.shows))
            .forEach((card) => {
                card.shows = card.shows.filter((id) => !ids.has(String(id)));
            });
    }
};

/**
 * Every id a room holds (start points, zones, blocks, objects, people).
 *
 * @param {Object} scene Scene document.
 * @returns {Set<string>}
 */
export const idsOfScene = (scene) => {
    const ids = new Set();
    ['spawn', 'zones', 'props', 'interactables', 'roleplaces', 'characters', 'gestures', 'lanes'].forEach((key) => {
        list(scene[key]).forEach((o) => {
            if (o && o.id) {
                ids.add(String(o.id));
            }
        });
    });
    if (scene.shadow && scene.shadow.id) {
        ids.add(String(scene.shadow.id));
    }
    return ids;
};

/**
 * The portals of other rooms that lead into a room.
 *
 * @param {Object} doc Document.
 * @param {string} sceneid Room id.
 * @returns {Object[]} [{scene, item}]
 */
export const portalsInto = (doc, sceneid) => {
    const found = [];
    list(doc.scenes).forEach((scene) => {
        if (!scene || scene.id === sceneid) {
            return;
        }
        list(scene.interactables).forEach((item) => {
            if (item && item.kind === 'portal' && item.target && item.target.scene === sceneid) {
                found.push({scene: scene, item: item});
            }
        });
    });
    return found;
};

/**
 * Point portals that lead to a deleted start point at their room's first start point (changes the document).
 *
 * @param {Object} doc Draft document.
 * @param {string} sceneid The room of the start point.
 * @param {string} spawnid The deleted start point.
 * @returns {number} How many portals changed.
 */
export const retargetPortals = (doc, sceneid, spawnid) => {
    const scene = list(doc.scenes).find((s) => s && s.id === sceneid);
    const first = scene ? list(scene.spawn).find((s) => s && s.id !== spawnid) : null;
    let count = 0;
    list(doc.scenes).forEach((s) => {
        list(s && s.interactables).forEach((item) => {
            if (item && item.kind === 'portal' && item.target && item.target.scene === sceneid && item.target.spawn === spawnid) {
                item.target.spawn = first ? first.id : '';
                count++;
            }
        });
    });
    return count;
};

/**
 * Whether a failed save was refused for its size: it was larger than the largest request the site takes (PHP's
 * post_max_size). PHP then hands VR room an empty request, which fails as an ordinary error ("Invalid json in
 * request"), or a web server refuses it first with no answer VR room can read: either way the size decides. A limit of
 * 0 (none) never refuses.
 *
 * @param {number} sentbytes The size of what was sent.
 * @param {number} most The site's largest request in bytes, 0 for no limit.
 * @returns {boolean}
 */
export const tooLarge = (sentbytes, most) => Number(most) > 0 && Number(sentbytes) > Number(most);

/**
 * Whether an error is the browser failing to reach the server (offline, connection dropped).
 *
 * @param {*} error Error or Moodle exception object.
 * @returns {boolean}
 */
export const isNetworkError = (error) => {
    if (typeof navigator !== 'undefined' && navigator && navigator.onLine === false) {
        return true;
    }
    // Moodle's core/ajax rejects with jQuery's empty error text when no answer came back at all; a server
    // exception always has a message or an error code.
    if (error === null || error === undefined || error === '') {
        return true;
    }
    if (typeof error === 'object' && !error.message && !error.errorcode) {
        return true;
    }
    const message = String((error && error.message) || error);
    return /failed to fetch|networkerror|load failed|network request failed|err_internet_disconnected/i.test(message);
};
