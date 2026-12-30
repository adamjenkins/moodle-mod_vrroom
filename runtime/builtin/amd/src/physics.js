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
 * Physical things in a room (0.2.6): things that fall, roll, stack, are pushed, picked up, carried, put down, filled
 * and poured, plates that a weight presses down and the doors they open.
 *
 * A scene's item of kind 'grabbable' or 'model', or a prop, is physical when it has `physics` (scene_validator):
 * {body: 'dynamic' (default) | 'fixed', mass (kg, default 1), shape: 'box' | 'sphere' | 'cylinder' (default: the
 * item's own shape, else a box round its model), friction, bounce, calm (true: high friction, strong damping, settles
 * fast, and is put down square and flat: rods on a table), carry (default true for a dynamic body), set: {count,
 * spacing: [x, y, z]} (count copies in a row, each its own body, keys '<id>#<n>'), container: {capacity (fills,
 * default 1 when carried, else unlimited), fillmass (kg per fill, default 1)}, source: 'water' (touching it fills a
 * held container), plate: {weight (kg), opens: [item or prop ids]} (pressed down while what rests on it weighs at least
 * `weight`: bodies, their fills and people standing on it, PERSON kg each; the items it opens rise by their own height
 * while it is down)}. A scene's `physics: {calm: true}` makes all its things calm.
 *
 * The engine (Rapier, rapier-lazy.js) loads only for a room with physical things. The room itself is fixed: the
 * triangles of its own meshes within REGION metres of the physical things (and of any place a thing is carried or
 * rolls to later), and a floor at y = 0 when it has no walk mesh. The doors a plate opens are not part of the fixed
 * room: they are moving bodies of their own. A thing that falls FALL metres below the room's lowest point, or goes
 * past BOUND, goes back to where it stood when the room was built. People are kinematic capsules that push what they
 * walk into. Positions are in the room's frame (its root's).
 *
 * Authority: one browser simulates (setAuthority(true): alone always, in a live room the driver, live/driver.js); the
 * others show the bodies where the authority says (apply()), eased over FOLLOW seconds. Bodies that sleep are not sent
 * again until a full snapshot (changes(true)). A held body moves where its holder puts it (hold()).
 *
 * @module     vrroomruntime_builtin/physics
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {isDecal} from 'vrroomruntime_builtin/util';

/** @var {number} Fixed simulation step (s). */
const STEP = 1 / 60;
/**
 * @var {number} Most simulation steps in one frame: a slow frame does not spiral, yet a driver at 4 frames a second
 *     (the longest frame counted, 0.25 s) still keeps the room in real time.
 */
const MAX_STEPS = 15;
/** @var {number} Room geometry within this many metres of the physical things becomes fixed colliders. */
export const REGION = 4;
/** @var {number} At most this many more regions of the room are made fixed as things travel (each REGION round). */
const MAX_REGIONS = 48;
/** @var {number} A thing this close (m) to the edge of the fixed regions gets the room round it made fixed too. */
const EDGE = 1;
/** @var {number} A thing this far (m) below the room's lowest point goes back to where it started. */
export const FALL = 50;
/** @var {number} A thing past this (m) on any axis goes back to where it started (the codec's LIMITS.maxcoord). */
export const BOUND = 1000;
/** @var {number} Weight of a person standing on a plate (kg). */
export const PERSON = 70;
/** @var {number} Seconds a follower takes to ease a body to where the authority says. */
const FOLLOW = 0.1;
/** @var {number} A body that moved less than this (m) or turned less than this (quaternion distance) is not sent. */
const MOVED = 0.002;
const TURNED = 0.002;
/** @var {number} Within this many degrees of square, a calm thing put down is snapped square. */
export const SNAP_DEGREES = 12;
/** @var {number} Seconds a door takes to open or close. */
const DOOR_TIME = 0.6;
/** @var {Object} Calm bodies: friction, damping. */
const CALM = Object.freeze({friction: 1.4, linear: 2.5, angular: 6});
/** @var {number} A held container's centre within this distance (m) of a source fills it. */
const SOURCE_REACH = 0.4;
/** @var {number} A pour reaches a container within this horizontal distance (m) below the held one. */
export const POUR_REACH = 1.5;
/**
 * @var {Object} The engine set up for small things (1 cm rods) as well as buckets: Rapier's length unit (its default
 * tolerances are for metres), solver iterations and each collider's contact skin. Measured 2026-12-02 (node, Rapier
 * 0.21): with the defaults the third of three stacked 1 x 1 x 10 cm rods sank 2.4 mm into the one below; with these,
 * a lying rod, a standing rod and a stack of three rest within 0.5 mm of true and sleep (tests/js/physics.test.mjs).
 */
/**
 * @var {number} How long (ms) a thing this browser used up stays hidden although the authority's state does not name it
 * yet (its use-up intent is on the way).
 */
export const USED_GRACE = 3000;

export const TUNING = Object.freeze({lengthUnit: 0.1, iterations: 8, skin: 0.0005});
/** @var {string} Colour of water. */
const WATER = 0x3b82c4;

/**
 * Whether a scene has physical things.
 *
 * @param {Object} doc A scene document.
 * @returns {boolean}
 */
export const hasPhysics = (doc) => {
    if (!doc || typeof doc !== 'object') {
        return false;
    }
    const physical = (x) => x && typeof x === 'object' && x.physics && typeof x.physics === 'object';
    return (Array.isArray(doc.interactables) && doc.interactables.some(physical))
        || (Array.isArray(doc.props) && doc.props.some(physical));
};

/**
 * A number, or a default when it is not a finite number.
 *
 * @param {*} v
 * @param {number} fallback
 * @returns {number}
 */
const num = (v, fallback) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : fallback);

/** @var {Object} A ridden thing's defaults and limits (ride.js; DESIGN-vehicles-2026-12-22.md, "What a pack author writes"). */
export const RIDE = Object.freeze({speed: 3, most: 30, turn: 60, step: 0.1, mostStep: 0.4, seat: [0, 1.2, 0]});

/**
 * A thing's ride block (physics.ride), checked: {seat: [x, y, z] the rider's eyes in its own frame (front +Z), speed and
 * reverse (m/s), turn (degrees a second at most), spin (turns on the spot), step (m it drives up or down), off ([x, y, z]
 * where one gets off, in its own frame, or null: beside it)}; null when there is none.
 *
 * @param {*} r
 * @returns {Object|null}
 */
export const rideOf = (r) => {
    if (!r || typeof r !== 'object') {
        return null;
    }
    const triple = (v, fallback) => (Array.isArray(v) && v.length === 3 && v.every((c) => Number.isFinite(Number(c)))
        ? v.map(Number) : fallback);
    const speed = Math.min(RIDE.most, Math.max(0.1, num(r.speed, RIDE.speed)));
    return {
        seat: triple(r.seat, RIDE.seat.slice()),
        speed: speed,
        reverse: Math.min(speed, Math.max(0, num(r.reverse, speed / 3))),
        turn: Math.min(360, Math.max(1, num(r.turn, RIDE.turn))),
        spin: r.spin === true,
        step: Math.min(RIDE.mostStep, Math.max(0, num(r.step, RIDE.step))),
        off: triple(r.off, null),
    };
};

/**
 * The physical settings of an item or prop, with every default filled in.
 *
 * @param {Object} thing An item or prop.
 * @param {Object} scene The scene's physics ({calm}).
 * @returns {Object}
 */
export const settingsOf = (thing, scene = {}) => { // eslint-disable-line complexity
    const p = thing.physics || {};
    const body = p.body === 'fixed' ? 'fixed' : 'dynamic';
    const calm = p.calm === undefined ? !!(scene && scene.calm) : !!p.calm;
    const own = ['box', 'sphere', 'cylinder'].includes(thing.shape) && !thing.file ? thing.shape : 'box';
    const shape = ['box', 'sphere', 'cylinder'].includes(p.shape) ? p.shape : own;
    const set = p.set && typeof p.set === 'object' ? {count: Math.max(1, Math.floor(num(p.set.count, 1))),
        spacing: Array.isArray(p.set.spacing) && p.set.spacing.length === 3 ? p.set.spacing.map((v) => num(v, 0))
            : [0.1, 0, 0]} : null;
    const container = p.container && typeof p.container === 'object' ? {
        capacity: Math.max(1, Math.floor(num(p.container.capacity, body === 'fixed' ? 1e6 : 1))),
        fillmass: Math.max(0, num(p.container.fillmass, 1)),
    } : null;
    const plate = p.plate && typeof p.plate === 'object' ? {
        weight: Math.max(0, num(p.plate.weight, 1)),
        opens: Array.isArray(p.plate.opens) ? p.plate.opens.filter((id) => typeof id === 'string') : [],
    } : null;
    const ride = body === 'dynamic' ? rideOf(p.ride) : null;
    return {
        body: body,
        mass: Math.max(0.001, num(p.mass, 1)),
        shape: shape,
        friction: Math.max(0, num(p.friction, calm ? CALM.friction : 0.6)),
        bounce: Math.min(1, Math.max(0, num(p.bounce, calm ? 0 : 0.2))),
        calm: calm,
        // Put down near another calm thing, a calm thing lies flush and parallel beside it, end to end, or on it; near
        // a fixed thing (a tray's wall), flush and parallel beside it (placeAgainst()); off unless the item asks (the
        // editor's Rods preset does).
        snap: calm && p.snap === true,
        // A thing ridden is got on by a click, not picked up (ride.js).
        carry: body === 'dynamic' && p.carry !== false && !ride,
        ride: ride,
        set: set,
        container: container,
        source: typeof p.source === 'string' && p.source ? p.source : null,
        plate: plate,
    };
};

/**
 * Whether the rules are told each time a thing is taken hold of (its physics' every_grip), not only the first time.
 *
 * @param {Object} doc The room.
 * @param {string} id An item's or prop's id.
 * @returns {boolean}
 */
export const everyGrip = (doc, id) => [doc.interactables, doc.props].flatMap((list) => (Array.isArray(list) ? list : []))
    .some((thing) => thing && String(thing.id) === String(id) && !!thing.physics && thing.physics.every_grip === true);

/**
 * The square rotation nearest to q (one of the 24 that map the axes onto the axes: upright, on a side or on end,
 * turned a whole number of right angles), when q is within `within` degrees of it; else null.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} q THREE.Quaternion
 * @param {number} [within] Degrees (SNAP_DEGREES; 180 always snaps).
 * @returns {Object|null} THREE.Quaternion
 */
export const snapSquare = (THREE, q, within = SNAP_DEGREES) => {
    // Every rotation that maps the axes onto the axes (24 of them): the one nearest q.
    const axes = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    let best = null;
    let bestdot = -1;
    const m = new THREE.Matrix4();
    axes.forEach((x) => {
        axes.forEach((y) => {
            if (x[0] * y[0] + x[1] * y[1] + x[2] * y[2] !== 0) {
                return;
            }
            const vx = new THREE.Vector3(...x);
            const vy = new THREE.Vector3(...y);
            const vz = new THREE.Vector3().crossVectors(vx, vy);
            m.makeBasis(vx, vy, vz);
            const candidate = new THREE.Quaternion().setFromRotationMatrix(m);
            const dot = Math.abs(candidate.dot(q));
            if (dot > bestdot) {
                bestdot = dot;
                best = candidate;
            }
        });
    });
    // The angle between q and the best square rotation, about any axis.
    const angle = 2 * Math.acos(Math.min(1, bestdot)) * 180 / Math.PI;
    if (angle > within) {
        return null;
    }
    return best.dot(q) < 0 ? best.set(-best.x, -best.y, -best.z, -best.w) : best;
};

/** @var {number} A calm thing put down within this many metres of another snaps against it (placeAgainst()). */
export const SNAP_NEAR = 0.006;

/**
 * @var {number} The gap (m) a thing is set at against another: the two bodies' contact skins (TUNING.skin each), so
 *      nothing pushes them apart once put (set touching, the solver would part them by about this much anyway).
 */
export const CONTACT_GAP = 2 * TUNING.skin;

/**
 * @var {number} The most (m) a held body is swept in one step; a longer move (the first frame of a take, from where it
 * lay to the hand, or a hand that jumped) puts it there at once. A kinematic body swept far in one step moves at tens of
 * metres a second, and its contacts drag and throw what lies beside it (a tray's rod next to the one taken).
 */
export const HOLD_JUMP = 0.05;

/**
 * @var {number} A step up or down of at most this (m) is the same top, not its edge: a felt mat on a table (4 mm).
 */
const EDGE_STEP = 0.005;

/** @var {number} How far (m) above the top of a thing a put-down point may be and still count as on it. */
const ON_TOP = 0.004;

/** @var {number} A surface whose direction goes up less than this is upright (70 degrees steep or more): nothing lies on it. */
export const UPRIGHT = 0.34;

/** @var {number} How far (m) before an upright surface a thing is put. */
const UPRIGHT_GAP = 0.002;

/** @var {number} An upright face whose top is within this (m) above the point put at is a lip: what is put goes on the top. */
const LIP_UP = 0.06;

/** @var {number} A top behind a lip lies at most this far (m) below the point put at (a tray's floor behind its rim). */
const LIP_DOWN = 0.03;

/** @var {number} Behind a lip, a top is looked for this much (m) further in than the thing is deep. */
const LIP_DEEP = 0.1;

/** @var {number} And at every this many metres. */
const LIP_STEP = 0.0025;

/** @var {number} In how many steps a place is looked for down an upright surface, from a thing's foot to its top at the point. */
const DOWN_STEPS = 10;

/**
 * @var {number} A thing slid across a top (slide()) is tested for walls with its shape raised this much (m): a step no
 *      higher than EDGE_STEP (a felt mat) is slid over, not stopped at, as a mat is not an edge.
 */
export const SLIDE_LIFT = EDGE_STEP + 0.001;

/**
 * @var {number} A slid thing is kept this far (m) from another thing lying free (the gap a put keeps, CONTACT_GAP: up
 *      against it the solver would push the other away), and counts as already in one only this far (m) into it.
 */
const SLIDE_INTO = 0.002;

/** @var {number} A slide is tested for walls at least every this many metres of its way (slide()). */
const SLIDE_SUBSTEP = 0.004;

/** @var {number} And every this many radians of its turn. */
const SLIDE_SUBTURN = 5 * Math.PI / 180;

/** @var {number} The shape a slid thing is tested with is this much (m) smaller each way: it slides along a side flush with it. */
const SLIDE_SHRINK = 0.0008;

/**
 * @var {number} A slid thing goes no further than where something to rest on is under its middle within this much (m) of
 *      its bottom: it stops at a table's edge rather than going off it into the air.
 */
export const SLIDE_DROP = 0.05;

/**
 * The turn about up that lines a frame up with a thing lying or standing square: the yaw of whichever of its own axes
 * is the most level (its length when it lies, its width when it stands on end).
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} q THREE.Quaternion of the thing.
 * @returns {Object} THREE.Quaternion, a turn about up only
 */
const yawFrame = (THREE, q) => {
    const axis = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
    if (Math.abs(axis.y) > 0.7) {
        axis.set(0, 0, 1).applyQuaternion(q);
    }
    return new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-axis.z, axis.x));
};

/**
 * A box (in its thing's own frame), turned by q, as an axis-aligned box about the thing's origin.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} box THREE.Box3
 * @param {Object} q THREE.Quaternion
 * @returns {Object} THREE.Box3
 */
const turnedBox = (THREE, box, q) => {
    const out = new THREE.Box3();
    [box.min.x, box.max.x].forEach((x) => [box.min.y, box.max.y].forEach((y) => [box.min.z, box.max.z]
        .forEach((z) => out.expandByPoint(new THREE.Vector3(x, y, z).applyQuaternion(q)))));
    return out;
};

/**
 * The least and the most a box (in its thing's own frame), turned by q, reaches along a direction from the thing's origin.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} box THREE.Box3
 * @param {Object} q THREE.Quaternion
 * @param {Object} along THREE.Vector3
 * @returns {number[]} [least, most]
 */
export const boxReach = (THREE, box, q, along) => {
    const out = [Infinity, -Infinity];
    [box.min.x, box.max.x].forEach((x) => [box.min.y, box.max.y].forEach((y) => [box.min.z, box.max.z].forEach((z) => {
        const d = new THREE.Vector3(x, y, z).applyQuaternion(q).dot(along);
        out[0] = Math.min(out[0], d);
        out[1] = Math.max(out[1], d);
    })));
    return out;
};

/**
 * The turn nearest to how a thing is held that is square to an upright surface: a side of it flat against the surface.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} q THREE.Quaternion as held
 * @param {Object} out THREE.Vector3, level, away from the surface
 * @returns {Object} THREE.Quaternion
 */
export const flatAgainst = (THREE, q, out) => {
    const frame = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(out.x, out.z));
    return frame.clone().multiply(snapSquare(THREE, frame.clone().invert().multiply(q).normalize(), 180)).normalize();
};

/** @var {number} A fixed thing whose box is within this many metres of a put-down point may be set against. */
const FIXED_NEAR = 0.1;

/**
 * How far a point is from a thing's box (0 inside it).
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} box THREE.Box3 in the thing's own frame.
 * @param {Object} p THREE.Vector3, the thing's position.
 * @param {Object} q THREE.Quaternion, the thing's turn.
 * @param {Object} point THREE.Vector3
 * @returns {number} m
 */
const boxDistance = (THREE, box, p, q, point) => {
    const local = point.clone().sub(p).applyQuaternion(q.clone().invert());
    return local.distanceTo(local.clone().clamp(box.min, box.max));
};

/**
 * Of a value and the places it may snap to, the nearest within SNAP_NEAR, else the value.
 *
 * @param {number} v
 * @param {number[]} to
 * @returns {number}
 */
const nearestOf = (v, to) => {
    const best = to.reduce((b, t) => (Math.abs(t - v) < Math.abs(b - v) ? t : b));
    return Math.abs(best - v) <= SNAP_NEAR ? best : v;
};

/**
 * Where a calm thing put down at a point goes when another calm thing is next to it, as a hand would set it: on top of
 * the other, centred or with an end flush; or beside it, flush against its side or its end, parallel, and lined up with
 * it (centred or an end flush) when nearly so. Never into it: a thing put a little into another is set against it.
 *
 * A fixed thing (fixed: true: a tray's wall, a raised board, a block, made of fixed props) is a side to set it against
 * the same way, flush and parallel beside it, but never one to line up on: a rod put down on a fixed thing's top is left
 * to the edge of that top (alongEdge()), and one beside a fixed thing no more than EDGE_STEP high (a felt mat) is not
 * set against it, as a mat in the room is not an edge.
 *
 * Everything is worked out in the other thing's own level frame (yawFrame()), where both are square boxes.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} mover {box: THREE.Box3 in its own frame, q: THREE.Quaternion as held}
 * @param {Object[]} others [{box, p: THREE.Vector3, q: THREE.Quaternion, fixed: true for a fixed thing}] calm things
 *     near the point, nearest first, then fixed things
 * @param {Object} put THREE.Vector3, the surface point it is put down on
 * @returns {Object|null} {p: THREE.Vector3, q: THREE.Quaternion, against: index into others}, or null (nothing near)
 */
export const placeAgainst = (THREE, mover, others, put) => {
    for (let i = 0; i < others.length; i++) {
        const n = others[i];
        const frame = yawFrame(THREE, n.q);
        const inv = frame.clone().invert();
        // Turned square to the other: the nearest of its square turns, relative to it.
        const q = frame.clone().multiply(snapSquare(THREE, inv.clone().multiply(mover.q).normalize(), 180)).normalize();
        const nb = turnedBox(THREE, n.box, inv.clone().multiply(n.q));
        const mb = turnedBox(THREE, mover.box, inv.clone().multiply(q));
        const r = put.clone().sub(n.p).applyQuaternion(inv);
        const centre = (box, axis) => (box.min[axis] + box.max[axis]) / 2;
        // Lined up along an axis: centred, or an end flush with the other's (when nearly so).
        const lineUp = (axis) => nearestOf(r[axis], [centre(nb, axis) - centre(mb, axis), nb.min[axis] - mb.min[axis],
            nb.max[axis] - mb.max[axis]]);
        let placed = null;
        if (n.fixed && (r.y >= nb.max.y - ON_TOP || nb.max.y - r.y <= EDGE_STEP)) {
            // On a fixed thing's top, or beside one no higher than a mat: nothing to set it against.
            continue;
        }
        if (r.y >= nb.max.y - ON_TOP && r.y <= nb.max.y + ON_TOP
                && r.x >= nb.min.x - SNAP_NEAR && r.x <= nb.max.x + SNAP_NEAR
                && r.z >= nb.min.z - SNAP_NEAR && r.z <= nb.max.z + SNAP_NEAR) {
            // On top of it.
            placed = new THREE.Vector3(lineUp('x'), nb.max.y - mb.min.y + CONTACT_GAP, lineUp('z'));
        } else {
            // Beside it, on the same surface: its height as it will rest there.
            const y = r.y - mb.min.y + 0.0005;
            if (y + mb.max.y < nb.min.y + 0.001 || y + mb.min.y > nb.max.y - 0.001) {
                continue;
            }
            // Against a side (along x) or an end (z), whichever it went less far into or stopped nearer to.
            let best = null;
            ['x', 'z'].forEach((axis) => {
                const other = axis === 'x' ? 'z' : 'x';
                const overlap = Math.min(nb.max[other], r[other] + mb.max[other])
                    - Math.max(nb.min[other], r[other] + mb.min[other]);
                if (overlap <= 0) {
                    return;
                }
                const ahead = r[axis] >= centre(nb, axis);
                const gap = ahead ? r[axis] + mb.min[axis] - nb.max[axis] : nb.min[axis] - (r[axis] + mb.max[axis]);
                if (gap <= SNAP_NEAR && (!best || gap > best.gap)) {
                    best = {axis: axis, other: other, gap: gap, ahead: ahead};
                }
            });
            if (!best) {
                continue;
            }
            placed = new THREE.Vector3();
            placed.y = y;
            placed[best.axis] = best.ahead ? nb.max[best.axis] - mb.min[best.axis] + CONTACT_GAP
                : nb.min[best.axis] - mb.max[best.axis] - CONTACT_GAP;
            placed[best.other] = lineUp(best.other);
        }
        return {p: placed.applyQuaternion(frame).add(n.p), q: q, against: i};
    }
    return null;
};

/** @var {number} A calm thing put down within this many metres of the edge of the top it is on is set along the edge. */
export const EDGE_NEAR = 0.02;

/** @var {number} How far in from the edge (m) a thing set along it lies: on the top, not on the rim's very line. */
const EDGE_INSET = 0.0005;

/** @var {number} How far (m) above and below a top's height a point of it is looked for (alongEdge()). */
const EDGE_TOP = 0.01;

/** @var {number} A thing turned more than this (degrees) from the edge keeps its turn and is only set back on the top. */
const EDGE_DEGREES = 45;

/**
 * The corners of a box turned by q, level ([x, z] from its centre).
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} box THREE.Box3
 * @param {Object} q THREE.Quaternion
 * @returns {number[][]}
 */
const levelCorners = (THREE, box, q) => {
    const out = [];
    [box.min.x, box.max.x].forEach((x) => [box.min.y, box.max.y].forEach((y) => [box.min.z, box.max.z].forEach((z) => {
        const v = new THREE.Vector3(x, y, z).applyQuaternion(q);
        out.push([v.x, v.z]);
    })));
    return out;
};

/**
 * Whether every corner round a centre is on the top.
 *
 * @param {Function} onTop (x, z) → boolean
 * @param {number[]} c [x, z]
 * @param {number[][]} corners [[x, z], ...] from c
 * @returns {boolean}
 */
const allOnTop = (onTop, c, corners) => corners.every((f) => onTop(c[0] + f[0], c[1] + f[1]));

/**
 * How far along a direction from a point the top goes: its last point on the top, to 0.1 mm, or null (no edge within
 * far).
 *
 * @param {Function} onTop (x, z) → boolean
 * @param {number[]} from [x, z]
 * @param {number[]} dir [x, z], a unit direction
 * @param {number} far m
 * @returns {number|null}
 */
const edgeAlong = (onTop, from, dir, far) => {
    const on = (d) => onTop(from[0] + dir[0] * d, from[1] + dir[1] * d);
    let inside = 0;
    let outside = null;
    for (let d = 0.002; d <= far && outside === null; d += 0.002) {
        if (on(d)) {
            inside = d;
        } else {
            outside = d;
        }
    }
    if (outside === null) {
        return null;
    }
    while (outside - inside > 0.0001) {
        const mid = (inside + outside) / 2;
        if (on(mid)) {
            inside = mid;
        } else {
            outside = mid;
        }
    }
    return inside;
};

/**
 * The outward normal of the edge nearest a point on a top: the nearest of 72 directions, then twice the normal of the
 * line through the edge found from two points 3 cm either side (along the edge as found so far).
 *
 * @param {Function} onTop (x, z) → boolean
 * @param {number[]} at [x, z]
 * @param {number} reach How far (m) to look.
 * @returns {number[]|null} [x, z], a unit direction, or null (no edge within reach)
 */
const edgeNormal = (onTop, at, reach) => {
    let n = null;
    let nearest = Infinity;
    for (let k = 0; k < 72; k++) {
        const dir = [Math.cos(k * Math.PI / 36), Math.sin(k * Math.PI / 36)];
        const d = edgeAlong(onTop, at, dir, reach);
        if (d !== null && d < nearest) {
            nearest = d;
            n = dir;
        }
    }
    if (n) {
        n = refineNormal(onTop, at, refineNormal(onTop, at, n, reach), reach);
    }
    return n;
};

/**
 * An edge's outward normal made better: the normal of the line through the edge found from two points 3 cm either
 * side of a point, along the edge as given (n itself when either is not found).
 *
 * @param {Function} onTop (x, z) → boolean
 * @param {number[]} at [x, z]
 * @param {number[]} n [x, z], the outward normal so far
 * @param {number} reach How far (m) to look.
 * @returns {number[]}
 */
const refineNormal = (onTop, at, n, reach) => {
    const ends = [-1, 1].map((sign) => {
        const from = [at[0] - n[1] * 0.03 * sign, at[1] + n[0] * 0.03 * sign];
        const d = onTop(from[0], from[1]) ? edgeAlong(onTop, from, n, 2 * reach) : null;
        return d === null ? null : [from[0] + n[0] * d, from[1] + n[1] * d];
    });
    if (!ends[0] || !ends[1]) {
        return n;
    }
    const len = Math.hypot(ends[1][0] - ends[0][0], ends[1][1] - ends[0][1]);
    const across = [(ends[1][1] - ends[0][1]) / len, -(ends[1][0] - ends[0][0]) / len];
    return across[0] * n[0] + across[1] * n[1] >= 0 ? across : [-across[0], -across[1]];
};

/**
 * A thing lying or standing as q, turned about up as held, turned on to an edge's tangent: its longest level axis
 * along it by the smaller turn, when within EDGE_DEGREES of it (else q).
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} box THREE.Box3, the thing in its own frame.
 * @param {Object} q THREE.Quaternion, square, as it will rest.
 * @param {Object|null} held THREE.Quaternion as held, or null (q's own turn).
 * @param {number[]} t [x, z], the tangent.
 * @returns {Object} THREE.Quaternion
 */
const turnToEdge = (THREE, box, q, held, t) => {
    const flat = held ? yawFrame(THREE, held).multiply(yawFrame(THREE, q).invert()).multiply(q).normalize() : q;
    const longest = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((axis, i) => ({v: new THREE.Vector3(...axis)
        .applyQuaternion(flat), size: box.max.getComponent(i) - box.min.getComponent(i)}))
        .filter((a) => Math.abs(a.v.y) < 0.5).sort((a, b) => b.size - a.size)[0];
    if (!longest) {
        return q.clone();
    }
    const now = Math.atan2(-longest.v.z, longest.v.x);
    const want = Math.atan2(-t[1], t[0]);
    const delta = ((want - now) % Math.PI + Math.PI * 1.5) % Math.PI - Math.PI / 2;
    return Math.abs(delta) <= EDGE_DEGREES * Math.PI / 180
        ? new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), delta).multiply(flat).normalize() : q.clone();
};

/**
 * Where a calm thing put down on a top (a table) near its edge goes, as a hand would set it: along the edge (turned to
 * its tangent when within EDGE_DEGREES of it as held), flush with it and all on the top, never hanging off. Worked out
 * only from whether points are on the top (onTop(x, z)), so a round, square or any other top's edge is found the same
 * way: the nearest edge point, the tangent through two edge points either side of it, then the thing moved in until
 * every corner is on the top. A thing already set against another (how.keep) keeps its turn and place, and is only set
 * straight back on the top if it would hang over.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} box THREE.Box3, the thing in its own frame.
 * @param {Object} q THREE.Quaternion, as it will rest (square: lying or on end).
 * @param {number[]} at [x, z] where its centre is put.
 * @param {Function} onTop (x, z) → whether that point is on the top it is put on.
 * @param {Object} [how] {held: THREE.Quaternion as it was held, keep: true for a thing set against another}
 * @returns {Object|null} {x, z, q} or null (not near an edge, not on a top, or nothing to change)
 */
export const alongEdge = (THREE, box, q, at, onTop, how = {}) => {
    const held = levelCorners(THREE, box, q);
    if (!onTop(at[0], at[1]) || (how.keep && allOnTop(onTop, at, held))) {
        return null;
    }
    // Near: the footprint grown by EDGE_NEAR all round is not all on the top.
    const grown = held.map((f) => {
        const d = Math.hypot(f[0], f[1]) || 1;
        return [f[0] * (d + EDGE_NEAR) / d, f[1] * (d + EDGE_NEAR) / d];
    });
    if (allOnTop(onTop, at, grown)) {
        return null;
    }
    const reach = Math.max(...grown.map((f) => Math.hypot(f[0], f[1]))) + 0.01;
    const n = edgeNormal(onTop, at, reach);
    const d = n ? edgeAlong(onTop, at, n, 2 * reach) : null;
    if (d === null) {
        return null;
    }
    const turn = how.keep ? q.clone() : turnToEdge(THREE, box, q, how.held || null, [-n[1], n[0]]);
    const rest = levelCorners(THREE, box, turn);
    // Flush: its outer side EDGE_INSET in from the nearest edge point (a thing set against another stays where it is).
    const outer = Math.max(...rest.map((f) => f[0] * n[0] + f[1] * n[1]));
    const c = how.keep ? at.slice() : [at[0] + n[0] * (d - outer - EDGE_INSET), at[1] + n[1] * (d - outer - EDGE_INSET)];
    // Then in until every corner is on the top (a round top's chord: the ends reach the rim before the side does).
    for (let i = 0; i < 200 && !allOnTop(onTop, c, rest); i++) {
        c[0] -= n[0] * 0.0005;
        c[1] -= n[1] * 0.0005;
    }
    return allOnTop(onTop, c, rest) ? {x: c[0], z: c[1], q: turn} : null;
};

/**
 * Total weight on a plate.
 *
 * @param {Object[]} on [{mass, fills, fillmass}] bodies resting on it
 * @param {number} people How many people stand on it.
 * @param {number} ownfills Fills poured into the plate itself (a tub).
 * @param {number} ownfillmass Mass of one of its fills.
 * @returns {number} kg
 */
export const plateWeight = (on, people, ownfills = 0, ownfillmass = 1) => on.reduce((sum, b) => sum + Number(b.mass || 0)
    + Number(b.fills || 0) * Number(b.fillmass || 0), 0) + people * PERSON + ownfills * ownfillmass;

/**
 * Create the physics of the current room.
 *
 * Options: loadEngine() → Promise of the Rapier namespace (rapier-lazy's default export); staticMeshes() → the room's
 * meshes (THREE.Mesh[]) that are not physical things; walkmesh() → whether the room has a walk mesh; people() → [{id,
 * feet: [x, y, z], seated}] (the visitor and, live, the others); onPlate(id, down, first) (a plate went down or up;
 * first: the first time in this room); onMoved() (doors moved: the obstacles changed); onPour(from, to) (a pour, for
 * its stream).
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} options Options.
 * @returns {Object} the API (see the returned object)
 */
export const createPhysics = (THREE, options = {}) => {
    let R = null;
    let world = null;
    let authority = true;
    let acc = 0;
    let token = 0;
    // Closed for good (the viewer stopped): load() builds nothing.
    let closed = false;
    // The fixed room so far: {toLocal (world to room frame), skip (objects that are not fixed room: opened doors),
    // regions (THREE.Box3[] whose triangles are colliders), floor (the room's lowest y)}.
    let frame = null;
    // Bodies by key: {key, id (the item or prop id), object (Object3D), settings, body (Rapier), collider, halves,
    // offset (the collider's centre in the object's frame), target ({p, q} a follower eases to), sent ({p, q}),
    // holder (who holds it: '' none), fills, water (the level's mesh)}.
    const bodies = new Map();
    const byCollider = new Map();
    // Fixed things that are not bodies: plates (their sensor), sources, doors.
    const plates = new Map();
    const sources = [];
    const doors = new Map();
    const people = new Map();
    // People whose capsule is off (seated, riding): id => the key of the thing ridden ('' seated). Off until they are
    // clear of it, then put, not swept, where they are.
    const peopleoff = new Map();
    // Plates pressed so far in this room (a plate's first press records 'interacted').
    const pressedonce = new Set();
    // Things used up (remove()): key => when (ms), so a state that does not name one yet leaves a fresh one hidden.
    const removed = new Map();
    // Where each physical thing stood when its room was first built (a reset puts it back there).
    const starts = new WeakMap();
    const tmpq = new THREE.Quaternion();
    const tmpv = new THREE.Vector3();

    /**
     * Where an object's geometry lies in its own frame (position and rotation ignored, scale kept).
     *
     * @param {Object} object Object3D
     * @returns {Object} THREE.Box3
     */
    const localBox = (object) => {
        const p = object.position.clone();
        const q = object.quaternion.clone();
        const parent = object.parent;
        if (parent) {
            parent.remove(object);
        }
        object.position.set(0, 0, 0);
        object.quaternion.identity();
        object.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(object);
        object.position.copy(p);
        object.quaternion.copy(q);
        if (parent) {
            parent.add(object);
        }
        object.updateMatrixWorld(true);
        if (box.isEmpty()) {
            box.set(new THREE.Vector3(-0.1, -0.1, -0.1), new THREE.Vector3(0.1, 0.1, 0.1));
        }
        return box;
    };

    /**
     * The collider of a body's shape.
     *
     * @param {Object} s settings
     * @param {Object} box THREE.Box3 in the object's frame
     * @returns {Object} Rapier ColliderDesc
     */
    const colliderDesc = (s, box) => {
        const size = box.getSize(new THREE.Vector3());
        const centre = box.getCenter(new THREE.Vector3());
        let desc;
        if (s.shape === 'sphere') {
            desc = R.ColliderDesc.ball(Math.max(0.005, Math.max(size.x, size.y, size.z) / 2));
        } else if (s.shape === 'cylinder') {
            desc = R.ColliderDesc.cylinder(Math.max(0.005, size.y / 2), Math.max(0.005, Math.max(size.x, size.z) / 2));
        } else {
            desc = R.ColliderDesc.cuboid(Math.max(0.003, size.x / 2), Math.max(0.003, size.y / 2), Math.max(0.003, size.z / 2));
        }
        return desc.setTranslation(centre.x, centre.y, centre.z).setFriction(s.friction).setRestitution(s.bounce)
            .setContactSkin(TUNING.skin);
    };

    /**
     * The water inside a container: a short cylinder whose height follows its fills.
     *
     * @param {Object} entry The body or plate entry.
     */
    const showWater = (entry) => {
        const c = entry.settings.container;
        if (!c) {
            return;
        }
        const fraction = Math.min(1, (entry.fills || 0) / Math.min(c.capacity, 12));
        if (!entry.water) {
            const box = entry.box;
            const size = box.getSize(new THREE.Vector3());
            const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 1, 24),
                new THREE.MeshStandardMaterial({color: WATER, transparent: true, opacity: 0.8, roughness: 0.2}));
            mesh.name = 'vrroom-water';
            mesh.userData.vrroomWater = true;
            mesh.scale.set(Math.min(size.x, size.z) * 0.84, 1, Math.min(size.x, size.z) * 0.84);
            entry.water = mesh;
            entry.object.add(mesh);
        }
        const box = entry.box;
        const height = Math.max(0.001, (box.max.y - box.min.y) * 0.8 * fraction);
        entry.water.visible = fraction > 0;
        entry.water.scale.y = height;
        entry.water.position.set((box.min.x + box.max.x) / 2, box.min.y + 0.02 + height / 2, (box.min.z + box.max.z) / 2);
    };

    /**
     * Add one body.
     *
     * @param {string} key Its key.
     * @param {string} id The item or prop id.
     * @param {Object} object Its Object3D (in world space: the room's root is not moved).
     * @param {Object} s settings
     * @param {Object} [known] {box: its THREE.Box3 when already known (a set's copies share the first's), home: {p, q}
     *     where it stood when the room was built (default: where it is)}
     */
    const addBody = (key, id, object, s, known = {}) => {
        object.updateMatrixWorld(true);
        const box = known.box ? known.box.clone() : localBox(object);
        const home = known.home || {p: object.position.clone(), q: object.quaternion.clone()};
        const p = object.position;
        const q = object.quaternion;
        const desc = (s.body === 'fixed' ? R.RigidBodyDesc.fixed() : R.RigidBodyDesc.dynamic())
            .setTranslation(p.x, p.y, p.z).setRotation({x: q.x, y: q.y, z: q.z, w: q.w}).setCanSleep(true);
        if (s.body !== 'fixed') {
            desc.setLinearDamping(s.calm ? CALM.linear : 0.05).setAngularDamping(s.calm ? CALM.angular : 0.1)
                .setCcdEnabled(true);
        }
        const body = world.createRigidBody(desc);
        const cdesc = colliderDesc(s, box);
        if (s.body !== 'fixed') {
            cdesc.setMass(s.mass);
        }
        const collider = world.createCollider(cdesc, body);
        const entry = {key: key, id: id, object: object, settings: s, body: body, collider: collider, box: box,
            home: home, target: null, sent: null, holder: '', taken: false, fills: 0, water: null};
        object.userData.vrroomBody = key;
        bodies.set(key, entry);
        byCollider.set(collider.handle, entry);
        showWater(entry);
    };

    /**
     * A plate: a fixed body (a tub or a floor plate) with a sensor over and in it.
     *
     * @param {string} id
     * @param {Object} object
     * @param {Object} s settings
     */
    const addPlate = (id, object, s) => {
        addBody(id, id, object, s, {home: starts.get(object)});
        const entry = bodies.get(id);
        const box = entry.box;
        const size = box.getSize(new THREE.Vector3());
        const centre = box.getCenter(new THREE.Vector3());
        const top = Math.max(box.max.y, box.min.y + 0.3) + 0.05;
        const sdesc = R.ColliderDesc.cuboid(Math.max(0.01, size.x * 0.48), (top - box.min.y) / 2, Math.max(0.01, size.z * 0.48))
            .setTranslation(centre.x, (top + box.min.y) / 2, centre.z).setSensor(true);
        const sensor = world.createCollider(sdesc, entry.body);
        plates.set(id, {entry: entry, sensor: sensor, down: false, weight: 0});
    };

    /**
     * Whether an object is one of these or inside one of them.
     *
     * @param {Object} object Object3D
     * @param {Set} set Object3D
     * @returns {boolean}
     */
    const inside = (object, set) => {
        for (let o = object; o; o = o.parent) {
            if (set.has(o)) {
                return true;
            }
        }
        return false;
    };

    /**
     * The room's fixed meshes: what the viewer lists, less the doors plates open (they move: addDoor).
     *
     * @returns {Object[]} THREE.Mesh[]
     */
    const roomMeshes = () => (typeof options.staticMeshes === 'function' ? options.staticMeshes() || [] : [])
        .filter((mesh) => mesh && mesh.isMesh && mesh.geometry && mesh.geometry.attributes
            && mesh.geometry.attributes.position && !inside(mesh, frame.skip) && !isDecal(mesh));

    /**
     * The room's lowest point (its frame), for the safety net.
     *
     * @param {Object[]} meshes THREE.Mesh[]
     * @param {boolean} plane Whether the room has the floor at y = 0.
     * @param {number} fallback When the room has no meshes and no floor.
     * @returns {number}
     */
    const lowestOf = (meshes, plane, fallback) => {
        let low = plane ? 0 : Infinity;
        meshes.forEach((mesh) => {
            mesh.updateMatrixWorld(true);
            low = Math.min(low, new THREE.Box3().setFromObject(mesh).applyMatrix4(frame.toLocal).min.y);
        });
        return Number.isFinite(low) ? low : fallback;
    };

    /**
     * Make the room's triangles in a region fixed colliders (those not already made fixed by an earlier region).
     *
     * @param {Object} region THREE.Box3 in the room's frame
     * @param {Object[]} [list] The room's meshes (roomMeshes()), when already gathered.
     */
    const addRoom = (region, list) => {
        const meshes = list || roomMeshes();
        const before = frame.regions.slice();
        frame.regions.push(region.clone());
        const a = new THREE.Vector3();
        const b = new THREE.Vector3();
        const c = new THREE.Vector3();
        const tri = new THREE.Box3();
        meshes.forEach((mesh) => {
            mesh.updateMatrixWorld(true);
            if (!new THREE.Box3().setFromObject(mesh).applyMatrix4(frame.toLocal).intersectsBox(region)) {
                return;
            }
            const m = mesh.matrixWorld.clone().premultiply(frame.toLocal);
            const pos = mesh.geometry.attributes.position;
            const index = mesh.geometry.index;
            const count = index ? index.count : pos.count;
            const vertices = [];
            for (let i = 0; i + 2 < count; i += 3) {
                a.fromBufferAttribute(pos, index ? index.getX(i) : i).applyMatrix4(m);
                b.fromBufferAttribute(pos, index ? index.getX(i + 1) : i + 1).applyMatrix4(m);
                c.fromBufferAttribute(pos, index ? index.getX(i + 2) : i + 2).applyMatrix4(m);
                tri.makeEmpty().expandByPoint(a).expandByPoint(b).expandByPoint(c);
                if (tri.intersectsBox(region) && !before.some((r) => tri.intersectsBox(r))) {
                    vertices.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
                }
            }
            if (!vertices.length) {
                return;
            }
            const indices = new Uint32Array(vertices.length / 3);
            indices.forEach((_, i) => {
                indices[i] = i;
            });
            world.createCollider(R.ColliderDesc.trimesh(new Float32Array(vertices), indices).setFriction(0.8));
        });
    };

    /**
     * Whether a point lies well inside the room made fixed so far (EDGE metres from the edge of a region).
     *
     * @param {Object} t {x, y, z}
     * @returns {boolean}
     */
    /**
     * Whether a point is on the room's top at a height (a table's): a short ray down from just above it meets the room
     * itself (not a thing, which has a body) within EDGE_STEP of that height.
     *
     * @param {number} x
     * @param {number} z
     * @param {number} y The top's height.
     * @returns {boolean}
     */
    const onTopAt = (x, z, y) => {
        if (!world) {
            return true;
        }
        const hit = world.castRay(new R.Ray({x: x, y: y + EDGE_TOP, z: z}, {x: 0, y: -1, z: 0}), 2 * EDGE_TOP, true,
            undefined, undefined, undefined, undefined, (collider) => !collider.parent());
        return !!hit && Math.abs(hit.timeOfImpact - EDGE_TOP) <= EDGE_STEP;
    };

    /**
     * What a slid thing may not go into: the room's own colliders and fixed things (a tray's wall), not sensors, and not
     * what moves (other things are pushed; people and doors are not tables). Their colliders are where they were made, so
     * this holds on a visitor whose world never steps (a live room's follower).
     *
     * @returns {Object[]} Rapier colliders
     */
    const walls = () => {
        const out = [];
        world.colliders.forEach((c) => {
            const parent = c.parent();
            if (!c.isSensor() && (!parent || parent.isFixed())) {
                out.push(c);
            }
        });
        return out;
    };

    /**
     * Whether a body at a pose, raised SLIDE_LIFT, is clear of the walls (SLIDE_SHRINK smaller), or of the other things
     * lying free (its own size).
     *
     * @param {Object} e Its entry.
     * @param {Object} p THREE.Vector3
     * @param {Object} q THREE.Quaternion
     * @param {Object[]} list walls()
     * @param {boolean|string} [others] Test the other things lying free, not the walls ('start': where it starts).
     * @param {number} [lift] How far (m) it is raised for the test (what it may go up over: a vehicle's kerb).
     * @returns {boolean}
     */
    const slideClear = (e, p, q, list, others = false, lift = SLIDE_LIFT) => {
        if (typeof R.Cuboid !== 'function') {
            return true;
        }
        const half = e.box.getSize(new THREE.Vector3()).multiplyScalar(0.5).subScalar(SLIDE_SHRINK)
            .max(new THREE.Vector3(0.001, 0.001, 0.001));
        const centre = e.box.getCenter(new THREE.Vector3()).applyQuaternion(q).add(p);
        centre.y += lift;
        const shape = new R.Cuboid(half.x, half.y, half.z);
        const at = {x: centre.x, y: centre.y, z: centre.z};
        const turn = {x: q.x, y: q.y, z: q.z, w: q.w};
        if (!others) {
            return !list.some((c) => c.intersectsShape(shape, at, turn));
        }
        // Other things lying free stop it too, by where they are drawn (a follower's world never steps): pushed by a held
        // body, a calm rod was left asleep a few millimetres inside it. One it lies on is under the raised shape.
        // Its own size against them (shrunk, it would stop a little inside one before it is put flush against it).
        const full = e.box.getSize(new THREE.Vector3()).multiplyScalar(0.5);
        const whole = new R.Cuboid(full.x, full.y, full.z);
        return !Array.from(bodies.values()).some((o) => {
            if (o === e || o.holder || o.settings.body === 'fixed' || o.object.visible === false) {
                return false;
            }
            const oq = o.object.quaternion;
            const oc = o.box.getCenter(new THREE.Vector3()).applyQuaternion(oq).add(o.object.position);
            // Kept CONTACT_GAP from it; where it starts, in it only when SLIDE_INTO into it (up against it is not in it).
            const oh = o.box.getSize(new THREE.Vector3()).multiplyScalar(0.5)
                .addScalar(others === 'start' ? -SLIDE_INTO : CONTACT_GAP).max(new THREE.Vector3(0.001, 0.001, 0.001));
            return whole.intersectsShape(at, turn, new R.Cuboid(oh.x, oh.y, oh.z), {x: oc.x, y: oc.y, z: oc.z},
                {x: oq.x, y: oq.y, z: oq.z, w: oq.w});
        });
    };

    /**
     * Where a thing put down on a level (or sloping) surface rests: its lowest point on it, and a snapping one set against
     * what is near and along the edge of the top.
     *
     * @param {Object} e Its entry.
     * @param {Object} turn THREE.Quaternion, as it will rest.
     * @param {Object} asheld THREE.Quaternion, as it was held.
     * @param {Object} point THREE.Vector3 on the surface.
     * @param {boolean} free Exactly there (Alt).
     * @returns {Object} {p: THREE.Vector3, q: THREE.Quaternion, against: whether it was set against something}
     */
    const onTheTop = (e, turn, asheld, point, free) => {
        const q = turn.clone();
        // The lowest point of its box, turned as it will rest, goes on the surface.
        const p = new THREE.Vector3(point.x, point.y - boxReach(THREE, e.box, q, new THREE.Vector3(0, 1, 0))[0] + 0.002,
            point.z);
        if (!e.settings.snap || free) {
            return {p: p, q: q, against: false};
        }
        // Near another calm thing or a fixed one (a tray wall), a snapping one is set against it as a hand would
        // (not with Alt).
        const near = Array.from(bodies.values())
            .filter((o) => o !== e && o.settings.calm && !o.holder && o.object.visible !== false
                && o.object.position.distanceTo(point) < 0.3)
            .sort((a, b) => a.object.position.distanceTo(point) - b.object.position.distanceTo(point))
            .map((o) => ({box: o.box, p: o.object.position.clone(), q: o.object.quaternion.clone()}));
        // Then the fixed things it may be set against (a tray's wall), by how near their sides are: a long
        // wall's middle may be far from where a rod is put beside its end.
        Array.from(bodies.values())
            .filter((o) => o.settings.body === 'fixed' && o.object.visible !== false)
            .map((o) => ({o: o, d: boxDistance(THREE, o.box, o.object.position, o.object.quaternion, point)}))
            .filter((f) => f.d < FIXED_NEAR)
            .sort((a, b) => a.d - b.d)
            .forEach((f) => near.push({box: f.o.box, p: f.o.object.position.clone(),
                q: f.o.object.quaternion.clone(), fixed: true}));
        const placed = placeAgainst(THREE, {box: e.box, q: asheld}, near, point);
        if (placed) {
            p.copy(placed.p);
            q.copy(placed.q);
        }
        // Then the edge of the top it is on: along it and flush (alone), or only back on the top (set
        // against another thing, which keeps its turn and place unless it would hang over the edge).
        const top = (x, z) => onTopAt(x, z, point.y);
        const edged = alongEdge(THREE, e.box, q, [p.x, p.z], top, placed ? {keep: true} : {held: asheld});
        if (edged) {
            p.x = edged.x;
            p.z = edged.z;
            q.copy(edged.q);
        }
        return {p: p, q: q, against: !!placed};
    };

    /**
     * Whether a thing at a pose is in nothing: not the room, not a fixed thing, not another lying free.
     *
     * @param {Object} e Its entry.
     * @param {Object} p THREE.Vector3
     * @param {Object} q THREE.Quaternion
     * @param {Object[]} list walls()
     * @returns {boolean}
     */
    const freeAt = (e, p, q, list) => slideClear(e, p, q, list, false, 0) && slideClear(e, p, q, list, true, 0);

    /**
     * The point to put a thing on when an upright face was only the lip of a top (a ledge's rim, a table's edge): on the
     * first level part behind the lip that is as deep as the thing, back against what stands behind it, else at its front.
     *
     * @param {Object} e Its entry.
     * @param {Object} q THREE.Quaternion, as it will rest.
     * @param {Object} point THREE.Vector3 on the face.
     * @param {Object} out THREE.Vector3, level, away from the face.
     * @returns {Object|null} THREE.Vector3, or null: no such top (a wall)
     */
    const topBehind = (e, q, point, out) => {
        const [least, most] = boxReach(THREE, e.box, q, out);
        const solid = (from, to, far) => world.castRay(new R.Ray(from, to), far, true, undefined, undefined, undefined, undefined,
            (c) => !c.isSensor() && (!c.parent() || c.parent().isFixed()));
        // How far in there is room above the lip.
        const from = point.clone().addScaledVector(out, UPRIGHT_GAP);
        from.y += LIP_UP;
        const deep = most - least + LIP_DEEP;
        const back = solid({x: from.x, y: from.y, z: from.z}, {x: -out.x, y: 0, z: -out.z}, deep + UPRIGHT_GAP);
        const end = back ? back.timeOfImpact - UPRIGHT_GAP : deep;
        const need = most - least + 2 * UPRIGHT_GAP;
        let flat = null;
        for (let d = LIP_STEP / 2; d < end; d += LIP_STEP) {
            const hit = solid({x: point.x - out.x * d, y: from.y, z: point.z - out.z * d}, {x: 0, y: -1, z: 0}, LIP_UP + LIP_DOWN);
            const y = hit ? from.y - hit.timeOfImpact : null;
            if (flat && y !== null && Math.abs(y - flat.y) <= EDGE_STEP) {
                flat.to = Math.min(end, d + LIP_STEP / 2);
            } else if (flat && flat.to - flat.from >= need) {
                break;
            } else {
                flat = y === null ? null : {y: y, from: d - LIP_STEP / 2, to: d + LIP_STEP / 2};
            }
        }
        if (!flat || flat.to - flat.from < need) {
            return null;
        }
        // The way in of the thing's origin.
        const inward = back && end - flat.to < LIP_STEP ? flat.to - UPRIGHT_GAP + least : flat.from + UPRIGHT_GAP + most;
        return new THREE.Vector3(point.x - out.x * inward, flat.y, point.z - out.z * inward);
    };

    /**
     * Where a thing put on an upright surface (or an underside) is let go of: just clear of it, its lowest point at the
     * point; where something is in the way there (a shelf above, another thing on the wall), lower, down to its top at the
     * point, or a half width to a side. Then it falls or stays, as what is under it has it.
     *
     * @param {Object} e Its entry.
     * @param {Object} q THREE.Quaternion, as it will be put.
     * @param {Object} point THREE.Vector3 on the surface.
     * @param {Object} n THREE.Vector3, the surface's direction.
     * @param {Object} out THREE.Vector3, the way it is moved clear.
     * @param {Object[]} list walls()
     * @returns {Object} {p: THREE.Vector3, q: THREE.Quaternion}
     */
    const before = (e, q, point, n, out, list) => {
        const [low, high] = boxReach(THREE, e.box, q, new THREE.Vector3(0, 1, 0));
        const across = new THREE.Vector3(out.z, 0, -out.x);
        const [left, right] = boxReach(THREE, e.box, q, across);
        const near = boxReach(THREE, e.box, q, n)[0];
        const poses = [];
        [0, -left, -right].forEach((aside) => {
            for (let i = 0; i <= DOWN_STEPS; i++) {
                const p = point.clone().addScaledVector(across, aside);
                p.y += UPRIGHT_GAP - low - (high - low + 2 * UPRIGHT_GAP) * i / DOWN_STEPS;
                // So far out that its nearest corner is before the surface (which may lean).
                const into = UPRIGHT_GAP - near - p.clone().sub(point).dot(n);
                poses.push(p.addScaledVector(out, into / out.dot(n)));
            }
        });
        return {p: poses.find((p) => freeAt(e, p, q, list)) || poses[0], q: q};
    };

    /**
     * Where a thing let go of at a surface point rests or starts to fall from (release()'s put).
     *
     * @param {Object} e Its entry.
     * @param {Object} q THREE.Quaternion, as it would rest on a level surface.
     * @param {Object} asheld THREE.Quaternion, as it was held.
     * @param {Object} how release()'s: {put, normal, free}
     * @returns {Object} {p: THREE.Vector3, q: THREE.Quaternion}
     */
    const restingAt = (e, q, asheld, how) => {
        const point = new THREE.Vector3(...how.put);
        const n = Array.isArray(how.normal) && how.normal.length === 3 ? new THREE.Vector3(...how.normal).normalize() : null;
        if (!n || n.y >= UPRIGHT || n.lengthSq() < 0.5 || !world || typeof R.Cuboid !== 'function') {
            return onTheTop(e, q, asheld, point, !!how.free);
        }
        const list = walls();
        // The thing whose side it is, if it is not the room's.
        const thing = Array.from(bodies.values()).find((o) => o !== e && !o.holder && o.object.visible !== false
            && boxDistance(THREE, o.box, o.object.position, o.object.quaternion, point) < UPRIGHT_GAP);
        if (e.settings.snap && !how.free) {
            // A rod clicked against a rod's side, or a tray's wall: set against it as ever.
            const set = onTheTop(e, q, asheld, point, false);
            if (set.against && (thing || freeAt(e, set.p, set.q, list))) {
                return set;
            }
        }
        if (n.y <= -UPRIGHT) {
            return before(e, q, point, n, n, list);
        }
        const out = n.clone().setY(0).normalize();
        const flat = e.settings.calm ? flatAgainst(THREE, asheld, out) : q;
        const top = !thing || thing.settings.body === 'fixed' ? topBehind(e, flat, point, out) : null;
        if (top) {
            const on = onTheTop(e, flat, asheld, top, !!how.free);
            if (freeAt(e, on.p, on.q, list)) {
                return on;
            }
        }
        return before(e, flat, point, n, out, list);
    };

    /**
     * The top under the middle of a body at a pose, within SLIDE_DROP below its bottom (or up to SLIDE_LIFT above it):
     * the room, a fixed thing or another body lying there (by its drawn box: a follower's bodies are where they are drawn,
     * not where its unstepped world has them). Null over nothing (beyond a table's edge).
     *
     * @param {Object} e Its entry.
     * @param {Object} p THREE.Vector3
     * @param {Object} q THREE.Quaternion
     * @param {Object[]} list walls()
     * @param {number} [lift] How far (m) above its bottom a top may be (a step up).
     * @param {number} [drop] How far (m) below its bottom a top may be (a step down).
     * @returns {number|null} the top's height
     */
    const topUnder = (e, p, q, list, lift = SLIDE_LIFT, drop = SLIDE_DROP) => {
        const middle = e.box.getCenter(new THREE.Vector3()).applyQuaternion(q).add(p);
        const bottom = turnedBox(THREE, e.box, q).min.y + p.y;
        const from = new THREE.Vector3(middle.x, bottom + lift, middle.z);
        const far = lift + drop;
        let best = -Infinity;
        list.forEach((c) => {
            const toi = c.castRay(new R.Ray({x: from.x, y: from.y, z: from.z}, {x: 0, y: -1, z: 0}), far, true);
            if (Number.isFinite(toi) && toi >= 0) {
                best = Math.max(best, from.y - toi);
            }
        });
        const down = new THREE.Vector3(0, -1, 0);
        bodies.forEach((o) => {
            if (o === e || o.holder || o.settings.body === 'fixed' || o.object.visible === false) {
                return;
            }
            const inv = o.object.quaternion.clone().invert();
            const ray = new THREE.Ray(from.clone().sub(o.object.position).applyQuaternion(inv), down.clone().applyQuaternion(inv));
            const hit = ray.intersectBox(o.box, new THREE.Vector3());
            if (hit) {
                const y = hit.applyQuaternion(o.object.quaternion).add(o.object.position).y;
                if (y <= from.y && from.y - y <= far) {
                    best = Math.max(best, y);
                }
            }
        });
        return best === -Infinity ? null : best;
    };

    const covered = (t) => frame.regions.some((r) => t.x >= r.min.x + EDGE && t.x <= r.max.x - EDGE
        && t.y >= r.min.y + EDGE && t.y <= r.max.y - EDGE && t.z >= r.min.z + EDGE && t.z <= r.max.z - EDGE);

    /**
     * A body back where it stood when the room was built, still.
     *
     * @param {Object} e The body's entry.
     */
    const sendHome = (e) => {
        const p = e.home.p;
        const q = e.home.q;
        e.object.position.copy(p);
        e.object.quaternion.copy(q);
        e.object.updateMatrixWorld(true);
        e.body.setTranslation({x: p.x, y: p.y, z: p.z}, true);
        e.body.setRotation({x: q.x, y: q.y, z: q.z, w: q.w}, true);
        e.body.setLinvel({x: 0, y: 0, z: 0}, true);
        e.body.setAngvel({x: 0, y: 0, z: 0}, true);
        e.target = null;
        e.sent = null;
    };

    /**
     * Before a step (the authority): a moving thing far below the room or past BOUND goes home; one near the edge of
     * the fixed room gets the room round it made fixed (it was carried, thrown or rolled there).
     */
    const keepInRoom = () => {
        bodies.forEach((e) => {
            if (e.settings.body === 'fixed' || e.holder || !e.body.isEnabled() || e.body.isSleeping()) {
                return;
            }
            const t = e.body.translation();
            const lost = ![t.x, t.y, t.z].every((v) => Number.isFinite(v) && Math.abs(v) <= BOUND)
                || t.y < frame.floor - FALL;
            if (lost) {
                sendHome(e);
            } else if (frame.regions.length < MAX_REGIONS + 1 && t.y >= frame.floor - REGION && !covered(t)) {
                addRoom(new THREE.Box3(new THREE.Vector3(t.x - REGION, t.y - REGION, t.z - REGION),
                    new THREE.Vector3(t.x + REGION, t.y + REGION, t.z + REGION)));
            }
        });
    };

    /**
     * The objects the plates open (doors): moving bodies, not fixed room.
     *
     * @param {Object} handle The room.
     * @param {Object[]} things [{settings}]
     * @returns {Set} Object3D
     */
    const openedBy = (handle, things) => {
        const out = new Set();
        things.forEach((t) => (t.settings.plate ? t.settings.plate.opens : []).forEach((id) => {
            const rec = handle.items && handle.items.get(id);
            const prop = handle.props && handle.props.get(id);
            const object = rec ? rec.group : (prop && prop.mesh);
            if (object) {
                out.add(object);
            }
        }));
        return out;
    };

    /**
     * A door some plate opens: it rises by its own height while open.
     *
     * @param {string} id
     * @param {Object} object
     */
    const addDoor = (id, object) => {
        if (doors.has(id) || !object) {
            return;
        }
        object.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(object);
        const height = Math.max(0.1, box.max.y - box.min.y) + 0.05;
        const p = object.position;
        const q = object.quaternion;
        const body = world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(p.x, p.y, p.z)
            .setRotation({x: q.x, y: q.y, z: q.z, w: q.w}));
        const lb = localBox(object);
        world.createCollider(colliderDesc({shape: 'box', friction: 0.6, bounce: 0}, lb), body);
        doors.set(id, {id: id, object: object, body: body, base: p.clone(), height: height, open: 0, want: 0});
    };

    /**
     * Build the room's physics.
     *
     * @param {Object} handle The room (scenebuilder handle: items, props, root).
     * @param {Object} doc The scene document.
     * @param {Object} [how] {restart: true} puts every thing back where it stood when the room was first built.
     * @returns {Promise<boolean>} whether it has physical things
     */
    const load = (handle, doc, how = {}) => {
        dispose();
        const mine = ++token;
        if (closed || !hasPhysics(doc) || !handle) {
            return Promise.resolve(false);
        }
        return Promise.resolve(options.loadEngine()).then((engine) => {
            R = engine;
            return typeof R.init === 'function' ? R.init() : undefined;
        }).then(() => {
            if (mine !== token) {
                return false;
            }
            world = new R.World({x: 0, y: -9.81, z: 0});
            world.timestep = STEP;
            world.lengthUnit = TUNING.lengthUnit;
            world.numSolverIterations = TUNING.iterations;
            const scene = doc.physics && typeof doc.physics === 'object' ? doc.physics : {};
            const region = new THREE.Box3();
            const things = [];
            (doc.interactables || []).forEach((item) => {
                const record = item && item.physics && handle.items ? handle.items.get(item.id) : null;
                if (record && record.group) {
                    things.push({id: item.id, object: record.group, settings: settingsOf(item, scene)});
                }
            });
            (doc.props || []).forEach((prop) => {
                const record = prop && prop.physics && handle.props ? handle.props.get(prop.id) : null;
                if (record && record.mesh) {
                    things.push({id: prop.id, object: record.mesh, settings: settingsOf(prop, scene)});
                }
            });
            // Everything is in the room's own frame (its root moves in AR).
            handle.root.updateMatrixWorld(true);
            const toLocal = handle.root.matrixWorld.clone().invert();
            things.forEach((t) => {
                const start = starts.get(t.object);
                if (!start) {
                    starts.set(t.object, {p: t.object.position.clone(), q: t.object.quaternion.clone()});
                } else if (how.restart) {
                    t.object.position.copy(start.p);
                    t.object.quaternion.copy(start.q);
                }
                t.object.updateMatrixWorld(true);
                region.union(new THREE.Box3().setFromObject(t.object).applyMatrix4(toLocal));
                if (t.settings.set) {
                    const far = t.object.position.clone().add(new THREE.Vector3(...t.settings.set.spacing)
                        .multiplyScalar(t.settings.set.count));
                    region.expandByPoint(far);
                }
            });
            region.expandByScalar(REGION);
            buildRoom(handle, things, region, toLocal);
            things.forEach((t) => {
                if (t.settings.plate) {
                    addPlate(t.id, t.object, t.settings);
                    t.settings.plate.opens.forEach((id) => {
                        const rec = handle.items && handle.items.get(id);
                        const prop = handle.props && handle.props.get(id);
                        const propmesh = prop ? prop.mesh : null;
                        addDoor(id, rec ? rec.group : propmesh);
                    });
                } else {
                    addBody(t.id, t.id, t.object, t.settings, {home: starts.get(t.object)});
                }
                if (t.settings.source) {
                    sources.push({id: t.id, object: t.object, kind: t.settings.source});
                }
                if (t.settings.set) {
                    addCopies(t, handle);
                }
            });
            return true;
        });
    };

    /**
     * The fixed room round the physical things at the start (and the floor at y = 0 without a walk mesh).
     *
     * @param {Object} handle The room.
     * @param {Object[]} things [{id, object, settings}]
     * @param {Object} region THREE.Box3 round the things, in the room's frame
     * @param {Object} toLocal THREE.Matrix4 from the world to the room root's frame
     */
    const buildRoom = (handle, things, region, toLocal) => {
        const plane = !(typeof options.walkmesh === 'function' && options.walkmesh());
        frame = {toLocal: toLocal, skip: openedBy(handle, things), regions: [], floor: 0};
        const meshes = roomMeshes();
        frame.floor = lowestOf(meshes, plane, region.min.y);
        addRoom(region, meshes);
        if (plane) {
            // A floor at y = 0 under a room without a walk mesh.
            world.createCollider(R.ColliderDesc.cuboid(500, 0.05, 500).setTranslation(0, -0.05, 0).setFriction(0.8));
        }
    };

    /**
     * A set's copies, each its own body, laid out from the first by the set's spacing. They share the first's box
     * (measured once: measuring each copy took it out of its parent and back, slower with every copy).
     *
     * @param {Object} t {id, object, settings}
     * @param {Object} handle The room.
     */
    const addCopies = (t, handle) => {
        const first = bodies.get(t.id);
        const start = starts.get(t.object);
        const step = new THREE.Vector3(...t.settings.set.spacing);
        const parent = t.object.parent || handle.root;
        for (let n = 1; n < t.settings.set.count; n++) {
            const copy = t.object.clone(true);
            // Not the first's water: each copy shows its own.
            const water = [];
            copy.traverse((node) => (node.userData.vrroomWater ? water.push(node) : null));
            water.forEach((node) => node.parent.remove(node));
            copy.position.add(step.clone().multiplyScalar(n));
            copy.name = t.object.name + '#' + n;
            parent.add(copy);
            copy.userData.vrroomCopy = true;
            const home = {p: start.p.clone().add(step.clone().multiplyScalar(n)), q: start.q.clone()};
            addBody(t.id + '#' + n, t.id, copy, t.settings, {box: first.box, home: home});
        }
    };

    /**
     * Whether a person's feet are within a thing's box, with a capsule's width round it.
     *
     * @param {Object} e A body entry.
     * @param {number[]} feet
     * @returns {boolean}
     */
    const feetIn = (e, feet) => {
        const inv = new THREE.Matrix4().compose(e.object.getWorldPosition(new THREE.Vector3()),
            e.object.getWorldQuaternion(new THREE.Quaternion()), new THREE.Vector3(1, 1, 1)).invert();
        const local = new THREE.Vector3(...feet).applyMatrix4(inv);
        return local.x >= e.box.min.x - 0.3 && local.x <= e.box.max.x + 0.3 && local.z >= e.box.min.z - 0.3
            && local.z <= e.box.max.z + 0.3 && local.y >= e.box.min.y - 1 && local.y <= e.box.max.y + 1;
    };

    /**
     * The thing a person rides or has just got off: a thing being ridden (held, with a ride block) their feet are on,
     * or the one they rode while their feet are still within it (getting off glides them out over SIT_TIME, and a
     * capsule back on inside it shoved it, VR Assign's live check 2026-12-22).
     *
     * @param {string|number} id The person.
     * @param {number[]} feet
     * @returns {string|null} its key
     */
    const riddenBy = (id, feet) => {
        const was = peopleoff.get(id);
        const rode = was ? bodies.get(was) : null;
        if (rode && rode.object.visible !== false && feetIn(rode, feet)) {
            return was;
        }
        for (const [key, e] of bodies) {
            if (e.settings.ride && e.holder && e.object.visible !== false && feetIn(e, feet)) {
                return key;
            }
        }
        return null;
    };

    /**
     * Keep one kinematic capsule per person (the authority's world only), so people push things.
     */
    const placePeople = () => {
        const list = typeof options.people === 'function' ? options.people() || [] : [];
        const seen = new Set();
        list.forEach((person) => {
            if (!person || !Array.isArray(person.feet)) {
                return;
            }
            seen.add(person.id);
            let body = people.get(person.id);
            if (!body) {
                body = world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased());
                world.createCollider(R.ColliderDesc.capsule(0.55, 0.25).setTranslation(0, 0.85, 0), body);
                people.set(person.id, body);
            }
            // A seated person reaches over the table, and a rider's feet are inside what they ride: their body does
            // not sweep it.
            const ridden = riddenBy(person.id, person.feet);
            const off = !!person.seated || ridden !== null;
            const to = {x: person.feet[0], y: person.feet[1], z: person.feet[2]};
            if (!off && peopleoff.has(person.id)) {
                // Back on (stood up, clear of what they rode): put where they now are, not swept there from the seat
                // through what they sat at or rode (a cart let go a moment before was thrown metres).
                body.setTranslation(to, true);
                peopleoff.delete(person.id);
            } else if (off) {
                peopleoff.set(person.id, ridden || '');
            }
            body.setEnabled(!off);
            body.setNextKinematicTranslation(to);
        });
        people.forEach((body, id) => {
            if (!seen.has(id)) {
                world.removeRigidBody(body);
                people.delete(id);
                peopleoff.delete(id);
            }
        });
    };

    /**
     * Who stands on a plate.
     *
     * @param {Object} plate
     * @returns {number}
     */
    const peopleOn = (plate) => {
        const list = typeof options.people === 'function' ? options.people() || [] : [];
        const e = plate.entry;
        e.object.updateMatrixWorld(true);
        // Into the plate's frame by its place and turn only: its box (localBox) keeps its own scale, so dividing the
        // feet by that scale (a unit box scaled to the plate's size) would put everyone far below a thin plate.
        const inv = new THREE.Matrix4().compose(e.object.getWorldPosition(new THREE.Vector3()),
            e.object.getWorldQuaternion(new THREE.Quaternion()), new THREE.Vector3(1, 1, 1)).invert();
        return list.filter((person) => {
            if (!person || !Array.isArray(person.feet) || person.seated) {
                return false;
            }
            const local = new THREE.Vector3(...person.feet).applyMatrix4(inv);
            return local.x >= e.box.min.x && local.x <= e.box.max.x && local.z >= e.box.min.z && local.z <= e.box.max.z
                && local.y >= e.box.min.y - 0.2 && local.y <= e.box.max.y + 0.5;
        }).length;
    };

    /**
     * Weigh every plate and press or release it (the authority only).
     */
    const weighPlates = () => {
        plates.forEach((plate, id) => {
            const on = [];
            world.intersectionPairsWith(plate.sensor, (other) => {
                const entry = byCollider.get(other.handle);
                if (entry && entry !== plate.entry && !entry.holder && entry.settings.body !== 'fixed') {
                    on.push({mass: entry.settings.mass, fills: entry.fills,
                        fillmass: entry.settings.container ? entry.settings.container.fillmass : 0});
                }
            });
            const own = plate.entry.settings.container;
            plate.weight = plateWeight(on, peopleOn(plate), plate.entry.fills, own ? own.fillmass : 0);
            const need = plate.entry.settings.plate.weight;
            // A little give either way, so a weight right at the edge does not flicker.
            const down = plate.down ? plate.weight >= need * 0.95 : plate.weight >= need;
            if (down !== plate.down) {
                setPlate(id, down);
            }
        });
    };

    /**
     * A plate goes down or up: its doors follow, and onPlate is told.
     *
     * @param {string} id
     * @param {boolean} down
     */
    const setPlate = (id, down) => {
        const plate = plates.get(id);
        if (!plate || plate.down === down) {
            return;
        }
        plate.down = down;
        const first = down && !pressedonce.has(id);
        if (down) {
            pressedonce.add(id);
        }
        plate.entry.settings.plate.opens.forEach((door) => {
            if (doors.has(door)) {
                doors.get(door).want = isOpened(door) ? 1 : 0;
            }
        });
        if (typeof options.onPlate === 'function') {
            options.onPlate(id, down, first);
        }
    };

    /**
     * Whether any pressed plate opens a door.
     *
     * @param {string} door
     * @returns {boolean}
     */
    const isOpened = (door) => Array.from(plates.values()).some((p) => p.down && p.entry.settings.plate.opens.includes(door));

    /**
     * Move the doors towards open or closed.
     *
     * @param {number} dt
     */
    const moveDoors = (dt) => {
        let moved = false;
        doors.forEach((d) => {
            if (d.open === d.want) {
                return;
            }
            const step = dt / DOOR_TIME;
            d.open = d.want > d.open ? Math.min(d.want, d.open + step) : Math.max(d.want, d.open - step);
            const eased = d.open * d.open * (3 - 2 * d.open);
            d.object.position.set(d.base.x, d.base.y + d.height * eased, d.base.z);
            d.object.updateMatrixWorld(true);
            d.body.setNextKinematicTranslation({x: d.base.x, y: d.base.y + d.height * eased, z: d.base.z});
            moved = true;
        });
        if (moved && typeof options.onMoved === 'function') {
            options.onMoved();
        }
    };

    /**
     * Fill a held container that touches a source.
     */
    const fillFromSources = () => {
        if (!sources.length) {
            return;
        }
        bodies.forEach((entry) => {
            const c = entry.settings.container;
            if (!c || !entry.holder || entry.fills >= c.capacity) {
                return;
            }
            entry.object.getWorldPosition(tmpv);
            const touching = sources.some((src) => {
                src.object.updateMatrixWorld(true);
                return new THREE.Box3().setFromObject(src.object).expandByScalar(SOURCE_REACH).containsPoint(tmpv);
            });
            if (touching) {
                setFills(entry.key, c.capacity);
            }
        });
    };

    /**
     * Set a container's fills (its level and its weight).
     *
     * @param {string} key
     * @param {number} fills
     */
    const setFills = (key, fills) => {
        const entry = bodies.get(key);
        if (!entry || !entry.settings.container) {
            return;
        }
        entry.fills = Math.max(0, Math.min(entry.settings.container.capacity, Math.round(fills)));
        if (entry.settings.body !== 'fixed' && typeof entry.body.setAdditionalMass === 'function') {
            entry.body.setAdditionalMass(entry.fills * entry.settings.container.fillmass, true);
        }
        showWater(entry);
    };

    /**
     * Ease followed bodies to where the authority says, and draw every body where it is.
     *
     * @param {number} dt
     */
    const drawBodies = (dt) => {
        const k = authority ? 1 : 1 - Math.exp(-dt / FOLLOW);
        bodies.forEach((entry) => {
            if (entry.settings.body === 'fixed') {
                return;
            }
            const visible = entry.object.visible !== false;
            if (entry.body.isEnabled() !== visible) {
                entry.body.setEnabled(visible);
            }
            if (!authority && entry.target && !entry.holder) {
                entry.object.position.lerp(tmpv.set(...entry.target.p), k);
                entry.object.quaternion.slerp(tmpq.set(...entry.target.q), k);
                entry.body.setTranslation({x: entry.object.position.x, y: entry.object.position.y,
                    z: entry.object.position.z}, false);
                entry.body.setRotation({x: entry.object.quaternion.x, y: entry.object.quaternion.y,
                    z: entry.object.quaternion.z, w: entry.object.quaternion.w}, false);
            } else if (!entry.holder) {
                const t = entry.body.translation();
                const r = entry.body.rotation();
                entry.object.position.set(t.x, t.y, t.z);
                entry.object.quaternion.set(r.x, r.y, r.z, r.w);
            }
            entry.object.updateMatrixWorld(true);
        });
    };

    const api = {
        /**
         * Build the physics of a room (after its models have loaded).
         *
         * @param {Object} handle
         * @param {Object} doc
         * @returns {Promise<boolean>}
         */
        load: load,

        /**
         * Whether the room has physics running.
         *
         * @returns {boolean}
         */
        active() {
            return !!world;
        },

        /**
         * Simulate (the authority) or follow, then draw.
         *
         * @param {number} dt Seconds.
         */
        step(dt) {
            if (!world) {
                return;
            }
            const d = Math.min(0.25, Math.max(0, Number(dt) || 0));
            moveDoors(d);
            if (authority) {
                placePeople();
                keepInRoom();
                acc += d;
                let n = 0;
                while (acc >= STEP && n < MAX_STEPS) {
                    world.step();
                    acc -= STEP;
                    n++;
                }
                if (n === MAX_STEPS) {
                    acc = 0;
                }
                weighPlates();
                fillFromSources();
            }
            drawBodies(d);
        },

        /**
         * Simulate here (alone, or the live room's driver) or follow the authority.
         *
         * @param {boolean} on
         */
        setAuthority(on) {
            const was = authority;
            authority = !!on;
            if (!world || was === authority) {
                return;
            }
            bodies.forEach((entry) => {
                if (entry.settings.body === 'fixed' || entry.holder) {
                    return;
                }
                const type = authority ? R.RigidBodyType.Dynamic : R.RigidBodyType.KinematicPositionBased;
                entry.body.setBodyType(type, true);
                entry.target = null;
            });
        },

        /**
         * Whether this browser simulates.
         *
         * @returns {boolean}
         */
        isAuthority() {
            return authority;
        },

        /**
         * The body an object belongs to (a picked mesh's ancestors).
         *
         * @param {Object} object3d
         * @returns {string|null} its key
         */
        keyOf(object3d) {
            let o = object3d;
            while (o) {
                if (o.userData && typeof o.userData.vrroomBody === 'string' && bodies.has(o.userData.vrroomBody)) {
                    return o.userData.vrroomBody;
                }
                o = o.parent;
            }
            return null;
        },

        /**
         * Every body's object (surfaces to put things on).
         *
         * @returns {Object[]}
         */
        objects() {
            return Array.from(bodies.values()).map((e) => e.object);
        },

        /**
         * The objects that can be picked up (for the pointer's ray).
         *
         * @returns {Object[]} Object3D[]
         */
        carryables() {
            return Array.from(bodies.values()).filter((e) => e.settings.carry && e.object.visible !== false).map((e) => e.object);
        },

        /**
         * The objects that can be ridden (ride.js: a click gets on).
         *
         * @returns {Object[]} Object3D[]
         */
        rideables() {
            return Array.from(bodies.values()).filter((e) => e.settings.ride && e.object.visible !== false).map((e) => e.object);
        },

        /**
         * A body's state.
         *
         * @param {string} key
         * @returns {Object|null} {key, id, object, holder, fills, container, calm, snap, carry, box}
         */
        get(key) {
            const e = bodies.get(key);
            return e ? {key: e.key, id: e.id, object: e.object, holder: e.holder, fills: e.fills,
                container: e.settings.container, calm: e.settings.calm, snap: e.settings.snap, carry: e.settings.carry,
                ride: e.settings.ride, box: e.box} : null;
        },

        /**
         * Someone takes a body (it stops falling and follows hold()).
         *
         * @param {string} key
         * @param {string} who The holder ('me' for this visitor, else a peer id).
         * @returns {boolean} whether it is now theirs
         */
        take(key, who) {
            const e = bodies.get(key);
            // A thing used up (remove(), hidden) cannot be taken until it is back.
            if (!e || !(e.settings.carry || e.settings.ride) || e.object.visible === false || (e.holder && e.holder !== who)) {
                return false;
            }
            e.holder = String(who);
            e.body.setBodyType(R.RigidBodyType.KinematicPositionBased, true);
            // The first hold() moves it to the hand at once, not by sweeping it there (HOLD_JUMP).
            e.taken = true;
            return true;
        },

        /**
         * Move a held body (its holder's hand or the point in front of the view).
         *
         * @param {string} key
         * @param {number[]} p [x, y, z]
         * @param {number[]} q [x, y, z, w]
         */
        hold(key, p, q) {
            const e = bodies.get(key);
            if (!e || !e.holder) {
                return;
            }
            e.object.position.set(p[0], p[1], p[2]);
            e.object.quaternion.set(q[0], q[1], q[2], q[3]).normalize();
            e.object.updateMatrixWorld(true);
            const to = {x: p[0], y: p[1], z: p[2]};
            const turn = {x: e.object.quaternion.x, y: e.object.quaternion.y, z: e.object.quaternion.z,
                w: e.object.quaternion.w};
            const at = e.body.translation();
            if (e.taken || Math.hypot(to.x - at.x, to.y - at.y, to.z - at.z) > HOLD_JUMP) {
                // Put there, not swept there: no speed, so nothing beside where it was is dragged or thrown.
                e.body.setTranslation(to, true);
                e.body.setRotation(turn, true);
                e.taken = false;
            }
            e.body.setNextKinematicTranslation(to);
            e.body.setNextKinematicRotation(turn);
        },

        /**
         * Slide a body this visitor holds across the top it lies on, towards a pose (carry.js, a mouse or touch drag): held
         * there as hold() does (a live room sees it move), but never into the room, a fixed thing (a tray's wall, a raised
         * rim) or another thing lying free (a rod; one it lies on is slid over), all tested raised SLIDE_LIFT, so a mat is
         * slid over, and along its whole way, not only where it ends; and never beyond where
         * there is a top under its middle (SLIDE_DROP): what is in the way stops it, or it slides along it. Already in a
         * wall or over nothing where it lies, only the other test applies.
         *
         * @param {string} key
         * @param {number[]} p [x, y, z] wanted (the room's frame)
         * @param {number[]} q [x, y, z, w] wanted
         * @param {Object} [how] {step: m it may go up or down (a vehicle's kerb, ride.js; default SLIDE_LIFT up and
         *     SLIDE_DROP down), follow: true to set it on the top under it (a vehicle up a kerb or down a slope; a rod keeps
         *     its height)}
         * @returns {Object|null} {p: [x, y, z], q: [x, y, z, w], top: the top's height under it or null}, where it went;
         *     null when it is not this visitor's
         */
        slide(key, p, q, how = {}) {
            const e = bodies.get(key);
            if (!world || !e || e.holder !== 'me') {
                return null;
            }
            const list = walls();
            const fromp = e.object.position.clone();
            const fromq = e.object.quaternion.clone();
            // Already in a wall, or in another thing, or over nothing where it lies: that test is left out (it gets out).
            // A vehicle goes up and down its step; a rod over a mat's thickness and off nothing higher than SLIDE_DROP.
            const stepped = Number.isFinite(how.step) && how.step >= 0;
            const lift = stepped ? Math.max(how.step, SLIDE_LIFT) : SLIDE_LIFT;
            const drop = stepped ? lift : SLIDE_DROP;
            const under = (tp, tq) => topUnder(e, tp, tq, list, lift, drop);
            const inwall = !slideClear(e, fromp, fromq, list, false, lift);
            const inother = !slideClear(e, fromp, fromq, list, 'start', lift);
            const overnothing = under(fromp, fromq) === null;
            const ok = (tp, tq) => (inwall || slideClear(e, tp, tq, list, false, lift))
                && (inother || slideClear(e, tp, tq, list, true, lift)) && (overnothing || under(tp, tq) !== null);
            // A big thing is tested every half its least thickness (a wall thinner than that cannot be passed between two).
            const substep = stepped ? Math.max(SLIDE_SUBSTEP,
                Math.min(...e.box.getSize(new THREE.Vector3()).toArray()) / 2) : SLIDE_SUBSTEP;
            const wantp = new THREE.Vector3(p[0], p[1], p[2]);
            const wantq = new THREE.Quaternion(q[0], q[1], q[2], q[3]).normalize();
            // Clear all the way there, not only where it ends: tested every SLIDE_SUBSTEP and SLIDE_SUBTURN, so a long move
            // does not jump a thin wall (a tray's wall is 1 cm; a drag moves up to 2 cm a frame).
            const clear = (tp, tq) => {
                const n = Math.min(60, Math.max(1, Math.ceil(Math.max(tp.distanceTo(fromp) / substep,
                    fromq.angleTo(tq) / SLIDE_SUBTURN))));
                for (let k = 1; k <= n; k++) {
                    if (!ok(fromp.clone().lerp(tp, k / n), fromq.clone().slerp(tq, k / n))) {
                        return false;
                    }
                }
                return true;
            };
            // As far as it goes along the straight way (the whole of it when clear).
            let lo = 0;
            if (clear(wantp, wantq)) {
                lo = 1;
            } else {
                let hi = 1;
                for (let i = 0; i < 7; i++) {
                    const mid = (lo + hi) / 2;
                    if (clear(fromp.clone().lerp(wantp, mid), fromq.clone().slerp(wantq, mid))) {
                        lo = mid;
                    } else {
                        hi = mid;
                    }
                }
            }
            const part = fromp.clone().lerp(wantp, lo);
            // Of that, the whole move without the turn, and the rest of the move along each axis of the room (along a wall
            // it was stopped at): whichever clear one ends nearest where it is wanted (the turn wins a tie).
            const tries = [[part, fromq.clone().slerp(wantq, lo)], [wantp, fromq],
                [new THREE.Vector3(wantp.x, wantp.y, part.z), fromq], [new THREE.Vector3(part.x, wantp.y, wantp.z), fromq]];
            let found = tries[0];
            let best = part.distanceTo(wantp);
            tries.slice(1).forEach(([tp, tq]) => {
                const d = tp.distanceTo(wantp);
                if (d < best - 1e-9 && clear(tp, tq)) {
                    found = [tp, tq];
                    best = d;
                }
            });
            const [tp, tq] = found;
            const top = under(tp, tq);
            if (how.follow && top !== null) {
                // On the top under it, CONTACT_GAP above (up a kerb, down a slope).
                tp.y += top + CONTACT_GAP - (turnedBox(THREE, e.box, tq).min.y + tp.y);
            }
            api.hold(key, [tp.x, tp.y, tp.z], [tq.x, tq.y, tq.z, tq.w]);
            return {p: [tp.x, tp.y, tp.z], q: [tq.x, tq.y, tq.z, tq.w], top: top};
        },

        /**
         * Let go of a body: it falls (with the hand's velocity), or is put down at a point on a surface.
         *
         * @param {string} key
         * @param {Object} [how] {velocity: [x, y, z], put: [x, y, z] a surface point to set it on, normal: [x, y, z]
         *     the surface's direction there (none: a level one; on an upright one it is put clear of it), free: true to
         *     put it exactly there (Alt), not against a calm thing near it, slid: true for one slid there across a top (it keeps
         *     its turn: it is not squared to the room, only set against what is near as a put is), keep: true to leave it
         *     exactly as it is held (a put a visitor already worked out, worldsync.js)}
         */
        release(key, how = {}) {
            const e = bodies.get(key);
            if (!e || !e.holder) {
                return;
            }
            e.holder = '';
            const asheld = e.object.quaternion.clone();
            const q = asheld.clone();
            if (e.settings.calm && !how.slid && !how.keep) {
                // Calm things (rods) go to the nearest square orientation: stood on end or laid flat, whichever is
                // nearer to how they were held. Other things keep the orientation they were held in exactly.
                q.copy(snapSquare(THREE, q, 180));
            }
            const p = e.object.position.clone();
            if (Array.isArray(how.put) && how.put.length === 3) {
                const rests = restingAt(e, q, asheld, how);
                p.copy(rests.p);
                q.copy(rests.q);
            }
            e.object.position.copy(p);
            e.object.quaternion.copy(q);
            e.body.setTranslation({x: p.x, y: p.y, z: p.z}, true);
            e.body.setRotation({x: q.x, y: q.y, z: q.z, w: q.w}, true);
            if (authority) {
                e.body.setBodyType(R.RigidBodyType.Dynamic, true);
                const v = Array.isArray(how.velocity) ? how.velocity : [0, 0, 0];
                e.body.setLinvel({x: num(v[0], 0), y: num(v[1], 0), z: num(v[2], 0)}, true);
                e.body.setAngvel({x: 0, y: 0, z: 0}, true);
            }
            e.target = {p: [p.x, p.y, p.z], q: [q.x, q.y, q.z, q.w]};
            e.sent = null;
        },

        /**
         * Pour a held container's fills into the container below it within POUR_REACH (or onto the floor).
         *
         * @param {string} key
         * @returns {string|null} the container poured into, '' onto the floor, null when there was nothing to pour
         */
        pour(key) {
            const from = bodies.get(key);
            if (!from || !from.settings.container || from.fills <= 0) {
                return null;
            }
            from.object.getWorldPosition(tmpv);
            let best = null;
            let bestd = POUR_REACH;
            bodies.forEach((e) => {
                if (e === from || !e.settings.container) {
                    return;
                }
                const at = e.object.getWorldPosition(new THREE.Vector3());
                const d = Math.hypot(at.x - tmpv.x, at.z - tmpv.z);
                if (d <= bestd && at.y < tmpv.y + 0.2) {
                    best = e;
                    bestd = d;
                }
            });
            const n = from.fills;
            setFills(from.key, 0);
            if (best) {
                setFills(best.key, best.fills + n);
            }
            if (typeof options.onPour === 'function') {
                options.onPour(from.key, best ? best.key : '');
            }
            return best ? best.key : '';
        },

        /**
         * The bodies to send: those that moved since last sent (all of them when full), with their holders.
         *
         * @param {boolean} full
         * @returns {Array[]} [[k, x, y, z, qx, qy, qz, qw, sl]]
         */
        changes(full) {
            const out = [];
            bodies.forEach((e) => {
                if (e.settings.body === 'fixed') {
                    return;
                }
                const p = e.object.position;
                const q = e.object.quaternion;
                const sleeping = !e.holder && authority && e.body.isSleeping();
                const moved = !e.sent || Math.hypot(p.x - e.sent.p[0], p.y - e.sent.p[1], p.z - e.sent.p[2]) > MOVED
                    || 1 - Math.abs(q.x * e.sent.q[0] + q.y * e.sent.q[1] + q.z * e.sent.q[2] + q.w * e.sent.q[3]) > TURNED;
                if (full || moved) {
                    out.push([e.key, p.x, p.y, p.z, q.x, q.y, q.z, q.w, sleeping ? 1 : 0]);
                    e.sent = {p: [p.x, p.y, p.z], q: [q.x, q.y, q.z, q.w]};
                }
            });
            return out;
        },

        /**
         * Where the authority says bodies are (a follower eases them there; a held one stays with its holder).
         *
         * @param {Array[]} list [[k, x, y, z, qx, qy, qz, qw, sl]]
         */
        apply(list) {
            (Array.isArray(list) ? list : []).forEach((b) => {
                const e = bodies.get(b[0]);
                if (!e || e.settings.body === 'fixed' || e.holder === 'me') {
                    return;
                }
                e.target = {p: [b[1], b[2], b[3]], q: [b[4], b[5], b[6], b[7]]};
                if (e.holder && !authority) {
                    // Someone else holds it: show it where they say at once.
                    e.object.position.set(b[1], b[2], b[3]);
                    e.object.quaternion.set(b[4], b[5], b[6], b[7]);
                }
            });
        },

        /**
         * Who holds what: [[key, holder]] for every held body (others are free).
         *
         * @returns {Array[]}
         */
        holds() {
            const out = [];
            bodies.forEach((e) => {
                if (e.holder) {
                    out.push([e.key, e.holder]);
                }
            });
            return out;
        },

        /**
         * Set who holds what (from the authority): a body this visitor held and now someone else holds is given up.
         *
         * @param {Array[]} list [[key, holder]]
         * @param {string} self This visitor's peer id (their own holds read as 'me').
         * @returns {string[]} keys this visitor lost
         */
        setHolds(list, self) {
            const want = new Map((Array.isArray(list) ? list : []).map((h) => [h[0], h[1] === self ? 'me' : h[1]]));
            const lost = [];
            bodies.forEach((e) => {
                const holder = want.get(e.key) || '';
                if (e.holder === 'me' && holder !== 'me') {
                    lost.push(e.key);
                }
                if (holder && e.holder !== holder) {
                    e.holder = holder;
                    e.body.setBodyType(R.RigidBodyType.KinematicPositionBased, true);
                } else if (!holder && e.holder) {
                    e.holder = '';
                    e.body.setBodyType(authority ? R.RigidBodyType.Dynamic : R.RigidBodyType.KinematicPositionBased, true);
                }
            });
            return lost;
        },

        /**
         * The room's shared physical state: plates down, fills, things used up (remove()).
         *
         * @returns {Object} {plates: {id: 1}, fills: {key: n}, used: {key: 1}}
         */
        state() {
            const out = {plates: Object.create(null), fills: Object.create(null), used: Object.create(null)};
            removed.forEach((at, key) => {
                out.used[key] = 1;
            });
            plates.forEach((p, id) => {
                if (p.down) {
                    out.plates[id] = 1;
                }
            });
            bodies.forEach((e) => {
                if (e.settings.container && e.fills) {
                    out.fills[e.key] = e.fills;
                }
            });
            return out;
        },

        /**
         * Take the authority's shared physical state.
         *
         * @param {Object} s {plates, fills, used}
         */
        setState(s) {
            if (!s || typeof s !== 'object') {
                return;
            }
            const own = (o, key) => (o && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, key) ? o[key] : 0);
            plates.forEach((p, id) => setPlate(id, !!own(s.plates, id)));
            bodies.forEach((e) => {
                const n = Number(own(s.fills, e.key)) || 0;
                if (e.settings.container && n !== e.fills) {
                    setFills(e.key, n);
                }
            });
            // Things the authority's room used up, and back (a state without used, from an older browser, changes none).
            if (s.used && typeof s.used === 'object') {
                bodies.forEach((e) => {
                    const gone = !!own(s.used, e.key);
                    if (gone && !removed.has(e.key)) {
                        api.remove(e.key);
                    } else if (!gone && removed.has(e.key) && Date.now() - removed.get(e.key) > USED_GRACE) {
                        api.restore(e.key);
                    }
                });
            }
        },

        /**
         * Set a container's fills (an intent from its holder or the state).
         *
         * @param {string} key
         * @param {number} n
         */
        setFills: setFills,

        /**
         * The weight on each plate now (for tests and the editor's preview).
         *
         * @returns {Object} {id: kg}
         */
        weights() {
            const out = {};
            plates.forEach((p, id) => {
                out[id] = p.weight;
            });
            return out;
        },

        /**
         * Every body's key.
         *
         * @returns {string[]}
         */
        keys() {
            return Array.from(bodies.keys());
        },

        /**
         * A thing the room used up (a remove_object effect): it is let go of and hidden, and its body stops (drawBodies
         * follows the object's visibility).
         *
         * @param {string} key
         * @returns {boolean} whether it was there to remove
         */
        remove(key) {
            const e = bodies.get(key);
            if (!e || e.settings.body === 'fixed' || e.object.visible === false) {
                return false;
            }
            e.holder = '';
            e.object.visible = false;
            removed.set(key, Date.now());
            return true;
        },

        /**
         * A used-up thing comes back (its respawn): where it stood when the room was built, shown, still.
         *
         * @param {string} key
         * @returns {boolean} whether it came back
         */
        restore(key) {
            const e = bodies.get(key);
            if (!e || e.object.visible !== false) {
                return false;
            }
            removed.delete(key);
            sendHome(e);
            e.object.visible = true;
            return true;
        },

        /**
         * Free the engine's world and remove the copies of sets.
         */
        dispose: () => dispose(),

        /**
         * Free everything for good (the viewer stopped): a load() after this, or one still waiting for the engine,
         * builds nothing.
         */
        close() {
            closed = true;
            dispose();
        },
    };

    /**
     * Take objects out of their parents, one pass over each parent's children (removing them one by one searches
     * the children for each: slow for a large set).
     *
     * @param {Object[]} list Object3D
     */
    const removeAll = (list) => {
        const byParent = new Map();
        list.forEach((o) => {
            if (o.parent) {
                if (!byParent.has(o.parent)) {
                    byParent.set(o.parent, new Set());
                }
                byParent.get(o.parent).add(o);
            }
        });
        byParent.forEach((set, parent) => {
            parent.children = parent.children.filter((c) => !set.has(c));
            set.forEach((o) => {
                o.parent = null;
                o.dispatchEvent({type: 'removed'});
                parent.dispatchEvent({type: 'childremoved', child: o});
            });
        });
    };

    /**
     * Free everything.
     */
    function dispose() {
        token++;
        const copies = [];
        bodies.forEach((e) => {
            if (e.water) {
                if (e.water.parent) {
                    e.water.parent.remove(e.water);
                }
                e.water.geometry.dispose();
                e.water.material.dispose();
            }
            if (e.object.userData.vrroomCopy) {
                copies.push(e.object);
            }
        });
        removeAll(copies);
        doors.forEach((d) => {
            d.object.position.copy(d.base);
        });
        bodies.clear();
        removed.clear();
        byCollider.clear();
        plates.clear();
        doors.clear();
        people.clear();
        peopleoff.clear();
        sources.length = 0;
        pressedonce.clear();
        if (world) {
            world.free();
        }
        world = null;
        frame = null;
        acc = 0;
    }

    return api;
};
