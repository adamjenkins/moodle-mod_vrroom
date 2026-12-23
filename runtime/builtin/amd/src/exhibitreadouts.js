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
 * An exhibit's readouts (DESIGN-exhibit-framework-BUILD section 3, slice 4): a value read off the exhibit's clip time
 * from the package's table, linearly between its rows. As the time is the shared record's, every browser reads the
 * same value at the same moment. Shown as a gauge beside the exhibit (a canvas texture: a dial, the value and, when
 * the package asks for a graph, the value over the whole loop with the moment marked), and as a line of the panel.
 * A gauge redraws at most 10 times a second, and only when what it shows has changed.
 *
 * @module     vrroomruntime_builtin/exhibitreadouts
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {backDistance} from 'vrroomruntime_builtin/exhibitplaces';

/** @var {number} Least time between two redraws of a gauge (ms). */
const REDRAW_EVERY = 100;

/** @var {number[]} A gauge's size (m) without and with its graph. */
const GAUGE = [0.42, 0.3, 0.46];

/** @var {number} The dial's sweep (radians), from lower left round the top to lower right. */
const SWEEP = Math.PI * 1.5;

/**
 * The value of a readout's table at time t: linear between its rows, the first or last row's value outside them.
 *
 * @param {number[][]} table Rows [t, v], t rising.
 * @param {number} t The time (s).
 * @returns {number|null} The value, or null for no table.
 */
export const valueAt = (table, t) => {
    if (!Array.isArray(table) || !table.length) {
        return null;
    }
    if (t <= table[0][0]) {
        return table[0][1];
    }
    for (let i = 1; i < table.length; i++) {
        if (t <= table[i][0]) {
            const [t0, v0] = table[i - 1];
            const [t1, v1] = table[i];
            return t1 > t0 ? v0 + (v1 - v0) * (t - t0) / (t1 - t0) : v1;
        }
    }
    return table[table.length - 1][1];
};

/**
 * A value as read: three significant figures at most, no trailing zeros (240, 61.3, 0.125).
 *
 * @param {number|string|null} v The value (a simulation's text output as it is).
 * @returns {string}
 */
export const shown = (v) => {
    if (typeof v === 'string' && v !== '') {
        // A simulation's text output (the orrery's date and seasons) is shown as it is.
        return v;
    }
    if (v === null || !Number.isFinite(v)) {
        return '-';
    }
    let digits = Math.abs(v) < 1 ? 3 : 2;
    if (Math.abs(v) >= 100) {
        digits = 0;
    } else if (Math.abs(v) >= 10) {
        digits = 1;
    }
    return String(Number(v.toFixed(digits)));
};

/**
 * A value with its unit, as a readout or a slider says it: a degree, minute or second sign right after the number
 * ("66.9°"), a unit in letters after a space ("14.4 h", "342 W/m²").
 *
 * @param {number|string|null} v The value.
 * @param {string} unit Its unit ('' for none).
 * @returns {string}
 */
export const withUnit = (v, unit) => {
    const u = String(unit || '').trim();
    if (u === '') {
        return shown(v);
    }
    return /^[°′″]/.test(u) ? `${shown(v)}${u}` : `${shown(v)} ${u}`;
};

/**
 * A readout's value as shown: by its name where its values have names, from 0 on (0 and 1 as no and yes), else with its unit.
 *
 * @param {Object} readout {unit, names (optional), none (optional: the word for no value, where there may be none)}
 * @param {number|string|null} value
 * @returns {string}
 */
export const readoutText = (readout, value) => {
    if (value === null && readout.none) {
        return readout.none;
    }
    const name = Array.isArray(readout.names) && typeof value === 'number' ? readout.names[value] : undefined;
    return name === undefined ? withUnit(value, readout.unit) : name;
};

/**
 * The headings over readouts that belong together: each stands once, before the first of those in a row that have it.
 *
 * @param {Object[]} readouts [{group (optional: the heading)}]
 * @returns {string[]} The heading before each, '' for none.
 */
export const headings = (readouts) => readouts.map((r, i) => (r.group && (!i || readouts[i - 1].group !== r.group) ? r.group : ''));

/**
 * A parameter's number as shown: with its unit; hundredths kept as whole numbers in units (its scale and decimals); by its name,
 * where its steps have names.
 *
 * @param {Object} p The parameter.
 * @param {number} value Its value.
 * @returns {string}
 */
export const shownValue = (p, value) => {
    if (Array.isArray(p.names)) {
        return withUnit(p.names[Math.round((value - p.min) / (p.step || 1))] || value, p.unit);
    }
    const number = p.scale ? (value * p.scale).toFixed(p.decimals || 0) : Math.round(value * 1000) / 1000;
    return withUnit(number, p.unit);
};

/**
 * A parameter's value as a screen reader says it: in words where its module has them for its steps ("3 quarters"), else as shown.
 *
 * @param {Object} p The parameter.
 * @param {number} value Its value.
 * @returns {string}
 */
export const saidValue = (p, value) => {
    const step = (value - p.min) / (p.step || 1);
    const near = Math.round(step);
    const words = Array.isArray(p.said) && Math.abs(step - near) < 0.01 ? p.said[near] : undefined;
    return words === undefined ? shownValue(p, value) : words;
};

/**
 * How exactly a machine gives a part of a whole: to three places at least (0.583 is 7 twelfths). A part without a word of its
 * own (5 over 72: twelfths of twelfths, 144 at most) is taken for one only where the number is given to six.
 */
const ROUGHLY = 6e-4;
const EXACTLY = 2e-6;
const MOST_PARTS = 144;

/**
 * An amount as a whole number and parts of one, in words.
 *
 * @param {number} value The amount.
 * @param {Object} words {and, over, parts: {in: [one, more]}} with {n}, {in}, {whole}, {part}
 * @returns {string} '' when it is no such part
 */
const partWords = (value, words) => {
    const fits = (off) => (parts) => Math.abs(Math.round(value * parts) / parts - value) < off;
    const named = Object.keys(words.parts || {}).map(Number).sort((a, b) => a - b);
    const parts = value < 0 ? 0 : [1, ...named].find(fits(ROUGHLY)) ||
        Array.from({length: MOST_PARTS}, (none, i) => i + 1).find(fits(EXACTLY));
    if (!parts) {
        return '';
    }
    const count = Math.round(value * parts);
    const whole = Math.floor(count / parts);
    const rest = count % parts;
    if (!rest) {
        return String(whole);
    }
    const own = (words.parts || {})[parts];
    const part = (own ? own[rest === 1 ? 0 : 1] : words.over).replace('{n}', String(rest)).replace('{in}', String(parts));
    return whole ? words.and.replace('{whole}', String(whole)).replace('{part}', part) : part;
};

/**
 * A readout's value as a screen reader says it: a part of a whole in words where its module gives them, else as shown.
 *
 * @param {Object} readout {unit, names, words (both optional)}
 * @param {number|string|null} value
 * @returns {string}
 */
export const saidReadout = (readout, value) =>
    (readout.words && !readout.names && Number.isFinite(value) && partWords(value, readout.words)) || readoutText(readout, value);

/**
 * A dial's range: from the table's least to its greatest value, widened to round numbers.
 *
 * @param {number[][]} table The rows.
 * @returns {number[]} [low, high]
 */
export const rangeOf = (table) => {
    const values = table.map((row) => row[1]);
    let low = Math.min(...values);
    let high = Math.max(...values);
    if (high - low < 1e-9) {
        high = low + 1;
    }
    const step = Math.pow(10, Math.floor(Math.log10(high - low)));
    low = low >= 0 && low < (high - low) ? 0 : Math.floor(low / step) * step;
    high = Math.ceil(high / step) * step;
    return [low, high];
};

/**
 * Draw a gauge's face.
 *
 * @param {HTMLCanvasElement} canvas The canvas.
 * @param {Object} readout The readout ({title, unit, table, show}).
 * @param {number[]} range [low, high]
 * @param {number|null} value The value now.
 * @param {number} t The time now (s).
 * @param {number} loop The loop's length (s).
 */
const draw = (canvas, readout, range, value, t, loop) => {
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = 'rgba(18, 22, 28, 0.92)';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#f4f6f8';
    ctx.textBaseline = 'top';
    ctx.textAlign = 'center';
    ctx.font = 'bold 30px sans-serif';
    ctx.fillText(readout.title || readout.id, w / 2, 12, w - 24);
    // The dial: an arc with ticks, the needle at the value.
    const cx = w / 2;
    const cy = 175;
    const radius = 105;
    const start = Math.PI * 0.75;
    const at = (v) => start + SWEEP * Math.min(1, Math.max(0, (v - range[0]) / (range[1] - range[0])));
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#5b6470';
    ctx.beginPath();
    ctx.arc(cx, cy, radius, start, start + SWEEP);
    ctx.stroke();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#c9ced6';
    ctx.font = '20px sans-serif';
    ctx.fillStyle = '#c9ced6';
    for (let k = 0; k <= 4; k++) {
        const v = range[0] + (range[1] - range[0]) * k / 4;
        const a = at(v);
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * (radius - 16), cy + Math.sin(a) * (radius - 16));
        ctx.lineTo(cx + Math.cos(a) * (radius + 6), cy + Math.sin(a) * (radius + 6));
        ctx.stroke();
        ctx.fillText(shown(v), cx + Math.cos(a) * (radius - 40), cy + Math.sin(a) * (radius - 40) - 10);
    }
    if (typeof value === 'number') {
        const a = at(value);
        ctx.lineWidth = 6;
        ctx.strokeStyle = '#ffc107';
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(a) * (radius - 10), cy + Math.sin(a) * (radius - 10));
        ctx.stroke();
    }
    ctx.fillStyle = '#ffc107';
    ctx.beginPath();
    ctx.arc(cx, cy, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f4f6f8';
    ctx.font = 'bold 44px sans-serif';
    // Below the dial's ends, clear of their numbers.
    ctx.fillText(readoutText(readout, value), cx, cy + 80);
    if (!(readout.show || []).includes('graph') || h <= 400) {
        return;
    }
    // The graph: the value over the loop, the moment marked.
    const gx = 30;
    const gy = 400;
    const gw = w - 60;
    const gh = h - gy - 30;
    ctx.strokeStyle = '#5b6470';
    ctx.lineWidth = 2;
    ctx.strokeRect(gx, gy, gw, gh);
    const px = (time) => gx + gw * time / loop;
    const py = (v) => gy + gh - gh * (v - range[0]) / (range[1] - range[0]);
    ctx.strokeStyle = '#7fc8ff';
    ctx.lineWidth = 4;
    ctx.beginPath();
    readout.table.forEach((row, i) => (i ? ctx.lineTo(px(row[0]), py(row[1])) : ctx.moveTo(px(row[0]), py(row[1]))));
    ctx.stroke();
    ctx.strokeStyle = '#ffc107';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(px(t), gy);
    ctx.lineTo(px(t), gy + gh);
    ctx.stroke();
};

/** @var {number} Farthest a board of its first size is read from (m); further, it grows. */
const BOARD_READ = 2.2;

/** @var {number} The most a board grows. */
const BOARD_GROWTH = 1.8;

/** @var {number} Height above the floor below which the room counts as the floor, not furniture (m). */
const FLOOR_TOLERANCE = 0.08;

/**
 * Where an exhibit's gauge boards stand, in its own frame: beside it on one side (+1 right, -1 left), at about eye level
 * for a small exhibit and its middle for a tall one, each turned to face the viewing ring in front of it. A board is
 * made bigger the further back the group's back row stands (exhibitplaces.js), so it can be read from there: at most
 * BOARD_GROWTH times.
 *
 * @param {number[]} size The exhibit's size [w, h, d].
 * @param {number} mounted Its plinth's height (m).
 * @param {number} front The viewing ring's distance in front of its middle (m).
 * @param {number} count How many boards.
 * @param {number} side +1 (right) or -1 (left).
 * @returns {Object[]} [{x, y, z, yaw, width, scale}] one per board
 */
export const boardPlaces = (size, mounted, front, count, side) => {
    const scale = Math.min(BOARD_GROWTH, Math.max(1, backDistance(size, mounted, front) / BOARD_READ));
    const width = GAUGE[0] * scale;
    return Array.from({length: count}, (v, i) => {
        const x = side * (size[0] / 2 + 0.12 + width / 2 + i * (width + 0.05));
        const z = size[2] / 2;
        return {x: x, y: Math.max(0.2 + GAUGE[2] * scale / 2, Math.max(1.25, Math.min(mounted + size[1] * 0.6, 1.6))), z: z,
            yaw: Math.atan2(-x, front - z), width: width, scale: scale};
    });
};

/**
 * Whether boards at these places would stand in the room's furniture: rays straight down from each board's top at its
 * two ends and middle meet the room above the floor. A board is free-standing: anything through it or under it is
 * in the way.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} group The exhibit's group (placed in the room, its world matrix current).
 * @param {Object[]} places boardPlaces()
 * @param {Object|null} room The room's own model (the environment group), or null (then nothing is in the way).
 * @param {number} floor The floor's height under the exhibit (world y).
 * @returns {boolean}
 */
export const boardsBlocked = (THREE, group, places, room, floor) => {
    if (!room) {
        return false;
    }
    const ray = new THREE.Raycaster();
    const down = new THREE.Vector3(0, -1, 0);
    return places.some((p) => [-0.5, 0, 0.5].some((k) => {
        const top = new THREE.Vector3(p.x + Math.cos(p.yaw) * p.width * k, p.y + GAUGE[2] * (p.scale || 1) / 2,
            p.z - Math.sin(p.yaw) * p.width * k);
        group.localToWorld(top);
        ray.set(top, down);
        ray.far = Math.max(0, top.y - floor - FLOOR_TOLERANCE);
        return ray.intersectObject(room, true).length > 0;
    }));
};

/**
 * Make an exhibit's gauges: one panel per readout shown as a gauge, beside the exhibit on its right, facing out the
 * way it faces.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} x The exhibit (ex).
 * @param {Object} record The scene builder's record (group, mount, viewDistance).
 * @param {Object|null} [room] The room's own model: the boards go on the right unless the room's furniture is there and
 *     not on the left.
 * @returns {Object} {meshes, side, update(t, on), values(t), dispose()}
 */
export const createGauges = (THREE, x, record, room = null) => {
    const loop = x.ex.time ? x.ex.time.loop : 1;
    const size = x.ex.size || [1, 1, 1];
    const mounted = record.mount ? record.mount.position.y : 0;
    // A simulation's readout (source "sim") has its dial's range from the package and its value from the simulation's
    // outputs now (x.simout, set by exhibit.js each frame); a clip's, from its table at the moment.
    const isSim = (r) => r.source === 'sim';
    const readouts = (x.ex.readouts || []).map((readout) => Object.assign({}, readout,
        {range: isSim(readout) && Array.isArray(readout.range) ? readout.range : rangeOf(readout.table || [])}));
    const simValue = (r) => {
        const v = x.simout ? x.simout[r.output] : null;
        return Number.isFinite(v) || (typeof v === 'string' && v !== '') ? v : null;
    };
    const valueOf = (r, t) => (isSim(r) ? simValue(r) : valueAt(r.table, t));
    const shownas = readouts.filter((r) => (r.show || []).includes('gauge'));
    const front = record.viewDistance || 1.7;
    let side = 1;
    if (shownas.length && room) {
        record.group.updateMatrixWorld(true);
        const floor = record.group.getWorldPosition(new THREE.Vector3()).y;
        const blocked = (k) => boardsBlocked(THREE, record.group, boardPlaces(size, mounted, front, shownas.length, k),
            room, floor);
        side = blocked(1) && !blocked(-1) ? -1 : 1;
    }
    const places = boardPlaces(size, mounted, front, shownas.length, side);
    const gauges = shownas.map((readout, i) => {
        const graph = (readout.show || []).includes('graph');
        const canvas = document.createElement('canvas');
        canvas.width = 512;
        canvas.height = graph ? 640 : 384;
        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        const height = graph ? GAUGE[2] : GAUGE[1];
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(GAUGE[0], height),
            new THREE.MeshBasicMaterial({map: texture, transparent: true}));
        // Beside it (boardPlaces), facing the viewing ring.
        mesh.position.set(places[i].x, places[i].y, places[i].z);
        mesh.rotation.y = places[i].yaw;
        mesh.scale.setScalar(places[i].scale);
        mesh.name = `vrroom-exhibit-gauge-${readout.id}`;
        mesh.userData.exhibitReadout = readout.id;
        record.group.add(mesh);
        return {readout: readout, mesh: mesh, canvas: canvas, texture: texture, drawn: '', at: 0};
    });

    return {
        meshes: gauges.map((g) => g.mesh),
        side: side,

        /**
         * Redraw the gauges for the moment t (at most every REDRAW_EVERY ms, only what changed).
         *
         * @param {number} t The exhibit's time (s).
         * @param {boolean} on Whether readouts are shown.
         * @param {number} now This browser's clock (ms).
         */
        update(t, on, now) {
            gauges.forEach((g) => {
                g.mesh.visible = on;
                if (!on || now - g.at < REDRAW_EVERY) {
                    return;
                }
                const value = valueOf(g.readout, t);
                const key = isSim(g.readout) ? shown(value) : `${shown(value)}|${Math.round(t / loop * 200)}`;
                if (key === g.drawn) {
                    return;
                }
                g.drawn = key;
                g.at = now;
                draw(g.canvas, g.readout, g.readout.range, value, t, loop);
                g.texture.needsUpdate = true;
            });
        },

        /**
         * Every readout's value at t (the panel's lines, tests).
         *
         * @param {number} t The exhibit's time (s).
         * @returns {Object[]} [{id, title, unit, value, text, said}]
         */
        values(t) {
            return readouts.map((r) => {
                const value = valueOf(r, t);
                return {id: r.id, title: r.title, unit: r.unit, value: value, text: readoutText(r, value),
                    said: saidReadout(r, value), group: r.group || '',
                    card: (r.show || []).includes('card')};
            });
        },

        /** Release the textures and meshes. */
        dispose() {
            gauges.forEach((g) => {
                g.texture.dispose();
                g.mesh.geometry.dispose();
                g.mesh.material.dispose();
                if (g.mesh.parent) {
                    g.mesh.parent.remove(g.mesh);
                }
            });
        },
    };
};
