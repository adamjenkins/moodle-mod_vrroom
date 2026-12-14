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
 * The room composer's list view: every part and place of a composition as a table row with labelled number
 * fields, edited by keyboard alone. The rules are pure functions (rows(), applyEdit(), removeRow(), changeText())
 * so node tests run them directly; render() draws the table.
 *
 * Rows and fields:
 * - a part other than a wall: x, z (the centre of its footprint), rot (0, 90, 180, 270), and w and d when the
 *   catalogue lets its type be resized;
 * - a wall: x, z (its centre), rot (the direction from its first end to its second: 0 is +x, 90 is -z, 180 is -x,
 *   270 is +z, as a part's local x turns) and w (its length). Its ends stay on grid points;
 * - a place: x, z, its name, and yaw (not a zone), w (a screen's width; a zone's width) and d (a zone's depth).
 *
 * @module     mod_vrroom/composer_listview
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** The grid (metres) parts snap to. */
export const GRID = 0.5;

/** The step (metres) a place or a part typed into the list is rounded to: the walk floor's cell. */
export const STEP = 0.05;

/** What a place's name may be (unique per kind). */
export const NAMEPATTERN = /^[a-z0-9][a-z0-9_]{0,59}$/;

/** What a screen's name may be: a scene changes the screen by it, so it starts with a letter. */
export const SCREENPATTERN = /^[a-z][a-z0-9_]{0,39}$/;

/** The largest width (metres) of a named screen. */
export const MOSTSCREEN = 4;

/** The kinds of place, in the order the palette offers them. */
export const PLACEKINDS = ['start', 'spot', 'zone', 'seat', 'screen', 'pa'];

/** Every field a row may have, in column order. */
export const FIELDS = ['x', 'z', 'rot', 'w', 'd', 'name', 'yaw'];

/** How far from the origin (metres) anything may be put. */
export const REACH = 100;

/** The largest size (metres) of a part or a zone. */
export const MOSTSIZE = 50;

/** How far in front of a seat (metres, from the front edge of its part) someone stands to sit down. */
export const APPROACH = 0.5;

/** @var {number} The square (m) a floor grows to take in round a click next to it (placeFloor()). */
export const GROW = 2;

/** A zone's height (metres above its level). */
export const ZONEHEIGHT = 2.5;

/**
 * Round a number to 3 decimals (so 0.1 + 0.2 reads 0.3).
 *
 * @param {number} v The number.
 * @returns {number}
 */
export const round3 = (v) => {
    const r = Math.round(v * 1000) / 1000;
    return Object.is(r, -0) ? 0 : r;
};

/**
 * Snap a number to a step.
 *
 * @param {number} v The number.
 * @param {number} step The step.
 * @returns {number}
 */
export const snap = (v, step) => round3(Math.round(v / step) * step);

/**
 * A number for a person to read: at most 2 decimals, no trailing zeros.
 *
 * @param {number} v The number.
 * @returns {string}
 */
export const shown = (v) => String(Math.round(v * 100) / 100);

/**
 * A deep copy of a composition.
 *
 * @param {Object} doc The composition.
 * @returns {Object}
 */
export const copyDoc = (doc) => JSON.parse(JSON.stringify(doc));

/**
 * A finite number, or a default.
 *
 * @param {*} value The value.
 * @param {number} fallback The default.
 * @returns {number}
 */
const num = (value, fallback) => (typeof value === 'number' && Number.isFinite(value) ? value : fallback);

/**
 * Turn a yaw into 0 <= yaw < 360.
 *
 * @param {number} yaw Degrees.
 * @returns {number}
 */
export const normaliseYaw = (yaw) => round3(((yaw % 360) + 360) % 360);

/**
 * The catalogue entry of a part's type, or null.
 *
 * @param {Object|null} catalogue The parts catalogue.
 * @param {string} type The part type.
 * @returns {Object|null}
 */
const entryOf = (catalogue, type) => {
    const parts = (catalogue && catalogue.parts) || {};
    return Object.prototype.hasOwnProperty.call(parts, type) ? parts[type] : null;
};

/**
 * Whether a part's type may be resized along w or d. Without a catalogue, whether the part carries that size.
 *
 * @param {Object|null} catalogue The parts catalogue.
 * @param {Object} part The part.
 * @param {string} axis 'w' or 'd'.
 * @returns {boolean}
 */
export const resizable = (catalogue, part, axis) => {
    const entry = entryOf(catalogue, part.type);
    if (entry) {
        return Array.isArray(entry.resizable) && entry.resizable.includes(axis);
    }
    return typeof part[axis] === 'number';
};

/**
 * A part's w or d: its own, else the catalogue's.
 *
 * @param {Object|null} catalogue The parts catalogue.
 * @param {Object} part The part.
 * @param {string} axis 'w' or 'd'.
 * @returns {number}
 */
export const sizeOf = (catalogue, part, axis) => {
    const entry = entryOf(catalogue, part.type);
    const size = entry && Array.isArray(entry.size) ? entry.size : [1, 1, 1];
    return num(part[axis], axis === 'w' ? size[0] : size[2]);
};

/**
 * A wall's centre, length and direction.
 *
 * @param {Object} wall The wall part {x1, z1, x2, z2}.
 * @returns {{x: number, z: number, length: number, rot: number}}
 */
export const wallShape = (wall) => {
    const x1 = num(wall.x1, 0);
    const z1 = num(wall.z1, 0);
    const x2 = num(wall.x2, 0);
    const z2 = num(wall.z2, 0);
    const dx = x2 - x1;
    const dz = z2 - z1;
    let rot = 0;
    if (Math.abs(dx) >= Math.abs(dz)) {
        rot = dx >= 0 ? 0 : 180;
    } else {
        rot = dz < 0 ? 90 : 270;
    }
    return {x: round3((x1 + x2) / 2), z: round3((z1 + z2) / 2), length: round3(Math.abs(dx) + Math.abs(dz)), rot: rot};
};

/**
 * The unit direction of a wall's rot (a part's local x turned by it: (cos, 0, -sin)).
 *
 * @param {number} rot 0, 90, 180 or 270.
 * @returns {number[]} [dx, dz]
 */
export const wallDirection = (rot) => ({"0": [1, 0], "90": [0, -1], "180": [-1, 0], "270": [0, 1]})[rot] || [1, 0];

/**
 * The forward direction of a yaw: (sin yaw, cos yaw) in plan.
 *
 * @param {number} yaw Degrees.
 * @returns {number[]} [dx, dz]
 */
export const forward = (yaw) => {
    const r = yaw * Math.PI / 180;
    return [round3(Math.sin(r)), round3(Math.cos(r))];
};

/**
 * The way a named place faces in the room, in plan, as VR room reads its yaw. A start, a spot and the PA turn the
 * visitor's view (controls.teleport: the camera's rotation, so yaw 0 looks along -z); a seat's sitter and a screen's
 * face look along (sin yaw, cos yaw) (seats.js, the screens contract).
 *
 * @param {string} kind The place's kind (start, spot, pa, seat, screen).
 * @param {number} yaw Degrees.
 * @returns {number[]} [dx, dz]
 */
export const facing = (kind, yaw) => {
    const [x, z] = forward(yaw);
    return kind === 'seat' || kind === 'screen' ? [x, z] : [-x || 0, -z || 0];
};

/**
 * Drop a wall's openings that no longer fit along it.
 *
 * @param {Object} wall The wall (changed in place).
 * @param {Object|null} catalogue The parts catalogue (opening widths).
 */
const fitOpenings = (wall, catalogue) => {
    const spec = (catalogue && catalogue.wall) || {};
    const widths = {door: num((spec.door || {}).width, 0.9), window: num((spec.window || {}).width, 1.2)};
    const length = wallShape(wall).length;
    if (Array.isArray(wall.openings)) {
        wall.openings = wall.openings.filter((o) => {
            const half = (widths[o.kind] || 1) / 2;
            return num(o.at, -1) - half >= -1e-6 && num(o.at, -1) + half <= length + 1e-6;
        });
    }
};

/**
 * Floor where the teacher clicked with the floor tool. On a floor already: nothing changes. Near a floor of the same
 * level (within a new floor's own size of its edge): that floor grows to take in a GROW-square round the click, so
 * clicking along an edge makes one bigger floor, not overlapping ones. Anywhere else: a new floor of the catalogue's
 * size, centred there.
 *
 * @param {Object} doc The composition.
 * @param {Object} catalogue The parts catalogue.
 * @param {number} x Plan x of the click, on the grid.
 * @param {number} z Plan z of the click, on the grid.
 * @param {number} level The level.
 * @returns {Object} {doc: the new composition, index: the floor's part index (-1 when none), action: 'inside',
 *     'grown' or 'added'}
 */
export const placeFloor = (doc, catalogue, x, z, level = 0) => {
    const parts = Array.isArray(doc.parts) ? doc.parts : [];
    const reach = Math.max(sizeOf(catalogue, {type: 'floor'}, 'w'), sizeOf(catalogue, {type: 'floor'}, 'd'));
    let best = -1;
    let bestgap = Infinity;
    let bestrect = null;
    for (let i = 0; i < parts.length; i++) {
        const p = parts[i];
        if (!p || p.type !== 'floor' || (Number(p.level) || 0) !== level) {
            continue;
        }
        const turned = (Number(p.rot) || 0) % 180 !== 0;
        const w = sizeOf(catalogue, p, turned ? 'd' : 'w');
        const d = sizeOf(catalogue, p, turned ? 'w' : 'd');
        const rect = [Number(p.x) - w / 2, Number(p.z) - d / 2, Number(p.x) + w / 2, Number(p.z) + d / 2];
        const gap = Math.hypot(Math.max(rect[0] - x, 0, x - rect[2]), Math.max(rect[1] - z, 0, z - rect[3]));
        if (gap === 0) {
            return {doc: doc, index: i, action: 'inside'};
        }
        if (gap <= reach && gap < bestgap) {
            best = i;
            bestgap = gap;
            bestrect = rect;
        }
    }
    if (best >= 0) {
        const next = copyDoc(doc);
        const half = GROW / 2;
        const r = [Math.min(bestrect[0], x - half), Math.min(bestrect[1], z - half), Math.max(bestrect[2], x + half),
            Math.max(bestrect[3], z + half)];
        const w = Math.min(MOSTSIZE, round3(r[2] - r[0]));
        const d = Math.min(MOSTSIZE, round3(r[3] - r[1]));
        Object.assign(next.parts[best], {x: round3((r[0] + r[2]) / 2), z: round3((r[1] + r[3]) / 2), w: w, d: d, rot: 0});
        return {doc: next, index: best, action: 'grown'};
    }
    const next = copyDoc(doc);
    const part = {type: 'floor', level: level, x: round3(x), z: round3(z), rot: 0};
    part.w = sizeOf(catalogue, part, 'w');
    part.d = sizeOf(catalogue, part, 'd');
    next.parts.push(part);
    return {doc: next, index: next.parts.length - 1, action: 'added'};
};

/**
 * Whether a place name is already used by another place of the same list (a PA is a spot, so they share names).
 *
 * @param {Object} doc The composition.
 * @param {string} name The name.
 * @param {string} kind The place's kind.
 * @param {number} [except=-1] The index of the place being renamed.
 * @returns {boolean}
 */
export const nameTaken = (doc, name, kind, except = -1) => {
    /**
     * The list a kind's names are kept in.
     *
     * @param {string} k The kind.
     * @returns {string}
     */
    const list = (k) => (k === 'pa' ? 'spot' : k);
    return (Array.isArray(doc.places) ? doc.places : []).some((p, i) => i !== except && p && list(p.kind) === list(kind)
        && p.name === name);
};

/**
 * The first free default name of a new place: 'start' and 'pa' as they are, else the kind and a number ('spot2').
 *
 * @param {Object} doc The composition.
 * @param {string} kind The place's kind.
 * @returns {string}
 */
export const defaultName = (doc, kind) => {
    if ((kind === 'start' || kind === 'pa') && !nameTaken(doc, kind, kind)) {
        return kind;
    }
    for (let n = 1; ; n++) {
        if (!nameTaken(doc, `${kind}${n}`, kind)) {
            return `${kind}${n}`;
        }
    }
};

/**
 * The rows of the list: every part, then every place.
 *
 * @param {Object} doc The composition.
 * @param {Object|null} [catalogue] The parts catalogue (which sizes may change, and their defaults).
 * @returns {Array<Object>} rows {key ('part:3' or 'place:0'), group ('part'|'place'), index, type (the part type or
 *     the place kind), number (1-based among its type), name (a place's), fields (the editable fields, in FIELDS
 *     order), values ({field: value})}
 */
export const rows = (doc, catalogue = null) => {
    const out = [];
    const counts = {};
    const parts = Array.isArray(doc && doc.parts) ? doc.parts : [];
    const places = Array.isArray(doc && doc.places) ? doc.places : [];
    parts.forEach((part, index) => {
        if (!part || typeof part !== 'object') {
            return;
        }
        counts[part.type] = (counts[part.type] || 0) + 1;
        const row = {key: `part:${index}`, group: 'part', index: index, type: String(part.type), number: counts[part.type],
            name: '', fields: [], values: {}};
        if (part.type === 'wall') {
            const shape = wallShape(part);
            row.fields = ['x', 'z', 'rot', 'w'];
            row.values = {x: shape.x, z: shape.z, rot: shape.rot, w: shape.length};
        } else {
            row.fields = ['x', 'z', 'rot'];
            row.values = {x: num(part.x, 0), z: num(part.z, 0), rot: num(part.rot, 0)};
            ['w', 'd'].forEach((axis) => {
                if (resizable(catalogue, part, axis)) {
                    row.fields.push(axis);
                    row.values[axis] = sizeOf(catalogue, part, axis);
                }
            });
        }
        out.push(row);
    });
    places.forEach((place, index) => {
        if (!place || typeof place !== 'object') {
            return;
        }
        counts[`place-${place.kind}`] = (counts[`place-${place.kind}`] || 0) + 1;
        const row = {key: `place:${index}`, group: 'place', index: index, type: String(place.kind),
            number: counts[`place-${place.kind}`], name: String(place.name || ''), fields: [], values: {}};
        if (place.kind === 'zone') {
            const min = Array.isArray(place.min) ? place.min : [0, 0, 0];
            const max = Array.isArray(place.max) ? place.max : [0, 0, 0];
            row.fields = ['x', 'z', 'w', 'd', 'name'];
            row.values = {x: round3((num(min[0], 0) + num(max[0], 0)) / 2), z: round3((num(min[2], 0) + num(max[2], 0)) / 2),
                w: round3(Math.abs(num(max[0], 0) - num(min[0], 0))), d: round3(Math.abs(num(max[2], 0) - num(min[2], 0))),
                name: row.name};
        } else {
            const p = Array.isArray(place.position) ? place.position : [0, 0, 0];
            row.fields = place.kind === 'screen' ? ['x', 'z', 'w', 'name', 'yaw'] : ['x', 'z', 'name', 'yaw'];
            row.values = {x: num(p[0], 0), z: num(p[2], 0), name: row.name, yaw: num(place.yaw, 0)};
            if (place.kind === 'screen') {
                row.values.w = num(Array.isArray(place.size) ? place.size[0] : undefined, 1.6);
            }
        }
        out.push(row);
    });
    return out;
};

/**
 * Find a row by its key.
 *
 * @param {Object} doc The composition.
 * @param {string} key 'part:<index>' or 'place:<index>'.
 * @returns {{group: string, index: number, item: Object}|null}
 */
const findRow = (doc, key) => {
    const m = /^(part|place):(\d+)$/.exec(String(key));
    if (!m) {
        return null;
    }
    const list = m[1] === 'part' ? doc.parts : doc.places;
    const index = Number(m[2]);
    if (!Array.isArray(list) || !list[index] || typeof list[index] !== 'object') {
        return null;
    }
    return {group: m[1], index: index, item: list[index]};
};

/**
 * Edit one field of one row.
 *
 * @param {Object} doc The composition (not changed).
 * @param {string} key The row's key ('part:3').
 * @param {string} field One of FIELDS.
 * @param {*} value What was typed.
 * @param {Object|null} [catalogue] The parts catalogue.
 * @returns {Object|string} The new composition, or a lang string key naming what is wrong: composererrorrow,
 *     composererrorfield, composererrornumber, composererrorrange, composererrorrot, composererrorsize,
 *     composererrorname, composererrornametaken.
 */
export const applyEdit = (doc, key, field, value, catalogue = null) => { // eslint-disable-line complexity
    const found = findRow(doc, key);
    if (!found) {
        return 'composererrorrow';
    }
    const row = rows(doc, catalogue).find((r) => r.key === key);
    if (!row || !row.fields.includes(field)) {
        return 'composererrorfield';
    }
    const next = copyDoc(doc);
    const item = found.group === 'part' ? next.parts[found.index] : next.places[found.index];

    if (field === 'name') {
        const name = String(value === null || value === undefined ? '' : value).trim();
        if (!NAMEPATTERN.test(name)) {
            return 'composererrorname';
        }
        if (item.kind === 'screen' && !SCREENPATTERN.test(name)) {
            return 'composererrorname';
        }
        if (nameTaken(next, name, item.kind, found.index)) {
            return 'composererrornametaken';
        }
        item.name = name;
        return next;
    }

    const n = typeof value === 'number' ? value : Number(String(value === null || value === undefined ? '' : value).trim()
        .replace(',', '.'));
    if (String(value).trim() === '' || !Number.isFinite(n)) {
        return 'composererrornumber';
    }
    if ((field === 'x' || field === 'z') && Math.abs(n) > REACH) {
        return 'composererrorrange';
    }

    if (found.group === 'part') {
        return editPart(next, item, row, field, n, catalogue);
    }
    return editPlace(next, item, row, field, n);
};

/**
 * Edit a part's number field (applyEdit()).
 *
 * @param {Object} next The copied composition.
 * @param {Object} part The part in it (changed in place).
 * @param {Object} row Its row before the change.
 * @param {string} field x, z, rot, w or d.
 * @param {number} n The new value.
 * @param {Object|null} catalogue The parts catalogue.
 * @returns {Object|string} The composition or an error key.
 */
const editPart = (next, part, row, field, n, catalogue) => {
    if (field === 'rot') {
        if (Math.abs(n / 90 - Math.round(n / 90)) > 1e-6) {
            return 'composererrorrot';
        }
        const rot = normaliseYaw(Math.round(n / 90) * 90);
        if (part.type === 'wall') {
            setWall(part, row.values.x, row.values.z, row.values.w, rot);
        } else {
            part.rot = rot;
        }
        return next;
    }
    if (field === 'w' || field === 'd') {
        const size = snap(n, GRID);
        if (n <= 0 || size < GRID || size > MOSTSIZE) {
            return 'composererrorsize';
        }
        if (part.type === 'wall') {
            // The first end stays; the second moves along the wall.
            const [dx, dz] = wallDirection(row.values.rot);
            part.x2 = round3(num(part.x1, 0) + dx * size);
            part.z2 = round3(num(part.z1, 0) + dz * size);
            fitOpenings(part, catalogue);
        } else {
            part[field] = size;
        }
        return next;
    }
    // X or z.
    if (part.type === 'wall') {
        // A wall moves by whole grid steps, so its ends stay on grid points.
        const delta = snap(n - row.values[field], GRID);
        const a = field === 'x' ? 'x' : 'z';
        part[`${a}1`] = round3(num(part[`${a}1`], 0) + delta);
        part[`${a}2`] = round3(num(part[`${a}2`], 0) + delta);
        return next;
    }
    part[field] = snap(n, STEP);
    return next;
};

/**
 * Put a wall's ends on grid points from a centre, a length and a direction.
 *
 * @param {Object} wall The wall (changed in place).
 * @param {number} x Centre x.
 * @param {number} z Centre z.
 * @param {number} length Its length.
 * @param {number} rot Its direction (0, 90, 180, 270).
 */
export const setWall = (wall, x, z, length, rot) => {
    const [dx, dz] = wallDirection(rot);
    wall.x1 = snap(x - dx * length / 2, GRID);
    wall.z1 = snap(z - dz * length / 2, GRID);
    wall.x2 = round3(wall.x1 + dx * length);
    wall.z2 = round3(wall.z1 + dz * length);
};

/**
 * Edit a place's number field (applyEdit()).
 *
 * @param {Object} next The copied composition.
 * @param {Object} place The place in it (changed in place).
 * @param {Object} row Its row before the change.
 * @param {string} field x, z, w, d or yaw.
 * @param {number} n The new value.
 * @returns {Object|string} The composition or an error key.
 */
const editPlace = (next, place, row, field, n) => {
    if (place.kind === 'zone') {
        const min = Array.isArray(place.min) ? place.min.slice() : [0, 0, 0];
        const max = Array.isArray(place.max) ? place.max.slice() : [0, ZONEHEIGHT, 0];
        let {x, z, w, d} = row.values;
        if (field === 'x') {
            x = snap(n, STEP);
        } else if (field === 'z') {
            z = snap(n, STEP);
        } else {
            const size = snap(n, STEP);
            if (size < GRID || size > MOSTSIZE) {
                return 'composererrorsize';
            }
            if (field === 'w') {
                w = size;
            } else {
                d = size;
            }
        }
        min[0] = round3(x - w / 2);
        max[0] = round3(x + w / 2);
        min[2] = round3(z - d / 2);
        max[2] = round3(z + d / 2);
        place.min = min;
        place.max = max;
        return next;
    }
    const position = Array.isArray(place.position) ? place.position.slice() : [0, 0, 0];
    if (field === 'x' || field === 'z') {
        const axis = field === 'x' ? 0 : 2;
        const value = snap(n, STEP);
        const delta = value - num(position[axis], 0);
        position[axis] = value;
        place.position = position;
        if (Array.isArray(place.approach)) {
            place.approach = place.approach.slice();
            place.approach[axis] = round3(num(place.approach[axis], 0) + delta);
        }
        return next;
    }
    if (field === 'yaw') {
        const yaw = normaliseYaw(Math.round(n));
        if (Array.isArray(place.approach)) {
            // The approach turns round the seat with it, keeping its distance.
            const gap = Math.hypot(num(place.approach[0], 0) - num(position[0], 0),
                num(place.approach[2], 0) - num(position[2], 0)) || APPROACH;
            const [fx, fz] = forward(yaw);
            place.approach = [round3(num(position[0], 0) + fx * gap), num(place.approach[1], 0),
                round3(num(position[2], 0) + fz * gap)];
        }
        place.yaw = yaw;
        return next;
    }
    // A screen's width.
    if (n < 0.1 || n > MOSTSCREEN) {
        return 'composererrorsize';
    }
    const size = Array.isArray(place.size) ? place.size.slice() : [1.6, 0.9];
    size[0] = round3(n);
    place.size = size;
    return next;
};

/**
 * Remove a row's part or place.
 *
 * @param {Object} doc The composition (not changed).
 * @param {string} key The row's key.
 * @returns {Object|string} The new composition, or 'composererrorrow'.
 */
export const removeRow = (doc, key) => {
    const found = findRow(doc, key);
    if (!found) {
        return 'composererrorrow';
    }
    const next = copyDoc(doc);
    if (found.group === 'part') {
        next.parts.splice(found.index, 1);
    } else {
        next.places.splice(found.index, 1);
    }
    return next;
};

/**
 * Fill a lang string's {$a->name} placeholders.
 *
 * @param {string} template The string.
 * @param {Object} a The values.
 * @returns {string}
 */
export const fill = (template, a) => String(template || '').replace(/\{\$a->([a-z0-9_]+)\}/g,
    (whole, name) => (Object.prototype.hasOwnProperty.call(a, name) ? String(a[name]) : whole));

/**
 * A row's name for people: a place's own name, or a part's type and number ("Counter 2").
 *
 * @param {Object} row A row from rows().
 * @param {Object} str Strings by key (composerpart_<type>, composerplace_<kind>).
 * @returns {string}
 */
export const rowLabel = (row, str) => {
    if (row.group === 'place') {
        return row.name || `${str[`composerplace_${row.type}`] || row.type} ${row.number}`;
    }
    return `${str[`composerpart_${row.type}`] || row.type} ${row.number}`;
};

/**
 * What to announce after a field of a row changed ("Counter 1 moved to x 2, z 1.5").
 *
 * @param {Object} row The row after the change (rows() of the new composition).
 * @param {string} field The field that changed.
 * @param {Object} str Strings by key: composermoved, composerturned, composerwidth, composerdepth, composerrenamed,
 *     composerfaces.
 * @returns {string}
 */
export const changeText = (row, field, str) => {
    const name = rowLabel(row, str);
    const v = row.values;
    switch (field) {
        case 'x':
        case 'z':
            return fill(str.composermoved, {name: name, x: shown(v.x), z: shown(v.z)});
        case 'rot':
            return fill(str.composerturned, {name: name, rot: shown(v.rot)});
        case 'w':
            return fill(str.composerwidth, {name: name, w: shown(v.w)});
        case 'd':
            return fill(str.composerdepth, {name: name, d: shown(v.d)});
        case 'name':
            return fill(str.composerrenamed, {name: name});
        case 'yaw':
            return fill(str.composerfaces, {name: name, yaw: shown(v.yaw)});
        default:
            return '';
    }
};

/**
 * Draw the list as a table into a container, keeping focus on the field that had it.
 *
 * @param {HTMLElement} container Where the table goes (its content is replaced).
 * @param {Object} doc The composition.
 * @param {Object} catalogue The parts catalogue.
 * @param {Object} str Strings by key.
 * @param {Object} handlers {edit(key, field, value, input), remove(key), select(key)}
 * @param {string|null} selectedkey The selected row's key, marked in the table.
 */
export const render = (container, doc, catalogue, str, handlers, selectedkey = null) => {
    const active = document.activeElement && container.contains(document.activeElement) ? document.activeElement : null;
    const focuskey = active ? active.dataset.row : null;
    const focusfield = active ? (active.dataset.field || active.dataset.action) : null;
    const list = rows(doc, catalogue);
    const labels = {x: str.composerfieldx, z: str.composerfieldz, rot: str.composerfieldrot, w: str.composerfieldw,
        d: str.composerfieldd, name: str.composerfieldname, yaw: str.composerfieldyaw};

    const table = document.createElement('table');
    table.className = 'table table-sm vrroom-composer-table';
    const caption = document.createElement('caption');
    caption.textContent = str.composerlistcaption;
    table.appendChild(caption);
    const head = table.createTHead().insertRow();
    [str.composerfielditem].concat(FIELDS.map((f) => labels[f]), [str.composerfieldactions]).forEach((text) => {
        const th = document.createElement('th');
        th.scope = 'col';
        th.textContent = text;
        head.appendChild(th);
    });
    const body = table.createTBody();
    if (!list.length) {
        const cell = body.insertRow().insertCell();
        cell.colSpan = FIELDS.length + 2;
        cell.textContent = str.composerlistempty;
    }
    list.forEach((row) => {
        const tr = body.insertRow();
        tr.dataset.row = row.key;
        if (row.key === selectedkey) {
            tr.classList.add('table-active');
            tr.setAttribute('aria-current', 'true');
        }
        const name = rowLabel(row, str);
        const th = document.createElement('th');
        th.scope = 'row';
        const pick = document.createElement('button');
        pick.type = 'button';
        pick.className = 'btn btn-link btn-sm p-0';
        pick.dataset.row = row.key;
        pick.dataset.action = 'select';
        pick.textContent = row.group === 'place' ? `${name} (${str[`composerplace_${row.type}`] || row.type})` : name;
        pick.addEventListener('click', () => handlers.select(row.key));
        th.appendChild(pick);
        tr.appendChild(th);
        FIELDS.forEach((field) => {
            const td = tr.insertCell();
            if (!row.fields.includes(field)) {
                return;
            }
            const input = document.createElement('input');
            input.className = 'form-control form-control-sm';
            input.dataset.row = row.key;
            input.dataset.field = field;
            input.setAttribute('aria-label', `${labels[field]}, ${name}`);
            if (field === 'name') {
                input.type = 'text';
                input.maxLength = 60;
                input.value = row.values.name;
            } else {
                input.type = 'number';
                input.step = {rot: '90', yaw: '1'}[field] || String(STEP);
                input.value = shown(row.values[field]);
            }
            input.addEventListener('change', () => handlers.edit(row.key, field, input.value, input));
            td.appendChild(input);
        });
        const td = tr.insertCell();
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'btn btn-outline-danger btn-sm';
        del.dataset.row = row.key;
        del.dataset.action = 'remove';
        del.textContent = str.composerdelete;
        del.setAttribute('aria-label', fill(str.composerdeletenamed, {name: name}));
        del.addEventListener('click', () => handlers.remove(row.key));
        td.appendChild(del);
    });
    const old = container.querySelector('table.vrroom-composer-table');
    if (old) {
        old.replaceWith(table);
    } else {
        container.insertBefore(table, container.firstChild);
    }
    if (focuskey && focusfield) {
        const again = table.querySelector(`[data-row="${focuskey}"][data-field="${focusfield}"]`)
            || table.querySelector(`[data-row="${focuskey}"][data-action="${focusfield}"]`);
        if (again) {
            again.focus();
        }
    }
};
