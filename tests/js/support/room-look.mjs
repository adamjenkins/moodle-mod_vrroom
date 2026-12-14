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
 * How each built-in room is drawn at its start, in node with the real three.js: the lights (kind, strength, colours,
 * where), the sky colour, the fog and the environment maps asked for, after the room's time of day (daylight.js) has
 * drawn its first frame. Run on its own with `write <manifest>`
 * (`node --import ./tests/js/support/amd-names.mjs tests/js/support/room-look.mjs write <manifest>`) to record
 * tests/fixtures/daylight/rooms-today.json. It was recorded from the manifest of a1e9a92, before any room had times
 * of day, with environment.js as it was then (unchanged since).
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';

const ROOT = new URL('../../../', import.meta.url);
export const GOLDEN = new URL('tests/fixtures/daylight/rooms-today.json', ROOT);
const MANIFEST = new URL('environments/builtin/environments.json', ROOT);

const round = (v) => Math.round(v * 1e5) / 1e5;
const hex = (c) => '#' + c.getHexString();

/**
 * The built-in rooms, as the room page gets them: a pack environment with the manifest's look keys.
 *
 * @param {URL|string} [manifest] The manifest to read (the room pack's own by default).
 * @returns {Object} room id => environment
 */
export const builtinRooms = (manifest = MANIFEST) => {
    const rooms = JSON.parse(readFileSync(manifest)).rooms;
    return Object.fromEntries(Object.entries(rooms).map(([id, r]) => {
        const env = {type: 'pack', pack: 'vrroom', room: id, url: `room/${id}.glb`, sky: r.sky, lights: r.lights,
            bounds: r.bounds};
        ['moods', 'parts', 'props'].forEach((key) => {
            if (r[key] !== undefined) {
                env[key] = r[key];
            }
        });
        return [id, env];
    }));
};

/**
 * Draw one room's first frame and describe it.
 *
 * @param {Object} THREE three.js.
 * @param {Function} buildEnvironment environment.js buildEnvironment
 * @param {Function} createDaylight daylight.js createDaylight
 * @param {Object} environment The room's environment.
 * @param {Object} [daylight] The activity's daylight settings.
 * @returns {Promise<Object>} {sky, fog, envs, lights, moods}
 */
export const lookOf = async(THREE, buildEnvironment, createDaylight, environment, daylight = {start: '', cycle: 0, since: 0}) => {
    const loader = {loadAsync: () => Promise.resolve({scene: new THREE.Group(), animations: []})};
    const built = await buildEnvironment(THREE, environment, loader, null, {});
    const scene = new THREE.Scene();
    scene.add(built.group);
    const envs = [];
    const dl = createDaylight(THREE, {environment: environment, group: built.group, model: built.model,
        background: built.background, scene: scene, daylight: daylight, now: () => 0, reduced: () => false,
        setEnv: (e) => envs.push(e)});
    if (dl) {
        dl.update();
    }
    const lights = built.group.children.filter((o) => o.isLight).map((l) => ({
        type: l.type, intensity: round(l.intensity), color: hex(l.color),
        ground: l.groundColor ? hex(l.groundColor) : null,
        position: l.isDirectionalLight ? l.position.toArray().map(round) : null,
    }));
    return {sky: hex(built.background), fog: scene.fog ? {color: hex(scene.fog.color), near: round(scene.fog.near),
        far: round(scene.fog.far)} : null, envs: envs, lights: lights, moods: !!dl};
};

/**
 * Every built-in room's first frame.
 *
 * @param {Object} THREE
 * @param {Function} buildEnvironment
 * @param {Function} createDaylight
 * @param {URL|string} [manifest] The manifest to read.
 * @returns {Promise<Object>} room id => lookOf()
 */
export const lookAll = async(THREE, buildEnvironment, createDaylight, manifest = MANIFEST) => {
    const out = {};
    for (const [id, env] of Object.entries(builtinRooms(manifest))) {
        out[id] = await lookOf(THREE, buildEnvironment, createDaylight, env);
    }
    return out;
};

if (process.argv.includes('write')) {
    const T = await import('../../../runtime/builtin/amd/src/three-lazy.js');
    const {buildEnvironment} = await import('../../../runtime/builtin/amd/src/environment.js');
    const {createDaylight} = await import('../../../runtime/builtin/amd/src/daylight.js');
    // The manifest to record from: the rooms as they were before any had times of day (a file given after write).
    const from = process.argv[process.argv.indexOf('write') + 1] || MANIFEST;
    const all = await lookAll(T.default || T, buildEnvironment, createDaylight, from);
    mkdirSync(new URL('tests/fixtures/daylight/', ROOT), {recursive: true});
    writeFileSync(GOLDEN, JSON.stringify(all, null, 1) + '\n');
    process.stdout.write(`wrote ${Object.keys(all).length} rooms\n`);
}
