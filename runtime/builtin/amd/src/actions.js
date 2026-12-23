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
 * The library of actions: everything a character or a visitor's avatar can be asked to do by name, in one place. A
 * conversation line, a remark, a character brain, a house rule, a cut scene, the room editor and the Dance menu all read
 * their lists, timings and needs here (the owner, 2026-12-22: "building this in as, an action, sort of like the dance,
 * sort of like the pointing"). How each one moves is in live/avatarmotion-lazy. How to add one: dev-docs
 * mavr/moodle-mod_vrroom/HOWTO-add-an-action.md.
 *
 * Four kinds: a gesture (what someone does while speaking), a move (a dance or flourish of the whole body), an act (what
 * one person does to another in a scene) and a walk (a character goes somewhere: a line that points asks for it with
 * lead: true, so a site without it still points; cut scenes and avatars do not know it).
 *
 * @module     vrroomruntime_builtin/actions
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/**
 * Pointing something out to a listener (a point with options.listener), step by step (ms): the arm goes out and the head
 * and eyes go to the target with it (out), a look at the target (look), the head and eyes come slowly back to the
 * listener, the eyes a little ahead (back, lead), the character looks at them, still pointing (hold), and the arm comes
 * down (down; also how long a point takes to end early). The owner, 2026-12-22: "I'd like him to slowly bring his head
 * back to the user, and then a few seconds after that, maybe lower his arm." To make a step longer, change it here.
 */
export const POINT_OUT = Object.freeze({out: 280, look: 1000, back: 1200, hold: 2500, down: 700, lead: 150});

/**
 * The gestures, by id: ms (how long it lasts when made to no one); steps (how long each step lasts when made to a listener,
 * for one that needs a target); needs ('target': something to be made at); head (it moves the head alone, so a raised hand
 * stays up); interrupt: false (nothing takes its place before it is over); keeps: true (the right hand does it with what it
 * holds; any other gesture of that hand puts the thing away meanwhile).
 */
const gestures = {
    wave: {ms: 2000},
    // "Point the way".
    point: {ms: 1800, steps: POINT_OUT, needs: ['target']},
    nod: {ms: 1100, head: true},
    shake: {ms: 1300, head: true},
    shrug: {ms: 1300},
    beckon: {ms: 2000},
    handover: {ms: 1800},
};

/** The built-in gestures and how long each lasts (ms). */
export const GESTURES = Object.freeze(Object.fromEntries(Object.keys(gestures).map((id) => [id, gestures[id].ms])));

/**
 * The moves an avatar can play, in the order a menu shows them, how long each lasts (ms) and what it
 * needs: hat (only with a hat on); seated: it can be played seated too (the wave: the arm alone). A move
 * stopped before its end fades out over STOP_MS. The cat (live/creature-lazy) has its own: CAT_MOVES.
 */
export const MOVES = Object.freeze({
    wave: Object.freeze({duration: 2200, seated: true}),
    hattip: Object.freeze({duration: 1800, hat: true}),
    dab: Object.freeze({duration: 3000}),
    horseride: Object.freeze({duration: 4900}),
    macarena: Object.freeze({duration: 7200}),
    letters: Object.freeze({duration: 3600}),
    chicken: Object.freeze({duration: 5400}),
    zombie: Object.freeze({duration: 3000}),
    moonwalk: Object.freeze({duration: 5000}),
    twist: Object.freeze({duration: 3900}),
    runningman: Object.freeze({duration: 3900}),
    charleston: Object.freeze({duration: 3300}),
    cancan: Object.freeze({duration: 3500}),
    sprinkler: Object.freeze({duration: 3700}),
    robot: Object.freeze({duration: 3300}),
    disco: Object.freeze({duration: 2800}),
    shuffle: Object.freeze({duration: 2700}),
    spin: Object.freeze({duration: 2400}),
    jump: Object.freeze({duration: 1900}),
});

/**
 * The actions an avatar can play (the avatar builder's act(); avatarmotion ACTIONS): how long each takes (ms); hold: it
 * stays at its last frame until it is ended (armhold holds a person's arm; fall and stumble stay sitting on the floor;
 * heldwalk is held by the arms); after: it plays only from one of those actions' held frame (standup only after a fall
 * or a stumble); beside: how far to each side of the person held a guard walks (m, heldwalk); contact: when a shove
 * starts moving the person shoved (ms: start their stumble then); travel, lurch: the scene moves a stumbling person this
 * far forwards (m) over this long (ms, actionTravel()), and the fall follows where they stop.
 */
export const ACTS = Object.freeze({
    armhold: Object.freeze({duration: 300, hold: true}),
    push: Object.freeze({duration: 900}),
    fall: Object.freeze({duration: 1300, hold: true}),
    standup: Object.freeze({duration: 1600, after: Object.freeze(['fall', 'stumble'])}),
    heldwalk: Object.freeze({duration: 300, hold: true, beside: 0.5}),
    shove: Object.freeze({duration: 1100, contact: 300}),
    stumble: Object.freeze({duration: 2000, hold: true, travel: 1.0, lurch: 850}),
});

/**
 * The walks: "Lead the way" (lead.js) takes the one spoken to to the place the line points at. says: the gesture made with
 * the line. A character that cannot (no way there on foot, seated, kept in place by its author) makes the line's own gesture.
 */
const walks = {
    lead: Object.freeze({needs: Object.freeze(['target']), says: 'beckon'}),
};

/** The library: kind => Map(id => entry). */
const library = {
    gesture: new Map(Object.entries(gestures)),
    move: new Map(Object.entries(MOVES)),
    act: new Map(Object.entries(ACTS)),
    walk: new Map(Object.entries(walks)),
};

/**
 * Add a gesture to the library: every place that plays, offers or checks gestures knows it from then on.
 *
 * @param {string} id Its name in the room's data: a-z and 0-9, from a letter, at most 12 characters.
 * @param {Object} entry As the gestures above, with motion(frame, elapsed, options): sets the frame's hands and head at full
 *     weight (avatarmotion gestureFrame()). Its options say holding: whether the right hand has something in it;
 *     flat (0..1) of the frame's right hand lays that under the palm, level, on a table (a cloth; other things are put away).
 * @returns {Function} Takes it out again.
 */
export const register = (id, entry) => {
    const steps = entry.steps ? ['out', 'look', 'back', 'hold', 'down', 'lead'].every((k) => entry.steps[k] >= 0) : true;
    if (!/^[a-z][a-z0-9]{0,11}$/.test(id) || library.gesture.has(id) || !(entry.ms > 0) || !steps) {
        throw new Error('Not an action: ' + id);
    }
    library.gesture.set(id, Object.freeze(Object.assign({}, entry)));
    return () => library.gesture.delete(id);
};

/**
 * An action of the library.
 *
 * @param {string} kind gesture, move, act or walk.
 * @param {string} id
 * @returns {Object|null} Its entry, or null: the library has none by that name.
 */
export const entryOf = (kind, id) => library[kind].get(id) || null;

/**
 * The names of a kind's actions, in the order a list shows them; not those that no list offers (listed: false).
 *
 * @param {string} kind gesture, move, act or walk.
 * @returns {string[]}
 */
export const idsOf = (kind) => Array.from(library[kind].keys()).filter((id) => library[kind].get(id).listed !== false);

/**
 * Whether a gesture is made at something (a point).
 *
 * @param {string} id
 * @returns {boolean}
 */
export const needsTarget = (id) => ((entryOf('gesture', id) || {}).needs || []).includes('target');

/**
 * How long a gesture lasts.
 *
 * @param {string} id
 * @param {Object} options {listener: whether it is made to someone}
 * @returns {number} ms; 0 for an unknown name.
 */
export const lengthOf = (id, options = {}) => {
    const entry = entryOf('gesture', id);
    if (!entry) {
        return 0;
    }
    const s = entry.steps;
    return s && options.listener ? s.out + s.look + s.back + s.hold + s.down : entry.ms;
};
