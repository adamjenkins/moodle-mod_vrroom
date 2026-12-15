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
 * - a place: x, z, its name, and yaw (not a zone), w (a screen's width; a zone's width) and d (a zone's depth);
 * - a prop (stage 4, a model from an installed room pack, {type: 'prop', prop: '<pack>/<id>'}): x, z and rot, never
 *   resized; its row is named by the prop's name from the catalogue (catalogue.props), numbered among that prop;
 * - stairs: x, z, rot, w (the flight's width) and to (the level the flight goes up to, a choice of the levels above);
 * - in a room made from an uploaded model (base kind "model", stage 3), every place also has y: the height of its
 *   floor point (a zone's bottom, a seat's approach, else its position). The composer snaps it to the model's walk
 *   floor (composer_model heightAt()), so a model with floors above each other can have places on each. A screen's y
 *   is the height of its middle, which the composer keeps as typed (a screen hangs, it does not stand on the walk
 *   floor). The y column is drawn only when a row has it.
 *
 * Every row also carries its level (a part's `level`, a place's level from its height); railings are not parts and
 * are never rows. The level helpers (addLevel(), removeLevel(), renameLevel(), levelLabel()) and placeStairs() are
 * here too, pure, for the same node tests.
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

/** Every field a row may have, in column order (y only in a room made from an uploaded model). */
export const FIELDS = ['x', 'y', 'z', 'rot', 'w', 'd', 'to', 'name', 'yaw'];

/** The most characters of a level's name. */
export const LEVELNAMEMOST = 40;

/** The levels a room may have, and the rise (metres) to a new level, when the catalogue does not say. */
export const LEVELS = {most: 4, lowest: 2.4, highest: 6, step: 3};

/** A stairs flight's riser at most and going (metres), and its width limits, when the catalogue does not say. */
export const STAIRS = {riser: 0.18, going: 0.3, minwidth: 1.0, maxwidth: 3.0};

/** How far from the origin (metres) anything may be put. */
export const REACH = 100;

/** The largest size (metres) of a part or a zone. */
export const MOSTSIZE = 50;

/** How far in front of a seat (metres, from the front edge of its part) someone stands to sit down. */
export const APPROACH = 0.5;

/** @var {number} The square (m) a floor grows to take in round a click next to it (placeFloor()). */
export const GROW = 2;

/** @var {number} How near (m) a table must be for a new chair to turn to it (chairTurn()). */
export const TABLEREACH = 1.5;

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
 * A prop of the catalogue (catalogue.props, stage 4) by its key ('<pack>/<id>'), or null.
 *
 * @param {Object|null} catalogue The parts catalogue as the page gives it.
 * @param {string} key The prop's key.
 * @returns {Object|null} {key, name, category, size, obstacle, seats, triangles, bytes, url}
 */
export const propEntry = (catalogue, key) => {
    const props = catalogue && Array.isArray(catalogue.props) ? catalogue.props : [];
    return props.find((p) => p && p.key === key) || null;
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
    if (part.type === 'prop') {
        return false;
    }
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
    const entry = part.type === 'prop' ? propEntry(catalogue, part.prop) : entryOf(catalogue, part.type);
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
 * The turn of a new chair (or a prop with seats): towards the nearest table (a table part, or a prop of the
 * 'tables' category) on its level whose plan rectangle is within TABLEREACH of the
 * chair's centre, snapped to a quarter turn (a seat's sitter looks along forward(rot)); 0 when there is none.
 *
 * @param {Object} doc The composition.
 * @param {Object} catalogue The parts catalogue.
 * @param {number} x The chair's x.
 * @param {number} z The chair's z.
 * @param {number} level The chair's level.
 * @returns {number} 0, 90, 180 or 270
 */
export const chairTurn = (doc, catalogue, x, z, level = 0) => {
    let best = null;
    let bestgap = Infinity;
    (Array.isArray(doc.parts) ? doc.parts : []).forEach((p) => {
        const table = p && (p.type === 'table'
            || (p.type === 'prop' && (propEntry(catalogue, p.prop) || {}).category === 'tables'));
        if (!table || (Number(p.level) || 0) !== level) {
            return;
        }
        const turned = (Number(p.rot) || 0) % 180 !== 0;
        const w = sizeOf(catalogue, p, turned ? 'd' : 'w');
        const d = sizeOf(catalogue, p, turned ? 'w' : 'd');
        const tx = Number(p.x);
        const tz = Number(p.z);
        const gap = Math.hypot(Math.max(Math.abs(x - tx) - w / 2, 0), Math.max(Math.abs(z - tz) - d / 2, 0));
        if (gap <= TABLEREACH && gap < bestgap) {
            bestgap = gap;
            // Towards the nearest point of the table's rectangle, so a chair at a long side faces across it.
            best = [Math.min(Math.max(x, tx - w / 2), tx + w / 2) - x, Math.min(Math.max(z, tz - d / 2), tz + d / 2) - z];
        }
    });
    if (!best || (best[0] === 0 && best[1] === 0)) {
        return 0;
    }
    const yaw = Math.atan2(best[0], best[1]) * 180 / Math.PI;
    return ((Math.round(yaw / 90) * 90) % 360 + 360) % 360;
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
 * The catalogue's level rules, with the defaults filled in.
 *
 * @param {Object|null} catalogue The parts catalogue.
 * @returns {{most: number, lowest: number, highest: number, step: number}}
 */
export const levelRules = (catalogue) => {
    const given = (catalogue && catalogue.levels) || {};
    return {most: num(given.most, LEVELS.most), lowest: num(given.lowest, LEVELS.lowest),
        highest: num(given.highest, LEVELS.highest), step: num(given.step, LEVELS.step)};
};

/**
 * The catalogue's stairs rules, with the defaults filled in.
 *
 * @param {Object|null} catalogue The parts catalogue.
 * @returns {{riser: number, going: number, minwidth: number, maxwidth: number}}
 */
export const stairsRules = (catalogue) => {
    const given = entryOf(catalogue, 'stairs') || {};
    return {riser: num(given.riser, STAIRS.riser), going: num(given.going, STAIRS.going),
        minwidth: num(given.minwidth, STAIRS.minwidth), maxwidth: num(given.maxwidth, STAIRS.maxwidth)};
};

/**
 * The levels of a composition (at least the ground).
 *
 * @param {Object} doc The composition.
 * @returns {Array<Object>} [{name, y}]
 */
export const levelsOf = (doc) => (Array.isArray(doc && doc.levels) && doc.levels.length ? doc.levels
    : [{name: 'ground', y: 0}]);

/**
 * The y of a level, or 0.
 *
 * @param {Object} doc The composition.
 * @param {number} index The level's index.
 * @returns {number}
 */
export const levelY = (doc, index) => {
    const level = levelsOf(doc)[index];
    return level ? num(level.y, 0) : 0;
};

/**
 * A level's name for people: its own name, else "Level 1 (ground)" for level 0 and "Level <n+1>" above. The ground's
 * stored default name 'ground' reads as "Level 1 (ground)"; levels count from 1 at the ground, so no one has to
 * know whether the first floor is the ground floor or the one above it.
 *
 * @param {Object} doc The composition.
 * @param {number} index The level's index.
 * @param {Object} str Strings by key (composerlevelground, composerleveln).
 * @returns {string}
 */
export const levelLabel = (doc, index, str) => {
    const level = levelsOf(doc)[index];
    const name = level && typeof level.name === 'string' ? level.name.trim() : '';
    if (index === 0 && (name === '' || name === 'ground')) {
        return str.composerlevelground || 'Level 1 (ground)';
    }
    return name || fill(str.composerleveln || 'Level {$a}', index + 1);
};

/**
 * The level a place is on: the highest level whose y is at or below the place's floor point (a zone's bottom, a
 * seat's approach, else its position), so a seat 0.45 m or a screen 1.6 m above its floor stays on that floor.
 *
 * @param {Object} doc The composition.
 * @param {Object} place The place.
 * @returns {number}
 */
export const placeLevel = (doc, place) => {
    let y = 0;
    if (place && place.kind === 'zone' && Array.isArray(place.min)) {
        y = num(place.min[1], 0);
    } else if (place && Array.isArray(place.approach)) {
        y = num(place.approach[1], 0);
    } else if (place && Array.isArray(place.position)) {
        y = num(place.position[1], 0);
    }
    let found = 0;
    levelsOf(doc).forEach((level, index) => {
        if (num(level.y, 0) <= y + 0.05) {
            found = index;
        }
    });
    return found;
};

/**
 * Whether nothing is on a level: no part on it, no stairs going up to it and no place on it.
 *
 * @param {Object} doc The composition.
 * @param {number} index The level's index.
 * @returns {boolean}
 */
export const levelEmpty = (doc, index) => {
    const parts = Array.isArray(doc.parts) ? doc.parts : [];
    const places = Array.isArray(doc.places) ? doc.places : [];
    return !parts.some((p) => p && ((Number(p.level) || 0) === index || (p.type === 'stairs' && Number(p.to) === index)))
        && !places.some((p) => p && placeLevel(doc, p) === index);
};

/**
 * Add a level above the top one: the catalogue's step higher, named "Floor <n>".
 *
 * @param {Object} doc The composition (not changed).
 * @param {Object|null} catalogue The parts catalogue (levels.most, levels.step).
 * @param {Object} str Strings by key (composerleveln).
 * @returns {Object|string} The new composition, or 'composererrorlevelmost'.
 */
export const addLevel = (doc, catalogue, str) => {
    const rules = levelRules(catalogue);
    const levels = levelsOf(doc);
    if (levels.length >= rules.most) {
        return 'composererrorlevelmost';
    }
    const next = copyDoc(doc);
    next.levels = copyDoc(levels);
    const n = next.levels.length;
    const name = fill(str.composerleveln || 'Level {$a}', n + 1).slice(0, LEVELNAMEMOST);
    next.levels.push({name: name, y: round3(num(next.levels[n - 1].y, 0) + rules.step)});
    return next;
};

/**
 * Remove the top level, when it is empty and not the ground.
 *
 * @param {Object} doc The composition (not changed).
 * @returns {Object|string} The new composition, or 'composererrorlevelnotempty'.
 */
export const removeLevel = (doc) => {
    const levels = levelsOf(doc);
    const top = levels.length - 1;
    if (top < 1 || !levelEmpty(doc, top)) {
        return 'composererrorlevelnotempty';
    }
    const next = copyDoc(doc);
    next.levels = copyDoc(levels).slice(0, top);
    return next;
};

/**
 * Give a level a flat ceiling (or, on the top level, a flat roof), or take it away. 'none' leaves no key, so a level
 * without one is stored as before.
 *
 * @param {Object} doc The composition (not changed).
 * @param {number} index The level's index.
 * @param {string} value 'flat' or 'none'.
 * @returns {Object|string} The new composition, or 'composererrorlevelname' for a level that is not there.
 */
export const setCeiling = (doc, index, value) => {
    const levels = levelsOf(doc);
    if (!levels[index]) {
        return 'composererrorlevelname';
    }
    const next = copyDoc(doc);
    next.levels = copyDoc(levels);
    if (value === 'flat') {
        next.levels[index].ceiling = 'flat';
    } else {
        delete next.levels[index].ceiling;
    }
    return next;
};

/**
 * Rename a level: plain text (no tags), trimmed, at most LEVELNAMEMOST characters.
 *
 * @param {Object} doc The composition (not changed).
 * @param {number} index The level's index.
 * @param {string} name The name typed.
 * @returns {Object|string} The new composition, or 'composererrorlevelname'.
 */
export const renameLevel = (doc, index, name) => {
    const levels = levelsOf(doc);
    const text = String(name === null || name === undefined ? '' : name).replace(/[<>]/g, '').replace(/\s+/g, ' ').trim()
        .slice(0, LEVELNAMEMOST).trim();
    if (!levels[index] || text === '') {
        return 'composererrorlevelname';
    }
    const next = copyDoc(doc);
    next.levels = copyDoc(levels);
    next.levels[index].name = text;
    return next;
};

/**
 * The flight of a stairs part, worked out as the stage 2 contract says: risers n = ceil(H / riser), going 0.3 m, so
 * len = n * going; it rises along forward(rot) from the foot edge centre to the head edge centre.
 *
 * @param {Object} doc The composition.
 * @param {Object|null} catalogue The parts catalogue.
 * @param {Object} part The stairs part.
 * @returns {Object|null} {y0, y1, rise, n, len, w, foot: [x, z], head: [x, z], min: [x, z], max: [x, z]}, or null
 *     when its levels are missing or do not rise.
 */
export const flightOf = (doc, catalogue, part) => {
    const levels = levelsOf(doc);
    const from = Number(part.level) || 0;
    const to = Number(part.to);
    if (!levels[from] || !Number.isInteger(to) || !levels[to] || to <= from) {
        return null;
    }
    const rules = stairsRules(catalogue);
    const y0 = levelY(doc, from);
    const y1 = levelY(doc, to);
    const rise = y1 - y0;
    if (!(rise > 0)) {
        return null;
    }
    const n = Math.ceil(rise / rules.riser - 1e-9);
    const len = round3(n * rules.going);
    const w = sizeOf(catalogue, part, 'w');
    const [fx, fz] = forward(num(part.rot, 0));
    const x = num(part.x, 0);
    const z = num(part.z, 0);
    const foot = [round3(x - fx * len / 2), round3(z - fz * len / 2)];
    const head = [round3(x + fx * len / 2), round3(z + fz * len / 2)];
    const along = Math.abs(fx) > Math.abs(fz);
    const hx = (along ? len : w) / 2;
    const hz = (along ? w : len) / 2;
    return {y0: y0, y1: y1, rise: rise, n: n, len: len, w: w, foot: foot, head: head,
        min: [round3(x - hx), round3(z - hz)], max: [round3(x + hx), round3(z + hz)]};
};

/**
 * Stairs where the teacher clicked with the stairs tool: on the given level, rising along rot to the level above,
 * with the catalogue's width.
 *
 * @param {Object} doc The composition (not changed).
 * @param {Object|null} catalogue The parts catalogue.
 * @param {number} x Plan x of the flight's centre.
 * @param {number} z Plan z of the flight's centre.
 * @param {number} level The level it stands on.
 * @param {number} rot The way it rises (0, 90, 180, 270).
 * @returns {Object|string} The new composition (the stairs last in its parts), or 'composererrornolevelabove'.
 */
export const placeStairs = (doc, catalogue, x, z, level, rot) => {
    if (level + 1 >= levelsOf(doc).length) {
        return 'composererrornolevelabove';
    }
    const next = copyDoc(doc);
    const part = {type: 'stairs', level: level, to: level + 1, x: round3(x), z: round3(z), rot: normaliseYaw(rot)};
    part.w = sizeOf(catalogue, part, 'w');
    next.parts.push(part);
    return next;
};

/**
 * The choices of a stairs row's "to" field: every level above the one it stands on.
 *
 * @param {Object} doc The composition.
 * @param {Object} row The stairs' row (rows()).
 * @param {Object} str Strings by key (composerlevelground, composerleveln).
 * @returns {Array<Object>} [{value (the level's index), label}]
 */
export const toChoices = (doc, row, str) => levelsOf(doc).map((level, index) => ({value: index,
    label: levelLabel(doc, index, str)})).filter((choice) => choice.value > row.level);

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
 * Whether a composition is a room made from an uploaded model (base kind "model").
 *
 * @param {Object} doc The composition.
 * @returns {boolean}
 */
export const isModelDoc = (doc) => !!doc && !!doc.base && typeof doc.base === 'object' && doc.base.kind === 'model';

/**
 * The height of a place's floor point: a zone's bottom, a seat's approach, else its position.
 *
 * @param {Object} place The place.
 * @returns {number}
 */
export const placeFloorY = (place) => {
    if (place && place.kind === 'zone') {
        return num(Array.isArray(place.min) ? place.min[1] : undefined, 0);
    }
    if (place && Array.isArray(place.approach)) {
        return num(place.approach[1], 0);
    }
    return num(place && Array.isArray(place.position) ? place.position[1] : undefined, 0);
};

/**
 * Move a place up or down so its floor point is at a height, keeping everything else (a seat's position stays the same
 * height above its approach, a zone keeps its height). Changes the place in place.
 *
 * @param {Object} place The place.
 * @param {number} y The new height of its floor point.
 */
export const setPlaceFloorY = (place, y) => {
    const delta = round3(y) - placeFloorY(place);
    if (!Number.isFinite(delta) || delta === 0) {
        return;
    }
    /**
     * A point moved up by delta.
     *
     * @param {Array} p The point [x, y, z].
     * @returns {Array}
     */
    const up = (p) => [num(p[0], 0), round3(num(p[1], 0) + delta), num(p[2], 0)];
    if (place.kind === 'zone') {
        place.min = up(Array.isArray(place.min) ? place.min : [0, 0, 0]);
        place.max = up(Array.isArray(place.max) ? place.max : [0, ZONEHEIGHT, 0]);
        return;
    }
    if (Array.isArray(place.approach)) {
        place.approach = up(place.approach);
    }
    place.position = up(Array.isArray(place.position) ? place.position : [0, 0, 0]);
};

/**
 * The rows of the list: every part, then every place.
 *
 * @param {Object} doc The composition.
 * @param {Object|null} [catalogue] The parts catalogue (which sizes may change, and their defaults).
 * @returns {Array<Object>} rows {key ('part:3' or 'place:0'), group ('part'|'place'), index, type (the part type or
 *     the place kind), number (1-based among its type), name (a place's), level (the level's index), fields (the
 *     editable fields, in FIELDS order), values ({field: value})}
 */
export const rows = (doc, catalogue = null) => {
    const out = [];
    const model = isModelDoc(doc);
    const counts = {};
    const parts = Array.isArray(doc && doc.parts) ? doc.parts : [];
    const places = Array.isArray(doc && doc.places) ? doc.places : [];
    parts.forEach((part, index) => {
        if (!part || typeof part !== 'object') {
            return;
        }
        // Props are numbered among the same prop ("Wooden chair 2"), other parts among their type.
        const count = part.type === 'prop' ? `prop:${part.prop}` : part.type;
        counts[count] = (counts[count] || 0) + 1;
        const row = {key: `part:${index}`, group: 'part', index: index, type: String(part.type), number: counts[count],
            name: '', level: Math.max(0, Math.round(num(part.level, 0))), fields: [], values: {}};
        if (part.type === 'prop') {
            const entry = propEntry(catalogue, part.prop);
            row.prop = String(part.prop || '');
            row.propname = entry && entry.name ? String(entry.name) : row.prop;
        }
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
            if (part.type === 'stairs') {
                row.fields.push('to');
                row.values.to = num(part.to, row.level + 1);
            }
        }
        out.push(row);
    });
    places.forEach((place, index) => {
        if (!place || typeof place !== 'object') {
            return;
        }
        counts[`place-${place.kind}`] = (counts[`place-${place.kind}`] || 0) + 1;
        const row = {key: `place:${index}`, group: 'place', index: index, type: String(place.kind),
            number: counts[`place-${place.kind}`], name: String(place.name || ''), level: placeLevel(doc, place), fields: [],
            values: {}};
        if (place.kind === 'zone') {
            const min = Array.isArray(place.min) ? place.min : [0, 0, 0];
            const max = Array.isArray(place.max) ? place.max : [0, 0, 0];
            row.fields = ['x', 'z', 'w', 'd', 'name'];
            row.values = {x: round3((num(min[0], 0) + num(max[0], 0)) / 2), z: round3((num(min[2], 0) + num(max[2], 0)) / 2),
                w: round3(Math.abs(num(max[0], 0) - num(min[0], 0))), d: round3(Math.abs(num(max[2], 0) - num(min[2], 0))),
                name: row.name};
            if (model) {
                row.fields = ['x', 'y', 'z', 'w', 'd', 'name'];
                row.values.y = placeFloorY(place);
            }
        } else {
            const p = Array.isArray(place.position) ? place.position : [0, 0, 0];
            row.fields = place.kind === 'screen' ? ['x', 'z', 'w', 'name', 'yaw'] : ['x', 'z', 'name', 'yaw'];
            row.values = {x: num(p[0], 0), z: num(p[2], 0), name: row.name, yaw: num(place.yaw, 0)};
            if (place.kind === 'screen') {
                row.values.w = num(Array.isArray(place.size) ? place.size[0] : undefined, 1.6);
            }
            if (model) {
                row.fields = ['x', 'y'].concat(row.fields.slice(1));
                row.values.y = placeFloorY(place);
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
 *     composererrorname, composererrornametaken, composererrorto (stairs not going up), composererrorstairwidth.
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
 * @param {string} field x, z, rot, w, d or to (stairs).
 * @param {number} n The new value.
 * @param {Object|null} catalogue The parts catalogue.
 * @returns {Object|string} The composition or an error key.
 */
const editPart = (next, part, row, field, n, catalogue) => {
    if (field === 'to') {
        if (!Number.isInteger(n) || n <= row.level || n >= levelsOf(next).length) {
            return 'composererrorto';
        }
        part.to = n;
        return next;
    }
    if (field === 'w' && part.type === 'stairs') {
        const rules = stairsRules(catalogue);
        const width = snap(n, STEP);
        if (width < rules.minwidth - 1e-9 || width > rules.maxwidth + 1e-9) {
            return 'composererrorstairwidth';
        }
        part.w = width;
        return next;
    }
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
 * @param {string} field x, y (a model room's), z, w, d or yaw.
 * @param {number} n The new value.
 * @returns {Object|string} The composition or an error key.
 */
const editPlace = (next, place, row, field, n) => { // eslint-disable-line complexity
    if (field === 'y') {
        // The composer snaps it to the model's walk floor afterwards; here it is only rounded.
        setPlaceFloorY(place, snap(n, STEP / 5));
        return next;
    }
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
 * Fill a lang string's {$a->name} placeholders, or its {$a} when the value is not an object.
 *
 * @param {string} template The string.
 * @param {Object|string|number} a The values, or the one value.
 * @returns {string}
 */
export const fill = (template, a) => {
    if (a === null || typeof a !== 'object') {
        return String(template || '').split('{$a}').join(String(a));
    }
    return String(template || '').replace(/\{\$a->([a-z0-9_]+)\}/g,
        (whole, name) => (Object.prototype.hasOwnProperty.call(a, name) ? String(a[name]) : whole));
};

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
    if (row.type === 'prop') {
        return `${row.propname || row.prop || str.composerpart_prop || 'prop'} ${row.number}`;
    }
    return `${str[`composerpart_${row.type}`] || row.type} ${row.number}`;
};

/**
 * What to announce after a field of a row changed ("Counter 1 moved to x 2, z 1.5").
 *
 * @param {Object} row The row after the change (rows() of the new composition).
 * @param {string} field The field that changed.
 * @param {Object} str Strings by key: composermoved, composermovedy, composerturned, composerwidth, composerdepth,
 *     composerrenamed, composerfaces, composerstairsto.
 * @param {Object|null} [doc] The composition after the change (names the level of a stairs' "to").
 * @returns {string}
 */
export const changeText = (row, field, str, doc = null) => {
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
        case 'y':
            return fill(str.composermovedy, {name: name, y: shown(v.y)});
        case 'name':
            return fill(str.composerrenamed, {name: name});
        case 'yaw':
            return fill(str.composerfaces, {name: name, yaw: shown(v.yaw)});
        case 'to':
            return fill(str.composerstairsto, {name: name, level: doc ? levelLabel(doc, v.to, str) : shown(v.to)});
        default:
            return '';
    }
};

/**
 * The labels of the fields, by field.
 *
 * @param {Object} str Strings by key (composerfield<field>).
 * @returns {Object}
 */
export const fieldLabels = (str) => ({x: str.composerfieldx, y: str.composerfieldy, z: str.composerfieldz,
    rot: str.composerfieldrot,
    w: str.composerfieldw, d: str.composerfieldd, to: str.composerfieldto, name: str.composerfieldname,
    yaw: str.composerfieldyaw});

/**
 * The form control of one field of a row: a text box for a name, a choice of the levels above for a stairs' "to",
 * else a number box. It carries no label and no handler: the caller gives them.
 *
 * @param {Object} doc The composition.
 * @param {Object} row The row (rows()).
 * @param {string} field The field.
 * @param {Object} str Strings by key (level names).
 * @returns {HTMLInputElement|HTMLSelectElement}
 */
export const fieldInput = (doc, row, field, str) => {
    if (field === 'to') {
        const select = document.createElement('select');
        select.className = 'form-select form-select-sm';
        toChoices(doc, row, str).forEach((choice) => {
            const option = document.createElement('option');
            option.value = String(choice.value);
            option.textContent = choice.label;
            option.selected = choice.value === row.values.to;
            select.appendChild(option);
        });
        return select;
    }
    const input = document.createElement('input');
    input.className = 'form-control form-control-sm';
    if (field === 'name') {
        input.type = 'text';
        input.maxLength = 60;
        input.value = row.values.name;
    } else {
        input.type = 'number';
        input.step = {rot: '90', yaw: '1'}[field] || String(STEP);
        input.value = shown(row.values[field]);
    }
    return input;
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
    const labels = fieldLabels(str);
    // The y column only when a row has it (a room made from an uploaded model).
    const columns = FIELDS.filter((field) => field !== 'y' || list.some((row) => row.fields.includes('y')));

    const table = document.createElement('table');
    table.className = 'table table-sm vrroom-composer-table';
    const caption = document.createElement('caption');
    caption.textContent = str.composerlistcaption;
    table.appendChild(caption);
    const head = table.createTHead().insertRow();
    [str.composerfielditem, str.composerfieldlevel].concat(columns.map((f) => labels[f]), [str.composerfieldactions])
            .forEach((text) => {
        const th = document.createElement('th');
        th.scope = 'col';
        th.textContent = text;
        head.appendChild(th);
    });
    const body = table.createTBody();
    if (!list.length) {
        const cell = body.insertRow().insertCell();
        cell.colSpan = columns.length + 3;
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
        tr.insertCell().textContent = levelLabel(doc, row.level, str);
        columns.forEach((field) => {
            const td = tr.insertCell();
            if (!row.fields.includes(field)) {
                return;
            }
            const input = fieldInput(doc, row, field, str);
            input.dataset.row = row.key;
            input.dataset.field = field;
            input.setAttribute('aria-label', `${labels[field]}, ${name}`);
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
    // The table scrolls inside its own box, so a narrow screen does not make the whole page scroll sideways.
    let wrap = container.querySelector('.vrroom-composer-tablewrap');
    if (!wrap) {
        wrap = document.createElement('div');
        wrap.className = 'table-responsive vrroom-composer-tablewrap';
        container.insertBefore(wrap, container.firstChild);
    }
    wrap.replaceChildren(table);
    if (focuskey && focusfield) {
        const again = table.querySelector(`[data-row="${focuskey}"][data-field="${focusfield}"]`)
            || table.querySelector(`[data-row="${focuskey}"][data-action="${focusfield}"]`);
        if (again) {
            again.focus();
        }
    }
};
