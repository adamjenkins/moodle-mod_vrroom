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
 * The ear: the Checks of its fact sheet (dev-docs phenomena/facts/18-ear.md), each by its number there.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/phenomena_ear.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {built, check, phenomenon} from './support/phenomenon.mjs';
import * as ear from '../../sim/phenomena/amd/src/ear/model.js';
import * as shape from '../../sim/phenomena/amd/src/ear/shape.js';

const {fromBase, height, idealGain, lag, pace, place, tone, wave, width} = ear;
const {along} = shape;
const {model, start} = await phenomenon('ear');

/** As the room rounds a moment (exhibit.js, SIM_ROUND). */
const rounded = (turn) => Math.round(turn * 1e6) / 1e6;

/** Every choice of tones and loudness. */
const EVERY = Array.from({length: 11 * 12 * 4}, (_, i) => ({tone: i % 11, second: Math.floor(i / 11) % 12,
    loudness: 0.25 * (1 + Math.floor(i / 132)), unrolled: 0}));

/** What the readouts say at a named moment. */
const at = (id, values = {}) => {
    const v = Object.assign({}, start, values);
    return model.measure(model.state(rounded(model.moments(v)[id]), v), v);
};

const near = (value, wanted, off, what = '') => assert.ok(Math.abs(value - wanted) <= off,
    `${what} ${value}, not ${wanted}`);

/** Tones over the whole range of hearing. */
const ALL = Array.from({length: 61}, (_, i) => 20 * 1000 ** (i / 60));

check('C1', 'the map of tones: 19.8 Hz at the tip, 1,710 Hz in the middle, 20,677 Hz at the base', () => {
    [[0, 19.8], [0.5, 1710], [1, 20677]].forEach(([x, f]) => near(tone(x), f, f / 100));
});

check('C2', '1,000 Hz peaks 21.0 mm from the base, 8,000 Hz 6.8 mm', () => {
    near(fromBase(1000), 21, 0.1);
    near(fromBase(8000), 6.8, 0.1);
});

check('C3', 'the higher of two tones peaks nearer the base, as the drawn wave does', () => {
    const highest = ALL.map((f) => {
        const places = Array.from({length: 2001}, (_, i) => i / 2000);
        return places.reduce((best, x) => (height(x, f) > height(best, f) ? x : best), 0);
    });
    ALL.forEach((f, i) => {
        near(highest[i], place(f), 0.0006);
        assert.ok(!i || fromBase(f) < fromBase(ALL[i - 1]));
    });
});

check('C4', 'the round window goes out as far as the oval window goes in', () => {
    let most = 0;
    for (let turn = 0; turn < 2; turn += 0.003) {
        const s = model.state(turn, start);
        assert.equal(s.round + s.oval, 0);
        most = Math.max(most, s.oval);
    }
    assert.ok(most > 0.5, 'the windows move at all');
});

check('C5', 'the membrane is 0.5 mm wide at the tip and 0.1 mm at the base', () => {
    near(width(0), 0.5, 1e-9);
    near(width(1), 0.1, 1e-9);
});

check('C9', 'the wave runs from the base to the tip, for every tone', () => {
    ALL.forEach((f) => {
        for (let x = 0.98; x > place(f); x -= 0.02) {
            assert.ok(lag(x, f) > lag(x + 0.02, f), `${f} Hz at ${x}`);
        }
    });
    // One crest, followed in the drawn wave: later is nearer the tip.
    let crest = 0.95;
    for (let swings = 2.55; swings < 3.7; swings += 0.05) {
        const level = (x) => wave(x, 500, swings) / height(x, 500);
        const next = Array.from({length: 241}, (_, i) => Math.min(1, crest - 0.12 + i / 1000))
            .reduce((best, x) => (level(x) > level(best) ? x : best));
        assert.ok(next < crest, `the crest at ${next} after ${swings} vibrations, before that at ${crest}`);
        crest = next;
    }
    assert.ok(crest < 0.6);
});

check('C10', 'the small bones and the eardrum would raise the pressure 26 to 27 times if nothing were lost', () => {
    assert.ok(idealGain() >= 26 && idealGain() <= 27);
});

/** When within one vibration the membrane at the base is farthest to the tympanic side; the stapes is farthest in at 0.25. */
const lowest = (f) => Array.from({length: 1000}, (_, i) => i / 1000)
    .reduce((best, t) => (wave(1, f, 3 + t) < wave(1, f, 3 + best) ? t : best));

check('C11', 'the base goes to the tympanic side while the stapes moves in, at the lowest tones when it is farthest out', () => {
    // Fastest inward is at 0 (or 1), farthest out at 0.75.
    [1000, 5000].forEach((f) => near((lowest(f) + 0.5) % 1, 0.5, 0.002, `${f} Hz`));
    [20, 100].forEach((f) => near(lowest(f), 0.75, 0.002, `${f} Hz`));
    assert.ok(lowest(150) > 0.8 && lowest(150) < 0.95, `150 Hz: ${lowest(150)}`);
    // No jump: over the passage the time goes on in small steps.
    const list = Array.from({length: 121}, (_, i) => (lowest(80 * 4 ** (i / 120)) + 0.5) % 1);
    list.slice(1).forEach((x, i) => assert.ok(x - list[i] > -0.0011 && x - list[i] < 0.01, `${list[i]} to ${x}`));
});

check('C12', 'the base moves visibly for every tone', () => {
    model.TONES.forEach((f, tone) => {
        const v = {tone, second: 0, loudness: 1, unrolled: 0};
        const swing = Math.max(...Array.from({length: 100}, (_, i) => Math.abs(model.state(0.3 + i / 1000, v).membrane[140])));
        assert.ok(swing > 0.12, `${f} Hz: ${swing}`);
    });
});

test('with every choice of tones each moment that is offered is true, rounded as the room does and a little off', () => {
    const places = Array.from({length: 141}, (_, i) => i / 140);
    let both = 0;
    EVERY.forEach((v) => {
        const moments = model.moments(v);
        const tones = model.sounding(v);
        const two = tones.length > 1 && tones[0] !== tones[1];
        assert.equal(['pressure', 'windows', 'start', 'channels'].every((id) => id in moments), true);
        assert.ok(two || (moments.peak && !('peak2' in moments)));
        // Cause before effect, in the time as in the list.
        const order = ['pressure', 'windows', 'start', 'peak'].filter((id) => id in moments).map((id) => moments[id]);
        assert.ok(order.every((turn, i) => !i || turn > order[i - 1] + 1e-4), `${JSON.stringify(v)}: ${order}`);
        both += two && moments.peak && moments.peak2 ? 1 : 0;
        Object.entries(moments).forEach(([id, turn]) => [-1e-6, 0, 1e-6].forEach((off) => {
            const s = model.state(rounded(turn) + off, v);
            const m = model.measure(s, v);
            const what = `${id} ${JSON.stringify(v)}`;
            if (id === 'pressure') {
                // It is in, and still goes in.
                assert.ok(s.eardrum > 0.02 && model.state(turn + 0.0005, v).eardrum > s.eardrum, what);
            } else if (id === 'windows') {
                assert.deepEqual([m.oval, m.round], [1, 2], what);
            } else if (id === 'channels') {
                assert.equal(m.channels, 1, what);
            } else if (id === 'start') {
                // One sees it move there, and nothing far away is higher than the wave gets later.
                const farther = s.membrane.filter((x, i) => places[i] < Math.min(...tones.map(place)) - 0.1);
                assert.ok(Math.abs(s.membrane[140]) / v.loudness > 0.05 / tones.length, `${what}: ${s.membrane[140]}`);
                assert.ok(farther.every((x) => Math.abs(x) < 0.01), what);
                const [base, rest] = [s.membrane.slice(126), s.membrane.slice(0, 126)].map((l) => Math.max(...l.map(Math.abs)));
                assert.ok(base > rest, `${what}: ${base} at the base, ${rest} farther in`);
            } else {
                const x = place(tones[id === 'peak' ? 0 : 1]);
                const y = (k) => Math.abs(s.membrane[Math.max(0, Math.min(140, Math.round(k * 140)))]);
                assert.ok(y(x) * tones.length > 0.7 * v.loudness, `${what}: ${y(x)}`);
                assert.ok((x > 0.96 || y(x + 0.035) < y(x)) && (x < 0.035 || y(x - 0.035) < y(x)), what);
            }
        }));
    });
    // Only the lowest tones lie so close that two waves make one.
    assert.ok(both / 4 >= 104, `${both / 4} of 110 pairs`);
});

test('where the wave starts, the base is seen moving and nothing farther in', () => {
    model.TONES.forEach((f, tone) => {
        const v = {tone, second: 0, loudness: 1, unrolled: 0};
        const {membrane} = model.state(rounded(model.moments(v).start), v);
        const most = Math.max(...membrane.map(Math.abs));
        assert.ok(most === Math.max(...membrane.slice(126).map(Math.abs)), `${f} Hz: highest elsewhere`);
        assert.ok(membrane.every((x, i) => i > 98 || Math.abs(x) < most / 3), `${f} Hz`);
        assert.ok(most > 0.12, `${f} Hz: ${most}`);
    });
});

test('no readout says what is not there: no higher tone without two different ones, and the slowing is the tone\'s own', () => {
    EVERY.filter((v) => v.loudness === 1).forEach((v) => {
        const tones = model.sounding(v);
        const m = model.measure(model.state(0.3, v), v);
        const two = tones.length > 1 && tones[0] !== tones[1];
        assert.equal(m.ratio === null, !two);
        assert.equal(m.ratiodrawn === null, !two);
        assert.ok(!two || (m.ratio > 1 && m.ratiodrawn > 1 && m.ratiodrawn <= m.ratio));
        // Two seconds for a vibration of the lowest tone: 40 times slower at 20 Hz, 40,000 times at 20,000 Hz.
        near(1 / (model.real(v) * model.rate(v)), 2 * Math.min(...tones), 1e-6);
    });
});

check('C13', 'some channels are open at rest, more when the hairs bend to the tallest, none only when they bend away', () => {
    const v = Object.assign({}, start);
    const seen = new Set();
    for (let turn = 0; turn < 1; turn += 0.001) {
        const s = model.state(turn, v);
        const {channels} = model.measure(s, v);
        seen.add(channels);
        assert.ok(channels !== 2 || s.bundle.bend < 0);
        assert.ok(channels !== 1 || s.bundle.bend > 0);
    }
    assert.equal(model.measure(model.state(0, v), v).channels, 0);
    assert.deepEqual([...seen].sort(), [0, 1, 2]);
});

test('two tones make two peaks', () => {
    const v = Object.assign({}, start, {tone: 2, second: 9});
    const s = model.state(0.5, v);
    assert.deepEqual(s.peaks.map((p) => p.f), [100, 8000]);
    near(s.peaks[0].mm, 32.1, 0.1);
    near(s.peaks[1].mm, 6.8, 0.1);
});

test('of two tones the higher vibrates faster, as much as in reality while one can follow it, and always in the right order', () => {
    // How often the membrane at a tone's own place goes through its middle upward.
    const often = (tone, second) => {
        const v = Object.assign({}, start, {tone, second: second + 1});
        const spot = Math.round(place(model.TONES[tone]) * 140);
        const there = Array.from({length: 2000}, (_, i) => model.state(0.3 + i * 0.4 / 2000, v).membrane[spot]);
        return there.filter((x, i) => i && x > 0 && there[i - 1] <= 0).length;
    };
    // 500 and 2,000 Hz: four to one, as it is. (Each is asked at its own place, the other sounding.)
    assert.equal(Math.round(often(6, 4) / often(4, 6)), 4);
    // 100 and 8,000 Hz: still visibly faster.
    assert.ok(often(8, 2) > 4 * often(2, 8));
    [1, 2, 2.5, 4].forEach((ratio) => assert.equal(pace(ratio), ratio));
    const paces = Array.from({length: 61}, (_, i) => pace(1000 ** (i / 60)));
    assert.ok(paces.every((x, i) => !i || x > paces[i - 1]));
    near(paces[60], 6, 1e-9);
});

/** The picture, for what only it can get wrong. */
const drawn = await built('ear');
const {THREE} = drawn;

/** All points of a part as it stands now, in the exhibit's metres. */
const points = (id) => {
    const list = [];
    drawn.scene.nodes[id].traverse((o) => {
        if (o.isMesh && !o.isInstancedMesh) {
            for (let i = 0; i < o.geometry.attributes.position.count; i++) {
                list.push(o.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(o.matrixWorld));
            }
        }
    });
    return list;
};

const middle = (list) => list.reduce((sum, p) => sum.add(p), new THREE.Vector3()).divideScalar(list.length);

/** The smallest distance between two parts, in mm. */
const gap = (a, b) => {
    const [one, two] = [points(a), points(b)];
    return Math.min(...one.filter((_, i) => i % 2 === 0).map((p) => two.reduce((least, q) => Math.min(least, p.distanceTo(q)), 9))) / 0.025;
};

check('C8', 'in the picture each part of the chain touches the next, and only the next', () => {
    drawn.at(0);
    const chain = ['canal', 'eardrum', 'malleus', 'incus', 'stapes', 'ovalwindow'];
    chain.slice(1).forEach((id, i) => assert.ok(gap(chain[i], id) < 0.5, `${chain[i]} to ${id}: ${gap(chain[i], id)} mm`));
    [['eardrum', 'stapes'], ['malleus', 'stapes'], ['malleus', 'ovalwindow'], ['incus', 'ovalwindow']]
        .forEach(([a, b]) => assert.ok(gap(a, b) > 0.8, `${a} to ${b}: ${gap(a, b)} mm`));
    // Here the incus comes near the eardrum, but not as near as the malleus.
    assert.ok(gap('eardrum', 'incus') > 0.6 && gap('eardrum', 'malleus') < 0.1);
});

check('C6', 'the drawn coil climbs as a right-handed screw from the base to the tip, as in a right ear', () => {
    const path = Array.from({length: 101}, (_, i) => along(1 - i / 100)).map(({outer}) => new THREE.Vector3(...outer));
    const c = middle(path);
    const area = new THREE.Vector3();
    path.slice(1).forEach((p, i) => area.add(path[i].clone().sub(c).cross(p.clone().sub(c))));
    assert.ok(path.at(-1).clone().sub(path[0]).dot(area.normalize()) > 1);
    // Its mirror image, a left ear's, is a left-handed one.
    const other = path.map((p) => new THREE.Vector3(-p.x, p.y, p.z));
    const [mid, round] = [middle(other), new THREE.Vector3()];
    other.slice(1).forEach((p, i) => round.add(other[i].clone().sub(mid).cross(p.clone().sub(mid))));
    assert.ok(other.at(-1).clone().sub(other[0]).dot(round.normalize()) < -1);
    // The tip looks forward, outward (the visitor's left) and a little down.
    assert.ok(area.z > 0.7 && area.x < -0.4 && area.y < 0 && area.y > -0.4, area.toArray().join(' '));
});

test('the membrane is drawn wider at the tip than at the base, in the coil and unrolled', () => {
    drawn.at(0, {unrolled: 1});
    const across = (geometry, i) => new THREE.Vector3().fromBufferAttribute(geometry.attributes.position, i * 5)
        .distanceTo(new THREE.Vector3().fromBufferAttribute(geometry.attributes.position, i * 5 + 4));
    const coil = drawn.scene.nodes.membrane.children[1].geometry;
    const flat = drawn.scene.nodes.strip.children[0].children[0].geometry;
    assert.ok(across(coil, 0) > across(coil, 140));
    near(across(flat, 0) / across(flat, 140), 5, 1e-3);
});

test('the round window lies below the oval one, the cochlea in front of the vestibule, the heads of the bones above the eardrum', () => {
    drawn.at(0);
    const at = (id) => middle(points(id));
    assert.ok(at('roundwindow').y < at('ovalwindow').y);
    assert.ok(at('tympani').z > at('vestibule').z && at('vestibuli').z > at('vestibule').z);
    const top = (id) => Math.max(...points(id).map((p) => p.y));
    assert.ok(top('malleus') > top('eardrum') && top('incus') > top('eardrum'));
    assert.ok(at('pinna').x < at('canalouter').x && at('canalouter').x < at('canal').x && at('canal').x < at('eardrum').x && at('eardrum').x < at('stapes').x
        && at('stapes').x < at('nerve').x);
});

test('when the eardrum goes in, handle and stapes go in too, and the round window goes out', () => {
    const v = {tone: 5};
    const {windows} = model.moments(Object.assign({}, start, v));
    const read = (turn) => {
        drawn.at(turn, v);
        const deepest = points('malleus').reduce((low, p) => (p.y < low.y ? p : low));
        return {malleus: deepest, stapes: middle(points('stapes')), eardrum: middle(points('eardrum')),
            round: middle(points('roundwindow')),
            lids: drawn.scene.nodes.strip.children[0].children.slice(4, 6).map((o) => o.position.x)};
    };
    const rest = read(0);
    const now = read(windows);
    ['malleus', 'stapes', 'eardrum'].forEach((id) => assert.ok(now[id].x > rest[id].x, id));
    // Out of the inner ear: away from the channel that ends there.
    const channel = points('tympani').filter((p) => p.distanceTo(rest.round) < 0.06);
    const out = rest.round.clone().sub(middle(channel));
    assert.ok(now.round.clone().sub(rest.round).dot(out) > 0);
    assert.ok(now.lids[0] > rest.lids[0] && now.lids[1] < rest.lids[1]);
});

test('the drawn wave is highest where the model says', () => {
    [2, 5, 8].forEach((tone) => {
        const v = Object.assign({}, start, {tone, unrolled: 1});
        drawn.at(model.moments(v).peak, v);
        const flat = drawn.scene.nodes.strip.children[0].children[0].geometry.attributes.position;
        let best = 0;
        for (let i = 0; i < 141; i++) {
            best = Math.abs(flat.getY(i * 5 + 2) - 0.27) > Math.abs(flat.getY(best * 5 + 2) - 0.27) ? i : best;
        }
        const needle = drawn.scene.nodes.strip.children[0].children.find((o) => o.visible
            && Math.abs(o.position.z - 0.31) < 1e-6);
        near(flat.getX(best * 5 + 2), needle.position.x, 0.02);
    });
});

check('C14', 'the ear canal is 25 mm long along its middle, and its drawn part goes on where the scan ends', () => {
    const {CANAL, SCANNED} = shape;
    const step = (list) => list.slice(1).reduce((sum, p, i) => sum + Math.hypot(...p.map((x, k) => x - list[i][k])), 0);
    near(step(CANAL), 25, 0.4);
    near(step(CANAL.slice(0, SCANNED + 1)), 11, 0.3);
    assert.ok(gap('canal', 'canalouter') < 0.7);
    // S-shaped: outward from the eardrum it goes back, forward, and back again.
    const turns = CANAL.slice(1).map((p, i) => Math.sign(p[2] - CANAL[i][2])).filter((x, i, all) => x && x !== all[i - 1]);
    assert.deepEqual(turns.slice(-3), [-1, 1, -1]);
});

test('one looks through the hole of the outer ear into the canal: the hole is as large as the canal and round its end', () => {
    const [x, y, z] = shape.CANAL.at(-1).map((a, i) => [0.11, 0.7, 0][i] + a * 0.025);
    const mesh = drawn.scene.nodes.pinna.children[0];
    mesh.updateWorldMatrix(true, false);
    mesh.material.side = THREE.DoubleSide;
    const open = (up, on) => new THREE.Raycaster(new THREE.Vector3(x - 1, y + up * 0.025, z + on * 0.025), new THREE.Vector3(1, 0, 0))
        .intersectObject(mesh).length === 0;
    for (let turn = 0; turn < 6.28; turn += 0.2) {
        assert.ok(open(3 * Math.cos(turn), 3 * Math.sin(turn)), `closed at ${turn}`);
        assert.ok(!open(9 * Math.cos(turn), 9 * Math.sin(turn)), `open at ${turn}`);
    }
});

check('C7', 'the drawn membrane goes round as often as the scanned channels, to the tip', () => {
    const path = Array.from({length: 401}, (_, i) => along(1 - i / 400));
    const axis = path.map(({up}) => new THREE.Vector3(...up)).reduce((sum, a) => sum.add(a), new THREE.Vector3()).normalize();
    let angle = 0;
    const across = path.map(({inner, outer}) => new THREE.Vector3(...outer).sub(new THREE.Vector3(...inner)).projectOnPlane(axis));
    across.slice(1).forEach((b, i) => {
        angle += across[i].angleTo(b);
    });
    near(angle / 2 / Math.PI, 2.46, 0.1);
});

test('the eardrum is held by a smooth ring, and no point of it lies outside', () => {
    drawn.at(0);
    const ring = shape.RING.map((p) => new THREE.Vector3(...p));
    const c = middle(ring);
    // Smooth: the way turns by no more than a round one's does, twice over.
    ring.forEach((p, i) => {
        const [a, b] = [ring.at(i - 1), ring[(i + 1) % ring.length]];
        assert.ok(p.clone().sub(a).angleTo(b.clone().sub(p)) < 2 * 2 * Math.PI / ring.length, `a corner at ${i}`);
    });
    const skin = drawn.scene.nodes.eardrum.children[0].geometry.attributes.position;
    for (let i = 0; i < skin.count; i++) {
        const p = new THREE.Vector3().fromBufferAttribute(skin, i);
        const far = p.distanceTo(c);
        const beside = ring.reduce((best, q) => (q.clone().sub(c).angleTo(p.clone().sub(c)) < best.clone().sub(c).angleTo(p.clone()
            .sub(c)) ? q : best));
        assert.ok(far < beside.distanceTo(c) + 0.45, `${far} mm from the middle, the ring ${beside.distanceTo(c)}`);
    }
});

test('potassium goes in at the two shorter rows, never at the tallest', () => {
    const ions = drawn.scene.nodes.potassium.children[0];
    const [cell, spot, m] = [drawn.scene.nodes.haircell, new THREE.Vector3(), new THREE.Matrix4()];
    const rows = cell.children.slice(2, 5);
    let entered = 0;
    for (let turn = 0.2; turn < 0.8; turn += 0.002) {
        drawn.at(turn);
        const tips = rows.map((row, r) => new THREE.Vector3(0, [0.055, 0.085, 0.12][r], 0).applyEuler(row.rotation).add(row.position));
        for (let i = 0; i < ions.count; i++) {
            ions.getMatrixAt(i, m);
            spot.setFromMatrixPosition(m).setZ(0);
            entered += Math.min(spot.distanceTo(tips[0]), spot.distanceTo(tips[1])) < 0.001 ? 1 : 0;
            assert.ok(spot.distanceTo(tips[2]) > 0.004, `at the tallest row at ${turn}`);
        }
    }
    assert.ok(entered > 0);
});

test('the wave has one colour that only gets stronger with the swing', () => {
    const v = Object.assign({}, start, {tone: 5});
    const moment = model.moments(v).peak;
    drawn.at(moment, v);
    const colour = drawn.scene.nodes.membrane.children[1].geometry.attributes.color;
    const list = model.state(moment, v).membrane.map((x, i) => [Math.abs(x), colour.getX(i * 5) + colour.getY(i * 5) + colour.getZ(i * 5)])
        .sort((a, b) => a[0] - b[0]);
    list.slice(1).forEach(([, light], i) => assert.ok(light >= list[i][1] - 1e-6));
});

test('the hair cell\'s line ends on the membrane, without a ball that could be taken for a tone\'s mark', () => {
    const thread = drawn.scene.nodes.haircell.children.at(-1);
    const p = thread.geometry.attributes.position;
    const all = Array.from({length: p.count}, (_, i) => new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(thread.matrixWorld));
    const lowest = all.reduce((low, q) => (q.y < low.y ? q : low));
    const end = all.filter((q) => q.distanceTo(lowest) < 0.02);
    // As thick as the line, and between the two edges of the membrane.
    const spot = along(0.72);
    const [inner, outer] = [spot.inner, spot.outer].map((a) => new THREE.Vector3(...a.map((x, i) => [0.11, 0.7, 0][i] + x * 0.025)));
    const line = new THREE.Line3(inner, outer);
    const part = line.closestPointToPointParameter(lowest, false);
    assert.ok(part > 0.4 && part < 0.95 && line.closestPointToPoint(lowest, true, new THREE.Vector3()).distanceTo(lowest) < 0.006,
        `at ${part}`);
    assert.ok(end.every((q) => q.distanceTo(new THREE.Line3(lowest, middle(all.filter((x) => x.distanceTo(lowest) < 0.03)))
        .closestPointToPoint(q, false, new THREE.Vector3())) < 0.006));
});

test('of the outer ear only the nearest surface is painted, after what is seen through it', () => {
    const [skin, first] = drawn.scene.nodes.pinna.children;
    assert.equal(first.geometry, skin.geometry);
    assert.ok(first.material.depthWrite && !first.material.colorWrite && first.material.transparent);
    assert.ok(first.renderOrder > 0 && skin.renderOrder > first.renderOrder);
    assert.deepEqual([first.position.toArray(), first.scale.toArray()], [skin.position.toArray(), skin.scale.toArray()]);
});
