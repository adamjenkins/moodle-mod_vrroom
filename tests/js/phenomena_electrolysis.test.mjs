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
 * The electrolysis of water: the Checks of its fact sheet (dev-docs phenomena/facts/28-electrolysis.md), each by its number there.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/phenomena_electrolysis.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {built, check, phenomenon} from './support/phenomenon.mjs';
import {ELECTRONS, IONS, KINDS, MASS, ROUND, amount, round, volume} from '../../sim/phenomena/amd/src/electrolysis/model.js';

const {model, start} = await phenomenon('electrolysis');
const near = (value, wanted, off, what = '') => assert.ok(Math.abs(value - wanted) <= off, `${what} ${value}, not ${wanted}`);
const at = (id, values = {}) => {
    const v = Object.assign({}, start, values);
    return model.state(model.moments(v)[id], v);
};
const ALL = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6].flatMap((current) => [0, 1].flatMap((swapped) => [0, 1].map((indicator) =>
    ({current, swapped, indicator}))));
const RUN = Array.from({length: 281}, (_, i) => i / 281);
const STEPS = Array.from({length: 200}, (_, i) => i / 200);

/** Atoms and charge of a list of particles {kind: how many}. */
const sum = (there) => Object.entries(there).reduce((all, [kind, n]) => ({H: all.H + n * KINDS[kind].H, O: all.O + n * KINDS[kind].O,
    charge: all.charge + n * KINDS[kind].charge}), {H: 0, O: 0, charge: 0});

check('C1', 'twice as much hydrogen as oxygen at any time', () => {
    ALL.filter((v) => v.current).forEach((v) => RUN.forEach((turn) => {
        const {charge, gases} = model.state(turn, v);
        if (gases.oxygen > 0) {
            assert.ok(charge > 0);
            near(gases.hydrogen / gases.oxygen, 2, 1e-9);
        } else {
            assert.deepEqual(gases, {hydrogen: 0, oxygen: 0});
        }
    }));
});

check('C2', 'atoms and charge balance at each electrode, all through the round, and in both together', () => {
    const [first, last] = [round(0), round(0.999)];
    ['cathode', 'anode'].forEach((id) => {
        STEPS.forEach((u) => {
            assert.deepEqual(sum(round(u)[id].there), sum(first[id].there), `${id} at ${u}`);
            // What is drawn is what is counted.
            ['O', 'H'].forEach((kind) => assert.equal(round(u)[id].atoms.filter((one) => one.kind === kind).length, sum(first[id].there)[kind]));
        });
    });
    assert.deepEqual([first.cathode.there, last.cathode.there], [{water: 4, electron: 4}, {hydrogen: 2, hydroxide: 4}]);
    assert.deepEqual([first.anode.there, last.anode.there], [{water: 2}, {oxygen: 1, hydrogenion: 4, electron: 4}]);
});

check('C3', 'the cathode takes as many electrons as the anode gives', () => {
    assert.equal(round(0).cathode.there.electron, round(0.999).anode.there.electron);
    assert.equal(round(0.2).cathode.electrons.length, round(0.5).anode.electrons.length);
    // Two for one H2, four for one O2.
    assert.deepEqual([4 / round(0.999).cathode.there.hydrogen, 4 / round(0.999).anode.there.oxygen], [ELECTRONS.hydrogen, ELECTRONS.oxygen]);
});

check('C4', 'the salt is not used up: always the same ions, two sodium for each sulfate', () => {
    assert.equal(IONS.sodium, 2 * IONS.sulfate);
    ALL.forEach((v) => RUN.forEach((turn) => {
        const {ions} = model.state(turn, v);
        assert.deepEqual([ions.sodium.length, ions.sulfate.length], [IONS.sodium, IONS.sulfate]);
    }));
});

check('C5', 'as much OH- as H+', () => {
    assert.equal(round(0.999).cathode.there.hydroxide, round(0.999).anode.there.hydrogenion);
    ALL.forEach((v) => RUN.forEach((turn) => {
        const {products} = model.state(turn, v);
        assert.equal(products.hydroxide, products.hydrogenion);
    }));
});

check('C6', '0.50 A for 10 minutes: 38.0 cm³ of hydrogen, 19.0 cm³ of oxygen', () => {
    near(volume('hydrogen', 300), 38, 0.1);
    near(volume('oxygen', 300), 19, 0.1);
    const out = model.measure(at('volumes'));
    near(out.minutes, 10, 1e-9);
    near(out.charge, 300, 1e-9);
    near(out.hydrogen, 38, 0.1);
    near(out.oxygen, 19, 0.1);
});

check('C7', 'no gas without a current', () => {
    ALL.filter((v) => !v.current).forEach((v) => RUN.forEach((turn) => {
        const s = model.state(turn, v);
        assert.deepEqual([s.gases.hydrogen, s.gases.oxygen, s.flows, s.poured], [0, 0, false, 0]);
        assert.deepEqual([model.measure(s).left, model.measure(s).right], [0, 0]);
    }));
});

check('C8', 'sodium drifts towards the cathode, sulfate towards the anode', () => {
    [0, 1].forEach((swapped) => {
        const v = Object.assign({}, start, {swapped});
        const [one, two] = [0.3, 0.301].map((turn) => model.state(turn, v));
        const way = (id) => Math.sign((two.ions[id][3].x - one.ions[id][3].x));
        const cathode = one.left === 'cathode' ? -1 : 1;
        assert.deepEqual([way('sodium'), way('sulfate')], [cathode, -cathode]);
    });
});

check('C9', 'blue at the cathode, yellow at the anode, green mixed; no colour without the indicator', () => {
    ALL.filter((v) => v.current && v.indicator).forEach((v) => {
        const out = model.measure(at('colours', v));
        assert.deepEqual(v.swapped ? [out.rightcolour, out.leftcolour] : [out.leftcolour, out.rightcolour], [2, 3]);
        assert.equal(model.measure(at('mixed', v)).mixture, 1);
        const first = model.measure(at('rest', v));
        assert.deepEqual([first.leftcolour, first.rightcolour, first.mixture], [1, 1, null]);
    });
    RUN.forEach((turn) => {
        const out = model.measure(model.state(turn, Object.assign({}, start, {indicator: 0})));
        assert.deepEqual([out.leftcolour, out.rightcolour, out.mixture || 0], [0, 0, 0]);
    });
});

check('C10', 'with the poles swapped the new negative electrode gives hydrogen', () => {
    const read = (swapped) => model.measure(at('cathode', {swapped}));
    assert.deepEqual([read(0).left, read(0).right, read(1).left, read(1).right], [1, 2, 2, 1]);
});

check('C11', 'the oxygen has 7.94 times the mass of the hydrogen', () => {
    near(amount('oxygen', 300) * MASS.oxygen / (amount('hydrogen', 300) * MASS.hydrogen), 7.94, 0.005);
});

test('the current stops with a whole round, so no molecule is left half split', () => {
    ALL.filter((v) => v.current).forEach((v) => near(at('volumes', v).charge / ROUND, Math.round(at('volumes', v).charge / ROUND), 1e-9));
});

test('atoms that belong together lie as far apart as in life', () => {
    const away = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    const nearest = (one, list) => Math.min(...list.filter((other) => other !== one).map((other) => away(one, other)));
    const kind = (atoms, id) => atoms.filter((one) => one.kind === id);
    const [before, after] = [round(0), round(0.9)];
    ['cathode', 'anode'].forEach((id) => kind(before[id].atoms, 'H').forEach((h) =>
        near(nearest(h, kind(before[id].atoms, 'O')), 0.958, 1e-6)));
    const hydrogens = kind(after.cathode.atoms, 'H');
    assert.equal(hydrogens.filter((h) => Math.abs(nearest(h, hydrogens) - 0.741) < 1e-6).length, 4, 'two H2');
    assert.equal(hydrogens.filter((h) => Math.abs(nearest(h, kind(after.cathode.atoms, 'O')) - 0.958) < 1e-6).length, 4, 'four OH-');
    near(away(...kind(after.anode.atoms, 'O')), 1.208, 1e-6);
    // The H+ are free of the oxygen.
    kind(after.anode.atoms, 'H').forEach((h) => assert.ok(nearest(h, after.anode.atoms) > 2));
});

test('the readouts that show fit the moment, with every setting', () => {
    ALL.forEach((v) => RUN.forEach((turn) => {
        const [out, shown] = [model.measure(model.state(turn, v)), model.shows(v, turn)];
        assert.equal(shown.includes('hydrogen'), Boolean(v.current) && turn * 56 < 48);
        // Shown beside each other: no more gas than the charge that has passed can have made.
        assert.ok(out.hydrogen <= volume('hydrogen', out.charge) + 1e-9);
        assert.equal(shown.includes('leftcolour') && shown.includes('mixture'), false);
        assert.ok(v.indicator || !shown.includes('leftcolour'));
        assert.ok(out.minutes <= 10 + 1e-9);
    }));
    assert.equal(model.rebase(0.4, start, Object.assign({}, start, {swapped: 1})), 0);
    assert.equal(model.rebase(0.4, start, Object.assign({}, start, {indicator: 0})), 0.4);
});

test('the picture: gas over the right electrode, two heights to one, electrons into the cathode, no gas below the cross tube', async() => {
    const one = await built('electrolysis');
    const {nodes} = one.scene;
    const matrix = new one.THREE.Matrix4();
    const where = (swarm, i) => {
        swarm.getMatrixAt(i, matrix);
        return [matrix.elements[12], matrix.elements[13], matrix.elements[14]];
    };
    ALL.filter((v) => v.current).forEach((v) => {
        const turn = model.moments(v).volumes;
        one.at(turn, v);
        const minus = v.swapped ? 1 : -1;
        ['cathode', 'atcathode', 'hydrogen'].forEach((id) => assert.equal(Math.sign(nodes[id].position.x), minus, id));
        ['anode', 'atanode', 'oxygen'].forEach((id) => assert.equal(Math.sign(nodes[id].position.x), -minus, id));
        const [hydrogen, oxygen] = ['hydrogen', 'oxygen'].map((id) => nodes[id].children[0]);
        near(hydrogen.scale.y / oxygen.scale.y, 2, 1e-6);
        // 50 cm³ in a tube 19 mm wide are 17.6 cm, drawn three times as large.
        near(hydrogen.scale.y, model.state(turn, v).gases.hydrogen / (Math.PI * 0.95 ** 2) * 0.03, 1e-6);
        assert.ok(hydrogen.position.y > 0.605, 'the electrodes stay in the solution');
        // Twice as many bubbles, too.
        one.at(0.5, v);
        const drawn = {hydrogen: new Set(), oxygen: new Set()};
        for (let i = 0; i < 30; i++) {
            Object.entries(model.state(0.5 + i / 30 * 1.5 / 56, v).bubbles).forEach(([id, list]) => list.forEach((b) => drawn[id].add(b.i)));
        }
        assert.equal(drawn.hydrogen.size, 2 * drawn.oxygen.size);
        // The electron nearest to each electrode: into the cathode's, out of the anode's.
        const electrons = nodes.wires.children[1];
        // (Not at a turn where a whole number of electrons has just passed.)
        const [then, step] = [0.5 + 0.1 / v.current / 56, 0.02 / v.current / 56];
        one.at(then, v);
        const before = Array.from({length: electrons.count}, (_, i) => where(electrons, i));
        one.at(then + step, v);
        [-1, 1].forEach((side) => {
            const foot = [side * 0.2, 0.355, 0];
            const away = (p) => Math.hypot(p[0] - foot[0], p[1] - foot[1], p[2] - foot[2]);
            const moved = before.map((p, i) => [away(p), away(where(electrons, i)) - away(p)]).filter(([d]) => d > 0.02 && d < 0.09);
            assert.ok(moved.length > 0);
            moved.filter(([, change]) => Math.abs(change) < 0.03).forEach(([, change]) => assert.equal(Math.sign(change), side === minus ? -1 : 1));
        });
    });
    one.scene.dispose();
});

test('the picture: the solution has the colours of the readouts; the new one begins at the electrode', async() => {
    const one = await built('electrolysis');
    const body = one.scene.nodes.solution.children[0];
    const [colour, matrix] = [new one.THREE.Color(), new one.THREE.Matrix4()];
    // The pieces of the solution in the left (0) or the right tube (1): {from, to, tone}.
    const pieces = (side) => [0, 1, 2].map((k) => {
        body.getColorAt(side * 3 + k, colour);
        body.getMatrixAt(side * 3 + k, matrix);
        return {from: matrix.elements[13], to: matrix.elements[13] + matrix.elements[5], tone: colour.getHex()};
    }).filter((p) => p.to > p.from);
    [0, 1].forEach((swapped) => {
        const v = Object.assign({}, start, {swapped});
        const [blue, yellow] = [pieces.bind(null, swapped ? 1 : 0), pieces.bind(null, swapped ? 0 : 1)];
        one.at(model.moments(v).colours, v);
        [[blue, 0x2f62c8], [yellow, 0xe9c832]].forEach(([tube, tone]) => assert.deepEqual(tube().map((p) => p.tone), [tone]));
        one.at(model.moments(v).rest, v);
        [...blue(), ...yellow()].forEach((p) => assert.equal(p.tone, 0x4fa85a));
        // 5 C to 50 C: green below and above, the colour round the electrode (0.494 to 0.605 m).
        [6, 10, 20, 40].forEach((charge) => {
            one.at((4 + charge / v.current / 15) / 56, v);
            [blue(), yellow()].forEach((list) => {
                assert.equal(list.length, 3);
                assert.ok(list[1].from <= 0.494 + 1e-6 && list[1].to >= 0.605 - 1e-6 && list[0].tone === 0x4fa85a && list[2].tone === 0x4fa85a);
            });
        });
        // Readout and picture turn together: more of the new colour than of the old from 5 C on.
        [[4.9, 1], [5.1, 2]].forEach(([charge, says]) => {
            const s = model.state((4 + charge / v.current / 15) / 56, v);
            assert.equal(model.measure(s)[swapped ? 'rightcolour' : 'leftcolour'], says);
            assert.equal(s.turned > 0.5, says === 2);
        });
    });
    one.scene.dispose();
});

test('the picture: electrons lie in the metal or go through its surface, and nothing lies in anything else', () => {
    STEPS.forEach((u) => ['cathode', 'anode'].forEach((id) => round(u)[id].electrons.forEach((one) =>
        assert.ok(one.y <= 1 && one.y > -2.5, `${id} at ${u}: ${one.y}`))));
    // No two particles of a round lie in each other, but for those of one molecule.
    STEPS.filter((u) => u > 0.5).forEach((u) => {
        const list = round(u).cathode.atoms.filter((one) => one.kind === 'O');
        list.forEach((one, i) => list.slice(i + 1).forEach((two) => assert.ok(Math.hypot(one.x - two.x, one.y - two.y) > 3.5)));
    });
});

test('the picture: the metal has its sign only while the supply is on', async() => {
    const one = await built('electrolysis');
    const signs = ['cathode', 'anode', 'atcathode', 'atanode'].map((id) => {
        let sign = null;
        one.scene.nodes[id].traverse((made) => {
            const colour = made.isMesh && made.userData.plain && made.material.color.getHex();
            sign = colour === 0x8fc7ff || colour === 0xff7a66 ? made : sign;
        });
        return sign;
    });
    assert.equal(signs.filter(Boolean).length, 4);
    [['rest', false], ['cathode', true], ['volumes', false]].forEach(([id, on]) => {
        one.at(model.moments(start)[id], start);
        assert.deepEqual(signs.map((made) => made.visible), [on, on, on, on], id);
    });
    one.scene.dispose();
});

// What follows was asked for by the first reading (dev-docs phenomena/physics/electrolysis/READING.md). It asks the picture itself.

const TONE = {electron: 0x52e3cb, sodium: 0xa678de, sulfur: 0xe2bd2c, bubble: 0xffffff};

/** The places and sizes of what a drawn swarm shows, of all in a node that have this colour. */
const swarms = (one, node, tone) => {
    const matrix = new one.THREE.Matrix4();
    const found = [];
    node.traverseVisible((o) => {
        if (o.isInstancedMesh && o.material.color.getHex() === tone && o.geometry.type === 'SphereGeometry') {
            for (let i = 0; i < o.count; i++) {
                o.getMatrixAt(i, matrix);
                if (matrix.elements[0] > 1e-6) {
                    found.push({x: matrix.elements[12], y: matrix.elements[13], size: matrix.elements[0], i});
                }
            }
        }
    });
    return found;
};

/** All settings, and moments all through the run, also rounded to a millionth as the room does. */
const FINE = Array.from({length: 449}, (_, i) => Math.round(i / 449 * 1e6) / 1e6);
const times = (v) => [...FINE, ...Object.values(model.moments(v)).map((at) => Math.round(at * 1e6) / 1e6)];

test('reading 2: no electron is drawn without a current, with any setting', async() => {
    const one = await built('electrolysis');
    ALL.forEach((v) => times(v).forEach((turn) => {
        one.at(turn, v);
        const [flows, count] = [v.current > 0 && turn * 56 >= 4 && turn * 56 < 44, swarms(one, one.parent, TONE.electron).length];
        assert.ok(flows ? count > 0 : count === 0, `${count} electrons at ${turn * 56} s, ${JSON.stringify(v)}`);
    }));
    one.scene.dispose();
});

check('C12', 'no gas gathers before a bubble has arrived, and bubbles rise as fast as is said', async() => {
    const one = await built('electrolysis');
    ALL.filter((v) => v.current).forEach((v) => ['hydrogen', 'oxygen'].forEach((gas) => {
        const node = one.scene.nodes[gas];
        const bubbles = (time) => {
            one.at(time / 56, v);
            return swarms(one, node, TONE.bubble).filter((b) => b.y > 0);
        };
        let highest = 0;
        for (let time = 4; time < 10; time += 0.02) {
            highest = Math.max(highest, ...bubbles(time).map((b) => b.y));
            if (node.children[0].visible) {
                break;
            }
        }
        const top = node.children[0].position.y;
        // (In 0.02 s a bubble rises 1.3 cm of the picture.)
        assert.ok(highest > top - 0.02, `the gas has its surface at ${top}, the highest bubble has come to ${highest}`);
        // 21.28 cm/s, three times as large, 15 times faster and 15 times slower.
        const [before, after] = [bubbles(20), bubbles(20.01)];
        const steps = before.map((b) => after.map((a) => a.y - b.y).filter((d, k) => Math.hypot(after[k].x - b.x) < 1e-6 && d > 0)).flat();
        assert.ok(steps.some((d) => Math.abs(d / 0.01 / 0.03 - 21.28) < 0.1), `${steps.map((d) => d / 0.01 / 0.03)}`);
        // The last ones arrive before the volumes are read, and all of the gas is there.
        assert.equal(bubbles(model.moments(v).volumes * 56).length, 0);
        near(model.measure(at('volumes', v))[gas], volume(gas, v.current * 600), 1e-9);
    }));
    one.scene.dispose();
});

test('reading 4: the close-ups are there before a run and while current flows, not afterwards; the ions of the salt always', async() => {
    const one = await built('electrolysis');
    const waters = (id) => swarms(one, one.scene.nodes[id], 0xd63c30).length;
    ALL.forEach((v) => times(v).forEach((turn) => {
        one.at(turn, v);
        const [sodium, sulfate] = [swarms(one, one.scene.nodes.sodium, TONE.sodium).length, swarms(one, one.scene.nodes.sulfate, TONE.sulfur).length];
        // (One may just come in at one edge and go out at the other.)
        assert.ok(sodium >= 7 && sulfate >= 3, `${sodium} and ${sulfate} ions at ${turn * 56} s, ${JSON.stringify(v)}`);
        const time = turn * 56;
        const seen = ['atcathode', 'atanode'].map(waters);
        if (time < 4 || !v.current) {
            assert.deepEqual(seen, [4, 2], `at ${time} s, ${JSON.stringify(v)}`);
        }
        if (v.current && time > 44) {
            // Neither water, as if the ions had become water again, nor an empty window, nor a line to one.
            let shown = 0;
            ['atcathode', 'atanode'].forEach((id) => one.scene.nodes[id].traverseVisible((o) => {
                shown += o.isMesh ? 1 : 0;
            }));
            assert.equal(shown, 0, `${shown} pieces of the close-ups at ${time} s, ${JSON.stringify(v)}`);
        } else {
            assert.ok(['atcathode', 'atanode'].every((id) => one.scene.nodes[id].children[0].visible), `at ${time} s`);
        }
    }));
    ALL.filter((v) => v.current).forEach((v) => FINE.forEach((turn) => {
        const s = model.state(turn, v);
        assert.equal(s.covered, Math.min(s.levels.left, s.levels.right) >= 6.5);
    }));
    one.scene.dispose();
});

test('reading 4 again: the bubble in a close-up lies round its molecules, on the metal at first', () => {
    Array.from({length: 1000}, (_, i) => round(i / 1000)).forEach(({cathode, anode}, i) => {
        // Hydrogen: the third atom of each water; oxygen: every third from the first.
        [[cathode, (_, k) => k % 3 === 2, 0.55], [anode, (one) => one.kind === 'O', 0.8]].forEach(([{atoms, bubble}, own, size]) => {
            assert.ok(!bubble.r || bubble.y - bubble.r > -1e-9);
            atoms.filter(own).filter(() => bubble.r > 0).forEach((one) =>
                assert.ok(Math.hypot(one.x, one.y - bubble.y) + size < bubble.r + 0.05, `outside at ${i / 1000}`));
        });
        assert.ok(i < 760 || (cathode.bubble.r > 2 && anode.bubble.r > 2), `no bubble at ${i / 1000}`);
    });
});

check('C13', 'the beaker holds all of the solution', async() => {
    const one = await built('electrolysis');
    const matrix = new one.THREE.Matrix4();
    // Upright and lying rods of radius and length 1, made larger: their volume in real cm³ is that of the matrix, times pi.
    const all = (made) => Array.from({length: made.count}, (_, i) => {
        made.getMatrixAt(i, matrix);
        return Math.abs(matrix.determinant()) * Math.PI / 0.03 ** 3;
    }).reduce((sum, x) => sum + x, 0);
    const beaker = one.scene.nodes.solution.children.filter((o) => o.isInstancedMesh)[1];
    ALL.filter((v) => v.current).forEach((v) => {
        one.at(model.moments(v).rest, v);
        const first = all(one.scene.nodes.solution.children[0]);
        one.at(model.moments(v).mixed || 52.2 / 56, v);
        assert.ok(Math.abs(all(beaker) / first - 1) < 0.03, `${first} cm³ in the tubes, ${all(beaker)} in the beaker`);
        assert.equal(all(one.scene.nodes.solution.children[0]), 0);
        // On the way none is lost either.
        [48.5, 49, 49.7, 50.5, 51.5, 51.9].forEach((time) => {
            one.at(time / 56, v);
            const now = all(one.scene.nodes.solution.children[0]) + all(beaker);
            assert.ok(Math.abs(now / first - 1) < 0.03, `${now} cm³ of ${first} at ${time} s`);
        });
    });
    one.scene.dispose();
});

check('C14', 'the charges that are drawn at each metal add up to the same all through a round', async() => {
    [...STEPS, 0.359, 0.36, 0.361, 0.429, 0.43, 0.431, 0.5, 0.999].forEach((u) => [['cathode', -4], ['anode', 0]].forEach(([id, wanted]) => {
        const {ions, electrons} = round(u)[id];
        assert.equal([...ions, ...electrons].reduce((sum, one) => sum + one.sign, 0), wanted, `${id} at ${u}`);
    }));
});

test('reading 1: the clip is shut while the current runs and open for the mixing; open tubes have one level', async() => {
    const one = await built('electrolysis');
    const [upper, lower] = one.scene.nodes.clip.children;
    ALL.forEach((v) => FINE.forEach((turn) => {
        const s = model.state(turn, v);
        assert.equal(s.clip, v.current > 0 && turn * 56 > 49, `${turn * 56}`);
        assert.ok(!(s.clip || s.taps) || !s.flows);
        if (s.clip) {
            assert.ok(s.levels.left === s.levels.right && (s.levels.middle === s.levels.left || s.levels.left === 35));
        }
    }));
    const gap = (id) => {
        one.at(model.moments(start)[id], start);
        return upper.position.y - lower.position.y;
    };
    assert.ok(gap('volumes') < 0.005 && gap('cathode') < 0.005 && gap('mixed') > 0.02);
    one.scene.dispose();
});

test('reading 11: a sign on each ion of the salt', async() => {
    const one = await built('electrolysis');
    one.at(0.4);
    [['sodium', 8], ['sulfate', 4]].forEach(([id, count]) => assert.ok(one.scene.nodes[id].children.some((o) => o.isInstancedMesh
        && o.count === count && o.geometry.type === 'BufferGeometry')));
    one.scene.dispose();
});

/**
 * Each sentence of the cards, and what it says of the state s: true always, unless the card says when. A sentence that isn't here, or a
 * claim that holds only with a current and doesn't say so, fails.
 */
const doing = (s, id) => s[id === 'cathode' ? 'left' : 'right'] !== undefined && s.flows && s.close[id].atoms.length > 0;
const CLAIMS = [
    [/joined to the minus pole/, () => true], [/joined to the plus pole/, () => true],
    [/water (gives|takes) up electrons here|Here water (gives|takes) up/, (s) => s.flows],
    [/Hydrogen forms, and bubbles|Hydrogen rises/, (s) => doing(s, 'cathode')], [/Oxygen forms, and bubbles|Oxygen rises/, (s) => doing(s, 'anode')],
    [/→ O₂ \+ 4 H⁺|→ 2 H₂ \+ 4 OH⁻/, (s) => s.flows], [/electrons (go into|come out of) the metal/, (s) => s.flows],
    [/leaves as gas/, (s) => s.flows], [/bound to water: H⁺/, () => true],
    [/both solutions (are let|run together)/, (s) => s.mixed && s.beaker > 6.6], [/As many H⁺ as OH⁻/, (s) => s.products.hydroxide === s.products.hydrogenion],
    [/^Shut while.*solution stays/, (s) => !s.clip], [/^Shut while.*gas stays|^Closed during/, (s) => !s.taps],
    [/it is opened, and all/, (s) => s.clip && s.levels.middle === 0], [/they are opened/, (s) => s.taps && s.gases.hydrogen === 0],
    [/twice as much hydrogen as oxygen is formed|^Twice the volume/, (s) => s.charge > 0], [/half as much oxygen|^Half the volume/, (s) => s.charge > 0],
    [/not steam/, () => true], [/open at the top/, () => true], [/pushes solution out of them|gases push solution/, (s) => s.levels.middle > 37.1],
    [/they drift towards/i, (s) => s.flows], [/not used up/, (s) => s.ions.sodium.length === 8 && s.ions.sulfate.length === 4], [/two sodium ions for each/, () => true],
    [/only water is\.|^Only water is/, (s) => s.flows], [/turns blue at/, (s) => s.flows],
    [/direct current/i, () => true], [/takes electrons from the anode/, (s) => s.flows], [/makes the cathode negative/, (s) => s.flows],
    [/equally wide/, () => true], [/joined at the bottom/, () => true],
    [/electrons move/i, (s) => s.flows], [/In the solution ions carry/, (s) => s.flows],
];

test('reading 6: every card is true with every setting and at every moment, at rest too', () => {
    const php = readFileSync(new URL('../../sim/phenomena/lang/en/vrroomsim_phenomena.php', import.meta.url), 'utf8');
    const cards = [...php.matchAll(/parttext_electrolysis_(\w+)'\] = '(.*)';/g)].map(([, id, text]) => [id, text]);
    assert.equal(cards.length >= 15, true);
    const states = ALL.flatMap((v) => times(v).map((turn) => [turn, v, model.state(turn, v)]));
    cards.forEach(([id, card]) => {
        // What a card says after "While current flows" or "After a run" is said of that time, until its end.
        let when = () => true;
        card.split(/(?<=[.;]) (?=[A-Z0-9a-z])/).forEach((sentence) => {
            if (/while (current|gas)/i.test(sentence)) {
                when = /while gas/i.test(sentence) ? (s) => s.gases.hydrogen > 0 : (s) => s.flows;
            } else if (/after a run/i.test(sentence)) {
                when = (s) => s.mixed;
            }
            const own = CLAIMS.filter(([says]) => says.test(sentence));
            assert.ok(own.length > 0 || !/current|electron|drift|gas|rise|run/i.test(sentence), `${id}: nobody has asked whether "${sentence}" is true`);
            own.forEach(([, is]) => states.filter(([, , s]) => when(s)).forEach(([turn, v, s]) =>
                assert.ok(is(s), `${id}: "${sentence}" at ${turn * 56} s, ${JSON.stringify(v)}`)));
        });
    });
});

test('every readout and every moment is true with every setting', () => {
    ALL.forEach((v) => {
        const wide = Math.PI * 0.95 ** 2;
        times(v).forEach((turn) => {
            const [s, shown] = [model.state(turn, v), model.shows(v, turn)];
            const out = model.measure(s);
            const what = `${turn * 56} s, ${JSON.stringify(v)}`;
            [['left', s.levels.left], ['right', s.levels.right]].forEach(([side, level], i) => {
                const gas = {cathode: 'hydrogen', anode: 'oxygen'}[s[side]];
                assert.equal(out[side], s.flows ? {hydrogen: 1, oxygen: 2}[gas] : 0, what);
                // The volume that is said is the one that stands in the tube.
                if (shown.includes(gas)) {
                    near((35 - level) * wide, out[gas], 1e-6, what);
                }
                // The colour that is said is the one that is seen at the electrode.
                const tone = out[i ? 'rightcolour' : 'leftcolour'];
                assert.equal(tone, !v.indicator ? 0 : s.turned < 0.5 ? 1 : gas === 'hydrogen' ? 2 : 3, what);
            });
            assert.equal(shown.includes('mixture'), v.current > 0 && turn * 56 >= 48);
            assert.ok(out.mixture === null || s.levels.middle === 0, what);
            assert.equal(shown.includes('charge'), v.current > 0);
            near(out.charge, v.current * out.minutes * 60, 1e-9);
        });
        // The moments, rounded.
        const then = (id) => {
            const at = model.moments(v)[id];
            return at === undefined ? null : model.state(Math.round(at * 1e6) / 1e6, v);
        };
        const is = {rest: (s) => !s.flows && s.charge === 0, on: (s) => s.flows && s.turned === 0,
            cathode: (s) => s.flows && s.close.cathode.there.hydrogen === 2 && s.seen === 1, anode: (s) => s.flows && s.close.anode.there.oxygen === 1 && s.seen === 1,
            colours: (s) => s.turned === 1 && s.zones.left.from === 0 && s.zones.right.from === 0 && v.indicator === 1,
            volumes: (s) => !s.flows && Math.abs(s.gases.hydrogen - 2 * s.gases.oxygen) < 1e-9 && s.gases.oxygen > 3, mixed: (s) => s.mixed && v.indicator === 1};
        Object.entries(is).forEach(([id, holds]) => {
            const s = then(id);
            assert.ok(s === null || holds(s), `${id}, ${JSON.stringify(v)}`);
        });
        assert.equal(then('volumes') !== null, v.current > 0);
    });
});
