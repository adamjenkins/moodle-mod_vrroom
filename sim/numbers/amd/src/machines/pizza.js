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

/** @var {number[]} A slice comes to rest only where some cut of the ring can meet it. */
const SLICES = Array.from({length: WHOLE + 1}, (_, k) => k).filter((k) => CUTS.some((n) => k % (WHOLE / n) === 0))
    .map((k) => k / WHOLE);

/**
 * Where its parameters come to rest, those that rest elsewhere than at their steps: the handles, and a number that is typed.
 *
 * @returns {Object} {parameter's id: number[]}
 */
export const rests = () => ({first: SLICES, second: SLICES});

/** What the machine measures. */
export const OUTPUTS = ['first', 'second', 'cut', 'sum', 'missing', 'fits'];

/**
 * The machine's state in whole 24ths.
 *
 * @param {Object} v The values.
 * @returns {Object} {n (pieces of the whole), a, b, total, owed (taken without being there),
 *     enough (nothing is owed), fits}
 */
export const state = (v) => {
    const n = CUTS[Math.max(0, Math.min(CUTS.length - 1, Math.round(v.cut)))];
    const [a, b] = [v.first, v.second].map((x) => Math.round(x * WHOLE));
    const take = v.take >= 0.5;
    const enough = !take || a >= b;
    const total = Math.max(0, take ? a - b : a + b);
    return {n, a, b, take, total, owed: enough ? 0 : b - a, enough, fits: enough && [a, b].every((x) => x % (WHOLE / n) === 0)};
};

/**
 * The numbers a set of values gives.
 *
 * @param {Object} v The values.
 * @returns {Object} first, second and sum of a whole pizza (sum '?': its pieces cannot be counted, as the machine shows it);
 *     missing: what is taken without being there; cut: the pieces of a whole; fits: 1 when both amounts are whole pieces
 */
export const measure = (v) => {
    const s = state(v);
    const round = (x) => Math.round(x / WHOLE * 1000) / 1000;
    return {first: round(s.a), second: round(s.b), cut: s.n, sum: s.fits ? round(s.total) : '?', missing: round(s.owed),
        fits: s.fits ? 1 : 0};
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
const RADIUS = 0.23;
const THICK = 0.035;

/** @var {Object} The middles of the three pizzas, and the height of the sum over them. */
const AT = {a: [-0.88, 1.08], b: [-0.06, 1.08], c: [0.72, 1.08]};
const FIGURES = 1.8;

/** @var {number} How large every pizza is drawn when the answer needs two of them in its ring: equal pieces stay equally large. */
const SMALL = 0.56;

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
    const portion = (into, topping, z) => {
        const geometry = whole[topping].clone();
        const mesh = put(new THREE.Mesh(geometry, skin), 0, 0, z, into);
        const part = whole[topping].userData.part;
        return (from, parts) => {
            mesh.visible = parts > 0;
            mesh.rotation.z = -2 * Math.PI * from / WHOLE;
            geometry.setDrawRange(0, Math.round(parts) * part);
        };
    };

    // The plates, and the cuts on them: one thin bar a piece, on all alike. More than one pizza needs a second plate: then
    // the answer's plate makes room, and both stand side by side in the ring.
    const plates = {};
    Object.keys(AT).concat('d').forEach((id) => {
        plates[id] = put(new THREE.Group(), ...(AT[id] || AT.c), 0);
    });
    const dish = new THREE.CylinderGeometry(RADIUS + 0.035, RADIUS + 0.035, 0.03, 48).rotateX(Math.PI / 2);
    const dishes = new THREE.InstancedMesh(dish, kit.cream(), 4);
    const bars = new THREE.InstancedMesh(new THREE.BoxGeometry(0.008, RADIUS + 0.02, 0.006), kit.paint(0x4a2a17), 4 * 12);
    [dishes, bars].forEach((mesh) => {
        mesh.frustumCulled = false;
        top.add(mesh);
    });
    const spin = new THREE.Matrix4();
    const place = new THREE.Matrix4();
    const out = new THREE.Matrix4().makeTranslation(0, (RADIUS + 0.02) / 2, THICK * 1.4 - 0.012);
    const lay = (n, two) => {
        [['c', -1], ['d', 1]].forEach(([id, side]) => {
            plates[id].position.x = AT.c[0] + (two ? side * SMALL * (RADIUS + 0.04) : 0);
        });
        Object.values(plates).forEach((plate) => plate.scale.setScalar(two ? SMALL : 1));
        const there = two ? ['a', 'b', 'c', 'd'] : ['a', 'b', 'c'];
        there.forEach((id, i) => {
            plates[id].updateMatrix();
            dishes.setMatrixAt(i, place.copy(plates[id].matrix).multiply(spin.makeTranslation(0, 0, -0.06)));
            for (let k = 0; k < n; k++) {
                bars.setMatrixAt(i * n + k, place.copy(plates[id].matrix).multiply(spin.makeRotationZ(-2 * Math.PI * k / n))
                    .multiply(out));
            }
        });
        dishes.count = there.length;
        bars.count = there.length * n;
        dishes.instanceMatrix.needsUpdate = true;
        bars.instanceMatrix.needsUpdate = true;
    };
    // Once every edge meets a cut, the pieces of the answer stand apart: gaps in the plate's colour, to count them by; the
    // finer the cut, the narrower, so that enough of each piece is left.
    const gaps = new THREE.InstancedMesh(new THREE.BoxGeometry(1, RADIUS + 0.008, 0.006), kit.cream(), 2 * 13);
    gaps.name = 'gaps';
    gaps.frustumCulled = false;
    top.add(gaps);
    let parted = '';
    const part = (n, pieces) => {
        const key = `${n}/${pieces}`;
        gaps.visible = pieces > 0;
        if (key === parted || !gaps.visible) {
            return;
        }
        parted = key;
        let count = 0;
        [['c', Math.min(n, pieces)], ['d', Math.max(0, pieces - n)]].forEach(([id, here]) => {
            // A whole pizza's last side is its first.
            const sides = here > 0 ? Math.min(n, here + 1) : 0;
            for (let k = 0; k < sides; k++) {
                gaps.setMatrixAt(count++, place.copy(plates[id].matrix).multiply(spin.makeRotationZ(-2 * Math.PI * k / n))
                    .multiply(spin.makeScale(Math.min(0.02, 0.12 / n), 1, 1)
                        .setPosition(0, (RADIUS + 0.008) / 2, THICK * 1.4 - 0.008)));
            }
        });
        gaps.count = count;
        gaps.instanceMatrix.needsUpdate = true;
    };
    const open = {a: portion(plates.a, 'tomato', -0.03), b: portion(plates.b, 'olive', -0.03)};
    const third = {a: portion(plates.c, 'tomato', -0.03), b: portion(plates.c, 'olive', -0.03),
        over: portion(plates.d, 'olive', -0.03)};
    // What is taken away is gone: a dashed rim on the bare plate shows where it lay, and nothing there can be counted.
    const rim = new THREE.RingGeometry(RADIUS * 0.9, RADIUS, WHOLE * 6, 1, Math.PI / 2);
    // Two dashes a 24th, each two of its six steps long, with one step free after it.
    rim.setIndex(Array.from(rim.index.array).filter((_, i) => Math.floor(i / 6) % 3 < 2));
    rim.userData.part = rim.index.count / WHOLE;
    const taken = put(new THREE.Mesh(rim, kit.paint(0x8a5a2b)), 0, 0, -0.03, plates.c);
    taken.name = 'taken';
    const gone = (from, parts) => {
        taken.visible = parts > 0;
        taken.rotation.z = -2 * Math.PI * (from + parts) / WHOLE;
        rim.setDrawRange(0, parts * rim.userData.part);
    };
    // What is taken without being there: an empty red place, as large as what is missing.
    const lack = put(kit.slice(RADIUS, 0.02, kit.paint(0xff2a1a, {ghost: 0.45})), 0, 0, -0.04, plates.c);

    // The slices' edges: an arm from the middle with a red knob outside the crust, to pull the slice open.
    const handles = [];
    const arm = (id, param) => {
        const hub = put(new THREE.Group(), AT[id][0], AT[id][1], 0);
        put(kit.box(0.02, RADIUS, 0.014, kit.brass()), 0, RADIUS / 2, 0.036, hub);
        const grip = put(kit.grip('ball', {radius: 0.09}), 0, RADIUS + 0.045, 0.06, hub);
        hub.userData.light = grip.userData.light;
        hub.userData.hold = [0, RADIUS + 0.045, 0.14];
        handles.push({param, object: hub, kind: 'turn', axis: [0, 0, 1], from: 0, to: -2 * Math.PI, sticky: 0.3, rests: SLICES});
        return hub;
    };
    const arms = {first: arm('a', 'first'), second: arm('b', 'second')};

    // The ring round the answer: its number at the top is how many pieces everything is cut in.
    const ring = put(new THREE.Group(), AT.c[0], AT.c[1], 0);
    ring.userData.light = put(kit.grip('ring', {radius: RADIUS + 0.115}), 0, 0, -0.05, ring).userData.light;
    ring.userData.hold = [0, -(RADIUS + 0.115), 0.0];
    const sixth = 2 * Math.PI / CUTS.length;
    // Its numbers, one drawn piece of six squares before the ring, each of which stays upright as the ring turns (a 6 on its
    // head would be a 9). Clockwise cuts finer.
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [CUTS.length * 256, 256];
    const pen = canvas.getContext('2d');
    CUTS.forEach((n, k) => {
        pen.beginPath();
        pen.arc(k * 256 + 128, 128, 108, 0, 2 * Math.PI);
        pen.fillStyle = css(kit.PART[n]);
        pen.fill();
        pen.lineWidth = 16;
        pen.strokeStyle = '#33271c';
        pen.stroke();
        pen.fillStyle = '#33271c';
        pen.textAlign = 'center';
        pen.textBaseline = 'middle';
        pen.font = `800 ${n > 9 ? 126 : 154}px "Trebuchet MS", "Segoe UI", system-ui, sans-serif`;
        pen.fillText(String(n), k * 256 + 128, 136);
    });
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    const sheet = new THREE.MeshBasicMaterial({map, transparent: true, alphaTest: 0.05});
    const squares = new THREE.BufferGeometry();
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    squares.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(CUTS.length * 12), 3));
    squares.setAttribute('uv', new THREE.Float32BufferAttribute(CUTS.flatMap((_, k) =>
        corners.flatMap(([x, y]) => [(k + (x + 1) / 2) / CUTS.length, (y + 1) / 2])), 2));
    squares.setIndex(CUTS.flatMap((_, k) => [0, 1, 2, 0, 2, 3].map((c) => 4 * k + c)));
    const numbers = put(new THREE.Mesh(squares, sheet), 0, 0, 0.12, ring);
    numbers.name = 'ring-numbers';
    numbers.frustumCulled = false;
    const upright = (turn) => {
        const [c, d] = [Math.cos(turn), Math.sin(turn)];
        CUTS.forEach((_, k) => corners.forEach(([x, y], i) => squares.attributes.position.setXYZ(4 * k + i,
            -(RADIUS + 0.115) * Math.sin(k * sixth) + 0.062 * (x * c + y * d),
            (RADIUS + 0.115) * Math.cos(k * sixth) + 0.062 * (y * c - x * d), 0)));
        squares.attributes.position.needsUpdate = true;
        squares.computeBoundingSphere();
    };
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
    const figures = {a: figure('a', 0.3), b: figure('b', 0.3), c: figure('c', 0.3)};
    const symbol = put(kit.figure({height: 0.15}), (AT.a[0] + AT.b[0]) / 2, FIGURES, 0.02);
    const equals = put(kit.figure({height: 0.15}), 0.23, FIGURES, 0.02);
    equals.set('=');
    // A whole and more has a second name: 4/4 = 1, 5/4 = 1 1/4.
    const again = put(kit.figure({height: 0.11}), 0.665, FIGURES, 0.02);
    const mixed = put(kit.figure({height: 0.22}), 0.875, FIGURES, 0.02);
    // The lever's two ends.
    [[-0.21, '+'], [0.21, '−']].forEach(([x, mark]) => put(kit.figure({height: 0.15}), sign.position.x + x, 0.43, 0.15).set(mark));

    // An edge between two cuts glows. No light says that everything fits: it is not yet the sum that was asked for.
    const wrong = kit.paint(0xff2a1a, {glow: 1});
    const miss = (id) => {
        const hand = put(new THREE.Group(), 0, 0, 0, plates[id]);
        put(kit.box(0.016, RADIUS, 0.012, wrong), 0, RADIUS / 2, THICK * 1.4, hand);
        return hand;
    };
    const misses = {a: miss('a'), b: miss('b'), c: miss('c'), end: miss('c'), d: miss('d')};

    let laid = null;
    let turned = null;
    const draw = (v) => {
        const s = state(v);
        const unit = WHOLE / s.n;
        const two = s.total > WHOLE;
        if (laid !== `${s.n}/${two}`) {
            laid = `${s.n}/${two}`;
            lay(s.n, two);
        }
        if (turned !== v.cut) {
            turned = v.cut;
            ring.rotation.z = -v.cut * sixth;
            upright(ring.rotation.z);
        }
        arms.first.rotation.z = -2 * Math.PI * v.first;
        arms.second.rotation.z = -2 * Math.PI * v.second;
        sign.rotation.z = 0.6 - 1.2 * v.take;
        symbol.set(s.take ? '−' : '+');
        open.a(0, s.a);
        open.b(0, s.b);
        // The answer: side by side, or the second taken off the end of the first (its place stays empty).
        third.a(0, s.take ? s.total : s.a);
        third.b(s.a, s.take ? 0 : Math.min(s.b, WHOLE - s.a));
        third.over(0, two ? s.total - WHOLE : 0);
        gone(s.total, s.take ? s.a - s.total : 0);
        lack.set(s.a / WHOLE, (s.a + s.owed) / WHOLE);
        const off = (hand, parts, there = true) => {
            hand.visible = there && parts % unit !== 0;
            hand.rotation.z = -2 * Math.PI * parts / WHOLE;
        };
        off(misses.a, s.a);
        off(misses.b, s.b);
        off(misses.c, s.a);
        off(misses.end, s.total, !two);
        off(misses.d, s.total, two);
        part(s.n, s.fits ? s.total / unit : 0);
        const name = (parts) => counted(parts, s.n) || kit.fraction(parts / WHOLE) || '?';
        figures.a.set(s.a ? name(s.a) : 0);
        figures.b.set(s.b ? name(s.b) : 0);
        const together = s.total ? counted(s.total, s.n) : 0;
        figures.c.set(s.fits ? together : '?');
        const more = s.fits && s.total >= WHOLE;
        const rest = (s.total % WHOLE) / unit;
        // The sum stands over its pizza, and moves aside for its second name.
        figures.c.position.x = more ? 0.47 : AT.c[0];
        again.set(more ? '=' : null);
        const ones = Math.floor(s.total / WHOLE);
        mixed.set(more ? (rest && {whole: ones, num: rest, den: s.n}) || ones : null);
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
