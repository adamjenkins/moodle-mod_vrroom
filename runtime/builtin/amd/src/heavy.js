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
 * Things too heavy for one (DESIGN-shared-state §7.1, physics.needs: 2 to 4 people). What a pick-up of one does here:
 * alone (not in a live room) it cannot be lifted, unless the student can do group tasks alone; in a live room the first
 * to take it carries it, and anyone else within reach who takes it while it is held helps: their pick-up is a "took" of
 * the piece, which the server counts as a pair of hands. The helper's live state says which piece their hands are on
 * (hc), and the holder's piece moves only while enough helpers within reach have their hands on it; a helper walking off
 * makes the holder put it down (multi-holder carry, heavyHold()). The server accepts the
 * carry only when enough people took it since its last carry (evaluator.php heavy_enough()).
 *
 * @module     vrroomruntime_builtin/heavy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number} Most people a thing may need (scene_validator MAX_NEEDS). */
export const MAX_NEEDS = 4;

/** @var {number} How near (m) a helper must be to the thing to help: a person within the room's move reach. */
export const HELP_REACH = 4;

/**
 * How many people a thing takes to carry (physics.needs, 2 to MAX_NEEDS), or 1.
 *
 * @param {Object} thing a prop or interactable
 * @returns {number}
 */
export const needsOf = (thing) => {
    const needs = thing && thing.physics ? thing.physics.needs : undefined;
    return Number.isInteger(needs) && needs >= 2 && needs <= MAX_NEEDS ? needs : 1;
};

/**
 * What a pick-up of a thing does.
 *
 * @param {Object} o {needs: needsOf(), live: in a live room, groupalone: can do group tasks alone, holder: who holds it
 *     now ('' nobody, 'me', else a peer id), distance: from this visitor to it, in metres}
 * @returns {string} 'take' (picked up as usual), 'alone' (too heavy to lift alone), 'help' (a pair of hands on what
 *     someone else carries) or 'far' (held by someone else, and too far to help)
 */
export const pickUp = (o) => {
    if (!(o.needs > 1)) {
        return 'take';
    }
    if (!o.live) {
        return o.groupalone ? 'take' : 'alone';
    }
    if (!o.holder || o.holder === 'me') {
        return 'take';
    }
    return o.distance <= HELP_REACH ? 'help' : 'far';
};

/**
 * How far (m, on the floor) one is from a thing: feet [x, y, z] to the thing [x, y, z].
 *
 * @param {number[]} feet
 * @param {number[]} at
 * @returns {number}
 */
export const helpDistance = (feet, at) => Math.hypot(feet[0] - at[0], feet[2] - at[2]);

/**
 * How many others have their hands on a thing now: in the live room, helping with that piece (their live state's hc),
 * and within HELP_REACH of it.
 *
 * @param {Map} helping peer id → the piece they help to carry ('' or none for nothing)
 * @param {string} key the piece
 * @param {number[]} at where the piece is (world [x, y, z])
 * @param {Function} feetOf peer id → their feet (world [x, y, z]) in this room, or null
 * @returns {number}
 */
export const helpersNear = (helping, key, at, feetOf) => {
    let count = 0;
    helping.forEach((piece, peerid) => {
        const feet = piece === key ? feetOf(peerid) : null;
        if (Array.isArray(feet) && helpDistance(feet, at) <= HELP_REACH) {
            count++;
        }
    });
    return count;
};

/**
 * How many others have their hands on a piece, however far from it, while they are in the room (their live state's hc,
 * and their feet known here): a helper just left behind by the holder's jump is still one of them.
 *
 * @param {Map} helping peer id → the piece they help to carry ('' or none for nothing)
 * @param {string} key the piece
 * @param {Function} feetOf peer id → their feet (world [x, y, z]) in this room, or null
 * @returns {number}
 */
export const helpersOn = (helping, key, feetOf) => {
    let count = 0;
    helping.forEach((piece, peerid) => {
        if (piece === key && Array.isArray(feetOf(peerid))) {
            count++;
        }
    });
    return count;
};

/**
 * @var {number} How long (ms) a helper whose hands are on a carried piece may be beyond HELP_REACH of it before the holder
 *     puts it down: the holder's jump (a headset's teleport) leaves them behind until their own jump or walk catches up
 *     (helperMove: a walk of up to HELPER_WALK_MOST, then a jump).
 */
export const HELPER_CATCHUP = 4000;

/**
 * Whether a heavy thing the holder took moves this frame (multi-holder carry, stage 4): only while enough others have
 * their hands on it (needs - 1 helpers). Until they have, it waits where it is, held; once it has moved, a helper too
 * few (walked off beyond reach, let go, left) makes the holder put it down.
 *
 * Once it has moved, a helper whose hands are still on it but who is beyond reach (the holder's jump left them behind) has
 * HELPER_CATCHUP to catch up, and it stays in the holder's hands meanwhile; a helper who lets go is gone at once.
 *
 * @param {Object|undefined} was what the last call gave for this piece (undefined on the first frame)
 * @param {number} needs needsOf() the thing
 * @param {number} helpers helpersNear() the piece now
 * @param {Object} [o] {on: helpersOn() the piece now (hands on it, however far; default helpers), now: ms}
 * @returns {Object} {move: it follows the holder this frame, drop: put it down now, moving: it has moved since taken,
 *     more: how many more hands it needs (0 when enough); while helpers catch up also behind: since when (ms)}
 */
export const heavyHold = (was, needs, helpers, o = {}) => {
    const more = Math.max(0, needs - 1 - helpers);
    const moving = !!(was && was.moving);
    if (more === 0) {
        return {move: true, drop: false, moving: true, more: 0};
    }
    const on = Number.isFinite(Number(o.on)) ? Number(o.on) : helpers;
    const now = Number(o.now) || 0;
    if (moving && on >= needs - 1) {
        const behind = was.behind || now;
        if (now - behind < HELPER_CATCHUP) {
            return {move: true, drop: false, moving: true, more: more, behind: behind};
        }
    }
    return {move: false, drop: moving, moving: moving, more: more};
};

/**
 * Whether a helper's hands stay on a piece: someone else still holds it, and the helper is still within reach, or the
 * piece is being carried (the helper is moved to their end after it, so a holder's jump does not take it out of their
 * hands; their own way off while it is carried is to let go).
 *
 * @param {Object} o {holder: who holds the piece now ('' nobody, 'me', else a peer id), distance: from the helper to it, in
 *     metres, on the floor, carried: it moved since the last look}
 * @returns {boolean}
 */
export const stillHelping = (o) => !!o.holder && o.holder !== 'me' && (o.distance <= HELP_REACH || !!o.carried);

/** @var {number} Where the end grips sit: this share of the half length out from the middle of the long side. */
export const GRIP_INSET = 0.85;

/** @var {number} How far (m, on the floor) beyond their grip a helper stands: their body at their end. */
export const HELPER_BEYOND = 0.25;

/**
 * @var {Object} Where the holder's hands hold their grip of a shared piece: ahead of the eye and below it (m). Low, arms
 * nearly straight, as a heavy log is carried (the Overseer, 2026-12-15): about 0.95 m up for someone standing (eye
 * 1.6 m), agreed with VR Avatar, whose hands go to the grip.
 */
export const HOLD_HANDS = Object.freeze({ahead: 0.3, below: 0.65});

/** @var {number} The gap (m) kept between a carried piece's end and the front of a carrier's chest or belly. */
export const CARRY_CLEAR = 0.05;

/**
 * @var {number} The farthest (m, level) a carrier's hands reach ahead of the eye holding a grip at hip height: measured by
 * VR Avatar on every body (2026-12-15: exact to 0.40, short of it beyond).
 */
export const HANDS_MOST = 0.4;

/**
 * @var {number} The deepest front of a chest or belly ahead of the head (torsoFront(): a broad body in a hanbok, 0.305 m);
 * tests/js/heavy_belly.test.mjs fails if a body or costume ever reaches farther.
 */
export const FRONT_MOST = 0.31;

/**
 * @var {number} The most of a piece (m) past an end grip, for every carrier alike (so every page agrees where the grips
 * are): with the hands at most HANDS_MOST ahead, the end stays CARRY_CLEAR in front of the deepest body.
 */
export const PAST_GRIP_MOST = HANDS_MOST - FRONT_MOST - CARRY_CLEAR;

/**
 * How far a piece several carry reaches past an end grip, along its long side (m): the part between a carrier's hands and
 * their body. (1 - GRIP_INSET) of its half length, at most PAST_GRIP_MOST (a long log's grips are near its ends).
 *
 * @param {Object} box {min, max} the piece's box in its own frame
 * @returns {number}
 */
export const pastGrip = (box) => {
    const size = [0, 1, 2].map((k) => box.max[k] - box.min[k]);
    return Math.min((1 - GRIP_INSET) * Math.max(...size) / 2, PAST_GRIP_MOST);
};

/**
 * How far ahead of the eye (m, level) the holder's hands go: HOLD_HANDS.ahead, or farther so the piece's near end is
 * CARRY_CLEAR in front of their chest or belly (pose audit 2026-12-15, item 4: a 1.7 m log's near end went into a broad
 * belly; agreed with VR Avatar, whose torsoFront() says where the body's front is).
 *
 * @param {number} front how far the front of their chest or belly is ahead of the head's middle line (torsoFront(), m)
 * @param {Object} box {min, max} the piece's box in its own frame
 * @returns {number}
 */
export const handsAhead = (front, box) => Math.min(HANDS_MOST,
    Math.max(HOLD_HANDS.ahead, (Number(front) || 0) + pastGrip(box) + CARRY_CLEAR));

/**
 * The grip points of a piece several carry, along its longest side: two ends for two people, the ends and the middle
 * for three, the ends and two between for four. Each is in the piece's own frame (its box, physics.js: metres from the
 * object's origin, scale included; turned by the object's world quaternion, not scaled again), with the side's
 * direction (a unit vector the hands close along).
 *
 * @param {Object} box {min: [x, y, z], max: [x, y, z]} (the body's box)
 * @param {number} needs needsOf() the piece (2 to MAX_NEEDS)
 * @returns {Object[]} [{at: [x, y, z], along: [x, y, z]}], the first at the -along end
 */
export const gripsOf = (box, needs) => {
    const size = [0, 1, 2].map((k) => box.max[k] - box.min[k]);
    const k = size.indexOf(Math.max(...size));
    const middle = [0, 1, 2].map((i) => (box.min[i] + box.max[i]) / 2);
    const along = [0, 0, 0];
    along[k] = 1;
    const reach = size[k] / 2 - pastGrip(box);
    const n = Math.max(2, Math.min(MAX_NEEDS, Number(needs) || 2));
    return Array.from({length: n}, (_, i) => {
        const at = middle.slice();
        at[k] += reach * (-1 + 2 * i / (n - 1));
        return {at: at, along: along.slice()};
    });
};

/**
 * Where a piece several carry goes while its holder carries it: level, out from their hands, the holder's grip at their
 * hands and the rest of it ahead of them.
 *
 * @param {Object} THREE three.js namespace
 * @param {Object} o {box: {min, max} the piece's box in its own frame, needs, hands: THREE.Vector3 the holder's hands
 *     (world), ahead: THREE.Vector3 their level look direction (unit), grips: the world grips now ([x, y, z] each, as
 *     gripsOf() turned and moved with the piece), holderAt: the holder's eye (world [x, y, z]), grip: the holder's grip
 *     index kept from the carry's start (else the one nearest them now)}
 * @returns {Object} {position: THREE.Vector3, quaternion: THREE.Quaternion, grip: the holder's grip index}
 */
export const holdPose = (THREE, o) => {
    const grips = gripsOf(o.box, o.needs);
    // The grip nearest the holder as the piece lies (the one they were told they hold): never the first by its order,
    // which turned the piece round when that was the far one and left both pairs of hands on the wrong ends (carry7).
    // Kept for the whole carry once chosen: chosen afresh each frame, a holder who stepped past the middle turned the
    // log round their hands.
    let index = Number.isInteger(o.grip) && o.grip >= 0 && o.grip < grips.length ? o.grip : 0;
    if (!Number.isInteger(o.grip) && Array.isArray(o.grips) && o.grips.length === grips.length && Array.isArray(o.holderAt)) {
        index = assignGrips(o.grips, o.holderAt, []).holder;
    }
    const grip = grips[index];
    const middle = [0, 1, 2].map((i) => (o.box.min[i] + o.box.max[i]) / 2);
    const out = new THREE.Vector3(...middle).sub(new THREE.Vector3(...grip.at));
    if (out.lengthSq() < 1e-9) {
        out.set(...grip.along);
    }
    const quaternion = new THREE.Quaternion().setFromUnitVectors(out.normalize(), o.ahead.clone().normalize());
    const position = o.hands.clone().sub(new THREE.Vector3(...grip.at).applyQuaternion(quaternion));
    return {position: position, quaternion: quaternion, grip: index};
};

/**
 * Who takes which grip: the holder the one nearest them, the helpers (by peer id, so every page agrees) the others,
 * the farthest from the holder's first.
 *
 * @param {number[][]} grips the grips' world points [x, y, z]
 * @param {number[]} holderAt the holder's feet (world [x, y, z])
 * @param {string[]} helpers the helpers' peer ids
 * @returns {Object} {holder: grip index, helpers: Map peer id → grip index} (a helper beyond the grips gets none)
 */
export const assignGrips = (grips, holderAt, helpers) => {
    const holder = grips.reduce((best, g, i) => (helpDistance(holderAt, g) < helpDistance(holderAt, grips[best]) ? i : best), 0);
    const rest = grips.map((g, i) => i).filter((i) => i !== holder)
        .sort((a, b) => helpDistance(grips[holder], grips[b]) - helpDistance(grips[holder], grips[a]));
    const out = new Map();
    helpers.slice().sort().forEach((peerid, i) => {
        if (i < rest.length) {
            out.set(peerid, rest[i]);
        }
    });
    return {holder: holder, helpers: out};
};

/**
 * Where a helper stands while helping: on the floor just beyond their grip, away from the holder's, facing the holder.
 *
 * @param {number[]} grip their grip (world [x, y, z])
 * @param {number[]} holderGrip the holder's grip (world [x, y, z])
 * @param {number} [front] how far the front of the helper's chest or belly is ahead of their head's middle line
 *     (torsoFront(), m): with box, far enough back that the piece's end is CARRY_CLEAR in front of it
 * @param {Object} [box] {min, max} the piece's box in its own frame
 * @returns {Object} {at: [x, z] the feet's floor point, face: [x, y, z] the point to face}
 */
export const helperSpot = (grip, holderGrip, front = 0, box = null) => {
    const dx = grip[0] - holderGrip[0];
    const dz = grip[2] - holderGrip[2];
    const len = Math.hypot(dx, dz) || 1;
    const beyond = box ? Math.min(HANDS_MOST, Math.max(HELPER_BEYOND, (Number(front) || 0) + pastGrip(box) + CARRY_CLEAR))
        : HELPER_BEYOND;
    return {at: [grip[0] + dx / len * beyond, grip[2] + dz / len * beyond], face: holderGrip.slice()};
};

/**
 * A helper's spot they can stand on: helperSpot() as it is when free floor, else the free floor point within their arms'
 * reach of their grip (HANDS_MOST) nearest to it, never towards the holder past their grip; the spot as it is when there
 * is none (the walk then gets as near as it can). The log lifted off the woodpile lies along it, and its far end's spot
 * was over the pile: the helper stood 0.45-0.69 m from her grip (belly frame walks, 2026-12-15, cm 1321).
 *
 * @param {Object} spot helperSpot()'s {at: [x, z], face}
 * @param {number[]} grip the helper's grip (world [x, y, z])
 * @param {number[]} holderGrip the holder's grip (world [x, y, z])
 * @param {Function} free ([x, z]) => whether a walker can stand there (the navigation grid's freeAt)
 * @returns {Object} {at, face}
 */
export const standableSpot = (spot, grip, holderGrip, free) => {
    if (typeof free !== 'function' || free(spot.at)) {
        return spot;
    }
    const dx = grip[0] - holderGrip[0];
    const dz = grip[2] - holderGrip[2];
    const len = Math.hypot(dx, dz) || 1;
    let best = null;
    let bestd = Infinity;
    for (let r = 0.05; r <= HANDS_MOST + 1e-9; r += 0.05) {
        for (let i = 0; i < 32; i++) {
            const a = i / 32 * 2 * Math.PI;
            const at = [grip[0] + Math.cos(a) * r, grip[2] + Math.sin(a) * r];
            // Not between the grips: towards the holder, past their own grip.
            if (((at[0] - grip[0]) * dx + (at[1] - grip[2]) * dz) / len < -1e-9) {
                continue;
            }
            const d = Math.hypot(at[0] - spot.at[0], at[1] - spot.at[1]);
            if (d < bestd && free(at)) {
                best = at;
                bestd = d;
            }
        }
    }
    return best ? {at: best, face: spot.face} : spot;
};

/** @var {Object} How far (m) a helper may be from their spot before they are moved there: on screen, in a headset. */
export const HELPER_SLACK = Object.freeze({screen: 0.15, xr: 0.5});

/** @var {number} How long (ms) a helper's walk to their end may take before they are put there (a way round blocked). */
export const HELPER_WALK_MOST = 3000;

/**
 * How a helper is moved to their end (their own camera moves without their input): on a screen a short walk there
 * (the walk shows to the others), or a jump when far behind or when the walk has not got there in HELPER_WALK_MOST (the
 * end over the woodpile the log came from: the walk went round it for 12 s); in a headset always the room's comfort jump
 * (a short fade), never a smooth move (motion sickness), and only once they are HELPER_SLACK.xr off.
 *
 * @param {number} off how far (m, on the floor) they are from their spot
 * @param {boolean} xr in a headset
 * @param {number} [walking] how long (ms) they have been walked towards it without getting there (0 for not)
 * @returns {string} 'stay', 'walk' or 'jump'
 */
export const helperMove = (off, xr, walking = 0) => {
    if (xr) {
        return off > HELPER_SLACK.xr ? 'jump' : 'stay';
    }
    if (off <= HELPER_SLACK.screen) {
        return 'stay';
    }
    return off > 2.5 || walking > HELPER_WALK_MOST ? 'jump' : 'walk';
};

/**
 * What a take that lost to someone else's comes to (two grabbed the same piece at once; the live room's holder rule
 * chose the other): for a piece several carry, while still within reach in a live room, a helping hand at the other grip;
 * else it is simply theirs ("someone has it").
 *
 * @param {Object} o {needs: needsOf(), live: in a live room, holder: the peer id that has it ('' nobody), distance: from
 *     this visitor to it, in metres, on the floor}
 * @returns {string} 'help' or 'lost'
 */
export const afterLostTake = (o) => (o.needs > 1 && o.live && !!o.holder && o.holder !== 'me'
    && o.distance <= HELP_REACH ? 'help' : 'lost');
