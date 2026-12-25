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
 * Staircases for click-to-walk (owner, 2026-11-28): a click anywhere on a staircase (a tread, the rail, its side or
 * underside) takes the walker all the way up or down it, to the landing a step or two past the far end. Keys and the
 * stick are unchanged: one can stop anywhere on a stair by walking.
 *
 * A room's flights are its manifest's 'stairs' ({name, foot, head, width, nodes}: the mesh nodes of the flight, its
 * rails and stringers) when it declares them, else found in its walk mesh: a connected run of walkable triangles
 * steeper than SLOPE between a foot and a head at least RISE apart. Flights whose head and foot meet across a short
 * half-landing (JOIN) are one staircase: one click goes to the top or the bottom of the whole run. What was found in the walk
 * mesh may be a plain slope: isSlope() asks what is drawn there.
 *
 * Pure functions (no three.js), with node tests.
 *
 * @module     vrroomruntime_builtin/stairs
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number} Degrees: a walkable triangle steeper than this is part of a flight. */
export const SLOPE = 20;
/**
 * @var {number} Degrees from foot to head: whatever is gentler is a street, also with steps drawn on it. (The gentlest staircase
 * of our own rooms has 26, the steepest stepped path of a landscape 22.)
 */
export const GENTLE = 24;
/** @var {number} Least height (m) between a flight's foot and head. */
export const RISE = 0.5;
/** @var {number} A click this close (m) to a flight, on any side, counts as a click on it. */
export const NEAR = 0.4;
/** @var {number} How far (m) past the far end the walk ends, on the landing. */
export const ONWARD = 0.7;
// Two flights join (a half-landing or a turn) when one's head is this close (m, across) to the other's foot at the
// same height.
/** @var {number} The join distance. */
export const JOIN = 2.2;
/** @var {number} A walker this close (m, up or down) to a flight's foot or head height is at that end. */
export const LEVEL = 0.6;

/**
 * A flight from its ends and width.
 *
 * @param {Object} raw {name, foot, head, width, nodes}
 * @returns {Object|null} {name, foot, head, width, axis [dx, dz], length, nodes: Set}
 */
const flightOf = (raw) => {
    const foot = raw.foot.map(Number);
    const head = raw.head.map(Number);
    const dx = head[0] - foot[0];
    const dz = head[2] - foot[2];
    const length = Math.hypot(dx, dz);
    if (length < 0.2 || head[1] - foot[1] < RISE) {
        return null;
    }
    return {name: String(raw.name || ''), foot: foot, head: head, width: Math.max(0.3, Number(raw.width) || 1),
        axis: [dx / length, dz / length], length: length, nodes: new Set(Array.isArray(raw.nodes) ? raw.nodes : [])};
};

/**
 * Find the flights in a walk mesh's triangles: steep triangles joined by shared corners (to 1 cm).
 *
 * @param {ArrayLike<number>} tris [ax, ay, az, bx, by, bz, cx, cy, cz, ...]
 * @returns {Object[]} flights
 */
export const flightsFromWalk = (tris) => {
    const steep = Math.cos(SLOPE * Math.PI / 180);
    const parent = [];
    const find = (i) => {
        while (parent[i] !== i) {
            parent[i] = parent[parent[i]];
            i = parent[i];
        }
        return i;
    };
    const corners = new Map();
    const kept = [];
    for (let o = 0; o + 8 < tris.length; o += 9) {
        const ux = tris[o + 3] - tris[o];
        const uy = tris[o + 4] - tris[o + 1];
        const uz = tris[o + 5] - tris[o + 2];
        const wx = tris[o + 6] - tris[o];
        const wy = tris[o + 7] - tris[o + 1];
        const wz = tris[o + 8] - tris[o + 2];
        const nx = uy * wz - uz * wy;
        const ny = uz * wx - ux * wz;
        const nz = ux * wy - uy * wx;
        const len = Math.hypot(nx, ny, nz);
        if (len < 1e-9 || Math.abs(ny) / len >= steep) {
            continue;
        }
        const t = kept.length;
        kept.push(o);
        parent.push(t);
        for (let k = 0; k < 3; k++) {
            const key = [0, 1, 2].map((a) => Math.round(tris[o + k * 3 + a] * 100)).join(',');
            if (corners.has(key)) {
                parent[find(t)] = find(corners.get(key));
            } else {
                corners.set(key, t);
            }
        }
    }
    const groups = new Map();
    kept.forEach((o, t) => {
        const root = find(t);
        if (!groups.has(root)) {
            groups.set(root, []);
        }
        groups.get(root).push(o);
    });
    const flights = [];
    groups.forEach((list) => {
        // Each corner once (triangles share corners).
        const unique = new Map();
        list.forEach((o) => {
            for (let k = 0; k < 3; k++) {
                const p = [tris[o + k * 3], tris[o + k * 3 + 1], tris[o + k * 3 + 2]];
                unique.set(p.map((v) => Math.round(v * 100)).join(','), p);
            }
        });
        const points = Array.from(unique.values());
        const low = Math.min(...points.map((p) => p[1]));
        const high = Math.max(...points.map((p) => p[1]));
        if (high - low < RISE) {
            return;
        }
        const mean = (sel) => [0, 1, 2].map((a) => sel.reduce((sum, p) => sum + p[a], 0) / sel.length);
        const foot = mean(points.filter((p) => p[1] <= low + 0.05));
        const head = mean(points.filter((p) => p[1] >= high - 0.05));
        const dx = head[0] - foot[0];
        const dz = head[2] - foot[2];
        const length = Math.hypot(dx, dz) || 1;
        const across = points.map((p) => (p[0] - foot[0]) * (-dz / length) + (p[2] - foot[2]) * (dx / length));
        const width = Math.max(...across) - Math.min(...across);
        const flight = flightOf({name: 'walk' + flights.length, foot: foot, head: head, width: width});
        if (flight) {
            flights.push(flight);
        }
    });
    return flights;
};

/**
 * Join flights into staircases: a flight whose foot meets another's head (a half-landing or a turn).
 *
 * @param {Object[]} flights
 * @returns {Object[]} staircases {flights: [lowest first], foot, head, nodes: Set}
 */
export const staircases = (flights) => {
    const list = flights.slice().sort((a, b) => a.foot[1] - b.foot[1]);
    const used = new Set();
    const out = [];
    list.forEach((first) => {
        if (used.has(first)) {
            return;
        }
        used.add(first);
        const run = [first];
        const joins = (head, f) => !used.has(f) && Math.abs(f.foot[1] - head[1]) < 0.3
            && Math.hypot(f.foot[0] - head[0], f.foot[2] - head[2]) < JOIN;
        let next = list.find((f) => joins(first.head, f));
        while (next) {
            used.add(next);
            run.push(next);
            const head = next.head;
            next = list.find((f) => joins(head, f));
        }
        const last = run[run.length - 1];
        const nodes = new Set();
        run.forEach((f) => f.nodes.forEach((n) => nodes.add(n)));
        out.push({flights: run, foot: run[0].foot, head: last.head, nodes: nodes});
    });
    return out;
};

/**
 * The room's staircases: declared ones, else those of its walk mesh.
 *
 * @param {Object[]|undefined} declared The manifest's 'stairs'.
 * @param {ArrayLike<number>|null} tris The walk mesh's triangles, or null.
 * @returns {Object[]} staircases
 */
export const roomStairs = (declared, tris) => {
    if (Array.isArray(declared) && declared.length) {
        return staircases(declared.map(flightOf).filter(Boolean));
    }
    const flights = tris ? flightsFromWalk(tris) : [];
    return staircases(flights);
};

/**
 * Where on a flight a point is: along (0 at the foot, length at the head), across (from the middle line) and the
 * height of the flight's walking line there.
 *
 * @param {Object} f A flight.
 * @param {number[]} p [x, y, z]
 * @returns {{along: number, across: number, surface: number}}
 */
const placeOn = (f, p) => {
    const rx = p[0] - f.foot[0];
    const rz = p[2] - f.foot[2];
    const along = rx * f.axis[0] + rz * f.axis[1];
    const across = Math.abs(rx * -f.axis[1] + rz * f.axis[0]);
    const share = Math.max(0, Math.min(1, along / f.length));
    return {along: along, across: across, surface: f.foot[1] + (f.head[1] - f.foot[1]) * share};
};

/**
 * The staircase a click hit, or null: a hit on one of its nodes, or a point on or beside a flight (within NEAR), at
 * the height of its treads or below them as far as its underside (a floor point well below a flight is floor).
 *
 * @param {Object[]} stairs roomStairs().
 * @param {number[]} p The hit point [x, y, z].
 * @param {string[]} [names] Names of the hit node and its ancestors.
 * @returns {Object|null} the staircase
 */
export const stairAt = (stairs, p, names = []) => stairs.find((s) => (names.some((n) => s.nodes.has(n)))
    || s.flights.some((f) => {
        const at = placeOn(f, p);
        return at.along >= -NEAR && at.along <= f.length + NEAR && at.across <= f.width / 2 + NEAR
            && p[1] >= at.surface - 0.9 && p[1] <= at.surface + 1.6;
    })) || null;

/** @var {number} Places along a flight where isSlope() asks how what is drawn there lies. */
const ASKED = 7;

/**
 * Whether a staircase is a plain slope (a hillside, a ramp, a gangplank): what is drawn on it is tilted, where stairs have
 * level treads; or it is gentler from foot to head than any stairs. A click there is a click on the ground.
 *
 * @param {Object} s The staircase.
 * @param {Function} tiltAt (x, y, z) => how far from level what is drawn there lies (degrees), or null: nothing there.
 * @returns {boolean}
 */
export const isSlope = (s, tiltAt) => {
    // Steep in places only: a street, whatever is drawn on it. Stairs are steep from foot to head.
    if (s.flights.every((f) => Math.atan2(f.head[1] - f.foot[1], f.length) * 180 / Math.PI < GENTLE)) {
        return true;
    }
    let asked = 0;
    let tilted = 0;
    s.flights.forEach((f) => {
        const steep = Math.atan2(f.head[1] - f.foot[1], f.length) * 180 / Math.PI;
        for (let i = 1; i <= ASKED; i++) {
            const at = [0, 1, 2].map((a) => f.foot[a] + (f.head[a] - f.foot[a]) * i / (ASKED + 1));
            const tilt = tiltAt(at[0], at[1], at[2]);
            if (tilt !== null) {
                asked++;
                tilted += tilt > steep / 2 ? 1 : 0;
            }
        }
    });
    return tilted > asked / 2;
};

/**
 * The flight a click belongs to: the one it is nearest to, beside, past its ends and in height.
 *
 * @param {Object[]} flights
 * @param {number[]} p The hit point.
 * @returns {Object}
 */
const flightAt = (flights, p) => {
    const off = (f) => {
        const at = placeOn(f, p);
        return Math.max(0, at.across - f.width / 2) + Math.max(0, -at.along, at.along - f.length) + Math.abs(p[1] - at.surface);
    };
    return flights.reduce((best, f) => (off(f) < off(best) ? f : best));
};

/**
 * Whether somebody stands on a flight, neither at its foot nor at its head.
 *
 * @param {Object} f A flight.
 * @param {number[]} walker The walker's feet.
 * @returns {boolean}
 */
const isPartWay = (f, walker) => {
    const at = placeOn(f, walker);
    return at.along > NEAR && at.along < f.length - NEAR && at.across <= f.width / 2 + NEAR
        && Math.abs(walker[1] - at.surface) <= LEVEL;
};

/**
 * Where a click on a staircase takes the walker: up when the walker is at its foot's level, down at its head's,
 * and from part way up towards the end nearer the click (a click above goes up).
 *
 * @param {Object} s The staircase.
 * @param {number[]} walker The walker's feet [x, y, z].
 * @param {number[]} click The hit point.
 * @returns {{dir: string, goal: number[], face: number[]}}
 */
export const stairTarget = (s, walker, click) => {
    const atfoot = Math.abs(walker[1] - s.foot[1]);
    const athead = Math.abs(walker[1] - s.head[1]);
    // The click's height on the flight against the walker's.
    // On a short slope both ends are near in height, so where one stands on it counts first. Both are then taken on the
    // flight's line: the ground may sag under it.
    const partway = s.flights.find((f) => isPartWay(f, walker));
    const rise = placeOn(flightAt(s.flights, click), click).surface - (partway ? placeOn(partway, walker).surface : walker[1]);
    let dir;
    // Within a millimetre of LEVEL counts as LEVEL: half way up a flight that rises exactly 2 x LEVEL rounding made one
    // end look nearer, and the click was never asked.
    const near = LEVEL + 0.001;
    if (!partway && atfoot <= near && athead > near) {
        dir = 'up';
    } else if (!partway && athead <= near && atfoot > near) {
        dir = 'down';
    } else if (Math.abs(rise) > 0.05) {
        // Part way up, or a short flight whose two ends are both near: towards the end the click is nearer to.
        dir = rise > 0 ? 'up' : 'down';
    } else {
        // Level with the click: to the other end from the one the walker is at.
        dir = atfoot <= athead ? 'up' : 'down';
    }
    if (dir === 'up') {
        const last = s.flights[s.flights.length - 1];
        const goal = [s.head[0] + last.axis[0] * ONWARD, s.head[1], s.head[2] + last.axis[1] * ONWARD];
        return {dir: dir, goal: goal, face: [goal[0] + last.axis[0], goal[1], goal[2] + last.axis[1]]};
    }
    const first = s.flights[0];
    const goal = [s.foot[0] - first.axis[0] * ONWARD, s.foot[1], s.foot[2] - first.axis[1] * ONWARD];
    return {dir: dir, goal: goal, face: [goal[0] - first.axis[0], goal[1], goal[2] - first.axis[1]]};
};

/**
 * Which way a click on a staircase would go, for the pointer's hint.
 *
 * @param {Object} s The staircase.
 * @param {number[]} walker The walker's feet.
 * @param {number[]} click The point under the pointer.
 * @returns {string} 'up' or 'down'
 */
export const stairDirection = (s, walker, click) => stairTarget(s, walker, click).dir;
