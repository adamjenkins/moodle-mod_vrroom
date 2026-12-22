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
 * Tests that nothing drawn moves the camera it is drawn for. In a headset three.js sets each eye's world matrix by hand (the visitor's
 * place in the room, then the head's pose); getWorldPosition() on it works the matrix out anew without that place, and all that is
 * drawn after it in the frame (what is see-through: panels, the wrist, name tags, shadows) stands somewhere else.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/eyecamera.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync, readFileSync} from 'node:fs';

/** A canvas that takes every call and draws nothing. */
const nothing = new Proxy(function() {
    return undefined;
}, {get: (target, key) => (key === 'width' ? 10 : nothing), apply: () => nothing});
globalThis.document = globalThis.document || {createElement: () => ({width: 0, height: 0, getContext: () => new Proxy({}, {
    get: (target, key) => (key in target ? target[key] : nothing),
    set: (target, key, value) => {
        target[key] = value;
        return true;
    }})})};

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const {createAvatar} = await import('../../runtime/builtin/amd/src/live/avatarmodel-lazy.js');

/**
 * An eye's camera as three.js makes it (WebXRManager updateCamera()): no parent, its matrix the pose in the headset's space.
 *
 * @returns {Object} THREE.PerspectiveCamera, 8 m from the middle of the room
 */
const eyeCamera = () => {
    const rig = new THREE.Matrix4().makeRotationY(1).setPosition(-7.3, 0, 2.7);
    const eye = new THREE.PerspectiveCamera(90, 1, 0.05, 100);
    eye.matrix.makeTranslation(0, 1.6, 0);
    eye.matrix.decompose(eye.position, eye.quaternion, eye.scale);
    eye.matrixWorld.multiplyMatrices(rig, eye.matrix);
    eye.matrixWorldInverse.copy(eye.matrixWorld).invert();
    return eye;
};

test('Drawing a person, their name tag and marks included, leaves an eye\'s camera where it is, and the tag is drawn for it', () => {
    const avatar = createAvatar(THREE, null, {name: 'Anna', seed: 'anna', mode: 'npc'});
    avatar.group.position.set(-9.2, 0, 2.7);
    avatar.group.updateMatrixWorld(true);
    const eye = eyeCamera();
    const was = eye.matrixWorld.toArray();
    let drawn = 0;
    avatar.group.traverse((part) => {
        if (part.onBeforeRender === THREE.Object3D.prototype.onBeforeRender) {
            return;
        }
        drawn++;
        part.onBeforeRender(null, null, eye, part.geometry, [].concat(part.material)[0], null);
        assert.deepEqual(eye.matrixWorld.toArray(), was, `${part.name || part.type} moved the camera`);
    });
    assert.ok(drawn > 4, `${drawn} parts with something to do`);
});

test('No drawing hook asks its camera for its world position, which would move an eye\'s', () => {
    const root = new URL('../../runtime/builtin/amd/src/', import.meta.url);
    const files = readdirSync(root, {recursive: true}).filter((name) => name.endsWith('.js') && !/three-lazy|rapier/.test(name));
    const wrong = [];
    files.forEach((name) => {
        const source = readFileSync(new URL(name, root), 'utf8');
        // Every function given (renderer, scene, camera): up to the end of its block, by its indentation.
        for (const found of source.matchAll(/^( *)[^\n]*\((?:renderer|r), scene, camera\b[^\n]*\{\n([\s\S]*?)\n\1\}/gm)) {
            if (/camera\.(getWorld|updateMatrixWorld|updateWorldMatrix)/.test(found[2])) {
                wrong.push(`${name}:${source.slice(0, found.index).split('\n').length}`);
            }
        }
    });
    assert.deepEqual(wrong, []);
});
