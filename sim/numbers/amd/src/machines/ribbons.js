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
 * The ribbon stall's machine: crossing windows (multiplying fractions) and a measuring wheel (dividing by them). One of the
 * two stands on the stage at a time, the other waits below it; a lever between a × and a ÷ exchanges them (part).
 *
 * - Windows: a square pane is one whole. One coloured glass blind is drawn across it from the left, another up from the
 *   sill. They rest at halves, thirds and quarters. Where both rest, their cuts run through the whole pane, and where both
 *   colours cross lies the product, in equal small panes one can count: 1/2 across, 3/4 up: 3 panes of 8.
 * - Wheel: a small wheel whose way round is one piece (1/8, 1/4, 1/2 or 1) rolls along a ribbon without slipping and lays a
 *   numbered piece at every turn; before it lies the piece still to come, as long as it will be. 3 ÷ 1/4: 12 pieces.
 *
 * @module     vrroomsim_numbers/machines/ribbons
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number} The blinds' step is a twelfth: halves, thirds and quarters all lie on them. */
const TWELVE = 12;

/** Where a blind comes to rest: nothing finer than quarters, so never more than 16 panes to count. */
const RESTS = [{num: 0, den: 1}, {num: 1, den: 4}, {num: 1, den: 3}, {num: 1, den: 2}, {num: 2, den: 3}, {num: 3, den: 4},
    {num: 1, den: 1}];

/** @var {number} This near to a rest a blind that is held is drawn on it, cuts and all; the hand keeps its own place. */
const STICKY = 0.02;

/** @var {number[]} The wheel's way round (in wholes) at each notch of the size slide, from below. */
const ROUNDS = [0.125, 0.25, 0.5, 1];

/** @var {number} The wheel's place goes in eighths, the ribbon's end in quarters (steps in one whole). */
const EIGHTHS = 8;
const QUARTERS = 4;

/** @var {number} The longest ribbon (wholes). */
const LONGEST = 3;

/** The parameters: the two blinds, the wheel's place, its size, the ribbon's length, and which part is on the stage. */
export const PARAMS = [
    {id: 'across', min: 0, max: 1, step: 1 / TWELVE, start: 0.25},
    {id: 'up', min: 0, max: 1, step: 1 / TWELVE, start: 2 / 3},
    {id: 'roll', min: 0, max: LONGEST, step: 1 / EIGHTHS, start: 0},
    {id: 'size', min: 0, max: ROUNDS.length - 1, step: 1, start: 1},
    {id: 'length', min: 0, max: LONGEST, step: 1 / QUARTERS, start: LONGEST},
    {id: 'part', min: 0, max: 1, step: 1, start: 0},
];

/** What the machine measures: panes of the crossing, of how many; pieces laid on the ribbon, ribbon left. */
export const OUTPUTS = ['across', 'up', 'product', 'panes', 'of', 'length', 'piece', 'turns', 'rest'];

/**
 * A number without the dust of floating point.
 *
 * @param {number} x The number.
 * @returns {number}
 */
const clean = (x) => Math.round(x * 1e6) / 1e6;

/**
 * The fraction of a blind's nearest rest.
 *
 * @param {number} x 0 to 1.
 * @returns {Object} {num, den}
 */
export const named = (x) => RESTS.reduce((best, rest) =>
    (Math.abs(x - rest.num / rest.den) < Math.abs(x - best.num / best.den) ? rest : best));

/**
 * Whether a value is a rest (a slider, a job or a hand that let go has put it there).
 *
 * @param {number} x 0 to 1.
 * @returns {boolean}
 */
const isRest = (x) => Math.abs(x - named(x).num / named(x).den) < 1e-3;

/**
 * Where a blind is drawn: on a rest that is near, else where it is held.
 *
 * @param {number} x 0 to 1.
 * @returns {number}
 */
const drawn = (x) => {
    const near = named(x).num / named(x).den;
    return Math.abs(x - near) <= STICKY ? near : x;
};

/**
 * Where a blind may be: anywhere while a hand holds it, but never left on a twelfth that is no rest. What is given back here
 * is where the hand goes on from, so a blind laid back would hold a slow hand fast; hence only two cases are touched. A
 * slider (and a key) goes from a rest to the next twelfth: on to the next rest that way. A hand that lets go is settled by the
 * engine on the nearest twelfth, written with six places (handles.js settled()), which a hand that moves never meets: to the
 * rest nearest to where it was held.
 *
 * @param {number} x The value asked for.
 * @param {number|undefined} before The value before.
 * @returns {number}
 */
const rested = (x, before) => {
    const twelfth = Math.round(x * TWELVE) / TWELVE;
    if (isRest(x) || Math.abs(x - twelfth) > 1e-5) {
        return x;
    }
    if (before !== undefined && before !== x && isRest(before)) {
        const on = RESTS.map((rest) => rest.num / rest.den).filter((rest) => (x > before ? rest > x : rest < x));
        return x > before ? Math.min(...on) : Math.max(...on);
    }
    if (Math.abs(x - Math.round(twelfth * 1e6) / 1e6) > 1e-9) {
        return x;
    }
    const held = named(before === undefined ? x : before);
    return held.num / held.den;
};

/**
 * The wheel's way round at the size slide's nearest notch.
 *
 * @param {Object} v The values.
 * @returns {number}
 */
const round = (v) => ROUNDS[Math.max(0, Math.min(ROUNDS.length - 1, Math.round(v.size)))];

/**
 * Where the wheel comes to rest: after every whole piece, and at the ribbon's end. In the middle of a piece it would look as
 * good as done, and the sign would give no answer. The last comes first: from halfway the wheel goes on, not back.
 *
 * @param {Object} v The values.
 * @returns {number[]}
 */
const stops = (v) => {
    const way = round(v);
    const end = Math.ceil(clean(v.length * EIGHTHS)) / EIGHTHS;
    const whole = Math.floor(end / way + 1e-6);
    return [end, ...Array.from({length: whole + 1}, (_, k) => (whole - k) * way)];
};

/**
 * Where its parameters come to rest, those that rest elsewhere than at their steps: for a number that is typed.
 *
 * @param {Object} v The values.
 * @returns {Object} {parameter's id: number[]}
 */
export const rests = (v) => {
    const lines = RESTS.map((rest) => rest.num / rest.den);
    return {across: lines, up: lines, roll: stops(v)};
};

/**
 * Where the roll goes when its slider or a key moves it by one step: from a stop on to the next one that way. Hands and jobs come
 * the same way (limit()), so anything else is left as it is: a hand's place, a longer jump, a change of more than the roll.
 *
 * @param {Object} v The values asked for.
 * @param {Object|undefined} before The values before.
 * @returns {number}
 */
const stepped = (v, before) => {
    if (!before || Math.abs(Math.abs(v.roll - before.roll) * EIGHTHS - 1) > 1e-9
            || PARAMS.some(({id}) => id !== 'roll' && v[id] !== before[id])) {
        return v.roll;
    }
    const all = stops(v);
    const on = all.filter((x) => (v.roll > before.roll ? x >= v.roll : x <= v.roll));
    if (!all.includes(before.roll) || !on.length) {
        return v.roll;
    }
    return v.roll > before.roll ? Math.min(...on) : Math.max(...on);
};

/**
 * The wheel stops at the ribbon's end, and a ribbon made shorter takes it along. A wheel that is exchanged starts at 0
 * again: the pieces are there to be rolled, not to jump.
 *
 * While a hand holds the ribbon's end between two marks the wheel keeps to a step of its own, the first at or past the end:
 * it is shown at the end (measure() and the drawing go no further), and stands right when the hand lets go. The blinds come to
 * rest only where one can count (rested()).
 *
 * @param {Object} wanted The values asked for.
 * @param {Object} [before] The values before.
 * @returns {Object} The values that can be.
 */
export const limit = (wanted, before) => {
    const v = Object.assign({}, wanted, {
        across: rested(wanted.across, before && before.across),
        up: rested(wanted.up, before && before.up),
    });
    // Only the size was moved; a job may well set the size and the roll together.
    if (before && round(v) !== round(before) && v.roll === before.roll) {
        return Object.assign({}, v, {roll: 0});
    }
    const end = Math.ceil(clean(v.length * EIGHTHS)) / EIGHTHS;
    return Object.assign({}, v, {roll: Math.min(end, stepped(v, before))});
};

/**
 * The numbers a set of values gives.
 *
 * @param {Object} v The values.
 * @returns {Object}
 */
export const measure = (v) => {
    const a = named(v.across);
    const b = named(v.up);
    const rolled = Math.min(v.roll, v.length);
    return {
        across: clean(a.num / a.den),
        up: clean(b.num / b.den),
        product: clean(a.num * b.num / (a.den * b.den)),
        panes: a.num * b.num,
        of: a.den * b.den,
        length: clean(v.length),
        piece: round(v),
        turns: clean(rolled / round(v)),
        rest: clean(v.length - rolled),
    };
};

/**
 * A fraction in its simplest form.
 *
 * @param {Object} f {num, den}
 * @returns {Object}
 */
const simplest = (f) => {
    let common = f.num || f.den;
    while (f.num % common || f.den % common) {
        common--;
    }
    return {num: f.num / common, den: f.den / common};
};

/**
 * A fraction as one writes it: wholes without a 1 below them.
 *
 * @param {Object} f {num, den}
 * @returns {number|Object}
 */
const short = (f) => (f.den === 1 || f.num === 0 ? f.num / f.den : f);

/**
 * A number of quarters or eighths as one writes it: whole, mixed, or a fraction.
 *
 * @param {number} x The number.
 * @returns {number|Object} A number, or {num, den, whole?}
 */
export const written = (x) => {
    const eighths = Math.round(x * 8);
    const ones = Math.floor(eighths / 8);
    if (eighths % 8 === 0) {
        return ones;
    }
    const part = simplest({num: eighths % 8, den: 8});
    return ones ? Object.assign({whole: ones}, part) : part;
};

/** The pane: its side, left edge, sill and the blinds' depth (m); how far below its blind's edge the second grip hangs. */
const PANE = {side: 0.8, left: -0.9, sill: 0.94, z: 0.06, hang: 0.25};

/** The ribbon's board: its left end, metres for one whole, foot, slope (radians); on it the ribbon's lower edge and width. */
const BOARD = {x: -0.82, unit: 0.41, y: 0.66, z: 0.36, tilt: 0.72, low: 0.145, wide: 0.15, figures: -0.035};

/** The size slide: x of its board, lowest notch, the way from notch to notch, its front. */
const SLOT = {x: 0.695, y: 0.82, step: 0.125, z: 0.2, grip: 0.095, names: -0.075};

/** @var {number} The size grip is larger than the toolbox makes it: a thumb on a tablet held upright takes it from 2.6 m away. */
const THUMB = 1.3;

/** The wheel's carriage: heights of its grip and of the count above it, its depth; height and lift of the piece to come. */
const CARRIAGE = {grip: 1.1, count: 1.225, z: 0.2, high: 0.07, lift: 0.035};

/** The lever that exchanges the parts: where it hangs, its length, how far it leans to the × and to the ÷ (radians). */
const CHANGE = {x: 0.52, y: 1.72, z: -0.2, reach: 0.36, lean: 0.61};

/** How far down a part waits below the stage (m), and where it is out of every hand's reach once it has arrived. */
const BELOW = -1.95;
const AWAY = -30;

const INK = '#3a2a20';
const CREAM = '#fff3d8';

/**
 * Build the machine.
 *
 * @param {Object} THREE three.js.
 * @param {Object} env What the machine is given.
 * @param {Object} env.parent The group it stands in.
 * @param {Object} env.kit The toolbox (kit.js).
 * @returns {Object} {handles, draw, dispose}
 */
export const create = (THREE, {parent, kit}) => {
    const top = new THREE.Group();
    top.name = 'numbers-ribbons';
    parent.add(top);
    const own = [];
    const paints = {dark: kit.paint(0x6d4427), teal: kit.paint(0x1f8f8a), blue: kit.paint(0x3f7fc0), ink: kit.paint(0x3a2a20)};
    const css = (colour) => `#${new THREE.Color(colour).getHexString()}`;
    const ink = {a: css(kit.A), b: css(kit.B), sum: css(kit.SUM)};
    const matrix = new THREE.Matrix4();
    const at = new THREE.Vector3();
    const straight = new THREE.Quaternion();
    const size = new THREE.Vector3();
    const unit = new THREE.BoxGeometry(1, 1, 1);
    own.push(unit);

    /**
     * Put something somewhere.
     *
     * @param {Object} object The object.
     * @param {number[]} place x, y, z.
     * @param {Object} into Its parent.
     * @returns {Object} The object.
     */
    const put = (object, place, into) => {
        object.position.set(...place);
        into.add(object);
        return object;
    };

    /**
     * Many boxes in one drawn piece.
     *
     * @param {number} most At most so many.
     * @param {Object} material Their material.
     * @param {Object} into Their parent.
     * @returns {Object} The instanced mesh, with none to see yet.
     */
    const boxes = (most, material, into) => {
        const mesh = new THREE.InstancedMesh(unit, material, most);
        mesh.count = 0;
        // (sim.js run() says when it may be left out of the picture.)
        into.add(mesh);
        return mesh;
    };

    /**
     * One more box of such a piece.
     *
     * @param {Object} mesh The instanced mesh.
     * @param {number[]} place Its middle.
     * @param {number[]} measures Its width, height and depth.
     */
    const box = (mesh, place, measures) => {
        matrix.compose(at.fromArray(place), straight, size.fromArray(measures));
        mesh.setMatrixAt(mesh.count++, matrix);
        mesh.instanceMatrix.needsUpdate = true;
    };

    /**
     * A plate one paints on.
     *
     * @param {number} w Width (m).
     * @param {number} h Height (m).
     * @param {number} px Dots a metre.
     * @param {number[]} place Its middle.
     * @param {Object} into Its parent.
     * @returns {Object} {mesh, paint(function (context, width, height), key: what it shows; the same key is not painted again)}
     */
    const sign = (w, h, px, place, into) => {
        const canvas = typeof document === 'undefined' ? null : document.createElement('canvas');
        const texture = canvas ? new THREE.CanvasTexture(canvas) : null;
        const material = new THREE.MeshBasicMaterial({map: texture, transparent: true, toneMapped: false});
        own.push(material);
        if (canvas) {
            canvas.width = Math.round(w * px);
            canvas.height = Math.round(h * px);
            texture.colorSpace = THREE.SRGBColorSpace;
            texture.anisotropy = 4;
            own.push(texture);
        }
        const geometry = new THREE.PlaneGeometry(w, h);
        own.push(geometry);
        const mesh = put(new THREE.Mesh(geometry, material), place, into);
        let painted = null;
        return {mesh: mesh, paint: (how, key = null) => {
            if (canvas && (key === null || key !== painted)) {
                painted = key;
                const c = canvas.getContext('2d');
                c.clearRect(0, 0, canvas.width, canvas.height);
                how(c, canvas.width, canvas.height);
                texture.needsUpdate = true;
            }
        }};
    };

    const write = (c, text, x, y, high, colour) => {
        c.font = `700 ${high}px "Atkinson Hyperlegible", "Noto Sans", "DejaVu Sans", Arial, sans-serif`;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillStyle = colour;
        c.fillText(text, x, y);
    };

    /**
     * An amount on a painted plate: a number, or a stacked fraction with its wholes before it.
     *
     * @param {Object} c The canvas' context.
     * @param {number|Object} what The amount.
     * @param {number[]} place Its middle (dots).
     * @param {number} high Its height (dots).
     * @param {string} colour Its colour.
     */
    const amount = (c, what, [x, y], high, colour) => {
        if (typeof what === 'number') {
            write(c, String(what), x, y + high * 0.04, high * 0.8, colour);
            return;
        }
        const shift = what.whole ? high * 0.24 : 0;
        if (what.whole) {
            write(c, String(what.whole), x - high * 0.24, y + high * 0.04, high * 0.8, colour);
        }
        write(c, String(what.num), x + shift, y - high * 0.24, high * 0.46, colour);
        write(c, String(what.den), x + shift, y + high * 0.29, high * 0.46, colour);
        c.fillRect(x + shift - high * 0.27, y - high * 0.02, high * 0.54, high * 0.06);
    };

    // What always stands: the cabinet, its table, the frame with its sign.
    const frame = put(new THREE.Group(), [0, 0, 0], top);
    const add = (w, h, d, material, x, y, z) => put(kit.box(w, h, d, material), [x, y, z], frame);
    add(2.16, 0.1, 0.62, paints.dark, 0, 0.05, 0.02);
    add(2.08, 0.46, 0.54, paints.blue, 0, 0.33, 0.02);
    [-0.78, -0.26, 0.26, 0.78].forEach((x) => {
        add(0.44, 0.34, 0.02, kit.cream(), x, 0.33, 0.295);
        add(0.37, 0.27, 0.02, paints.teal, x, 0.33, 0.302);
        put(new THREE.Mesh(new THREE.SphereGeometry(0.035, 14, 8), kit.brass()), [x, 0.33, 0.31], frame);
    });
    add(2.16, 0.05, 0.62, kit.wood(), 0, 0.585, 0.02);
    add(1.98, 1.22, 0.04, kit.cream(), 0, 1.21, -0.24);
    [-1.02, 1.02].forEach((x) => {
        add(0.09, 1.62, 0.09, kit.wood(), x, 1.41, -0.22);
        put(new THREE.Mesh(new THREE.SphereGeometry(0.06, 18, 12), kit.brass()), [x, 2.25, -0.22], frame);
    });
    add(2.14, 0.07, 0.1, kit.wood(), 0, 1.835, -0.22);
    add(1.72, 0.36, 0.05, paints.dark, 0, 2.05, -0.21);
    kit.merge(frame);
    const board = sign(1.66, 0.32, 460, [0, 2.05, -0.183], top);

    /**
     * Paint the sum above.
     *
     * @param {Array} parts Amounts ({is, colour}; is null: an empty plate) and signs (text) in their order.
     */
    const say = (parts) => board.paint((c, w, h) => {
        const wide = parts.map((p) => {
            if (typeof p === 'string') {
                return 0.3 * h;
            }
            return (p.is && (p.is.whole || p.is > 9) ? 1.2 : 0.95) * h;
        });
        let x = (w - wide.reduce((a, b) => a + b, 0)) / 2;
        parts.forEach((p, i) => {
            const middle = x + wide[i] / 2;
            if (typeof p === 'string') {
                write(c, p, middle, h * 0.52, h * 0.42, CREAM);
            } else {
                c.fillStyle = CREAM;
                c.strokeStyle = p.colour;
                c.lineWidth = h * 0.045;
                c.beginPath();
                c.roundRect(x + h * 0.05, h * 0.04, wide[i] - h * 0.1, h * 0.92, h * 0.12);
                c.fill();
                c.stroke();
                if (p.is !== null) {
                    amount(c, p.is, [middle, h * 0.5], h * 0.78, INK);
                }
            }
            x += wide[i];
        });
    }, JSON.stringify(parts));

    // The lever that exchanges the parts, between its two signs.
    const change = put(kit.grip('lever', {length: CHANGE.reach, width: 0.15}), [CHANGE.x, CHANGE.y, CHANGE.z], top);
    const signs = sign(0.78, 0.2, 420, [CHANGE.x, CHANGE.y - 0.09, CHANGE.z - 0.012], top);

    /**
     * Paint the lever's two signs, the one in use bright.
     *
     * @param {number} part 0 or 1.
     */
    const paintSigns = (part) => signs.paint((c, w, h) => ['×', '÷'].forEach((text, i) => {
        const here = i === part;
        const x = i ? w - h : 0;
        c.globalAlpha = here ? 1 : 0.8;
        c.fillStyle = here ? CREAM : '#e2c79c';
        c.strokeStyle = here ? ink.sum : '#8a6a45';
        c.lineWidth = h * 0.06;
        c.beginPath();
        c.roundRect(x + h * 0.05, h * 0.05, h * 0.9, h * 0.9, h * 0.16);
        c.fill();
        c.stroke();
        write(c, text, x + h / 2, h * 0.53, h * 0.85, INK);
        c.globalAlpha = 1;
    }), part);

    // PART ONE, the windows. Glass drawn off two brass rollers; each blind hangs on a bar, and the bar goes with the grip.
    const windows = put(new THREE.Group(), [0, 0, 0], top);
    const middle = [PANE.left + PANE.side / 2, PANE.sill + PANE.side / 2];
    const casing = put(new THREE.Group(), [0, 0, 0], windows);
    [[0, -0.03, PANE.side + 0.12, 0.06], [0, PANE.side + 0.03, PANE.side + 0.12, 0.06]].forEach(([x, y, w, h]) =>
        put(kit.box(w, h, 0.09, kit.wood()), [middle[0] + x, PANE.sill + y, 0], casing));
    [-0.03, PANE.side + 0.03].forEach((x) =>
        put(kit.box(0.06, PANE.side, 0.09, kit.wood()), [PANE.left + x, middle[1], 0], casing));
    [-0.3, 0.3].forEach((x) => put(kit.box(0.07, 0.32, 0.06, paints.dark), [middle[0] + x, 0.76, -0.02], casing));
    put(kit.box(PANE.side, PANE.side, 0.02, kit.paint(0xffffff)), [...middle, 0.01], casing);
    put(kit.box(0.03, PANE.side, 0.03, kit.brass()), [PANE.left - 0.01, middle[1], PANE.z], casing);
    put(kit.box(PANE.side + 0.04, 0.03, 0.03, kit.brass()), [middle[0], PANE.sill - 0.01, PANE.z], casing);
    kit.merge(casing);
    const glass = [kit.A, kit.B].map((colour) =>
        put(new THREE.Mesh(unit, kit.paint(colour, {glass: 0.6, rough: 0.15})), [0, 0, 0], windows));
    const cuts = boxes(6, paints.ink, windows);
    const panes = boxes(16, kit.paint(kit.SUM), windows);
    const across = put(kit.grip('slide', {width: 0.16}), [PANE.left, PANE.sill - 0.13, PANE.z + 0.05], windows);
    put(kit.box(0.026, PANE.side + 0.14, 0.012, kit.brass()), [0, 0.06 + PANE.side / 2, -0.03], across);
    kit.merge(across);
    const up = put(kit.grip('slide', {width: 0.16}), [PANE.left + PANE.side + 0.17, 0, PANE.z + 0.05], windows);
    // The bar is the blind's edge, and stronger than the rod: the eye goes to it, not to the grip below.
    put(kit.box(PANE.side + 0.18, 0.034, 0.014, kit.brass()), [-(PANE.side + 0.17) / 2, PANE.hang, -0.02], up);
    put(kit.box(0.014, PANE.hang, 0.014, kit.brass()), [0, PANE.hang / 2, -0.01], up);
    kit.merge(up);
    const crossing = sign(0.5, 0.62, 420, [0.54, 0.98, -0.21], windows);

    // PART TWO, the ribbon on its sloping board, the wheel on the ribbon's upper edge, the count above it.
    const bench = put(new THREE.Group(), [0, 0, 0], top);
    const slope = put(new THREE.Group(), [0, BOARD.y, BOARD.z], bench);
    slope.rotation.x = -BOARD.tilt;
    const long = LONGEST * BOARD.unit;
    const centre = BOARD.x + long / 2;
    const ruler = sign(long + 0.1, 0.32, 640, [centre, 0.15, 0.001], slope);
    ruler.paint((c, w, h) => {
        c.fillStyle = CREAM;
        c.fillRect(0, 0, w, h);
        const edge = (y) => h - (y + 0.01) * 640;
        c.fillStyle = '#7d5334';
        c.fillRect(0.05 * 640, edge(BOARD.low + BOARD.wide), long * 640, BOARD.wide * 640);
        for (let k = 0; k <= LONGEST * 8; k++) {
            const x = (0.05 + k * BOARD.unit / 8) * 640;
            const tall = [0.05, 0.018, 0.032, 0.018][k % 8 ? 1 + (k + 1) % 2 : 0];
            c.fillStyle = INK;
            c.fillRect(x - (k % 8 ? 1.5 : 3), edge(BOARD.low - 0.004), k % 8 ? 3 : 6, tall * 640);
            if (k % 8 === 0) {
                // Beside its mark, so that the rod at the ribbon's end leaves it free.
                write(c, String(k / 8), x + (k ? BOARD.figures * 640 : 0), edge(0.045), 0.085 * 640, INK);
            }
        }
    });
    const stand = put(new THREE.Group(), [0, 0, 0], bench);
    const under = put(new THREE.Group(), [0, BOARD.y, BOARD.z], stand);
    under.rotation.x = -BOARD.tilt;
    put(kit.box(long + 0.16, 0.36, 0.03, kit.wood()), [centre, 0.15, -0.018], under);
    const notch = SLOT.y + 1.5 * SLOT.step;
    put(kit.box(0.36, 0.6, 0.05, kit.wood()), [SLOT.x, notch, SLOT.z - 0.045], stand);
    [-0.1, 0.1].forEach((x) => put(kit.box(0.05, 0.3, 0.04, paints.dark), [SLOT.x + x, 0.72, SLOT.z - 0.09], stand));
    put(kit.box(0.026, 3 * SLOT.step + 0.05, 0.012, paints.ink), [SLOT.x + SLOT.grip, notch, SLOT.z - 0.016], stand);
    kit.merge(stand);
    const sizes = sign(0.19, 4 * SLOT.step, 600, [SLOT.x + SLOT.names, notch, SLOT.z - 0.016], bench);
    const lever = put(kit.grip('slide', {width: 0.15}), [SLOT.x + SLOT.grip, SLOT.y, SLOT.z], bench);
    lever.scale.setScalar(THUMB);
    const ribbon = put(new THREE.Mesh(unit, kit.paint(0xf7d9e6)), [0, 0, 0], slope);

    // The pieces on the ribbon are painted once for each size, with their numbers (above) and without (below); one sees as
    // much of them as is laid.
    const strip = sign(long, 2 * BOARD.wide, 820, [0, 0, 0], slope);
    strip.mesh.visible = false;
    const laid = [0, 1].map(() => {
        const geometry = new THREE.PlaneGeometry(1, 1);
        own.push(geometry);
        return put(new THREE.Mesh(geometry, strip.mesh.material), [0, 0, 0], slope);
    });

    /**
     * Show one of the two rows from one place to another.
     *
     * @param {number} row 0: with numbers, 1: without.
     * @param {number} from From here (wholes).
     * @param {number} to To here.
     */
    const lay = (row, from, to) => {
        const mesh = laid[row];
        mesh.visible = to - from > 1e-4;
        if (mesh.visible) {
            mesh.scale.set((to - from) * BOARD.unit, BOARD.wide, 1);
            mesh.position.set(BOARD.x + (from + to) / 2 * BOARD.unit, BOARD.low + BOARD.wide / 2, 0.013);
            const uv = mesh.geometry.attributes.uv;
            const high = row ? 0.5 : 1;
            [[from, high], [to, high], [from, high - 0.5], [to, high - 0.5]].forEach(([x, y], i) => uv.setXY(i, x / LONGEST, y));
            uv.needsUpdate = true;
        }
    };
    const length = put(kit.grip('slide', {width: 0.15}), [0, -0.075, 0.02], slope);
    put(kit.box(0.014, BOARD.low + BOARD.wide + 0.09, 0.02, kit.brass()),
        [0, (BOARD.low + BOARD.wide + 0.09) / 2, 0.005], length);

    kit.merge(length);
    // Every whole is marked across the ribbon, over the pieces: four quarters lie between two marks.
    const wholes = boxes(LONGEST - 1, paints.ink, slope);

    // The wheel's carriage. The ribbon's upper edge is where the small wheel touches.
    const edge = {
        y: BOARD.y + (BOARD.low + BOARD.wide) * Math.cos(BOARD.tilt),
        z: BOARD.z - (BOARD.low + BOARD.wide) * Math.sin(BOARD.tilt),
    };
    const roll = put(kit.grip('slide', {width: 0.16}), [BOARD.x, CARRIAGE.grip, CARRIAGE.z], bench);
    put(kit.box(0.02, CARRIAGE.count - edge.y, 0.02, kit.brass()), [0, (CARRIAGE.count + edge.y) / 2 - CARRIAGE.grip, -0.02], roll);
    kit.merge(roll);
    const count = put(kit.figure({height: 0.13, plate: CREAM}), [0, CARRIAGE.count - CARRIAGE.grip, 0.01], roll);
    // The piece to come lies before the wheel, over the place it will have: one sees how long it is, and whether it still fits.
    const coming = put(new THREE.Mesh(unit, paints.teal), [0, 0, edge.z], bench);
    const colours = [kit.paint(0xf08a3c), paints.teal];
    const wheel = put(new THREE.Group(), [0, 0, edge.z - CARRIAGE.z + 0.03], roll);
    const tyre = put(kit.cylinder(1, 0.04, kit.brass()), [0, 0, 0], wheel);
    tyre.rotation.x = Math.PI / 2;
    const spoke = put(new THREE.Mesh(unit, paints.ink), [0, 0, 0.022], wheel);

    /**
     * Draw the windows.
     *
     * @param {Object} values The values.
     */
    const drawWindows = (values) => {
        const v = {across: drawn(values.across), up: drawn(values.up)};
        const a = named(v.across);
        const b = named(v.up);
        const side = PANE.side;
        across.position.x = PANE.left + side * v.across;
        up.position.y = PANE.sill - PANE.hang + side * v.up;
        glass[0].visible = v.across > 0.002;
        glass[0].scale.set(Math.max(side * v.across, 0.001), side, 0.006);
        glass[0].position.set(PANE.left + side * v.across / 2, middle[1], 0.03);
        glass[1].visible = v.up > 0.002;
        glass[1].scale.set(side, Math.max(side * v.up, 0.001), 0.006);
        glass[1].position.set(middle[0], PANE.sill + side * v.up / 2, 0.038);
        // Where both blinds rest their cuts run through the whole pane, and the crossing falls into panes one can count; on the
        // way it is one piece that grows.
        const lined = [v.across, v.up].map(isRest);
        const cut = lined[0] && lined[1];
        cuts.count = 0;
        const [columns, rows] = cut ? [a.den, b.den] : [1, 1];
        for (let i = 1; i < columns; i++) {
            box(cuts, [PANE.left + side * i / a.den, middle[1], 0.043], [0.006, side, 0.004]);
        }
        for (let j = 1; j < rows; j++) {
            box(cuts, [middle[0], PANE.sill + side * j / b.den, 0.043], [side, 0.006, 0.004]);
        }
        panes.count = 0;
        const [wide, high] = cut ? [side / a.den, side / b.den] : [side * v.across, side * v.up];
        const gap = 0.012;
        for (let i = 0; i < (cut ? a.num : 1); i++) {
            for (let j = 0; j < (cut ? b.num : 1); j++) {
                if (wide > 2 * gap && high > 2 * gap) {
                    box(panes, [PANE.left + wide * (i + 0.5), PANE.sill + high * (j + 0.5), 0.048],
                        [wide - 2 * gap, high - 2 * gap, 0.008]);
                }
            }
        }
        // A blind between two rests has no name; the product has one when both rest.
        const product = cut ? {num: a.num * b.num, den: a.den * b.den} : null;
        const known = product && short(product);
        const plainer = product && simplest(product);
        crossing.paint((c, w, h) => {
            if (product) {
                amount(c, known, [w / 2, h * 0.36], h * 0.62, ink.sum);
            }
            if (product && product.num && plainer.den !== product.den) {
                write(c, '=', w * 0.3, h * 0.86, h * 0.16, INK);
                amount(c, short(plainer), [w * 0.58, h * 0.85], h * 0.27, ink.sum);
            }
        }, JSON.stringify(product));
        return [{is: lined[0] ? short(a) : null, colour: ink.a}, '×', {is: lined[1] ? short(b) : null, colour: ink.b}, '=',
            {is: known, colour: ink.sum}];
    };

    let painted = null;

    /**
     * Paint the pieces and the sizes for a size of the wheel.
     *
     * @param {number} way The wheel's way round.
     */
    const paintPieces = (way) => {
        if (painted === way) {
            return;
        }
        painted = way;
        const colours = ['#f08a3c', '#1f8f8a'];
        strip.paint((c, w, h) => {
            const wide = w * way / LONGEST;
            for (let i = 0; i < LONGEST / way; i++) {
                c.fillStyle = colours[i % 2];
                c.fillRect(i * wide, 0, wide, h);
                write(c, String(i + 1), (i + 0.5) * wide, h * 0.26, Math.min(h * 0.36, wide * (i < 9 ? 1.05 : 0.64)), '#ffffff');
            }
        });
        sizes.paint((c, w, h) => ROUNDS.forEach((x, k) => {
            const high = h / ROUNDS.length;
            const y = h - (k + 1) * high;
            const here = x === way;
            c.globalAlpha = here ? 1 : 0.75;
            c.fillStyle = here ? CREAM : '#e9d3b0';
            c.strokeStyle = INK;
            c.lineWidth = here ? high * 0.07 : 0;
            c.beginPath();
            c.roundRect(w * 0.12, y + high * 0.06, w * 0.76, high * 0.88, high * 0.14);
            c.fill();
            if (here) {
                c.stroke();
            }
            amount(c, written(x), [w / 2, y + high / 2], high * 0.84, INK);
            c.globalAlpha = 1;
        }));
    };

    /**
     * Draw the ribbon and the wheel.
     *
     * @param {Object} v The values.
     * @returns {Array} What the sign says.
     */
    const drawWheel = (v) => {
        const way = round(v);
        const rolled = Math.min(v.roll, v.length);
        const done = Math.floor(rolled / way + 1e-6);
        const part = Math.max(0, rolled / way - done);
        paintPieces(way);
        ribbon.visible = v.length > 0.002;
        ribbon.scale.set(Math.max(BOARD.unit * v.length, 0.001), BOARD.wide, 0.008);
        ribbon.position.set(BOARD.x + BOARD.unit * v.length / 2, BOARD.low + BOARD.wide / 2, 0.006);
        length.position.x = BOARD.x + BOARD.unit * v.length;
        lay(0, 0, done * way);
        lay(1, done * way, rolled);
        wholes.count = 0;
        for (let k = 1; k < LONGEST; k++) {
            if (v.length > k + 0.01) {
                box(wholes, [BOARD.x + BOARD.unit * k, BOARD.low + BOARD.wide / 2 + 0.008, 0.018],
                    [0.016, BOARD.wide + 0.03, 0.006]);
            }
        }
        // The small wheel stands on the ribbon's edge and turns as it must.
        const radius = way * BOARD.unit / (2 * Math.PI);
        roll.position.x = BOARD.x + BOARD.unit * rolled;
        wheel.position.y = edge.y + radius - CARRIAGE.grip;
        wheel.rotation.z = -2 * Math.PI * rolled / way;
        tyre.scale.set(radius, 1, radius);
        spoke.scale.set(radius * 0.25, radius * 1.7, 0.006);
        const atend = v.length - rolled < 1e-4;
        // What of the piece is still to come. With the ribbon full to its end there is none; a rest sticks out over the end.
        const left = atend && part < 1e-4 ? 0 : 1 - part;
        coming.visible = left > 1e-3;
        coming.scale.set(Math.max(BOARD.unit * way * left - 0.004, 0.001), CARRIAGE.high, 0.012);
        coming.position.set(BOARD.x + BOARD.unit * (rolled + way * left / 2), edge.y + CARRIAGE.lift + CARRIAGE.high / 2, edge.z);
        coming.material = colours[done % 2];
        count.set(done || null);
        lever.position.y = SLOT.y + SLOT.step * v.size;
        // A ribbon whose end is held between two marks has no name yet, and no answer: rounded they would not agree.
        const whole = Math.round(v.length * QUARTERS) / QUARTERS;
        const marked = Math.abs(v.length - whole) < 0.005;
        const sum = [{is: marked ? written(whole) : null, colour: ink.a}, '÷', {is: written(way), colour: ink.b}];
        // The answer comes with the ribbon's end, not before: 12, or 1 1/2 where the last piece is a part of one.
        return atend && marked && whole ? [...sum, '=', {is: written(whole / way), colour: ink.sum}] : sum;
    };

    let shown = '';
    let place = null;
    // The same list all the time, filled anew: the handle holds on to it.
    const rollrests = [];
    return {
        handles: [
            {param: 'across', object: across, kind: 'slide', axis: [1, 0, 0], from: PANE.left, to: PANE.left + PANE.side,
                clicks: (v) => RESTS.indexOf(named(v.across))},
            {param: 'up', object: up, kind: 'slide', axis: [0, 1, 0], from: PANE.sill - PANE.hang,
                to: PANE.sill - PANE.hang + PANE.side, clicks: (v) => RESTS.indexOf(named(v.up))},
            {param: 'roll', object: roll, kind: 'slide', axis: [1, 0, 0], from: BOARD.x, to: BOARD.x + long, rests: rollrests,
                clicks: (v) => Math.floor(Math.min(v.roll, v.length) / round(v) + 1e-6)},
            {param: 'length', object: length, kind: 'slide', axis: [1, 0, 0], from: BOARD.x, to: BOARD.x + long, sticky: 0.3,
                clicks: (v) => Math.round(v.length * 4)},
            {param: 'size', object: lever, kind: 'slide', axis: [0, 1, 0], from: SLOT.y, to: SLOT.y + 3 * SLOT.step, sticky: 0.3,
                clicks: (v) => Math.round(v.size)},
            {param: 'part', object: change, kind: 'turn', axis: [0, 0, 1], from: Math.PI - CHANGE.lean, to: Math.PI + CHANGE.lean,
                sticky: 0.3, clicks: (v) => Math.round(v.part)},
        ],

        /**
         * Show these values.
         *
         * @param {Object} v The values.
         * @param {number} seconds Since the last frame.
         * @param {boolean} still No motion wanted.
         */
        draw(v, seconds, still) {
            const now = PARAMS.map((p) => v[p.id]).join();
            const part = Math.round(v.part);
            if (now !== shown) {
                shown = now;
                rollrests.splice(0, rollrests.length, ...stops(v));
                const sums = [drawWindows(v), drawWheel(v)];
                say(sums[part]);
                paintSigns(part);
                change.rotation.z = Math.PI + CHANGE.lean * (2 * v.part - 1);
            }
            // The stage: one part goes down through the table, the other comes up.
            if (place !== part) {
                place = place === null || still || Math.abs(place - part) < 0.004 ? part : kit.ease(place, part, seconds, 5);
                [[windows, place], [bench, 1 - place]].forEach(([group, gone]) => {
                    group.visible = gone < 1;
                    group.position.y = gone < 1 ? BELOW * gone : AWAY;
                });
            }
        },

        /** Take the machine away. */
        dispose() {
            parent.remove(top);
            kit.free(top);
            own.forEach((thing) => thing.dispose());
        },
    };
};
