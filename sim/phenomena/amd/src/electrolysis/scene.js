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
 * The picture of the electrolysis of water: a Hofmann apparatus, what happens at both metals close up, and the drifting ions.
 *
 * @module     vrroomsim_phenomena/electrolysis/scene
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {join} from 'vrroomsim_phenomena/kit';
import {BEAKER, BUBBLE, BUBBLES, CROSS, IONS, VESSEL} from 'vrroomsim_phenomena/electrolysis/model';

/** The apparatus is three times life size: metres for a real centimetre. */
const CM = 0.03;

/** The outer tubes: how far from the middle, their bore and outside (radius, m); the foot of the solution. */
const ASIDE = 0.2;
const [BORE, GLASS] = [VESSEL.bore * CM, 0.033];
const FOOT = 0.41;

/**
 * The height in the room of one in the apparatus.
 *
 * @param {number} high cm above the foot of the solution
 * @returns {number} m
 */
const up = (high) => FOOT + high * CM;
const TOP = up(VESSEL.top);
const JOINT = up(CROSS.r);

/** The cup on the middle tube: its floor and inner radius; the beaker: its place, inner radius. */
const [CUP, WIDE] = [up(VESSEL.cup), VESSEL.wide * CM];
const CATCH = {x: 0.62, r: BEAKER * CM};

/** The clip on the hose: where, and how flat it presses the hose. */
const CLIP = {x: 0.36, y: 0.366, z: -0.05, length: 0.08, flat: 0.2};

/** The close-ups: how far from the middle, metres for an ångström, the metal's surface, height and width of the window. */
const NEAR = {x: 0.67, scale: 0.025, metal: 0.715, high: 0.5, wide: 0.54};

/** How much one sees of the bubble in them. */
const CLEAR = 0.28;

/** The window on the ions: half its width, its foot and height; how far before them their signs are. */
const VIEW = {half: 0.34, foot: 0.05, high: 0.2, before: 0.015};

/** From one electron in the wire to the next (m). */
const APART = 0.06;

/** The solution without indicator, neutral, at the cathode, at the anode. */
const SOLUTION = [0xcfe6f2, 0x4fa85a, 0x2f62c8, 0xe9c832];
const PAINT = {oxygen: 0xd63c30, hydrogen: 0xf4f6f8, electron: 0x52e3cb, sodium: 0xa678de, sulfur: 0xe2bd2c, metal: 0xc3c9d1,
    back: 0x26303a, dark: 0x1b222a, bubble: 0xd5e6f2, minus: 0x8fc7ff, plus: 0xff7a66};

const part = (x) => x - Math.floor(x);

/**
 * How far down in a tube a gas reaches.
 *
 * @param {number} volume cm³
 * @returns {number} m
 */
const down = (volume) => volume / (Math.PI * VESSEL.bore ** 2) * CM;

export const create = (THREE, {parent, kit}) => {
    const {shape} = kit;
    const nodes = Object.fromEntries(['tubes', 'reservoir', 'taps', 'clip', 'cathode', 'anode', 'supply', 'wires', 'solution',
        'beaker', 'hydrogen', 'oxygen', 'atcathode', 'atanode', 'sodium', 'sulfate'].map((id) => {
        const made = new THREE.Group();
        parent.add(made);
        return [id, made];
    }));
    const glass = kit.paint(0xdcebf5, {clear: 0.24});
    const white = kit.paint(0xe8edf2);
    const metal = kit.paint(PAINT.metal, {metal: 0.5, rough: 0.35});
    const bright = kit.paint(0xe9edf2, {metal: 0.35, rough: 0.3});
    const back = kit.paint(PAINT.back);
    const lying = [0, 0, Math.PI / 2];
    const pipe = (x, from, to) => shape.pipe(BORE, GLASS, to - from, [x, (from + to) / 2, 0], null, 28);
    const plain = (node, mesh) => {
        mesh.userData.plain = true;
        node.add(mesh);
        return mesh;
    };

    // The glass: three upright tubes joined near their feet, the outer ones closed by taps, marks for each 10 cm³.
    nodes.tubes.add(kit.piece([pipe(-ASIDE, FOOT, TOP), pipe(ASIDE, FOOT, TOP), pipe(0, FOOT, CUP),
        shape.rod(GLASS, 0.004, [0, FOOT - 0.002, 0], null, {sides: 28}),
        ...[-1, 1].flatMap((side) => [shape.rod(0.024, ASIDE - 2 * GLASS, [side * ASIDE / 2, JOINT, 0], lying, {sides: 20}),
            shape.pipe(0.005, GLASS, 0.006, [side * ASIDE, TOP + 0.003, 0], null, 28),
            shape.pipe(0.005, 0.012, 0.09, [side * ASIDE, TOP + 0.05, 0], null, 16)])], glass));
    nodes.tubes.add(kit.piece([-1, 1].flatMap((side) => Array.from({length: 11}, (_, i) =>
        shape.box(i % 2 ? 0.014 : 0.026, 0.0025, 0.002, [side * ASIDE, TOP - down(i * 5), GLASS + 0.001]))), white));
    [-1, 1].forEach((side) => [20, 40].forEach((value) => {
        const text = kit.plate(`${value} cm³`);
        if (text) {
            text.scale.multiplyScalar(0.55);
            text.position.set(side * (ASIDE - 0.085), TOP - down(value), 0.02);
            nodes.tubes.add(text);
        }
    }));
    nodes.reservoir.add(kit.mesh(shape.lathe([[BORE, CUP - 0.02], [WIDE, CUP], [WIDE, CUP + 0.21], [WIDE + 0.004, CUP + 0.21],
        [WIDE + 0.004, CUP - 0.004], [GLASS, CUP - 0.026]], null, null, {sharp: true}), glass));
    const taps = [-1, 1].map((side) => {
        const tap = kit.mesh(shape.rod(0.007, 0.075, null, lying, {sides: 14}), white);
        tap.position.set(side * ASIDE, TOP + 0.045, 0);
        nodes.taps.add(tap);
        return tap;
    });

    // A sign as a body: minus, plus, or two minus (as one writes it: 2−).
    const strokes = (id, size, at = [0, 0, 0]) => {
        const box = (w, h, x = 0, y = 0) => shape.box(w * size, h * size, size * 0.1, [at[0] + x * size, at[1] + y * size, at[2]]);
        return {minus: () => [box(1, 0.28)], plus: () => [box(1, 0.28), box(0.28, 0.36, 0, 0.32), box(0.28, 0.36, 0, -0.32)],
            two: () => [...[0.5, 0, -0.5].map((y) => box(0.62, 0.17, -0.42, y)), box(0.17, 0.33, -0.195, 0.25),
                box(0.17, 0.33, -0.645, -0.25), box(0.62, 0.19, 0.42, 0)]}[id]();
    };
    const sign = (id, size, at) => kit.piece(strokes(id, size, at), kit.paint(PAINT[id], {light: true}));
    const dark = kit.paint(PAINT.dark, {light: true});
    const signs = (count, id, size, look = dark) => kit.swarm(count, join(THREE, strokes(id, size)), look);

    // The signs at the metal: only while the supply is on.
    const charges = [];

    // The electrodes, built in the middle; the current's direction says on which side each stands.
    [['cathode', 'minus'], ['anode', 'plus']].forEach(([id, charge]) => {
        const [low, high] = VESSEL.plate.map(up);
        nodes[id].add(kit.piece([shape.box(0.032, high - low, 0.004, [0, (low + high) / 2, 0]),
            shape.rod(0.0035, low - 0.35, [0, (low + 0.35) / 2, 0], null, {sides: 10})], bright),
            kit.piece([shape.rod(0.032, 0.05, [0, FOOT - 0.0252, 0], null, {sides: 24})], kit.paint(0x565e68)));
        charges.push(plain(nodes[id], sign(charge, 0.04, [0.055, 0.36, 0.03])));
    });

    // The supply: its left terminal goes to the left electrode, the right one to the right; which is minus is switched inside.
    const ends = [-0.74, -0.56];
    nodes.supply.add(kit.piece([shape.box(0.32, 0.15, 0.12, [-0.65, 0.085, 0])], kit.paint(0x57636f)),
        kit.piece(ends.map((x) => shape.rod(0.012, 0.03, [x, 0.175, 0], null, {sides: 16})), metal));
    const poles = ends.map((x) => ['minus', 'plus'].map((id) => plain(nodes.supply, sign(id, 0.045, [x, 0.1, 0.066]))));
    const lines = [
        [[ends[0], 0.19, 0], [-0.72, 0.29, -0.02], [-0.5, 0.315, -0.05], [-0.28, 0.3, -0.03], [-ASIDE, 0.3, 0], [-ASIDE, 0.355, 0]],
        [[ends[1], 0.19, 0], [-0.54, 0.25, -0.03], [-0.4, 0.28, -0.12], [0, 0.285, -0.12], [0.14, 0.285, -0.06], [ASIDE, 0.3, 0],
            [ASIDE, 0.355, 0]],
    ];
    nodes.wires.add(kit.piece(lines.map((line) => shape.tube(line, 0.004, {sides: 8})), kit.paint(0x8a5a3a)));
    // From the right electrode to the supply, and from there to the left one.
    const curves = [lines[1].slice().reverse(), lines[0]].map((line) => {
        const curve = new THREE.CatmullRomCurve3(line.map((at) => new THREE.Vector3(...at)));
        const long = curve.getLength();
        const count = Math.floor(long / APART);
        return {count, spots: curve.getSpacedPoints(count * 20), step: long / count};
    });
    const electrons = kit.swarm(curves[0].count + curves[1].count, shape.ball(0.009, null, 12),
        kit.paint(PAINT.electron, {light: true}));
    nodes.wires.add(electrons);

    // The solution: nine pieces of one drawn body, each with its own height and colour.
    const liquid = kit.paint(0xffffff, {clear: 0.62});
    const body = kit.swarm(9, shape.rod(1, 1, [0, 0.5, 0], null, {sides: 24}), liquid);
    nodes.solution.add(body);
    const pour = kit.swarm(1, shape.rod(1, 1, [0, 0.5, 0], null, {sides: 32}), liquid);
    nodes.solution.add(pour);
    const [matrix, colour, other] = [new THREE.Matrix4(), new THREE.Color(), new THREE.Color()];
    // (more: another colour, and how much of it.)
    const fill = (made, i, [x, from], to, r, tone, more = [tone, 0]) => {
        const high = to - from > 1e-5 ? to - from : 0;
        made.setMatrixAt(i, matrix.makeScale(high ? r : 0, high, high ? r : 0).setPosition(x, from, 0));
        made.setColorAt(i, colour.set(SOLUTION[tone]).lerp(other.set(SOLUTION[more[0]]), more[1]));
        made.instanceMatrix.needsUpdate = true;
        made.instanceColor.needsUpdate = true;
    };

    // The beaker for the end, and the hose that leads there from the foot of the middle tube, shut by a clip.
    const {x: aside, r: round} = CATCH;
    const [first, last] = [CLIP.x - CLIP.length / 2, CLIP.x + CLIP.length / 2];
    const hoses = [[[0, FOOT, 0], [0.02, 0.385, -0.05], [0.12, 0.37, -0.08], [0.24, CLIP.y, -0.07], [first, CLIP.y, CLIP.z]],
        [[last, CLIP.y, CLIP.z], [0.5, 0.362, -0.03], [aside - 0.02, 0.345, 0], [aside, 0.32, 0], [aside, 0.28, 0]]];
    const lead = (points, r) => shape.tube(points, r, {sides: 10, steps: 32});
    nodes.beaker.add(kit.piece([shape.lathe([[0, 0.004], [round + 0.005, 0.004], [round + 0.005, 0.27], [round, 0.27],
        [round, 0.012], [0, 0.012]], [aside, 0, 0], null, {sharp: true}),
        ...hoses.map((points) => lead(points, 0.01))], glass));
    const flat = kit.mesh(shape.rod(0.01, CLIP.length, null, lying, {sides: 14}), glass, [CLIP.x, CLIP.y, CLIP.z]);
    nodes.beaker.add(flat);
    // What stands in the hose: before the clip always, behind it only once it is open.
    // (A look of its own: its colour is set below.)
    const wet = kit.paint(0xffffff, {clear: 0.62, rough: 0.55});
    const inside = [kit.piece([lead(hoses[0], 0.007)], wet), kit.piece([lead(hoses[1], 0.007),
        shape.rod(0.007, CLIP.length, [CLIP.x, CLIP.y, CLIP.z], lying, {sides: 10})], wet)];
    const stream = kit.mesh(shape.rod(0.007, 1, [0, 0.5, 0], null, {sides: 12}), wet);
    stream.position.x = aside;
    nodes.beaker.add(...inside, stream);
    // The clip: two jaws, a bow behind that joins them, two grips before.
    const jaws = [1, -1].map((way) => {
        const jaw = kit.piece([shape.box(0.022, 0.012, 0.09, [0, way * 0.006, 0]),
            shape.box(0.034, 0.012, 0.022, [0, way * 0.006, 0.05])], white);
        nodes.clip.add(jaw);
        return jaw;
    });
    nodes.clip.add(kit.piece([shape.box(0.022, 0.06, 0.008, [0, 0, -0.049])], white));
    nodes.clip.position.set(CLIP.x, CLIP.y, CLIP.z);

    // The gases: what has gathered at the top, and the bubbles on their way.
    const column = shape.rod(BORE - 0.001, 1, [0, 0.5, 0], null, {sides: 24});
    const gases = Object.fromEntries(Object.keys(BUBBLES).map((id) => {
        const made = {gathered: kit.mesh(column, kit.paint(0xffffff, {clear: 0.3})),
            bubbles: kit.swarm(BUBBLES[id], shape.ball(BUBBLE.wide / 2 * CM, null, 10), kit.paint(0xffffff, {clear: 0.85}))};
        nodes[id].add(made.gathered, made.bubbles);
        return [id, made];
    }));

    // The close-ups: the metal below, atoms above it. Balls for atoms, the sign of its charge on each ion.
    const {scale: k, metal: floor} = NEAR;
    const close = Object.fromEntries([['cathode', 'minus', 4, 8], ['anode', 'plus', 2, 4]].map(([id, charge, big, small]) => {
        const node = new THREE.Group();
        nodes[`at${id}`].add(node);
        node.add(kit.piece([shape.box(NEAR.wide, NEAR.high + 0.075, 0.01, [0, floor + (NEAR.high - 0.075) / 2, -0.03])], back),
            kit.piece([shape.box(NEAR.wide, 0.075, 0.05, [0, floor - 0.0375, 0])], metal),
            sign(charge, 0.036, [0.242, floor - 0.054, 0.03]));
        charges.push(plain(node, node.children.at(-1)));
        const made = {
            O: kit.swarm(big, shape.ball(0.8 * k, null, 20), kit.paint(PAINT.oxygen)),
            H: kit.swarm(small, shape.ball(0.55 * k, null, 16), kit.paint(PAINT.hydrogen)),
            ions: signs(4, charge, charge === 'plus' ? 0.018 : 0.022),
            electrons: kit.swarm(4, shape.ball(0.36 * k, null, 12), kit.paint(PAINT.electron, {light: true})),
            minus: signs(4, 'minus', 0.011),
            bubble: kit.mesh(shape.ball(k, null, 28), kit.paint(PAINT.bubble, {clear: CLEAR})),
        };
        node.add(...Object.values(made));
        // From the window to the electrode it looks at: for either side one.
        made.lines = [-1, 1].map((side) => plain(node, kit.piece([shape.tube([[-side * NEAR.wide / 2, floor + 0.02, 0],
            [side * (ASIDE + 0.12 - NEAR.x), 0.65, 0], [side * (ASIDE + 0.02 - NEAR.x), 0.56, 0]], 0.0022, {sides: 6})], white)));
        made.node = node;
        return [id, made];
    }));
    // The ions of the salt, seen in the cross tube, and in the beaker once all of the solution is there.
    const [under, over] = [VIEW.foot + VIEW.high, FOOT - 0.004];
    nodes.solution.add(kit.piece([shape.box(2 * VIEW.half, VIEW.high, 0.01, [0, VIEW.foot + VIEW.high / 2, -0.03])], back));
    const looks = [kit.mesh(shape.rod(0.0022, over - under, [0, (over + under) / 2, 0.03], null, {sides: 6}), white),
        kit.piece([shape.tube([[VIEW.half, 0.15, 0], [CATCH.x - CATCH.r - 0.004, 0.13, 0]], 0.0022, {sides: 6})], white)];
    looks.forEach((one) => plain(nodes.solution, one));
    const sodium = kit.swarm(IONS.sodium, shape.ball(0.014, null, 18), kit.paint(PAINT.sodium));
    const sulfur = kit.swarm(IONS.sulfate, shape.ball(0.015, null, 18), kit.paint(PAINT.sulfur));
    const oxygens = kit.swarm(4 * IONS.sulfate, shape.ball(0.012, null, 14), kit.paint(PAINT.oxygen));
    // Four oxygens round each sulfur, at the corners of a tetrahedron.
    const corners = [[1, 1, 1], [-1, -1, 1], [-1, 1, -1], [1, -1, -1]].map((at) => at.map((x) => x / Math.sqrt(3) * 0.0206));
    const arrows = {sodium: kit.arrow(kit.paint(PAINT.sodium), 0.004), sulfate: kit.arrow(kit.paint(PAINT.sulfur), 0.004)};
    const written = {sodium: signs(IONS.sodium, 'plus', 0.017),
        sulfate: signs(IONS.sulfate, 'two', 0.02, kit.paint(PAINT.sulfur, {light: true}))};
    nodes.sodium.add(sodium, written.sodium, arrows.sodium);
    nodes.sulfate.add(sulfur, oxygens, written.sulfate, arrows.sulfate);

    const tags = {
        tubes: {at: [0.1, 1.3, 0.05], to: [ASIDE - GLASS, 1.2, 0]},
        reservoir: {at: [0.26, 1.72, 0], to: [WIDE, 1.66, 0]},
        taps: {at: [-0.36, 1.58, 0], to: [-ASIDE, TOP + 0.045, 0]},
        clip: {at: [0.42, 0.455, 0.04], to: [0, 0.012, 0.02]},
        cathode: {at: [0, 0.62, 0.06], to: [0, 0.58, 0]},
        anode: {at: [0, 0.62, 0.06], to: [0, 0.58, 0]},
        supply: {at: [-0.82, 0.235, 0.06], to: [-0.8, 0.16, 0.05]},
        wires: {at: [-0.5, 0.39, 0.04], to: [-0.5, 0.315, -0.05]},
        solution: {at: [0, 0.8, 0.06], to: [0, 0.72, 0]},
        beaker: {at: [0.86, 0.3, 0], to: [CATCH.x + 0.1, 0.24, 0]},
        hydrogen: {at: [0, 1.4, 0.05], to: [0, TOP - 0.02, 0]},
        oxygen: {at: [0, 1.4, 0.05], to: [0, TOP - 0.02, 0]},
        atcathode: {at: [0, 1.27, 0], to: [0, floor + NEAR.high - 0.075, -0.02]},
        atanode: {at: [0, 1.27, 0], to: [0, floor + NEAR.high - 0.075, -0.02]},
        sodium: {at: [-0.19, 0.015, 0.05], to: [0, 0, 0]},
        sulfate: {at: [0.19, 0.015, 0.05], to: [0, 0, 0]},
    };

    return {nodes, tags, dispose: () => undefined, draw: (s, v) => {
        // Where each pole is: -1 left, 1 right.
        const side = {cathode: s.left === 'cathode' ? -1 : 1, anode: s.left === 'anode' ? -1 : 1};
        const gasAt = {hydrogen: side.cathode, oxygen: side.anode};
        ['cathode', 'anode'].forEach((id) => {
            nodes[id].position.x = side[id] * ASIDE;
            nodes[`at${id}`].position.x = side[id] * NEAR.x;
            tags[id].at[0] = side[id] * (ASIDE + 0.14);
            tags[`at${id}`].at[0] = side[id] * NEAR.x;
        });
        poles.forEach(([minus, plus], i) => {
            const isMinus = (i ? 1 : -1) === side.cathode;
            minus.visible = isMinus;
            plus.visible = !isMinus;
        });

        charges.forEach((one) => {
            one.visible = s.flows;
        });

        // The solution goes down before the gases and up in the cup; at the end all of it runs into the beaker.
        const start = v.indicator ? 1 : 0;
        ['left', 'right'].forEach((where, i) => {
            const x = (i ? 1 : -1) * ASIDE;
            const [top, from, to] = [s.levels[where], s.zones[where].from, s.zones[where].to].map(up);
            fill(body, i * 3, [x, FOOT], Math.min(from, top), BORE - 0.0005, start);
            fill(body, i * 3 + 1, [x, from], to, BORE - 0.0005, start, [s[where] === 'cathode' ? 2 : 3, s.turned]);
            fill(body, i * 3 + 2, [x, to], top, BORE - 0.0005, start);
        });
        const middle = up(s.levels.middle);
        fill(body, 6, [0, FOOT], Math.min(CUP, middle), BORE - 0.0005, start);
        fill(body, 7, [0, CUP], middle, WIDE - 0.001, start);
        // (The joining tube lies: as high as the solution still stands in it.)
        const lies = Math.min(CROSS.r * 2, s.levels.middle) * CM / 2;
        body.setMatrixAt(8, matrix.set(0, lies && 2 * (ASIDE - GLASS), 0, GLASS - ASIDE, lies, 0, 0, FOOT + lies,
            0, 0, lies && CROSS.r * CM, 0, 0, 0, 0, 1));
        body.setColorAt(8, colour.set(SOLUTION[start]));
        const caught = 0.012 + s.beaker * CM;
        fill(pour, 0, [CATCH.x, 0.012], caught, CATCH.r - 0.001, start);
        wet.color.set(SOLUTION[start]);
        const runs = s.clip && !s.mixed;
        inside[0].visible = !s.mixed;
        inside[1].visible = runs;
        stream.visible = runs;
        stream.position.y = caught;
        stream.scale.y = Math.max(1e-3, 0.28 - caught);
        taps.forEach((tap) => {
            tap.rotation.z = s.taps ? Math.PI / 2 : 0;
        });
        flat.scale.set(1, s.clip ? 1 : CLIP.flat, 1);
        jaws.forEach((jaw, i) => {
            jaw.position.y = (i ? -1 : 1) * (s.clip ? 0.015 : 0.01 * CLIP.flat);
        });
        looks[0].visible = !s.mixed;
        looks[1].visible = s.mixed;
        // Its name goes with the solution.
        [tags.solution.at, tags.solution.to] = s.poured > 0
            ? [[CATCH.x, 0.05, 0.15], [CATCH.x, 0.03, 0.1]] : [[0, 0.8, 0.06], [0, 0.72, 0]];

        Object.entries(gases).forEach(([id, {gathered, bubbles}]) => {
            nodes[id].position.x = gasAt[id] * ASIDE;
            tags[id].at[0] = gasAt[id] * (ASIDE + 0.16);
            const top = up(s.levels[gasAt[id] < 0 ? 'left' : 'right']);
            gathered.visible = s.gases[id] > 0;
            gathered.position.y = top;
            gathered.scale.y = Math.max(1e-4, TOP - top);
            bubbles.shown(s.bubbles[id].length);
            // Its name points at the highest bubble until the first gas is there.
            const [first] = s.gases[id] > 0 ? [] : s.bubbles[id].slice().sort((a, b) => b.y - a.y);
            tags[id].to = first ? [0.019 * Math.cos(first.i * 2.4), up(first.y), 0.019 * Math.sin(first.i * 2.4)]
                : [0, TOP - 0.02, 0];
            s.bubbles[id].forEach(({i, y, size}, n) =>
                bubbles.put(n, 0.019 * Math.cos(i * 2.4), up(y), 0.019 * Math.sin(i * 2.4), size));
        });

        // Electrons: out of the anode, through the supply, into the cathode; none are drawn where none are pushed.
        const on = part(-s.wires.way * s.wires.along);
        let n = 0;
        curves.forEach(({count, spots}) => {
            for (let i = 0; i < count; i++) {
                const at = (i + on) * 20;
                const j = Math.min(spots.length - 2, Math.floor(at));
                const {x, y, z} = spots[j].clone().lerp(spots[j + 1], at - j);
                electrons.put(n++, x, y, z);
            }
        });

        electrons.shown(s.flows ? n : 0);

        Object.entries(close).forEach(([id, made]) => {
            const now = s.close[id];
            made.node.visible = s.near;
            made.lines.forEach((line, i) => {
                line.visible = (i ? 1 : -1) === side[id];
            });
            const drawn = {O: 0, H: 0};
            now.atoms.forEach((one) => made[one.kind].put(drawn[one.kind]++, one.x * k, floor + one.y * k, 0.03, s.seen));
            made.bubble.visible = now.bubble.r > 0;
            made.bubble.material.opacity = CLEAR * now.bubble.formed;
            made.bubble.position.set(0, floor + now.bubble.y * k, 0.03);
            made.bubble.scale.setScalar(Math.max(1e-4, now.bubble.r * s.seen));
            // Each sign lies on its ball, in the middle.
            [['ions', now.ions, id === 'cathode' ? 0.052 : 0.0455], ['electrons', now.electrons, 0.03],
                ['minus', now.electrons, 0.0405]].forEach(([what, list, z]) => {
                made[what].shown(list.length);
                for (let i = 0; i < 4; i++) {
                    const one = list[i] || {x: 0, y: 0};
                    made[what].put(i, one.x * k, floor + one.y * k, z, list[i] ? s.seen : 0);
                }
            });
        });

        const place = (x) => [(x - 0.5) * 2 * (VIEW.half - 0.02), Math.min(1, x / 0.05, (1 - x) / 0.05)];
        // Each name goes to the ion that is nearest to it.
        const nearer = (tag, x, y) => {
            if (Math.abs(x - tag.at[0]) < Math.abs(tag.to[0] - tag.at[0])) {
                tag.to = [x, y, 0];
            }
        };
        [tags.sodium.to, tags.sulfate.to] = [[9, 0, 0], [9, 0, 0]];
        s.ions.sodium.forEach((one, i) => {
            const [x, size] = place(one.x);
            const y = VIEW.foot + (i % 2 ? 0.178 : 0.026);
            sodium.put(i, x, y, 0, size);
            written.sodium.put(i, x, y, VIEW.before, size);
            if (!(i % 2)) {
                nearer(tags.sodium, x, y);
            }
        });
        s.ions.sulfate.forEach((one, i) => {
            const [x, size] = place(one.x);
            const y = VIEW.foot + 0.1 + (i % 2 ? 0.006 : -0.006);
            sulfur.put(i, x, y, 0, size);
            // (On four red balls it could not be read: it stands beside them, as one writes it.)
            written.sulfate.put(i, x + 0.05 * size, y + 0.02 * size, VIEW.before, size);
            corners.forEach((at, j) => oxygens.put(i * 4 + j, x + at[0] * size, y + at[1] * size, at[2] * size, size));
            nearer(tags.sulfate, x, y);
        });
        [['sodium', side.cathode, 0.153], ['sulfate', side.anode, 0.053]].forEach(([id, to, y]) => {
            arrows[id].set([-to * 0.07, VIEW.foot + y, 0.04], [to * 0.07, VIEW.foot + y, 0.04]);
            arrows[id].visible = s.flows;
        });
    }};
};
