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
 * The own pose for a live room: head, and the hands in an immersive session, in room coordinates.
 *
 * Room coordinates are relative to the current room root, so a person who placed the room in
 * mixed reality and a person at a desktop agree on where things are.
 *
 * Hands: the grip of a controller when it has a pose; for hand tracking (where three.js updates
 * the hand joints and not the grip) the 'wrist' joint of the hand with that handedness, moved into
 * the grip frame (WRIST_TO_GRIP), so receivers draw both the same way. The pose frame of a hand is
 * the grip-space convention of the pose contract (live/codec.js): -Z along the index finger, +Y out
 * of the back of the hand.
 *
 * Gestures ("hands1", g [lg, la, rg, ra], codes as codec.js GESTURES) are worked out each sample:
 * - a controller: the amount is the trigger (button 0) value; the squeeze (button 1) pressed is a
 *   grip, the trigger pressed with the thumb off the thumbstick and touchpad (where the controller
 *   reports touches) or a trigger past half way is a point, anything else is open;
 * - a tracked hand: thumb tip within 2 cm of the index tip is a pinch, all four fingers curled is a
 *   grip, the index straight and the other three curled is a point, else open; the amount is the
 *   pinch strength (1 at 1 cm between the tips, 0 at 5 cm).
 *
 * @module     vrroomruntime_builtin/live/posesource
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** The two hands, in the order of the pose message fields l and r. */
const HANDEDNESS = ['left', 'right'];

/** Gesture codes (the same as codec.js GESTURES; kept here so this module needs no import). */
const GESTURE = Object.freeze({open: 0, point: 1, grip: 2, pinch: 3});

/**
 * From a tracked hand's wrist joint to the grip frame: an offset (m, in the wrist frame) to the
 * middle of a closed fist and a fixed rotation (quaternion x, y, z, w). The WebXR hand joints already
 * point -Z towards the fingers with +Y out of the back of the hand, so the rotation is the identity;
 * it is a constant so it can be tuned on a headset without touching the code that uses it.
 */
export const WRIST_TO_GRIP = Object.freeze({offset: Object.freeze([0, -0.02, -0.07]), rotation: Object.freeze([0, 0, 0, 1])});

/** Thumb tip to index tip closer than this is a pinch (m). */
const PINCH_DISTANCE = 0.02;

/** Pinch strength: 1 at or below the first distance, 0 at or above the second (m). */
const PINCH_STRENGTH = Object.freeze([0.01, 0.05]);

/** A finger is curled above this curl (0 straight .. 1 fully curled). */
const CURLED = 0.6;

/** A finger is straight below this curl. */
const STRAIGHT = 0.35;

/** The four fingers of the WebXR hand joint names. */
const FINGERS = Object.freeze(['index-finger', 'middle-finger', 'ring-finger', 'pinky-finger']);

/** The joints of a finger used for its curl, base to tip (the metacarpal hardly bends). */
const FINGER_JOINTS = Object.freeze(['phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip']);

/**
 * Clamp to 0..1.
 *
 * @param {number} value
 * @returns {number}
 */
const unit = (value) => Math.min(1, Math.max(0, Number(value) || 0));

/**
 * The gesture of a controller from its gamepad.
 *
 * @param {Object|null} gamepad XRInputSource.gamepad (xr-standard mapping).
 * @returns {number[]} [code, amount]
 */
export const controllerGesture = (gamepad) => {
    const buttons = gamepad && gamepad.buttons ? gamepad.buttons : [];
    const trigger = buttons[0] || null;
    const squeeze = buttons[1] || null;
    const amount = trigger ? unit(trigger.value) : 0;
    if (squeeze && (squeeze.pressed || Number(squeeze.value) > 0.5)) {
        return [GESTURE.grip, amount];
    }
    // Touchpad (2) and thumbstick (3): only where the controller reports touches.
    const thumbs = [buttons[2], buttons[3]].filter((b) => b && typeof b.touched === 'boolean');
    const thumbOff = thumbs.length > 0 && thumbs.every((b) => !b.touched);
    if ((trigger && trigger.pressed && thumbOff) || amount > 0.5) {
        return [GESTURE.point, amount];
    }
    return [GESTURE.open, amount];
};

/**
 * Curl of one finger from its joint positions: 0 straight, 1 folded.
 *
 * The distance from the base of the finger to its tip, against the length of its bones.
 *
 * @param {Object[]} points Positions {x, y, z} of the finger's joints, base to tip.
 * @returns {number|null} Curl, or null when a joint is missing.
 */
export const fingerCurl = (points) => {
    if (!points || points.length < 3 || points.some((p) => !p)) {
        return null;
    }
    let length = 0;
    for (let i = 1; i < points.length; i++) {
        const a = points[i - 1];
        const b = points[i];
        length += Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    }
    if (!(length > 1e-4)) {
        return null;
    }
    const first = points[0];
    const tip = points[points.length - 1];
    const ratio = Math.hypot(tip.x - first.x, tip.y - first.y, tip.z - first.z) / length;
    // About 1 for a straight finger, under 0.5 for a fist.
    return unit((0.95 - ratio) / 0.45);
};

/**
 * The gesture of a tracked hand from its joints.
 *
 * @param {Object} joints {name: {position: {x, y, z}, visible}} (three.js hand joints, all in the
 *     hand space, so distances between them are true).
 * @returns {number[]} [code, amount]
 */
export const trackedHandGesture = (joints) => {
    const at = (name) => {
        const joint = joints ? joints[name] : null;
        return joint && joint.position && joint.visible !== false ? joint.position : null;
    };
    const thumb = at('thumb-tip');
    const index = at('index-finger-tip');
    let amount = 0;
    let distance = Infinity;
    if (thumb && index) {
        distance = Math.hypot(thumb.x - index.x, thumb.y - index.y, thumb.z - index.z);
        amount = unit((PINCH_STRENGTH[1] - distance) / (PINCH_STRENGTH[1] - PINCH_STRENGTH[0]));
    }
    if (distance < PINCH_DISTANCE) {
        return [GESTURE.pinch, amount];
    }
    const curls = FINGERS.map((finger) => fingerCurl(FINGER_JOINTS.map((joint) => at(finger + '-' + joint))));
    if (curls.some((c) => c === null)) {
        return [GESTURE.open, amount];
    }
    const others = curls.slice(1).every((c) => c > CURLED);
    if (others && curls[0] > CURLED) {
        return [GESTURE.grip, amount];
    }
    if (others && curls[0] < STRAIGHT) {
        return [GESTURE.point, amount];
    }
    return [GESTURE.open, amount];
};

/**
 * Create the pose source.
 *
 * Options: camera (THREE.Camera), getRoomRoot() → Object3D, getGrip(handedness) → Object3D|null,
 * getHand(index) → Object3D|null (index 0 and 1, as renderer.xr.getHand), isXr() → bool.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} options Options.
 * @returns {Object} PoseSource {sample(), dispose()}
 */
export const createPoseSource = (THREE, options) => {
    const camera = options.camera;
    const inverse = new THREE.Matrix4();
    const relative = new THREE.Matrix4();
    const position = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    const wristtogrip = new THREE.Matrix4().compose(
        new THREE.Vector3().fromArray(WRIST_TO_GRIP.offset),
        new THREE.Quaternion().fromArray(WRIST_TO_GRIP.rotation).normalize(),
        new THREE.Vector3(1, 1, 1));

    // Handedness and input source of each hand space, learned from three.js's 'connected' events
    // (three.js sends them to the hand space of a controller too).
    const handedness = [null, null];
    const sources = [null, null];
    const removers = [];
    [0, 1].forEach((index) => {
        const hand = typeof options.getHand === 'function' ? options.getHand(index) : null;
        if (!hand || typeof hand.addEventListener !== 'function') {
            return;
        }
        const onConnected = (event) => {
            handedness[index] = event && event.data && typeof event.data.handedness === 'string' ? event.data.handedness : null;
            sources[index] = event && event.data ? event.data : null;
        };
        const onDisconnected = () => {
            handedness[index] = null;
            sources[index] = null;
        };
        hand.addEventListener('connected', onConnected);
        hand.addEventListener('disconnected', onDisconnected);
        removers.push(() => {
            hand.removeEventListener('connected', onConnected);
            hand.removeEventListener('disconnected', onDisconnected);
        });
    });

    // Whether an object and its parents are shown.
    const isShown = (object) => {
        let o = object;
        while (o) {
            if (o.visible === false) {
                return false;
            }
            o = o.parent;
        }
        return true;
    };

    // An object's world pose relative to the room root, as [x, y, z, qx, qy, qz, qw]; a wrist
    // joint is moved into the grip frame first.
    const poseOf = (object, wrist = false) => {
        object.updateWorldMatrix(true, false);
        relative.multiplyMatrices(inverse, object.matrixWorld);
        if (wrist) {
            relative.multiply(wristtogrip);
        }
        relative.decompose(position, quaternion, scale);
        quaternion.normalize();
        const values = [position.x, position.y, position.z, quaternion.x, quaternion.y, quaternion.z, quaternion.w];
        return values.every((v) => Number.isFinite(v)) ? values : null;
    };

    // What stands for one hand, or null: {object, wrist (it is a wrist joint), joints|null, gamepad|null}.
    const handObject = (which) => {
        const index = handedness.indexOf(which);
        const source = index >= 0 ? sources[index] : null;
        const grip = typeof options.getGrip === 'function' ? options.getGrip(which) : null;
        const hand = index >= 0 && typeof options.getHand === 'function' ? options.getHand(index) : null;
        const joints = source && source.hand && hand && hand.joints ? hand.joints : null;
        if (grip && isShown(grip)) {
            return {object: grip, wrist: false, joints: joints, gamepad: source ? source.gamepad || null : null};
        }
        const wrist = hand && hand.joints ? hand.joints.wrist : null;
        return wrist && isShown(wrist) ? {object: wrist, wrist: true, joints: hand.joints, gamepad: null} : null;
    };

    // The gesture of a found hand: [code, amount].
    const gestureOf = (found) => {
        try {
            return found.joints ? trackedHandGesture(found.joints) : controllerGesture(found.gamepad);
        } catch (error) {
            return [GESTURE.open, 0];
        }
    };

    return {
        /**
         * The own pose now.
         *
         * @returns {Object|null} {h, l, r, g} (arrays of 7, hands null when not tracked; g
         *     [lg, la, rg, ra] in an immersive session with a hand, else null), or null when there
         *     is no room root yet.
         */
        sample() {
            const room = options.getRoomRoot ? options.getRoomRoot() : null;
            if (!room || !camera) {
                return null;
            }
            room.updateWorldMatrix(true, false);
            inverse.copy(room.matrixWorld).invert();
            const head = poseOf(camera);
            if (!head) {
                return null;
            }
            const xr = typeof options.isXr === 'function' && options.isXr();
            const gestures = [0, 0, 0, 0];
            const hands = HANDEDNESS.map((which, i) => {
                if (!xr) {
                    return null;
                }
                const found = handObject(which);
                const pose = found ? poseOf(found.object, found.wrist) : null;
                if (pose) {
                    const gesture = gestureOf(found);
                    gestures[i * 2] = gesture[0];
                    gestures[i * 2 + 1] = Math.round(unit(gesture[1]) * 100) / 100;
                }
                return pose;
            });
            const g = xr && (hands[0] || hands[1]) ? gestures : null;
            return {h: head, l: hands[0], r: hands[1], g: g};
        },

        /** Stop listening to the hand spaces. */
        dispose() {
            removers.forEach((remove) => remove());
            removers.length = 0;
        },
    };
};
