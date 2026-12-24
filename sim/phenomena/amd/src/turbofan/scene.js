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
 * The picture of the turbofan engine: cut open along its length, the air coming from the left, and above it how pressure and
 * temperature of the core air change on the way.
 *
 * @module     vrroomsim_phenomena/turbofan/scene
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {createDiagram, sheet} from 'vrroomsim_phenomena/diagram';
import {AT, BLADES, BURNS, FIXED, FLANGES, RIM, SIZE, line, rows, stretch} from 'vrroomsim_phenomena/turbofan/shape';
import {COUNT, grains} from 'vrroomsim_phenomena/turbofan/air';

/** 0.6 of its size; the axis is so high, the engine's middle over the origin (m). */
export const SCALE = 0.0006;
export const HIGH = 0.64;
const MIDDLE = SIZE.whole / 2;

/** The radii of the two shafts: the inner one, the hollow one round it. */
export const SHAFTS = {inner: 48, hollow: [62, 82]};

const COLOURS = {
    casing: 0x79828b, cut: 0xb9a27a, low: 0x5fa38a, high: 0xd9a441, fixed: 0x5b6670, fuel: 0xf1efe8, dark: 0x1d232a,
        back: 0x8a939b,
    base: 0x3c434b, white: 0xf4f6f8,
    bypass: 0x9fe0d0, air: 0x6cc4ff, burning: 0xffd23f, gas: 0xe0603a, marked: 0xff7ac0, pressure: 0xf4f6f8, temperature: 0xff9a5a,
};

/** Pressure and temperature of the core air along the engine: only when they rise and fall is known, not how much. */
export const CURVES = {
    pressure: [[330, 0.04], [480, 0.07], [644, 0.07], [914, 0.13], [1125, 0.13], [1260, 0.21], [1395, 0.35], [1530, 0.57],
        [1638, 0.93], [1664, 0.94], [1940, 0.9], [2040, 0.42], [2098, 0.42], [2497, 0.09]],
    temperature: [[330, 0.1], [480, 0.12], [644, 0.12], [914, 0.17], [1125, 0.17], [1395, 0.3], [1664, 0.48], [BURNS[0], 0.48],
        [1940, 0.96], [2040, 0.74], [2098, 0.74], [2497, 0.5]],
};

/** Each has a strip of its own: how high in the diagram a value stands. */
const STRIPS = {pressure: 0.53, temperature: 0.01};
const strip = (id, y) => STRIPS[id] + 0.46 * y;

const RAD = Math.PI / 180;

/**
 * The height of a curve.
 *
 * @param {string} id
 * @param {number} x
 * @returns {number|null} null where it is not drawn
 */
export const height = (id, x) => {
    const list = CURVES[id];
    const i = list.findIndex(([at]) => at >= x);
    if (x === null || i < 1) {
        return null;
    }
    const [[a, from], [b, to]] = [list[i - 1], list[i]];
    return from + (to - from) * (x - a) / (b - a);
};

/**
 * Build it.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} options
 * @param {Object} options.parent Where it is drawn.
 * @param {Object} options.kit The toolbox (kit.js).
 * @param {Object} [options.words] What is written.
 * @returns {Object} {nodes, tags, draw(state, v), dispose()}
 */
export const create = (THREE, {parent, kit, words = {}}) => {
    const {shape} = kit;
    const nodes = {};
    const own = [];
    const engine = new THREE.Group();
    engine.scale.setScalar(SCALE);
    engine.position.set(-MIDDLE * SCALE, HIGH, 0);
    parent.add(engine);
    const node = (id, ...inner) => {
        nodes[id] = new THREE.Group();
        nodes[id].add(...inner);
        engine.add(nodes[id]);
        return nodes[id];
    };
    const plain = (object) => {
        object.traverse((o) => {
            o.userData.plain = true;
        });
        return object;
    };
    const free = (object) => {
        own.push(plain(object));
        parent.add(object);
        return object;
    };
    const metal = (colour, rough = 0.45) => kit.paint(colour, {metal: 0.4, rough});
    const paper = (colour) => kit.paint(colour, {light: true});
    const [casing, cut, fixed] = [metal(COLOURS.casing, 0.6), kit.paint(COLOURS.cut, {rough: 0.8}), metal(COLOURS.fixed, 0.6)];
    const [low, high] = [metal(COLOURS.low), metal(COLOURS.high)];

    // Something turned round the engine's axis, from its section [[along, radius], ...] (closed by itself), with edges.
    const lay = (geometry) => geometry.applyMatrix4(new THREE.Matrix4().makeRotationZ(-Math.PI / 2));
    const wound = (section) => (section.reduce((sum, [x, r], i) => {
        const [a, b] = section[(i + 1) % section.length];
        return sum + r * a - b * x;
    }, 0) < 0 ? section.slice().reverse() : section);
    const turned = (section, whole = true) => wound(section).map((p, i, all) => [p, all[(i + 1) % all.length]])
        .filter(([a, b]) => a[1] > 0 || b[1] > 0)
        .map((pair) => lay(new THREE.LatheGeometry(pair.map(([x, r]) => new THREE.Vector2(r, x)), whole ? 64 : 40,
            Math.PI / 2, whole ? 2 * Math.PI : Math.PI)));
    // The deeper half of it, and where it is cut.
    const halves = (sections, material = casing) => [kit.piece(sections.flatMap((one) => turned(one, false)), material),
        kit.piece(sections.flatMap((one) => [1, -1].map((k) => {
            const outline = one.map(([x, r]) => [x, k * r]);
            const area = outline.reduce((sum, [x, y], i) => {
                const [a, b] = outline[(i + 1) % outline.length];
                return sum + x * b - a * y;
            }, 0);
            return shape.plate(area < 0 ? outline.reverse() : outline, 0.6);
        })), cut)];
    // A wall so thick along a line.
    const wall = (id, from, to, thick) => [...stretch(id, from, to), ...stretch(id, from, to, thick).reverse()];

    // A row of blades: moving ones have their front edge ahead as they turn, fixed ones the other way.
    const row = (count, [from, to], radii, {lean = 35, tip = lean, thick = 3, moves = true, half = false, bend = 0} = {}) => {
        const [r0, r1] = radii;
        const steps = tip === lean ? 1 : 8;
        return Array.from({length: count}, (_, i) => (i + 0.5) / count * 360).filter((a) => !half || a > 180).map((a) => {
            const blade = new THREE.BoxGeometry(1, r1 - r0, thick, 3, steps, 1).translate(0, (r0 + r1) / 2, 0);
            const p = blade.attributes.position;
            for (let k = 0; k < p.count; k++) {
                const angle = (lean + (tip - lean) * (p.getY(k) - r0) / (r1 - r0)) * RAD * (moves ? -1 : 1);
                // As long as fits between its two ends.
                const chord = (to - from) / Math.cos(angle);
                const x = p.getX(k) * chord;
                // Bent: its hollow side toward where it moves (above 0), or away from there.
                const z = p.getZ(k) + bend * chord * (1 - 4 * p.getX(k) ** 2);
                const deep = -x * Math.sin(angle) + z * Math.cos(angle);
                p.setX(k, (from + to) / 2 + x * Math.cos(angle) + z * Math.sin(angle));
                // Its ends are round, as the hub and the case are.
                p.setY(k, Math.sqrt(Math.max(1, p.getY(k) ** 2 - deep ** 2)));
                p.setZ(k, deep);
            }
            blade.computeVertexNormals();
            // Counted from the top toward the viewer, so that those past 180 degrees are behind the cut.
            return blade.applyMatrix4(new THREE.Matrix4().makeRotationX(a * RAD));
        });
    };
    const mid = ([a, b]) => (a + b) / 2;
    // Clear of the wall at both ends of the row.
    const span = (at) => [line('inner', mid(at)) - 6, Math.min(...at.map((x) => line('outer', x))) - 3];

    // A compressor's blades push the air, their hollow side in front; the gas pushes a turbine's, their hollow side behind. The
    // fixed
    // ones between them are bent the other way.
    const BENDS = {booster: 0.08, compressor: 0.08, highturbine: -0.17, lowturbine: -0.17};
    const LEANS = {booster: 55, compressor: 55, highturbine: 35, lowturbine: 35};
    // One blade in each row is white, so that one sees it turn.
    const white = kit.paint(COLOURS.white, {rough: 0.5});
    const marks = (list) => kit.piece(list.map((one) => one[0]), white);
    const others = (list) => list.flatMap((one) => one.slice(1));

    // The inner shaft with what is on it.
    const hub = [...stretch('inner', 0, 503), [503, 200], [420, 60], [330, SHAFTS.inner], [330, 0]];
    const blades = [row(BLADES.fan[0], AT.fan, [line('inner', 405) - 25, SIZE.fan / 2], {lean: 24, tip: 57.5, thick: 9,
        bend: 0.05})];
    node('fan', kit.piece([...turned(hub), ...others(blades)], low), marks(blades));
    const drum = (from, to, thick, disc) => [[...stretch('inner', from, to), [to, line('inner', to) - thick],
        [disc + 14, line('inner', disc) - thick], [disc + 14, SHAFTS.inner - 2], [disc - 14, SHAFTS.inner - 2],
        [disc - 14, line('inner', disc) - thick], [from, line('inner', from) - thick]]];
    const moving = Object.fromEntries([['booster', 3], ['compressor', 2.4], ['highturbine', 4], ['lowturbine', 3]]
        .map(([id, thick]) => [id, rows(id).map(({moves, count}) => row(count, moves, span(moves), {thick, bend: BENDS[id],
            lean: LEANS[id]}))]));
    node('booster', kit.piece([...drum(506, AT.booster[1], 22, 738).flatMap((one) => turned(one)),
        ...others(moving.booster)], low), marks(moving.booster));
    node('lowturbine', kit.piece([...drum(AT.lowturbine[0] + 2, AT.lowturbine[1], 22, 2321).flatMap((one) => turned(one)),
        ...others(moving.lowturbine)], low), marks(moving.lowturbine));
    const lying = [0, 0, -Math.PI / 2];
    node('innershaft', kit.piece([shape.rod(SHAFTS.inner, 2345 - 325, [(2345 + 325) / 2, 0, 0], lying)], low));

    // The hollow shaft with what is on it.
    const [bore, skin] = SHAFTS.hollow;
    const [c0, c1] = AT.compressor;
    node('compressor', kit.piece([...turned([...stretch('inner', c0, c1), [c1, line('inner', c1) - 14], [c1 - 30, skin - 2],
        [c1 - 50, skin - 2], [c1 - 24, line('inner', c1) - 22], [c0 + 40, line('inner', c0) - 14], [c0 + 20, skin - 2],
        [c0, skin - 2]]), ...others(moving.compressor)], high), marks(moving.compressor));
    const [wheel] = rows('highturbine');
    node('highturbine', kit.piece([...turned([[wheel.moves[0], line('inner', wheel.moves[0])], [wheel.moves[1],
        line('inner', wheel.moves[1])], [wheel.moves[1], skin - 2], [wheel.moves[0], skin - 2]]), ...others(moving.highturbine)],
            high), marks(moving.highturbine));
    node('outershaft', kit.piece(turned([[c0 - 30, bore], [wheel.moves[1] + 12, bore], [wheel.moves[1] + 12, skin],
        [c0 - 30, skin]]), high));

    // What stands still: the fan's case, the core's walls, the nozzles.
    const back = AT.chamber[1];
    const [front, rear] = FLANGES;
    node('fancase', ...halves([[...stretch('duct', front, 1324), [1324, 815], [front + 18, 815], [front + 18, RIM], [front, RIM]],
        [...stretch('duct', 1325, AT.ring), [1325, 815]]]));
    const last = rear - 14;
    node('corecase', ...halves([
        [...stretch('outer', AT.split, rear), ...stretch('outer', 738, rear, 10).reverse()],
        [[AT.split, 416.5], ...stretch('cowl', 668, last), [last, 462], [rear, 462], [rear, 436], [last - 1, 430],
            ...stretch('cowl', 738, last - 1, -10).reverse()],
        // Between the parts that turn, and in the frame behind them, the passage's inner side stands still.
        wall('inner', AT.booster[1] + 4, c0 - 34, -10), wall('inner', c1 + 4, back, -10), wall('inner', AT.lowturbine[1] + 4,
            rear, -10),
    ]));
    const end = rear + 1;
    node('corenozzle', ...halves([[...stretch('outer', end, SIZE.whole), ...stretch('cowl', end, SIZE.whole).reverse()],
        [...stretch('inner', end + 3, SIZE.whole), [end + 3, 0]]]));
    // Fixed blades, only behind the cut.
    const half = {half: true, moves: false};
    const still = (id, thick) => rows(id).flatMap(({fixed: at, count}) => row((id === 'highturbine' ? FIXED.nozzle : count + 4),
        at,
        [line('inner', mid(at)) + 3, line('outer', mid(at)) + 4], {...half, thick, bend: -BENDS[id]}));
    node('stators', kit.piece([...['booster', 'compressor', 'highturbine', 'lowturbine'].flatMap((id) => still(id, 2.6)),
        // Before the high-pressure compressor's first moving row.
        ...row(40, [c0 - 26, c0 - 6], [line('inner', c0 - 16) + 1, line('outer', c0 - 16) + 4], {...half, lean: 15})], fixed));
    node('vanes', kit.piece(row(FIXED.vanes, AT.vanes, [line('cowl', 832) - 4, line('duct', 832) + 4], {...half, lean: 14,
        thick: 5}),
        fixed));
    node('struts', kit.piece([...row(FIXED.struts, AT.struts, [line('cowl', 1002) - 4, line('duct', 1002) + 4],
        {...half, lean: 0, thick: 24}), ...row(FIXED.struts, AT.struts, [line('inner', 1002) - 4, line('outer', 1002) + 4],
        {...half, lean: 0, thick: 14}),
        ...row(FIXED.frame, AT.frame, [line('inner', mid(AT.frame)) - 4, line('outer', mid(AT.frame)) + 4],
            {...half, lean: 0, thick: 16})], casing));

    // The combustion chamber: a ring of sheet metal in the passage, fuel nozzles in front, two igniters.
    const around = (count, make) => Array.from({length: count}, (_, i) => (i + 0.5) / count * 360).filter((a) => a > 180)
        .map((a) => make().applyMatrix4(new THREE.Matrix4().makeRotationX(a * RAD)));
    node('chamber', ...halves([[[1729, 214], [1917, 243], [1917, 248], [1729, 219]], [[1729, 283], [1917, 287], [1917, 292],
        [1729, 288]]], metal(COLOURS.casing, 0.5)),
    kit.piece([...around(FIXED.fuel, () => shape.rod(5, 62, [1718, 281, 0])), ...around(FIXED.fuel,
        () => shape.rod(9, 22, [1729, 250, 0], lying, {top: 5, sides: 12})),
    ...[215, 325].map((a) => shape.rod(7, 60, [1793, 312, 0]).applyMatrix4(new THREE.Matrix4().makeRotationX(a * RAD)))],
    kit.paint(COLOURS.fuel, {rough: 0.4})));

    // The air: each kind has a shape of its own too.
    const kinds = {bypass: shape.box(15, 15, 15), air: shape.ball(9.5, null, 10), burning: new THREE.OctahedronGeometry(15),
        gas: new THREE.TetrahedronGeometry(15)};
    const swarms = Object.fromEntries(Object.entries(kinds).map(([id, one]) => [id, plain(kit.swarm(COUNT, one,
        paper(COLOURS[id])))]));
    // Drawn over the blades, which would hide it. A paint of its own, so that nothing else shows through.
    const over = kit.paint(COLOURS.marked, {light: true, both: true});
    over.depthTest = false;
    const marked = plain(kit.mesh(shape.ball(24, null, 20), over));
    // From the marked air up to the diagram.
    const thread = plain(kit.mesh(shape.box(5, 1, 5), over));
    [marked, thread].forEach((one) => {
        one.renderOrder = 4;
    });
    node('air', ...Object.values(swarms), marked, thread);

    // Above: the curves, each place right over its place in the engine.
    const [x0, x1] = [CURVES.pressure[0][0], CURVES.pressure.at(-1)[0]];
    const across = (x) => (x - x0) / (x1 - x0);
    const board = createDiagram(THREE, kit, {wide: (x1 - x0) * SCALE, tall: 0.36, across: {word: words.along}, up: {}});
    // Each curve's name in its colour.
    const names = sheet(THREE, (x1 - x0) * SCALE, 0.36,
        Object.keys(CURVES).filter((id) => words[id]).map((id) => ({text: words[id],
        at: [-0.38 * (x1 - x0) * SCALE, (STRIPS[id] + 0.35 - 0.5) * 0.36], size: 0.024,
        colour: `#${COLOURS[id].toString(16).padStart(6, '0')}`})));
    if (names) {
        const [a, b] = [board.spot(0, 0), board.spot(1, 1)];
        names.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0.005);
        board.group.add(names);
    }
    const curves = Object.fromEntries(Object.keys(CURVES).map((id) => {
        const made = board.live(CURVES[id].length, COLOURS[id], 0.008);
        made.set(CURVES[id].map(([x, y]) => [across(x), strip(id, y)]));
        plain(made.mesh);
        return [id, made];
    }));
    const dots = Object.fromEntries(Object.keys(curves).map((id) => [id,
        plain(kit.mesh(shape.ball(0.0125, null, 16), paper(COLOURS.marked)))]));
    board.group.add(...Object.values(dots));
    board.dot(null, null);
    board.curve([[0, 0.5], [1, 0.5]], 0.002);
    const top = 1.48;
    board.group.position.set((x0 - MIDDLE) * SCALE - board.spot(0, 0)[0], top, -0.1);
    // What the signs stand for.
    const key = new THREE.Group();
    const lines = ['bypass', 'air', 'burning', 'gas', 'marked'];
    key.add(kit.mesh(shape.box(0.38, 0.36, 0.012, [0, 0, -0.012]), kit.paint(COLOURS.dark, {rough: 0.9})),
        kit.mesh(shape.box(0.38, 0.36, 0.004, [0, 0, -0.02]), kit.paint(COLOURS.back, {rough: 0.9})));
    lines.forEach((id, i) => {
        const grain = kit.mesh(kinds[id] || marked.geometry, paper(COLOURS[id]), [-0.155, 0.136 - 0.068 * i, 0.004]);
        grain.scale.setScalar(SCALE * (id === 'marked' ? 0.7 : 1.3));
        key.add(grain);
    });
    const told = sheet(THREE, 0.3, 0.36, lines.filter((id) => words[id]).map((id) => ({text: words[id],
        at: [0, 0.136 - 0.068 * lines.indexOf(id)], size: 0.026})));
    if (told) {
        told.position.set(0.03, 0, 0.004);
        key.add(told);
    }
    key.position.set(0.94, 0.02, 0);
    board.group.add(plain(key));
    nodes.chart = board.group;
    parent.add(board.group);

    const along = (x) => (x - MIDDLE) * SCALE;
    free(kit.piece([shape.box(2.2, 0.04, 0.8, [0, 0.02, -0.12]), shape.box(0.3, 0.14, 0.2, [along(621), 0.1, -0.12]),
        shape.box(0.05, 0.32, 0.06, [along(2204), 0.2, -0.08]),
        ...[along(420), along(2438), 0.94 + board.group.position.x].map((x) => shape.rod(0.01, top - 0.04, [x, top / 2 + 0.04,
            -0.13]))],
    kit.paint(COLOURS.base, {rough: 0.7})));

    const tags = {
        fan: {at: [-1.12, 1.12, 0.3], to: [400, 600, 60]}, fancase: {at: [-1.02, 0.12, 0.3], to: [300, -800, 0]},
        vanes: {at: [-1.0, 1.24, 0.1], to: [832, 640, -10]}, booster: {at: [-0.66, 0.0, 0.45], to: [785, -300, 120]},
        compressor: {at: [-0.22, 0.1, 0.45], to: [1324, -180, 100]}, chamber: {at: [0.3, 0.0, 0.45], to: [1817, -286, 0]},
        highturbine: {at: [0.36, 1.12, 0.2], to: [2022, 260, 40]}, lowturbine: {at: [0.82, 1.04, 0.3], to: [2356, 330, 80]},
        corenozzle: {at: [1.08, 0.9, 0.2], to: [2837, 365, 0]}, outershaft: {at: [0.84, 0.12, 0.4], to: [1864, -60, 60]},
        innershaft: {at: [1.1, 0.3, 0.35], to: [2081, -20, 44]},
    };
    // Where the names of the turning parts point to: they stay there while the part turns under them.
    const turning = {fan: ['fan', 'booster', 'lowturbine', 'innershaft'], core: ['compressor', 'highturbine', 'outershaft']};
    const pointed = Object.fromEntries(Object.values(turning).flat().map((id) => [id, tags[id].to]));

    return {
        nodes,
        tags,
        draw(s) {
            // Clockwise seen from behind: over the top away from who stands at the cut.
            Object.entries(turning).forEach(([shaft, ids]) => ids.forEach((id) => {
                const angle = -(s[shaft] % 360) * RAD;
                nodes[id].rotation.x = angle;
                const [x, y, z] = pointed[id];
                tags[id].to = [x, y * Math.cos(angle) + z * Math.sin(angle), z * Math.cos(angle) - y * Math.sin(angle)];
            }));
            const count = {bypass: 0, air: 0, burning: 0, gas: 0};
            [marked, thread].forEach((one) => {
                one.visible = false;
                one.position.set(0, 0, 0);
                one.scale.set(1, 1, 1);
            });
            grains(s).forEach(({kind, at}) => {
                if (kind !== 'marked') {
                    swarms[kind].put(count[kind]++, ...at);
                    return;
                }
                marked.visible = true;
                marked.position.set(...at);
                const up = (top - 0.27 - HIGH) / SCALE;
                thread.visible = s.path === 'core' && height('pressure', at[0]) !== null;
                if (thread.visible) {
                    thread.position.set(at[0], (at[1] + up) / 2, at[2]);
                    thread.scale.y = up - at[1];
                }
            });
            Object.entries(swarms).forEach(([id, swarm]) => swarm.shown(count[id]));
            Object.entries(dots).forEach(([id, dot]) => {
                const y = s.path === 'core' ? height(id, s.x) : null;
                dot.visible = y !== null;
                dot.position.set(...(dot.visible ? board.spot(across(s.x), strip(id, y)) : [0, 0, 0]));
            });
        },
        dispose() {
            board.dispose();
            [told, names].filter(Boolean).forEach((o) => o.userData.release());
            [engine, board.group, ...own].forEach((o) => parent.remove(o));
        },
    };
};
