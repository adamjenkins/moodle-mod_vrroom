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
 * Fraction wheels: two pizzas whose slices one pulls open by their edge, and a third that lays both slices side by side or
 * takes the second out of the first.
 *
 * Amounts are counted in 24ths, which every cut divides. One ring cuts all three pizzas alike: an amount keeps its size
 * when the cut changes, only its name does (1/4, 2/8, 3/12). Where an edge meets no cut it glows; when all edges meet one,
 * the pieces can be counted and the answer has a name.
 *
 * @module     vrroomsim_numbers/machines/pizza
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number} The parts a whole is counted in. */
export const WHOLE = 24;

/** @var {number[]} The cuts the ring offers, in its order. */
export const CUTS = [2, 3, 4, 6, 8, 12];

/** The parameters: how everything is cut, both amounts (of a whole pizza), add (0) or take away (1). */
export const PARAMS = [
    {id: 'cut', min: 0, max: 5, step: 1, start: 2},
    {id: 'first', min: 0, max: 1, step: 1 / WHOLE, start: 0.25},
    {id: 'second', min: 0, max: 1, step: 1 / WHOLE, start: 0},
    {id: 'take', min: 0, max: 1, step: 1, start: 0},
];

/** What the machine measures. */
export const OUTPUTS = ['first', 'second', 'cut', 'sum', 'fits'];

/**
 * The machine's state in whole 24ths.
 *
 * @param {Object} v The values.
 * @returns {Object} {n (pieces of the whole), a, b, total, enough (nothing is taken that is not there), edges (24ths), fits}
 */
export const state = (v) => {
    const n = CUTS[Math.max(0, Math.min(CUTS.length - 1, Math.round(v.cut)))];
    const [a, b] = [v.first, v.second].map((x) => Math.round(x * WHOLE));
    const take = v.take >= 0.5;
    const enough = !take || a >= b;
    const total = Math.max(0, take ? a - b : a + b);
    const edges = [a, total];
    return {n, a, b, take, total, enough, edges, fits: enough && [a, b].every((x) => x % (WHOLE / n) === 0)};
};

/**
 * The numbers a set of values gives.
 *
 * @param {Object} v The values.
 * @returns {Object} first, second and sum of a whole pizza; cut: the pieces of a whole; fits: 1 when both amounts are whole pieces
 */
export const measure = (v) => {
    const s = state(v);
    const round = (x) => Math.round(x / WHOLE * 1000) / 1000;
    return {first: round(s.a), second: round(s.b), cut: s.n, sum: round(s.total), fits: s.fits ? 1 : 0};
};

/**
 * What stands on a figure: the amount counted in pieces of the cut, or null where it is no whole number of them.
 *
 * @param {number} parts The amount in 24ths.
 * @param {number} n The pieces of the whole.
 * @returns {Object|null} {num, den}
 */
export const counted = (parts, n) => (parts % (WHOLE / n) ? null : {num: parts / (WHOLE / n), den: n});

/** @var {number} A pizza's radius and thickness (m). */
const RADIUS = 0.25;
const THICK = 0.035;

/** @var {Object} The middles of the three pizzas, and the height of the sum over them. */
const AT = {a: [-0.82, 1.08], b: [-0.07, 1.08], c: [0.68, 1.08]};
const FIGURES = 1.8;

/**
 * A whole pizza in 24 equal parts, one after the other clockwise from the top: the first k can be drawn alone, in one drawn
 * piece.
 *
 * @param {Object} THREE three.js.
 * @param {number} radius (m)
 * @param {string} topping 'tomato' or 'olive'
 * @returns {Object} A geometry with userData.part, the number of indices of one 24th.
 */
const pizzaGeometry = (THREE, radius, topping) => {
    const position = [];
    const colour = [];
    const normal = [];
    const index = [];
    const shade = (hex) => new THREE.Color(hex);
    const [cheese, brown, crust, dark, red, black, pale] = ['#ffd268', '#f3a93c', '#d9913f', '#a86426', '#d8402c', '#3c3a56',
        '#e8d9a0'].map(shade);
    const at = (r, turn, z, c, n) => {
        position.push(r * Math.sin(turn), r * Math.cos(turn), z);
        colour.push(c.r, c.g, c.b);
        normal.push(...n);
        return position.length / 3 - 1;
    };
    const quad = (p, q, r, s) => index.push(p, r, q, p, s, r);
    // From the middle to the crust's back: radius, height, colour; between two of them a band.
    const bands = [[0, 0.8, cheese], [0.8, 0.8, cheese], [0.84, 0.78, brown], [0.88, 1.25, crust], [0.95, 1.4, crust],
        [1, 0.9, dark], [1, 0, dark]];
    const STEPS = 3;
    let part = 0;
    for (let k = 0; k < WHOLE; k++) {
        const from = 2 * Math.PI * k / WHOLE;
        for (let j = 0; j < STEPS; j++) {
            const t0 = from + 2 * Math.PI / WHOLE * j / STEPS;
            const t1 = from + 2 * Math.PI / WHOLE * (j + 1) / STEPS;
            for (let b = 0; b + 1 < bands.length; b++) {
                const [r0, h0, c0] = bands[b];
                const [r1, h1, c1] = bands[b + 1];
                const out = Math.atan2((h0 - h1) * THICK, (r1 - r0) * radius || 1e-6);
                const n = (t) => [Math.sin(out) * Math.sin(t), Math.sin(out) * Math.cos(t), Math.cos(out)];
                quad(at(r0 * radius, t0, h0 * THICK, c0, n(t0)), at(r1 * radius, t0, h1 * THICK, c1, n(t0)),
                    at(r1 * radius, t1, h1 * THICK, c1, n(t1)), at(r0 * radius, t1, h0 * THICK, c0, n(t1)));
            }
        }
        // One topping a part, well inside it: no cut goes through one.
        const mid = from + Math.PI / WHOLE;
        const [r, size] = k % 2 ? [0.42, 0.036] : [0.68, 0.062];
        const [cx, cy] = [r * radius * Math.sin(mid), r * radius * Math.cos(mid)];
        const disc = (big, z, c) => {
            const first = position.length / 3;
            position.push(cx, cy, z);
            colour.push(c.r, c.g, c.b);
            normal.push(0, 0, 1);
            for (let j = 0; j <= 10; j++) {
                const t = 2 * Math.PI * j / 10;
                position.push(cx + big * radius * Math.cos(t), cy + big * radius * Math.sin(t), z);
                colour.push(c.r, c.g, c.b);
                normal.push(0, 0, 1);
                if (j) {
                    index.push(first, first + j, first + j + 1);
                }
            }
        };
        disc(size, THICK * 0.8 + 0.003, topping === 'olive' ? black : red);
        disc(size * 0.45, THICK * 0.8 + 0.005, topping === 'olive' ? pale : shade('#f06a4a'));
        part = part || index.length;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
    geometry.setIndex(index);
    geometry.userData.part = part;
    return geometry;
};

/**
 * Build the machine.
 *
 * @param {Object} THREE three.js.
 * @param {Object} world
 * @param {Object} world.parent The machine's frame.
 * @param {Object} world.kit The toolbox.
 * @returns {Object} {handles, draw(v, seconds, still), dispose()}
 */
export const create = (THREE, {parent, kit}) => {
    const top = new THREE.Group();
    parent.add(top);
    const css = (colour) => '#' + new THREE.Color(colour).getHexString();
    const put = (object, x, y, z, into = top) => {
        object.position.set(x, y, z);
        into.add(object);
        return object;
    };
    // Everything that stands still: the boxes of one paint are one drawn piece.
    const boxes = (material, list) => {
        const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, list.length);
        list.forEach(([w, h, d, x, y, z], k) => mesh.setMatrixAt(k, new THREE.Matrix4().makeScale(w, h, d).setPosition(x, y, z)));
        mesh.frustumCulled = false;
        top.add(mesh);
    };
    // A painted bench with a back board, as a fair has them.
    boxes(kit.paint(0xe9c98a), [[2.16, 0.46, 0.3, 0, 0.23, -0.12]]);
    boxes(kit.wood(), [[2.2, 0.07, 0.42, 0, 0.5, -0.08]]);
    boxes(kit.paint(0x256a70), [[2.16, 1.52, 0.04, 0, 1.29, -0.16]]);
    boxes(kit.brass(), [[0.07, 2.08, 0.07, -1.07, 1.04, -0.14], [0.07, 2.08, 0.07, 1.07, 1.04, -0.14],
        [2.2, 0.07, 0.09, 0, 2.08, -0.14]]);

    // Pizzas: whole ones as geometry, of which the first k parts are drawn.
    const whole = {tomato: pizzaGeometry(THREE, RADIUS, 'tomato'), olive: pizzaGeometry(THREE, RADIUS, 'olive')};
    const skin = kit.paint(0xffffff, {vertex: true, rough: 0.75});
    const ghost = kit.paint(0xfff8e8, {ghost: 0.4});
    const portion = (into, topping, z, material = skin) => {
        const geometry = whole[topping].clone();
        const mesh = put(new THREE.Mesh(geometry, material), 0, 0, z, into);
        const part = whole[topping].userData.part;
        return (from, parts) => {
            mesh.visible = parts > 0;
            mesh.rotation.z = -2 * Math.PI * from / WHOLE;
            geometry.setDrawRange(0, Math.round(parts) * part);
        };
    };

    // The plates, and the cuts on them: one thin bar a piece, on all three alike.
    const ids = Object.keys(AT);
    const plates = {};
    const dish = new THREE.CylinderGeometry(RADIUS + 0.035, RADIUS + 0.035, 0.03, 48).rotateX(Math.PI / 2);
    const dishes = new THREE.InstancedMesh(dish, kit.cream(), ids.length);
    ids.forEach((id, k) => {
        plates[id] = put(new THREE.Group(), AT[id][0], AT[id][1], 0);
        dishes.setMatrixAt(k, new THREE.Matrix4().setPosition(AT[id][0], AT[id][1], -0.06));
    });
    dishes.frustumCulled = false;
    top.add(dishes);
    const bars = new THREE.InstancedMesh(new THREE.BoxGeometry(0.008, RADIUS + 0.02, 0.006), kit.paint(0x4a2a17),
        ids.length * CUTS[CUTS.length - 1]);
    bars.frustumCulled = false;
    top.add(bars);
    const spin = new THREE.Matrix4();
    const out = new THREE.Matrix4().makeTranslation(0, (RADIUS + 0.02) / 2, 0);
    const cutAll = (n) => {
        bars.count = ids.length * n;
        ids.forEach((id, i) => {
            for (let k = 0; k < n; k++) {
                spin.makeRotationZ(-2 * Math.PI * k / n).setPosition(AT[id][0], AT[id][1], THICK * 1.4 - 0.012).multiply(out);
                bars.setMatrixAt(i * n + k, spin);
            }
        });
        bars.instanceMatrix.needsUpdate = true;
    };
    const open = {a: portion(plates.a, 'tomato', -0.03), b: portion(plates.b, 'olive', -0.03)};
    const third = {a: portion(plates.c, 'tomato', -0.03), b: portion(plates.c, 'olive', -0.03),
        over: portion(plates.c, 'olive', 0.025), gone: portion(plates.c, 'olive', -0.028, ghost)};

    // The slices' edges: an arm from the middle with a red knob outside the crust, to pull the slice open.
    const handles = [];
    const arm = (id, param) => {
        const hub = put(new THREE.Group(), AT[id][0], AT[id][1], 0);
        put(kit.box(0.02, RADIUS, 0.014, kit.brass()), 0, RADIUS / 2, 0.036, hub);
        const grip = put(kit.grip('ball', {radius: 0.08}), 0, RADIUS + 0.045, 0.06, hub);
        hub.userData.light = grip.userData.light;
        hub.userData.hold = [0, RADIUS + 0.045, 0.14];
        handles.push({param, object: hub, kind: 'turn', axis: [0, 0, 1], from: 0, to: -2 * Math.PI, sticky: 0.3});
        return hub;
    };
    const arms = {first: arm('a', 'first'), second: arm('b', 'second')};

    // The ring round the answer: its number at the top is how many pieces everything is cut in.
    const ring = put(new THREE.Group(), AT.c[0], AT.c[1], 0);
    ring.userData.light = put(kit.grip('ring', {radius: RADIUS + 0.115}), 0, 0, -0.05, ring).userData.light;
    ring.userData.hold = [0, -(RADIUS + 0.115), 0.0];
    const sixth = 2 * Math.PI / CUTS.length;
    // Its numbers, all on one sheet before the ring: clockwise cuts finer.
    const SIDE = 2 * (RADIUS + 0.19);
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [1024, 1024];
    const pen = canvas.getContext('2d');
    CUTS.forEach((n, k) => {
        pen.setTransform(1, 0, 0, 1, 512, 512);
        pen.rotate(-k * sixth);
        pen.translate(0, -(RADIUS + 0.115) / SIDE * 1024);
        pen.beginPath();
        pen.arc(0, 0, 62, 0, 2 * Math.PI);
        pen.fillStyle = css(kit.PART[n]);
        pen.fill();
        pen.lineWidth = 9;
        pen.strokeStyle = '#33271c';
        pen.stroke();
        pen.fillStyle = '#33271c';
        pen.textAlign = 'center';
        pen.textBaseline = 'middle';
        pen.font = `800 ${n > 9 ? 72 : 88}px "Trebuchet MS", "Segoe UI", system-ui, sans-serif`;
        pen.fillText(String(n), 0, 5);
    });
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    const sheet = new THREE.MeshBasicMaterial({map, transparent: true, alphaTest: 0.05});
    put(new THREE.Mesh(new THREE.PlaneGeometry(SIDE, SIDE), sheet), 0, 0, 0.12, ring);
    handles.push({param: 'cut', object: ring, kind: 'turn', axis: [0, 0, 1], from: 0, to: -5 * sixth, sticky: 0.25});
    const pointer = put(new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.06, 4), kit.brass()), AT.c[0],
        AT.c[1] + RADIUS + 0.23, 0.02);
    pointer.rotation.x = Math.PI;

    // Plus or minus: a block one tips over, and the equals sign.
    const sign = put(new THREE.Group(), (AT.a[0] + AT.b[0]) / 2, 0.42, 0.17);
    sign.userData.light = put(kit.grip('lever', {length: 0.22, width: 0.15}), 0, 0, 0, sign).userData.light;
    sign.userData.hold = [0, 0.22, 0.05];
    handles.push({param: 'take', object: sign, kind: 'turn', axis: [0, 0, 1], from: 0.6, to: -0.6});
    // The sum in figures, each over its pizza, counted in pieces of the cut.
    const figure = (id, height) => put(kit.figure({height}), AT[id][0], FIGURES, 0.02);
    const figures = {a: figure('a', 0.3), b: figure('b', 0.3), c: figure('c', 0.34)};
    const symbol = put(kit.figure({height: 0.15}), (AT.a[0] + AT.b[0]) / 2, FIGURES, 0.02);
    const equals = put(kit.figure({height: 0.15}), (AT.b[0] + AT.c[0]) / 2, FIGURES, 0.02);
    equals.set('=');
    // The lever's two ends.
    [[-0.21, '+'], [0.21, '−']].forEach(([x, mark]) => put(kit.figure({height: 0.15}), sign.position.x + x, 0.43, 0.15).set(mark));

    // An edge between two cuts glows; so does the rim when everything can be counted.
    const wrong = kit.paint(0xff2a1a, {glow: 1});
    const miss = (id) => {
        const hand = put(new THREE.Group(), AT[id][0], AT[id][1], 0);
        put(kit.box(0.016, RADIUS, 0.012, wrong), 0, RADIUS / 2, THICK * 1.4, hand);
        return hand;
    };
    const misses = {a: miss('a'), b: miss('b'), c: miss('c'), d: miss('c')};
    const glow = put(new THREE.Mesh(new THREE.TorusGeometry(RADIUS + 0.02, 0.012, 8, 64), kit.paint(0x8dff6a, {glow: 1})),
        AT.c[0], AT.c[1], 0);

    let cutNow = null;
    const draw = (v) => {
        const s = state(v);
        const unit = WHOLE / s.n;
        if (cutNow !== s.n) {
            cutNow = s.n;
            cutAll(s.n);
        }
        ring.rotation.z = -v.cut * sixth;
        arms.first.rotation.z = -2 * Math.PI * v.first;
        arms.second.rotation.z = -2 * Math.PI * v.second;
        sign.rotation.z = 0.6 - 1.2 * v.take;
        symbol.set(s.take ? '−' : '+');
        open.a(0, s.a);
        open.b(0, s.b);
        // The answer: side by side, or the second taken off the end of the first (what is gone stays as a pale trace).
        third.a(0, s.take ? s.total : s.a);
        third.b(s.a, s.take ? 0 : Math.min(s.b, WHOLE - s.a));
        third.over(0, s.take ? 0 : Math.max(0, s.total - WHOLE));
        third.gone(s.total, s.take ? s.a - s.total : 0);
        const off = (hand, parts) => {
            hand.visible = parts % unit !== 0;
            hand.rotation.z = -2 * Math.PI * parts / WHOLE;
        };
        off(misses.a, s.a);
        off(misses.b, s.b);
        off(misses.c, s.a);
        off(misses.d, s.total);
        glow.visible = s.fits && s.a > 0 && s.b > 0;
        const name = (parts) => counted(parts, s.n) || kit.fraction(parts / WHOLE);
        figures.a.set(s.a ? name(s.a) : 0);
        figures.b.set(s.b ? name(s.b) : 0);
        const together = s.total ? counted(s.total, s.n) : 0;
        figures.c.set(s.fits ? together : '?');
    };
    draw(Object.fromEntries(PARAMS.map((p) => [p.id, p.start])));
    return {handles, draw, dispose() {
        parent.remove(top);
        kit.free(top);
        map.dispose();
        sheet.dispose();
        Object.values(whole).forEach((g) => g.dispose());
    }};
};
