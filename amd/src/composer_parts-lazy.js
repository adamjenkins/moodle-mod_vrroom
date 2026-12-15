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
 * mesh records out, for the GLB writer (composer_glb-lazy.js) and the three.js view. It imports only the walk module
 * (mod_vrroom/composer_walk, for the flights of stairs, stairwells and railings, so what is drawn is what is walked),
 * so tests/js/composer_parts.test.mjs runs it in Node with tests/js/support/amd-names.mjs.
 *
 * - Coordinates are metres, y up. A part's yaw (rot, 0/90/180/270) turns it about y; yaw 0 faces +z and the
 *   forward direction is (sin rot, 0, cos rot). w runs along the part's local x, d along its local z.
 * - Every part is made of simple boxes (few triangles). A floor is a slab 0.1 m thick whose top is at the
 *   level's y. A wall runs between two grid points and is cut around its doors and windows.
 * - A flight of stairs is n solid step boxes, each from the lower level up to its own top, with a railing on each
 *   side. A floor on the level a flight rises to is cut around the flight's footprint (the stairwell). An upper
 *   level's open edges get railings. Railings are drawn from composer_walk's railings(), material 'rail'.
 * - A prop (stage 4, type 'prop', its model from an installed room pack) gives no meshes here: the view draws its .glb
 *   and the app merges it into room.glb (composer_glb-lazy.js mergeGlb()). partBox() gives its catalogue box.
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

import {floors, stairsOf, cutRects, stepBoxes, flightRails, railings, flightOf, RAIL_H} from 'mod_vrroom/composer_walk-lazy';

/** How thick a floor slab is (metres), below the level's y. */
export const FLOOR_THICKNESS = 0.1;

/** How far a sign's face stands in front of its board (metres), so the two never fight for the same pixels. */
export const SIGN_FACE_OFFSET = 0.003;

/** The margin (metres) between the edge of a sign's board and the edge of its face. */
export const SIGN_FACE_MARGIN = 0.02;

/** The colour of a part whose type the catalogue does not know. */
const FALLBACK_COLOUR = '#808080';

/** The colour of railings when the catalogue gives none. */
const RAIL_COLOUR = '#a3aab1';

/** The colour of ceilings and roofs when the catalogue gives none. */
const CEILING_COLOUR = '#f3f1ec';

/** The thickness of a ceiling or roof slab (metres) when the catalogue gives none. */
const CEILING_THICKNESS = 0.05;

/** The rise of a new level above the one below it (metres) when the catalogue gives none. */
const LEVEL_STEP = 3;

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
    if (part.type === 'prop') {
        // Its own model: the view and the room's .glb draw it (mergeGlb()).
        return [];
    }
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
        case 'stairs': {
            // Drawn from its flight in buildMeshes(), which knows the levels it joins.
            return [];
        }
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
 * The world-space box around a flight of stairs, for picking it: its whole footprint, from its level up to the top
 * of its railings at the head.
 *
 * @param {object} part the stairs part
 * @param {object} catalogue the parts catalogue
 * @param {number} y the y of the level it stands on
 * @param {object|null} doc the composition (for the y of the level it rises to), or null
 * @returns {{min: number[], max: number[]}|null}
 */
const stairsBox = (part, catalogue, y, doc) => {
    let top = y + num(catalogue && catalogue.levels && catalogue.levels.step, LEVEL_STEP);
    if (doc) {
        const levels = Array.isArray(doc.levels) ? doc.levels : [];
        const level = levels[num(part.to, -1)];
        top = level ? num(level.y, 0) : y;
    }
    const flight = flightOf(part, y, top, catalogue);
    if (!flight) {
        return null;
    }
    return {min: [flight.rect.min[0], y, flight.rect.min[1]], max: [flight.rect.max[0], top + RAIL_H, flight.rect.max[1]]};
};

/**
 * A prop of the catalogue (catalogue.props, stage 4: {key, name, category, size, obstacle, seats, triangles, bytes,
 * url}) by its key ('<pack>/<id>'), or null.
 *
 * @param {object} catalogue the parts catalogue as the page gives it
 * @param {string} key the prop's key
 * @returns {object|null}
 */
export const propOf = (catalogue, key) => {
    const props = catalogue && Array.isArray(catalogue.props) ? catalogue.props : [];
    return props.find((p) => p && p.key === key) || null;
};

/**
 * The world-space box of a placed prop: its catalogue size [w, h, d] turned by its rot (90 and 270 swap w and d in
 * plan), centred on its x and z, from its level's y up to its height.
 *
 * @param {object} part the prop part {type: 'prop', prop, x, z, rot}
 * @param {object} catalogue the parts catalogue (catalogue.props)
 * @param {number} y the y of its level
 * @returns {{min: number[], max: number[]}|null} null for a prop the catalogue does not have
 */
const propBox = (part, catalogue, y) => {
    const prop = propOf(catalogue, part.prop);
    if (!prop || !Array.isArray(prop.size) || prop.size.length !== 3) {
        return null;
    }
    const [w, h, d] = prop.size.map((v) => Math.max(0.01, num(v, 0.01)));
    const turned = yawOf(part) % 180 !== 0;
    const ex = (turned ? d : w) / 2;
    const ez = (turned ? w : d) / 2;
    const x = num(part.x, 0);
    const z = num(part.z, 0);
    return {min: [x - ex, y, z - ez], max: [x + ex, y + h, z + ez]};
};

/**
 * The world-space axis-aligned box around a part, for picking it in the view.
 *
 * @param {object} part a part of the composition
 * @param {object} catalogue the parts catalogue
 * @param {number} [y=0] the y of the part's level (the composition's levels[part.level].y)
 * @param {object|null} [doc=null] the composition, for a flight of stairs: the y of the level it rises to (without
 *     it, a flight is taken to rise the catalogue's levels.step, 3 m)
 * @returns {{min: number[], max: number[]}|null} null for a part with nothing to draw (an unknown type, an empty wall,
 *     a flight that does not rise)
 */
export const partBox = (part, catalogue, y = 0, doc = null) => {
    if (part && part.type === 'stairs') {
        return stairsBox(part, catalogue, num(y, 0), doc);
    }
    if (part && part.type === 'prop') {
        return propBox(part, catalogue, num(y, 0));
    }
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
 * The material of railings: one for every railing, coloured by the catalogue's rail block.
 *
 * @param {object} catalogue the parts catalogue
 * @returns {{name: string, color: string}}
 */
const railMaterial = (catalogue) => ({name: 'rail', color: (catalogue && catalogue.rail && catalogue.rail.colour) || RAIL_COLOUR});

/**
 * An axis-aligned world box {min, max} as a box().
 *
 * @param {{min: number[], max: number[]}} b the box
 * @returns {{centre: number[], half: number[], turn: number[]}}
 */
const worldBox = (b) => box([(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2],
    [(b.max[0] - b.min[0]) / 2, (b.max[1] - b.min[1]) / 2, (b.max[2] - b.min[2]) / 2], [1, 0]);

/**
 * The pieces of a floor cut around stairwells: one slab box per plan rectangle left, 0.1 m thick below the level.
 *
 * @param {object} part the floor
 * @param {object} catalogue the parts catalogue
 * @param {number} y the level's y
 * @param {Array<{min: number[], max: number[]}>} rects the plan rectangles left of it
 * @returns {object[]} pieces {what, material, boxes, quads}
 */
const floorPieces = (part, catalogue, y, rects) => [{what: 'floor', material: bodyMaterial(part, catalogue),
    boxes: rects.map((r) => worldBox({min: [r.min[0], y - FLOOR_THICKNESS, r.min[1]], max: [r.max[0], y, r.max[1]]})),
    quads: []}];

/**
 * The pieces of a flight of stairs: its step boxes in the part's colour, and its two side railings.
 *
 * @param {object} part the stairs part
 * @param {object} flight its flight from composer_walk's stairsOf()
 * @param {object} catalogue the parts catalogue
 * @returns {object[]} pieces {what, material, boxes, quads}
 */
const stairsPieces = (part, flight, catalogue) => [
    {what: 'stairs', material: bodyMaterial(part, catalogue), boxes: stepBoxes(flight).map(worldBox), quads: []},
    {what: 'rail', material: railMaterial(catalogue), boxes: flightRails(flight).map(worldBox), quads: []},
];

/**
 * A mesh record from pieces' boxes and quads, or null when there is nothing to draw.
 *
 * @param {string} name the mesh's name
 * @param {number} part the part's index (-1 for no part)
 * @param {object} piece a piece {material, boxes, quads}
 * @returns {object|null}
 */
const meshOf = (name, part, piece) => {
    const out = {positions: [], normals: [], uvs: [], indices: []};
    piece.boxes.forEach((b) => pushBox(out, b));
    piece.quads.forEach((q) => pushQuad(out, q.centre, q.normal, q.u, q.v, q.half));
    if (!out.indices.length) {
        return null;
    }
    return {
        name,
        part,
        material: piece.material,
        positions: new Float32Array(out.positions),
        normals: new Float32Array(out.normals),
        uvs: new Float32Array(out.uvs),
        indices: new Uint32Array(out.indices),
    };
};

/**
 * The meshes of a composition: for each part, one mesh per material it uses (a wall's segments in one mesh and
 * its glass in another, a sign's board and its face, a flight's steps and its railings 'p<i>-rail'), then the
 * railings of each upper level's open edges as one mesh, 'rails' for level 1 and 'rails-<L>' above (part -1), then
 * the ceilings and roof the levels ask for (coverMeshes()). A floor
 * on a level that a flight rises to is cut around the flight's footprint. Every mesh carries its level: a part's
 * 'level' (a flight's is the level at its foot), a railing mesh the level it guards; the view hides and fades by it.
 *
 * @param {object} doc the composition (composer.json, schema vrroom-composer/1)
 * @param {object} catalogue the parts catalogue (environments/composer/catalogue.json)
 * @returns {Array<{name: string, part: number, level: number, material: {name: string, color: string, decal?: boolean,
 *     text?: string, textColor?: string, opacity?: number}, positions: Float32Array, normals: Float32Array,
 *     uvs: Float32Array, indices: Uint32Array}>}
 */
export const buildMeshes = (doc, catalogue) => {
    const parts = Array.isArray(doc && doc.parts) ? doc.parts : [];
    const composition = doc || {};
    const flights = stairsOf(composition, catalogue);
    const floorbypart = new Map();
    floors(composition, catalogue).forEach((f) => floorbypart.set(f.part, f));
    const meshes = [];
    parts.forEach((part, index) => {
        if (!part || typeof part !== 'object') {
            return;
        }
        const y = levelY(doc, part);
        let pieces = null;
        if (part.type === 'stairs') {
            const flight = flights.find((f) => f.part === index);
            pieces = flight ? stairsPieces(part, flight, catalogue) : [];
        } else if (part.type === 'floor' && floorbypart.has(index)) {
            const f = floorbypart.get(index);
            const rect = {min: f.min, max: f.max};
            const cut = cutRects([rect], flights.filter((g) => g.to === f.level).map((g) => g.rect));
            if (cut.length !== 1 || cut[0] !== rect) {
                pieces = floorPieces(part, catalogue, y, cut);
            }
        }
        if (pieces === null) {
            pieces = partPieces(part, index, catalogue, y);
        }
        const level = Math.trunc(num(part.level, 0));
        for (const piece of pieces) {
            const mesh = meshOf('p' + index + '-' + piece.what, index, piece);
            if (mesh) {
                mesh.level = level;
                meshes.push(mesh);
            }
        }
    });
    // The edge railings of each upper level as one mesh, 'rails' for level 1 and 'rails-<L>' above it, so the view
    // can hide and fade them with their level. A railing belongs to the level whose y is at its foot.
    const levels = Array.isArray(composition.levels) ? composition.levels : [];
    const bylevel = new Map();
    railings(composition, catalogue).filter((r) => r.part < 0).forEach((r) => {
        const level = levels.findIndex((l) => l && Math.abs(num(l.y, 0) - r.min[1]) < 1e-6);
        if (!bylevel.has(level)) {
            bylevel.set(level, []);
        }
        bylevel.get(level).push(r);
    });
    [...bylevel.keys()].sort((a, b) => a - b).forEach((level) => {
        const name = level === 1 ? 'rails' : 'rails-' + level;
        const mesh = meshOf(name, -1, {material: railMaterial(catalogue), boxes: bylevel.get(level).map(worldBox), quads: []});
        if (mesh) {
            mesh.level = Math.max(0, level);
            meshes.push(mesh);
        }
    });
    meshes.push(...coverMeshes(composition, catalogue, flights));
    return meshes;
};

/**
 * The ceilings and the roof a composition's levels ask for (level.ceiling 'flat'; nothing when absent, so a room
 * that chose none is drawn as before). A level below the top gets a ceiling over its own floors, just under the
 * floor slab of the level above and cut round every flight that passes through it: 'ceiling-<L>'. The top level's
 * choice is the roof: over the floors of every level, on the top of the top level's walls (the catalogue's wall
 * height, or a taller wall there): 'roof'. Neither is ever part of the walk floor (the server works that out from the
 * floors alone); each carries ceiling: true, so the composer's view can leave it out.
 *
 * @param {object} doc the composition
 * @param {object} catalogue the parts catalogue (ceiling.colour, ceiling.thickness, wall.height)
 * @param {object[]} flights its flights from composer_walk's stairsOf()
 * @returns {object[]} mesh records as buildMeshes()'s, with ceiling: true
 */
const coverMeshes = (doc, catalogue, flights) => {
    const levels = Array.isArray(doc.levels) ? doc.levels : [];
    const spec = (catalogue && catalogue.ceiling) || {};
    const material = {name: 'ceiling', color: spec.colour || CEILING_COLOUR};
    const thick = num(spec.thickness, CEILING_THICKNESS);
    const all = floors(doc, catalogue);
    const top = levels.length - 1;
    const out = [];
    levels.forEach((level, index) => {
        if (!level || level.ceiling !== 'flat') {
            return;
        }
        let under;
        let rects;
        if (index < top) {
            under = num(levels[index + 1].y, 0) - FLOOR_THICKNESS - 0.002;
            const holes = flights.filter((f) => f.y0 < under && f.y1 > under - thick).map((f) => f.rect);
            rects = cutRects(all.filter((f) => f.level === index).map((f) => ({min: f.min, max: f.max})), holes);
        } else {
            const walls = (Array.isArray(doc.parts) ? doc.parts : [])
                .filter((p) => p && p.type === 'wall' && Math.trunc(num(p.level, 0)) === index)
                .map((p) => num(p.h, 0));
            const wallh = num(catalogue && catalogue.wall && catalogue.wall.height, 2.6);
            under = num(level.y, 0) + Math.max(wallh, ...walls);
            rects = all.map((f) => ({min: f.min, max: f.max}));
        }
        // A ceiling hangs below the line under the next floor; the roof sits on the walls' tops.
        const [y0, y1] = index < top ? [under - thick, under] : [under, under + thick];
        const boxes = rects.map((r) => worldBox({min: [r.min[0], y0, r.min[1]], max: [r.max[0], y1, r.max[1]]}));
        const mesh = meshOf(index < top ? 'ceiling-' + index : 'roof', -1, {material, boxes, quads: []});
        if (mesh) {
            mesh.level = index;
            mesh.ceiling = true;
            out.push(mesh);
        }
    });
    return out;
};
