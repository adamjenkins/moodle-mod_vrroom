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
 * The arrival director's clock and teleports (MAVR Overseer, 2026-12-15): the opening sweep takes its 2 s on a slow
 * phone too (real elapsed time, not at most 0.1 s a frame), a long hitch does not skip it, a hidden tab ends it, and a
 * teleport mid-sweep (a seat, "Bring everyone here", the test hooks) draws the new pose on the next frame.
 *
 * Run from the repository root:
 * node --import ./tests/js/support/amd-names.mjs --test tests/js/arrivaldirector.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const noop = () => undefined;
const listeners = {};
globalThis.window = globalThis;
globalThis.matchMedia = () => ({matches: false});
globalThis.document = {
    hidden: false,
    visibilityState: 'visible',
    addEventListener: (type, fn) => {
        (listeners[type] = listeners[type] || []).push(fn);
    },
    removeEventListener: noop,
};

const THREE = await import('../../runtime/builtin/amd/src/three.js');
const {createDirector} = await import('../../runtime/builtin/amd/src/arrival.js');

/**
 * A director over a rig at the eye, standing at [x, 0, z] facing yaw 0.
 *
 * @returns {Object} {director, rig, camera}
 */
const setup = () => {
    const rig = new THREE.Group();
    const camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.05, 500);
    camera.position.set(0, 1.6, 0);
    rig.add(camera);
    rig.updateMatrixWorld(true);
    const director = createDirector(THREE, {camera: camera, rig: rig, stage: null, isXr: () => false});
    return {director, rig, camera};
};

/**
 * Where the next frame is drawn from: the camera's world position between beforeRender() and afterRender().
 *
 * @param {Object} s The setup.
 * @returns {Object} THREE.Vector3
 */
const drawnAt = (s) => {
    s.director.beforeRender();
    s.rig.updateMatrixWorld(true);
    const p = s.camera.getWorldPosition(new THREE.Vector3());
    s.director.afterRender();
    return p;
};

test('bug: at 4 frames a second the opening sweep still ends within 2.2 s', () => {
    const s = setup();
    s.director.sweepFrom(new THREE.Vector3(0, 4, 4), new THREE.Vector3(0, 1.6, -5));
    let t = 0;
    while (s.director.isSweeping() && t < 20) {
        s.director.update(0.25);
        t += 0.25;
    }
    assert.ok(t <= 2.2, `the sweep took ${t} s of a 4 fps clock`);
});

test('a hitch of several seconds (a long first frame) advances it by one short step, not to its end', () => {
    const s = setup();
    s.director.sweepFrom(new THREE.Vector3(0, 4, 4), new THREE.Vector3(0, 1.6, -5));
    s.director.update(3);
    assert.ok(s.director.isSweeping(), 'still sweeping after a 3 s frame');
});

test('a hidden tab ends the sweep: back on the page, the real view is drawn', () => {
    const s = setup();
    s.director.sweepFrom(new THREE.Vector3(0, 4, 4), new THREE.Vector3(0, 1.6, -5));
    s.director.update(0.25);
    globalThis.document.hidden = true;
    globalThis.document.visibilityState = 'hidden';
    (listeners.visibilitychange || []).forEach((fn) => fn());
    globalThis.document.hidden = false;
    globalThis.document.visibilityState = 'visible';
    assert.equal(s.director.isSweeping(), false);
    s.director.dispose();
});

test('bug: a teleport mid-sweep draws the new pose on the next frame', () => {
    const s = setup();
    s.director.sweepFrom(new THREE.Vector3(0, 4, 4), new THREE.Vector3(0, 1.6, -5));
    s.director.update(0.25);
    // The controls move the walker (controls.teleport) and tell the viewer (onTeleport), which cuts the director.
    s.rig.position.set(2.5, 0, 9.5);
    s.rig.updateMatrixWorld(true);
    if (typeof s.director.cut === 'function') {
        s.director.cut();
    }
    const p = drawnAt(s);
    assert.ok(p.distanceTo(new THREE.Vector3(2.5, 1.6, 9.5)) < 1e-6, `drawn at ${p.toArray().map((v) => v.toFixed(2))}`);
});

test('every teleport tells the viewer, which cuts the director', () => {
    const controls = readFileSync(new URL('../../runtime/builtin/amd/src/controls.js', import.meta.url), 'utf8');
    const teleport = controls.slice(controls.indexOf('        teleport(pos, yawdeg) {'));
    assert.match(teleport.slice(0, 600), /tellTeleport\(\);/, 'controls.teleport() tells the viewer');
    assert.match(controls, /const tellTeleport = typeof options\.onTeleport === 'function' \? options\.onTeleport : /,
        'by options.onTeleport');
    const viewer = readFileSync(new URL('../../runtime/builtin/amd/src/viewer.js', import.meta.url), 'utf8');
    assert.match(viewer, /onTeleport: \(\) => director\.cut\(\)/, 'the viewer wires it to director.cut()');
});

test('the arrival\'s own placement (startAtView) does not cut its own sweep', async() => {
    const {startAtView} = await import('../../runtime/builtin/amd/src/arrival.js');
    const s = setup();
    // Controls as the viewer wires them: every teleport cuts the director (onTeleport: () => director.cut()).
    const pose = {p: [0, 0, 0], yaw: 0};
    const controls = {
        findStart: (p) => ({position: p}),
        teleport: (p, yaw) => {
            s.director.cut();
            pose.p = p.slice();
            pose.yaw = yaw;
            s.rig.position.set(p[0], p[1], p[2]);
            s.rig.updateMatrixWorld(true);
        },
        getPosition: () => pose.p.slice(),
        setLook: () => undefined,
    };
    const started = startAtView(THREE, {position: [0, 1.6, 6], look: [0, 1.6, -4]}, {controls: controls, director: s.director, eye: 1.6});
    assert.equal(started, true);
    assert.equal(s.director.isSweeping(), true, 'the opening sweep runs after the arrival placed the walker');
    const p = drawnAt(s);
    assert.ok(p.distanceTo(new THREE.Vector3(0, 1.6, 6)) > 0.5, `the first frame is drawn from the sweep's start, at ${p.toArray()}`);
});
