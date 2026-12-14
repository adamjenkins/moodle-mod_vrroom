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
 * The room composer's parts as meshes: a composition (composer.json) and the parts catalogue in, plain
 * mesh records out, for the GLB writer (composer_glb-lazy.js) and the three.js view. No imports, so
 * tests/js/composer_parts.test.mjs runs it in Node.
 *
 * - Coordinates are metres, y up. A part's yaw (rot, 0/90/180/270) turns it about y; yaw 0 faces +z and the
 *   forward direction is (sin rot, 0, cos rot). w runs along the part's local x, d along its local z.
 * - Every part is made of simple boxes (few triangles). A floor is a slab 0.1 m thick whose top is at the
 *   level's y. A wall runs between two grid points and is cut around its doors and windows.
 * - A sign is a board plus a face just in front of it, material 'decal-sign-<index>' (decal: true, with the
 *   sign's text), whose UVs run u left to right as seen from the front and v bottom to top: text drawn on
 *   it is never mirrored.
 * - Mesh UVs use v upwards (the way three.js draws a canvas texture); composer_glb-lazy.js turns them into
 *   glTF's v downwards when it writes the file.
 *
 * @module     mod_vrroom/composer_parts
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** How thick a floor slab is (metres), below the level's y. */
export const FLOOR_THICKNESS = 0.1;

/** How far a sign's face stands in front of its board (metres), so the two never fight for the same pixels. */
export const SIGN_FACE_OFFSET = 0.003;

/** The margin (metres) between the edge of a sign's board and the edge of its face. */
export const SIGN_FACE_MARGIN = 0.02;

/** The colour of a part whose type the catalogue does not know. */
const FALLBACK_COLOUR = '#808080';

/** The colour of a plant's pot. */
const POT_COLOUR = '#7a4e32';

/** How see-through a window's glass is (glTF alpha, 1 is opaque). */
const GLASS_OPACITY = 0.35;

/** Exact cosine and sine of the four yaws a part may have, so boxes stay exactly axis-aligned. */
const QUARTERS = {"0": [1, 0], "90": [0, 1], "180": [-1, 0], "270": [0, -1]};

/**
 * A finite number, or a default.
 *
 * @param {*} value the value read from the composition
 * @param {number} fallback what to use when it is missing or not a finite number
 * @returns {number}
 */
const num = (value, fallback) => {
    const n = Number(value);
    return (value === null || value === undefined || value === '' || !Number.isFinite(n)) ? fallback : n;
};

/**
 * A part's yaw, snapped to 0, 90, 180 or 270.
 *
 * @param {object} part a part of the composition
 * @returns {number}
 */
const yawOf = (part) => {
    const r = Math.round(num(part.rot, 0) / 90) * 90;
    return ((r % 360) + 360) % 360;
};

/**
 * The cosine and sine of a part's yaw, exact for the four allowed yaws.
 *
 * @param {object} part a part of the composition
 * @returns {number[]} [cos, sin]
 */
const turnOf = (part) => QUARTERS[yawOf(part)];

/**
 * The y of the level a part stands on.
 *
 * @param {object} doc the composition
 * @param {object} part a part of the composition
 * @returns {number}
 */
const levelY = (doc, part) => {
    const levels = Array.isArray(doc && doc.levels) ? doc.levels : [];
    const level = levels[num(part.level, 0)];
    return level ? num(level.y, 0) : 0;
};

/**
 * The catalogue entry of a part's type, or null.
 *
 * @param {object} part a part of the composition
 * @param {object} catalogue the parts catalogue
 * @returns {object|null}
 */
const entryOf = (part, catalogue) => {
    const parts = (catalogue && catalogue.parts) || {};
    return Object.prototype.hasOwnProperty.call(parts, part.type) ? parts[part.type] : null;
};

/**
 * The colour of a part: its style's colour when the catalogue has that style, else the type's colour.
 *
 * @param {object} part a part of the composition
 * @param {object} catalogue the parts catalogue
 * @returns {string} '#rrggbb'
 */
export const colourOf = (part, catalogue) => {
    const entry = entryOf(part, catalogue);
    if (!entry) {
        return FALLBACK_COLOUR;
    }
    const styles = entry.styles || {};
    if (part.style && Object.prototype.hasOwnProperty.call(styles, part.style)) {
        return styles[part.style];
    }
    return entry.colour || FALLBACK_COLOUR;
};

/**
 * The material of a part's main body: one per type and style, so parts that look the same share it.
 *
 * @param {object} part a part of the composition
 * @param {object} catalogue the parts catalogue
 * @returns {{name: string, color: string}}
 */
const bodyMaterial = (part, catalogue) => {
    const entry = entryOf(part, catalogue) || {};
    const styles = entry.styles || {};
    const style = (part.style && Object.prototype.hasOwnProperty.call(styles, part.style)) ? part.style : 'default';
    return {name: part.type + '-' + style, color: colourOf(part, catalogue)};
};

/**
 * A box turned about y.
 *
 * @param {number[]} centre [x, y, z] in the world
 * @param {number[]} half half sizes [along local x, along y, along local z]
 * @param {number[]} turn [cos, sin] of the yaw: local x is (cos, 0, -sin) and local z is (sin, 0, cos)
 * @returns {{centre: number[], half: number[], turn: number[]}}
 */
const box = (centre, half, turn) => ({centre, half, turn});

/**
 * A point in a part's own frame, in the world.
 *
 * @param {number[]} origin the part's origin in the world [x, y, z]
 * @param {number[]} turn [cos, sin] of the part's yaw
 * @param {number[]} local [x, y, z] in the part's frame
 * @returns {number[]}
 */
const place = (origin, turn, local) => {
    const [c, s] = turn;
    return [
        origin[0] + local[0] * c + local[2] * s,
        origin[1] + local[1],
        origin[2] - local[0] * s + local[2] * c,
    ];
};

/**
 * The sizes of a part: its own w and d when its type may be resized, else the catalogue's.
 *
 * @param {object} part a part of the composition
 * @param {object} entry the type's catalogue entry
 * @returns {number[]} [w, h, d]
 */
const sizeOf = (part, entry) => {
    const size = Array.isArray(entry.size) ? entry.size : [1, 1, 1];
    const resizable = Array.isArray(entry.resizable) ? entry.resizable : [];
    const w = resizable.includes('w') ? num(part.w, size[0]) : size[0];
    const d = resizable.includes('d') ? num(part.d, size[2]) : size[2];
    return [Math.max(0.01, w), Math.max(0.01, size[1]), Math.max(0.01, d)];
};

/**
 * The pieces of a wall: solid segments around its openings, lintels over doors, the wall above and below each
 * window, and a pane of glass in it. A wall's ends reach half its thickness past its grid points, so two walls
 * meeting at a corner close it.
 *
 * @param {object} part the wall
 * @param {object} catalogue the parts catalogue
 * @param {number} y the level's y
 * @returns {object[]} pieces {what, material, boxes, quads}
 */
const wallPieces = (part, catalogue, y) => {
    const spec = (catalogue && catalogue.wall) || {};
    const door = spec.door || {width: 0.9, height: 2.1};
    const windowspec = spec.window || {width: 1.2, height: 1.0, sill: 0.9};
    const t = num(spec.thickness, 0.15);
    const h = num(part.h, num(spec.height, 2.6));
    const x1 = num(part.x1, 0);
    const z1 = num(part.z1, 0);
    const dx = num(part.x2, 0) - x1;
    const dz = num(part.z2, 0) - z1;
    const length = Math.hypot(dx, dz);
    if (!(length > 0) || !(h > 0)) {
        return [];
    }
    const ux = dx / length;
    const uz = dz / length;
    // Local x runs along the wall, local z across it: (cos, -sin) = (ux, uz).
    const turn = [ux, -uz];
    const origin = [x1, y, z1];
    const solid = [];
    const glass = [];
    /**
     * Adds a piece of wall between two distances along it and two heights.
     *
     * @param {object[]} list where to add it
     * @param {number} a start, metres from (x1, z1)
     * @param {number} b end
     * @param {number} bottom height above the level
     * @param {number} top height above the level
     * @param {number} depth thickness across the wall
     */
    const add = (list, a, b, bottom, top, depth) => {
        if (b - a > 1e-6 && top - bottom > 1e-6) {
            list.push(box(place(origin, turn, [(a + b) / 2, (bottom + top) / 2, 0]),
                [(b - a) / 2, (top - bottom) / 2, depth / 2], turn));
        }
    };
    const openings = (Array.isArray(part.openings) ? part.openings : [])
        .filter((o) => o && (o.kind === 'door' || o.kind === 'window'))
        .map((o) => {
            const width = o.kind === 'door' ? num(door.width, 0.9) : num(windowspec.width, 1.2);
            const at = num(o.at, length / 2);
            return {kind: o.kind, a: Math.max(0, at - width / 2), b: Math.min(length, at + width / 2)};
        })
        .filter((o) => o.b > o.a)
        // The same order as composer_walk's obstacle boxes (start, then end), so overlapping openings cut alike.
        .sort((p, q) => (p.a - q.a) || (p.b - q.b));
    let cursor = -t / 2;
    for (const o of openings) {
        const a = Math.max(cursor, o.a);
        add(solid, cursor, a, 0, h, t);
        if (o.kind === 'door') {
            add(solid, a, o.b, Math.min(h, num(door.height, 2.1)), h, t);
        } else {
            const sill = Math.min(h, num(windowspec.sill, 0.9));
            const top = Math.min(h, sill + num(windowspec.height, 1.0));
            add(solid, a, o.b, 0, sill, t);
            add(solid, a, o.b, top, h, t);
            add(glass, a, o.b, sill, top, 0.02);
        }
        cursor = Math.max(cursor, o.b);
    }
    add(solid, cursor, length + t / 2, 0, h, t);
    const pieces = [{what: 'wall', material: bodyMaterial(part, catalogue), boxes: solid, quads: []}];
    if (glass.length) {
        const glasscolour = ((entryOf({type: 'wall'}, catalogue) || {}).styles || {}).glass || '#a9c8d8';
        pieces.push({what: 'glass', material: {name: 'glass', color: glasscolour, opacity: GLASS_OPACITY},
            boxes: glass, quads: []});
    }
    return pieces;
};

/**
 * The pieces of any part other than a wall, built in the part's own frame and turned by its yaw.
 *
 * @param {object} part the part
 * @param {number} index its index in the composition's parts
 * @param {object} catalogue the parts catalogue
 * @param {number} y the level's y
 * @returns {object[]} pieces {what, material, boxes, quads}
 */
const partPieces = (part, index, catalogue, y) => { // eslint-disable-line complexity
    const entry = entryOf(part, catalogue);
    if (!entry) {
        return [];
    }
    if (part.type === 'wall') {
        return wallPieces(part, catalogue, y);
    }
    const turn = turnOf(part);
    const origin = [num(part.x, 0), y, num(part.z, 0)];
    const [w, h, d] = sizeOf(part, entry);
    const body = bodyMaterial(part, catalogue);
    const boxes = [];
    /**
     * Adds a box given in the part's frame.
     *
     * @param {object[]} list where to add it
     * @param {number[]} c centre [x, y, z] in the part's frame
     * @param {number[]} hs half sizes [x, y, z] in the part's frame
     */
    const add = (list, c, hs) => {
        list.push(box(place(origin, turn, c), hs, turn));
    };
    switch (part.type) {
        case 'floor': {
            add(boxes, [0, -FLOOR_THICKNESS / 2, 0], [w / 2, FLOOR_THICKNESS / 2, d / 2]);
            return [{what: 'floor', material: body, boxes, quads: []}];
        }
        case 'table': {
            const top = 0.04;
            const leg = 0.05;
            add(boxes, [0, h - top / 2, 0], [w / 2, top / 2, d / 2]);
            for (const sx of [-1, 1]) {
                for (const sz of [-1, 1]) {
                    add(boxes, [sx * (w / 2 - leg), (h - top) / 2, sz * (d / 2 - leg)], [leg / 2, (h - top) / 2, leg / 2]);
                }
            }
            return [{what: 'table', material: body, boxes, quads: []}];
        }
        case 'chair': {
            const seat = Math.min(h, num(entry.seat, 0.45));
            const board = 0.04;
            add(boxes, [0, seat - board / 2, 0], [w / 2, board / 2, d / 2]);
            // The back is behind someone sitting, who faces the chair's forward (+z).
            add(boxes, [0, (seat + h) / 2, -(d / 2 - board / 2)], [w / 2, (h - seat) / 2, board / 2]);
            for (const sx of [-1, 1]) {
                for (const sz of [-1, 1]) {
                    add(boxes, [sx * (w / 2 - board / 2), (seat - board) / 2, sz * (d / 2 - board / 2)],
                        [board / 2, (seat - board) / 2, board / 2]);
                }
            }
            return [{what: 'chair', material: body, boxes, quads: []}];
        }
        case 'bench': {
            const seat = Math.min(h, num(entry.seat, 0.45));
            const board = 0.05;
            add(boxes, [0, seat - board / 2, 0], [w / 2, board / 2, d / 2]);
            for (const sx of [-1, 1]) {
                add(boxes, [sx * (w / 2 - 0.08), (seat - board) / 2, 0], [board / 2, (seat - board) / 2, d / 2 - 0.02]);
            }
            return [{what: 'bench', material: body, boxes, quads: []}];
        }
        case 'shelf': {
            const side = 0.02;
            for (const sx of [-1, 1]) {
                add(boxes, [sx * (w / 2 - side / 2), h / 2, 0], [side / 2, h / 2, d / 2]);
            }
            add(boxes, [0, h / 2, -(d / 2 - 0.005)], [w / 2 - side, h / 2, 0.005]);
            for (let k = 0; k < 4; k++) {
                add(boxes, [0, side / 2 + k * (h - side) / 3, 0.005], [w / 2 - side, side / 2, d / 2 - 0.005]);
            }
            return [{what: 'shelf', material: body, boxes, quads: []}];
        }
        case 'plant': {
            const potheight = Math.min(h / 2, 0.4);
            const pot = [];
            add(pot, [0, potheight / 2, 0], [w * 0.35, potheight / 2, d * 0.35]);
            add(boxes, [0, (potheight + h) / 2, 0], [w / 2, (h - potheight) / 2, d / 2]);
            return [
                {what: 'pot', material: {name: 'plant-pot', color: POT_COLOUR}, boxes: pot, quads: []},
                {what: 'leaves', material: body, boxes, quads: []},
            ];
        }
        case 'sign': {
            const centre = num(entry.centre, 1.8);
            add(boxes, [0, centre, 0], [w / 2, h / 2, d / 2]);
            const [c, s] = turn;
            const quad = {
                centre: place(origin, turn, [0, centre, d / 2 + SIGN_FACE_OFFSET]),
                normal: [s, 0, c],
                // Seen from the front, the viewer's right is the part's local +x: (cos, 0, -sin).
                u: [c, 0, 0 - s],
                v: [0, 1, 0],
                half: [Math.max(0.005, w / 2 - SIGN_FACE_MARGIN), Math.max(0.005, h / 2 - SIGN_FACE_MARGIN)],
            };
            return [
                {what: 'board', material: {name: 'sign-board', color: colourOf(part, catalogue)}, boxes, quads: []},
                {what: 'face', material: {name: 'decal-sign-' + index, color: colourOf(part, catalogue), decal: true,
                    text: String(part.text === undefined || part.text === null ? '' : part.text).slice(0, 60),
                    textColor: entry.text || '#ffffff'}, boxes: [], quads: [quad]},
            ];
        }
        case 'screen': {
            const centre = num(entry.centre, 1.6);
            add(boxes, [0, centre, 0], [w / 2, h / 2, d / 2]);
            return [{what: 'board', material: {name: 'screen-board', color: colourOf(part, catalogue)}, boxes, quads: []}];
        }
        default: {
            // A counter and any other plain type: one block standing on the level.
            add(boxes, [0, h / 2, 0], [w / 2, h / 2, d / 2]);
            return [{what: part.type, material: body, boxes, quads: []}];
        }
    }
};

/**
 * The world-space axis-aligned box of a turned box.
 *
 * @param {object} b a box from box()
 * @returns {{min: number[], max: number[]}}
 */
const boxBounds = (b) => {
    const [c, s] = b.turn;
    const ex = Math.abs(c) * b.half[0] + Math.abs(s) * b.half[2];
    const ez = Math.abs(s) * b.half[0] + Math.abs(c) * b.half[2];
    return {
        min: [b.centre[0] - ex, b.centre[1] - b.half[1], b.centre[2] - ez],
        max: [b.centre[0] + ex, b.centre[1] + b.half[1], b.centre[2] + ez],
    };
};

/**
 * The world-space axis-aligned box of a quad.
 *
 * @param {object} q a quad {centre, u, v, half}
 * @returns {{min: number[], max: number[]}}
 */
const quadBounds = (q) => {
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (const su of [-1, 1]) {
        for (const sv of [-1, 1]) {
            for (let i = 0; i < 3; i++) {
                const p = q.centre[i] + su * q.half[0] * q.u[i] + sv * q.half[1] * q.v[i];
                min[i] = Math.min(min[i], p);
                max[i] = Math.max(max[i], p);
            }
        }
    }
    return {min, max};
};

/**
 * The world-space axis-aligned box around a part, for picking it in the view.
 *
 * @param {object} part a part of the composition
 * @param {object} catalogue the parts catalogue
 * @param {number} [y=0] the y of the part's level (the composition's levels[part.level].y)
 * @returns {{min: number[], max: number[]}|null} null for a part with nothing to draw (an unknown type, an empty wall)
 */
export const partBox = (part, catalogue, y = 0) => {
    const pieces = partPieces(part || {}, 0, catalogue, num(y, 0));
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    let any = false;
    for (const piece of pieces) {
        for (const bounds of [...piece.boxes.map(boxBounds), ...piece.quads.map(quadBounds)]) {
            any = true;
            for (let i = 0; i < 3; i++) {
                min[i] = Math.min(min[i], bounds.min[i]);
                max[i] = Math.max(max[i], bounds.max[i]);
            }
        }
    }
    return any ? {min, max} : null;
};

/**
 * Appends one quad (two triangles, counter-clockwise seen from where its normal points) to growing arrays.
 * u runs from -half[0] to +half[0] along the u axis (0 to 1), v likewise along the v axis; u x v is the normal.
 *
 * @param {object} out {positions, normals, uvs, indices} plain arrays
 * @param {number[]} centre the quad's centre
 * @param {number[]} normal its outward normal
 * @param {number[]} u the axis along which the texture's u grows
 * @param {number[]} v the axis along which the texture's v grows
 * @param {number[]} half half sizes along u and v
 */
const pushQuad = (out, centre, normal, u, v, half) => {
    const base = out.positions.length / 3;
    const corners = [[-1, -1, 0, 0], [1, -1, 1, 0], [1, 1, 1, 1], [-1, 1, 0, 1]];
    for (const [su, sv, tu, tv] of corners) {
        for (let i = 0; i < 3; i++) {
            out.positions.push(centre[i] + su * half[0] * u[i] + sv * half[1] * v[i]);
            out.normals.push(normal[i]);
        }
        out.uvs.push(tu, tv);
    }
    out.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
};

/**
 * Appends a box's six faces to growing arrays.
 *
 * @param {object} out {positions, normals, uvs, indices} plain arrays
 * @param {object} b a box from box()
 */
const pushBox = (out, b) => {
    const [c, s] = b.turn;
    // 0 - x rather than -x, so no normal carries a negative zero.
    const X = [c, 0, 0 - s];
    const Y = [0, 1, 0];
    const Z = [s, 0, c];
    const neg = (a) => [0 - a[0], 0 - a[1], 0 - a[2]];
    const at = (axis, h) => [b.centre[0] + axis[0] * h, b.centre[1] + axis[1] * h, b.centre[2] + axis[2] * h];
    const [hx, hy, hz] = b.half;
    // Each face: normal, u, v (u x v = normal), and the half sizes along u and v.
    pushQuad(out, at(X, hx), X, neg(Z), Y, [hz, hy]);
    pushQuad(out, at(X, -hx), neg(X), Z, Y, [hz, hy]);
    pushQuad(out, at(Z, hz), Z, X, Y, [hx, hy]);
    pushQuad(out, at(Z, -hz), neg(Z), neg(X), Y, [hx, hy]);
    pushQuad(out, at(Y, hy), Y, X, neg(Z), [hx, hz]);
    pushQuad(out, at(Y, -hy), neg(Y), X, Z, [hx, hz]);
};

/**
 * The meshes of a composition: for each part, one mesh per material it uses (a wall's segments in one mesh and
 * its glass in another, a sign's board and its face).
 *
 * @param {object} doc the composition (composer.json, schema vrroom-composer/1)
 * @param {object} catalogue the parts catalogue (environments/composer/catalogue.json)
 * @returns {Array<{name: string, part: number, material: {name: string, color: string, decal?: boolean,
 *     text?: string, textColor?: string, opacity?: number}, positions: Float32Array, normals: Float32Array,
 *     uvs: Float32Array, indices: Uint32Array}>}
 */
export const buildMeshes = (doc, catalogue) => {
    const parts = Array.isArray(doc && doc.parts) ? doc.parts : [];
    const meshes = [];
    parts.forEach((part, index) => {
        if (!part || typeof part !== 'object') {
            return;
        }
        for (const piece of partPieces(part, index, catalogue, levelY(doc, part))) {
            const out = {positions: [], normals: [], uvs: [], indices: []};
            piece.boxes.forEach((b) => pushBox(out, b));
            piece.quads.forEach((q) => pushQuad(out, q.centre, q.normal, q.u, q.v, q.half));
            if (!out.indices.length) {
                continue;
            }
            meshes.push({
                name: 'p' + index + '-' + piece.what,
                part: index,
                material: piece.material,
                positions: new Float32Array(out.positions),
                normals: new Float32Array(out.normals),
                uvs: new Float32Array(out.uvs),
                indices: new Uint32Array(out.indices),
            });
        }
    });
    return meshes;
};
