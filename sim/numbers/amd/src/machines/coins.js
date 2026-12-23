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
 * The coin shop's machine: decimals to turn by hand.
 *
 * Three big wheels, ones, tenths and hundredths, with ten notches each. They all turn one amount, so a full turn of the
 * tenths wheel is ten tenths, and in its last notch it takes the ones wheel along by one: that is what "carrying" is, and
 * backwards it is "borrowing". Over the wheels the amount lies as things: an open whole, a square of ten columns of ten
 * cells, fills cell by cell; ten cells grow together into a column, and ten columns into a whole, which leaves the square
 * and lies down with the other wholes. A bar from 0 to 10 grows with it, and a second bar over it holds what is to be
 * matched or compared: two pieces laid end to end. Nothing is asked and no answer is written: the bars are as long as each
 * other, or they are not.
 *
 * The open whole is also the machine's lens: on the bar a hundredth is less than 2 mm, so there nobody sees 5.13 from 5.15.
 * As soon as the last whole of the target is being filled, its end stands round the cells of the open whole.
 *
 * All amounts are whole numbers of hundredths, so nothing is ever 0.1 + 0.2.
 *
 * What stands still is drawn from a few boxes copied many times, and so are the pieces: the whole machine is some twenty
 * drawn pieces.
 *
 * @module     vrroomsim_numbers/machines/coins
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number} The most the machine holds (hundredths): ten wholes. */
const MOST = 1000;

/** @var {number} Notches in a full turn of a wheel. */
const NOTCHES = 10;

/** @var {number} The angle of a notch (radians). */
const NOTCH = Math.PI * 2 / NOTCHES;

/** The parameters, all in hundredths: the amount the wheels turn; where a job began; what is to be matched, in two pieces. */
export const PARAMS = [
    {id: 'amount', min: 0, max: MOST, step: 1, start: 0, scale: 0.01, decimals: 2},
    {id: 'start', min: 0, max: MOST, step: 1, start: 0, scale: 0.01, decimals: 2},
    {id: 'first', min: 0, max: MOST, step: 1, start: 0, scale: 0.01, decimals: 2},
    {id: 'second', min: 0, max: MOST, step: 1, start: 0, scale: 0.01, decimals: 2},
];

/** What it measures, in units: the amount, what was added since the start, both pieces together, what is missing to them. */
export const OUTPUTS = ['total', 'added', 'target', 'gap'];

/** @var {Object[]} The wheels from the left: what a notch is worth (hundredths), the colour of its pieces, of its figures. */
const WHEELS = Object.freeze([
    {id: 'ones', worth: 100, colour: 0xf6c95a, ink: '#7a4a12', sign: '#a8701c'},
    {id: 'tenths', worth: 10, colour: 0x8a5fd0, ink: '#ffffff', sign: '#7443c4'},
    {id: 'hundredths', worth: 1, colour: 0x4fb3e8, ink: '#ffffff', sign: '#1f86c4'},
]);

/**
 * An amount the machine can hold.
 *
 * @param {*} value Hundredths.
 * @returns {number} A whole number from 0 to MOST.
 */
const clean = (value) => Math.max(0, Math.min(MOST, Math.round(Number(value) || 0)));

/**
 * An amount as wholes, tenths and hundredths.
 *
 * @param {number} amount Hundredths.
 * @returns {number[]} [ones (0 to 10), tenths (0 to 9), hundredths (0 to 9)]
 */
export const digits = (amount) => {
    const a = clean(amount);
    return [Math.floor(a / 100), Math.floor(a / 10) % 10, a % 10];
};

/**
 * Which way a wheel goes to show an amount, from where it is: the nearest way to its figure. So a wheel goes along when the
 * one to its right passes its nine (6.99 and 0.01: all three move), and stands still when only a wheel to its left is turned.
 *
 * @param {number} now Where it is (notches, over many turns).
 * @param {number} figure The figure it is to show (0 to 9).
 * @returns {number} Where it goes (notches): a whole number, less than half a turn away
 */
export const nearest = (now, figure) => figure + NOTCHES * Math.round((now - figure) / NOTCHES);

/**
 * What can be read off the machine.
 *
 * @param {Object} v {amount, start, first, second} in hundredths
 * @returns {Object} {total, added, target, gap (below 0 when there is too much; 0 without a target)} in units
 */
export const measure = (v) => {
    const amount = clean(v.amount);
    const target = clean((Number(v.first) || 0) + (Number(v.second) || 0));
    return {total: amount / 100, added: (amount - clean(v.start)) / 100, target: target / 100,
        gap: target ? (target - amount) / 100 : 0};
};

/** @var {Object} The machine's measures (m): the wheels, the bars (length of ten wholes), the open whole, the wholes, the sign. */
const SIZE = Object.freeze({
    wheel: {radius: 0.19, width: 0.27, y: 0.82, z: 0.27, x: [-0.64, 0, 0.64], face: 0.46},
    bar: {length: 1.84, y: 1.12, high: 0.07, second: 1.26, z: 0.045},
    pane: {x: 0.6, y: 1.617, cell: 0.053},
    whole: {x: -0.86, y: 1.705, side: 0.2, gap: 0.025, row: 5},
    sign: {y: 2.09, wide: 0.86, high: 0.24, sum: 1.1},
});

/**
 * @var {Object} How it moves: notches a second the hundredths and the wheels follow, how fast the bar does (1/s), seconds a
 *     whole flies, a tenth, cells grow together.
 */
const PACE = Object.freeze({notch: 9, wheel: 14, bar: 9, flight: 1, tenth: 0.45, fuse: 0.18});

/** @var {Object} The strip that shows what was put in (m): its middle over the bar's top, how high, its figure's height. */
const STRIP = Object.freeze({y: 0.01, high: 0.016, figure: 0.052});

/** @var {string} The figures' type. */
const FONT = '"Trebuchet MS", "Hiragino Sans", "Noto Sans", sans-serif';

/**
 * A smooth step from 0 to 1.
 *
 * @param {number} t
 * @returns {number}
 */
const smooth = (t) => {
    const k = Math.max(0, Math.min(1, t));
    return k * k * (3 - 2 * k);
};

/**
 * A picture with figures on it.
 *
 * @param {Object} THREE three.js.
 * @param {number} width Pixels.
 * @param {number} height Pixels.
 * @returns {Object} {texture, paint(draw(context, width, height))}
 */
const board = (THREE, width, height) => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    return {
        texture: texture,
        paint(draw) {
            const c = canvas.getContext('2d');
            c.clearRect(0, 0, width, height);
            c.textAlign = 'center';
            c.textBaseline = 'middle';
            draw(c, width, height);
            texture.needsUpdate = true;
        },
    };
};

/**
 * Boxes of one material, drawn as one piece.
 *
 * @param {Object} THREE three.js.
 * @param {Object} box The box all are made of (1 m a side).
 * @param {Object} material
 * @param {number} most How many there can be.
 * @returns {Object} {mesh, put(index, middle, size, colour), show(count)}
 */
const boxes = (THREE, box, material, most) => {
    const mesh = new THREE.InstancedMesh(box, material, most);
    mesh.frustumCulled = false;
    mesh.count = 0;
    const at = new THREE.Object3D();
    return {
        mesh: mesh,
        put(index, middle, size, colour = null) {
            at.position.set(...middle);
            at.scale.set(...size);
            at.updateMatrix();
            mesh.setMatrixAt(index, at.matrix);
            if (colour) {
                mesh.setColorAt(index, colour);
            }
        },
        show(count) {
            mesh.count = count;
            mesh.instanceMatrix.needsUpdate = true;
            if (mesh.instanceColor) {
                mesh.instanceColor.needsUpdate = true;
            }
        },
    };
};

/**
 * What stands still: the chest the wheels lie in, striped like the stall, the back wall in its brass frame, the rail of the bars.
 *
 * @param {Object} THREE three.js.
 * @param {Object} kit The toolbox.
 * @param {Object} box A box, 1 m a side.
 * @returns {Object[]} Meshes
 */
const cabinet = (THREE, kit, box) => {
    const B = SIZE.bar;
    const P = SIZE.pane;
    const H = SIZE.whole;
    const S = SIZE.sign;
    const lots = [
        [kit.paint(0x2f66c4), [[2.06, 0.56, 0.5, 0, 0.32, 0.02], [S.wide + 0.06, S.high + 0.06, 0.05, P.x - 0.03, S.y, -0.015],
            ...[-0.96, -0.32, 0.32, 0.96].map((x) => [x * x > 0.5 ? 0.14 : 0.24, 0.3, 0.46, x, 0.74, 0.03])]],
        [kit.paint(0x27324a), [[2.12, 0.05, 0.56, 0, 0.025, 0.02]]],
        [kit.cream(), [...Array.from({length: 6}, (_, k) => [0.17, 0.46, 0.01, -0.85 + k * 0.34, 0.31, 0.272]),
            [2.02, 0.93, 0.05, 0, 1.44, -0.03], [2.02, 0.09, 0.07, 0, B.y - 0.085, 0.05]]],
        [kit.brass(), [[2.08, 0.03, 0.1, 0, 0.995, 0.06], [2.12, 0.045, 0.09, 0, 1.925, 0], [0.05, 1.36, 0.08, -1.035, 1.27, 0],
            [0.05, 1.36, 0.08, 1.035, 1.27, 0], [P.cell * 10 + 0.05, P.cell * 10 + 0.05, 0.02, P.x, P.y, 0]]],
        [kit.paint(0xd3c6a6), [[P.cell * 10 + 0.012, P.cell * 10 + 0.012, 0.012, P.x, P.y, 0.009],
            [B.length + 0.02, B.high + 0.014, 0.01, 0, B.y, 0], [B.length + 0.02, B.high + 0.014, 0.01, 0, B.second, 0],
            ...Array.from({length: 10}, (_, k) => [H.side + 0.014, H.side + 0.014, 0.01,
                H.x + (k % H.row) * (H.side + H.gap), H.y - Math.floor(k / H.row) * (H.side + H.gap + 0.03), 0])]],
    ];
    return lots.map(([material, list]) => {
        const lot = boxes(THREE, box, material, list.length);
        list.forEach(([w, h, d, x, y, z], k) => lot.put(k, [x, y, z], [w, h, d]));
        lot.show(list.length);
        return lot.mesh;
    });
};

/**
 * How much of the target lies in the open whole, while the amount fills it.
 *
 * @param {number} target Hundredths (0: none).
 * @param {number} amount Hundredths.
 * @returns {number} Cells, 1 to 100, or 0: no target, or it ends in another whole
 */
export const within = (target, amount) => {
    const rest = target - Math.floor(amount / 100 + 1e-9) * 100;
    return target > 0 && rest > 0 && rest <= 100 ? rest : 0;
};

/**
 * The outline of the first so many cells of the open whole (columns from the left, each from the bottom): straight pieces from
 * corner to corner.
 *
 * @param {number} count Cells, 1 to 100.
 * @returns {number[][]} [[x, y, to x, to y], ...] in cells from the lower left corner
 */
export const outline = (count) => {
    const columns = Math.floor(count / 10);
    const rest = count % 10;
    const wide = columns + (rest ? 1 : 0);
    const tall = columns ? 10 : rest;
    const pieces = [[0, 0, wide, 0], [0, 0, 0, tall], [wide, 0, wide, rest || tall]];
    if (columns) {
        pieces.push([0, 10, columns, 10]);
    }
    if (rest) {
        pieces.push([columns, rest, wide, rest]);
    }
    if (rest && columns) {
        pieces.push([columns, rest, columns, 10]);
    }
    return pieces;
};

/**
 * The figures round a wheel, one between every two bars: figure k faces the visitor when the wheel has turned k notches.
 *
 * @param {Object} THREE three.js.
 * @returns {Object} THREE.BufferGeometry, its picture ten figures side by side
 */
const ringOfFigures = (THREE) => {
    const W = SIZE.wheel;
    const [r, half] = [W.radius + 0.002, 0.052];
    const [points, normals, uvs, index] = [[], [], [], []];
    for (let k = 0; k < NOTCHES; k++) {
        const angle = W.face - k * NOTCH;
        const [out, up] = [[Math.sin(angle), Math.cos(angle)], [Math.cos(angle), -Math.sin(angle)]];
        [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([x, y]) => {
            points.push(x * half, out[0] * r + up[0] * y * half, out[1] * r + up[1] * y * half);
            normals.push(0, ...out);
            uvs.push((k + 0.5 + x * 0.4) / NOTCHES, (y + 1) / 2);
        });
        index.push(4 * k, 4 * k + 1, 4 * k + 2, 4 * k, 4 * k + 2, 4 * k + 3);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(index);
    return geometry;
};

/**
 * Build the machine: its middle on the ground at the origin, its front to +z.
 *
 * @param {Object} THREE three.js.
 * @param {Object} options {parent (THREE.Object3D), kit (the toolbox)}
 * @param {Object} options.parent Where it stands.
 * @param {Object} options.kit The toolbox.
 * @returns {Object} {handles, draw(v, seconds, still, hand), dispose()}
 */
export const create = (THREE, {parent, kit}) => {
    const top = new THREE.Group();
    top.name = 'vrroomsim-numbers-coins';
    parent.add(top);
    const kept = [];
    const keep = (item) => {
        kept.push(item);
        return item;
    };
    const box = keep(new THREE.BoxGeometry(1, 1, 1));
    top.add(...cabinet(THREE, kit, box));
    // Pieces take their colour each for themselves. A paint of the toolbox shines a little in its own colour; this one can only
    // shine white, which washes the pieces out, so it hardly shines, and their colours are that much stronger.
    const white = kit.paint(0xffffff, {glow: 0.02});
    const strong = (value) => new THREE.Color(value).multiplyScalar(1.22);
    const figured = (texture) => keep(new THREE.MeshStandardMaterial({map: texture, transparent: true, roughness: 0.6,
        polygonOffset: true, polygonOffsetFactor: -1}));

    // The wheels: a drum in its colour, ten red bars to push, ten figures.
    const W = SIZE.wheel;
    const drum = keep(new THREE.CylinderGeometry(W.radius, W.radius, W.width, 40).rotateZ(Math.PI / 2));
    const bar = keep(new THREE.CapsuleGeometry(0.015, W.width + 0.01, 4, 10).rotateZ(Math.PI / 2));
    const ring = keep(ringOfFigures(THREE));
    const red = strong(kit.RED);
    const lit = red.clone().lerp(new THREE.Color(0xffffff), 0.45);
    const wheels = WHEELS.map((wheel, i) => {
        const holder = new THREE.Group();
        holder.name = wheel.id;
        holder.position.set(W.x[i], W.y, W.z);
        top.add(holder);
        const turner = new THREE.Group();
        holder.add(turner);
        const bars = new THREE.InstancedMesh(bar, white, NOTCHES);
        const at = new THREE.Object3D();
        for (let k = 0; k < NOTCHES; k++) {
            const angle = W.face + (0.5 - k) * NOTCH;
            at.position.set(0, Math.sin(angle) * (W.radius + 0.008), Math.cos(angle) * (W.radius + 0.008));
            at.updateMatrix();
            bars.setMatrixAt(k, at.matrix);
            bars.setColorAt(k, red);
        }
        const figures = board(THREE, 1280, 128);
        keep(figures.texture);
        // The ones' wheel comes round to its 0 at ten: then ten is written there.
        const write = (nought) => figures.paint((c, w, h) => {
            c.fillStyle = wheel.ink;
            for (let k = 0; k < NOTCHES; k++) {
                const text = k ? String(k) : nought;
                c.font = 'bold ' + (text.length > 1 ? 84 : 108) + 'px ' + FONT;
                c.fillText(text, (k + 0.5) * w / NOTCHES, h / 2 + 7);
            }
        });
        write('0');
        turner.add(new THREE.Mesh(drum, kit.paint(wheel.colour)), bars, new THREE.Mesh(ring, figured(figures.texture)));
        return {worth: wheel.worth, holder: holder, turner: turner, bars: bars, glows: false, at: 0, write: write, nought: '0'};
    });

    // The window before the front figures: a brass frame across all three, plain between them, the point at
    // the figures' foot, close behind the ones.
    const pane = new THREE.Group();
    pane.position.set(0, W.y, W.z);
    pane.rotation.x = -W.face;
    const gaps = [[-0.32, 0.37], [0.32, 0.37], [-0.86, 0.12], [0.86, 0.12]];
    const plain = boxes(THREE, box, kit.paint(0xd3c6a6), gaps.length);
    gaps.forEach(([x, wide], k) => plain.put(k, [x, 0, W.radius + 0.02], [wide, 0.124, 0.012]));
    plain.show(gaps.length);
    const frame = boxes(THREE, box, kit.brass(), 4);
    [-1, 1].forEach((side, k) => {
        frame.put(k, [0, side * 0.067, W.radius + 0.035], [1.86, 0.013, 0.018]);
        frame.put(2 + k, [side * 0.924, 0, W.radius + 0.035], [0.013, 0.147, 0.018]);
    });
    frame.show(4);
    const point = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.019, 0.019, 0.02, 24).rotateX(Math.PI / 2)),
        kit.paint(0x27324a));
    point.position.set(-0.474, -0.036, W.radius + 0.03);
    point.name = 'point';
    pane.add(plain.mesh, frame.mesh, point);
    // One takes the wheel through it.
    [plain.mesh, frame.mesh, point].forEach((mesh) => {
        mesh.raycast = () => undefined;
    });
    top.add(pane);

    // The rail's figures, 0 to 10.
    const B = SIZE.bar;
    const left = -B.length / 2;
    const along = (amount) => left + amount / MOST * B.length;
    const scale = board(THREE, 2048, 88);
    keep(scale.texture);
    scale.paint((c, w, h) => {
        const long = w * B.length / 2;
        const from = (w - long) / 2;
        c.fillStyle = '#27324a';
        for (let k = 0; k <= 100; k++) {
            const whole = k % 10 === 0;
            c.fillRect(from + long * k / 100 - (whole ? 2 : 1), 0, whole ? 4 : 2, whole ? 24 : 10);
        }
        c.font = 'bold 56px ' + FONT;
        for (let k = 0; k <= 10; k++) {
            c.fillText(String(k), from + long * k / 10, h - 30);
        }
    });
    const ruler = new THREE.Mesh(keep(new THREE.PlaneGeometry(2, 0.086)), figured(scale.texture));
    ruler.position.set(0, B.y - 0.084, 0.0865);
    top.add(ruler);

    // Everything that lies in the bars.
    const lying = boxes(THREE, box, white, 32);
    const colours = {pieces: WHEELS.map((wheel) => strong(wheel.colour)), dark: new THREE.Color(0x27324a),
        first: strong(kit.A), second: strong(kit.B), brass: strong(0xd8a53a),
        pale: new THREE.Color(kit.A).lerp(new THREE.Color(0xffffff), 0.72)};
    top.add(lying.mesh);

    // The open whole: the squares drawn on it, what is to be matched behind, and its cells.
    const P = SIZE.pane;
    const half = P.cell * 5;
    const lines = board(THREE, 512, 512);
    keep(lines.texture);
    lines.paint((c, w) => {
        c.strokeStyle = 'rgba(60, 50, 30, .4)';
        c.lineWidth = 2;
        for (let k = 0; k <= 10; k++) {
            c.beginPath();
            c.moveTo(k * w / 10, 0);
            c.lineTo(k * w / 10, w);
            c.moveTo(0, k * w / 10);
            c.lineTo(w, k * w / 10);
            c.stroke();
        }
    });
    const square = keep(new THREE.PlaneGeometry(1, 1));
    const lined = keep(new THREE.MeshBasicMaterial({map: lines.texture, transparent: true}));
    const grids = boxes(THREE, square, lined, 11);
    const cells = boxes(THREE, box, white, 220);
    const plates = boxes(THREE, box, kit.paint(WHEELS[0].colour), 10);
    top.add(cells.mesh, plates.mesh, grids.mesh);

    // The sign: the amount in figures, each in the colour of its wheel.
    const S = SIZE.sign;
    const sign = board(THREE, 860, 240);
    keep(sign.texture);
    const face = new THREE.Mesh(keep(new THREE.PlaneGeometry(S.wide, S.high)),
        keep(new THREE.MeshBasicMaterial({map: sign.texture})));
    face.position.set(P.x - 0.03, S.y, 0.0125);
    top.add(face);
    let written = '';
    const write = (amount) => {
        const [o, t, h] = digits(amount).map(String);
        if (written === o + t + h) {
            return;
        }
        written = o + t + h;
        sign.paint((c, w, high) => {
            c.fillStyle = '#fffaf0';
            c.fillRect(0, 0, w, high);
            c.font = 'bold 200px ' + FONT;
            const parts = [[o, WHEELS[0].sign], ['.', '#27324a'], [t, WHEELS[1].sign], [h, WHEELS[2].sign]];
            const wide = parts.map(([text]) => c.measureText(text).width);
            let x = (w - wide.reduce((sum, one) => sum + one, 0)) / 2;
            parts.forEach(([text, ink], k) => {
                c.fillStyle = ink;
                c.fillText(text, x + wide[k] / 2, high / 2 + 12);
                x += wide[k];
            });
        });
    };

    // What was put in since the start, in figures: by the strip, and as a sum beside the sign.
    const put = kit.figure({height: STRIP.figure, plate: '#f58a24', colour: '#33271c'});
    top.add(put);
    const sums = board(THREE, 1100, 240);
    keep(sums.texture);
    const sumframe = boxes(THREE, box, kit.paint(0x2f66c4), 1);
    sumframe.put(0, [-0.44, S.y, -0.015], [S.sum + 0.06, S.high + 0.06, 0.05]);
    const sumface = new THREE.Mesh(keep(new THREE.PlaneGeometry(S.sum, S.high)), keep(new THREE.MeshBasicMaterial({
        map: sums.texture})));
    sumface.position.set(-0.44, S.y, 0.0125);
    top.add(sumframe.mesh, sumface);
    sumface.name = 'sum';
    let summed = null;
    const tell = (start, amount) => {
        const key = start ? start + '|' + amount : '';
        if (key === summed) {
            return;
        }
        summed = key;
        sumframe.show(start ? 1 : 0);
        sumface.visible = start > 0;
        const added = amount - start;
        const sign = added < 0 ? '\u2212' : '+';
        const figure = (Math.abs(added) / 100).toFixed(2);
        put.set(start && added ? sign + ' ' + figure : null);
        // It begins where the strip does, clear of the rail's end.
        put.position.set(Math.min(along(Math.min(start, amount)) + 0.08, B.length / 2 - 0.08),
            B.y + B.high / 2 + 0.02 + STRIP.figure / 2, 0.075);
        sums.paint((c, w, high) => {
            c.fillStyle = '#fffaf0';
            c.fillRect(0, 0, w, high);
            c.font = 'bold 170px ' + FONT;
            const parts = [[(start / 100).toFixed(2), '#27324a'], [' ' + sign + ' ', '#27324a'],
                [figure, added < 0 ? '#27324a' : '#c8600a'], [' =', '#27324a']];
            const wide = parts.map(([text]) => c.measureText(text).width);
            let x = (w - wide.reduce((sum, one) => sum + one, 0)) / 2;
            parts.forEach(([text, shade], k) => {
                c.fillStyle = shade;
                c.fillText(text, x + wide[k] / 2, high / 2 + 12);
                x += wide[k];
            });
        });
    };

    // What lies there now. What a wheel brings comes from it in one piece, a whole or a tenth, and is counted at once; only
    // hundredths, less than a tenth of them, come one by one.
    let shown = null;
    let known = 0;
    const flights = new Map();
    const tenths = new Map();
    const fused = new Array(10).fill(1);
    const long = [0, 0, 0];
    const colour = new THREE.Color();
    const over = (i) => [W.x[i], W.y + W.radius, 0.2];

    /**
     * Send wholes on their way when their number changes: out of the open whole when it filled up (or back into it, to be
     * broken up), else up from their wheel (or down to it).
     *
     * @param {number} before Hundredths before.
     * @param {number} now Hundredths now.
     * @param {boolean} filled Whether the open whole filled up or is broken up.
     * @returns {boolean} Whether their number changed.
     */
    const send = (before, now, filled) => {
        const [from, to] = [before, now].map((one) => Math.floor(one / 100 + 1e-9));
        for (let k = Math.min(from, to); k < Math.max(from, to); k++) {
            flights.set(k, {t: 0, comes: to > from, from: filled ? [P.x, P.y, 0.05] : over(0),
                size: filled ? half * 2 / SIZE.whole.side : 0.4});
        }
        return from !== to;
    };

    /**
     * The amount has changed: its wholes and tenths come (or go) each in one piece.
     *
     * @param {number} amount Hundredths.
     */
    const bring = (amount) => {
        const change = amount - known;
        known = amount;
        const wholes = Math.trunc(change / 100) * 100;
        const rest = Math.trunc((change - wholes) / 10) * 10;
        const held = (value) => Math.max(0, Math.min(MOST, value));
        const before = held(shown + wholes);
        send(shown, before, false);
        shown = held(before + rest);
        if (!rest) {
            return;
        }
        const [from, to] = [before, shown].map((one) => Math.floor(one % 100 / 10 + 1e-9));
        if (!send(before, shown, true)) {
            for (let k = Math.min(from, to); k < Math.max(from, to); k++) {
                tenths.set(k, {t: 0, comes: to > from});
            }
        }
        fused.fill(1, 0, to);
    };

    /**
     * The last hundredths come one by one; the bar grows (or shrinks) to its length, each kind of piece by itself.
     *
     * @param {number} seconds Since the last time.
     */
    const follow = (seconds) => {
        const before = shown;
        const away = Math.abs(known - shown);
        const go = PACE.notch * seconds * Math.max(1, away / 3);
        shown = away <= go ? known : shown + Math.sign(known - shown) * go;
        send(before, shown, true);
        [Math.floor(known / 100) * 100, Math.floor(known / 10) % 10 * 10, known % 10].forEach((goal, i) => {
            const next = long[i] + (goal - long[i]) * (1 - Math.exp(-PACE.bar * seconds));
            long[i] = Math.abs(goal - next) < 0.2 ? goal : next;
        });
    };

    /**
     * Lay the wholes: at their places, or on their way.
     *
     * @param {number} count How many there are.
     * @param {number} seconds Since the last time.
     */
    const layWholes = (count, seconds) => {
        const H = SIZE.whole;
        grids.put(0, [P.x, P.y, 0.0165], [half * 2, half * 2, 1]);
        let n = 0;
        for (let k = 0; k < 10; k++) {
            const home = [H.x + (k % H.row) * (H.side + H.gap), H.y - Math.floor(k / H.row) * (H.side + H.gap + 0.03), 0.025];
            const flight = flights.get(k);
            let [at, size] = [home, H.side];
            if (flight) {
                flight.t += seconds / PACE.flight;
                const go = smooth(flight.comes ? flight.t : 1 - flight.t);
                at = home.map((v, axis) => flight.from[axis] + (v - flight.from[axis]) * go);
                at[2] += Math.sin(go * Math.PI) * 0.14;
                size *= flight.size + (1 - flight.size) * go;
            }
            if (k < count || (flight && flight.t < 1)) {
                plates.put(n, at, [size, size, 0.04]);
                grids.put(n + 1, [at[0], at[1], at[2] + 0.0212], [size, size, 1]);
                n++;
            }
            if (flight && flight.t >= 1) {
                flights.delete(k);
            }
        }
        plates.show(n);
        grids.show(n + 1);
    };

    /**
     * Fill the open whole: ten cells grow together into a column; a tenth that comes from its wheel is a column already, and its
     * place is kept free for it.
     *
     * @param {number} rest Hundredths in it (0 to 100, also between two).
     * @param {number} target How many of its cells belong to what is to be matched: they show behind.
     * @param {number} seconds Since the last time.
     */
    const fill = (rest, target, seconds) => {
        const middle = (k, z) => [P.x - half + (Math.floor(k / 10) + 0.5) * P.cell, P.y - half + (k % 10 + 0.5) * P.cell, z];
        let n = 0;
        for (let k = 0; k < target; k++) {
            cells.put(n++, middle(k, 0.0165), [P.cell * 0.96, P.cell * 0.96, 0.004], colours.pale);
        }
        for (let column = 0; column < 10; column++) {
            fused[column] = rest >= (column + 1) * 10 - 1e-6 ? Math.min(1, fused[column] + seconds / PACE.fuse) : 0;
        }
        for (const [column, flight] of tenths) {
            flight.t += seconds / PACE.tenth;
            const go = smooth(flight.comes ? flight.t : 1 - flight.t);
            const home = [P.x - half + (column + 0.5) * P.cell, P.y, 0.036];
            if (flight.t >= 1) {
                tenths.delete(column);
            } else {
                const at = home.map((v, axis) => over(1)[axis] + (v - over(1)[axis]) * go);
                const size = 0.5 + 0.5 * go;
                cells.put(n++, [at[0], at[1], at[2] + Math.sin(go * Math.PI) * 0.1], [P.cell * 0.94 * size, P.cell * 10 * size,
                    0.036], colours.pieces[1]);
            }
        }
        for (let k = 0; k < Math.min(100, Math.ceil(rest - 1e-6)); k++) {
            const flight = tenths.get(Math.floor(k / 10));
            if (flight && flight.comes) {
                continue;
            }
            const together = smooth(fused[Math.floor(k / 10)]);
            const grown = Math.min(1, rest - k);
            cells.put(n++, middle(k, 0.036), [P.cell * (0.8 + 0.14 * together) * grown, P.cell * (0.8 + 0.2 * together) * grown,
                0.036], colour.copy(colours.pieces[2]).lerp(colours.pieces[1], together));
        }
        cells.show(n);
    };

    /**
     * Lay the bars: the amount in its pieces, what is to be matched over it, a thin line that begins where that ends, a pin at
     * the start; and round the cells of the open whole, where the target ends in it (within()). A hundredth is less than 2 mm
     * long, so nothing stands before the end of the amount: marks and pin end where they belong, the line stays over the bar.
     *
     * @param {Object} v {start, first, target, within}, clean
     */
    const layBars = (v) => {
        const ones = long[0];
        const upto = ones + long[1];
        let n = 0;
        const piece = (from, to, y, ink) => {
            if (to - from > 1e-3) {
                lying.put(n++, [along((from + to) / 2), y, 0.03], [(to - from) / MOST * B.length, B.high, 0.05], ink);
            }
        };
        piece(0, ones, B.y, colours.pieces[0]);
        piece(ones, upto, B.y, colours.pieces[1]);
        piece(upto, upto + long[2], B.y, colours.pieces[2]);
        piece(0, v.first, B.second, colours.first);
        piece(v.first, v.target, B.second, colours.second);
        for (let k = 100; k <= ones + 1e-6; k += 100) {
            lying.put(n++, [along(k) - 0.002, B.y, 0.031], [0.004, B.high * 1.02, 0.053], colours.dark);
        }
        if (v.target) {
            const [low, high] = [B.y + B.high / 2, B.second + B.high / 2 + 0.01];
            lying.put(n++, [along(v.target) + 0.001, (low + high) / 2, 0.06], [0.002, high - low, 0.012], colours.dark);
        }
        if (v.start) {
            lying.put(n++, [along(v.start) - 0.006, B.y, 0.035], [0.012, B.high + 0.04, 0.066], colours.brass);
        }
        // What was put in since the start (or taken away): a strip right over the bar, under the piece it is to be as long as.
        const added = ones + long[1] + long[2] - v.start;
        if (v.start && Math.abs(added) > 1e-3) {
            lying.put(n++, [along(v.start + added / 2), B.y + B.high / 2 + STRIP.y, 0.062],
                [Math.abs(added) / MOST * B.length, STRIP.high, 0.02], added > 0 ? colours.second : colours.dark);
        }
        (v.within ? outline(v.within) : []).forEach(([x, y, tox, toy]) => {
            lying.put(n++, [P.x - half + (x + tox) / 2 * P.cell, P.y - half + (y + toy) / 2 * P.cell, 0.06],
                [(tox - x) * P.cell + 0.011, (toy - y) * P.cell + 0.011, 0.012], colours.dark);
        });
        lying.show(n);
    };

    return {
        /** Each wheel turns the one amount by its worth a notch, without end; its front goes up for more. */
        handles: wheels.map((wheel) => ({param: 'amount', object: wheel.holder, kind: 'turn', rim: true, axis: [-1, 0, 0],
            step: wheel.worth, travel: NOTCH})),

        /**
         * Show these values.
         *
         * @param {Object} v {amount, start, first, second} in hundredths
         * @param {number} seconds Since the last frame.
         * @param {boolean} still No motion: everything at its place at once.
         * @param {Object} hand {held, over (a handle's object or null), drag (part of a notch the hand is on)}
         */
        draw(v, seconds = 0, still = false, hand = {}) {
            const amount = clean(v.amount);
            const first = clean(v.first);
            const target = clean(first + clean(v.second));
            const dt = Math.max(0, Math.min(0.1, Number(seconds) || 0));
            if (still || shown === null) {
                shown = amount;
                known = amount;
                flights.clear();
                tenths.clear();
                fused.fill(1);
                [long[0], long[1], long[2]] = [Math.floor(amount / 100) * 100, Math.floor(amount / 10) % 10 * 10, amount % 10];
            } else {
                bring(amount);
                follow(dt);
            }
            const figures = digits(amount);
            const nought = amount === MOST ? '10' : '0';
            if (nought !== wheels[0].nought) {
                wheels[0].nought = nought;
                wheels[0].write(nought);
            }
            wheels.forEach((wheel, i) => {
                const held = hand.held === wheel.holder;
                const drag = held ? Math.max(-0.5, Math.min(0.5, Number(hand.drag) || 0)) : 0;
                const goal = nearest(wheel.at, figures[i]) + drag;
                const most = still ? Infinity : Math.max(PACE.wheel, Math.abs(goal - wheel.at) * PACE.wheel) * dt;
                wheel.at += Math.max(-most, Math.min(most, goal - wheel.at));
                wheel.turner.rotation.x = -wheel.at * NOTCH;
                const glows = held || (!hand.held && hand.over === wheel.holder);
                if (glows !== wheel.glows) {
                    wheel.glows = glows;
                    for (let k = 0; k < NOTCHES; k++) {
                        wheel.bars.setColorAt(k, glows ? lit : red);
                    }
                    wheel.bars.instanceColor.needsUpdate = true;
                }
            });
            const count = Math.min(10, Math.floor(shown / 100 + 1e-9));
            layWholes(count, dt);
            const rest = within(target, shown);
            fill(shown - count * 100, rest, dt);
            layBars({start: clean(v.start), first: first, target: target, within: rest});
            write(amount);
            tell(clean(v.start), amount);
        },

        /** Release everything. */
        dispose() {
            parent.remove(top);
            top.traverse((o) => o.isInstancedMesh && o.dispose());
            kept.forEach((item) => item.dispose());
            kit.free(top);
        },
    };
};
