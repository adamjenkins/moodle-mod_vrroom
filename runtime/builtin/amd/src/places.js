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
 * The places of a room a character can direct someone to, worked out from the room itself (dev-docs
 * DESIGN-directions-2026-12-22): its doors, named by the room they lead to, its named zones, people and things, each with
 * words for where it is from the visitor; and the "Where is...?" choice of a scripted conversation. Pure functions.
 *
 * The owner, 2026-12-22: "Providing directions is one thing that the NPCs can do ... he says, okay, where is the such and
 * such? Then they can point to it. And so this should perhaps be built into the rooms themselves as a default function".
 *
 * @module     vrroomruntime_builtin/places
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {GUIDE_KEYS} from 'vrroomruntime_builtin/guide';

/** @var {Object} The most places: in the list, offered in a scripted conversation; the longest name and words (characters). */
export const LIMITS = Object.freeze({places: 40, offered: 6, name: 60, words: 120});

/** @var {number} Nearer than this (m) to the visitor a place is close by. */
const CLOSE = 6;

/** @var {number} Further than this (m) from the visitor a place is a bit further on. */
const FAR = 15;

/** @var {number} A place this near (m) another is next to it. */
const BESIDE = 7;

/** @var {number} How high (m) a thing or a person reaches above its own position, for which floor it is on. */
const TALL = 1.6;

/** @var {number} A place that starts higher than this (m) above the visitor's feet is on a floor above. */
const ABOVE = 2.4;

/** @var {string[]} The strings the words are made of (vrroomruntime_builtin), each a whole phrase. */
export const WORD_KEYS = Object.freeze(['placeahead', 'placebehind', 'placeleft', 'placeright', 'placeaheadclose',
    'placebehindclose', 'placeleftclose', 'placerightclose', 'placeaheadfar', 'placebehindfar', 'placeleftfar', 'placerightfar']);

const listOf = (value) => (Array.isArray(value) ? value.filter((v) => v && typeof v === 'object') : []);
const isPoint = (p) => Array.isArray(p) && p.length === 3 && p.every((v) => Number.isFinite(Number(v)));
const cut = (text, most) => Array.from(String(text || '').replace(/\s+/g, ' ').trim()).slice(0, most).join('').trim();
const sameName = (name) => cut(name, LIMITS.name).toLocaleLowerCase();
const apart = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);

/**
 * The things unfinished find-it tasks are about: a character that pointed at one would give the answer away. The server
 * leaves out the same ones (\mod_vrroom\local\character\host::place_ids()).
 *
 * @param {Object} graph The activity's graph.
 * @param {Function} done done(objectiveid): whether the student has completed it.
 * @returns {Set<string>} Ids.
 */
export const findTargets = (graph, done) => {
    const ids = new Set();
    listOf(graph && graph.objectives).filter((o) => !done(String(o.id))).forEach((o) => {
        if (o.type === 'interact') {
            ids.add(String(o.target));
        } else if (o.type === 'collect') {
            (Array.isArray(o.targets) ? o.targets : []).forEach((id) => ids.add(String(id)));
        }
    });
    return ids;
};

/**
 * The rooms the doors of the rooms lead to: a zone whose rule takes whoever enters it to a start point of another room.
 *
 * @param {Object} graph The activity's graph.
 * @param {Object[]} scenes The activity's rooms.
 * @returns {Map<string, Object>} zone id => the room it leads to
 */
export const doorsOf = (graph, scenes) => {
    const rooms = new Map();
    listOf(scenes).forEach((scene) => listOf(scene.spawn).forEach((s) => rooms.set(String(s.id), scene)));
    const doors = new Map();
    listOf(graph && graph.rules).forEach((rule) => {
        const on = rule.on || {};
        const go = listOf(rule.actions).find((a) => a.do === 'teleport' && !a.character && rooms.has(String(a.target)));
        if (on.on === 'event' && on.verb === 'entered' && on.type === 'zone' && go) {
            doors.set(String(on.id), rooms.get(String(go.target)));
        }
    });
    return doors;
};

/**
 * Every place of a room by its kind, before anything is left out: {id, name, target, rank, low, high (m, the heights it
 * takes up), landmark (whether another may be told to be next to it)}.
 *
 * @param {Object} about As placesOf().
 * @returns {Object[]}
 */
const candidates = (about) => {
    const {scene, scenes, graph, people} = about;
    const doors = doorsOf(graph, scenes);
    const tasks = new Set(listOf(graph && graph.objectives).map((o) => sameName(o.title)));
    // The zones a task or a rule waits on, and those someone stands in: named for that ("Outside room 104"), so nothing is
    // told to be next to one.
    const waited = new Set(listOf(graph && graph.objectives).flatMap((o) => [o.zone, o.into])
        .concat(listOf(graph && graph.rules).map((r) => r.on || {}).flatMap((on) => [on.zone, on.type === 'zone' ? on.id : null]))
        .filter((id) => id !== undefined && id !== null).map(String));
    const stands = (z) => listOf(people).some((q) => isPoint(q.at) && [0, 2].every((axis) =>
        Math.abs(q.at[axis] - z.center[axis]) <= ((Array.isArray(z.size) && Number(z.size[axis])) || 0) / 2));
    const elsewhere = (room) => (room && String(room.id) !== String(scene.id) ? String(room.name || '') : '');
    const things = listOf(scene.interactables).filter((t) => isPoint(t.position)).map((t) => {
        const portal = t.kind === 'portal';
        const to = portal ? listOf(scenes).find((s) => String(s.id) === String((t.target || {}).scene)) : null;
        return {id: String(t.id), name: elsewhere(to) || t.name, target: t.position.map(Number), rank: portal ? 0 : 3,
            landmark: true, low: Number(t.position[1]), high: Number(t.position[1]) + TALL,
            size: null, floor: Number(t.position[1])};
    });
    const zones = listOf(scene.zones).filter((z) => isPoint(z.center)).map((z) => {
        const to = elsewhere(doors.get(String(z.id)));
        const tall = (Array.isArray(z.size) && Number(z.size[1])) || ABOVE;
        // A task's zone may carry the task's own words ("Go into the café and up to the counter"): no name of a place.
        return {id: String(z.id), name: to || (tasks.has(sameName(z.name)) ? '' : z.name), target: z.center.map(Number),
            rank: to ? 0 : 1, landmark: !!to || !(waited.has(String(z.id)) || stands(z)),
            low: Number(z.center[1]) - tall / 2, high: Number(z.center[1]) + tall / 2,
            size: Array.isArray(z.size) ? z.size.map(Number) : null, floor: Number(z.center[1]) - tall / 2};
    });
    const others = listOf(people).filter((q) => isPoint(q.at)).map((q) => ({id: String(q.id), name: q.name,
        target: [Number(q.at[0]), Number(q.at[1]) + 1.4, Number(q.at[2])], rank: 2,
        low: Number(q.at[1]), high: Number(q.at[1]) + TALL, size: null, floor: Number(q.at[1])}));
    return things.concat(zones, others);
};

/**
 * Where a place is from a visitor who faces the character that tells them: ahead, behind, left or right of them, close by
 * or not, up or down the stairs, and next to another place when one stands beside it on the same floor. The words of the
 * visitor's side stay true as the character turns.
 *
 * @param {Object} place {id, target, low, high}.
 * @param {Object[]} places The places that may be named (never one left out: its name would give it away).
 * @param {number[]} at The character's feet.
 * @param {number[]} visitor The visitor's feet.
 * @param {Object} words The strings by key (WORD_KEYS, placeup and placedown with {where}, placenextto with
 *     {where} and {place}).
 * @returns {string}
 */
export const wordsFor = (place, places, at, visitor, words) => {
    const bearing = (from, to) => Math.atan2(to[0] - from[0], to[2] - from[2]) * 180 / Math.PI;
    // Positive: to the visitor's left.
    const round = ((((bearing(visitor, place.target) - bearing(visitor, at)) % 360) + 540) % 360) - 180;
    let side = round > 0 ? 'left' : 'right';
    if (Math.abs(round) <= 35) {
        side = 'ahead';
    } else if (Math.abs(round) >= 145) {
        side = 'behind';
    }
    const distance = apart(visitor, place.target);
    let how = distance < CLOSE ? 'close' : '';
    if (distance > FAR) {
        how = 'far';
    }
    let where = String(words['place' + side + how] || '');
    // Which floor: by the heights the place takes up, as a zone's box may dip under its own floor.
    if (place.low > visitor[1] + ABOVE) {
        where = String(words.placeup || '{where}').replace('{where}', () => where);
    } else if (place.high < visitor[1] + 0.3) {
        where = String(words.placedown || '{where}').replace('{where}', () => where);
    }
    // A door, a thing or a zone that is a place of its own (candidates()), on the same floor.
    const samefloor = (o) => o.low < place.high && place.low < o.high;
    const beside = places.filter((o) => o.id !== place.id && o.landmark && samefloor(o)
        && apart(o.target, place.target) <= BESIDE)
        .sort((a, b) => apart(a.target, place.target) - apart(b.target, place.target))[0];
    if (!beside || !words.placenextto) {
        return cut(where, LIMITS.words);
    }
    const all = String(words.placenextto).replace('{where}', () => where).replace('{place}', () => beside.name);
    return cut(all.length <= LIMITS.words ? all : where, LIMITS.words);
};

/**
 * The places of a room a character can direct a visitor to, the most useful first: doors, named zones, people, things;
 * the nearest of each first. Left out: the character itself, what is hidden, locked or taken, the targets of unfinished
 * find-it tasks, the zones of house rules (named for the rule, not the place) unless the scene names them, and what the
 * scene leaves out (scene.places: [{id, hide: true} or {id, name}]). A name is listed once.
 *
 * @param {Object} about {scene, scenes, graph, people ([{id, name, at}], the room's characters now), self (the
 *     character's id), at (its feet), visitor (the visitor's feet), words (as wordsFor()), done(objectiveid),
 *     gone(id) (hidden, locked or taken)}
 * @returns {Object[]} [{id, name, target: [x, y, z], size (a zone's, else null), floor (m, under it), words}]
 */
export const placesOf = (about) => {
    const own = new Map(listOf(about.scene.places).map((p) => [String(p.id), p]));
    const secret = findTargets(about.graph, about.done);
    const ruled = new Set(listOf(about.scene.houserules).map((r) => String(r.zone)));
    const names = new Set();
    const places = candidates(about).map((place) => {
        const set = own.get(place.id) || {};
        const name = set.hide === true ? '' : set.name || (ruled.has(place.id) ? '' : place.name);
        return Object.assign(place, {name: cut(name, LIMITS.name)});
    }).filter((place) => place.name && place.id !== String(about.self) && !(secret.has(place.id) && place.rank !== 2)
        && !about.gone(place.id))
        .sort((a, b) => a.rank - b.rank || apart(a.target, about.at) - apart(b.target, about.at))
        .filter((place) => !names.has(sameName(place.name)) && !!names.add(sameName(place.name)))
        .slice(0, LIMITS.places);
    return places.map((place) => ({id: place.id, name: place.name, target: place.target,
        size: place.size, floor: place.floor, words: wordsFor(place, places, about.at, about.visitor, about.words)}));
};

/**
 * One place of a room by its id, whatever anyone may be told of it: for the browser that walks a character to where someone
 * else asked to go. What may be offered is theirs to know (placesOf(), by their own tasks), not this visitor's.
 *
 * @param {Object} about {scene, scenes, graph, people}
 * @param {string} id
 * @returns {Object|null} {id, name, target, size, floor}
 */
export const placeOfId = (about, id) => {
    const place = candidates(about).find((one) => one.id === String(id));
    return place ? {id: place.id, name: String(place.name || ''), target: place.target, size: place.size,
        floor: place.floor} : null;
};

/**
 * The names of everything in a room that can be pointed at, for the room editor: as placesOf() names them, with nothing
 * left out but what has no name.
 *
 * @param {Object} scene The room.
 * @param {Object[]} scenes The activity's rooms.
 * @param {Object} graph The activity's graph.
 * @returns {Object[]} [{id, name}], doors first
 */
export const nameablePlaces = (scene, scenes, graph) => {
    const own = new Map(listOf(scene.places).map((p) => [String(p.id), p]));
    const people = listOf(scene.characters).map((c) => ({id: String(c.id), name: c.name, at: (c.place || {}).position}));
    return candidates({scene: scene, scenes: scenes, graph: graph, people: people})
        .map((place) => ({id: place.id, rank: place.rank, name: cut((own.get(place.id) || {}).name || place.name, LIMITS.name)}))
        .filter((place) => place.name).sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name))
        .map(({id, name}) => ({id: id, name: name}));
};

/**
 * What the student's own state says of the places, for placesOf(): the tasks done, and what is hidden, locked or taken.
 *
 * @param {Object} session The session (session.js).
 * @param {Object} config The launch config ({scenes, graph}).
 * @param {string[]} [taken] The pieces used up or in hand ("log", "log#2").
 * @returns {Object} {scenes, graph, done, open (the task can be done now and shows), gone}
 */
export const guidanceOf = (session, config, taken = []) => {
    const state = session.getState();
    const away = new Set(taken.map((piece) => String(piece).replace(/#[0-9]+$/, '')));
    return {scenes: config.scenes, graph: config.graph,
        done: (id) => !!state.byid[id] && state.byid[id].status === 'completed',
        open: (id) => !!state.byid[id] && state.byid[id].status === 'available' && !state.hidden.has(id),
        gone: (id) => state.hidden.has(id) || away.has(id) || session.isZoneLocked(id) || session.isObjectLocked(id)};
};

/**
 * The words places are told with, in the visitor's language.
 *
 * @param {Function} getStrings core/str's get_strings.
 * @returns {Promise<Object>} By key.
 */
export const loadWords = (getStrings) => {
    const keys = WORD_KEYS.concat('placenextto', 'placeup', 'placedown', 'directions', 'directionsask', 'directionsnone',
        'directionsanswer', 'directionstake', 'directionsway', GUIDE_KEYS);
    return getStrings(keys.map((key) => ({key: key, component: 'vrroomruntime_builtin',
        param: {name: '{name}', words: '{words}', where: '{where}', place: '{place}', title: '{title}'}})))
        .then((texts) => Object.fromEntries(keys.map((key, i) => [key, texts[i]])));
};

/** @var {RegExp} A character of Japanese, Chinese or Korean writing, whose names may be one character long. */
const EAST = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
/** @var {string} What may follow a Korean name within its word (particles: "역에서", at the station). */
const PARTICLES = '에은는이가을를으로까의도와과';

/**
 * Whether a line names a place whose name is written in Japanese, Chinese or Korean. Those lines have no spaces to tell
 * words by, so the name counts wherever it stands, but for where it is plainly a part of another word: a katakana name in a
 * longer one (カフェ in カフェテリア), a name of one character in a longer word (駅 in 駅前, 역 in 역사). A line all in Chinese
 * characters shows no word ends: there it counts anywhere.
 *
 * @param {string} line The line, as placeNamed() has it.
 * @param {string} name The name, likewise.
 * @returns {boolean}
 */
const namesEastern = (line, name) => {
    const first = Array.from(name)[0];
    const last = Array.from(name).pop();
    const single = first === name;
    const is = (script, c) => !!c && new RegExp(`\\p{Script_Extensions=${script}}`, 'u').test(c);
    for (let at = line.indexOf(name); at !== -1; at = line.indexOf(name, at + 1)) {
        const before = Array.from(line.slice(0, at)).pop();
        const after = Array.from(line.slice(at + name.length))[0];
        const inkatakana = (is('Katakana', first) && is('Katakana', before)) || (is('Katakana', last) && is('Katakana', after));
        const inkanji = single && is('Han', first) && /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(line)
            && (is('Han', before) || is('Han', after));
        const inhangul = is('Hangul', first) && (is('Hangul', before)
            || (single && is('Hangul', after) && !PARTICLES.includes(after)));
        if (!inkatakana && !inkanji && !inhangul) {
            return true;
        }
    }
    return false;
};

/**
 * The place a line clearly names ("Have you tried the Corner Café?"): the longest name found whole in it, with or without
 * its own "The". A name of three letters or fewer is not looked for, but for one in Japanese, Chinese or Korean.
 *
 * @param {string} text The line.
 * @param {Object[]} places placesOf().
 * @returns {string} The place's id, or ''.
 */
export const placeNamed = (text, places) => {
    const line = ' ' + String(text || '').toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim() + ' ';
    let best = {id: '', length: 0};
    places.forEach((place) => {
        const name = place.name.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/^the /, '');
        const named = EAST.test(name) ? namesEastern(line, name) : name.length > 3 && line.includes(' ' + name + ' ');
        if (name.length > best.length && named) {
            best = {id: place.id, length: name.length};
        }
    });
    return best.id;
};

/**
 * A scripted conversation that also gives directions: under each of its lines one more reply, "Where is...?", lists the
 * places; one picked is answered with where it is and pointed at, with the line's own replies back under it. The
 * conversation beneath never hears of it: no line, ending, task or score of its own is touched.
 *
 * @param {Object} source characters.js scriptedSource().
 * @param {Function} places () => placesOf() now.
 * @param {Object} words {directions ("Where is...?"), directionsask, directionsnone, directionsanswer (with {name} and
 *     {words}), directionstake ("Can you take me there?"), directionsway ("This way.")}
 * @param {Function} [takes] (place id) → whether the character can walk the visitor there now ("Lead the way").
 * @param {Function} [fits] () → whether the reply belongs under the line shown now: a guide has it behind its own answer.
 * @returns {Object} The same {start, choose, refresh}.
 */
export const withDirections = (source, places, words, takes = () => false, fits = () => true) => {
    let line = null;
    let listed = null;
    // The place just told, when the character can take the visitor there.
    let told = '';
    // The replies of its own under the line shown, after the line's.
    let own = [];
    const offer = (turn, said = {}) => {
        line = turn;
        listed = null;
        own = [];
        // A place just told, or one the line itself points at.
        const shown = said.point || (turn && turn.gesture === 'point' && typeof turn.point === 'string' ? turn.point : '');
        told = shown && takes(shown) ? shown : '';
        // One who sets off with the visitor answers nothing more.
        // Nor is "Where is...?" an answer to a question asked (talkquestion.js).
        if (!turn || turn.ending || turn.asks || !fits() || !places().length || (turn.lead && takes(turn.point))) {
            return Object.assign({}, turn, said);
        }
        own = [].concat(told ? words.directionstake : [], words.directions);
        return Object.assign({}, turn, {replies: turn.replies.concat(own)}, said);
    };
    return {
        start: () => offer(source.start()),
        choose: (index) => {
            if (!line) {
                return null;
            }
            if (listed) {
                const picked = listed[index];
                const now = picked ? places().find((p) => p.id === picked.id) : null;
                // An item shown and a gesture made belong to the line when it was said, not to coming back to it.
                const back = {shown: '', gesture: '', point: undefined};
                return offer(line, now ? Object.assign(back, {gesture: 'point', point: now.id,
                    text: String(words.directionsanswer).replace('{name}', () => now.name).replace('{words}', () => now.words)})
                    : back);
            }
            if (index < line.replies.length) {
                return offer(source.choose(index));
            }
            if (told && index === line.replies.length) {
                return {text: words.directionsway, gesture: 'point', point: told, lead: true, ending: '', replies: []};
            }
            listed = places().slice(0, LIMITS.offered);
            return {text: words.directionsask, gesture: '', ending: '',
                replies: listed.map((p) => p.name).concat(words.directionsnone)};
        },
        again: () => offer(source.again()),
        answered: (right) => offer(source.answered(right)),
        at: (id) => offer(source.at(id)),
        refresh: () => {
            const now = line && !line.ending && typeof source.refresh === 'function' ? source.refresh() : null;
            if (!now) {
                return null;
            }
            line = Object.assign({}, line, {shows: undefined}, now);
            // While the places are listed, the line's own replies wait under it for the way back.
            return listed ? null : Object.assign({}, now, {replies: now.replies.concat(own)});
        },
    };
};

/**
 * Everything of a room a character can point at by its id, in the order of the room's own data (the same in every
 * browser): how a point travels to the others in a live room (pointWord()).
 *
 * @param {Object} scene The room.
 * @returns {string[]} Ids of its zones, things and people.
 */
export const pointable = (scene) => ['zones', 'interactables', 'characters'].flatMap((key) => listOf(scene && scene[key])
    .map((v) => String(v.id)));

/**
 * A point as a gesture word for the others in a live room ("point_12"): which thing of the room it is made at.
 *
 * @param {Object} scene The room.
 * @param {string} gesture The action.
 * @param {string|Array} ref What is pointed at: an id, or a position (which has no word of its own: "point"), or nothing.
 * @returns {string}
 */
export const pointWord = (scene, gesture, ref) => {
    const n = typeof ref === 'string' ? pointable(scene).indexOf(ref) : -1;
    return n < 0 ? gesture : gesture + '_' + n;
};

/**
 * What a gesture word from another browser asks for (pointWord()).
 *
 * @param {Object} scene The room.
 * @param {string} word "wave", "point", "point_12".
 * @returns {Object} {gesture, point (an id, only when the word names one)}
 */
export const wordTurn = (scene, word) => {
    const found = /^([a-z][a-z0-9]*)_([0-9]+)$/.exec(word);
    if (!found) {
        return {gesture: word};
    }
    const id = pointable(scene)[Number(found[2])];
    return id === undefined ? {gesture: found[1]} : {gesture: found[1], point: id};
};
