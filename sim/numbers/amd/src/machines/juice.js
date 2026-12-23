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
 * The mixer: red cups and yellow cups one pulls out to both sides, a wheel that sets the same row out two, three and four
 * times, and a glass ball whose one half is the sample and whose other half is one's own mixture.
 *
 * What a ratio is can be seen in two ways at once: the ball's colour depends only on red to yellow, so it stays the same
 * when every row is set out again, and the line between both halves is gone only at exactly the same ratio; and the rows
 * show why: each of them is the same row.
 *
 * @module     vrroomsim_numbers/machines/juice
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number[]} The sample's red and yellow cups. */
export const SAMPLE = [2, 3];

/** The parameters: red and yellow cups in one row, and how many such rows. */
export const PARAMS = [
    {id: 'red', min: 0, max: 5, step: 1, start: 1},
    {id: 'yellow', min: 0, max: 7, step: 1, start: 4},
    {id: 'size', min: 1, max: 4, step: 1, start: 1},
];

/** What the machine measures. */
export const OUTPUTS = ['red', 'yellow', 'all', 'ratio', 'same'];

/**
 * The numbers a set of values gives.
 *
 * @param {Object} v The values.
 * @returns {Object} red, yellow and all: the cups of every row together; ratio: red of all (0 with no cup); same: 1 when the
 *     mixture has the sample's colour
 */
export const measure = (v) => {
    const [r, y, size] = [v.red, v.yellow, v.size].map((x) => Math.round(x));
    const all = (r + y) * size;
    return {red: r * size, yellow: y * size, all, ratio: all ? Math.round(r / (r + y) * 1000) / 1000 : 0,
        same: all && r * SAMPLE[1] === y * SAMPLE[0] ? 1 : 0};
};

/**
 * The colour of a mixture: from yellow over orange to red.
 *
 * @param {number} share Red of all, 0 to 1.
 * @returns {number[]} Red, green and blue as a screen has them, 0 to 1.
 */
export const colourOf = (share) => {
    // Steps between which a neighbour is told from the sample at a glance.
    const stops = [[0, [1, 0.86, 0.16]], [0.3, [1, 0.73, 0.14]], [0.37, [1, 0.62, 0.12]], [0.4, [1, 0.5, 0.1]],
        [0.42, [0.97, 0.41, 0.1]], [0.55, [0.93, 0.28, 0.12]], [1, [0.78, 0.07, 0.2]]];
    const at = Math.max(0, Math.min(1, share));
    const k = Math.max(1, stops.findIndex(([x]) => at <= x));
    const [[x0, c0], [x1, c1]] = [stops[k - 1], stops[k]];
    return c0.map((c, i) => c + (c1[i] - c) * (at - x0) / (x1 - x0));
};

/** @var {number} The way from cup to cup (m), the middle between both kinds, and where the lowest row stands. */
const PITCH = 0.136;
const MIDDLE = -0.32;
const LOW = 0.74;

/** @var {number} How much higher and further back each row stands (m). */
const RISE = 0.2;
const BACK = 0.1;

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
    // The stand: a bench, a back board, and a step for each row.
    const rows = PARAMS[2].max;
    const stepOf = (k) => [LOW + k * RISE, 0.16 - k * BACK];
    const steps = Array.from({length: rows}, (_, k) => stepOf(k));
    boxes(kit.paint(0xe9c98a), [[2.16, 0.6, 0.5, 0, 0.3, 0.05]]);
    boxes(kit.paint(0x256a70), [[2.16, 1.5, 0.04, 0, 1.4, -0.3]]);
    boxes(kit.brass(), [[0.07, 2.18, 0.07, -1.07, 1.09, -0.29], [0.07, 2.18, 0.07, 1.07, 1.09, -0.29],
        [2.2, 0.07, 0.09, 0, 2.18, -0.29],
        ...steps.map(([y, z]) => [0.012, RISE - 0.03, 0.012, MIDDLE, y + (RISE - 0.03) / 2, z + 0.03])]);
    boxes(kit.wood(), steps.map(([y, z]) => [1.7, 0.03, 0.13, MIDDLE + 0.13, y - 0.015, z]));

    // Cups: glass, and juice in them; every cup of a kind is one drawn piece. Those of rows not set out are pale traces.
    const [most, wide] = [PARAMS[0].max, PARAMS[1].max];
    const cup = new THREE.CylinderGeometry(0.058, 0.044, 0.15, 20);
    const juice = new THREE.CylinderGeometry(0.053, 0.041, 0.118, 20);
    const set = (geometry, material, count) => {
        const mesh = new THREE.InstancedMesh(geometry, material, count);
        mesh.frustumCulled = false;
        top.add(mesh);
        return mesh;
    };
    const kinds = {
        red: {n: most, side: -1, juice: set(juice, kit.paint(0xc7123a, {rough: 0.25}), most * rows),
            glass: set(cup, kit.glass(), most * rows)},
        yellow: {n: wide, side: 1, juice: set(juice, kit.paint(0xffd81f, {rough: 0.25}), wide * rows),
            glass: set(cup, kit.glass(), wide * rows)},
    };
    const matrix = new THREE.Matrix4();
    const size = new THREE.Vector3();
    const place = new THREE.Vector3();
    const straight = new THREE.Quaternion();
    // A cup comes with the hand: the one at the end grows out of the step as the grip passes it.
    const pour = (kind, amount, count) => {
        let k = 0;
        for (let row = 0; row < rows; row++) {
            const [y, z] = stepOf(row);
            const there = Math.max(0, Math.min(1, count - row));
            for (let i = 0; i < kind.n; i++) {
                const full = Math.max(0, Math.min(1, amount - i)) * there;
                const x = MIDDLE + kind.side * (i + 0.5 + 0.12) * PITCH;
                size.setScalar(Math.max(1e-4, full));
                matrix.compose(place.set(x, y + 0.075 * full, z + 0.005), straight, size);
                kind.glass.setMatrixAt(k, matrix);
                matrix.compose(place.set(x, y + 0.064 * full, z + 0.005), straight, size);
                kind.juice.setMatrixAt(k, matrix);
                k++;
            }
        }
        kind.glass.instanceMatrix.needsUpdate = true;
        kind.juice.instanceMatrix.needsUpdate = true;
    };

    // The grips run on a rail before the lowest row: outwards is more.
    const rail = put(kit.cylinder(0.014, 1.84, kit.brass()), MIDDLE + 0.12, LOW - 0.075, 0.33);
    rail.rotation.z = Math.PI / 2;
    const handles = [];
    const slide = (param, side, max, colour) => {
        const grip = put(kit.grip('ball', {radius: 0.085}), 0, LOW - 0.075, 0.32);
        // A band in the colour of the cups it brings.
        const band = put(kit.cylinder(0.05, 0.06, kit.paint(colour, {rough: 0.3})), side * 0.115, 0, 0.01, grip);
        band.rotation.z = Math.PI / 2;
        const from = MIDDLE + side * 0.1;
        handles.push({param, object: grip, kind: 'slide', axis: [1, 0, 0], from, to: from + side * max * PITCH, sticky: 0.3});
        return (value) => {
            grip.position.x = from + side * value * PITCH;
        };
    };
    const slides = {red: slide('red', -1, most, 0xc7123a), yellow: slide('yellow', 1, wide, 0xffd81f)};

    // The wheel that sets the row out again, with its number before it.
    const wheel = put(new THREE.Group(), 0.88, 1.03, 0.04);
    wheel.userData.light = put(kit.grip('knob', {radius: 0.15}), 0, 0, 0, wheel).userData.light;
    wheel.userData.hold = [0, -0.15, 0.06];
    handles.push({param: 'size', object: wheel, kind: 'turn', axis: [0, 0, 1], from: 0, to: -1.5 * Math.PI, sticky: 0.3});
    const times = put(kit.figure({height: 0.17}), 0.88, 1.36, 0.0);

    // The ball: the sample above, like a lid with a brass knob; below it one's own, into which both pipes lead. (Side by side
    // the halves looked like a red side and a yellow side.)
    const [bx, by, bz, radius] = [MIDDLE, 1.86, -0.04, 0.21];
    const paintOf = (share) => new THREE.Color().setRGB(...colourOf(share), THREE.SRGBColorSpace);
    const half = (colour, from) => {
        const material = new THREE.MeshStandardMaterial({color: colour, roughness: 0.22, side: THREE.DoubleSide});
        const shape = new THREE.SphereGeometry(radius, 40, 14, 0, 2 * Math.PI, from, Math.PI / 2);
        const mesh = put(new THREE.Mesh(shape, material), bx, by, bz);
        return {mesh, material};
    };
    const sample = half(paintOf(SAMPLE[0] / (SAMPLE[0] + SAMPLE[1])), 0);
    put(new THREE.Mesh(new THREE.SphereGeometry(0.03, 16, 12), kit.brass()), bx, by + radius + 0.015, bz);
    const mine = half(new THREE.Color(0xf4f8f8), Math.PI / 2);
    // The line between both halves: gone only when the ratio is exactly the sample's, not when the colour nearly is.
    const seam = put(new THREE.Mesh(new THREE.TorusGeometry(radius, 0.007, 8, 64), kit.paint(0x33271c)), bx, by, bz);
    seam.rotation.x = Math.PI / 2;
    const collar = put(new THREE.Mesh(new THREE.TorusGeometry(radius * 0.42, 0.022, 10, 32), kit.brass()), bx,
        by - radius * 0.93, bz);
    collar.rotation.x = Math.PI / 2;
    // Two pipes, from behind the first red and the first yellow cup of every row up into one's own half of the ball.
    [[-1, 0xc7123a], [1, 0xffd81f]].forEach(([side, colour]) => {
        const x = side * 0.62 * PITCH;
        put(kit.tube([[x, 0.62, -0.24], [x, 1.1, -0.24], [x, 1.5, -0.24], [x * 0.7, by - radius + 0.02, bz]], 0.022,
            kit.paint(colour, {rough: 0.3})), bx, 0, 0);
    });

    // Figures: the row on the bench's front, where the hands are; all rows together above.
    const row = put(kit.figure({height: 0.2}), MIDDLE, 0.42, 0.33);
    const total = put(kit.figure({height: 0.2}), 0.24, 1.94, 0);
    const sum = put(kit.figure({height: 0.15}), 0.72, 1.94, 0);

    const target = new THREE.Color();
    const empty = new THREE.Color(0xf4f8f8);
    let poured = '';
    const draw = (v, seconds = 0, still = false) => {
        const m = measure(v);
        const [r, y] = [Math.round(v.red), Math.round(v.yellow)];
        // The cups go to the screen only when one of them has changed.
        const key = [v.red, v.yellow, v.size].join('|');
        if (key !== poured) {
            poured = key;
            pour(kinds.red, v.red, v.size);
            pour(kinds.yellow, v.yellow, v.size);
        }
        slides.red(v.red);
        slides.yellow(v.yellow);
        wheel.rotation.z = -1.5 * Math.PI * (v.size - 1) / (rows - 1);
        target.copy(m.all ? paintOf(m.ratio) : empty);
        mine.material.color.lerp(target, still || !seconds ? 1 : 1 - Math.exp(-7 * seconds));
        seam.visible = !m.same;
        row.set(`${r} : ${y}`);
        times.set(`× ${Math.round(v.size)}`);
        // One row alone is not said twice.
        total.set(v.size >= 1.5 ? `${m.red} : ${m.yellow}` : null);
        sum.set(m.all);
    };
    draw(Object.fromEntries(PARAMS.map((p) => [p.id, p.start])));
    return {handles, draw, dispose() {
        parent.remove(top);
        kit.free(top);
        [sample, mine].forEach((h) => h.material.dispose());
    }};
};
