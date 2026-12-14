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
 * Weather as a mood (DESIGN-weather-moods.md): the room's declared weather laid over its time of day (daylight.js
 * weatherOf, withWeather), and the falling rain, snow and leaves (weather.js): one draw call, a fixed budget, half in a
 * headset, nothing with reduced motion, nothing at all when the activity's weather is not declared.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test --test-timeout=60000
 * tests/js/weather.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../../runtime/builtin/amd/src/three-lazy.js';
import {createDaylight, weatherOf, withWeather, moodsOf} from '../../runtime/builtin/amd/src/daylight.js';
import {createWeather, countFor, buffersOf, KINDS, MAX_KEEPOUT} from '../../runtime/builtin/amd/src/weather.js';

const THREE = T.default || T;

const AREA = {center: [0, 8, 0], size: [40, 16, 40]};
const ENV = {
    sky: '#87ceeb',
    lights: [{type: 'ambient', intensity: 0.8}, {type: 'directional', intensity: 1, position: [1, 2, 3]}],
    weathers: [
        {name: 'rain', fog: {color: '#9aa4ac', near: 25, far: 220}, dim: 0.7, tint: {land: '#5f7a45'},
            particles: {area: AREA, follow: true, keepout: [{min: [-2, 0, -2], max: [2, 3, 2]}]}},
        {name: 'snow', tint: {land: '#ffffff'}, particles: {area: AREA}},
        {name: 'autumn'},
    ],
};

test('a weather is taken only when the activity chose it and the room declares it', () => {
    assert.equal(weatherOf(ENV, ''), null);
    assert.equal(weatherOf(ENV, 'hail'), null);
    assert.equal(weatherOf({sky: '#000000'}, 'rain'), null, 'a room without weathers: clear');
    const rain = weatherOf(ENV, 'rain');
    assert.equal(rain.name, 'rain');
    assert.equal(rain.dim, 0.7);
    assert.deepEqual(rain.fog.near, 25);
    assert.equal(rain.particles.follow, true);
    assert.deepEqual(rain.particles.keepout, [{min: [-2, 0, -2], max: [2, 3, 2]}]);
    assert.equal(weatherOf(ENV, 'autumn').particles, null, 'declared without a box: nothing falls');
});

test('laid over a look: the weather fog, its tint on top, the lights dimmed; no weather leaves the look as it is', () => {
    const look = moodsOf(Object.assign({}, ENV, {moods: [{name: 'day', tint: {land: '#ff0000', roof: '#00ff00'},
        fog: {color: '#000000', near: 1, far: 2}}]})).list[0].look;
    assert.equal(withWeather(look, null), look);
    const wet = withWeather(look, weatherOf(ENV, 'rain'));
    assert.deepEqual(wet.lights.map((l) => l.intensity), look.lights.map((l) => l.intensity * 0.7));
    assert.equal(wet.fog.near, 25);
    assert.deepEqual(Object.keys(wet.tint).sort(), ['land', 'roof']);
    assert.notDeepEqual(wet.tint.land, look.tint.land, 'the weather wins for a material both name');
    assert.deepEqual(wet.tint.roof, look.tint.roof);
    // The look itself is not changed.
    assert.equal(look.fog.near, 1);
});

test('a room without times of day is drawn with its weather, and left alone without one', () => {
    const scene = new THREE.Scene();
    const group = new THREE.Group();
    group.add(new THREE.AmbientLight(0xffffff, 0.8), new THREE.DirectionalLight(0xffffff, 1));
    const options = {environment: ENV, group: group, scene: scene, background: new THREE.Color(), daylight: {}};
    assert.equal(createDaylight(THREE, options), null, 'no weather, no moods: untouched');
    const daylight = createDaylight(THREE, Object.assign({}, options, {weather: weatherOf(ENV, 'rain')}));
    assert.ok(daylight);
    daylight.update();
    assert.ok(Math.abs(group.children[0].intensity - 0.8 * 0.7) < 1e-9);
    assert.equal(scene.fog.near, 25);
});

test('the budget: rain 1500, snow 1000, leaves 120; half in a headset; none with reduced motion', () => {
    assert.equal(countFor('rain', false, false), 1500);
    assert.equal(countFor('snow', false, false), 1000);
    assert.equal(countFor('autumn', false, false), 120);
    assert.equal(countFor('rain', true, false), 750);
    assert.equal(countFor('snow', false, true), 0);
    assert.equal(countFor('hail', false, false), 0);
    const rain = buffersOf('rain', 10);
    assert.equal(rain.vertices, 20, 'a streak is two vertices');
    assert.deepEqual([...rain.tail.slice(0, 4)], [0, 1, 0, 1]);
    assert.ok([...rain.position].every((v) => v >= 0 && v < 1));
    assert.deepEqual(buffersOf('snow', 5).position, buffersOf('snow', 5).position, 'the same every load');
});

test('one object, drawn only as far as the budget allows, and hidden with reduced motion', () => {
    let reduced = false;
    let headset = false;
    const parent = new THREE.Group();
    const falling = createWeather(THREE, {weather: weatherOf(ENV, 'rain'), parent: parent, reduced: () => reduced,
        headset: () => headset});
    assert.equal(parent.children.length, 1, 'one draw call');
    assert.ok(falling.object.isLineSegments);
    assert.equal(falling.object.frustumCulled, false);
    assert.equal(falling.object.material.depthWrite, false);
    falling.update(1);
    assert.equal(falling.object.geometry.drawRange.count, KINDS.rain.count * 2);
    headset = true;
    falling.update(2);
    assert.equal(falling.object.geometry.drawRange.count, KINDS.rain.count);
    reduced = true;
    falling.update(3);
    assert.equal(falling.object.visible, false);
    assert.equal(falling.object.material.uniforms.keepcount.value, 1);
    assert.equal(falling.object.material.uniforms.keepmin.value.length, MAX_KEEPOUT);
    falling.dispose();
    assert.equal(parent.children.length, 0);
    const snow = createWeather(THREE, {weather: weatherOf(ENV, 'snow'), parent: parent});
    assert.ok(snow.object.isPoints);
});

test('a box that follows the walker moves with them in x and z; a fixed one stays', () => {
    const rain = createWeather(THREE, {weather: weatherOf(ENV, 'rain')});
    rain.update(1, {x: 10, z: -4});
    const min = rain.object.material.uniforms.boxmin.value;
    assert.deepEqual([min.x, min.y, min.z], [10 - 20, 0, -4 - 20]);
    const snow = createWeather(THREE, {weather: weatherOf(ENV, 'snow')});
    snow.update(1, {x: 10, z: -4});
    assert.equal(snow.object.material.uniforms.boxmin.value.x, -20);
});

test('nothing falls when the weather is not declared or has no box', () => {
    assert.equal(createWeather(THREE, {weather: null}), null);
    assert.equal(createWeather(THREE, {weather: weatherOf(ENV, 'autumn')}), null);
});
