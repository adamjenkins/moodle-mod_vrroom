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
 * Wrists that bend as wrists do (owner, 2026-12-15: "when the avatar is pulling out a watch ... its wrist, basically. The
 * wrist is bending in the wrong direction"; his screenshot: a seated tailcoat avatar holding the fob watch in a palm-down
 * fist, knuckles up, the watch on the outside facing away). A person reading a pocket watch holds it in the palm turned
 * up to the face. So: the watch read seated in a tailcoat is in an upturned palm with its dial to the eyes; the phone
 * the same; every move and fidget keeps each wrist within the human range (towards the palm up to 80°, towards the back
 * up to 65°, 30° to the side); and in the wave (owner: "the thumb was on the correct side") the right palm faces out
 * with its thumb towards the body's middle (a regression check).
 *
 * Run from the repository root:
 * node --import ./tests/js/support/amd-names.mjs --test --test-timeout=60000 tests/js/avatarwrist.test.mjs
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
const MOTION = await import('../../runtime/builtin/amd/src/live/avatarmotion-lazy.js');

const DEG = 180 / Math.PI;
/** The human range (degrees): flexion (towards the palm), extension (towards the back of the hand), side. */
const RANGE = {flex: 80, extend: 65, side: 30};

/**
 * A hand's bend against its forearm, as the model's limitWrist() reads it in the hand holder's frame (fingers -Z, palm
 * -Y): flex + towards the palm, side; or null when the hand is not shown.
 *
 * @param {Object} a The avatar.
 * @param {number} side 0 left, 1 right.
 * @returns {Object|null} {flex, side} degrees
 */
const bend = (a, side) => {
    const n = side ? 'right' : 'left';
    const holder = a.group.getObjectByName(n + 'handholder');
    const elbow = a.group.getObjectByName(n + 'elbow');
    if (!holder || !holder.visible || !elbow) {
        return null;
    }
    const q = holder.quaternion;
    const wrist = holder.position.clone().add(new THREE.Vector3(0, 0, 0.05).applyQuaternion(q));
    const fore = wrist.clone().sub(elbow.position).normalize().applyQuaternion(q.clone().invert());
    const ahead = Math.max(-fore.z, 1e-6);
    return {flex: Math.atan2(fore.y, ahead) * DEG, side: Math.atan2(fore.x, ahead) * DEG};
};

/**
 * A direction of the hand holder's frame in the world.
 *
 * @param {Object} a The avatar.
 * @param {number} side 0 left, 1 right.
 * @param {number[]} v [x, y, z] in the holder's frame.
 * @returns {Object} THREE.Vector3
 */
const handAxis = (a, side, v) => {
    const holder = a.group.getObjectByName((side ? 'right' : 'left') + 'handholder');
    holder.updateWorldMatrix(true, false);
    const q = new THREE.Quaternion();
    holder.getWorldQuaternion(q);
    return new THREE.Vector3(...v).applyQuaternion(q).normalize();
};

/**
 * How far the pocket watch's case is off the palm, in the hand holder's frame (fingers -Z, palm -Y; the watch is a child
 * of it): the smallest gap along the case's axis between its back (the palm's side of it, +Y) and the hand's surface
 * within the case's round footprint, the hand's fingers curled as now (its morph targets applied). 0 when they touch
 * or overlap.
 *
 * @param {Object} a The avatar.
 * @returns {number} m
 */
const caseGap = (a) => {
    const holder = a.group.getObjectByName('righthandholder');
    const hand = a.group.getObjectByName('righthand');
    const watch = a.group.getObjectByName('watch');
    const radius = AM.WATCH.radius;
    const back = watch.position.y + AM.WATCH.depth / 2;
    holder.updateWorldMatrix(true, true);
    const into = holder.matrixWorld.clone().invert().multiply(hand.matrixWorld);
    const position = hand.geometry.attributes.position;
    const morphs = hand.geometry.morphAttributes.position || [];
    const v = new THREE.Vector3();
    const m = new THREE.Vector3();
    let gap = Infinity;
    for (let i = 0; i < position.count; i++) {
        v.fromBufferAttribute(position, i);
        morphs.forEach((attribute, k) => {
            const w = hand.morphTargetInfluences[k];
            if (w) {
                m.fromBufferAttribute(attribute, i);
                if (hand.geometry.morphTargetsRelative) {
                    v.addScaledVector(m, w);
                } else {
                    v.lerp(m, w);
                }
            }
        });
        v.applyMatrix4(into);
        if (Math.hypot(v.x - watch.position.x, v.z - watch.position.z) < radius && v.y >= watch.position.y) {
            gap = Math.min(gap, Math.max(0, v.y - back));
        }
    }
    return gap;
};

/**
 * Run a seated avatar's idle clock until its phone fidget (in a tailcoat: the pocket watch) has the prop highest, and
 * report the hand then: the palm's normal and the prop's face against up and the eyes.
 *
 * @param {string} outfit The costume.
 * @param {string} prop 'watch' or 'phone'
 * @returns {Object} {palmup, toeyes, gap (the watch: caseGap()), thumbout and thumbup (the right thumb's outwards and up parts then), thumbdown (the lowest the thumb
 *     pointed while the prop showed: its up part), frames, seed}
 */
const readingPose = (outfit, prop) => {
    const real = globalThis.performance.now;
    let at = 1000;
    globalThis.performance.now = () => at;
    try {
        for (let k = 0; k < 12; k++) {
            const a = AM.createAvatar(THREE, {...AM.DEFAULT_APPEARANCE, outfit: outfit}, {seed: 'ph-' + k});
            a.setIdle(true);
            a.sit({position: [0, 0.45, 0], yaw: 0});
            const object = a.group.getObjectByName(prop);
            let best = null;
            let frames = 0;
            let thumbdown = 1;
            for (at = 1000; at < 241000; at += 100) {
                a.setPose({h: [0, 1.2, 0, 0, 0, 0, 1], l: null, r: null}, '3d');
                a.update(at);
                if (!object.visible || !object.parent.visible) {
                    continue;
                }
                frames++;
                a.group.updateMatrixWorld(true);
                // The right thumb (the holder's -X): over the hand as the forearm turns the palm up (supination), never
                // under it (the forearm turned the other way, past where it goes: the owner's palm-down fist).
                thumbdown = Math.min(thumbdown, handAxis(a, 1, [-1, 0, 0]).y);
                const where = object.getWorldPosition(new THREE.Vector3());
                if (!best || where.y > best.y) {
                    const head = a.group.getObjectByName('head') || a.group;
                    const eyes = head.getWorldPosition(new THREE.Vector3());
                    // The dial (and the screen) face the palm's side of the hand: the holder's -Y.
                    const face = handAxis(a, 1, [0, -1, 0]);
                    best = {y: where.y, palmup: face.y, toeyes: face.dot(eyes.clone().sub(where).normalize()),
                        thumbout: handAxis(a, 1, [-1, 0, 0]).x, thumbup: handAxis(a, 1, [-1, 0, 0]).y,
                        gap: prop === 'watch' ? caseGap(a) : 0};
                }
            }
            a.dispose();
            if (best) {
                return {palmup: best.palmup, toeyes: best.toeyes, thumbout: best.thumbout, thumbup: best.thumbup, gap: best.gap,
                    thumbdown: thumbdown,
                    frames: frames, seed: 'ph-' + k};
            }
        }
    } finally {
        globalThis.performance.now = real;
    }
    return null;
};

test('the pocket watch, seated in a tailcoat: read from an upturned palm, the dial to the eyes', () => {
    const r = readingPose('tailcoat', 'watch');
    assert.ok(r, 'a seated tailcoat takes out the watch within four minutes');
    assert.ok(r.palmup > 0.5, `the palm turned up under the watch (its normal's up: ${r.palmup.toFixed(2)})`);
    // Measured 2026-12-15 at the reading pose (seed 'sheet', shoot sheets in dev-docs): unfixed, the thumb pointed down (-0.44) and the dial 0.67 to
    // the eyes (turned out, to the front); fixed, the thumb up (0.61) and the dial 0.84 to the eyes.
    assert.ok(r.toeyes > 0.75, `the dial faces the eyes (${r.toeyes.toFixed(2)})`);
    assert.ok(r.thumbup > 0.3, `the thumb up on the hand reading it, not turned under (${r.thumbup.toFixed(2)})`);
    // Overseer (2026-12-15): "Put the case in the palm, touching it, with a curled grip ... the case-to-palm distance at
    // the reading keyframe is under about 1 cm." (It was held 2.5 cm out, beyond a fist's fingers.)
    assert.ok(r.gap < 0.01, `the case lies in the palm (${(r.gap * 100).toFixed(1)} cm off it)`);
    assert.ok(r.thumbout > 0, `the thumb on the outside of the upturned right hand (${r.thumbout.toFixed(2)})`);
    assert.ok(r.thumbdown > -0.3, `the thumb never turned under the hand on the way (lowest: ${r.thumbdown.toFixed(2)})`);
});

test('the phone, seated: in an upturned palm, the screen to the eyes', () => {
    const r = readingPose('none', 'phone');
    assert.ok(r, 'a seated person takes out the phone within four minutes');
    assert.ok(r.palmup > 0.3, `the palm turned up (${r.palmup.toFixed(2)})`);
    assert.ok(r.toeyes > 0.5, `the screen faces the eyes (${r.toeyes.toFixed(2)})`);
    assert.ok(r.thumbdown > -0.3, `the thumb never turned under the hand on the way (lowest: ${r.thumbdown.toFixed(2)})`);
});

test('every move and every fidget keeps each wrist within the human range, never bent the wrong way', () => {
    const real = globalThis.performance.now;
    let at = 1000;
    globalThis.performance.now = () => at;
    const worst = {};
    const note = (key, b) => {
        if (!b) {
            return;
        }
        const w = worst[key] || (worst[key] = {flex: 0, extend: 0, side: 0});
        w.flex = Math.max(w.flex, b.flex);
        w.extend = Math.max(w.extend, -b.flex);
        w.side = Math.max(w.side, Math.abs(b.side));
    };
    try {
        Object.keys(MOTION.MOVES).forEach((name) => {
            const a = AM.createAvatar(THREE, {...AM.DEFAULT_APPEARANCE}, {seed: 'mv-' + name});
            at = 1000;
            a.setPose({h: [0, 1.6, 0, 0, 0, 0, 1], l: null, r: null}, '3d');
            a.update(at);
            a.move(name);
            for (; at < 1000 + MOTION.MOVES[name].duration; at += 50) {
                a.setPose({h: [0, 1.6, 0, 0, 0, 0, 1], l: null, r: null}, '3d');
                a.update(at);
                [0, 1].forEach((side) => note(`move ${name} ${side ? 'right' : 'left'}`, bend(a, side)));
            }
            a.dispose();
        });
        ['none', 'tailcoat'].forEach((outfit) => [true, false].forEach((seated) => {
            for (let k = 0; k < 4; k++) {
                const a = AM.createAvatar(THREE, {...AM.DEFAULT_APPEARANCE, outfit: outfit}, {seed: `fg-${outfit}-${k}`});
                a.setIdle(true);
                if (seated) {
                    a.sit({position: [0, 0.45, 0], yaw: 0});
                }
                for (at = 1000; at < 241000; at += 100) {
                    a.setPose({h: [0, seated ? 1.2 : 1.6, 0, 0, 0, 0, 1], l: null, r: null}, '3d');
                    a.update(at);
                    [0, 1].forEach((side) => note(`fidgets ${outfit} ${seated ? 'seated' : 'standing'} ${side ? 'right' : 'left'}`,
                        bend(a, side)));
                }
                a.dispose();
            }
        }));
    } finally {
        globalThis.performance.now = real;
    }
    const over = Object.entries(worst).filter(([, w]) => w.flex > RANGE.flex + 0.5 || w.extend > RANGE.extend + 0.5
        || w.side > RANGE.side + 0.5).map(([k, w]) => `${k}: flex ${w.flex.toFixed(0)}, extend ${w.extend.toFixed(0)}, `
        + `side ${w.side.toFixed(0)}`);
    assert.deepEqual(over, [], 'past the human range');
});

test('the wave: the right palm faces out, its thumb towards the body\'s middle (a regression check)', () => {
    const real = globalThis.performance.now;
    let at = 1000;
    globalThis.performance.now = () => at;
    try {
        const a = AM.createAvatar(THREE, {...AM.DEFAULT_APPEARANCE}, {seed: 'wave'});
        a.setPose({h: [0, 1.6, 0, 0, 0, 0, 1], l: null, r: null}, '3d');
        a.update(at);
        a.move('wave');
        let checked = 0;
        for (; at < 1000 + MOTION.MOVES.wave.duration; at += 50) {
            a.setPose({h: [0, 1.6, 0, 0, 0, 0, 1], l: null, r: null}, '3d');
            a.update(at);
            if (at - 1000 < 500 || at - 1000 > MOTION.MOVES.wave.duration - 500) {
                continue;
            }
            // The avatar faces -Z: the palm (holder -Y) to the front, the right thumb (holder -X) towards -X, the middle.
            const palm = handAxis(a, 1, [0, -1, 0]);
            const thumb = handAxis(a, 1, [-1, 0, 0]);
            assert.ok(palm.z < -0.3, `the palm faces out at ${at - 1000} ms (${palm.z.toFixed(2)})`);
            assert.ok(thumb.x < -0.3, `the thumb towards the middle at ${at - 1000} ms (${thumb.x.toFixed(2)})`);
            checked++;
        }
        assert.ok(checked > 10, 'checked through the wave');
        a.dispose();
    } finally {
        globalThis.performance.now = real;
    }
});
