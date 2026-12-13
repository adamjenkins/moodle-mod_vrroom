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
 * "Click the floor to walk there" shows only when a click could walk (vrroomruntime_builtin/coach tipFor and
 * controls floorInView): in a walk mode, with a floor in view, and not while an exhibit's follow view (the orrery's
 * ride with the Earth) holds the camera. Reported in the Space room, 2026-12-13.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/coachwalk.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

const noop = () => undefined;
globalThis.window = globalThis;
window.addEventListener = noop;
window.removeEventListener = noop;
window.matchMedia = () => ({matches: false, addEventListener: noop, removeEventListener: noop});
globalThis.document = globalThis.document || {addEventListener: noop, removeEventListener: noop, hidden: false};

const THREE = await import('../../runtime/builtin/amd/src/three.js');
const {attach} = await import('../../runtime/builtin/amd/src/controls.js');
const {tipFor} = await import('../../runtime/builtin/amd/src/coach.js');

/**
 * Controls on a stub canvas in a room with a flat floor and no walk mesh.
 *
 * @param {Object} extra more options for attach()
 * @returns {Object} {controls, camera}
 */
const walker = (extra = {}) => {
    const canvas = {
        addEventListener: noop,
        removeEventListener: noop,
        getBoundingClientRect: () => ({left: 0, top: 0, width: 800, height: 600}),
        setPointerCapture: noop,
        releasePointerCapture: noop,
        focus: noop,
        style: {},
    };
    const camera = new THREE.PerspectiveCamera(70, 4 / 3, 0.05, 500);
    const controls = attach(camera, canvas, Object.assign({obstacles: () => [], walkmesh: () => null, isRoom: () => true},
        extra));
    controls.update(1 / 60);
    return {controls, camera};
};

test('the walking tip waits while a click could not walk, and shows when it could', () => {
    const state = {looked: true, moved: false, stationsDone: 0, touch: false};
    assert.equal(tipFor({...state, canWalk: false}), 'none');
    assert.equal(tipFor({...state, canWalk: false, touch: true}), 'none');
    assert.equal(tipFor({...state, canWalk: true}), 'move');
    assert.equal(tipFor(state), 'move', 'without the check, as before');
    // The other tips do not wait for it.
    assert.equal(tipFor({...state, looked: false, canWalk: false}), 'look');
    assert.equal(tipFor({...state, moved: true, canWalk: false}), 'station');
});

test('a floor is in view while walking, not while carried by a follow view', () => {
    const {controls} = walker();
    assert.equal(controls.getMovement(), 'walk');
    assert.equal(controls.floorInView(), true, 'standing on the floor, looking ahead');
    // Riding with the Earth: carried high above the floor, looking at a point in the sky.
    controls.carry([0, 40, 0], [0, 40, -5], null, {orbit: [0, 40, -5]});
    controls.update(1 / 60);
    assert.equal(controls.isCarried(), true);
    assert.equal(controls.floorInView(), false, 'carried by the follow view');
});

test('no floor to click while flying or where nobody walks', () => {
    const {controls} = walker();
    controls.setMovement('fly');
    assert.equal(controls.getMovement(), 'fly');
    assert.equal(controls.floorInView(), false, 'flying');
    controls.setMovement('walk');
    controls.update(1 / 60);
    assert.equal(controls.floorInView(), true, 'landed');
    // A 360° photo: walking is off.
    controls.setWalk(false);
    assert.equal(controls.floorInView(), false, 'walking off');
});
