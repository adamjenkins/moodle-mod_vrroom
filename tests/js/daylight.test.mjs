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
 * A room's time of day (daylight.js) and the room parts a meter drives (meterview.js), with the real three.js.
 *
 * The first test is the promise that times of day change no room that does not ask for them: every built-in room is
 * drawn at its start and compared with how it was drawn before any room had times of day
 * (tests/fixtures/daylight/rooms-today.json, recorded from the manifest of a1e9a92): its lights, sky, fog and
 * environment map. The campsite, which now has moods, must start exactly as it was (its first mood, day, is today's
 * look). A room added later is recorded as it is when it lands (the rods table, 2026-12-15): add its look to the
 * fixture, leaving the others as recorded.
 * Run with `node --import ./tests/js/support/amd-names.mjs --test tests/js/daylight.test.mjs`.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from '../../runtime/builtin/amd/src/three-lazy.js';
import {buildEnvironment} from '../../runtime/builtin/amd/src/environment.js';
import {createDaylight, moodsOf, timeOfDay, blendLooks, HOLD, rgb, weatherOf} from '../../runtime/builtin/amd/src/daylight.js';
import {createWeather} from '../../runtime/builtin/amd/src/weather.js';
import {createMeterLooks} from '../../runtime/builtin/amd/src/meterview.js';
import {GOLDEN, builtinRooms, lookOf} from './support/room-look.mjs';

const THREE = T.default || T;
const golden = JSON.parse(readFileSync(GOLDEN));
const campsite = builtinRooms().campsite;

test('every built-in room starts exactly as it was drawn before rooms had times of day', async() => {
    const rooms = builtinRooms();
    assert.deepEqual(Object.keys(rooms).sort(), Object.keys(golden).sort());
    for (const [id, env] of Object.entries(rooms)) {
        const now = await lookOf(THREE, buildEnvironment, createDaylight, env);
        const {moods, ...drawn} = now;
        const {moods: was, ...before} = golden[id];
        assert.equal(was, false, `${id} had no moods when recorded`);
        assert.deepEqual(drawn, before, `${id} is drawn as before`);
        assert.equal(moods, Array.isArray(env.moods) && env.moods.length > 0, `${id}: times of day only with moods`);
    }
});

test('with the weather unset, or set to one the room does not declare, every built-in room is drawn as before', async() => {
    // The viewer passes weatherOf(environment, config.weather) as daylight's weather: null in both cases.
    for (const [id, env] of Object.entries(builtinRooms())) {
        for (const chosen of ['', 'rain', 'snow', 'autumn', 'winter', 'spring', 'summer']) {
            const weather = weatherOf(env, chosen);
            if (weather) {
                continue;
            }
            // As the viewer makes it: no rule turns to a weather either (weathers: none), so nothing is made ready.
            const withNone = (THREE_, opts) => createDaylight(THREE_, Object.assign({}, opts, {weather: weather, weathers: []}));
            const now = await lookOf(THREE, buildEnvironment, withNone, env);
            const {moods, ...drawn} = now;
            const {moods: was, ...before} = golden[id];
            assert.equal(was, false);
            assert.deepEqual(drawn, before, `${id} with weather '${chosen}' (not declared) is drawn as before`);
            assert.equal(createWeather(THREE, {weather: weather}), null, `${id}: nothing falls`);
        }
    }
});

test('a room without moods is never touched: no daylight for it', () => {
    const {moods, ...plain} = campsite;
    assert.ok(moods);
    assert.equal(moodsOf(plain), null);
    assert.equal(createDaylight(THREE, {environment: plain}), null);
});

test('the campsite at dusk and at night: its own sky, coloured lights, fog, tints and glows', async() => {
    const dusk = await lookOf(THREE, buildEnvironment, createDaylight, campsite, {start: 'dusk', cycle: 0});
    assert.equal(dusk.sky, '#d89a80');
    assert.deepEqual(dusk.fog, {color: '#d8a08a', near: 90, far: 600});
    assert.equal(dusk.lights[1].color, '#ffa66a');
    assert.deepEqual(dusk.lights[1].position, [-45, 10, 28]);
    assert.equal(dusk.lights[0].color, '#ffd2b0');
    assert.equal(dusk.lights[0].ground, '#8c8262');
    assert.equal(dusk.envs.length, 1);
    assert.equal(dusk.envs[0].sky, '#d89a80');
    const night = await lookOf(THREE, buildEnvironment, createDaylight, campsite, {start: 'night', cycle: 0});
    assert.equal(night.sky, '#1e2846');
    assert.equal(night.lights[1].color, '#b8c8ff');
    // Night stays light enough to see: the moonlight and the sky light are on.
    assert.ok(night.lights[0].intensity >= 1 && night.lights[1].intensity > 0.5);
    // A time the room does not have: its own first.
    const unknown = await lookOf(THREE, buildEnvironment, createDaylight, campsite, {start: 'noon', cycle: 0});
    assert.deepEqual(unknown, await lookOf(THREE, buildEnvironment, createDaylight, campsite));
});

test('tints, glows and the fog of a mood reach the model; day puts them back', async() => {
    const model = new THREE.Group();
    const sky = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial({color: 0xffffff, name: 'sky'}));
    const lantern = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({emissive: 0x000000}));
    lantern.name = 'lantern-1';
    model.add(sky, lantern);
    const group = new THREE.Group();
    const built = await buildEnvironment(THREE, campsite, {loadAsync: () => Promise.resolve({scene: model})});
    built.group.children.filter((o) => o.isLight).forEach((l) => group.add(l));
    const scene = new THREE.Scene();
    let now = 0;
    const settings = {start: 'day', cycle: 3, since: 0};
    const dl = createDaylight(THREE, {environment: campsite, group: group, model: built.model, background: built.background,
        scene: scene, daylight: settings, now: () => now});
    dl.update();
    assert.equal(sky.material.color.getHexString(), 'ffffff');
    assert.equal(lantern.material.emissive.getHexString(), '000000');
    assert.equal(scene.fog, null);
    // A third of the day (one minute) later: dusk, fully.
    now = 60;
    dl.update();
    assert.equal(dl.mood(), 'dusk');
    assert.equal(sky.material.color.getHexString(), 'ffb898');
    // The lantern glows warm: #ffb45a at twice its strength.
    const want = new THREE.Color().setRGB(...rgb('#ffb45a').map((c) => c * 2), THREE.SRGBColorSpace);
    ['r', 'g', 'b'].forEach((c) => assert.ok(Math.abs(lantern.material.emissive[c] - want[c]) < 1e-6));
    assert.ok(lantern.material.emissive.r > lantern.material.emissive.b);
    assert.ok(scene.fog && scene.fog.isFog);
    assert.equal(dl.partLight(), 1);
    // Round the whole day: day again, as it was.
    now = 180;
    dl.update();
    assert.equal(dl.mood(), 'day');
    assert.equal(sky.material.color.getHexString(), 'ffffff');
    assert.equal(lantern.material.emissive.getHexString(), '000000');
    assert.equal(scene.fog, null);
    assert.equal(dl.partLight(), 0);
});

test('the day goes day, dusk, night, day: each held, then blended; reduced motion steps; the same for everyone', () => {
    const moods = moodsOf(campsite);
    assert.deepEqual(moods.list.map((m) => m.name), ['day', 'dusk', 'night']);
    const d = {start: 'day', cycle: 6, since: 1000};
    // Each mood has 2 minutes: held for HOLD of them, then blended into the next.
    assert.deepEqual(timeOfDay(moods, d, 1000), {from: 0, to: 1, k: 0});
    assert.deepEqual(timeOfDay(moods, d, 1000 + 120 * HOLD - 1).k, 0);
    const mid = timeOfDay(moods, d, 1000 + 120 * (HOLD + (1 - HOLD) / 2));
    assert.equal(mid.from, 0);
    assert.ok(Math.abs(mid.k - 0.5) < 1e-9);
    assert.deepEqual(timeOfDay(moods, d, 1000 + 120), {from: 1, to: 2, k: 0});
    assert.deepEqual(timeOfDay(moods, d, 1000 + 240), {from: 2, to: 0, k: 0});
    assert.deepEqual(timeOfDay(moods, d, 1000 + 360), {from: 0, to: 1, k: 0});
    // Reduced motion: no blend, one step in its middle.
    assert.equal(timeOfDay(moods, d, 1000 + 120 * (HOLD + 0.1), true).k, 0);
    assert.equal(timeOfDay(moods, d, 1000 + 120 * 0.99, true).k, 1);
    // Starting at dusk: dusk first.
    assert.equal(timeOfDay(moods, {start: 'dusk', cycle: 6, since: 1000}, 1000).from, 1);
    // No cycle: the start, always.
    assert.deepEqual(timeOfDay(moods, {start: 'night', cycle: 0, since: 0}, 99999), {from: 2, to: 2, k: 0});
    // Before the settings' time (a clock behind): the start.
    assert.deepEqual(timeOfDay(moods, d, 10), {from: 0, to: 1, k: 0});
});

test('a fresh attempt begins at the start time of day, whenever the activity was saved; a resumed one carries on', () => {
    const attempt = 5000;
    let now = attempt;
    const daylight = {start: 'dusk', cycle: 2, since: 10};
    const dl = createDaylight(THREE, {environment: campsite, daylight: daylight, since: () => attempt, now: () => now});
    assert.equal(dl.mood(), 'dusk', 'its first frame');
    // Resumed 50 s into the attempt (a third of a 2-minute day is 40 s): night.
    now = attempt + 50;
    assert.equal(dl.mood(), 'night');
    // Counted from the activity's save instead, the first frame would have been another time of day.
    assert.notEqual(createDaylight(THREE, {environment: campsite, daylight: daylight, now: () => attempt}).mood(), 'dusk');
});

test('keeping the light still holds it where it was, whatever the clock does', () => {
    let now = 0;
    const dl = createDaylight(THREE, {environment: campsite, daylight: {start: 'day', cycle: 3, since: 0}, now: () => now});
    assert.equal(dl.cycles(), true);
    dl.holdStill(true);
    now = 70;
    assert.equal(dl.mood(), 'day');
    assert.equal(dl.still(), true);
    dl.holdStill(false);
    assert.equal(dl.mood(), 'dusk');
    assert.equal(createDaylight(THREE, {environment: campsite, daylight: {cycle: 0}}).cycles(), false);
});

test('a blend mixes the sky, the lights and the fog, and changes the environment map at its middle', () => {
    const moods = moodsOf(campsite);
    const [day, dusk] = moods.list.map((m) => m.look);
    const half = blendLooks(day, dusk, 0.5);
    half.sky.forEach((v, i) => assert.ok(Math.abs(v - (day.sky[i] + dusk.sky[i]) / 2) < 1e-9));
    assert.ok(Math.abs(half.lights[1].intensity - (1.5 + 1.35) / 2) < 1e-9);
    assert.equal(blendLooks(day, dusk, 0.49).env, null);
    assert.equal(blendLooks(day, dusk, 0.5).env, dusk.env);
    // Day has no fog: the blend brings it in from far away.
    assert.ok(blendLooks(day, dusk, 0.1).fog.near > 500);
    assert.equal(blendLooks(day, dusk, 0), day);
    assert.equal(blendLooks(day, dusk, 1), dusk);
    assert.deepEqual(rgb('#ff0000'), [1, 0, 0]);
});

test('a room part follows its meter: its nodes up to full size on their pivots, its glow, its light by the time of day', () => {
    const flames = new THREE.Object3D();
    flames.position.set(0, 0.4, 6);
    const smoke = new THREE.Object3D();
    const glow = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial({opacity: 0, transparent: true}));
    const holder = new THREE.Group();
    const part = {nodes: [flames, smoke], glow: glow, light: {position: [0, 0.7, 6], color: '#ffa040', distance: 8}, full: 1.6,
        holder: holder};
    let partlight = 0;
    const looks = createMeterLooks(THREE, {partOf: (name) => (name === 'fire' ? part : null), partLight: () => partlight});
    looks.apply({do: 'scale', target: 'fire', meter: 'fire', value: null});
    looks.apply({do: 'light', target: 'fire', meter: 'fire', color: '#ffa040'});
    const meter = (value) => [{id: 'fire', min: 0, max: 100, value: value}];
    looks.frame(meter(100), () => null);
    assert.ok(Math.abs(flames.scale.x - 1.6) < 1e-9);
    assert.ok(Math.abs(smoke.scale.y - 1.6) < 1e-9);
    // On its pivot: it does not move.
    assert.deepEqual(flames.position.toArray(), [0, 0.4, 6]);
    assert.ok(Math.abs(glow.material.opacity - 0.55) < 1e-9);
    assert.equal(glow.material.blending, THREE.AdditiveBlending);
    const lamp = holder.children.find((o) => o.isPointLight);
    assert.ok(lamp);
    assert.deepEqual(lamp.position.toArray(), [0, 0.7, 6]);
    assert.equal(lamp.distance, 8);
    // By day the part's light is not a real light.
    assert.equal(lamp.visible, false);
    partlight = 1;
    looks.frame(meter(50), () => null);
    assert.ok(Math.abs(flames.scale.x - 0.8) < 1e-9);
    assert.ok(Math.abs(glow.material.opacity - 0.275) < 1e-9);
    assert.equal(lamp.visible, true);
    assert.ok(lamp.intensity > 0);
    // A scene object of the same id wins over the room part.
    const own = new THREE.Object3D();
    looks.frame(meter(50), (id) => (id === 'fire' ? own : null));
    assert.notEqual(own.scale.x, 1);
    looks.dispose();
});
