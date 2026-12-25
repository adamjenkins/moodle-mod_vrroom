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
import {readFileSync} from 'node:fs';
import * as T from '../../runtime/builtin/amd/src/three-lazy.js';
import {createDaylight, weatherOf, withWeather, moodsOf, addWash} from '../../runtime/builtin/amd/src/daylight.js';
import {weatherNow} from '../../runtime/builtin/amd/src/session.js';
import {weatherRow} from '../../runtime/builtin/amd/src/previewstate.js';
import {createWeather, countFor, buffersOf, KINDS, MAX_KEEPOUT} from '../../runtime/builtin/amd/src/weather.js';

const THREE = T.default || T;

const AREA = {center: [0, 8, 0], size: [40, 16, 40]};
const ENV = {
    sky: '#87ceeb',
    lights: [{type: 'ambient', intensity: 0.8}, {type: 'directional', intensity: 1, position: [1, 2, 3]}],
    weathers: [
        {name: 'rain', fog: {color: '#9aa4ac', near: 25, far: 220}, dim: 0.7, tint: {land: '#5f7a45'},
            particles: {area: AREA, follow: true, keepout: [{min: [-2, 0, -2], max: [2, 3, 2]}]}},
        {name: 'snow', sky: '#a9b4c0', light: '#e8f0ff', tint: {land: {color: '#ffffff', mix: 0.8}, roof: '#dddddd'},
            particles: {area: AREA}},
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

test('the budget: rain 1500, snow 2400, leaves 300; half in a headset; none with reduced motion', () => {
    assert.equal(countFor('rain', false, false), 1500);
    assert.equal(countFor('snow', false, false), 2400);
    assert.equal(countFor('autumn', false, false), 300);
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

test('a tint is a multiply or a wash {color, mix}; a weather may bring its own sky', () => {
    const snow = weatherOf(ENV, 'snow');
    assert.deepEqual(Object.keys(snow.tint), ['roof'], 'a colour multiplies, as a mood tint does');
    assert.deepEqual(Object.keys(snow.wash), ['land']);
    assert.equal(snow.wash.land.mix, 0.8);
    assert.deepEqual(snow.wash.land.color, [1, 1, 1]);
    assert.deepEqual(snow.sky, [0xa9 / 255, 0xb4 / 255, 0xc0 / 255]);
    assert.equal(weatherOf(ENV, 'rain').sky, null, 'no sky of its own: the time of day keeps its sky');
    const look = moodsOf(Object.assign({}, ENV, {moods: [{name: 'dusk', sky: '#ff9080'}]})).list[0].look;
    assert.deepEqual(withWeather(look, snow).sky, snow.sky, 'the weather sky wins over the dusk sky');
    assert.deepEqual(withWeather(look, weatherOf(ENV, 'rain')).sky, look.sky);
    const odd = weatherOf({weathers: [{name: 'snow', tint: {land: {color: '#ffffff', mix: 7}}}]}, 'snow');
    assert.equal(odd.wash.land.mix, 1, 'a mix is kept within 0 to 1');
});

test('a washed material blends toward the colour after its texture and vertex colours; others are not touched', () => {
    const land = new THREE.MeshStandardMaterial({name: 'land'});
    const roof = new THREE.MeshStandardMaterial({name: 'roof'});
    const grass = new THREE.MeshStandardMaterial({name: 'grass'});
    const model = new THREE.Group();
    model.add(new THREE.Mesh(new THREE.BufferGeometry(), land), new THREE.Mesh(new THREE.BufferGeometry(), [roof, grass]),
        new THREE.Mesh(new THREE.BufferGeometry(), land));
    const keys = [land, roof, grass].map((m) => m.customProgramCacheKey());
    const versions = [land, roof, grass].map((m) => m.version);
    const daylight = createDaylight(THREE, {environment: ENV, group: new THREE.Group(), scene: new THREE.Scene(),
        background: new THREE.Color(), daylight: {}, model: model, weather: weatherOf(ENV, 'snow')});
    daylight.update();
    assert.deepEqual(daylight.testState().washes, [{name: 'land', color: 'ffffff', mix: 0.8}], 'once, though used twice');
    assert.ok(land.version > versions[0], 'the washed material is compiled again');
    assert.notEqual(land.customProgramCacheKey(), keys[0], 'with its own program');
    assert.equal(grass.version, versions[2], 'a material the weather does not name is left alone');
    assert.equal(grass.customProgramCacheKey(), keys[2]);
    assert.equal(roof.customProgramCacheKey(), keys[1], 'a multiply needs no shader');
    const shader = {uniforms: {}, fragmentShader: 'void main() {\n#include <map_fragment>\n#include <color_fragment>\n}'};
    land.onBeforeCompile(shader, null);
    assert.equal(shader.uniforms.vrroomWashMix.value, 0.8);
    assert.match(shader.fragmentShader, /^uniform vec3 vrroomWash;/);
    assert.match(shader.fragmentShader,
        /#include <color_fragment>\n\tdiffuseColor\.rgb = mix\(diffuseColor\.rgb, vrroomWash, vrroomWashMix\);\n}$/);
    // A material that already had a hook keeps it.
    const hooked = new THREE.MeshStandardMaterial();
    let called = 0;
    hooked.onBeforeCompile = () => {
        called++;
    };
    addWash(THREE, hooked, {color: [1, 1, 1], mix: 0.5});
    hooked.onBeforeCompile({uniforms: {}, fragmentShader: '#include <color_fragment>'}, null);
    assert.equal(called, 1);
});

test('a weather light colours the sun, the ambient light and a hemisphere light sky, and only with a light', () => {
    const env = Object.assign({}, ENV, {lights: [{type: 'ambient', intensity: 0.8}, {type: 'directional', intensity: 1},
        {type: 'hemisphere', intensity: 0.5, skycolor: '#ffeecc', groundcolor: '#443322'}],
    moods: [{name: 'day', lights: [{type: 'ambient', color: '#ffd8a0'}, {type: 'directional', color: '#ffc080'}]}]});
    const look = moodsOf(env).list[0].look;
    const snow = weatherOf(env, 'snow');
    const cold = withWeather(look, snow);
    assert.deepEqual(cold.lights.map((l) => l.color), [snow.light, snow.light, snow.light]);
    assert.deepEqual(cold.lights[2].skycolor, snow.light);
    assert.deepEqual(cold.lights[2].groundcolor, look.lights[2].groundcolor, 'the ground colour stays');
    const wet = withWeather(look, weatherOf(env, 'rain'));
    assert.deepEqual(wet.lights.map((l) => l.color), look.lights.map((l) => l.color), 'no light: the mood colours stay');
    assert.deepEqual(look.lights[0].color, [1, 0xd8 / 255, 0xa0 / 255], 'the look itself is not changed');
    // Drawn: the scene's lights take the colour.
    const group = new THREE.Group();
    group.add(new THREE.AmbientLight(0xffffff, 0.8), new THREE.DirectionalLight(0xffffff, 1),
        new THREE.HemisphereLight(0xffffff, 0x000000, 0.5));
    const daylight = createDaylight(THREE, {environment: env, group: group, scene: new THREE.Scene(),
        background: new THREE.Color(), daylight: {}, weather: snow});
    daylight.update();
    assert.equal(group.children[1].color.getHexString(THREE.SRGBColorSpace), 'e8f0ff');
    assert.equal(group.children[2].color.getHexString(THREE.SRGBColorSpace), 'e8f0ff');
});

test('snow falls far slower than rain, in flakes you can see', () => {
    assert.ok(KINDS.snow.speed < KINDS.rain.speed / 10);
    assert.ok(KINDS.snow.size >= 0.1);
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

test('the weather in effect: the server replay says it once it has one, else this browser replay; null while none', () => {
    assert.equal(weatherNow({weather: 'rain'}, {weather: 'snow'}, true), 'snow', 'the server, while fresh, wins');
    assert.equal(weatherNow({weather: 'rain'}, {weather: 'snow'}, false), 'rain', 'a stale server state does not');
    assert.equal(weatherNow({weather: 'rain'}, {}, true), 'rain', 'a clock time that came here first counts here');
    assert.equal(weatherNow({}, {}, true), null);
    assert.equal(weatherNow({weather: 'clear'}, null, false), 'clear');
});

test('a rule turns the weather: the look fades from one to the other, the wash too, and what falls is the new one', () => {
    let now = 1000;
    const env = ENV;
    const land = new THREE.MeshStandardMaterial({name: 'land'});
    const model = new THREE.Group();
    model.add(new THREE.Mesh(new THREE.BufferGeometry(), land));
    const scene = new THREE.Scene();
    const group = new THREE.Group();
    group.add(new THREE.AmbientLight(0xffffff, 0.8), new THREE.DirectionalLight(0xffffff, 1));
    const daylight = createDaylight(THREE, {environment: env, group: group, scene: scene, background: new THREE.Color(),
        daylight: {}, model: model, weather: null, weathers: [weatherOf(env, 'snow')], clock: () => now});
    assert.ok(daylight, 'a rule weather makes the room ready, though it starts clear');
    daylight.update();
    assert.equal(scene.fog, null, 'clear: no fog');
    assert.deepEqual(daylight.testState().washes, [{name: 'land', color: 'ffffff', mix: 0}], 'hooked, washing nothing');
    assert.ok(Math.abs(group.children[0].intensity - 0.8) < 1e-9);
    daylight.setWeather(weatherOf(env, 'snow'), 20);
    now += 10;
    daylight.update();
    assert.ok(Math.abs(daylight.testState().washes[0].mix - 0.4) < 1e-9, 'half way through the fade, half the wash');
    assert.equal(daylight.weather().name, 'snow');
    now += 10;
    daylight.update();
    assert.equal(daylight.testState().washes[0].mix, 0.8, 'all of it at the end');
    assert.equal(group.children[1].color.getHexString(THREE.SRGBColorSpace), 'e8f0ff', 'in the weather light');
    daylight.setWeather(null, 0);
    daylight.update();
    assert.equal(daylight.testState().washes[0].mix, 0, 'clear at once with no fade');
    assert.equal(group.children[1].color.getHexString(THREE.SRGBColorSpace), 'ffffff');
});

test('the preview says the weather now only where an activity has one or a rule sets one', () => {
    const graph = {rules: [{id: 'r', on: {on: 'start'}, actions: [{do: 'weather', to: 'rain'}]}]};
    assert.deepEqual(weatherRow({weather: '', graph: {rules: []}}, {}), {has: false, name: ''});
    assert.deepEqual(weatherRow({weather: 'snow', graph: {}}, {weather: null}), {has: true, name: 'snow'});
    assert.deepEqual(weatherRow({weather: '', graph: graph}, {weather: null}), {has: true, name: ''});
    assert.deepEqual(weatherRow({weather: '', graph: graph}, {weather: 'rain'}), {has: true, name: 'rain'});
    assert.deepEqual(weatherRow({weather: 'rain', graph: graph}, {weather: 'clear'}), {has: true, name: ''});
});

test('the list view says the weather in effect: a rule\'s over the activity\'s own, only one the first room declares', async() => {
    const {listWeather} = await import('../../runtime/builtin/amd/src/listview.js');
    const scenes = [{environment: {weathers: [{name: 'rain'}, {name: 'snow'}]}}];
    assert.equal(listWeather(scenes, '', null), '', 'clear on entering a room with no weather set');
    assert.equal(listWeather(scenes, 'snow', null), 'snow', 'the activity\'s own until a rule sets one');
    assert.equal(listWeather(scenes, '', 'rain'), 'rain', 'the rule\'s');
    assert.equal(listWeather(scenes, 'snow', 'clear'), '', 'a rule clearing it');
    assert.equal(listWeather(scenes, '', 'autumn'), null, 'a weather the room does not have: nothing said');
    assert.equal(listWeather([{environment: {}}], 'rain', null), null, 'a room with no weathers says nothing');
});

test('the seasons: a few winter flakes, a few spring petals (turning, pink to white), nothing falls in summer', () => {
    const seasons = {weathers: ['winter', 'spring', 'summer'].map((name) => ({name, particles: {area: AREA, follow: true}}))};
    assert.equal(countFor('winter', false, false), 240, 'a tenth of snow');
    assert.equal(countFor('spring', false, false), 150, 'half of autumn');
    assert.equal(countFor('spring', true, false), 75);
    assert.equal(countFor('winter', false, true), 0, 'none with reduced motion');
    assert.equal(KINDS.summer, undefined);
    const winter = createWeather(THREE, {weather: weatherOf(seasons, 'winter')});
    assert.ok(winter.object.isPoints);
    assert.ok('ROUND' in winter.object.material.defines && !('LEAVES' in winter.object.material.defines), 'round flakes');
    const spring = createWeather(THREE, {weather: weatherOf(seasons, 'spring')});
    assert.ok('LEAVES' in spring.object.material.defines && 'PETALS' in spring.object.material.defines);
    assert.equal(spring.object.material.uniforms.color.value.getHexString(), 'f4c6d6');
    const autumn = createWeather(THREE, {weather: {name: 'autumn', particles: {area: AREA}}});
    assert.equal('PETALS' in autumn.object.material.defines, false, 'leaves still go brown');
    assert.equal(createWeather(THREE, {weather: weatherOf(seasons, 'summer')}), null, 'a box given for summer is ignored');
});

test('every weather and season has its words: the form, the rule action, the room and the preview panel', () => {
    const mod = readFileSync(new URL('../../lang/en/vrroom.php', import.meta.url), 'utf8');
    const rt = readFileSync(new URL('../../runtime/builtin/lang/en/vrroomruntime_builtin.php', import.meta.url), 'utf8');
    const panel = readFileSync(new URL('../../runtime/builtin/amd/src/previewpanel.js', import.meta.url), 'utf8');
    for (const name of ['rain', 'snow', 'autumn', 'winter', 'spring', 'summer']) {
        assert.match(mod, new RegExp(`\\$string\\['weather_${name}'\\]`), `weather_${name}`);
        for (const key of [`weathernow_${name}`, `weatherstarts_${name}`, `previewweather${name}`]) {
            assert.match(rt, new RegExp(`\\$string\\['${key}'\\]`), key);
        }
        assert.match(panel, new RegExp(`weather${name}: null`), `the panel asks for previewweather${name}`);
    }
});

/**
 * How much a drop or flake changes the picture before some air, of 255: the least of the two ways the viewer draws, straight
 * onto the page and through its glow, where colours are added up as light.
 *
 * @param {string} name the weather
 * @param {string} air the colour behind
 * @returns {Object} {least, color}
 */
const contrast = (name, air) => {
    const falling = createWeather(THREE, {weather: {name: name, particles: {area: AREA}}, air: () => new THREE.Color(air)});
    falling.update(0);
    const {color, opacity} = falling.object.material.uniforms;
    const show = (v) => 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
    const behind = new THREE.Color(air).toArray();
    const drop = color.value.toArray();
    const weigh = (change) => Math.abs(0.2126 * change[0] + 0.7152 * change[1] + 0.0722 * change[2]);
    const o = opacity.value;
    return {color: color.value.getHexString(), least: Math.min(
        weigh(behind.map((a, i) => (drop[i] * 255 - show(a)) * o)),
        weigh(behind.map((a, i) => show(a + (drop[i] - a) * o) - show(a))))};
};

test('bug: rain and snow are seen before any air, pale, middling or dark', () => {
    // Everrain, the campsite's rain, Bellwood, white, black and what lies between.
    const airs = ['#aab3b8', '#9aa4ac', '#a9bca4', '#ffffff', '#000000', '#404850', '#737a80', '#c8ced2', '#e9edf0'];
    ['rain', 'storm', 'snow', 'winter'].forEach((name) => airs.forEach((air) => {
        const is = contrast(name, air);
        assert.ok(is.least >= 20, `${name} before ${air}: ${is.least.toFixed(1)} with #${is.color}`);
    }));
    ['#aab3b8', '#9aa4ac', '#a9bca4'].forEach((air) => assert.ok(contrast('rain', air).least >= 29.5, air));
});

test('what is seen well keeps its colour: the campsite\'s snow and winter, rain at night; and without an air', () => {
    assert.equal(contrast('snow', '#dde3ea').color, 'ffffff');
    assert.equal(contrast('winter', '#dfe6ee').color, 'ffffff');
    assert.equal(contrast('rain', '#202830').color, 'b4bcc8');
    assert.equal(contrast('autumn', '#c46a2b').color, 'c46a2b', 'leaves have their own');
    const falling = createWeather(THREE, {weather: {name: 'rain', particles: {area: AREA}}, air: () => null});
    falling.update(0);
    assert.equal(falling.object.material.uniforms.color.value.getHexString(), 'b4bcc8');
});

test('the air changes slowly with the day: so does the colour of the drops, without a jump', () => {
    const air = new THREE.Color('#202830');
    const falling = createWeather(THREE, {weather: {name: 'rain', particles: {area: AREA}}, air: () => air});
    falling.update(0);
    const {color} = falling.object.material.uniforms;
    const before = color.value.clone();
    air.set('#aab3b8');
    falling.update(0.05);
    const gone = (to) => Math.abs(color.value.g - to.g);
    assert.ok(gone(before) > 0 && gone(before) < 0.1, String(gone(before)));
    for (let t = 0.1; t < 5; t += 0.05) {
        falling.update(t);
    }
    assert.ok(Math.abs(color.value.g - new THREE.Color(`#${contrast('rain', '#aab3b8').color}`).g) < 0.01);
});
