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
 * A person far away, drawn with fewer triangles.
 *
 * Nothing is made anew: of a part's own points some are left out, and the triangles that are left join the others. So its
 * colours, its picture, its cloth as it swings and its bent arms are those of the full figure, and going from the one to the
 * other is only drawing another list of triangles. A point is left out where the surface moves by less than one sees from
 * there (PLAIN.error): first the flat places, the outline last (the quadric error of Garland and Heckbert, 1997, in rounds).
 *
 * It is worked out for everybody in a room, near or far, a moment each frame, and once for the same clothes: so it is there
 * when somebody walks off.
 *
 * Imports nothing, so that node --test loads it.
 *
 * @module     vrroomruntime_builtin/live/avatarplain-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/**
 * @var {Object} How large somebody still looks who is drawn plain, and how large they are drawn fully again (dots of the
 *     screen to a metre of them: 77 is 10 m away in a window 1080 high, 86 is 9 m; on a phone, in a small window or with a
 *     wide lens that is nearer), and never nearer than nearest (m). How far the surface may move (error, m); that of a head
 *     with its beard, its neck and the face on it, which lie 3 mm apart (head), of a costume's parts, a tie on a shirt (part),
 *     and of a hat, whose band and stars lie still closer on it (hat); and of a small piece, a button, as a share of its size
 *     (piece). How far a layer comes out over what it lies on (lift, m a level: hair over a skull), as both have moved. How
 *     much a change of colour counts (m for black to white over a metre), the fewest triangles of a part worth it, the most
 *     rounds, how long the page works on it at a time and how often (spend, pause: ms), and how many are kept for others in
 *     the same clothes.
 */
export const PLAIN = Object.freeze({dots: 77, full: 86, nearest: 5, error: 0.004, head: 0.0015, part: 0.002, hat: 0.0004,
    piece: 0.06, lift: 0.004, colour: 0.4, least: 40, rounds: 24, spend: 2, pause: 12, kept: 400});

/** @var {Object} The parts that keep to another error than PLAIN.error, by name. */
const ERRORS = Object.freeze({skull: PLAIN.head, facescreen: PLAIN.head, neck: PLAIN.head, beardface: PLAIN.head,
    beardlower: PLAIN.head, costumepart: PLAIN.part, hat: PLAIN.hat});

/**
 * How far a part comes out over what it lies on (PLAIN.lift). A beard has hardly moved, and further out it would come through
 * a collar.
 *
 * @param {string} name The part's.
 * @param {number} level Its level (userData.depthlevel).
 * @returns {number} Metres.
 */
export const liftOf = (name, level) => PLAIN.lift * (name.startsWith('beard') ? Math.min(level, 0.5) : level);

/** @var {number} How high a picture is taken to be that does not say (dots). */
const HIGH = 1080;

/**
 * How large a metre of somebody looks.
 *
 * @param {number} metres How far away they are.
 * @param {Object} camera THREE.Camera
 * @param {number} high How high the picture is (dots as the page counts them; 0: not known).
 * @returns {number} Dots; Infinity for somebody nearer than PLAIN.nearest.
 */
export const dotsAMetre = (metres, camera, high) => (metres < PLAIN.nearest ? Infinity
    : camera.projectionMatrix.elements[5] * (high || HIGH) / 2 / metres);

/**
 * How high the picture is that is being drawn: an eye of a headset, a mirror's, or the page's.
 *
 * @param {Object} THREE three.js.
 * @param {Object} renderer THREE.WebGLRenderer
 * @param {Object} camera What it is drawn with.
 * @returns {number} Dots as the page counts them (a fine screen has more), 0: not known.
 */
export const pictureHeight = (THREE, renderer, camera) => {
    if (camera.viewport && camera.viewport.w) {
        return camera.viewport.w;
    }
    if (!renderer) {
        return 0;
    }
    const target = renderer.getRenderTarget ? renderer.getRenderTarget() : null;
    return target ? target.height / (renderer.getPixelRatio ? renderer.getPixelRatio() : 1)
        : renderer.getSize(new THREE.Vector2()).y;
};

/**
 * Whether somebody is to be drawn plain now.
 *
 * @param {boolean} plain Whether they are.
 * @param {number} dots dotsAMetre(), the most of all who looked.
 * @returns {boolean}
 */
export const isPlain = (plain, dots) => dots < PLAIN.dots || (plain && dots < PLAIN.full);

/** @var {number} A quadric: ten numbers of its form, and the area it stands for. */
const Q = 11;

/**
 * Add a plane to a corner's quadric.
 *
 * @param {Float64Array} quadrics
 * @param {number} v Corner.
 * @param {number[]} n The plane's normal (unit).
 * @param {number} d Its distance: n·p + d = 0.
 * @param {number} w How much it counts.
 */
const addPlane = (quadrics, v, n, d, w) => {
    const [a, b, c] = n;
    [a * a, a * b, a * c, a * d, b * b, b * c, b * d, c * c, c * d, d * d, 1].forEach((x, i) => {
        quadrics[v * Q + i] += x * w;
    });
};

/**
 * How far (m²) a place lies from the planes of two corners.
 *
 * @param {Float64Array} q Quadrics.
 * @param {number} a Corner.
 * @param {number} b Corner.
 * @param {Float64Array} p Points.
 * @returns {number} At corner b's place.
 */
const distance2 = (q, a, b, p) => {
    const [x, y, z] = [p[b * 3], p[b * 3 + 1], p[b * 3 + 2]];
    const s = (i) => q[a * Q + i] + q[b * Q + i];
    const sum = s(0) * x * x + 2 * s(1) * x * y + 2 * s(2) * x * z + 2 * s(3) * x + s(4) * y * y + 2 * s(5) * y * z
        + 2 * s(6) * y + s(7) * z * z + 2 * s(8) * z + s(9);
    return Math.max(0, sum) / (s(10) || 1);
};

/**
 * Twice the area of a triangle as a vector (its normal's direction).
 *
 * @param {Float64Array} p Points.
 * @param {number} a Corner.
 * @param {number} b Corner.
 * @param {number} c Corner.
 * @returns {number[]}
 */
const across = (p, a, b, c) => {
    const u = [0, 1, 2].map((i) => p[b * 3 + i] - p[a * 3 + i]);
    const v = [0, 1, 2].map((i) => p[c * 3 + i] - p[a * 3 + i]);
    return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
};

/**
 * A part's points in the room's size, those at the same place taken together.
 *
 * @param {Object} geometry THREE.BufferGeometry
 * @param {ArrayLike} corners The run of its index.
 * @param {number[]} m The part's matrixWorld's elements (its size and stretch).
 * @returns {Object} {points, place: Map vertex → point, wedges: per point its vertices}
 */
const weld = (geometry, corners, m) => {
    const at = geometry.attributes.position;
    const points = [];
    const place = new Map();
    const wedges = [];
    const known = new Map();
    for (const v of corners) {
        if (place.has(v)) {
            continue;
        }
        const [x, y, z] = [at.getX(v), at.getY(v), at.getZ(v)];
        const p = [0, 1, 2].map((i) => m[i] * x + m[4 + i] * y + m[8 + i] * z);
        const key = p.map((c) => Math.round(c * 1e5)).join();
        if (!known.has(key)) {
            known.set(key, wedges.length);
            points.push(...p);
            wedges.push([]);
        }
        place.set(v, known.get(key));
        wedges[known.get(key)].push(v);
    }
    return {points: Float64Array.from(points), place: place, wedges: wedges};
};

/**
 * How unlike two vertices of a geometry look: their normals, pictures' places and colours.
 *
 * @param {Object} geometry
 * @returns {Function} (a, b) → number
 */
const unlike = (geometry) => {
    const {normal, uv, color} = geometry.attributes;
    const apart = (attribute, items, weight) => (a, b) => {
        let sum = 0;
        for (let i = 0; i < items; i++) {
            sum += Math.abs(attribute.array[a * attribute.itemSize + i] - attribute.array[b * attribute.itemSize + i]);
        }
        return sum * weight;
    };
    const all = [normal && apart(normal, 3, 1), uv && apart(uv, 2, 8), color && apart(color, 3, 4)].filter(Boolean);
    return (a, b) => (a === b ? 0 : all.reduce((sum, f) => sum + f(a, b), 0));
};

/**
 * How far apart two points' colours are (0..1), at their likest.
 *
 * @param {Object|undefined} color The colours' attribute.
 * @param {number[]} from Vertices at the one.
 * @param {number[]} to Vertices at the other.
 * @returns {number} The most any vertex of the one changes.
 */
const recolour = (color, from, to) => {
    if (!color) {
        return 0;
    }
    const c = (v, i) => color.array[v * color.itemSize + i];
    return Math.max(...from.map((a) => Math.min(...to.map((b) =>
        Math.max(Math.abs(c(a, 0) - c(b, 0)), Math.abs(c(a, 1) - c(b, 1)), Math.abs(c(a, 2) - c(b, 2)))))));
};

/**
 * How far (m²) each point may move: small pieces (a button) less, or nothing of them would be left.
 *
 * @param {Float64Array} points
 * @param {number[][]} faces Triangles, three points each.
 * @param {number} error How far the surface may move (m).
 * @returns {Float64Array}
 */
const mostOf = (points, faces, error) => {
    // The points of a piece, all with the same first one.
    const to = Array.from({length: points.length / 3}, (none, v) => v);
    const first = (v) => {
        let on = v;
        while (to[on] !== on) {
            to[on] = to[to[on]];
            on = to[on];
        }
        return on;
    };
    faces.forEach(([a, b, c]) => {
        to[first(a)] = first(b);
        to[first(b)] = first(c);
    });
    const boxes = new Map();
    to.forEach((none, v) => {
        const at = first(v);
        const box = boxes.get(at) || [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
        for (let i = 0; i < 3; i++) {
            box[i] = Math.min(box[i], points[v * 3 + i]);
            box[i + 3] = Math.max(box[i + 3], points[v * 3 + i]);
        }
        boxes.set(at, box);
    });
    return Float64Array.from(to, (none, v) => {
        const box = boxes.get(first(v));
        return Math.min(error, PLAIN.piece * Math.hypot(box[3] - box[0], box[4] - box[1], box[5] - box[2])) ** 2;
    });
};

/**
 * Whether two vertices at the same place lie at different places of the picture: a seam of it runs there.
 *
 * @param {Object|undefined} uv The picture's places.
 * @param {number} a Vertex.
 * @param {number} b Vertex.
 * @returns {boolean}
 */
const isTorn = (uv, a, b) => !!uv && a !== b
    && Math.abs(uv.getX(a) - uv.getX(b)) + Math.abs(uv.getY(a) - uv.getY(b)) > 1e-4;

/**
 * The planes each point lies on: its triangles', and at an open edge (a hem) or a seam of its picture one that stands on it,
 * so that those stay.
 *
 * @param {Float64Array} points
 * @param {number[][]} faces Triangles, three points each.
 * @param {number[][]} was Their vertices.
 * @param {Object|undefined} uv The picture's places.
 * @returns {Float64Array}
 */
const quadricsOf = (points, faces, was, uv) => {
    const quadrics = new Float64Array(points.length / 3 * Q);
    const edges = new Map();
    faces.forEach((f, nth) => {
        const n = across(points, f[0], f[1], f[2]);
        const size = Math.hypot(n[0], n[1], n[2]);
        if (!(size > 0)) {
            return;
        }
        const unit = n.map((x) => x / size);
        const d = -(unit[0] * points[f[0] * 3] + unit[1] * points[f[0] * 3 + 1] + unit[2] * points[f[0] * 3 + 2]);
        f.forEach((v, i) => {
            addPlane(quadrics, v, unit, d, size);
            const w = f[(i + 1) % 3];
            const key = Math.min(v, w) + ':' + Math.max(v, w);
            const [a, b] = [was[nth][i], was[nth][(i + 1) % 3]];
            const other = edges.get(key);
            // The other triangle runs along it the other way.
            const whole = other && !isTorn(uv, a, other.b) && !isTorn(uv, b, other.a);
            edges.set(key, whole ? null : {v: v, w: w, n: unit, a: a, b: b});
        });
    });
    edges.forEach((edge) => {
        if (!edge) {
            return;
        }
        const {v, w, n} = edge;
        const e = [0, 1, 2].map((i) => points[w * 3 + i] - points[v * 3 + i]);
        const side = [e[1] * n[2] - e[2] * n[1], e[2] * n[0] - e[0] * n[2], e[0] * n[1] - e[1] * n[0]];
        const long = Math.hypot(side[0], side[1], side[2]);
        if (long > 0) {
            const unit = side.map((x) => x / long);
            const d = -(unit[0] * points[v * 3] + unit[1] * points[v * 3 + 1] + unit[2] * points[v * 3 + 2]);
            addPlane(quadrics, v, unit, d, long * long * 4);
            addPlane(quadrics, w, unit, d, long * long * 4);
        }
    });
    return quadrics;
};

/**
 * Whether a point may go to another: no triangle round it turns over, and no two come to lie on each other.
 *
 * @param {Float64Array} points
 * @param {number[][]} faces
 * @param {Set[]} round Per point the triangles at it.
 * @param {number} from
 * @param {number} to
 * @returns {boolean}
 */
const mayGo = (points, faces, round, from, to) => {
    let shared = 0;
    for (const f of round[from]) {
        const face = faces[f];
        if (face.includes(to)) {
            shared++;
            continue;
        }
        const was = across(points, face[0], face[1], face[2]);
        const is = across(points, ...face.map((v) => (v === from ? to : v)));
        const dot = was[0] * is[0] + was[1] * is[1] + was[2] * is[2];
        if (!(dot > 0.2 * Math.hypot(...was) * Math.hypot(...is)) || Math.hypot(...is) === 0) {
            return false;
        }
    }
    const beside = (v) => new Set(Array.from(round[v]).flatMap((f) => faces[f]));
    const mine = beside(from);
    let common = 0;
    beside(to).forEach((v) => {
        common += v !== from && v !== to && mine.has(v) ? 1 : 0;
    });
    return common <= shared;
};

/**
 * One round: every point that may go, the cheapest first; none beside one that went in this round.
 *
 * @param {Object} work {points, faces, round, quadrics, wedges, color, most}
 * @returns {number} How many went.
 */
const goOnce = (work) => {
    const {points, faces, round, quadrics, wedges, color, most, torn} = work;
    const ways = [];
    round.forEach((at, from) => {
        const to = new Set(Array.from(at).flatMap((f) => faces[f]));
        to.delete(from);
        if (torn[from]) {
            // Along its seam only.
            to.forEach((v) => torn[v] || to.delete(v));
        }
        const limit = most[from];
        let best = null;
        to.forEach((v) => {
            let cost = distance2(quadrics, from, v, points);
            if (cost < limit && (!best || cost < best.cost)) {
                const long = Math.hypot(points[from * 3] - points[v * 3], points[from * 3 + 1] - points[v * 3 + 1],
                    points[from * 3 + 2] - points[v * 3 + 2]);
                cost += (recolour(color, wedges[from], wedges[v]) * long * PLAIN.colour) ** 2;
                best = cost < limit && (!best || cost < best.cost) ? {from: from, to: v, cost: cost} : best;
            }
        });
        if (best) {
            ways.push(best);
        }
    });
    const touched = new Set();
    let gone = 0;
    ways.sort((a, b) => a.cost - b.cost).forEach(({from, to}) => {
        if (touched.has(from) || touched.has(to) || !mayGo(points, faces, round, from, to)) {
            return;
        }
        round[from].forEach((f) => {
            const face = faces[f];
            face.forEach((v) => touched.add(v));
            if (face.includes(to)) {
                face.forEach((v) => v !== from && round[v].delete(f));
                faces[f] = null;
            } else {
                face[face.indexOf(from)] = to;
                round[to].add(f);
            }
        });
        touched.add(to);
        round[from].clear();
        for (let i = 0; i < Q; i++) {
            quadrics[to * Q + i] += quadrics[from * Q + i];
        }
        gone++;
    });
    return gone;
};

/**
 * A run of a geometry's triangles, to be thinned out bit by bit.
 *
 * @param {Object} geometry THREE.BufferGeometry
 * @param {number} start
 * @param {number} count
 * @param {number[]} matrix The part's matrixWorld's elements.
 * @param {number} [error] How far the surface may move (m).
 * @returns {Function} Does the next bit → the vertices left, three a triangle, once it is done, or null.
 */
export const thinning = (geometry, start, count, matrix, error = PLAIN.error) => {
    const own = geometry.index;
    const corners = Array.from({length: count - count % 3}, (none, i) => (own ? own.array[start + i] : start + i));
    if (corners.length < PLAIN.least * 3) {
        return () => corners;
    }
    const size = matrix.slice();
    const {uv, color} = geometry.attributes;
    const was = [];
    let work = null;
    let rounds = 0;
    const begin = () => {
        const {points, place, wedges} = weld(geometry, corners, size);
        const faces = [];
        for (let i = 0; i < corners.length; i += 3) {
            const face = [0, 1, 2].map((k) => place.get(corners[i + k]));
            if (new Set(face).size === 3) {
                faces.push(face);
                was.push(corners.slice(i, i + 3));
            }
        }
        const round = wedges.map(() => new Set());
        faces.forEach((face, f) => face.forEach((v) => round[v].add(f)));
        work = {points: points, faces: faces, round: round, quadrics: quadricsOf(points, faces, was, uv), wedges: wedges,
            color: color, most: mostOf(points, faces, error), torn: wedges.map((at) => at.some((v) => isTorn(uv, at[0], v)))};
    };
    const end = () => {
        const far = unlike(geometry);
        const {faces, wedges} = work;
        const alike = (vertex, point) => wedges[point].reduce((best, v) => (far(vertex, v) < far(vertex, best) ? v : best));
        return faces.flatMap((face, f) => (face ? face.map((point, k) => alike(was[f][k], point)) : []));
    };
    return () => {
        if (!work) {
            begin();
            return null;
        }
        rounds++;
        return goOnce(work) < 2 || rounds >= PLAIN.rounds ? end() : null;
    };
};

/**
 * What a run of a geometry is known by, so that others in the same clothes need not have theirs worked out again.
 *
 * @param {Object} geometry THREE.BufferGeometry
 * @param {number} start
 * @param {number} count
 * @param {number[]} m The part's matrixWorld's elements.
 * @param {number} error
 * @returns {string}
 */
const likeness = (geometry, start, count, m, error) => {
    /* eslint-disable no-bitwise */
    let hash = 2166136261;
    const add = (array) => {
        const bytes = array ? new Uint8Array(array.buffer, array.byteOffset, array.byteLength) : [];
        const words = array && !(array.byteOffset % 4) ? new Uint32Array(array.buffer, array.byteOffset, bytes.length >> 2) : bytes;
        for (let i = 0; i < words.length; i++) {
            hash = Math.imul(hash ^ words[i], 16777619);
            hash ^= hash >>> 15;
        }
    };
    const {position, uv, color} = geometry.attributes;
    [position, uv, color, geometry.index].forEach((attribute) => add(attribute && attribute.array));
    const sizes = [0, 4, 8].map((i) => Math.hypot(m[i], m[i + 1], m[i + 2]).toFixed(3));
    const name = hash >>> 0;
    /* eslint-enable no-bitwise */
    return [name, position.count, start, count, error].concat(sizes).join();
};

/** @var {WeakMap} What was made plain: per geometry {version, index, runs: Map run → {list, job}}. */
const made = new WeakMap();

/** @var {Map} The same by likeness(), the oldest first. */
const shared = new Map();

/** @var {Object[]} What is still to be worked out [{run, next, key}], the first in work. */
const waiting = [];

/** @var {number} When the page last worked on it (ms). */
let last = -Infinity;

/**
 * Work on what is waiting, for a moment (each person asks once a frame; the page works for one of them).
 *
 * @param {Function} [now] Milliseconds.
 */
export const workOn = (now = () => performance.now()) => {
    const start = now();
    if (!waiting.length || (start - last < PLAIN.pause && start >= last)) {
        return;
    }
    last = start;
    while (waiting.length && now() - start < PLAIN.spend) {
        const one = waiting[0];
        const list = one.next();
        if (list) {
            waiting.shift();
            one.run.list = list;
            shared.set(one.key, list);
            if (shared.size > PLAIN.kept) {
                shared.delete(shared.keys().next().value);
            }
        }
    }
};

/**
 * A run of a geometry's triangles made plain. Asked for the first time it is put down to be worked out (workOn()).
 *
 * @param {Object} geometry THREE.BufferGeometry
 * @param {number} start
 * @param {number} count
 * @param {number[]} matrix The part's matrixWorld's elements.
 * @param {string} name The part's.
 * @returns {number[]|null} The vertices, three a triangle; null: not yet, ask again.
 */
export const plainRun = (geometry, start, count, matrix, name) => {
    const index = geometry.index;
    const version = index ? index.version : -1;
    let known = made.get(geometry);
    if (!known || known.version !== version || known.index !== index) {
        known = {version: version, index: index, runs: new Map()};
        made.set(geometry, known);
    }
    const at = start + ':' + count;
    if (!known.runs.has(at)) {
        const error = ERRORS[name] || PLAIN.error;
        const key = likeness(geometry, start, count, matrix, error);
        const run = {list: shared.get(key) || null};
        known.runs.set(at, run);
        if (!run.list) {
            waiting.push({run: run, key: key, next: thinning(geometry, start, count, matrix, error)});
        }
    }
    return known.runs.get(at).list;
};
