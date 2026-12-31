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
// along with Moodle.  If not, see <http://www.gnu.org/licenses/>.

/**
 * Painting on a canvas: twelve brushes, each with a stroke of its own. The same strokes give the same picture at any size: a
 * brush counts in tenths of a millimetre of the canvas, never in pixels, and what looks like chance comes from the stroke's own
 * number. The room, the close-up, the list view, the teacher's report and the picture that is saved are all drawn here.
 *
 * A stroke: {b: brush, c: colour, s: how wide in tenths of a millimetre, t: how thick the paint is (0 to 100), w: its number, p:
 * points, four numbers each: x and y (first the place, then the way from the point before), pressure (0 to 100), and which way the
 * brush lies (0 to 179 degrees)}.
 *
 * @module     vrroomruntime_builtin/canvaspaint-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {random} from 'vrroomruntime_builtin/paint';

/** The brushes as they lie there, and how wide each is at first (a share of the canvas's longest side). */
export const BRUSHES = [['round', 0.018], ['flat', 0.034], ['fan', 0.06], ['dry', 0.045], ['knife', 0.045], ['wash', 0.08],
    ['pencil', 0.0035], ['charcoal', 0.014], ['chalk', 0.018], ['marker', 0.014], ['spray', 0.075], ['eraser', 0.04]];

/** Artists' colours: [the name's string, colour]. */
export const PAINTS = [['titaniumwhite', '#f7f6f1'], ['naplesyellow', '#f3d58e'], ['lemonyellow', '#f8e23c'],
    ['cadmiumyellow', '#fbb917'], ['yellowochre', '#c98f2b'], ['rawsienna', '#b8772f'], ['cadmiumorange', '#ee7420'],
    ['cadmiumred', '#d92a1c'], ['vermilion', '#e5432b'], ['alizarincrimson', '#8f1b2e'], ['quinacridonerose', '#c92f68'],
    ['magenta', '#a8216b'], ['dioxazineviolet', '#4b2a72'], ['ultramarine', '#2a3796'], ['cobaltblue', '#1f57a8'],
    ['ceruleanblue', '#2b86b6'], ['prussianblue', '#123a55'], ['phthaloblue', '#0c3f7f'], ['turquoise', '#1f9c98'],
    ['viridian', '#1f6f58'], ['phthalogreen', '#0f5a45'], ['emerald', '#2c9a5b'], ['sapgreen', '#4d6a29'],
    ['olivegreen', '#6b6b2c'], ['terreverte', '#6f8065'], ['burntsienna', '#8a3f22'], ['venetianred', '#a2412c'],
    ['rawumber', '#6a5232'], ['burntumber', '#4f3222'], ['vandykebrown', '#3b2a20'], ['fleshtint', '#efb999'],
    ['paynesgrey', '#3c4650'], ['neutralgrey', '#85868a'], ['ivoryblack', '#1f1d1c']];

/** @var {number} So long (ms) is drawn at a stretch (drawGently()). */
const SLICE = 40;

/** @var {number} After so many strokes the picture so far is kept, for undoing. */
const KEEP_EVERY = 40;

const TURN = Math.PI / 180;

/** The limits of the server's strokes (painting/strokes.php, where they are explained). */
export const MAX_WAY = 15000;
export const THIN = 100;

/** @var {number} The shortest step a brush is walked in: this part of the canvas's longest side, in every picture of it. */
const STEPS = 1280;

/**
 * How long a stroke is, in widths of its brush; one that is thinner than a hundredth of the canvas counts as a hundredth.
 *
 * @param {Object} stroke
 * @param {number} longest The canvas's longest side, in tenths of a millimetre.
 * @returns {number}
 */
export const wayOf = (stroke, longest) => {
    let way = 0;
    for (let i = 4; i < stroke.p.length; i += 4) {
        way += Math.hypot(stroke.p[i], stroke.p[i + 1]);
    }
    return way / Math.max(stroke.s, longest / THIN);
};

/**
 * What a stroke counts towards a full painting: its points, or more when it goes far between them.
 *
 * @param {Object} stroke
 * @param {number} longest
 * @returns {number}
 */
export const workOf = (stroke, longest) => Math.max(stroke.p.length / 4, Math.ceil(wayOf(stroke, longest) * 3 / 5));

/**
 * A colour's three numbers.
 *
 * @param {string} colour #rrggbb
 * @returns {number[]}
 */
export const rgbOf = (colour) => [1, 3, 5].map((at) => parseInt(colour.slice(at, at + 2), 16) || 0);

/**
 * A colour from three numbers.
 *
 * @param {number[]} rgb 0 to 255 each
 * @returns {string} #rrggbb
 */
export const hexOf = (rgb) => '#' + rgb.map((v) => Math.min(255, Math.max(0, Math.round(v))).toString(16).padStart(2, '0'))
    .join('');

/**
 * Two paints mixed, as paint does and light does not: yellow and blue give green. Each hue takes light away, so what both let
 * through is left (a weighted geometric mean of the three numbers, with a little of the plain mean so that it does not go dull).
 *
 * @param {string} one #rrggbb
 * @param {string} other #rrggbb
 * @param {number} share How much of the other, 0 to 1.
 * @returns {string}
 */
export const mixPaint = (one, other, share) => {
    const a = rgbOf(one);
    const b = rgbOf(other);
    return hexOf(a.map((v, i) => {
        const taken = Math.pow((v + 6) / 261, 1 - share) * Math.pow((b[i] + 6) / 261, share) * 261 - 6;
        const plain = v * (1 - share) + b[i] * share;
        return taken * 0.78 + plain * 0.22;
    }));
};

const shade = (rgb, by, alpha) => {
    const to = by > 0 ? 255 : 0;
    const far = Math.min(1, Math.abs(by));
    return `rgba(${rgb.map((v) => Math.round(v + (to - v) * far)).join(',')},${alpha.toFixed(3)})`;
};

// A number between 0 and 1 for each cell of a net: the tooth of the ground.
const cell = (x, y) => {
    const far = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return far - Math.floor(far);
};

/** How each surface is woven: [how deep its grain is, whether it is woven in threads]. */
const GRAINS = {canvas: [0.05, true], paper: [0.022, false], board: [0.008, false]};

// What the brushes do. Each: start(pen) makes what it needs from the stroke's own chance; go(pen, a, b) paints from one place to
// the next ({x, y, q (pressure 0 to 1), a (angle in radians)}, in tenths of a millimetre).
const bristles = (pen, count, spread) => Array.from({length: count}, (_, i) => spread(i, count)).map(([u, v, wide]) => ({u: u, v: v,
    wide: wide, tone: (pen.chance() - 0.5) * 2, wet: pen.chance()}));

/**
 * Lines of the hairs of a brush.
 *
 * @param {Object} pen
 * @param {Object} a
 * @param {Object} b
 * @param {Object} how {alpha, tone (how different the hairs are), size(point) → half the width, turn (the hairs follow the brush),
 *     skip(hair) → whether it leaves nothing here}
 */
const hairs = (pen, a, b, how) => {
    const {ctx} = pen;
    const ha = how.size(a);
    const hb = how.size(b);
    const [ca, sa, cb, sb] = how.turn ? [Math.cos(a.a), Math.sin(a.a), Math.cos(b.a), Math.sin(b.a)] : [1, 0, 1, 0];
    // (Hairs in a row end straight, so that thin paint has no darker spots where two pieces meet.)
    ctx.lineCap = how.turn && a !== b ? 'butt' : 'round';
    pen.hairs.forEach((hair) => {
        if (how.skip && how.skip(hair)) {
            return;
        }
        ctx.strokeStyle = shade(pen.rgb, hair.tone * how.tone, how.alpha);
        ctx.lineWidth = Math.max(pen.least, hair.wide * (ha + hb));
        ctx.beginPath();
        ctx.moveTo(a.x + (hair.u * ca - hair.v * sa) * ha, a.y + (hair.u * sa + hair.v * ca) * ha);
        ctx.lineTo(b.x + (hair.u * cb - hair.v * sb) * hb, b.y + (hair.u * sb + hair.v * cb) * hb + 0.01);
        ctx.stroke();
    });
};

// Walk from one place to the next in equal steps, whatever way the points came: what is left goes on into the next piece. A very
// thin brush goes in longer steps than it asks for; paint() is told how many times longer. (fine: 1, or less for finer ones.)
const steps = (pen, a, b, wish, paint, fine = 1) => {
    const step = Math.max(wish, pen.shortest * fine);
    const far = Math.hypot(b.x - a.x, b.y - a.y);
    let at = pen.left;
    while (at <= far) {
        const share = far ? at / far : 0;
        paint({x: a.x + (b.x - a.x) * share, y: a.y + (b.y - a.y) * share, q: a.q + (b.q - a.q) * share, a: b.a}, step / wish);
        at += step;
    }
    pen.left = at - far;
};

// Grains of a dry stick: they stay where the ground is high.
const grains = (pen, at, half, count, size, alpha, press) => {
    const {ctx} = pen;
    ctx.fillStyle = shade(pen.rgb, 0, alpha);
    for (let i = 0; i < count; i++) {
        const turn = pen.chance() * 2 * Math.PI;
        const far = Math.sqrt(pen.chance()) * half;
        const x = at.x + Math.cos(turn) * far;
        const y = at.y + Math.sin(turn) * far;
        if (cell(Math.floor(x / pen.tooth), Math.floor(y / pen.tooth)) < press) {
            const wide = size * (0.6 + pen.chance() * 0.8);
            ctx.fillRect(x - wide / 2, y - wide / 2, wide, wide);
        }
    }
};

// The band a flat edge leaves from one place to the next; it begins a little before the one, so that no seam shows.
const quad = (ctx, a, b, ha, hb, before = 0) => {
    const far = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const x = a.x - (b.x - a.x) / far * before;
    const y = a.y - (b.y - a.y) / far * before;
    ctx.beginPath();
    ctx.moveTo(x - Math.cos(a.a) * ha, y - Math.sin(a.a) * ha);
    ctx.lineTo(x + Math.cos(a.a) * ha, y + Math.sin(a.a) * ha);
    ctx.lineTo(b.x + Math.cos(b.a) * hb, b.y + Math.sin(b.a) * hb);
    ctx.lineTo(b.x - Math.cos(b.a) * hb, b.y - Math.sin(b.a) * hb);
    ctx.closePath();
};

// Where a flat edge is set down it leaves its own line.
const setDown = (pen, at, alpha) => {
    const {ctx, half} = pen;
    ctx.lineCap = 'butt';
    ctx.strokeStyle = shade(pen.rgb, 0, alpha);
    ctx.lineWidth = Math.max(pen.least, pen.size * 0.12);
    ctx.beginPath();
    ctx.moveTo(at.x - Math.cos(at.a) * half, at.y - Math.sin(at.a) * half);
    ctx.lineTo(at.x + Math.cos(at.a) * half, at.y + Math.sin(at.a) * half);
    ctx.stroke();
};

const HOW = {
    // Soft hairs in a tip: thin with a light hand, broad when pressed.
    round: {
        start(pen) {
            pen.hairs = bristles(pen, 48, (i, n) => {
                const turn = i * 2.39996;
                const far = Math.sqrt((i + 0.5) / n) * 0.88;
                return [Math.cos(turn) * far, Math.sin(turn) * far, 0.12 + pen.chance() * 0.1];
            });
        },
        go: (pen, a, b) => hairs(pen, a, b, {alpha: 0.2 + 0.7 * pen.thick, tone: 0.05 + 0.12 * pen.thick,
            size: (at) => pen.half * (0.18 + 0.82 * at.q)}),
    },
    // Straight hairs in a row: a broad band, or a thin line along its own edge.
    flat: {
        start(pen) {
            pen.hairs = bristles(pen, 34, (i, n) => [-1 + 2 * (i + 0.5) / n, 0, 0.06]);
        },
        go: (pen, a, b) => hairs(pen, a, b, {alpha: 0.35 + 0.63 * pen.thick, tone: 0.08 + 0.22 * pen.thick, turn: true,
            size: () => pen.half}),
    },
    // Hairs spread far apart: many fine lines side by side.
    fan: {
        start(pen) {
            pen.hairs = bristles(pen, 26, (i, n) => {
                const u = -1 + 2 * (i + pen.chance() * 0.8) / n;
                return [u, -(1 - u * u) * 0.35, 0.008 + pen.chance() * 0.016];
            });
        },
        go: (pen, a, b) => hairs(pen, a, b, {alpha: 0.35 + 0.5 * pen.thick, tone: 0.3, turn: true,
            size: (at) => pen.half * (0.75 + 0.25 * at.q), skip: (hair) => hair.wet > 0.35 + 0.65 * b.q}),
    },
    // Little paint in stiff hairs: broken, scratchy, the ground shows through.
    dry: {
        start(pen) {
            pen.hairs = bristles(pen, 54, (i, n) => [-1 + 2 * (i + pen.chance()) / n, (pen.chance() - 0.5) * 0.3,
                0.012 + pen.chance() * 0.022]);
        },
        go(pen, a, b) {
            steps(pen, a, b, pen.size * 0.09, (at) => {
                const from = pen.dryat || a;
                hairs(pen, from, at, {alpha: 0.75, tone: 0.2, turn: true, size: () => pen.half, skip: (hair) => {
                    const x = at.x + hair.u * Math.cos(at.a) * pen.half;
                    const y = at.y + hair.u * Math.sin(at.a) * pen.half;
                    return cell(Math.floor(x / pen.tooth / 5), Math.floor(y / pen.tooth / 5)) * 0.6 + hair.wet * 0.55
                        > 0.25 + 0.5 * at.q + 0.2 * pen.thick;
                }});
                pen.dryat = at;
            });
        },
    },
    // A blade: flat thick paint with a ridge at each side; with thin paint it pulls along what lies there.
    knife: {
        start(pen) {
            pen.ridge = 0.05 + pen.chance() * 0.04;
        },
        go(pen, a, b) {
            const {ctx, half} = pen;
            if (pen.thick < 0.35) {
                HOW.knife.pull(pen, a, b);
                return;
            }
            if (a === b) {
                setDown(pen, a, 0.97);
                return;
            }
            quad(ctx, a, b, half, half, 1.5 / pen.scale);
            ctx.fillStyle = shade(pen.rgb, (pen.chance() - 0.5) * 0.09, 0.97);
            ctx.fill();
            ctx.lineWidth = Math.max(pen.least, half * pen.ridge * 2);
            ctx.lineCap = 'square';
            [[-1, 0.45], [1, -0.35]].forEach(([side, light]) => {
                ctx.strokeStyle = shade(pen.rgb, light * (0.5 + 0.5 * pen.thick), 0.85);
                ctx.beginPath();
                ctx.moveTo(a.x + Math.cos(a.a) * half * side, a.y + Math.sin(a.a) * half * side);
                ctx.lineTo(b.x + Math.cos(b.a) * half * side, b.y + Math.sin(b.a) * half * side);
                ctx.stroke();
            });
            if (pen.chance() < 0.35) {
                const u = pen.chance() * 1.8 - 0.9;
                ctx.lineWidth = Math.max(pen.least, half * 0.02);
                ctx.strokeStyle = shade(pen.rgb, 0.3 * (pen.chance() - 0.4), 0.7);
                ctx.beginPath();
                ctx.moveTo(a.x + Math.cos(a.a) * half * u, a.y + Math.sin(a.a) * half * u);
                ctx.lineTo(b.x + Math.cos(b.a) * half * u, b.y + Math.sin(b.a) * half * u);
                ctx.stroke();
            }
        },
        pull(pen, a, b) {
            const {ctx, half, scale} = pen;
            steps(pen, a, b, pen.size * 0.06, (at) => {
                const from = pen.pulledat || a;
                pen.pulledat = at;
                const [x, y, wide] = [from.x - half, from.y - half, half * 2];
                const left = Math.max(0, x * scale);
                const top = Math.max(0, y * scale);
                const w = Math.min(ctx.canvas.width, (x + wide) * scale) - left;
                const h = Math.min(ctx.canvas.height, (y + wide) * scale) - top;
                if (w < 1 || h < 1) {
                    return;
                }
                ctx.save();
                quad(ctx, from, at, half, half, 1.5 / scale);
                ctx.clip();
                ctx.globalAlpha = 0.75;
                ctx.drawImage(ctx.canvas, left, top, w, h, left / scale + at.x - from.x, top / scale + at.y - from.y,
                    w / scale, h / scale);
                ctx.globalAlpha = 0.04 + 0.2 * pen.thick;
                quad(ctx, from, at, half, half, 1.5 / scale);
                ctx.fillStyle = shade(pen.rgb, 0, 1);
                ctx.fill();
                ctx.restore();
            });
        },
    },
    // Water with a little colour: clear pools that darken where they meet, with a darker rim.
    wash: {
        start(pen) {
            pen.shape = Array.from({length: 14}, () => 0.8 + pen.chance() * 0.4);
        },
        go(pen, a, b) {
            const {ctx} = pen;
            steps(pen, a, b, pen.size * 0.07, (at, longer) => {
                const half = pen.half * (0.55 + 0.45 * at.q);
                const turn = pen.chance() * 6.28;
                ctx.save();
                ctx.globalCompositeOperation = 'multiply';
                const rim = pen.shape.map((far, i) => {
                    const way = turn + i / pen.shape.length * 2 * Math.PI;
                    const out = half * far * (0.94 + pen.chance() * 0.12);
                    return [at.x + Math.cos(way) * out, at.y + Math.sin(way) * out];
                });
                ctx.beginPath();
                rim.forEach(([x, y], i) => {
                    const [nx, ny] = rim[(i + 1) % rim.length];
                    ctx[i ? 'quadraticCurveTo' : 'moveTo'](...(i ? [x, y] : []), (x + nx) / 2, (y + ny) / 2);
                });
                ctx.quadraticCurveTo(...rim[0], (rim[0][0] + rim[1][0]) / 2, (rim[0][1] + rim[1][1]) / 2);
                // (The colour gathers towards the rim, and is gone just beyond it.)
                const alpha = Math.min(0.6, (0.02 + 0.055 * pen.thick) * (a === b ? 2 : longer));
                const pool = ctx.createRadialGradient(at.x, at.y, 0, at.x, at.y, half * 1.2);
                [[0, 0.55], [0.55, 0.7], [0.74, 1.25], [0.86, 0.7], [1, 0]].forEach(([far, share]) => pool.addColorStop(far,
                    shade(pen.rgb, 0.1, alpha * share)));
                ctx.fillStyle = pool;
                ctx.fill();
                ctx.restore();
            });
        },
    },
    pencil: {
        go(pen, a, b) {
            const {ctx} = pen;
            ctx.lineCap = 'round';
            steps(pen, a, b, pen.size * 0.35, (at) => grains(pen, at, pen.half * (0.7 + 0.5 * at.q), 5, pen.size * 0.28,
                0.35 + 0.4 * at.q, 0.45 + 0.5 * at.q), 0.4);
        },
    },
    charcoal: {
        go: (pen, a, b) => steps(pen, a, b, pen.size * 0.12, (at) => {
            grains(pen, at, pen.half * (0.55 + 0.45 * at.q), 16, pen.tooth * 1.1, 0.3 + 0.25 * pen.thick, 0.3 + 0.5 * at.q);
            // Its dust lies wider.
            grains(pen, at, pen.half * 1.25, 3, pen.tooth * 1.6, 0.06, 1);
        }),
    },
    chalk: {
        go: (pen, a, b) => steps(pen, a, b, pen.size * 0.1, (at) => grains(pen, at,
            pen.half * (0.8 + 0.2 * at.q), 24, pen.tooth * 1.5,
            0.55 + 0.35 * pen.thick, 0.32 + 0.38 * at.q)),
    },
    // Clear ink from a slanted felt tip: even, and darker where it goes twice.
    marker: {
        go(pen, a, b) {
            const {ctx} = pen;
            if (a === b) {
                setDown(pen, a, 0.45);
                return;
            }
            ctx.save();
            ctx.globalCompositeOperation = 'multiply';
            quad(ctx, a, b, pen.half, pen.half);
            ctx.fillStyle = shade(pen.rgb, 0, 0.45 + 0.45 * pen.thick);
            ctx.fill();
            ctx.restore();
            // (A felt tip has a breadth of its own, also along its edge.)
            ctx.lineCap = 'butt';
            ctx.strokeStyle = shade(pen.rgb, 0, 0.25);
            ctx.lineWidth = Math.max(pen.least, pen.size * 0.1);
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
        },
    },
    spray: {
        go(pen, a, b) {
            const {ctx} = pen;
            const count = Math.round(14 + 70 * pen.thick * (0.3 + 0.7 * b.q));
            const cloud = (at, longer) => {
                const mist = ctx.createRadialGradient(at.x, at.y, 0, at.x, at.y, pen.half);
                [[0, 1], [0.4, 0.55], [1, 0]].forEach(([far, share]) => mist.addColorStop(far, shade(pen.rgb, 0,
                    Math.min(0.6, (0.02 + 0.07 * pen.thick) * longer) * share)));
                ctx.fillStyle = mist;
                ctx.fillRect(at.x - pen.half, at.y - pen.half, pen.size, pen.size);
                ctx.fillStyle = shade(pen.rgb, 0, 0.5);
                for (let i = 0; i < count; i++) {
                    // (Two chances added up: denser in the middle.)
                    const far = pen.half * Math.abs(pen.chance() + pen.chance() - 1) * 1.05;
                    const turn = pen.chance() * 6.2832;
                    const wide = pen.tooth * (0.45 + pen.chance() * 0.9);
                    ctx.fillRect(at.x + Math.cos(turn) * far, at.y + Math.sin(turn) * far, wide, wide);
                }
            };
            if (a.x === b.x && a.y === b.y) {
                // It goes on while the hand rests.
                cloud(b, 1);
            } else {
                steps(pen, a, b, pen.size * 0.1, cloud);
            }
        },
    },
    eraser: {
        go(pen, a, b) {
            const {ctx} = pen;
            ctx.lineCap = 'round';
            ctx.strokeStyle = pen.ground();
            ctx.lineWidth = pen.half * (a.q + b.q) * 0.5 + pen.half;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y + 0.01);
            ctx.stroke();
        },
    },
};

/**
 * A stroke's points as places.
 *
 * @param {Object} stroke
 * @returns {Object[]} {x, y, q, a}
 */
export const placesOf = (stroke) => {
    const places = [];
    let x = 0;
    let y = 0;
    for (let i = 0; i < stroke.p.length; i += 4) {
        x += stroke.p[i];
        y += stroke.p[i + 1];
        places.push({x: x, y: y, q: stroke.p[i + 2] / 100, a: stroke.p[i + 3] * TURN});
    }
    return places;
};

/**
 * A picture that strokes are painted on.
 *
 * @param {Object} spec {width, height (tenths of a millimetre), ground (#rrggbb), surface}
 * @param {number} most The longest side of the picture in pixels.
 * @returns {Object}
 */
export const createPainting = (spec, most) => {
    const longest = Math.max(spec.width, spec.height);
    const scale = most / longest;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(spec.width * scale));
    canvas.height = Math.max(1, Math.round(spec.height * scale));
    const ctx = canvas.getContext('2d');
    // The grain has the same size on the canvas whatever the picture's.
    const tooth = longest / 1100;
    let ground = null;
    let kept = [];
    let pen = null;
    // What has changed since it was last asked, in pixels.
    const dirty = {left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity};

    const touch = (x, y, far) => {
        dirty.left = Math.min(dirty.left, (x - far) * scale - 2);
        dirty.top = Math.min(dirty.top, (y - far) * scale - 2);
        dirty.right = Math.max(dirty.right, (x + far) * scale + 2);
        dirty.bottom = Math.max(dirty.bottom, (y + far) * scale + 2);
    };
    const touchAll = () => {
        dirty.left = 0;
        dirty.top = 0;
        dirty.right = canvas.width;
        dirty.bottom = canvas.height;
    };

    // The empty ground, with its grain; one piece of it, laid side by side.
    const groundPattern = () => {
        if (ground) {
            return ground;
        }
        const [deep, woven] = GRAINS[spec.surface] || GRAINS.canvas;
        const cells = 64;
        const px = Math.max(1, Math.round(tooth * scale * (woven ? 1.6 : 1)));
        const piece = document.createElement('canvas');
        piece.width = cells * px;
        piece.height = cells * px;
        const to = piece.getContext('2d');
        const rgb = rgbOf(spec.ground);
        for (let x = 0; x < cells; x++) {
            for (let y = 0; y < cells; y++) {
                const thread = woven ? (x + y) % 2 - 0.5 : 0;
                to.fillStyle = shade(rgb, (cell(x, y) - 0.5 + thread) * deep, 1);
                to.fillRect(x * px, y * px, px, px);
            }
        }
        ground = ctx.createPattern(piece, 'repeat');
        // (The drawing is in tenths of a millimetre: the ground is laid in pixels.)
        ground.setTransform(new DOMMatrix().scale(1 / scale));
        return ground;
    };

    const clear = () => {
        ctx.setTransform(scale, 0, 0, scale, 0, 0);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = groundPattern();
        // (A little over the edge: half a pixel there would be half empty.)
        ctx.fillRect(0, 0, spec.width + 2 / scale, spec.height + 2 / scale);
        touchAll();
    };

    const penOf = (stroke) => {
        const made = {ctx: ctx, scale: scale, how: HOW[stroke.b] || HOW.round, rgb: rgbOf(stroke.c), size: stroke.s,
            half: stroke.s / 2, thick: stroke.t / 100, chance: random(stroke.w), tooth: tooth, least: 0.6 / scale, left: 0,
            shortest: longest / STEPS, last: null,
            hairs: [], ground: groundPattern};
        if (made.how.start) {
            made.how.start(made);
        }
        return made;
    };
    const go = (to) => {
        const from = pen.last || to;
        pen.how.go(pen, from, to);
        const far = pen.size * 0.75 + tooth * 2;
        touch(from.x, from.y, far);
        touch(to.x, to.y, far);
        pen.last = to;
    };
    const paint = (stroke) => {
        pen = penOf(stroke);
        placesOf(stroke).forEach(go);
        pen = null;
    };
    const keep = (count) => {
        const copy = kept.length > 1 ? kept.shift().canvas : document.createElement('canvas');
        copy.width = canvas.width;
        copy.height = canvas.height;
        copy.getContext('2d').drawImage(canvas, 0, 0);
        kept.push({count: count, canvas: copy});
    };

    clear();
    return {
        canvas: canvas,
        scale: scale,

        /**
         * All strokes afresh, or from the picture kept last that still holds.
         *
         * @param {Object[]} strokes
         * @param {boolean} [undoing] The strokes are those of before, less some at the end.
         */
        draw(strokes, undoing = false) {
            kept = undoing ? kept.filter((one) => one.count <= strokes.length) : [];
            const from = kept.length ? kept[kept.length - 1] : null;
            clear();
            if (from) {
                ctx.save();
                ctx.setTransform(1, 0, 0, 1, 0, 0);
                ctx.drawImage(from.canvas, 0, 0);
                ctx.restore();
            }
            strokes.slice(from ? from.count : 0).forEach(paint);
        },

        /**
         * All strokes afresh, a few at a time, so that the page can be used meanwhile.
         *
         * @param {Object[]} strokes
         * @returns {Promise}
         */
        async drawGently(strokes) {
            kept = [];
            clear();
            let since = performance.now();
            for (const stroke of strokes) {
                paint(stroke);
                if (performance.now() - since > SLICE) {
                    await new Promise((resolve) => setTimeout(resolve, 0));
                    since = performance.now();
                }
            }
        },

        // A stroke begins: {b, c, s, t, w}.
        begin(stroke) {
            pen = penOf(stroke);
        },

        // It goes on to {x, y, q, a}.
        go: (to) => pen && go(to),

        // It ends; so many strokes are there now.
        end(count) {
            pen = null;
            if (count % KEEP_EVERY === 0) {
                keep(count);
            }
        },

        /**
         * The colour at a place.
         *
         * @param {number} x Tenths of a millimetre.
         * @param {number} y
         * @returns {string} #rrggbb
         */
        colourAt(x, y) {
            const at = [x * scale, y * scale].map((v, i) => Math.min((i ? canvas.height : canvas.width) - 1, Math.max(0,
                Math.floor(v))));
            return hexOf(Array.from(ctx.getImageData(at[0], at[1], 1, 1).data).slice(0, 3));
        },

        /**
         * What has changed since the last time.
         *
         * @param {Object} into {x, y, width, height} in whole pixels
         * @returns {boolean} Whether anything has.
         */
        changed(into) {
            const x = Math.max(0, Math.floor(dirty.left));
            const y = Math.max(0, Math.floor(dirty.top));
            const right = Math.min(canvas.width, Math.ceil(dirty.right));
            const bottom = Math.min(canvas.height, Math.ceil(dirty.bottom));
            dirty.left = Infinity;
            dirty.top = Infinity;
            dirty.right = -Infinity;
            dirty.bottom = -Infinity;
            into.x = x;
            into.y = y;
            into.width = right - x;
            into.height = bottom - y;
            return into.width > 0 && into.height > 0;
        },
    };
};
