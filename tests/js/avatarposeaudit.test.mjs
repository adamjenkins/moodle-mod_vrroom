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
 * The faults of the pose audit of 2026-12-15 (dev-docs audit-2026-12-15, MAVR Overseer's order): a rod held by its shaft,
 * hands on a log's surface, a raised arm clear of a hat's brim, a seated skirt over the seat, folded arms on the chest.
 *
 * Run from the repository root:
 * node --import ./tests/js/support/amd-names.mjs --test tests/js/avatarposeaudit.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

// A stand-in 2D context: every call answers with something that takes any call in turn (a gradient, measured text).
const anything = () => new Proxy(function() {
    return undefined;
}, {get: (t, k) => (k in t ? t[k] : ({width: 10, data: []})[k] ?? anything()), apply: () => anything(),
    set: (t, k, v) => {
        t[k] = v;
        return true;
    }});
globalThis.document = {createElement: () => ({width: 0, height: 0, getContext: () => anything(), toJSON: () => ({})})};

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const AM = await import('../../runtime/builtin/amd/src/live/avatarmodel-lazy.js');

let clock = 1000;
globalThis.performance.now = () => clock;

const STAND = [0, 1.6, 0, 0, 0, 0, 1];
const SAT = [0, 1.2, -0.05, 0, 0, 0, 1];

/**
 * An avatar in a scene, on the floor at the origin facing -Z.
 *
 * @param {Object} look Its appearance (over the schema).
 * @param {string} seed Its seed.
 * @returns {Object} {a, scene}
 */
const make = (look, seed = 'audit') => {
    clock = 1000;
    const scene = new THREE.Scene();
    const a = AM.createAvatar(THREE, {schema: 'vrroom-avatar/1', hands: 'natural', face: 'drawn', ...look}, {seed: seed});
    scene.add(a.group);
    a.setGround(0);
    return {a, scene};
};

/**
 * Play the avatar on.
 *
 * @param {Object} a The avatar.
 * @param {number} ms How long.
 * @param {number[]} head The head's pose.
 * @param {Function} each Called each frame with the ms since the start (optional).
 */
const play = (a, ms, head, each = null) => {
    const start = clock;
    for (; clock < start + ms; clock += 33) {
        a.setPose({h: head, l: null, r: null}, '3d');
        a.update(clock);
        if (each) {
            a.group.updateMatrixWorld(true);
            each(clock - start);
        }
    }
    a.group.updateMatrixWorld(true);
};

/**
 * A mesh's points in the world.
 *
 * @param {Object} mesh The mesh.
 * @returns {Object[]} THREE.Vector3s.
 */
const points = (mesh) => {
    const p = mesh.geometry.attributes.position;
    return Array.from({length: p.count}, (_, i) => new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld));
};

const wrist = (a, side) => a.group.getObjectByName(side + 'hand').parent.getWorldPosition(new THREE.Vector3());

/**
 * How far a point is from a line.
 *
 * @param {Object} p The point (THREE.Vector3).
 * @param {Object} at A point on the line.
 * @param {Object} along Its unit direction.
 * @returns {number}
 */
const offLine = (p, at, along) => {
    const d = p.clone().sub(at);
    return d.sub(along.clone().multiplyScalar(d.dot(along))).length();
};

test('a slim rod is held in one hand on its shaft, however it is tilted (the rods table, Te Ataarangi)', () => {
    // Audit fault 1: a 1.4 m rod tilted 0.5 rad was taken for a wide thing (its box 0.68 m deep), held in two hands either
    // side of it, 0.28 and 0.35 m off it.
    [0, 0.5, 1.1].forEach((tilt) => {
        const {a, scene} = make({outfit: 'hoodie', hair: 'curly', body: 'slim'});
        play(a, 300, STAND);
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.4, 10));
        rod.position.set(0.24, 1.0, -0.32);
        rod.rotation.x = -tilt;
        scene.add(rod);
        scene.updateMatrixWorld(true);
        assert.equal(AM.heldItems(THREE, [{object: rod}])[0].half, 0, `tilted ${tilt}: one-handed`);
        a.setHeldObjects([{object: rod, key: 'rod'}]);
        play(a, 1500, STAND);
        const axis = new THREE.Vector3(0, 1, 0).applyQuaternion(rod.quaternion);
        const near = Math.min(...['left', 'right'].map((s) => offLine(wrist(a, s), rod.position, axis)));
        assert.ok(near < 0.06, `tilted ${tilt}: the nearer wrist ${near.toFixed(3)} m off the rod's axis`);
        a.dispose();
    });
    // A wide thing is still held in both hands, either side of it.
    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.3, 0.3));
    crate.position.set(0, 1, -0.4);
    crate.updateMatrixWorld(true);
    assert.ok(AM.heldItems(THREE, [{object: crate}])[0].half > 0.2, 'a crate 0.6 m wide in both hands');
});

test('a log carried by its end, pointing ahead: the hands on its surface either side, not inside it', () => {
    // Audit fault 2: the hands went HELD.across (7 cm) either side of its middle line, inside a log of radius 9 cm.
    [0.06, 0.09, 0.13].forEach((radius) => {
        const {a, scene} = make({outfit: 'hoodie', hair: 'curly', body: 'slim'});
        const log = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 1.7, 14));
        log.position.set(0, 0.95, -0.9725);
        log.rotation.x = Math.PI / 2;
        scene.add(log);
        scene.updateMatrixWorld(true);
        a.setHeldObjects([{object: log, key: 'log', grip: {at: [0, 0.7225, 0], along: [0, 1, 0]}}]);
        play(a, 2000, STAND);
        const along = new THREE.Vector3(0, 0, 1);
        ['left', 'right'].forEach((side) => {
            const off = offLine(wrist(a, side), log.position, along);
            assert.ok(off >= radius && off <= radius + 0.06, `radius ${radius}: the ${side} wrist ${off.toFixed(3)} m from the ` +
                `log's middle line`);
        });
        a.dispose();
    });
});

test('a raised hand clears the brim of a top hat and a sun hat', () => {
    // Audit fault 3: the raised arm went up through the brim.
    ['tophat', 'sunhat'].forEach((hat) => {
        const {a} = make({outfit: hat === 'tophat' ? 'tailcoat' : 'explorer', hat: hat, hair: 'short'});
        play(a, 300, STAND);
        a.raiseHand(true);
        play(a, 1500, STAND);
        const box = new THREE.Box3().setFromObject(a.group.getObjectByName('hat'));
        const centre = box.getCenter(new THREE.Vector3());
        const brim = Math.max(box.max.x - box.min.x, box.max.z - box.min.z) / 2;
        const inside = points(a.group.getObjectByName('rightarm')).filter((p) => p.y > box.min.y && p.y < box.min.y + 0.03 &&
            Math.hypot(p.x - centre.x, p.z - centre.z) < brim);
        assert.equal(inside.length, 0, `${hat}: ${inside.length} points of the raised arm inside the brim (radius ` +
            `${brim.toFixed(3)} m), the nearest ${inside.length ? Math.min(...inside.map((p) => Math.hypot(p.x - centre.x,
                p.z - centre.z))).toFixed(3) : '-'} m from the head's middle`);
        a.dispose();
    });
});

test('a seated skirt lies over the seat: none of it below the seat\'s top where the seat is', () => {
    // Audit fault 5: the qipao's skirt hung down through a bench seat (its front edge 0.2 m ahead of the hips).
    const bad = [];
    [['settled', true], ['back', true], ['settled', false], ['back', false]].forEach(([way, wide]) => {
        const {a} = make({outfit: 'qipao', hair: 'bun', body: 'slim'});
        a.setIdle(true);
        a.sit({position: [0, 0.45, 0], yaw: 0, wide: wide, back: true, ground: 0, way: way});
        play(a, 12000, SAT);
        const cloth = [];
        a.group.traverse((o) => {
            if (o.isMesh && o.visible && o.name === 'costumecloth') {
                cloth.push(...points(o));
            }
        });
        // A bench goes on to the sides; on a chair (avatarwardrobe SEAT_HALF, 0.22 m) cloth beyond its sides falls past
        // them, as a robe's does (feat/cloth-drape, 2026-12-15).
        const through = cloth.filter((p) => p.y < 0.445 && p.y > 0.4 && p.z > -0.2 && p.z < 0.22 &&
            Math.abs(p.x) < (wide ? 0.45 : 0.21));
        if (through.length) {
            bad.push(`${way} ${wide ? 'bench' : 'chair'}: ${through.length} points, the furthest forward at z ` +
                `${Math.min(...through.map((p) => p.z)).toFixed(3)}`);
        }
        a.dispose();
    });
    assert.equal(bad.length, 0, `the skirt through the seat: ${bad.join('; ')}`);
});

test('folded arms (the fold fidget) lie against the chest, not held out in front of it', () => {
    // Audit fault 7: seated (seed audit) from 2 to 5 s the arms fold, the hands 0.3 m in front of the lap, about 18 cm off
    // the body (avatarmotion fold: "the arms folded in front of the chest ... outside the body").
    const {a} = make({outfit: 'hoodie', hair: 'curly', body: 'slim'});
    a.setIdle(true);
    a.sit({position: [0, 0.45, 0], yaw: 0, wide: true, back: true, ground: 0, way: 'settled'});
    play(a, 3500, SAT);
    const l = wrist(a, 'left');
    const r = wrist(a, 'right');
    assert.ok(l.x > 0 && r.x < 0, `the arms are folded now (left wrist at x ${l.x.toFixed(2)}, right ${r.x.toFixed(2)})`);
    const body = [];
    a.group.traverse((o) => {
        if (o.isMesh && (o.name === 'torsobody' || o.name === 'costumepart')) {
            body.push(...points(o));
        }
    });
    // The middle of each forearm, across the chest (a crossed wrist is at the flank, where the body curves away).
    ['left', 'right'].forEach((side) => {
        const w = new THREE.Vector3(...a.armPoints(side).fore);
        const front = Math.min(...body.filter((p) => Math.abs(p.y - w.y) < 0.03 && Math.abs(p.x - w.x) < 0.04).map((p) => p.z));
        const off = front - w.z;
        assert.ok(off > 0.02 && off < 0.09, `the ${side} forearm's middle ${(off * 100).toFixed(1)} cm in front of the body`);
    });
    a.dispose();
});

test('torsoFront(): how far the belly or chest reaches ahead of the head, for each body and costume (a log carried at its end)', async() => {
    // Audit fault 4: a log's near end, held 0.25 m ahead with 0.13 m of it beyond the grip, reached into a broad belly.
    // VR Runtime Companion's carry puts the hands at least torsoFront() + the log beyond the grip + 0.05 ahead.
    const WR = await import('../../runtime/builtin/amd/src/live/avatarwardrobe-lazy.js');
    ['capsule', 'slim', 'broad'].forEach((body) => [{}, ...Object.keys(WR.GROUPS).map((o) => ({outfit: o}))].forEach((dress) => {
        const look = {body: body, hair: 'short', ...dress};
        const {a} = make(look);
        play(a, 500, STAND);
        let front = 0;
        a.group.traverse((o) => {
            if (o.isMesh && o.visible && ['torsobody', 'torsohips', 'costumepart', 'costumecloth'].includes(o.name)) {
                points(o).forEach((p) => {
                    if (p.y > 0.75 && p.y < 1.35 && Math.abs(p.x) < 0.12) {
                        front = Math.max(front, -p.z);
                    }
                });
            }
        });
        const said = AM.torsoFront({schema: 'vrroom-avatar/1', ...look});
        assert.ok(said >= front - 0.005 && said <= front + 0.04, `${body} ${dress.outfit || 'default'}: torsoFront ` +
            `${said.toFixed(3)} m, the body's front ${front.toFixed(3)} m ahead of the head`);
        a.dispose();
    }));
});

test('a log held across the body by a grip near its end: both hands on the log, none past its end', () => {
    // VR Runtime Companion's end grips sit 4 cm in from a log's ends (heavy.js PAST_GRIP_MOST, 2026-12-15); across the body
    // the hands went HELD.grip (20 cm) either side of the grip along it, one 16 cm past the end, in the air.
    const {a, scene} = make({outfit: 'hoodie', hair: 'curly', body: 'slim'});
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 1.7, 14));
    log.rotation.z = Math.PI / 2;
    log.position.set(0.81, 0.95, -0.3);
    scene.add(log);
    scene.updateMatrixWorld(true);
    a.setHeldObjects([{object: log, key: 'log', grip: {at: [0, 0.81, 0], along: [0, 1, 0]}}]);
    play(a, 2000, STAND);
    // Its axis runs along X; the end near the grip is at x -0.04.
    ['left', 'right'].forEach((side) => {
        const x = wrist(a, side).x;
        assert.ok(x >= -0.04 + 0.025, `the ${side} wrist at x ${x.toFixed(3)}, the log's end at -0.040`);
    });
    a.dispose();
});
