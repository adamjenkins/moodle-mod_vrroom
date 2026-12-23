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
 * Seats in the built-in viewer: chairs, benches and stools a room declares, that a visitor can sit on.
 *
 * A room's manifest may declare seats ({name, position, yaw, approach, trigger?, pitch?}; environment_registry
 * check_seats()). A click or tap on a seat (its trigger node, a point of the room within REACH of the seat, or a
 * ray passing within RAY_REACH of the seat's middle), or Enter while looking at it, walks to its standing point
 * ('approach') and sits: a short ride to seated eye height, turning to face the seat's way (controls.sit()).
 * Looking about stays free; a step, the stick or a click on the floor stands up (controls.standUp()) at the
 * standing point, or the nearest free floor point when someone stands there or it is off the floor, searched
 * outward in rings. A slide, a jump
 * ("Take me there", back to the start) or a room change ends the sitting at once.
 *
 * A seat's number is its place in the manifest's list plus 1 (0: standing); live rooms send it with the pose
 * ('s', "seats1"), and a seat another person sits on is not offered (the avatar layer tells who sits where).
 * In a headset a seat click is a fade jump to the standing point (no seated rig yet).
 *
 * @module     vrroomruntime_builtin/seats
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {get_string as getString} from 'core/str';
import Log from 'core/log';
import {findNode} from 'vrroomruntime_builtin/slides';

/** @var {number} How near (m, in plan) a clicked point of the room must be to a seat with no trigger node. */
const REACH = 0.45;

/**
 * @var {number[]} A seat's box for clicks, in its own frame (m): width, from below the surface to the backrest top
 * [width, bottom, depth, top]; the surface centre is at 0.
 */
const SEAT_BOX = [0.5, -0.45, 0.55, 0.5];

/** @var {number} How far (m) behind the first thing a click's ray meets a seat may still be picked. */
const BEHIND = 1.2;

/** @var {number} How near (m) a click's ray must pass to the middle of a seat without its own node. */
const RAY_REACH = 0.35;

/** @var {number} Height (m) of a seated person's eye above the seat surface. */
export const SEATED_EYE = 0.8;

/** @var {number} How near (m) the walker must be to the standing point to sit (the ride passes through it). */
const NEAR = 1.2;

/**
 * @var {Object} Seated in a headset: a head this far from the seat (m, in plan) stands up, and the head must reach the
 * seat within wait seconds of the jump there (a fade first), else the sitting is let go.
 */
const XR_LEAVE = Object.freeze({far: 0.5, wait: 3});

/** @var {number[]} A rider coming from behind a seat goes round by a point this far ahead of it and to the side (m). */
const ROUND = [0.3, 0.75];

/**
 * @var {number[][]} A seat taken from behind (nothing free in front or beside: frontSpot()) is ridden into round the
 * backrest's end, as one pulls a chair out and sits: by these points (m ahead, m to the side), then onto the seat.
 */
const BACK_ROUND = [[-0.45, 0.34], [0.05, 0.34]];

/** @var {number} How far (m) a person must keep from a standing point for it to be free. */
const CLEAR = 0.5;

/** @var {number} Ring step and farthest ring (m) of the search for a free standing point. */
const RING = [0.25, 3];

/** @var {number[]} Where a table in front of a seat is looked for (m, along the way the seated person faces): first, step, last. */
const TABLE_AHEAD = [0.15, 0.05, 0.6];

/** @var {number[]} How far (m) from the facing line a table is also looked for, either side. */
const TABLE_SIDES = [0, -0.12, 0.12];

/** @var {number[]} How high (m) above the seat's surface a table top may be: lowest, highest. */
const TABLE_RISE = [0.1, 0.5];

/**
 * The table in front of a seat, for a seated hand to rest on: the nearest distance along the facing (TABLE_AHEAD) at
 * which a surface TABLE_RISE above the seat is found, there and one step further (not a thin rail or an armrest's
 * end), on the facing line or beside it.
 *
 * @param {Object} seat {position, yaw (degrees; 0 faces +z)}.
 * @param {Function} topAt (x, z, fromY) => the y of the first surface below fromY there, or null.
 * @returns {Object|null} {top (m, room y), near (m, from the seat's point to the near edge, along the facing)}, or null.
 */
export const tableAhead = (seat, topAt) => {
    const yaw = Number(seat.yaw) * Math.PI / 180;
    const ahead = [Math.sin(yaw), Math.cos(yaw)];
    const side = [ahead[1], -ahead[0]];
    const low = seat.position[1] + TABLE_RISE[0];
    const high = seat.position[1] + TABLE_RISE[1];
    const surfaceAt = (along) => {
        for (const off of TABLE_SIDES) {
            const y = topAt(seat.position[0] + ahead[0] * along + side[0] * off,
                seat.position[2] + ahead[1] * along + side[1] * off, high + 0.05);
            if (y !== null && y >= low && y <= high) {
                return y;
            }
        }
        return null;
    };
    const [first, step, last] = TABLE_AHEAD;
    for (let along = first; along <= last + 1e-9; along += step) {
        const top = surfaceAt(along);
        if (top !== null && surfaceAt(along + step) !== null) {
            return {top: top, near: Math.round(along * 1000) / 1000};
        }
    }
    return null;
};

/** @var {number} How far behind a seat's point (m) a backrest is looked for. */
const BACK_REACH = 0.3;

/** @var {number} How high above the seat's surface (m) a backrest must still be there. */
const BACK_RISE = 0.32;

/** @var {number} How far to either side of a seat's point (m) its top must go on for it to be wide (a bench, a sofa). */
const WIDE_REACH = 0.27;

/** @var {number} How near the seat's own height (m) the top beside it must be. */
const WIDE_LEVEL = 0.08;

/**
 * Whether a seat has a backrest and a wide top, for the ways a person sits on it.
 *
 * - back: something behind the seat's point, within BACK_REACH, BACK_RISE above its surface, on the middle line or
 *   0.1 m to either side (two of the three: not a single post);
 * - wide: the seat's top, within WIDE_LEVEL of its height, WIDE_REACH to both sides (a chair's arms or edge: not).
 *
 * @param {Object} seat {position, yaw (degrees; 0 faces +z)}.
 * @param {Function} ray (origin [x, y, z], direction [x, y, z], far) => the first surface's point [x, y, z], or null.
 * @returns {Object} {back, wide} booleans.
 */
export const seatShape = (seat, ray) => {
    const yaw = Number(seat.yaw) * Math.PI / 180;
    const ahead = [Math.sin(yaw), Math.cos(yaw)];
    const side = [ahead[1], -ahead[0]];
    const [x, y, z] = seat.position;
    const backs = [0, -0.1, 0.1].filter((off) => ray([x + side[0] * off, y + BACK_RISE, z + side[1] * off],
        [-ahead[0], 0, -ahead[1]], BACK_REACH) !== null).length;
    const level = (sign) => {
        const hit = ray([x + side[0] * WIDE_REACH * sign, y + 0.1, z + side[1] * WIDE_REACH * sign], [0, -1, 0],
            0.1 + WIDE_LEVEL);
        return hit !== null && Math.abs(hit[1] - y) <= WIDE_LEVEL;
    };
    return {back: backs >= 2, wide: level(1) && level(-1)};
};

/**
 * Where one stands to sit on a seat, and to get up (owner, 2026-12-15: "they should sit down from the front of the
 * chair, not from the back ... if there's something blocking the front of the chair, then they can come in from the
 * side"): in front of the seat, along its facing, or as near the front as is clear, round to the side (never behind).
 * The room's own standing point is kept when it is in front (least m ahead of the seat's point: a gap under a table the
 * room chose); one behind is not (36 of the SIST courtyard's 48 seats had theirs 0.63 m behind: the walk went round the
 * back and the ride in went over the backrest). Tried in turn: each turn from the facing (degrees, either side) at each
 * distance (m from the seat's point). With nothing free in front or beside (a chair between others at a table: the rods
 * table) the room's own standing point is kept, behind, and the ride in goes round the backrest's end (BACK_ROUND). A
 * walker within at (m) of the spot is at it.
 */
export const FRONT = Object.freeze({least: 0.2, turns: [0, 25, 50, 75, 95], out: [0.6, 0.45, 0.75, 0.9], at: 0.3});

/**
 * The seat's spot in front (FRONT).
 *
 * @param {Object} seat {position, yaw (degrees; 0 faces +z), approach}.
 * @param {Function} open (x, z) => the floor's y there when one can stand there (on the floor, nothing over it), or null.
 * @returns {number[]} [x, y, z].
 */
export const frontSpot = (seat, open) => {
    const yaw = Number(seat.yaw) * Math.PI / 180;
    const [x, , z] = seat.position.map(Number);
    const a = seat.approach.map(Number);
    if ((a[0] - x) * Math.sin(yaw) + (a[2] - z) * Math.cos(yaw) >= FRONT.least) {
        return a;
    }
    for (const turn of FRONT.turns) {
        for (const sign of turn ? [1, -1] : [1]) {
            for (const out of FRONT.out) {
                const t = yaw + sign * turn * Math.PI / 180;
                const px = x + out * Math.sin(t);
                const pz = z + out * Math.cos(t);
                const y = open(px, pz);
                if (y !== null && y !== undefined) {
                    return [px, y, pz];
                }
            }
        }
    }
    return a;
};

/**
 * Where a seat is from a point, in plan: how far ahead of the seat (along its facing) and to its side.
 *
 * @param {Object} seat {position, yaw}.
 * @param {number[]} p [x, y, z].
 * @returns {number[]} [ahead, side] (m).
 */
const seatLocal = (seat, p) => {
    const yaw = Number(seat.yaw) * Math.PI / 180;
    const dx = p[0] - seat.position[0];
    const dz = p[2] - seat.position[2];
    return [dx * Math.sin(yaw) + dz * Math.cos(yaw), dx * Math.cos(yaw) - dz * Math.sin(yaw)];
};

/**
 * A free floor point near a wanted one: the wanted point itself when it is on the floor and nobody stands
 * within CLEAR of it, else the first such point on rings of RING[0] outwards, up to RING[1].
 *
 * @param {number[]} want [x, y, z].
 * @param {Object|null} walk The walk mesh API ({heightAt(x, z, nearY, within)}), or null (flat floor at y).
 * @param {number[][]} people [[x, z], ...] where others stand.
 * @returns {number[]} [x, y, z].
 */
export const freeSpot = (want, walk, people) => {
    const clear = (x, z) => people.every((p) => Math.hypot(p[0] - x, p[1] - z) >= CLEAR);
    const floorAt = (x, z) => (walk ? walk.heightAt(x, z, want[1], 0.5) : want[1]);
    for (let r = 0; r <= RING[1] + 1e-6; r += RING[0]) {
        const steps = r === 0 ? 1 : Math.max(8, Math.round(2 * Math.PI * r / RING[0]));
        for (let k = 0; k < steps; k++) {
            const a = 2 * Math.PI * k / steps;
            const x = want[0] + r * Math.sin(a);
            const z = want[2] + r * Math.cos(a);
            const y = floorAt(x, z);
            if (y !== null && y !== undefined && clear(x, z)) {
                return [x, y, z];
            }
        }
    }
    return want.slice();
};

/**
 * The seat a clicked point of the room belongs to: within REACH in plan of a seat with no trigger, and not
 * farther than a seat's height above or below it.
 *
 * @param {Object[]} seats The room's seats.
 * @param {number[]} point [x, y, z].
 * @returns {number} The seat's index, or -1.
 */
export const seatNear = (seats, point) => {
    let best = -1;
    let bestd = REACH;
    seats.forEach((seat, i) => {
        if (seat.trigger) {
            return;
        }
        const d = Math.hypot(seat.position[0] - point[0], seat.position[2] - point[2]);
        if (d <= bestd && Math.abs(seat.position[1] - point[1]) < 0.8) {
            best = i;
            bestd = d;
        }
    });
    return best;
};

/**
 * Whether a mesh is see-through (glass): every material transparent and mostly clear.
 *
 * @param {Object} object A three.js object.
 * @returns {boolean}
 */
const seeThrough = (object) => {
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    return materials.length > 0 && materials.every((m) => m && m.transparent && Number(m.opacity) < 0.6);
};

/**
 * Of the places on one seat's node (a sofa's or a window seat's two), the one nearest a point in plan.
 *
 * @param {Object[]} seats The room's seats.
 * @param {number[]} indices The indices of the places on the node.
 * @param {number[]} point [x, y, z] clicked.
 * @returns {number} The index, or -1 for none.
 */
export const placeOn = (seats, indices, point) => {
    let best = -1;
    let bestd = Infinity;
    indices.forEach((i) => {
        const d = Math.hypot(seats[i].position[0] - point[0], seats[i].position[2] - point[2]);
        if (d < bestd) {
            best = i;
            bestd = d;
        }
    });
    return best;
};

/**
 * The seats nobody else may sit on: those live peers sit on, and those the room's characters sit on.
 *
 * @param {Iterable<number>} peers Seat numbers the others sit on.
 * @param {Map<string, string>} characters Seat name → the name of the character sitting there.
 * @param {Function} numberOf (name) → the seat's number, 0 for none.
 * @returns {Set<number>}
 */
export const takenSeats = (peers, characters, numberOf) => {
    const taken = new Set(peers || []);
    (characters || new Map()).forEach((name, seat) => {
        const n = numberOf(seat);
        if (n > 0) {
            taken.add(n);
        }
    });
    return taken;
};

/**
 * Who of the room's characters sits on a seat: their name, or ''.
 *
 * @param {number} number The seat's number.
 * @param {Map<string, string>} characters Seat name → character's name.
 * @param {Function} numberOf (name) → the seat's number.
 * @returns {string}
 */
export const occupantOf = (number, characters, numberOf) => {
    let who = '';
    (characters || new Map()).forEach((name, seat) => {
        if (!who && numberOf(seat) === number) {
            who = name;
        }
    });
    return who;
};

/**
 * Create the seats of the current room.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} env {controls, camera, eye (eye height), isXr(), jump(position, yaw), announce(text),
 *     walk() (the walk mesh API or null), people() ([[x, z], ...] of others, characters too), taken() (Set of seat
 *     numbers others sit on: live peers and the room's characters), occupant(number) (the name of the character
 *     sitting there, or ''), onChange(number) (the own seat number, 0 standing), helpLines (the help's seat lines),
 *     standButton (the Stand up button, shown while seated), closed(position) (optional: true refuses a seat whose
 *     standing point lies there, a zone a house rule keeps the visitor out of now; it says why)}
 * @returns {Object} {setRoom(root, ...environments), click(ndc), select(object), current(), seatOf(number),
 *     numberOf(name), update(dt), standUp(), dispose()}. In a headset a seat is sat on with the head put over it (the
 *     body seated for the others); moving away from it stands up.
 */
export const createSeats = (THREE, env) => {
    const {controls, camera} = env;
    const raycaster = new THREE.Raycaster();
    // The camera the seat rays give sprites to face (they are skipped as surfaces all the same).
    const facing = new THREE.PerspectiveCamera();
    let seats = [];
    let nodes = [];
    let roomroot = null;
    let shapes = [];
    // Where one stands to sit on each seat (spotOf()), found when first asked.
    let spots = [];
    let pending = -1;
    // A seat clicked during a ride (sitting down, standing up): taken when the ride ends (use()).
    let after = -1;
    let mine = 0;
    const strings = {};
    ['seatsitting', 'seatstanding', 'seattaken', 'seattakenby'].forEach((key) => {
        getString(key, 'vrroomruntime_builtin').then((s) => {
            strings[key] = s;
            return s;
        }).catch((e) => Log.debug(e));
    });
    const say = (key, a) => {
        if (!env.announce) {
            return;
        }
        if (a === undefined && strings[key]) {
            env.announce(strings[key]);
        } else {
            getString(key, 'vrroomruntime_builtin', a).then(env.announce).catch((e) => Log.debug(e));
        }
    };
    const setMine = (number) => {
        if (env.standButton) {
            env.standButton.classList.toggle('d-none', number === 0);
        }
        if (number !== mine) {
            mine = number;
            if (env.onChange) {
                env.onChange(number);
            }
        }
    };
    const label = (seat) => String(seat.name).replace(/_+/g, ' ');

    /**
     * The walker wants to, or has to, stop sitting.
     *
     * @param {string} reason 'move' (stand up here), 'teleport' or 'ride' (already standing elsewhere).
     */
    const onLeave = (reason) => {
        const seat = seats[mine - 1];
        const mine0 = mine - 1;
        setMine(0);
        if (reason === 'move' && seat) {
            controls.standUp(freeSpot(spotOf(mine0), env.walk(), env.people()));
        }
        say('seatstanding');
    };

    /** Stand up now (the Stand up button). */
    const standUp = () => {
        const seat = seats[mine - 1];
        if (!seat) {
            return;
        }
        const i = mine - 1;
        setMine(0);
        controls.standUp(freeSpot(spotOf(i), env.walk(), env.people()));
        say('seatstanding');
    };
    const onStandButton = () => standUp();
    if (env.standButton) {
        env.standButton.addEventListener('click', onStandButton);
    }

    /**
     * Say that a seat is taken: by whom, when a character sits there.
     *
     * @param {number} i The seat's index.
     */
    const refuse = (i) => {
        const who = typeof env.occupant === 'function' ? env.occupant(i + 1) : '';
        if (who) {
            say('seattakenby', {name: who, seat: label(seats[i])});
        } else {
            say('seattaken', label(seats[i]));
        }
    };

    // Seated in a headset (REVIEW-rods-readiness C.10): where the head was put over the seat, [x, z], or null.
    let xrseat = null;

    /**
     * Sit in a headset: the head is put over the seat, facing its way, the floor where it is (so someone sitting on a
     * real chair sits on this one), and the seat is sent with the pose so the others see them seated. Moving the head
     * more than XR_LEAVE away, or leaving the headset, stands them up (update()).
     *
     * @param {number} i The seat's index.
     */
    const sitInHeadset = (i) => {
        const seat = seats[i];
        // The rig's yaw θ looks toward (−sin θ, −cos θ); a seat faces (sin ψ, cos ψ): θ = ψ + 180°.
        env.jump([seat.position[0], Number(seat.approach[1]), seat.position[2]], Number(seat.yaw) + 180);
        xrseat = {at: [seat.position[0], seat.position[2]], arrived: false, waited: 0};
        setMine(i + 1);
        say('seatsittingxr', label(seat));
    };

    /** Stand up in a headset (or on leaving it): only the seat goes; the head stays where it is. */
    const leaveHeadsetSeat = () => {
        xrseat = null;
        setMine(0);
        say('seatstanding');
    };

    const sitOn = (i) => {
        const seat = seats[i];
        const eye = Number(env.eye) || 1.6;
        const point = [seat.position[0], seat.position[1] + SEATED_EYE - eye, seat.position[2]];
        const spot = spotOf(i);
        const from = controls.getPosition();
        const [ahead, side] = seatLocal(seat, from);
        const round = side >= 0 ? 1 : -1;
        const yaw = Number(seat.yaw) * Math.PI / 180;
        // A point in the seat's frame: m ahead, m to the side.
        const place = (along, across, y) => [seat.position[0] + along * Math.sin(yaw) + across * Math.cos(yaw), y,
            seat.position[2] + along * Math.cos(yaw) - across * Math.sin(yaw)];
        const via = [];
        if (seatLocal(seat, spot)[0] < 0) {
            // Nothing free in front or beside (frontSpot()): from the room's point behind, round the backrest's end on
            // the rider's side, as one pulls a chair out and sits.
            via.push(spot);
            BACK_ROUND.forEach(([along, across]) => via.push(place(along, round * across, spot[1])));
        } else {
            // From behind or beside the seat (a flier; a walker comes round by itself), first round to the rider's
            // side, clear of the backrest, then to the spot.
            if (ahead < FRONT.least && Math.hypot(from[0] - spot[0], from[2] - spot[2]) > FRONT.at) {
                via.push(place(ROUND[0], round * ROUND[1], Math.max(spot[1], from[1])));
            }
            via.push(spot);
        }
        if (controls.sit(point, seat.yaw, onLeave, via, Number(seat.pitch) || 0)) {
            setMine(i + 1);
            say('seatsitting', label(seat));
        }
    };

    /**
     * Take a seat: sit at once when near its standing point, else walk there first.
     *
     * @param {number} i The seat's index.
     */
    const use = (i) => {
        const seat = seats[i];
        if (!seat || mine === i + 1) {
            return;
        }
        // A standing point in a zone closed to the visitor now: no way in by sitting (houserules.js refuses()).
        const spot = spotOf(i);
        if (typeof env.closed === 'function' && env.closed(spot)) {
            return;
        }
        if (env.taken().has(i + 1)) {
            refuse(i);
            return;
        }
        if (env.isXr()) {
            sitInHeadset(i);
            return;
        }
        // Seated on another seat: stand up first, then go from where one stands (from the chair itself the walk finds no
        // floor, and the ride in went straight over the backrests: a raked lecture hall's row behind). During a ride
        // (sitting down, standing up) the click waits for it: a walk asked then was lost (nothing happened).
        if (mine > 0) {
            after = i;
            standUp();
            return;
        }
        if (typeof controls.isRiding === 'function' && controls.isRiding()) {
            after = i;
            return;
        }
        const p = controls.getPosition();
        const level = Math.abs(p[1] - spot[1]) < 1;
        // Near the spot and in front of the seat (from behind or beside it, the walk goes round).
        const at = Math.hypot(p[0] - spot[0], p[2] - spot[2]);
        if (level && (at <= FRONT.at || at <= NEAR && seatLocal(seat, p)[0] >= FRONT.least)) {
            sitOn(i);
            return;
        }
        if (controls.getMovement() !== 'walk') {
            // A flier (a teacher previewing starts flying) rides to the seat by its standing point, as a headset jumps.
            sitOn(i);
            return;
        }
        if (controls.walkToGoal(spot, {land: true, nojump: true})) {
            pending = i;
            return;
        }
        // No way there on foot (from a raked row behind, a lecture hall's walk finds no way down): ride in as a flier
        // would. A click on a free seat always ends seated.
        sitOn(i);
    };

    /**
     * The seat a hit object or point belongs to.
     *
     * @param {Object} hit A raycast hit.
     * @returns {number} Index or -1.
     */
    const seatOfHit = (hit) => {
        const ancestors = new Set();
        for (let o = hit.object; o; o = o.parent) {
            ancestors.add(o);
        }
        // A seat of several places (a sofa, a window seat) shares its node: the place nearest the point clicked.
        const point = [hit.point.x, hit.point.y, hit.point.z];
        const byNode = placeOn(seats, seats.map((s, i) => i).filter((i) => nodes[i] && ancestors.has(nodes[i])), point);
        if (byNode >= 0) {
            return byNode;
        }
        return seatNear(seats, point);
    };

    const point = new THREE.Vector3();
    const local = new THREE.Ray();
    const matrix = new THREE.Matrix4();
    const entry = new THREE.Vector3();
    const box = new THREE.Box3(new THREE.Vector3(-SEAT_BOX[0] / 2, SEAT_BOX[1], -SEAT_BOX[2] / 2),
        new THREE.Vector3(SEAT_BOX[0] / 2, SEAT_BOX[3], SEAT_BOX[2] / 2));

    /**
     * The seat (without its own node) whose box the ray enters first, before limit.
     *
     * @param {Object} ray THREE.Ray in room coordinates.
     * @param {number} limit Farthest distance along the ray.
     * @returns {number} Index or -1.
     */
    const seatBoxHit = (ray, limit) => {
        let best = -1;
        let bestdistance = limit;
        seats.forEach((seat, i) => {
            if (seat.trigger && nodes[i]) {
                return;
            }
            // Into the seat's own frame: origin at the seat surface centre, turned by its yaw.
            matrix.makeRotationY(Number(seat.yaw) * Math.PI / 180)
                .setPosition(seat.position[0], seat.position[1], seat.position[2]).invert();
            local.copy(ray).applyMatrix4(matrix);
            if (local.intersectBox(box, entry)) {
                const d = entry.distanceTo(local.origin);
                if (d < bestdistance) {
                    best = i;
                    bestdistance = d;
                }
            }
        });
        return best;
    };

    const pick = (ndc) => {
        if (!roomroot || !seats.length || !ndc) {
            return -1;
        }
        raycaster.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), camera);
        // Glass one sees through (a balcony's balustrade) hides no seat.
        const hit = raycaster.intersectObject(roomroot, true).find((h) => !seeThrough(h.object));
        const byhit = hit ? seatOfHit(hit) : -1;
        if (byhit >= 0) {
            return byhit;
        }
        // A seat without its own node (an instanced row): the first one whose seat-sized box the ray enters; only
        // when it enters none, the one the ray passes nearest, within RAY_REACH of its middle; either no more than
        // BEHIND past what the ray meets first (a folded pan, a chair behind a railing).
        const ray = raycaster.ray;
        const limit = hit ? hit.distance + BEHIND : Infinity;
        const inbox = seatBoxHit(ray, limit);
        if (inbox >= 0) {
            return inbox;
        }
        let best = -1;
        let bestalong = Infinity;
        seats.forEach((seat, i) => {
            if (seat.trigger && nodes[i]) {
                return;
            }
            point.set(seat.position[0], seat.position[1] + 0.25, seat.position[2]);
            const along = point.clone().sub(ray.origin).dot(ray.direction);
            if (along <= 0 || along > limit || along >= bestalong || ray.distanceToPoint(point) > RAY_REACH) {
                return;
            }
            best = i;
            bestalong = along;
        });
        return best;
    };

    /**
     * The first visible surface of the room along a ray, or null.
     *
     * @param {number[]} origin [x, y, z].
     * @param {number[]} direction [x, y, z], unit length.
     * @param {number} far How far to look (m).
     * @returns {number[]|null} The point [x, y, z].
     */
    const ray = (origin, direction, far) => {
        raycaster.set(new THREE.Vector3(origin[0], origin[1], origin[2]),
            new THREE.Vector3(direction[0], direction[1], direction[2]));
        raycaster.far = far;
        // A sprite (a label, a sign) is no surface; three.js Sprite.raycast() needs a camera to face or it throws, which
        // stopped seatOf() and with it the seated See yourself (the airport, 2026-12-15).
        raycaster.camera = facing;
        const shown = (o) => {
            for (let p = o; p; p = p.parent) {
                if (p.visible === false) {
                    return false;
                }
            }
            return true;
        };
        const hit = raycaster.intersectObject(roomroot, true).find((h) => !h.object.isSprite && shown(h.object));
        raycaster.far = Infinity;
        return hit ? [hit.point.x, hit.point.y, hit.point.z] : null;
    };

    /**
     * The y of the first visible surface of the room within 1 m below a point, or null.
     *
     * @param {number} x
     * @param {number} z
     * @param {number} fromY
     * @returns {number|null}
     */
    const topAt = (x, z, fromY) => {
        const hit = ray([x, fromY, z], [0, -1, 0], 1);
        return hit ? hit[1] : null;
    };

    /**
     * A seat's table (tableAhead()), backrest and width (seatShape()), looked for once per room, when first asked.
     *
     * @param {number} i The seat's index.
     * @returns {Object} {table (or null), back, wide}
     */
    const shapeOf = (i) => {
        if (shapes[i] === undefined) {
            if (roomroot) {
                roomroot.updateMatrixWorld(true);
                shapes[i] = Object.assign({table: tableAhead(seats[i], topAt)}, seatShape(seats[i], ray));
            } else {
                shapes[i] = {table: null, back: false, wide: false};
            }
        }
        return shapes[i];
    };

    /**
     * Where one stands to sit on a seat and to get up (frontSpot()), found once per room, when first asked: on the walk
     * mesh, with nothing over it lower than a person's middle (a table, the chair itself).
     *
     * @param {number} i The seat's index.
     * @returns {number[]} [x, y, z].
     */
    const spotOf = (i) => {
        if (!spots[i]) {
            const seat = seats[i];
            const floor = Number(seat.approach[1]);
            if (roomroot) {
                roomroot.updateMatrixWorld(true);
            }
            const walk = env.walk();
            spots[i] = frontSpot(seat, (x, z) => {
                const y = walk ? walk.heightAt(x, z, floor, 0.3) : floor;
                if (y === null || y === undefined) {
                    return null;
                }
                const over = roomroot ? topAt(x, z, y + 1.0) : null;
                return over !== null && over > y + 0.1 ? null : y;
            });
        }
        return spots[i];
    };

    return {
        /**
         * Take this room's seats (none in a photo room).
         *
         * @param {Object|null} root The room's root group.
         * @param {...Object} environments Environment objects to look in (doc.environment, handle.environment).
         */
        setRoom(root, ...environments) {
            pending = -1;
            after = -1;
            xrseat = null;
            setMine(0);
            roomroot = root;
            const source = environments.find((e) => e && Array.isArray(e.seats) && e.seats.length);
            seats = root && source ? source.seats.filter((s) => s && Array.isArray(s.position) && Array.isArray(s.approach))
                .map((s) => Object.assign({}, s, {yaw: Number(s.yaw) || 0})) : [];
            nodes = seats.map((s) => (s.trigger ? findNode(root, String(s.trigger)) : null));
            shapes = [];
            spots = [];
            (env.helpLines || []).forEach((line) => line.classList.toggle('d-none', !seats.length));
        },

        /**
         * A click or tap at a point of the view (or Enter, at the centre): take the seat there.
         *
         * @param {Object} ndc {x, y} in normalised device coordinates.
         * @returns {boolean} Whether a seat took the click.
         */
        click(ndc) {
            const i = pick(ndc);
            // A staff seat (a character's, behind a counter) is not for visitors: the click goes on as usual.
            if (i < 0 || seats[i].staff) {
                return false;
            }
            use(i);
            return true;
        },

        /**
         * The seat for visitors a click really meets first, by its own part of the room (not one it only passes).
         *
         * @param {Object} ndc {x, y}.
         * @returns {Object|null} {distance (m), position}
         */
        meets(ndc) {
            if (!roomroot || !seats.length) {
                return null;
            }
            raycaster.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), camera);
            const hit = raycaster.intersectObject(roomroot, true).find((h) => !seeThrough(h.object));
            const i = hit ? seatOfHit(hit) : -1;
            return i < 0 || seats[i].staff ? null : {distance: hit.distance, position: seats[i].position};
        },

        /**
         * The seat at a point of the view (a test hook): its index, or -1.
         *
         * @param {Object} ndc {x, y}.
         * @returns {number}
         */
        pickAt(ndc) {
            return pick(ndc);
        },

        /**
         * A headset's select on an object of the room.
         *
         * @param {Object} object The object selected.
         * @returns {boolean} Whether it was a seat.
         */
        select(object) {
            const ancestors = new Set();
            for (let o = object; o; o = o.parent) {
                ancestors.add(o);
            }
            // A seat of several places: the first one free (a headset's select has no point to be nearest to).
            const on = seats.map((s, k) => k).filter((k) => nodes[k] && ancestors.has(nodes[k]));
            const taken = env.taken();
            const i = on.find((k) => !taken.has(k + 1)) ?? (on.length ? on[0] : -1);
            if (i < 0 || seats[i].staff) {
                return false;
            }
            use(i);
            return true;
        },

        /**
         * The own seat number (0: standing).
         *
         * @returns {number}
         */
        current() {
            return mine;
        },

        /**
         * A seat by its number, for drawing a seated person: {position, yaw, floor (the y of the floor its feet rest on:
         * its approach's, where one stands to sit), table? ({top, near}: a table in front within reach, tableAhead()),
         * back, wide (a backrest; a bench's or sofa's top beside it: seatShape()), audience (audience seating, a lecture
         * hall's or theatre's: the manifest's, resolved per seat by environment_registry def_seats())}, or null.
         *
         * @param {number} number 1..seats.
         * @returns {Object|null}
         */
        seatOf(number) {
            const seat = seats[number - 1];
            if (!seat) {
                return null;
            }
            const shape = shapeOf(number - 1);
            const out = {position: seat.position.slice(), yaw: seat.yaw, floor: Number(seat.approach[1]), back: shape.back,
                wide: shape.wide, audience: seat.audience === true};
            if (shape.table) {
                out.table = Object.assign({}, shape.table);
            }
            return out;
        },

        /**
         * A seat's number by its name in the room (0: no such seat).
         *
         * @param {string} name The seat's name.
         * @returns {number}
         */
        numberOf(name) {
            return seats.findIndex((seat) => seat.name === name) + 1;
        },

        /**
         * Sit down on arrival after a walk to a seat; in a headset, stand up when the head leaves the seat.
         *
         * @param {number} dt Seconds since the last frame.
         */
        update(dt) {
            if (xrseat) {
                const head = camera.getWorldPosition(new THREE.Vector3());
                if (roomroot) {
                    roomroot.worldToLocal(head);
                }
                const near = Math.hypot(head.x - xrseat.at[0], head.z - xrseat.at[1]) <= XR_LEAVE.far;
                xrseat.waited += Number(dt) > 0 ? Number(dt) : 0;
                xrseat.arrived = xrseat.arrived || near;
                if (!env.isXr() || (xrseat.arrived ? !near : xrseat.waited > XR_LEAVE.wait)) {
                    leaveHeadsetSeat();
                }
            }
            if (after >= 0 && !(typeof controls.isRiding === 'function' && controls.isRiding())) {
                const i = after;
                after = -1;
                use(i);
            }
            if (pending >= 0 && !controls.isWalking()) {
                const i = pending;
                pending = -1;
                const p = controls.getPosition();
                const seat = seats[i];
                const spot = seat ? spotOf(i) : null;
                if (seat && Math.hypot(p[0] - spot[0], p[2] - spot[2]) <= NEAR) {
                    if (env.taken().has(i + 1)) {
                        refuse(i);
                    } else {
                        sitOn(i);
                    }
                }
            }
        },

        /** Stand up now (as the Stand up button does). */
        standUp: () => (xrseat ? leaveHeadsetSeat() : standUp()),

        /**
         * Take a seat by its number (tests: as a click on it would).
         *
         * @param {number} number The seat's number (index + 1).
         */
        sitOn(number) {
            use(Number(number) - 1);
        },

        /**
         * The seats' places (tests): [{number, approach}].
         *
         * @returns {Object[]}
         */
        places: () => seats.map((seat, i) => ({number: i + 1, approach: seat.approach})),

        /** Forget the room. */
        dispose() {
            if (env.standButton) {
                env.standButton.removeEventListener('click', onStandButton);
                env.standButton.classList.add('d-none');
            }
            seats = [];
            nodes = [];
            roomroot = null;
            pending = -1;
            after = -1;
        },
    };
};
