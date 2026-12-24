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
 * A room's own movement (createRoomLife in environment.js): its loops stand still for somebody who asks for less movement; what
 * the story moves gets to its end.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/roomlife.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const {createRoomLife} = await import('../../runtime/builtin/amd/src/environment.js');

const room = (reduced) => {
    const model = new THREE.Group();
    const [sky, gate] = ['sky', 'gate'].map((name) => {
        const one = new THREE.Object3D();
        one.name = name;
        model.add(one);
        return one;
    });
    const clip = (name, node) => new THREE.AnimationClip(name, 4,
        [new THREE.NumberKeyframeTrack(`${node}.position[x]`, [0, 4], [1, 5])]);
    const life = createRoomLife(THREE, {model: model, animations: [clip('loop:sky', 'sky'), clip('gate-opens', 'gate')]}, reduced);
    const run = (seconds) => {
        for (let t = 0; t < seconds; t += 0.05) {
            life.update(0.05);
        }
    };
    return {sky, gate, life, run};
};

test('a loop plays; with less movement it stands still at its first picture, also when that is asked for later', () => {
    let reduced = false;
    const {sky, run} = room(() => reduced);
    run(2);
    assert.ok(Math.abs(sky.position.x - 3) < 0.2, `${sky.position.x}`);
    reduced = true;
    run(1);
    assert.equal(sky.position.x, 1);
    reduced = false;
    run(1);
    assert.ok(Math.abs(sky.position.x - 2) < 0.2, `${sky.position.x}`);
    const calm = room(() => true);
    calm.run(3);
    assert.equal(calm.sky.position.x, 1);
});

test('with less movement a gate of the story still opens to its end', () => {
    const {gate, sky, life, run} = room(() => true);
    life.door('gate-opens', 'open', 2);
    run(3);
    assert.equal(gate.position.x, 5);
    assert.equal(sky.position.x, 1);
});
