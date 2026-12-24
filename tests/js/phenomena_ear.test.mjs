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
import {coil, fromBase, height, idealGain, lag, pace, place, tone, turns, wave, width} from '../../sim/phenomena/amd/src/ear/model.js';
import {along} from '../../sim/phenomena/amd/src/ear/shape.js';

const {model, start} = await phenomenon('ear');

/** What the readouts say at a named moment. */
const at = (id, values = {}) => {
    const v = Object.assign({}, start, values);
    return model.measure(model.state(model.moments(v)[id], v), v);
};

const near = (value, wanted, off, what = '') => assert.ok(Math.abs(value - wanted) <= off, `${what} ${value}, not ${wanted}`);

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

check('C6', 'from base to tip a right cochlea is a right-handed screw, a left one a left-handed one', () => {
    // The turn from one place to the next about the way the coil climbs: above 0 is a right-handed screw.
    const hand = (side) => {
        const list = Array.from({length: 200}, (_, i) => coil(1 - i / 199, side));
        return list.slice(1).map((b, i) => (list[i][0] * b[1] - list[i][1] * b[0]) * (b[2] - list[i][2]));
    };
    assert.ok(hand('right').every((x) => x > 0));
    assert.ok(hand('left').every((x) => x < 0));
});

check('C7', 'the coil makes between 2.5 and 2.75 turns', () => {
    let angle = 0;
    for (let i = 0; i < 2000; i++) {
        const [a, b] = [coil(1 - i / 2000), coil(1 - (i + 1) / 2000)];
        angle += Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]);
    }
    near(angle / 2 / Math.PI, turns(), 1e-6);
    assert.ok(turns() >= 2.5 && turns() <= 2.75);
});

check('C9', 'the wave runs from the base to the tip, for every tone', () => {
    ALL.forEach((f) => {
        for (let x = 0.98; x > place(f); x -= 0.02) {
            assert.ok(lag(x, f) > lag(x + 0.02, f), `${f} Hz at ${x}`);
        }
    });
    // One crest, followed in the drawn wave: later is nearer the tip.
    let crest = 0.95;
    for (let swings = 2.35; swings < 3.5; swings += 0.05) {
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

test('the coil is as long as the membrane, equal steps on it are equal lengths, and it fits the size measured', () => {
    const list = Array.from({length: 2001}, (_, i) => coil(i / 2000));
    const step = list.slice(1).map((b, i) => Math.hypot(...b.map((x, k) => x - list[i][k])));
    near(step.reduce((a, b) => a + b, 0), 35, 1);
    near(Math.max(...step) / Math.min(...step), 1, 0.2);
    assert.ok(Math.max(...list.map(([x, y]) => Math.hypot(x, y))) * 2 < 9.7);
    assert.ok(Math.max(...list.map((c) => c[2])) < 3.8);
});

test('each named moment shows what its name says', () => {
    const s = (id, values = {}) => {
        const v = Object.assign({}, start, values);
        return model.state(model.moments(v)[id], v);
    };
    assert.ok(s('pressure').eardrum > 0);
    assert.deepEqual([at('windows').oval, at('windows').round], [1, 2]);
    model.TONES.forEach((f, tone) => {
        // Only near the base at first; then highest at the tone's own place.
        const [first, peak] = [s('start', {tone}).membrane, s('peak', {tone}).membrane];
        const places = first.map((_, i) => i / (first.length - 1));
        const middle = (list) => list.reduce((sum, x, i) => sum + Math.abs(x) * places[i], 0)
            / list.reduce((sum, x) => sum + Math.abs(x), 0);
        assert.ok(middle(first) > place(f), `${f} Hz starts at ${middle(first)}`);
        const top = places.reduce((best, _, i) => (Math.abs(peak[i]) > Math.abs(peak[best]) ? i : best), 0);
        near(places[top], place(f), 0.03, `${f} Hz`);
    });
    assert.equal(at('channels').channels, 1);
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
        const there = Array.from({length: 2000}, (_, i) => model.state(0.35 + i * 0.5 / 2000, v).membrane[spot]);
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

test('with two tones too, the named moments show what their names say', () => {
    for (let tone = 0; tone < 11; tone++) {
        for (let second = 1; second < 12; second++) {
            assert.deepEqual([at('windows', {tone, second}).oval, at('windows', {tone, second}).round], [1, 2], `${tone} ${second}`);
        }
    }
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

test('in the picture the coil climbs as a right-handed screw from the base to the tip', () => {
    const path = Array.from({length: 101}, (_, i) => along(1 - i / 100)).map(({outer}) => new THREE.Vector3(...outer));
    const c = middle(path);
    const area = new THREE.Vector3();
    path.slice(1).forEach((p, i) => area.add(path[i].clone().sub(c).cross(p.clone().sub(c))));
    assert.ok(path.at(-1).clone().sub(path[0]).dot(area.normalize()) > 1);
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
    assert.ok(at('pinna').x < at('canal').x && at('canal').x < at('eardrum').x && at('eardrum').x < at('stapes').x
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
