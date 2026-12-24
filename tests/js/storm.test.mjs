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
 * A storm (vrroomruntime_builtin/storm): one soft flash far off every several seconds and its thunder after it, neither for
 * somebody who asks for less movement; and what a wind carries (weather.js).
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const {createStorm, flashOf, lightAt} = await import('../../runtime/builtin/amd/src/storm.js');
const {KINDS, createWeather} = await import('../../runtime/builtin/amd/src/weather.js');

test('lightning is a slow swell, one in about ten seconds, and dark in between', () => {
    for (let n = 0; n < 200; n++) {
        const gap = flashOf(n + 1).at - flashOf(n).at;
        assert.ok(gap >= 7 && gap <= 13, `${gap} s`);
        assert.ok(flashOf(n).thunder - flashOf(n).at >= 1.5 && flashOf(n).thunder < flashOf(n + 1).at);
    }
    let before = 0;
    let ups = 0;
    for (let t = 0; t < 100; t += 1 / 60) {
        const {light} = lightAt(t);
        assert.ok(light >= 0 && light <= 1);
        assert.ok(Math.abs(light - before) < 0.035, `no flicker at ${t}: ${light - before} in a frame`);
        ups += light > 0.5 && before <= 0.5 ? 1 : 0;
        before = light;
    }
    assert.equal(ups, 10, 'one rise for each of ten flashes');
});

test('it stands far off round the visitor, thunders once a flash, and with less movement does neither', () => {
    const parent = new THREE.Group();
    let reduced = false;
    let claps = 0;
    const storm = createStorm(THREE, {parent: parent, reduced: () => reduced, thunder: () => {
        claps++;
    }});
    const first = flashOf(0);
    storm.update(first.at + 0.8, {x: 50, z: -20});
    assert.equal(storm.object.visible, true);
    assert.ok(Math.abs(Math.hypot(storm.object.position.x - 50, storm.object.position.z + 20) - 140) < 1e-6);
    for (let t = first.at + 0.8; t < flashOf(1).at; t += 0.1) {
        storm.update(t, null);
    }
    assert.equal(claps, 1);
    assert.equal(storm.object.visible, false);
    reduced = true;
    storm.update(flashOf(1).at + 0.8, null);
    assert.equal(storm.object.visible, false);
    storm.update(flashOf(1).thunder + 0.1, null);
    assert.equal(claps, 1);
    reduced = false;
    storm.update(flashOf(9).thunder + 3, null);
    assert.equal(claps, 1, 'what was due while the page slept is not made up for');
    storm.dispose();
    assert.equal(parent.children.length, 0);
});

test('a storm falls in streaks that lean with the wind; mist, sand and ash go with it; rain falls straight as before', () => {
    const fall = (name) => createWeather(THREE, {weather: {name: name,
        particles: {area: {center: [0, 5, 0], size: [20, 10, 20]}, follow: true, keepout: []}}}).object;
    assert.ok(fall('storm').isLineSegments);
    assert.deepEqual(fall('rain').material.uniforms.wind.value.toArray(), [0, 0]);
    for (const name of ['storm', 'mist', 'sand', 'ash']) {
        assert.deepEqual(fall(name).material.uniforms.wind.value.toArray(), KINDS[name].wind);
    }
    // Light grains and dark ones: some of them show before any sky.
    for (const name of ['sand', 'ash']) {
        assert.ok('GRAINS' in fall(name).material.defines, name);
    }
    assert.ok(!('GRAINS' in fall('snow').material.defines));
    assert.ok('SOFT' in fall('mist').material.defines && fall('mist').isPoints);
});

test('what the far glow is drawn with is made ready as the storm begins, not as it first lights up', () => {
    const ready = [];
    const storm = createStorm(THREE, {parent: new THREE.Group(), reduced: () => false, thunder: () => null,
        compile: (object) => ready.push(object)});
    assert.deepEqual(ready.map((object) => object.uuid), [storm.object.uuid]);
});
