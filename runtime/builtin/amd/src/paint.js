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
 * Painting on the walls and the floor of a room: a thing of kind "paint" holds lines, each {tool, colour, size (mm),
 * seed, points: [x, y, x, y, ...] (whole mm from the thing's own middle, x to its right, y up)}. The lines are drawn on a
 * canvas once and shown on a see-through sheet just off the wall, one draw call however many lines it has. The same line
 * and seed give the same speckles and drips everywhere, so everybody sees one picture.
 *
 * Instead of lines a painting may hold one ready-made mark ({mark, tool, colour, size, seed, high (mm)}) or a word ({text,
 * tool, ...}); linesOf() gives the lines a hand would make of them. A word with letters that have no strokes here (é, 漢字)
 * is one line with the word in it, drawn with the device's own letters. Or a picture of one's own ({file, tool, wide (mm),
 * cutout}): it takes the tool's grain, and without its plain background it looks painted, not hung (paintedPicture()).
 *
 * On an uneven wall a painting has a relief ({cols, rows, box: [left, bottom, right, top] (mm), z: whole mm out from its
 * plane, row by row from the top}), measured in the editor: its sheet lies on the wall as cloth would.
 *
 * Shared by the room (vrroomruntime_builtin/scenebuilder) and the room editor (mod_vrroom/editor_paint-lazy). The server's
 * limits are in mod_vrroom\local\scene\room_paint.
 *
 * @module     vrroomruntime_builtin/paint
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {MARKS, canLetter, markStrokes, wordStrokes} from 'vrroomruntime_builtin/paintmarks';

/** The tools, in the editor's order. */
export const TOOLS = Object.freeze(['spray', 'chalk', 'brush', 'marker']);

/** Thicknesses the editor offers for each tool (mm). */
export const SIZES = Object.freeze({
    spray: Object.freeze([40, 80, 150]),
    chalk: Object.freeze([14, 26, 48]),
    brush: Object.freeze([35, 70, 130]),
    marker: Object.freeze([10, 20, 40]),
});

/** Limits, as the server's (room_paint). */
export const LIMITS = Object.freeze({paintings: 60, lines: 300, points: 6000, reach: 8000, minsize: 2, maxsize: 400,
    minhigh: 20, maxhigh: 8000, text: 60,
    minwide: 50, maxwide: 16000, reliefside: 17, reliefdeep: 300, nowall: 999});

/** How wide the editor puts down a picture (mm), for each thickness. */
export const WIDE = Object.freeze([500, 1000, 2000]);

/** How high the editor puts down a mark and a word's capitals (mm), for each thickness. */
export const HIGH = Object.freeze({mark: Object.freeze([300, 600, 1200]), text: Object.freeze([120, 250, 500])});

/** A mark's and a word's thickness as a share of its height, for each tool: a word is read from across the street. */
export const THICK = Object.freeze({
    mark: Object.freeze({spray: 0.1, chalk: 0.075, brush: 0.12, marker: 0.07}),
    text: Object.freeze({spray: 0.15, chalk: 0.13, brush: 0.16, marker: 0.12}),
});

/** The device's own letters, for a word that has no strokes here. */
const FONT = '600 100px sans-serif';

/** How far off the wall the sheet is (m). */
export const GAP = 0.004;

/** Dots a metre a painting is drawn at, and at most this many along a side (a phone or a headset, a computer). */
const DENSITY = 400;
const SIDE = Object.freeze({small: 1024, large: 2048});

/** How far beyond its middle line a tool's paint goes, in thicknesses. */
const SPREAD = Object.freeze({spray: 1.6, chalk: 0.9, brush: 0.65, marker: 0.5});

/** The longest drip, in thicknesses. */
const DRIP = 3.6;

/** What share of the wall's grain shows through chalk and through a dry brush. */
const GRAIN = Object.freeze({chalk: 0.36, brush: 0.24});

/** Side of the grain's picture (px). */
const GRAINSIDE = 256;

/**
 * Repeatable random numbers.
 *
 * @param {number} seed Any whole number.
 * @returns {Function} () → 0..1
 */
export const random = (seed) => {
    let state = Math.trunc(seed) % 2147483647;
    if (state <= 0) {
        state += 2147483646;
    }
    const next = () => {
        state = state * 48271 % 2147483647;
        return (state - 1) / 2147483646;
    };
    // The first numbers of near seeds are near each other.
    next();
    next();
    return next;
};

/**
 * The points of a line as pairs.
 *
 * @param {Object} line A line.
 * @returns {number[][]} [[x, y], ...]
 */
export const pairs = (line) => {
    const list = Array.isArray(line.points) ? line.points : [];
    const out = [];
    for (let i = 0; i + 1 < list.length; i += 2) {
        out.push([Number(list[i]) || 0, Number(list[i + 1]) || 0]);
    }
    return out;
};

/**
 * Whether a line can be drawn: a tool known here, a colour, a thickness and at least one point.
 *
 * @param {*} line A line.
 * @returns {boolean}
 */
const drawable = (line) => !!line && typeof line === 'object' && TOOLS.includes(line.tool) && Number(line.size) > 0 &&
    /^#[0-9a-fA-F]{6}$/.test(line.colour || '') && Array.isArray(line.points) && line.points.length >= 2;

/** One small canvas, to measure letters with. */
let ruler = null;

/**
 * The lines of a mark or a word, as a hand makes them.
 *
 * @param {Object} item The painting: mark or text, tool, colour, size, seed, high.
 * @returns {Object[]}
 */
const madeLines = (item) => {
    const text = typeof item.text === 'string' ? item.text.trim() : '';
    const next = random(item.seed);
    const line = {tool: item.tool, colour: item.colour, size: item.size, seed: item.seed};
    if (text && !canLetter(text)) {
        ruler = ruler || newCanvas(1, 1).getContext('2d');
        ruler.font = FONT;
        const width = Number(ruler.measureText(text).width) || 60 * text.length;
        const wide = Math.min(2 * LIMITS.reach, width / 100 * item.high * 1.3);
        return [Object.assign(line, {points: [0, 0], text: text, high: item.high, wide: wide})];
    }
    return (text ? wordStrokes(text, next) : markStrokes(item.mark, next)).map((stroke, i) => Object.assign({}, line, {
        // Strokes with corners of their own: not rounded off.
        sharp: true, seed: 1 + (item.seed + i * 7919) % 2147483645, points: stroke.flat().map((v) => v * item.high)}));
};

/**
 * The lines of a painting that can be drawn: its own, or its mark's or word's.
 *
 * @param {Object} item The painting.
 * @returns {Object[]}
 */
export const linesOf = (item) => {
    if (Array.isArray(item.lines)) {
        return item.lines.filter(drawable);
    }
    const made = Number(item.high) > 0 && (typeof item.text === 'string' || MARKS.includes(item.mark));
    return made ? madeLines(item).filter(drawable) : [];
};

/**
 * How many points a painting holds.
 *
 * @param {Object} item The painting.
 * @returns {number}
 */
export const pointCount = (item) => linesOf(item).reduce((sum, line) => sum + line.points.length / 2, 0);

/**
 * Which way down is on a painting, and how steep it hangs: drips run there; on a floor there is none.
 *
 * @param {number[]} rotation The thing's rotation (degrees, three.js XYZ).
 * @returns {number[]} [x, y] on the painting, as long as it is steep (0 on a floor, 1 on a wall)
 */
export const downOn = (rotation) => {
    const [a, b, c] = (Array.isArray(rotation) ? rotation : [0, 0, 0]).map((v) => (Number(v) || 0) * Math.PI / 180);
    // The world's up in the thing's own directions: the second row of its rotation matrix.
    const x = Math.cos(a) * Math.sin(c) + Math.sin(a) * Math.sin(b) * Math.cos(c);
    const y = Math.cos(a) * Math.cos(c) - Math.sin(a) * Math.sin(b) * Math.sin(c);
    const steep = Math.hypot(x, y);
    return steep < 0.35 ? [0, 0] : [-x, -y];
};

/**
 * The sheet a painting needs, with room for what goes beyond its lines.
 *
 * @param {Object[]} lines Its lines.
 * @param {number[]} down downOn().
 * @returns {Object|null} {left, right, bottom, top} (mm), or null without lines
 */
export const sheetOf = (lines, down) => {
    let box = null;
    lines.forEach((line) => {
        const size = Number(line.size);
        const edge = size * SPREAD[line.tool] + 4;
        const drip = line.tool === 'spray' ? size * DRIP : 0;
        const ends = line.text ? [[-line.wide / 2, -line.high * 0.7], [line.wide / 2, line.high * 0.7]] : pairs(line);
        ends.forEach(([x, y]) => {
            box = box || {left: x, right: x, bottom: y, top: y};
            box.left = Math.min(box.left, x - edge + Math.min(0, down[0] * drip));
            box.right = Math.max(box.right, x + edge + Math.max(0, down[0] * drip));
            box.bottom = Math.min(box.bottom, y - edge + Math.min(0, down[1] * drip));
            box.top = Math.max(box.top, y + edge + Math.max(0, down[1] * drip));
        });
    });
    return box;
};

/**
 * Points along a line, even steps apart from its beginning, each with the way it goes there: a line being drawn keeps
 * what is drawn of it as it grows.
 *
 * @param {number[][]} points [[x, y], ...]
 * @param {number} step How far apart.
 * @returns {number[][]} [[x, y, angle], ...]
 */
export const along = (points, step) => {
    const out = [];
    let ahead = 0;
    let angle = 0;
    for (let i = 1; i < points.length; i++) {
        const [a, b] = [points[i - 1], points[i]];
        const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
        angle = length ? Math.atan2(b[1] - a[1], b[0] - a[0]) : angle;
        for (; ahead < length; ahead += step) {
            out.push([a[0] + (b[0] - a[0]) * ahead / length, a[1] + (b[1] - a[1]) * ahead / length, angle]);
        }
        ahead -= length;
    }
    const last = points[points.length - 1];
    out.push([last[0], last[1], angle]);
    return out;
};

/**
 * Round off a hand-drawn line's corners (each cut twice), its ends staying where they are.
 *
 * @param {number[][]} points [[x, y], ...]
 * @returns {number[][]}
 */
const rounded = (points) => {
    let list = points;
    for (let pass = 0; pass < 2 && list.length > 2; pass++) {
        const next = [list[0]];
        for (let i = 0; i + 1 < list.length; i++) {
            const [a, b] = [list[i], list[i + 1]];
            if (i > 0) {
                next.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]);
            }
            if (i + 2 < list.length) {
                next.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
            }
        }
        next.push(list[list.length - 1]);
        list = next;
    }
    return list;
};

/**
 * Fewer points for the same line: those nearer than the tolerance to the line without them go.
 *
 * @param {number[][]} points [[x, y], ...]
 * @param {number} tolerance How far off the line may go.
 * @returns {number[][]}
 */
export const simplify = (points, tolerance) => {
    if (points.length < 3) {
        return points.slice();
    }
    const keep = new Set([0, points.length - 1]);
    const parts = [[0, points.length - 1]];
    while (parts.length) {
        const [from, to] = parts.pop();
        const [a, b] = [points[from], points[to]];
        const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
        let worst = tolerance;
        let at = -1;
        for (let i = from + 1; i < to; i++) {
            const p = points[i];
            const off = length < 1e-6 ? Math.hypot(p[0] - a[0], p[1] - a[1]) :
                Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / length;
            if (off > worst) {
                worst = off;
                at = i;
            }
        }
        if (at > 0) {
            keep.add(at);
            parts.push([from, at], [at, to]);
        }
    }
    return points.filter((p, i) => keep.has(i));
};

/**
 * A new canvas.
 *
 * @param {number} width px
 * @param {number} height px
 * @returns {HTMLCanvasElement}
 */
const newCanvas = (width, height) => {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.ceil(width));
    canvas.height = Math.max(1, Math.ceil(height));
    return canvas;
};

/** The grain's pictures, made once: tool → canvas. */
const grains = new Map();

/**
 * The wall's grain, which chalk and a dry brush do not fill: opaque where the paint takes.
 *
 * @param {string} tool 'chalk' or 'brush'.
 * @returns {HTMLCanvasElement}
 */
const grainOf = (tool) => {
    if (!grains.has(tool)) {
        const n = GRAINSIDE;
        const canvas = newCanvas(n, n);
        const ctx = canvas.getContext('2d');
        const data = ctx.createImageData(n, n);
        const next = random(tool === 'chalk' ? 3 : 9);
        const noise = Array.from({length: n * n}, () => next());
        const at = (x, y) => noise[((y + n) % n) * n + (x + n) % n];
        for (let y = 0; y < n; y++) {
            for (let x = 0; x < n; x++) {
                const v = (at(x, y) * 2 + at(x + 1, y) + at(x - 1, y) + at(x, y + 1) + at(x, y - 1)) / 6;
                data.data[(y * n + x) * 4 + 3] = Math.round(255 * Math.max(0, Math.min(1, (v - GRAIN[tool]) * 7)));
            }
        }
        ctx.putImageData(data, 0, 0);
        grains.set(tool, canvas);
    }
    return grains.get(tool);
};

/**
 * A line through points on a canvas.
 *
 * @param {CanvasRenderingContext2D} ctx Context.
 * @param {number[][]} points [[x, y], ...]
 * @param {number} width px
 */
const trace = (ctx, points, width) => {
    ctx.beginPath();
    points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    if (points.length === 1) {
        ctx.lineTo(points[0][0] + 0.01, points[0][1]);
    }
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
};

/**
 * One drip of spray paint.
 *
 * @param {CanvasRenderingContext2D} ctx Context.
 * @param {number[]} from [x, y] where it starts (px).
 * @param {number[]} down Which way it runs (canvas directions), as long as the wall is steep.
 * @param {number} w The line's thickness (px).
 * @param {number} length px
 */
const drip = (ctx, from, down, w, length) => {
    const steep = Math.hypot(down[0], down[1]);
    const wide = Math.max(1.2, w * 0.13);
    const run = w * 0.4 + length * steep;
    ctx.save();
    ctx.translate(from[0], from[1]);
    ctx.rotate(Math.atan2(down[1], down[0]) - Math.PI / 2);
    ctx.globalAlpha = 0.88;
    ctx.beginPath();
    ctx.moveTo(-wide * 2, 0);
    ctx.quadraticCurveTo(-wide, w * 0.6, -wide * 0.85, run);
    ctx.arc(0, run, wide * 1.2, Math.PI, 0, true);
    ctx.quadraticCurveTo(wide, w * 0.6, wide * 2, 0);
    ctx.fill();
    ctx.restore();
};

/** What each tool does along a line: (ctx, points [[x, y, angle]] px, w (thickness, px), next (random), line, down). */
const STROKES = {
    spray: (ctx, points, w, next, line, down) => {
        const reach = w * 1.2;
        const cloud = newCanvas(reach * 2, reach * 2);
        const soft = cloud.getContext('2d');
        const shade = soft.createRadialGradient(reach, reach, 0, reach, reach, reach);
        [[0, 'ff'], [0.35, 'b0'], [0.7, '30'], [1, '00']].forEach(([at, alpha]) => shade.addColorStop(at, line.colour + alpha));
        soft.fillStyle = shade;
        soft.fillRect(0, 0, reach * 2, reach * 2);
        const wet = random(line.seed + 7);
        const speck = Math.max(0.6, w * 0.032);
        points.forEach(([x, y]) => {
            ctx.globalAlpha = points.length > 1 ? 0.3 : 1;
            ctx.drawImage(cloud, x - reach, y - reach);
            ctx.globalAlpha = 0.55;
            for (let k = 0; k < 5; k++) {
                const turn = next() * 2 * Math.PI;
                const far = w * (0.45 + 0.95 * Math.pow(next(), 1.6));
                ctx.beginPath();
                ctx.arc(x + Math.cos(turn) * far, y + Math.sin(turn) * far, speck * (0.5 + next()), 0, 2 * Math.PI);
                ctx.fill();
            }
            // Where it runs is drawn from numbers of its own, so a line being drawn keeps its drips.
            const [chance, long] = [wet(), wet()];
            if (chance < 0.016 && (down[0] || down[1])) {
                drip(ctx, [x, y], down, w, w * (0.8 + 2.2 * long));
            }
        });
    },
    chalk: (ctx, points, w, next) => {
        ctx.globalAlpha = 0.95;
        trace(ctx, points, w * 0.85);
        ctx.globalAlpha = 0.4;
        const dust = Math.max(1, w * 0.09);
        points.forEach(([x, y, angle]) => {
            for (let k = 0; k < 3; k++) {
                const off = (next() - 0.5) * w * 1.6;
                ctx.fillRect(x - Math.sin(angle) * off, y + Math.cos(angle) * off, dust, dust);
            }
        });
    },
    brush: (ctx, points, w, next) => {
        const hairs = Math.max(6, Math.min(60, Math.round(w * 0.9)));
        for (let k = 0; k < hairs; k++) {
            const off = ((k + 0.5) / hairs - 0.5) * w;
            const from = Math.floor(next() * points.length * 0.05);
            const to = points.length - Math.floor(next() * next() * points.length * 0.16);
            ctx.globalAlpha = next() < 0.16 ? 0.12 : 0.62 + 0.38 * next();
            const wide = w / hairs * (1.3 + 1.5 * next());
            trace(ctx, points.slice(from, Math.max(from + 2, to))
                .map(([x, y, angle]) => [x - Math.sin(angle) * off, y + Math.cos(angle) * off]), wide);
        }
    },
    marker: (ctx, points, w) => {
        ctx.globalAlpha = 1;
        trace(ctx, points, w);
    },
};

/**
 * A word in the device's own letters, with the tool's edges.
 *
 * @param {CanvasRenderingContext2D} ctx Context, its fill the line's colour.
 * @param {Object} line The line: text, wide, tool.
 * @param {number[]} at Its middle (px).
 * @param {number} scale px a mm.
 */
const letterWord = (ctx, line, at, scale) => {
    ctx.save();
    ctx.translate(at[0], at[1]);
    ctx.font = FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const size = line.high * 1.3 / 100 * scale;
    ctx.scale(size, size);
    if (line.tool === 'spray') {
        ctx.shadowColor = line.colour;
        ctx.shadowBlur = line.high * 0.12 * scale;
    }
    for (let k = 0; k < (line.tool === 'spray' ? 3 : 1); k++) {
        ctx.fillText(line.text, 0, 0);
    }
    ctx.restore();
};

/** How much of the wall each tool's paint hides. */
const COVER = Object.freeze({spray: 0.95, chalk: 1, brush: 1, marker: 0.9});

/**
 * Draw a painting's lines on a canvas.
 *
 * @param {Object[]} lines linesOf().
 * @param {Object} sheet sheetOf().
 * @param {number} scale px a mm.
 * @param {number[]} down downOn().
 * @returns {HTMLCanvasElement}
 */
export const drawLines = (lines, sheet, scale, down) => {
    const width = (sheet.right - sheet.left) * scale;
    const height = (sheet.top - sheet.bottom) * scale;
    const canvas = newCanvas(width, height);
    const ctx = canvas.getContext('2d');
    lines.forEach((line) => {
        // A layer as big as the line only, on whole dots of the canvas.
        const own = sheetOf([line], down);
        const left = Math.floor((own.left - sheet.left) * scale);
        const top = Math.floor((sheet.top - own.top) * scale);
        const layer = newCanvas((own.right - own.left) * scale + 2, (own.top - own.bottom) * scale + 2);
        const on = layer.getContext('2d');
        on.fillStyle = line.colour;
        on.strokeStyle = line.colour;
        const w = line.size * scale;
        // The canvas's y goes down.
        const points = (line.sharp ? pairs(line) : rounded(pairs(line))).map(([x, y]) => [(x - sheet.left) * scale - left,
            (sheet.top - y) * scale - top]);
        if (line.text) {
            letterWord(on, line, points[0], scale);
        } else {
            STROKES[line.tool](on, along(points, Math.max(1.5, w * 0.12)), w, random(line.seed), line, [down[0], -down[1]]);
        }
        if (GRAIN[line.tool]) {
            on.globalAlpha = 1;
            on.globalCompositeOperation = 'destination-in';
            on.fillStyle = on.createPattern(grainOf(line.tool), 'repeat');
            on.fillRect(0, 0, layer.width, layer.height);
        }
        ctx.globalAlpha = COVER[line.tool];
        ctx.drawImage(layer, left, top);
    });
    return canvas;
};

/**
 * How near a point is to the paint of a painting's lines: the last drawn line under it.
 *
 * @param {Object[]} lines Lines.
 * @param {number} x mm on the painting.
 * @param {number} y mm on the painting.
 * @param {number} slack How far beside the paint still counts (mm).
 * @returns {number} Its place in the list, or -1.
 */
export const lineAt = (lines, x, y, slack = 0) => {
    for (let i = lines.length - 1; i >= 0; i--) {
        if (lines[i].text && Math.abs(x) <= lines[i].wide / 2 + slack && Math.abs(y) <= lines[i].high * 0.7 + slack) {
            return i;
        }
        const reach = lines[i].size * 0.6 + slack;
        const points = pairs(lines[i]);
        const hit = points.some((b, k) => {
            const a = points[Math.max(0, k - 1)];
            const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
            const g = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
            return Math.hypot(x - a[0] - dx * g, y - a[1] - dy * g) <= reach;
        });
        if (hit) {
            return i;
        }
    }
    return -1;
};

/**
 * A painting made bigger or smaller: its lines' points and thicknesses (changes it), within the limits.
 *
 * @param {Object} item The painting.
 * @param {number} factor How much.
 * @returns {boolean} Whether it could be.
 */
export const scalePaint = (item, factor) => {
    if (item.file) {
        const wide = Math.round((Number(item.wide) || WIDE[1]) * Number(factor));
        if (!(wide >= LIMITS.minwide)) {
            return false;
        }
        item.wide = Math.min(LIMITS.maxwide, wide);
        return true;
    }
    if (!Array.isArray(item.lines)) {
        const by = Math.min(Number(factor), LIMITS.maxhigh / item.high, LIMITS.maxsize / item.size);
        if (!(by > 0) || item.high * by < LIMITS.minhigh || item.size * by < LIMITS.minsize) {
            return false;
        }
        item.high = Math.round(item.high * by);
        item.size = Math.round(item.size * by);
        return true;
    }
    const lines = linesOf(item);
    const most = Math.max(1, ...lines.flatMap((line) => line.points.map((v) => Math.abs(v))));
    const f = Math.min(Number(factor), LIMITS.reach / most, ...lines.map((line) => LIMITS.maxsize / line.size));
    if (!(f > 0) || !lines.length || lines.some((line) => line.size * f < LIMITS.minsize)) {
        return false;
    }
    lines.forEach((line) => {
        line.size = Math.round(line.size * f);
        line.points = line.points.map((v) => Math.round(v * f) + 0);
    });
    return true;
};

/** How far a picture's plain background may be from its corners' colour, of 255 a channel: all of it, and none of it. */
const PLAIN = Object.freeze({all: 26, none: 60});

/** How alike a picture's corners are for it to have a plain background (of 255 a channel). */
const ALIKE = 24;

/**
 * A picture as if painted: without its plain background (when all its corners are of one colour and nothing of it is
 * see-through already) and with the tool's grain.
 *
 * @param {HTMLImageElement} image The picture.
 * @param {string} tool One of TOOLS.
 * @param {boolean} cutout Whether to take a plain background away.
 * @param {number} most The most dots along a side.
 * @returns {HTMLCanvasElement}
 */
export const paintedPicture = (image, tool, cutout, most) => {
    const [w, h] = [image.naturalWidth || image.width || 1, image.naturalHeight || image.height || 1];
    const scale = Math.min(1, most / Math.max(w, h));
    const canvas = newCanvas(w * scale, h * scale);
    const ctx = canvas.getContext('2d', {willReadFrequently: true});
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    if (cutout) {
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
        if (cutOut(data.data, canvas.width, canvas.height)) {
            ctx.putImageData(data, 0, 0);
        }
    }
    if (tool !== 'marker') {
        ctx.globalCompositeOperation = 'destination-in';
        ctx.fillStyle = ctx.createPattern(grainOf(tool === 'chalk' ? 'chalk' : 'brush'), 'repeat');
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.globalCompositeOperation = 'source-over';
    }
    return canvas;
};

/**
 * Take a picture's plain background away (changes its dots).
 *
 * @param {Uint8ClampedArray} data Its dots, r g b a each.
 * @param {number} width px
 * @param {number} height px
 * @returns {boolean} false when it has none: its corners differ, or it is see-through somewhere there already
 */
export const cutOut = (data, width, height) => {
    const corners = [0, width - 1, (height - 1) * width, height * width - 1].map((i) => Array.from(data.slice(i * 4, i * 4 + 4)));
    const first = corners[0];
    if (corners.some((c) => c[3] < 250 || [0, 1, 2].some((k) => Math.abs(c[k] - first[k]) > ALIKE))) {
        return false;
    }
    const plain = [0, 1, 2].map((k) => corners.reduce((sum, c) => sum + c[k], 0) / 4);
    for (let i = 0; i < data.length; i += 4) {
        const off = Math.max(Math.abs(data[i] - plain[0]), Math.abs(data[i + 1] - plain[1]), Math.abs(data[i + 2] - plain[2]));
        data[i + 3] = Math.round(data[i + 3] * Math.max(0, Math.min(1, (off - PLAIN.all) / (PLAIN.none - PLAIN.all))));
    }
    return true;
};

/**
 * The sheet of a painting that is a picture.
 *
 * @param {Object} item The painting: wide (mm).
 * @param {Object} image Its picture.
 * @returns {Object} {left, right, bottom, top} (mm)
 */
export const pictureSheet = (item, image) => {
    const wide = Number(item.wide) > 0 ? Number(item.wide) : WIDE[1];
    const high = wide * (image.naturalHeight || image.height || 1) / (image.naturalWidth || image.width || 1);
    return {left: -wide / 2, right: wide / 2, bottom: -high / 2, top: high / 2};
};

/**
 * Whether a relief can be used: as many numbers as it says, for a sheet with a size.
 *
 * @param {*} relief The painting's relief.
 * @returns {boolean}
 */
const usable = (relief) => !!relief && Array.isArray(relief.z) && Array.isArray(relief.box) && relief.cols > 1 && relief.rows > 1 &&
    relief.z.length === relief.cols * relief.rows && relief.box[2] > relief.box[0] && relief.box[3] > relief.box[1];

/**
 * How far out of its plane a painting's wall is at a point.
 *
 * @param {Object} relief A usable relief.
 * @param {number} x mm on the painting.
 * @param {number} y mm on the painting.
 * @returns {number|null} mm, or null where there is no wall
 */
export const reliefAt = (relief, x, y) => {
    const {cols, rows, box, z} = relief;
    const along = (v, count) => Math.max(0, Math.min(count - 1, v * (count - 1)));
    const u = along((x - box[0]) / (box[2] - box[0]), cols);
    const v = along((box[3] - y) / (box[3] - box[1]), rows);
    const [i, j] = [Math.min(cols - 2, Math.floor(u)), Math.min(rows - 2, Math.floor(v))];
    const at = [z[j * cols + i], z[j * cols + i + 1], z[(j + 1) * cols + i], z[(j + 1) * cols + i + 1]];
    if (at.some((one) => one === LIMITS.nowall)) {
        return null;
    }
    const [f, g] = [u - i, v - j];
    return (at[0] * (1 - f) + at[1] * f) * (1 - g) + (at[2] * (1 - f) + at[3] * f) * g;
};

/**
 * A painting's sheet, flat or on its wall's relief; none of it where there is no wall.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} sheet {left, right, bottom, top} (mm)
 * @param {Object|null} relief The painting's relief.
 * @returns {Object} THREE.PlaneGeometry (m), its middle the sheet's
 */
const sheetGeometry = (THREE, sheet, relief) => {
    const [width, height] = [sheet.right - sheet.left, sheet.top - sheet.bottom];
    if (!usable(relief)) {
        return new THREE.PlaneGeometry(width / 1000, height / 1000);
    }
    const geometry = new THREE.PlaneGeometry(width / 1000, height / 1000, relief.cols - 1, relief.rows - 1);
    const p = geometry.attributes.position;
    const bare = new Set();
    for (let k = 0; k < p.count; k++) {
        const out = reliefAt(relief, p.getX(k) * 1000 + (sheet.left + sheet.right) / 2, p.getY(k) * 1000 +
            (sheet.bottom + sheet.top) / 2);
        if (out === null) {
            bare.add(k);
        }
        p.setZ(k, (out || 0) / 1000);
    }
    if (bare.size) {
        const index = Array.from(geometry.index.array);
        geometry.setIndex(index.filter((v, i) => {
            const from = i - i % 3;
            return ![from, from + 1, from + 2].some((n) => bare.has(index[n]));
        }));
    }
    geometry.computeVertexNormals();
    return geometry;
};

/** Shader: the picture's colours come multiplied by their see-throughness, so soft edges have no dark rim. */
const UNMIX = `
#ifdef USE_MAP
    vec4 paint = texture2D( map, vMapUv );
    diffuseColor.rgb *= sRGBTransferEOTF( vec4( paint.a > 0.0 ? paint.rgb / paint.a : vec3( 0.0 ), 1.0 ) ).rgb;
    diffuseColor.a *= paint.a;
#endif
`;

/**
 * A painting's sheet: a see-through plane just off the wall, facing out of it (+Z), lit as the wall is.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} item The painting: lines, rotation, light (0..1: how much of the room's light the wall takes there,
 *     default 1), unlit (whether the wall is drawn without lights: its light is all in light).
 * @param {Object} options {small (a phone or a headset), pickable (the editor: clicks on its paint choose it), image (the
 *     picture of a painting that is one, loaded)}
 * @returns {Object|null} THREE.Mesh, or null when there is nothing to draw
 */
export const paintMesh = (THREE, item, options = {}) => {
    const lines = linesOf(item);
    const down = downOn(item.rotation);
    const sheet = options.image ? pictureSheet(item, options.image) : sheetOf(lines, down);
    if (!sheet) {
        return null;
    }
    const side = options.small ? SIDE.small : SIDE.large;
    const scale = Math.min(DENSITY / 1000, side / Math.max(sheet.right - sheet.left, sheet.top - sheet.bottom));
    const texture = new THREE.CanvasTexture(options.image ? paintedPicture(options.image, item.tool, item.cutout !== false, side) :
        drawLines(lines, sheet, scale, down));
    texture.colorSpace = THREE.NoColorSpace;
    texture.premultiplyAlpha = true;
    texture.anisotropy = 4;
    const Material = item.unlit === true ? THREE.MeshBasicMaterial : THREE.MeshStandardMaterial;
    const light = Number(item.light) > 0 ? Math.min(1, Number(item.light)) : 1;
    const material = new Material({map: texture, transparent: true, depthWrite: false, polygonOffset: true,
        polygonOffsetFactor: -2, polygonOffsetUnits: -2});
    // Named as the rooms' own decals: no obstacle for a walker (util isDecal()).
    material.name = 'decal-paint';
    if (item.unlit !== true) {
        material.roughness = 0.9;
        material.metalness = 0;
    }
    material.color.setScalar(light);
    material.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', UNMIX);
    };
    material.customProgramCacheKey = () => 'vrroom-paint';
    const mesh = new THREE.Mesh(sheetGeometry(THREE, sheet, item.relief), material);
    mesh.position.set((sheet.left + sheet.right) / 2000, (sheet.bottom + sheet.top) / 2000, GAP);
    mesh.name = 'vrroom-paint';
    mesh.userData.vrroomPaint = true;
    const hits = mesh.raycast.bind(mesh);
    // In the room a painting is no thing to click: clicks go to the wall or the floor behind it. In the editor its
    // paint is, not the bare corners of its sheet.
    mesh.raycast = options.pickable ? (raycaster, found) => {
        const list = [];
        hits(raycaster, list);
        list.filter((hit) => {
            const p = mesh.parent ? mesh.parent.worldToLocal(hit.point.clone()) : hit.point;
            return !!options.image || lineAt(lines, p.x * 1000, p.y * 1000, 25) >= 0;
        }).forEach((hit) => found.push(hit));
    } : () => undefined;
    return mesh;
};
