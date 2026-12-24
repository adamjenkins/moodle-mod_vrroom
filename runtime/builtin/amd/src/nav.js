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
 * Walking paths that go round furniture: a navigation grid over the room's floor and A* on it.
 *
 * The grid has CELL-metre columns over the room's bounds (larger cells when there would be more than
 * MAXCELLS). Each column holds one node per floor under its centre: the walk mesh's surfaces (up to
 * MAXLEVELS, from the top down: upper levels, stairs and ramps included), or the flat floor at y = 0 in
 * a room without a walk mesh. A node is blocked when an obstacle (a triangle of the room, a prop or a
 * model, or a station post) comes within CLEAR metres of its centre between BAND_LOW and BAND_HIGH
 * above its floor: the heights of the walker's own obstacle rays (controls.js WALKHEIGHTS), so a stair
 * riser or a rug never blocks and a table, a wall or a counter does. Two nodes of neighbouring columns
 * are joined when their floors are within a walking step; diagonals only when both sides are free (on a walk
 * mesh cut back from the room, 'walkclear', a side off the mesh counts as free: only a blocked side is a corner).
 *
 * The obstacles' triangles are rasterised into the grid once per room (no raycasts), in slices of
 * SLICE ms in idle time, so a large room never stalls a frame. The grid is rebuilt only when the walk
 * mesh, the bounds or the set of obstacles really change; meanwhile the old grid of the same room is
 * still used. Until a grid exists findPath() returns null and the walker walks straight, as before.
 *
 * Floors join through stairs and ramps on their own: a stair's treads are nodes of their columns (the
 * walk mesh covers them), neighbouring treads are within a step (WALK_STEP 0.35 m) of each other, and a
 * riser (under BAND_LOW above the tread below) never blocks, so A* walks up and down the flights. Two
 * floors that the walk mesh does not join (a pack room's link pads) have no path between them.
 *
 * viewSpots() offers the free spots at a viewing distance from a station's content (controls.js
 * walkToView), so a walk to a station ends in front of it, never with the nose against it.
 *
 * @module     vrroomruntime_builtin/nav
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number} Edge of a grid column (m). */
const CELL = 0.25;
/** @var {number} Most columns in one grid. */
const MAXCELLS = 200000;
/** @var {number} Free space a node needs around its centre (m): the walker's radius. */
const CLEAR = 0.3;
/** @var {number} Lowest obstacle height above a node's floor that blocks it (m). */
const BAND_LOW = 0.4;
/** @var {number} Highest obstacle height above a node's floor that blocks it (m). */
const BAND_HIGH = 1.2;
// Extra path cost (m) of a cell next to an edge (a wall, the mesh's edge) and of the band beyond it: paths keep to the
// middle of doors and corridors, so the walker has room to pass corners (owner, 2026-11-28).
/** @var {number[]} Edge costs. */
const EDGE_COST = [0.4, 0.15];
/** @var {number} Spacing (m) of the walk-mesh tests along a step from cell to cell (the walker's moves are about this). */
const LINK_SAMPLE = 0.04;
/** @var {number} A straightened segment keeps this far (m) to each side on free floor, or the path keeps its turns. */
const LINE_MARGIN = 0.15;

/** @var {number} How much walk floor round a route point is enough (m): nearer an edge, the point is settled. */
const EDGE_REACH = 0.15;

/** @var {number} Step of the look for the walk floor's edge round a route point (m). */
const EDGE_STEP = 0.05;

/** @var {number} How much higher or lower a settled route point may be than its node (m): the same floor, no step. */
const SETTLE_LEVEL = 0.02;
/** @var {number} Least clearance (m) kept from a room's own geometry when its walk mesh is already cut back. */
const MIN_CLEAR = 0.05;
/** @var {number} How far (m) above and below a ray's height an obstacle still counts as in its way. */
const RAY_SLACK = 0.05;
/** @var {Object} Heights (m) of the walker's obstacle rays (controls.js WALKHEIGHTS and STEPHEIGHTS). */
const DEFAULT_RAYS = {walk: [0.5, 1.1], flat: [0.4, 1.1]};
/** @var {number} Least height between two floors of one column (m). */
const LEVELGAP = 0.6;
/** @var {number} Most floors in one column. */
const MAXLEVELS = 4;
/** @var {number} Milliseconds of building between two pauses. */
const SLICE = 8;
/** @var {number} How far from a wanted point a free node may be found (m). */
const SNAP = 1.5;
/** @var {number} How far (m) from its post in the grid a character may have gone by now (without()). */
const OWN = 0.7;
/** @var {number} A snapped node is on the wanted point's level when its floor is this close (m). */
const SNAPLEVEL = 0.8;
/** @var {number} Bounds are shrunk by this margin, as in controls.js (m). */
const MARGIN = 0.3;
/** @var {number} Most triangles rasterised per room; beyond it, obstacles are left to the walker's rays. */
const MAXTRIANGLES = 2000000;

/**
 * Wait for idle time (or the next task where there is no idle callback).
 *
 * @returns {Promise}
 */
const pause = () => new Promise((resolve) => {
    if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
        window.requestIdleCallback(() => resolve(), {timeout: 200});
    } else {
        window.setTimeout(resolve, 0);
    }
});

/**
 * The current time in milliseconds.
 *
 * @returns {number}
 */
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/**
 * A key of the bounds' values.
 *
 * @param {Object|null} b {min, max}
 * @returns {string}
 */
const boundsKey = (b) => (b && b.min && b.max ? [b.min[0], b.min[1], b.min[2], b.max[0], b.max[1], b.max[2]].join(',') : '');

/**
 * A key of the posts' places.
 *
 * @param {Object[]} list [{x, z, r, y0, y1}]
 * @returns {string}
 */
const postsKey = (list) => (list || [])
    .map((p) => [p.x, p.z, p.r, p.y0, p.y1].map((v) => Number(v).toFixed(2)).join(':')).join('|');

/**
 * Whether two lists hold the same meshes in the same order.
 *
 * @param {Object[]} a List.
 * @param {Object[]} b List.
 * @returns {boolean}
 */
const sameList = (a, b) => a === b || (!!a && !!b && a.length === b.length && a.every((m, i) => m === b[i]));

// Scratch for the closest point of a triangle: [x, z].
const closestpoint = [0, 0];

/**
 * Squared distance from (px, pz) to the segment a-b on the floor plane; the closest point goes to closestpoint.
 *
 * @param {number} px Point x.
 * @param {number} pz Point z.
 * @param {number} ax A x.
 * @param {number} az A z.
 * @param {number} bx B x.
 * @param {number} bz B z.
 * @returns {number}
 */
const segmentDistance2 = (px, pz, ax, az, bx, bz) => {
    const dx = bx - ax;
    const dz = bz - az;
    const l2 = dx * dx + dz * dz;
    let t = l2 > 1e-12 ? ((px - ax) * dx + (pz - az) * dz) / l2 : 0;
    t = Math.max(0, Math.min(1, t));
    const qx = ax + dx * t;
    const qz = az + dz * t;
    closestpoint[0] = qx;
    closestpoint[1] = qz;
    return (px - qx) * (px - qx) + (pz - qz) * (pz - qz);
};

/**
 * Squared distance from (px, pz) to a triangle seen from above (0 inside it); the closest point goes
 * to closestpoint.
 *
 * @param {number} px Point x.
 * @param {number} pz Point z.
 * @param {Float64Array} t Triangle [ax, ay, az, bx, by, bz, cx, cy, cz].
 * @returns {number}
 */
const triangleDistance2 = (px, pz, t) => {
    const ax = t[0];
    const az = t[2];
    const bx = t[3];
    const bz = t[5];
    const cx = t[6];
    const cz = t[8];
    const area = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
    if (Math.abs(area) > 1e-10) {
        const d1 = (bx - ax) * (pz - az) - (bz - az) * (px - ax);
        const d2 = (cx - bx) * (pz - bz) - (cz - bz) * (px - bx);
        const d3 = (ax - cx) * (pz - cz) - (az - cz) * (px - cx);
        const negative = d1 < 0 || d2 < 0 || d3 < 0;
        const positive = d1 > 0 || d2 > 0 || d3 > 0;
        if (!(negative && positive)) {
            closestpoint[0] = px;
            closestpoint[1] = pz;
            return 0;
        }
    }
    let best = segmentDistance2(px, pz, ax, az, bx, bz);
    let qx = closestpoint[0];
    let qz = closestpoint[1];
    const second = segmentDistance2(px, pz, bx, bz, cx, cz);
    if (second < best) {
        best = second;
        qx = closestpoint[0];
        qz = closestpoint[1];
    }
    const third = segmentDistance2(px, pz, cx, cz, ax, az);
    if (third < best) {
        best = third;
        qx = closestpoint[0];
        qz = closestpoint[1];
    }
    closestpoint[0] = qx;
    closestpoint[1] = qz;
    return best;
};

/**
 * The height range of an upright triangle on the vertical line through a point of its plan: the heights where its
 * edges pass (within 2 cm in plan) over the point, or null when fewer than two do (then its whole height counts).
 *
 * @param {Float64Array} tri The triangle's corners [x, y, z] × 3.
 * @param {number} cx X of the point.
 * @param {number} cz Z of the point.
 * @returns {number[]|null} [low, high]
 */
export const uprightRange = (tri, cx, cz) => {
    const ys = [];
    for (let e = 0; e < 3; e++) {
        const a = e * 3;
        const b = ((e + 1) % 3) * 3;
        const dx = tri[b] - tri[a];
        const dz = tri[b + 2] - tri[a + 2];
        const length = dx * dx + dz * dz;
        const t = length > 1e-12 ? Math.max(0, Math.min(1, ((cx - tri[a]) * dx + (cz - tri[a + 2]) * dz) / length)) : 0;
        if (Math.hypot(tri[a] + dx * t - cx, tri[a + 2] + dz * t - cz) < 0.02) {
            ys.push(tri[a + 1] + (tri[b + 1] - tri[a + 1]) * t);
        }
    }
    return ys.length >= 2 ? [Math.min(...ys), Math.max(...ys)] : null;
};

/**
 * Make the navigation of the current room.
 *
 * Options: obstacles() → THREE.Mesh[] (as controls.js), posts() → [{x, z, r, y0, y1}], walkmesh() → the walk
 * API or null, bounds() → {min, max} or null, step (highest step between neighbouring nodes, m), clear (the
 * walker's radius, m; default CLEAR: a person; a cat's is 0.15), high (how high the walker is, m: whatever is above BAND_LOW
 * and below that blocks it, a level beam too; default: what the rays meet), edges (true: floor is needed as far as clear to
 * each side as well: somebody broad does not cross a narrow bridge).
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} options Options.
 * @returns {Object} {ensure(), isReady(), freeAt(point), findPath(from, to, opts), viewSpots(target, opts), dispose()}
 */
export const createNav = (THREE, options) => {
    const obstacles = typeof options.obstacles === 'function' ? options.obstacles : () => [];
    const posts = typeof options.posts === 'function' ? options.posts : () => [];
    const walkmesh = typeof options.walkmesh === 'function' ? options.walkmesh : () => null;
    const bounds = typeof options.bounds === 'function' ? options.bounds : () => null;
    const step = Number.isFinite(options.step) ? options.step : 0.35;
    const radius = Number.isFinite(options.clear) && options.clear > 0 ? options.clear : CLEAR;
    // The heights the walker's own rays look at (controls.js), and how far the room's walk mesh is already cut
    // back from its own geometry ('walkclear': then only what is nearer than CLEAR less that blocks a node).
    // By default the heights of controls.js: knee 0.5 and chest 1.1 on a walk mesh, 0.4 and 1.1 on a flat floor.
    const high = Number(options.high) > 0 ? Number(options.high) : 0;
    const meets = typeof options.rays === 'function' ? options.rays
        : () => (walkmesh() ? DEFAULT_RAYS.walk : DEFAULT_RAYS.flat);
    const rays = high ? () => null : meets;
    const walkclear = typeof options.walkclear === 'function' ? options.walkclear : () => 0;
    // Without isRoom every obstacle counts as the room's own (a caller that adds props tells them apart).
    const isRoom = typeof options.isRoom === 'function' ? options.isRoom : () => true;
    let grid = null;
    let building = null;
    let disposed = false;

    /**
     * What the grid is made of now.
     *
     * @returns {Object} {wm, list, postkey, boundskey, b}
     */
    const wanted = () => {
        const b = bounds();
        const cut = Number(walkclear()) || 0;
        const heights = rays();
        return {wm: walkmesh() || null, list: (obstacles() || []).slice(), postlist: posts() || [],
            postkey: postsKey(posts()), boundskey: boundsKey(b) + '|' + cut + '|' + (heights || []).join(','), b: b,
            cut: cut, rays: Array.isArray(heights) && heights.length ? heights.slice() : null};
    };

    /**
     * Whether a grid key is for the same room (walk mesh and bounds).
     *
     * @param {Object} k Key.
     * @param {Object} w Wanted.
     * @returns {boolean}
     */
    const sameRoom = (k, w) => !!k && k.wm === w.wm && k.boundskey === w.boundskey;

    /**
     * Whether a grid key is what is wanted.
     *
     * @param {Object} k Key.
     * @param {Object} w Wanted.
     * @returns {boolean}
     */
    const sameAll = (k, w) => sameRoom(k, w) && k.postkey === w.postkey && sameList(k.list, w.list);

    /**
     * The world-space vertex positions of a mesh (and of each instance of an instanced mesh).
     *
     * @param {Object} mesh THREE.Mesh.
     * @returns {Object[]} [{positions: Float32Array, index: ArrayLike|null, count}]
     */
    const worldCopies = (mesh) => {
        const geometry = mesh.geometry;
        const attribute = geometry && geometry.attributes ? geometry.attributes.position : null;
        if (!attribute) {
            return [];
        }
        mesh.updateWorldMatrix(true, false);
        const index = geometry.index ? geometry.index.array : null;
        const count = index ? geometry.index.count : attribute.count;
        const matrices = [];
        if (mesh.isInstancedMesh && mesh.instanceMatrix) {
            const local = new THREE.Matrix4();
            for (let i = 0; i < mesh.count; i++) {
                mesh.getMatrixAt(i, local);
                matrices.push(new THREE.Matrix4().multiplyMatrices(mesh.matrixWorld, local));
            }
        } else {
            matrices.push(mesh.matrixWorld);
        }
        const v = new THREE.Vector3();
        // A skinned or morphed mesh is drawn (and hit by rays) where its bones and morphs put each vertex, not at
        // its stored position: read it as three.js's raycast does.
        const deformed = !!(mesh.isSkinnedMesh || (geometry.morphAttributes && geometry.morphAttributes.position))
            && typeof mesh.getVertexPosition === 'function';
        if (deformed && mesh.isSkinnedMesh && mesh.skeleton) {
            mesh.skeleton.bones.forEach((bone) => bone.updateWorldMatrix(true, false));
            mesh.skeleton.update();
        }
        return matrices.map((matrix) => {
            const positions = new Float32Array(attribute.count * 3);
            for (let i = 0; i < attribute.count; i++) {
                if (deformed) {
                    mesh.getVertexPosition(i, v).applyMatrix4(matrix);
                } else {
                    v.fromBufferAttribute(attribute, i).applyMatrix4(matrix);
                }
                positions[i * 3] = v.x;
                positions[i * 3 + 1] = v.y;
                positions[i * 3 + 2] = v.z;
            }
            return {positions: positions, index: index, count: count};
        });
    };

    /**
     * Build a grid (in slices of idle time).
     *
     * @param {Object} k What it is made of (see wanted()).
     * @param {Object} token {cancelled}
     * @returns {Promise<Object|null>} the grid, or null (cancelled, or nothing to walk on)
     */
    // eslint-disable-next-line complexity
    const build = async(k, token) => {
        const b = k.b;
        if (!b || !b.min || !b.max) {
            return null;
        }
        const minx = b.min[0] + MARGIN;
        const minz = b.min[2] + MARGIN;
        const width = b.max[0] - MARGIN - minx;
        const depth = b.max[2] - MARGIN - minz;
        if (!(width > 0) || !(depth > 0)) {
            return null;
        }
        let cell = CELL;
        if (Math.ceil(width / cell) * Math.ceil(depth / cell) > MAXCELLS) {
            cell = Math.sqrt(width * depth / MAXCELLS) * 1.02;
        }
        const nx = Math.max(1, Math.ceil(width / cell));
        const nz = Math.max(1, Math.ceil(depth / cell));
        const columns = nx * nz;
        const start = new Int32Array(columns + 1);
        const heights = [];
        const top = Number(b.max[1]) + 2;
        let clock = now();
        // The floors of each column.
        for (let iz = 0; iz < nz; iz++) {
            for (let ix = 0; ix < nx; ix++) {
                const column = iz * nx + ix;
                start[column] = heights.length;
                if (!k.wm) {
                    heights.push(0);
                    continue;
                }
                const x = minx + (ix + 0.5) * cell;
                const z = minz + (iz + 0.5) * cell;
                let y = Number.isFinite(top) ? top : 1000;
                for (let level = 0; level < MAXLEVELS; level++) {
                    const h = k.wm.heightBelow(x, z, y);
                    if (h === null) {
                        break;
                    }
                    heights.push(h);
                    y = h - LEVELGAP;
                }
            }
            if (now() - clock > SLICE) {
                await pause();
                clock = now();
                if (token.cancelled) {
                    return null;
                }
            }
        }
        start[columns] = heights.length;
        const nodes = heights.length;
        if (!nodes) {
            return null;
        }
        const nodey = Float32Array.from(heights);
        const nodecolumn = new Int32Array(nodes);
        let floormin = Infinity;
        let floormax = -Infinity;
        for (let c = 0; c < columns; c++) {
            for (let n = start[c]; n < start[c + 1]; n++) {
                nodecolumn[n] = c;
                floormin = Math.min(floormin, nodey[n]);
                floormax = Math.max(floormax, nodey[n]);
            }
        }
        const blocked = new Uint8Array(nodes);
        const near = new Uint8Array(nodes);
        const lowest = floormin + Math.min(BAND_LOW, ...(k.rays || [BAND_LOW])) - RAY_SLACK;
        const highest = floormax + Math.max(high || BAND_HIGH, ...(k.rays || [BAND_HIGH])) + RAY_SLACK;
        const tri = new Float64Array(9);
        // Whether an obstacle from lo to hi (absolute heights) is in the way of a node at floor y: across one of the
        // walker's rays when they are known (what the walker itself meets), else across the band.
        const inWay = k.rays
            ? (lo, hi, y) => k.rays.some((h) => hi >= y + h - RAY_SLACK && lo <= y + h + RAY_SLACK)
            : (lo, hi, y) => hi >= y + BAND_LOW && lo <= y + (high || BAND_HIGH);
        // The clearance kept from the triangle being blocked: less for the room's own geometry when its walk mesh
        // is cut back already.
        let clear = radius;

        /**
         * Block the nodes a triangle (in tri) comes near.
         */
        const blockTriangle = () => {
            const ymin = Math.min(tri[1], tri[4], tri[7]);
            const ymax = Math.max(tri[1], tri[4], tri[7]);
            if (ymax < lowest || ymin > highest) {
                return;
            }
            const ux = tri[3] - tri[0];
            const uy = tri[4] - tri[1];
            const uz = tri[5] - tri[2];
            const wx = tri[6] - tri[0];
            const wy = tri[7] - tri[1];
            const wz = tri[8] - tri[2];
            const normalx = uy * wz - uz * wy;
            const normaly = uz * wx - ux * wz;
            const normalz = ux * wy - uy * wx;
            const length = Math.hypot(normalx, normaly, normalz);
            if (length < 1e-12) {
                return;
            }
            // A steep face (a wall) counts over its whole height; a flatter one only near its height there. Against
            // the walker's rays a face within about 18° of level never counts: a level ray runs along it, as over
            // a rug, a low platform or a table top.
            if (k.rays && Math.abs(normaly) / length > 0.95) {
                return;
            }
            const upright = Math.abs(normaly) / length < 0.2;
            const slope = upright ? 0 : Math.hypot(normalx, normalz) / Math.abs(normaly);
            // Within clear a node is blocked; on a cut-back walk mesh, between clear and the walker's whole radius it is
            // only "near" (the mesh may not be cut round this piece: a stair's newel post, a rail).
            const outer = Math.max(clear, radius);
            const ix0 = Math.max(0, Math.floor((Math.min(tri[0], tri[3], tri[6]) - outer - minx) / cell));
            const ix1 = Math.min(nx - 1, Math.floor((Math.max(tri[0], tri[3], tri[6]) + outer - minx) / cell));
            const iz0 = Math.max(0, Math.floor((Math.min(tri[2], tri[5], tri[8]) - outer - minz) / cell));
            const iz1 = Math.min(nz - 1, Math.floor((Math.max(tri[2], tri[5], tri[8]) + outer - minz) / cell));
            for (let iz = iz0; iz <= iz1; iz++) {
                const pz = minz + (iz + 0.5) * cell;
                for (let ix = ix0; ix <= ix1; ix++) {
                    const column = iz * nx + ix;
                    const first = start[column];
                    const last = start[column + 1];
                    if (first === last) {
                        continue;
                    }
                    const px = minx + (ix + 0.5) * cell;
                    const d2 = triangleDistance2(px, pz, tri);
                    if (d2 > outer * outer) {
                        continue;
                    }
                    const inside = d2 <= clear * clear;
                    let lo = ymin;
                    let hi = ymax;
                    if (upright) {
                        // A wall's big triangles round a door: only the triangle's own height at this point of the wall
                        // counts, not its whole height (VR EnvRooms, 2026-11-28).
                        const range = uprightRange(tri, closestpoint[0], closestpoint[1]);
                        if (range) {
                            lo = range[0];
                            hi = range[1];
                        }
                    }
                    if (!upright) {
                        const y = tri[1] - (normalx * (closestpoint[0] - tri[0]) + normalz * (closestpoint[1] - tri[2])) / normaly;
                        const spread = 2 * outer * slope;
                        lo = Math.max(ymin, y - spread);
                        hi = Math.min(ymax, y + spread);
                    }
                    for (let n = first; n < last; n++) {
                        if (!blocked[n] && inWay(lo, hi, nodey[n])) {
                            (inside ? blocked : near)[n] = 1;
                        }
                    }
                }
            }
        };

        let triangles = 0;
        for (const mesh of k.list) {
            if (!mesh || !mesh.isMesh) {
                continue;
            }
            clear = k.cut > 0 && isRoom(mesh) ? Math.max(MIN_CLEAR, radius - k.cut) : radius;
            const copies = worldCopies(mesh);
            for (const copy of copies) {
                const {positions, index, count} = copy;
                for (let i = 0; i + 2 < count; i += 3) {
                    for (let corner = 0; corner < 3; corner++) {
                        const vertex = index ? index[i + corner] : i + corner;
                        tri[corner * 3] = positions[vertex * 3];
                        tri[corner * 3 + 1] = positions[vertex * 3 + 1];
                        tri[corner * 3 + 2] = positions[vertex * 3 + 2];
                    }
                    blockTriangle();
                    triangles++;
                    if (triangles % 512 === 0 && now() - clock > SLICE) {
                        await pause();
                        clock = now();
                    }
                    if (token.cancelled) {
                        return null;
                    }
                    if (triangles > MAXTRIANGLES) {
                        break;
                    }
                }
            }
            if (triangles > MAXTRIANGLES) {
                break;
            }
        }
        // Station posts: upright cylinders. What each one alone closes is kept (postnodes): a character is a post itself, and
        // not in its own way (findPath()'s own).
        const postnodes = [];
        (k.postlist || []).forEach((post) => {
            const closes = [];
            postnodes.push({x: Number(post.x), z: Number(post.z), closes: closes});
            const reach = Number(post.r) + radius;
            if (!Number.isFinite(reach)) {
                return;
            }
            const ix0 = Math.max(0, Math.floor((post.x - reach - minx) / cell));
            const ix1 = Math.min(nx - 1, Math.floor((post.x + reach - minx) / cell));
            const iz0 = Math.max(0, Math.floor((post.z - reach - minz) / cell));
            const iz1 = Math.min(nz - 1, Math.floor((post.z + reach - minz) / cell));
            for (let iz = iz0; iz <= iz1; iz++) {
                for (let ix = ix0; ix <= ix1; ix++) {
                    const px = minx + (ix + 0.5) * cell;
                    const pz = minz + (iz + 0.5) * cell;
                    if (Math.hypot(px - post.x, pz - post.z) > reach) {
                        continue;
                    }
                    const column = iz * nx + ix;
                    for (let n = start[column]; n < start[column + 1]; n++) {
                        if (inWay(post.y0, post.y1, nodey[n]) && blocked[n] !== 1) {
                            // 2: closed by a post, not by the room.
                            blocked[n] = 2;
                            closes.push(n);
                        }
                    }
                }
            }
        });
        if (options.edges && k.wm) {
            const by = Math.max(1, Math.round(radius / cell));
            const hasFloor = (ix, iz, y) => {
                if (ix < 0 || iz < 0 || ix >= nx || iz >= nz) {
                    return false;
                }
                const column = iz * nx + ix;
                for (let n = start[column]; n < start[column + 1]; n++) {
                    if (Math.abs(nodey[n] - y) <= step) {
                        return true;
                    }
                }
                return false;
            };
            for (let n = 0; n < nodes; n++) {
                const ix = nodecolumn[n] % nx;
                const iz = (nodecolumn[n] - ix) / nx;
                if (!blocked[n] && !(hasFloor(ix + by, iz, nodey[n]) && hasFloor(ix - by, iz, nodey[n])
                        && hasFloor(ix, iz + by, nodey[n]) && hasFloor(ix, iz - by, nodey[n]))) {
                    blocked[n] = 1;
                }
                if (n % 2048 === 2047 && now() - clock > SLICE) {
                    await pause();
                    clock = now();
                    if (token.cancelled) {
                        return null;
                    }
                }
            }
        }
        return {
            key: k, minx: minx, minz: minz, cell: cell, nx: nx, nz: nz, start: start, nodey: nodey,
            nodecolumn: nodecolumn, blocked: blocked, near: near, nodes: nodes, postnodes: postnodes,
            g: new Float32Array(nodes), parent: new Int32Array(nodes), seen: new Uint32Array(nodes),
            closed: new Uint32Array(nodes), stamp: 0,
        };
    };

    /**
     * Start building the grid wanted now unless it exists or is on its way.
     *
     * @returns {Object|null} the grid to use now (possibly the old one of the same room), or null
     */
    const ensure = () => {
        if (disposed) {
            return null;
        }
        const w = wanted();
        if (grid && sameAll(grid.key, w)) {
            return grid;
        }
        if (!building || !sameAll(building.key, w)) {
            if (building) {
                building.token.cancelled = true;
            }
            const token = {cancelled: false};
            const job = {key: w, token: token};
            building = job;
            build(w, token).then((made) => {
                if (building === job) {
                    building = null;
                }
                if (!token.cancelled && !disposed) {
                    grid = made;
                    if (!made) {
                        // Nothing to walk on: remember that, so it is not built again and again.
                        grid = {key: w, empty: true};
                    }
                }
                return undefined;
            }).catch(() => {
                if (building === job) {
                    building = null;
                }
            });
        }
        // Meanwhile the old grid of the same room still serves.
        return grid && !grid.empty && sameRoom(grid.key, w) ? grid : null;
    };

    /**
     * Whether a column has a blocked node on a floor within a step of y.
     *
     * @param {Object} gr Grid.
     * @param {number} ix Column x.
     * @param {number} iz Column z.
     * @param {number} y Floor height.
     * @param {number} within Largest height difference.
     * @returns {boolean}
     */
    const blockedAt = (gr, ix, iz, y, within) => {
        if (ix < 0 || iz < 0 || ix >= gr.nx || iz >= gr.nz) {
            return false;
        }
        const column = iz * gr.nx + ix;
        for (let n = gr.start[column]; n < gr.start[column + 1]; n++) {
            if (gr.blocked[n] && Math.abs(gr.nodey[n] - y) <= within) {
                return true;
            }
        }
        return false;
    };

    /**
     * Whether a diagonal step cuts a corner. Both sides must be free; on a walk mesh already cut back from the room
     * ('walkclear') a side off the mesh is no corner (the cut keeps the room away): only a side blocked by
     * something is.
     *
     * @param {Object} gr Grid.
     * @param {number[]} found The free nodes of the four straight neighbours (+x, -x, +z, -z), or -1.
     * @param {number} ix Column x.
     * @param {number} iz Column z.
     * @param {number} dx Step in x (±1).
     * @param {number} dz Step in z (±1).
     * @param {number} y Floor height.
     * @returns {boolean}
     */
    const cutsCorner = (gr, found, ix, iz, dx, dz, y) => {
        const side1 = found[dx > 0 ? 0 : 1];
        const side2 = found[dz > 0 ? 2 : 3];
        const cut = gr.key && gr.key.cut > 0;
        const corner1 = side1 < 0 && (!cut || blockedAt(gr, ix + dx, iz, y, step));
        const corner2 = side2 < 0 && (!cut || blockedAt(gr, ix, iz + dz, y, step));
        if (corner1 || corner2) {
            return true;
        }
        // With a side off the mesh, the diagonal itself must stay on the walk mesh (the walker cannot leave it).
        if (cut && (side1 < 0 || side2 < 0)) {
            return !onWalk(gr, gr.minx + (ix + 0.5 + dx / 2) * gr.cell, gr.minz + (iz + 0.5 + dz / 2) * gr.cell, y);
        }
        return false;
    };

    /**
     * Whether a straight walk from a to b stays on the grid's walk mesh (every LINK_SAMPLE m; true without a walk mesh).
     *
     * @param {Object} gr Grid.
     * @param {number[]} a [x, y, z]
     * @param {number[]} b [x, y, z]
     * @returns {boolean}
     */
    const segmentOnWalk = (gr, a, b) => {
        if (!gr.key || !gr.key.wm) {
            return true;
        }
        const samples = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / LINK_SAMPLE));
        for (let i = 1; i <= samples; i++) {
            const f = i / samples;
            if (!onWalk(gr, a[0] + (b[0] - a[0]) * f, a[2] + (b[2] - a[2]) * f, a[1] + (b[1] - a[1]) * f)) {
                return false;
            }
        }
        return true;
    };

    /**
     * Whether the walker can step from a node to its neighbour on the walk mesh (no gap between them: a row cut back
     * from its riser, a mesh's notch). Worked out when first asked and kept per grid; always true without a walk mesh.
     *
     * @param {Object} gr Grid.
     * @param {number} n From node.
     * @param {number} m To node.
     * @param {number} k Which of the eight neighbours.
     * @returns {boolean}
     */
    const linked = (gr, n, m, k) => {
        if (!gr.key || !gr.key.wm) {
            return true;
        }
        if (!gr.links) {
            gr.links = new Uint8Array(gr.nodes * 8);
        }
        const at = n * 8 + k;
        if (!gr.links[at]) {
            gr.links[at] = segmentOnWalk(gr, centre(gr, n), centre(gr, m)) ? 1 : 2;
        }
        return gr.links[at] === 1;
    };

    /**
     * Whether a point is on the grid's walk mesh within a step of a height (true when there is no walk mesh).
     *
     * @param {Object} gr Grid.
     * @param {number} x X.
     * @param {number} z Z.
     * @param {number} y Height.
     * @returns {boolean}
     */
    const onWalk = (gr, x, z, y) => {
        const wm = gr.key ? gr.key.wm : null;
        return !wm || wm.heightAt(x, z, y, step + 0.05) !== null;
    };

    /**
     * The node of a column on a floor within a step of y, free, or -1.
     *
     * @param {Object} gr Grid.
     * @param {number} ix Column x.
     * @param {number} iz Column z.
     * @param {number} y Floor height.
     * @param {number} within Largest height difference.
     * @returns {number}
     */
    const nodeAt = (gr, ix, iz, y, within) => {
        if (ix < 0 || iz < 0 || ix >= gr.nx || iz >= gr.nz) {
            return -1;
        }
        const column = iz * gr.nx + ix;
        let best = -1;
        let bestdy = within;
        for (let n = gr.start[column]; n < gr.start[column + 1]; n++) {
            const dy = Math.abs(gr.nodey[n] - y);
            if (!gr.blocked[n] && dy <= bestdy) {
                best = n;
                bestdy = dy;
            }
        }
        return best;
    };

    /**
     * The nearest free node to a point on its level (inside a box when one is given and any fits).
     *
     * @param {Object} gr Grid.
     * @param {number} x X.
     * @param {number} y Floor height.
     * @param {number} z Z.
     * @param {Object|null} box {minx, maxx, minz, maxz} or null.
     * @param {number[]|null} [reachfrom] Only a node a straight walk from here reaches on the walk mesh (the walker's
     *     own spot, for the start of a path).
     * @returns {number} node, or -1
     */
    const snap = (gr, x, y, z, box, reachfrom = null) => {
        const cx = Math.floor((x - gr.minx) / gr.cell);
        const cz = Math.floor((z - gr.minz) / gr.cell);
        const reach = Math.ceil(SNAP / gr.cell);
        const best = {n: -1, score: Infinity, inbox: false};
        // One candidate node: kept when it is nearer (in the box first) and, for a start, reachable.
        const offer = (n, px, pz, d2) => {
            const dy = Math.abs(gr.nodey[n] - y);
            if (gr.blocked[n] || dy > SNAPLEVEL) {
                return;
            }
            const inbox = !!box && px >= box.minx && px <= box.maxx && pz >= box.minz && pz <= box.maxz;
            const score = d2 + 4 * dy * dy;
            const better = (inbox && !best.inbox) || (inbox === best.inbox && score < best.score);
            if (better && (!reachfrom || segmentOnWalk(gr, reachfrom, [px, gr.nodey[n], pz]))) {
                best.n = n;
                best.score = score;
                best.inbox = inbox;
            }
        };
        for (let iz = cz - reach; iz <= cz + reach; iz++) {
            for (let ix = cx - reach; ix <= cx + reach; ix++) {
                if (ix < 0 || iz < 0 || ix >= gr.nx || iz >= gr.nz) {
                    continue;
                }
                const px = gr.minx + (ix + 0.5) * gr.cell;
                const pz = gr.minz + (iz + 0.5) * gr.cell;
                const d2 = (px - x) * (px - x) + (pz - z) * (pz - z);
                if (d2 > SNAP * SNAP) {
                    continue;
                }
                const column = iz * gr.nx + ix;
                for (let n = gr.start[column]; n < gr.start[column + 1]; n++) {
                    offer(n, px, pz, d2);
                }
            }
        }
        return best.n;
    };

    /**
     * The centre of a node.
     *
     * @param {Object} gr Grid.
     * @param {number} n Node.
     * @returns {number[]} [x, y, z]
     */
    const centre = (gr, n) => {
        const column = gr.nodecolumn[n];
        const ix = column % gr.nx;
        const iz = (column - ix) / gr.nx;
        return [gr.minx + (ix + 0.5) * gr.cell, gr.nodey[n], gr.minz + (iz + 0.5) * gr.cell];
    };

    /**
     * How far the walk floor reaches round a point, in its narrowest direction (up to EDGE_REACH), or -1 off it.
     *
     * @param {Object} gr Grid.
     * @param {number} x X.
     * @param {number} z Z.
     * @param {number} y Floor height.
     * @returns {number} Metres.
     */
    const roomAt = (gr, x, z, y) => {
        if (!onWalk(gr, x, z, y)) {
            return -1;
        }
        let least = EDGE_REACH;
        for (let i = 0; i < 8; i++) {
            const a = i * Math.PI / 4;
            for (let d = EDGE_STEP; d <= least + 1e-9; d += EDGE_STEP) {
                if (!onWalk(gr, x + Math.cos(a) * d, z + Math.sin(a) * d, y)) {
                    least = d - EDGE_STEP;
                    break;
                }
            }
        }
        return least;
    };

    /**
     * A route point (a node's centre) moved off the walk floor's edge: within half a cell, to where the floor
     * reaches furthest round it. A narrow passage (a lecture hall's row, 0.25-0.3 m of walk floor) whose grid line
     * runs along its edge is walked down its middle, where the walker's own move test lets it go.
     *
     * @param {Object} gr Grid.
     * @param {number[]} p [x, y, z]
     * @returns {number[]}
     */
    const settle = (gr, p) => {
        const wm = gr.key ? gr.key.wm : null;
        if (!wm) {
            return p;
        }
        let best = p;
        let room = roomAt(gr, p[0], p[2], p[1]);
        if (room >= EDGE_REACH) {
            return p;
        }
        const half = gr.cell / 2;
        for (let dx = -half; dx <= half + 1e-9; dx += half / 2) {
            for (let dz = -half; dz <= half + 1e-9; dz += half / 2) {
                const r = roomAt(gr, p[0] + dx, p[2] + dz, p[1]);
                if (r <= room + 1e-9) {
                    continue;
                }
                // Only on the same floor (never onto a step) and over a free node of the grid.
                const y = wm.heightAt(p[0] + dx, p[2] + dz, p[1], step + 0.05);
                const ix = Math.floor((p[0] + dx - gr.minx) / gr.cell);
                const iz = Math.floor((p[2] + dz - gr.minz) / gr.cell);
                if (y === null || Math.abs(y - p[1]) > SETTLE_LEVEL || nodeAt(gr, ix, iz, y, step) < 0) {
                    continue;
                }
                best = [p[0] + dx, y, p[2] + dz];
                room = r;
            }
        }
        return best;
    };

    /**
     * Whether the walker can go straight from a to b over free nodes, a step at most at a time. The
     * first and last CLEAR metres are not tested (the walker's own spot may be near a wall).
     *
     * @param {Object} gr Grid.
     * @param {number[]} a [x, y, z]
     * @param {number[]} b [x, y, z]
     * @returns {boolean}
     */
    const lineClear = (gr, a, b) => {
        const dx = b[0] - a[0];
        const dz = b[2] - a[2];
        const distance = Math.hypot(dx, dz);
        if (distance < 1e-6) {
            return true;
        }
        const samples = Math.ceil(distance / (gr.cell * 0.5));
        // The corridor: the line's two sides LINE_MARGIN away must be free floor too.
        const sidex = -dz / distance * LINE_MARGIN;
        const sidez = dx / distance * LINE_MARGIN;
        const free = (x, z, y) => nodeAt(gr, Math.floor((x - gr.minx) / gr.cell), Math.floor((z - gr.minz) / gr.cell), y, step);
        let y = a[1];
        for (let i = 1; i < samples; i++) {
            const f = i / samples;
            const along = f * distance;
            const x = a[0] + dx * f;
            const z = a[2] + dz * f;
            const n = free(x, z, y);
            const ends = along < radius || distance - along < radius;
            // The walker never leaves the walk mesh, near the ends either.
            if (!onWalk(gr, x, z, n < 0 ? y : gr.nodey[n])) {
                return false;
            }
            if (n < 0) {
                if (ends) {
                    continue;
                }
                return false;
            }
            if (!ends && ((gr.near && gr.near[n]) || free(x + sidex, z + sidez, gr.nodey[n]) < 0
                    || free(x - sidex, z - sidez, gr.nodey[n]) < 0 || !onWalk(gr, x, z, gr.nodey[n])
                    || !onWalk(gr, x + sidex, z + sidez, gr.nodey[n]) || !onWalk(gr, x - sidex, z - sidez, gr.nodey[n]))) {
                return false;
            }
            y = gr.nodey[n];
        }
        return Math.abs(y - b[1]) <= step + 0.05;
    };

    /**
     * Mark the cells near an edge (once per grid): 1 next to a cell that is missing or blocked, 2 one further.
     *
     * @param {Object} gr Grid.
     * @returns {Uint8Array}
     */
    const edgesOf = (gr) => {
        if (gr.edges) {
            return gr.edges;
        }
        const edges = new Uint8Array(gr.nodes);
        const around = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
        const cell = (n) => {
            const column = gr.nodecolumn[n];
            const ix = column % gr.nx;
            return [ix, (column - ix) / gr.nx];
        };
        for (let n = 0; n < gr.nodes; n++) {
            if (gr.blocked[n]) {
                continue;
            }
            const [ix, iz] = cell(n);
            if ((gr.near && gr.near[n]) || around.some(([dx, dz]) => nodeAt(gr, ix + dx, iz + dz, gr.nodey[n], step) < 0)) {
                edges[n] = 1;
            }
        }
        for (let n = 0; n < gr.nodes; n++) {
            if (gr.blocked[n] || edges[n]) {
                continue;
            }
            const [ix, iz] = cell(n);
            if (around.some(([dx, dz]) => {
                const m = nodeAt(gr, ix + dx, iz + dz, gr.nodey[n], step);
                return m >= 0 && edges[m] === 1;
            })) {
                edges[n] = 2;
            }
        }
        gr.edges = edges;
        return edges;
    };

    /**
     * A* from one node to another.
     *
     * @param {Object} gr Grid.
     * @param {number} from Node.
     * @param {number} to Node.
     * @returns {number[]|null} nodes from start to goal
     */
    const search = (gr, from, to) => {
        gr.stamp = (gr.stamp + 1) % 4294967295 || 1;
        const stamp = gr.stamp;
        const goal = centre(gr, to);
        const heapnodes = [];
        const heapf = [];
        const push = (n, f) => {
            let i = heapnodes.length;
            heapnodes.push(n);
            heapf.push(f);
            while (i > 0) {
                const up = Math.floor((i - 1) / 2);
                if (heapf[up] <= f) {
                    break;
                }
                heapnodes[i] = heapnodes[up];
                heapf[i] = heapf[up];
                i = up;
            }
            heapnodes[i] = n;
            heapf[i] = f;
        };
        const pop = () => {
            const top = heapnodes[0];
            const lastn = heapnodes.pop();
            const lastf = heapf.pop();
            const size = heapnodes.length;
            if (size) {
                let i = 0;
                for (;;) {
                    const l = 2 * i + 1;
                    const r = l + 1;
                    let m = i;
                    let mf = lastf;
                    if (l < size && heapf[l] < mf) {
                        m = l;
                        mf = heapf[l];
                    }
                    if (r < size && heapf[r] < mf) {
                        m = r;
                        mf = heapf[r];
                    }
                    if (m === i) {
                        break;
                    }
                    heapnodes[i] = heapnodes[m];
                    heapf[i] = heapf[m];
                    i = m;
                }
                heapnodes[i] = lastn;
                heapf[i] = lastf;
            }
            return top;
        };
        const heuristic = (n) => {
            const p = centre(gr, n);
            const dx = Math.abs(p[0] - goal[0]);
            const dz = Math.abs(p[2] - goal[2]);
            return Math.max(dx, dz) + (Math.SQRT2 - 1) * Math.min(dx, dz) + Math.abs(p[1] - goal[1]);
        };
        gr.g[from] = 0;
        gr.parent[from] = -1;
        gr.seen[from] = stamp;
        push(from, heuristic(from));
        const neighbours = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
        const found = [-1, -1, -1, -1];
        const edges = edgesOf(gr);
        let expanded = 0;
        while (heapnodes.length) {
            const n = pop();
            if (gr.closed[n] === stamp) {
                continue;
            }
            gr.closed[n] = stamp;
            if (n === to) {
                const list = [];
                for (let at = n; at >= 0; at = gr.parent[at]) {
                    list.push(at);
                }
                return list.reverse();
            }
            if (++expanded > gr.nodes) {
                break;
            }
            const column = gr.nodecolumn[n];
            const ix = column % gr.nx;
            const iz = (column - ix) / gr.nx;
            const y = gr.nodey[n];
            for (let k = 0; k < 8; k++) {
                const dx = neighbours[k][0];
                const dz = neighbours[k][1];
                const m = nodeAt(gr, ix + dx, iz + dz, y, step);
                if (k < 4) {
                    found[k] = m;
                }
                if (m < 0 || gr.closed[m] === stamp) {
                    continue;
                }
                if (k >= 4 && cutsCorner(gr, found, ix, iz, dx, dz, y)) {
                    continue;
                }
                if (!linked(gr, n, m, k)) {
                    continue;
                }
                const flat = k >= 4 ? Math.SQRT2 * gr.cell : gr.cell;
                const rise = gr.nodey[m] - y;
                const near = edges[m] ? EDGE_COST[edges[m] - 1] : 0;
                const cost = gr.g[n] + Math.sqrt(flat * flat + rise * rise) + near;
                if (gr.seen[m] !== stamp || cost < gr.g[m]) {
                    gr.seen[m] = stamp;
                    gr.g[m] = cost;
                    gr.parent[m] = n;
                    push(m, cost + heuristic(m));
                }
            }
        }
        return null;
    };

    /**
     * Straighten a path: keep only the points where it must turn.
     *
     * @param {Object} gr Grid.
     * @param {number[][]} points [[x, y, z]]
     * @returns {number[][]}
     */
    const straighten = (gr, points) => {
        if (points.length <= 2) {
            return points;
        }
        const out = [points[0]];
        let anchor = 0;
        let i = 1;
        while (i < points.length - 1) {
            if (lineClear(gr, points[anchor], points[i + 1])) {
                i++;
                continue;
            }
            out.push(points[i]);
            anchor = i;
            i++;
        }
        out.push(points[points.length - 1]);
        return out;
    };

    /**
     * The way findPath() gives, on a grid.
     *
     * @param {Object} gr Grid.
     * @param {number[]} from [x, y, z]
     * @param {number[]} to [x, y, z]
     * @param {Object} opts As findPath().
     * @returns {Object|null}
     */
    const route = (gr, from, to, opts) => {
        // The first cell must be one the walker can walk to straight on the walk mesh.
        const start = snap(gr, from[0], from[1], from[2], null, from);
        const goal = snap(gr, to[0], to[1], to[2], opts.box || null);
        if (start < 0 || goal < 0) {
            return null;
        }
        const nodes = search(gr, start, goal);
        if (!nodes) {
            return null;
        }
        // Node centres, those between the ends settled off the walk floor's edge (the ends stay: the start is
        // replaced by the walker's own spot, and the last one decides whether the goal itself is reached).
        const points = nodes.map((n, i) => (i > 0 && i < nodes.length - 1 ? settle(gr, centre(gr, n)) : centre(gr, n)));
        const end = points[points.length - 1];
        // End on the goal itself when it is (next to) a free node, else on the free node found.
        const exact = Math.hypot(end[0] - to[0], end[2] - to[2]) <= gr.cell;
        points[0] = [from[0], from[1], from[2]];
        if (exact) {
            points[points.length - 1] = [to[0], end[1], to[2]];
        }
        if (points.length === 1) {
            points.push(exact ? [to[0], end[1], to[2]] : end);
        }
        const way = straighten(gr, points);
        let length = 0;
        for (let i = 1; i < way.length; i++) {
            length += Math.hypot(way[i][0] - way[i - 1][0], way[i][2] - way[i - 1][2], way[i][1] - way[i - 1][1]);
        }
        return {points: way, length: length};
    };

    /**
     * Run something with the post that stands at a point left out: a character's own, for its own way. The nearest within OWN
     * of the point, as the grid may still have it where it was half a second ago.
     *
     * @param {Object} gr Grid.
     * @param {number[]} at [x, y, z]
     * @param {Function} run
     * @returns {*} What it returns.
     */
    const without = (gr, at, run) => {
        const off = (post) => Math.hypot(post.x - at[0], post.z - at[2]);
        const own = gr.postnodes.filter((post) => off(post) <= OWN).sort((a, b) => off(a) - off(b))[0];
        if (!own) {
            return run();
        }
        // Worked out with every post in place, once for the grid.
        edgesOf(gr);
        const others = new Set(gr.postnodes.filter((post) => post !== own).flatMap((post) => post.closes));
        const open = own.closes.filter((n) => !others.has(n));
        open.forEach((n) => {
            gr.blocked[n] = 0;
        });
        try {
            return run();
        } finally {
            open.forEach((n) => {
                gr.blocked[n] = 2;
            });
        }
    };

    return {
        /**
         * Start building the grid of the room as it is now, unless it is built or on its way (cheap
         * when nothing changed: call it now and then).
         */
        ensure() {
            ensure();
        },

        /**
         * Whether a grid of the current room is ready.
         *
         * @returns {boolean}
         */
        isReady() {
            return !!ensure();
        },

        /**
         * Whether a point is free floor for this grid's walker (a node within 0.35 m of its height, not blocked).
         *
         * @param {number[]} point [x, y, z]
         * @returns {boolean}
         */
        freeAt(point) {
            const gr = ensure();
            if (!gr) {
                return false;
            }
            const ix = Math.floor((point[0] - gr.minx) / gr.cell);
            const iz = Math.floor((point[2] - gr.minz) / gr.cell);
            return nodeAt(gr, ix, iz, point[1], 0.35) >= 0;
        },

        /**
         * A walking path round the obstacles.
         *
         * Options: box {minx, maxx, minz, maxz} — prefer ending inside it (a zone) when the goal itself
         * is blocked; own true — the post standing at from is the one that walks (a character), not in its way.
         *
         * @param {number[]} from Walker's feet [x, y, z].
         * @param {number[]} to Goal [x, y, z] (y: the goal's floor).
         * @param {Object} [opts] Options.
         * @returns {Object|null} {points: [[x, y, z]] from the walker to the goal, length}, or null
         *     (no grid yet, or no way there)
         */
        findPath(from, to, opts = {}) {
            const gr = ensure();
            if (!gr) {
                return null;
            }
            return opts.own ? without(gr, from, () => route(gr, from, to, opts)) : route(gr, from, to, opts);
        },

        /**
         * Free floor spots from which to look at something: on the level of its floor, between min
         * and max metres from it on the floor plane, best first. A spot scores by how far it is from
         * the ideal distance, and, with a facing, by how far round from the front it is; a strict
         * facing (a picture, a screen, a board) never offers a spot beside or behind the thing.
         *
         * Options: front [dx, dz] (unit, the way the thing faces) or null, strict, prefer [dx, dz]
         * (unit, a weak preference when there is no front: the walker's side), min, max, ideal (m),
         * most (how many spots at most).
         *
         * @param {number[]} target The thing on the floor plane [x, y, z] (y: the floor it stands on, or near it).
         * @param {Object} [opts] Options.
         * @returns {number[][]|null} [[x, y, z]] node centres, best first, or null (no grid yet)
         */
        // eslint-disable-next-line complexity
        viewSpots(target, opts = {}) {
            const gr = ensure();
            if (!gr) {
                return null;
            }
            const min = Number.isFinite(opts.min) ? opts.min : 1.5;
            const max = Number.isFinite(opts.max) ? opts.max : 2.2;
            const ideal = Number.isFinite(opts.ideal) ? opts.ideal : (min + max) / 2;
            const most = Number.isFinite(opts.most) ? opts.most : 40;
            const front = Array.isArray(opts.front) ? opts.front : null;
            const prefer = Array.isArray(opts.prefer) ? opts.prefer : null;
            const strict = !!opts.strict && !!front;
            const tx = Number(target[0]);
            const ty = Number(target[1]);
            const tz = Number(target[2]);
            const cx = Math.floor((tx - gr.minx) / gr.cell);
            const cz = Math.floor((tz - gr.minz) / gr.cell);
            const reach = Math.ceil(max / gr.cell) + 1;
            const found = [];
            for (let iz = cz - reach; iz <= cz + reach; iz++) {
                for (let ix = cx - reach; ix <= cx + reach; ix++) {
                    if (ix < 0 || iz < 0 || ix >= gr.nx || iz >= gr.nz) {
                        continue;
                    }
                    const px = gr.minx + (ix + 0.5) * gr.cell;
                    const pz = gr.minz + (iz + 0.5) * gr.cell;
                    const d = Math.hypot(px - tx, pz - tz);
                    if (d < min || d > max) {
                        continue;
                    }
                    const n = nodeAt(gr, ix, iz, ty, SNAPLEVEL);
                    if (n < 0) {
                        continue;
                    }
                    let score = Math.abs(d - ideal) + 2 * Math.abs(gr.nodey[n] - ty);
                    const ux = (px - tx) / d;
                    const uz = (pz - tz) / d;
                    if (front) {
                        const cos = ux * front[0] + uz * front[1];
                        if (strict && cos < 0.5) {
                            continue;
                        }
                        score += 2.5 * (1 - cos);
                    } else if (prefer) {
                        score += 0.5 * (1 - (ux * prefer[0] + uz * prefer[1]));
                    }
                    found.push({score: score, point: [px, gr.nodey[n], pz]});
                }
            }
            found.sort((a, b) => a.score - b.score);
            return found.slice(0, most).map((f) => f.point);
        },

        /** Stop building and forget the grid. */
        dispose() {
            disposed = true;
            if (building) {
                building.token.cancelled = true;
            }
            building = null;
            grid = null;
        },
    };
};
