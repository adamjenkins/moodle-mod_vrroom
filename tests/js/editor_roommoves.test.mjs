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
 * Role-play places, people and start points taken from each built-in room to every other, over the rooms' real walk meshes: they
 * stand where a visitor can walk, the two sides of a pair on one storey, as far apart as before and with nothing between them.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/editor_roommoves.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import {fitToEnvironment, floorOf} from '../../amd/src/editor_layout-lazy.js';
import {swapRolePlaces} from '../../amd/src/editor_model-lazy.js';

globalThis.window = globalThis;
globalThis.self = globalThis;
const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const {createWalk} = await import('../../runtime/builtin/amd/src/environment.js');

const ROOT = new URL('../../environments/builtin/', import.meta.url);
const copy = (what) => JSON.parse(JSON.stringify(what));

/**
 * The built-in rooms with role-play places, with their places as the editor gets them and their floors.
 *
 * @returns {Promise<Object>} by name
 */
const load = async() => {
    const found = {};
    const look = (what, name) => {
        if (what && typeof what === 'object') {
            if (!Array.isArray(what) && what.bounds && Array.isArray(what.roleplay) && what.roleplay.length) {
                found[name] = what;
            }
            Object.entries(what).forEach(([key, value]) => look(value, Array.isArray(what) ? name : key));
        }
    };
    look(JSON.parse(readFileSync(new URL('environments.json', ROOT))), '');
    const rooms = {};
    for (const [name, def] of Object.entries(found)) {
        const file = [`rooms/${name}/walk.glb`, `${name}/walk.glb`].map((path) => new URL(path, ROOT)).find((url) => existsSync(url));
        assert.ok(file, 'the walk mesh of ' + name);
        const bytes = readFileSync(file);
        const gltf = await new Promise((resolve, reject) => new THREE.GLTFLoader()
            .parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '', resolve, reject));
        const walk = createWalk(THREE, gltf.scene);
        rooms[name] = {bounds: def.bounds, walk: walk, floors: floorOf(walk, def.levels), roleplaces: def.roleplay.flatMap((pair) =>
            ['a', 'b'].filter((side) => pair[side]).map((side) => ({id: `rp-${pair.name}-${side}`, pair: pair.name, side: side,
                position: pair[side].position.map(Number), yaw: Number(pair[side].yaw) || 0, staff: !!pair[side].staff,
                name: pair.name + side, prompt: ''})))};
    }
    return rooms;
};
const rooms = await load();
const apart = ([a, b]) => Math.hypot(a.position[0] - b.position[0], a.position[2] - b.position[2]);
/** Which way b is from a, as a yaw, against the way a looks. */
const facing = ([a, b]) => {
    const way = Math.atan2(a.position[0] - b.position[0], a.position[2] - b.position[2]) * 180 / Math.PI;
    return ((way - a.yaw) % 360 + 360) % 360;
};

/**
 * Take a scene with things of its own from one room to another.
 *
 * @param {string} from
 * @param {string} to
 * @param {Object} things
 * @param {Map} [memory]
 * @returns {Object} {scene, said}
 */
const move = (from, to, things, memory = new Map()) => {
    const scene = Object.assign({id: 's', spawn: [], interactables: [], roleplaces: []}, copy(things),
        {environment: {type: 'pack', pack: 'p', room: to, bounds: copy(rooms[to].bounds)}});
    scene.roleplaces = swapRolePlaces(scene.roleplaces, rooms[to].roleplaces, rooms[from]);
    return {scene: scene, said: fitToEnvironment(scene, rooms[from].bounds, null, {memory: memory, from: from, to: to,
        own: rooms[to], floors: {from: rooms[from].floors, to: rooms[to].floors}})};
};
const isOnFloor = (to, [x, y, z]) => {
    const floor = rooms[to].walk.heightAt(x, z, y, 0.1);
    return floor !== null && floor !== undefined;
};
const ways = Object.keys(rooms).flatMap((a) => Object.keys(rooms).filter((b) => b !== a).map((b) => [a, b]));

test('bug: a pair taken to any other room stands where one can walk, on one storey, as far apart, with nothing between', () => {
    const wrong = {floating: [], storeys: [], distance: [], between: [], facing: [], crowded: []};
    let moves = 0;
    ways.forEach(([from, to]) => new Set(rooms[from].roleplaces.map((one) => one.pair)).forEach((pair) => {
        const places = rooms[from].roleplaces.map((one) => (one.pair === pair ? Object.assign({}, one, {prompt: 'mine'}) : one));
        const before = places.filter((one) => one.pair === pair);
        const {scene} = move(from, to, {roleplaces: places});
        const mine = scene.roleplaces.filter((one) => one.prompt === 'mine');
        const what = `${from} to ${to}: ${pair}`;
        moves++;
        const note = (list, bad) => bad && list.push(what);
        note(wrong.floating, !mine.every((one) => isOnFloor(to, one.position)));
        note(wrong.storeys, Math.abs(mine[0].position[1] - mine[1].position[1]) > 0.7);
        note(wrong.distance, Math.abs(apart(mine) - apart(before)) > 0.02);
        const turned = Math.abs(facing(mine) - facing(before));
        note(wrong.facing, Math.min(turned, 360 - turned) > 1);
        let y = mine[0].position[1];
        note(wrong.between, !Array.from({length: 21}, (v, i) => i / 20).every((t) => {
            const [x, z] = [0, 2].map((i) => mine[0].position[i] + t * (mine[1].position[i] - mine[0].position[i]));
            const floor = rooms[to].walk.heightAt(x, z, y, 0.3);
            y = floor ?? y;
            return floor !== null && floor !== undefined;
        }));
        note(wrong.crowded, mine.some((one) => scene.roleplaces.some((other) => other.prompt !== 'mine'
            && Math.hypot(...[0, 1, 2].map((i) => other.position[i] - one.position[i])) < 0.5)));
    }));
    assert.ok(moves >= 240, `${moves} moves`);
    assert.deepEqual(wrong, {floating: [], storeys: [], distance: [], between: [], facing: [], crowded: []},
        Object.entries(wrong).map(([what, list]) => `${what} ${list.length}`).join(', ') + ` of ${moves}`);
});

test('bug: people, their walks and further start points taken to any other room are where one can walk', () => {
    const wrong = [];
    ways.forEach(([from, to]) => {
        const at = rooms[from].roleplaces.map((one) => one.position);
        const {scene} = move(from, to, {spawn: [{id: 'a', position: at[0]}, {id: 'b', position: at[1]}],
            characters: [{id: 'c', name: 'Ann', place: {position: at[2] || at[0], yaw: 0}, routine: {kind: 'patrol', points: at}}]});
        const [ann] = scene.characters;
        [scene.spawn[0].position, scene.spawn[1].position, ann.place.position, ...ann.routine.points]
            .filter((point) => !isOnFloor(to, point)).forEach((point) => wrong.push(`${from} to ${to}: ${point}`));
    });
    assert.deepEqual(wrong, []);
});

test('bug: people on the places of a pair are on them in any other room, on a round too, and back again as they were', () => {
    const wrong = {off: [], round: [], back: []};
    ways.forEach(([from, to]) => new Set(rooms[from].roleplaces.map((one) => one.pair)).forEach((pair) => {
        const places = rooms[from].roleplaces.map((one) => (one.pair === pair ? Object.assign({}, one, {prompt: 'mine'}) : one));
        const [a, b] = places.filter((one) => one.pair === pair);
        const on = (id, one, more) => Object.assign({id: id, name: id, place: {spot: `roleplay:${pair}:${one.side}`,
            position: one.position.slice(), yaw: one.yaw}}, more);
        const people = [on('A', a), on('B', b), on('W', a, {routine: {kind: 'patrol', points: [a.position, b.position]}})];
        const memory = new Map();
        const {scene} = move(from, to, {roleplaces: places, characters: people}, memory);
        const mine = scene.roleplaces.filter((one) => one.prompt === 'mine');
        const what = `${from} to ${to}: ${pair}`;
        const at = scene.characters.map((one) => [one.place.position, one.place.yaw]);
        if (JSON.stringify(at.slice(0, 2)) !== JSON.stringify(mine.map((one) => [one.position, one.yaw]))) {
            wrong.off.push(what);
        }
        if (JSON.stringify([at[2], scene.characters[2].routine.points[0]])
            !== JSON.stringify([[mine[0].position, mine[0].yaw], mine[0].position])) {
            wrong.round.push(what);
        }
        const back = move(to, from, scene, memory).scene;
        if (JSON.stringify(back.characters) !== JSON.stringify(people)) {
            wrong.back.push(what);
        }
    }));
    assert.deepEqual(wrong, {off: [], round: [], back: []},
        Object.entries(wrong).map(([what, list]) => `${what} ${list.length}`).join(', '));
});
