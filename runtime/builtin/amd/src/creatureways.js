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
 * What each kind of animal in a room is like: its coats, how fast it goes, what it does at rest, whether it runs from
 * people, flies or greets them (used by creatures.js and creaturechase.js; the same kinds and coats are in PHP,
 * environment_registry::CREATURE_KINDS and CREATURE_COATS).
 *
 * @module     vrroomruntime_builtin/creatureways
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/**
 * What an animal can be doing, by the number sent in a live room (the driver's actor state): only ever added to at the
 * end.
 */
export const STATES = Object.freeze(['stand', 'move', 'walk', 'trot', 'run', 'stop', 'sit', 'lie', 'groom', 'look',
    'stretch', 'jump', 'sniff', 'wag', 'preen', 'peck', 'talk', 'fly']);

/** The coats or colours of each kind, in the order a picker shows them. */
export const KIND_COATS = Object.freeze({
    cat: ['tabby', 'black', 'ginger', 'tuxedo', 'calico', 'grey', 'siamese'],
    dog: ['shiba', 'golden', 'brown', 'black', 'white', 'spotted'],
    parrot: ['scarlet', 'bluegold', 'green', 'grey', 'white'],
    songbird: ['sparrow', 'robin', 'bluetit', 'canary'],
    hen: ['brown', 'white', 'black', 'speckled'],
});

/**
 * Each kind's ways. bird: made by live/bird-lazy; behaviour: what a room's own numbers replace (creatures.js); trots:
 * how often a walk is a trot (0 to 1); range: how far (m) it goes at once; rests: what it does at rest; flees: 'chase'
 * (runs from somebody who chases it), 'near' (flies off when somebody comes within flee m) or ''; flies: gets to its
 * perches by flying; perches: how often it goes to one of them; greets: comes to nobody, but is pleased; sees: how
 * near (m) somebody must be for a look; radius: how much room (m) it needs on the floor.
 */
export const WAYS = Object.freeze({
    cat: {bird: false, behaviour: {}, trots: 0.15, range: [3, 12], rests: ['sit', 'lie', 'groom', 'look', 'sit', 'lie'],
        flees: 'chase', flies: false, perches: 0.2, greets: false, sees: 1.5, radius: 0.15},
    dog: {bird: false, behaviour: {walk: 0.8, trot: 1.6, run: 3.6, rest: [6, 20]}, trots: 0.5, range: [2, 9],
        rests: ['sniff', 'sit', 'lie', 'look', 'sniff', 'sit', 'groom'], flees: '', flies: false, perches: 0, greets: true,
        sees: 2.4, radius: 0.2},
    parrot: {bird: true, behaviour: {walk: 0.15, trot: 0.25, run: 0.4, rest: [8, 24]}, trots: 0, range: [0.5, 2],
        rests: ['look', 'preen', 'stand', 'preen', 'sit', 'stretch', 'peck'], flees: '', flies: true, perches: 1, greets: false,
        sees: 3, radius: 0.1},
    songbird: {bird: true, behaviour: {walk: 0.5, trot: 0.8, run: 1.2, flee: 1.6, rest: [2, 7]}, trots: 0.3, range: [0.3, 1.5],
        rests: ['peck', 'look', 'peck', 'preen', 'stand'], flees: 'near', flies: true, perches: 0.35, greets: false, sees: 0,
        radius: 0.1},
    hen: {bird: true, behaviour: {walk: 0.4, trot: 0.8, run: 2, flee: 0.8, chase: 1.2, rest: [4, 14]}, trots: 0.1, range: [0.6, 4],
        rests: ['peck', 'peck', 'look', 'peck', 'preen', 'sit'], flees: 'chase', flies: false, perches: 0, greets: false,
        sees: 1.2, radius: 0.16},
});

/**
 * The ways of a kind (an unknown kind, from a newer room, is a cat).
 *
 * @param {string} kind The kind.
 * @returns {Object}
 */
export const waysOf = (kind) => (Object.prototype.hasOwnProperty.call(WAYS, kind) ? WAYS[kind] : WAYS.cat);

/**
 * The coats of a kind.
 *
 * @param {string} kind The kind.
 * @returns {string[]}
 */
export const coatsOf = (kind) => (Object.prototype.hasOwnProperty.call(KIND_COATS, kind) ? KIND_COATS[kind] : KIND_COATS.cat);

/** @var {number} Height (m) of the bar of the stand a parrot brings with it. */
export const STAND = 1.15;

/**
 * An animal placed by the scene itself ({kind, position, coat, perches, says}) as a room's own template: where it was
 * put is its home. A parrot brings a stand of its own for each of its places, and sits on that.
 *
 * @param {Object} own The scene's animal.
 * @returns {Object|null} A template, or null without a known kind and a place.
 */
export const templateOf = (own) => {
    const point = (p) => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite);
    if (!own || !Object.prototype.hasOwnProperty.call(WAYS, own.kind) || !point(own.position)) {
        return null;
    }
    const ways = WAYS[own.kind];
    const places = own.kind === 'parrot' ? [own.position].concat(Array.isArray(own.perches) ? own.perches.filter(point) : []) : [];
    const perches = places.map(([x, y, z]) => ({at: [x, y + STAND, z], from: null, stand: [x, y, z]}));
    return {name: own.kind, kind: own.kind, coat: own.coat, home: perches.length ? perches[0].at.slice() : own.position.slice(),
        own: true, perches: perches,
        body: {radius: ways.radius}, behaviour: {}, says: Array.isArray(own.says) ? own.says : []};
};
