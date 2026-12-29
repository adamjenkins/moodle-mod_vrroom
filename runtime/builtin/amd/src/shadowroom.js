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
// along with Moodle.  If not, see <http://www.gnu.org/licenses/>.


/**
 * The shadow play of the room one is in (its "shadow", room_actions.php): the shadows that the visitor's hands, what they carry and
 * the room's cut-outs throw on the sheet, and what is recorded of it. What counts is shadowplay.js.
 *
 * No light is worked out for this: each thing is drawn once more, flat and dark, where the lamp throws it. That is what a lamp
 * does, so near to it a shadow is bigger, and only the sheet shows it. Where a button holds something up, its shadow is there and
 * the thing stays where it is.
 *
 * @module     vrroomruntime_builtin/shadowroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {askedBy} from 'vrroomruntime_builtin/handlesteps';
import {createCaster, handsWay, shadowEvents, shadowOf, thingWay} from 'vrroomruntime_builtin/shadowplay';

const DEG = Math.PI / 180;

/** @var {number} There are buttons, and hands are looked for, so near (m) to the light between lamp and sheet. */
const WITHIN = 4;

/** @var {number} How often (ms) it is looked what a thing is made of, whether it is hidden, or the room has started anew. */
const LOOK_EVERY = 500;

/** @var {number} What a button holds up is so much of the way to "near" from the lamp; two hands are so far (m) from each other. */
const HELD_AT = 0.6;
const HANDS_APART = 0.16;

/** @var {number} The colour of a shadow: a little light is left in it. */
const DARK = 0x17120f;

/**
 * @var {Object} An open hand, in the frame of a controller's grip (metres): the fingers point along minus y, the thumb along minus
 *     z, and the back of the hand is to one side along x.
 */
const OPEN = Object.freeze({
    'wrist': [0.085, 0.01],
    'thumb-metacarpal': [0.06, -0.02], 'thumb-phalanx-proximal': [0.03, -0.05], 'thumb-phalanx-distal': [0.008, -0.07],
    'thumb-tip': [-0.012, -0.085],
    'index-finger-phalanx-proximal': [-0.01, -0.028], 'index-finger-phalanx-intermediate': [-0.052, -0.036],
    'index-finger-phalanx-distal': [-0.078, -0.041], 'index-finger-tip': [-0.1, -0.045],
    'middle-finger-phalanx-proximal': [-0.014, -0.006], 'middle-finger-phalanx-intermediate': [-0.06, -0.009],
    'middle-finger-phalanx-distal': [-0.09, -0.011], 'middle-finger-tip': [-0.113, -0.012],
    'ring-finger-phalanx-proximal': [-0.01, 0.014], 'ring-finger-phalanx-intermediate': [-0.052, 0.018],
    'ring-finger-phalanx-distal': [-0.08, 0.021], 'ring-finger-tip': [-0.103, 0.023],
    'pinky-finger-phalanx-proximal': [0, 0.033], 'pinky-finger-phalanx-intermediate': [-0.032, 0.042],
    'pinky-finger-phalanx-distal': [-0.052, 0.047], 'pinky-finger-tip': [-0.072, 0.052],
});

const FINGERS = ['index-finger', 'middle-finger', 'ring-finger', 'pinky-finger'];

/** @var {Array[]} The bones of a hand: from which joint to which, and how thick (m, half). */
const BONES = [
    ['wrist', 'thumb-metacarpal', 0.016], ['thumb-metacarpal', 'thumb-phalanx-proximal', 0.013],
    ['thumb-phalanx-proximal', 'thumb-phalanx-distal', 0.011], ['thumb-phalanx-distal', 'thumb-tip', 0.01],
    ['thumb-metacarpal', 'index-finger-phalanx-proximal', 0.015],
    ...FINGERS.flatMap((finger) => [['wrist', `${finger}-phalanx-proximal`, 0.015],
        [`${finger}-phalanx-proximal`, `${finger}-phalanx-intermediate`, 0.01],
        [`${finger}-phalanx-intermediate`, `${finger}-phalanx-distal`, 0.009], [`${finger}-phalanx-distal`, `${finger}-tip`,
            0.008]]),
    ...FINGERS.slice(1).map((finger, i) => [`${FINGERS[i]}-phalanx-proximal`, `${finger}-phalanx-proximal`, 0.013]),
];

/**
 * What a shadow is drawn with: every point goes along its ray from the lamp to the sheet, and beyond its edge there is none.
 *
 * @param {Object} THREE three.js.
 * @returns {Object}
 */
const shadowMaterial = (THREE) => new THREE.ShaderMaterial({
    side: THREE.DoubleSide, fog: false,
    uniforms: {dark: {value: new THREE.Color(DARK)}, lamp: {value: new THREE.Vector3()}, size: {value: new THREE.Vector2(1, 1)},
        fromsheet: {value: new THREE.Matrix4()}, tosheet: {value: new THREE.Matrix4()}},
    vertexShader: `#include <common>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
uniform vec3 lamp;
uniform mat4 fromsheet;
uniform mat4 tosheet;
varying vec2 falls;
varying float between;
void main() {
    #include <begin_vertex>
    #include <morphtarget_vertex>
    #include <skinbase_vertex>
    #include <skinning_vertex>
    vec4 at = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
    at = instanceMatrix * at;
#endif
    vec3 point = (tosheet * modelMatrix * at).xyz;
    float side = sign(lamp.z);
    float deep = (lamp.z - point.z) * side;
    falls = lamp.xy + (point.xy - lamp.xy) * abs(lamp.z) / max(deep, 0.02);
    // Behind the lamp, and behind the sheet, nothing throws a shadow.
    between = min(deep - 0.02, point.z * side);
    // A little before the sheet, on the side it is looked at from.
    float eye = (tosheet * vec4(cameraPosition, 1.0)).z;
    gl_Position = projectionMatrix * viewMatrix * fromsheet * vec4(falls, eye < 0.0 ? -0.01 : 0.01, 1.0);
}`,
    fragmentShader: `uniform vec3 dark;
uniform vec2 size;
varying vec2 falls;
varying float between;
void main() {
    if (between < 0.0 || abs(falls.x) > size.x * 0.5 || abs(falls.y) > size.y * 0.5) {
        discard;
    }
    gl_FragColor = vec4(dark, 1.0);
    #include <colorspace_fragment>
}`,
});

/**
 * @param {Object} THREE three.js namespace.
 * @param {Object} env {graph, scenes, events() (the attempt's, since the room last started), record(event, scene), locked(id),
 *     showLocked(id), hidden(id), resets(), said(text), objectOf(id), holds() (carry.js: [{key}]), heldObject(key) → what is
 *     carried, pose() (xrinput.js getPose(); null on a screen, and where only buttons count), root() → the room's root, eyes() →
 *     THREE.Vector3 in the world, paused(), now() (ms; optional)}
 * @returns {Object} {enter(doc), update(dt), choose(choice), shown(), reset(), forget(), dispose()}
 */
export const createShadowRoom = (THREE, env) => {
    const now = typeof env.now === 'function' ? env.now : () => performance.now();
    const asked = askedBy(env.graph, env.scenes);
    const group = new THREE.Group();
    group.name = 'vrroom-shadows';
    const material = shadowMaterial(THREE);
    const bone = new THREE.CapsuleGeometry(1, 1, 3, 8);
    let spec = null;
    let sceneid = '';
    let casters = [];
    // What is drawn: a thing's shadow by its key; the hands'.
    const drawn = new Map();
    const hands = [];
    // The light, as of this frame.
    const beam = {lamp: [0, 0, 1], size: [1, 1], near: 1};
    const lamp = new THREE.Vector3();
    const middle = new THREE.Vector3();
    let isNear = false;
    let looked = -Infinity;
    let rounds = env.resets();

    const tell = (caster, way, pressed) => {
        const event = `${spec.id}-${caster.id}-${way}`;
        // (What was in the light before the room started again does not go out of it in the new round.)
        if (env.resets() === rounds && asked(event) && env.record(event, sceneid) === 'locked' && pressed) {
            env.showLocked(event);
        }
    };

    /** Where lamp and sheet are now: a room may stand on a table. */
    const aim = () => {
        const root = env.root();
        root.updateWorldMatrix(true, false);
        const {position, rotation, size} = spec.sheet;
        const {fromsheet, tosheet} = material.uniforms;
        fromsheet.value.compose(new THREE.Vector3(...position),
            new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation.map((v) => v * DEG))), new THREE.Vector3(1, 1, 1))
            .premultiply(root.matrixWorld);
        tosheet.value.copy(fromsheet.value).invert();
        lamp.set(...spec.lamp).applyMatrix4(root.matrixWorld);
        middle.set(0, 0, 0).applyMatrix4(fromsheet.value);
        material.uniforms.lamp.value.copy(lamp).applyMatrix4(tosheet.value);
        material.uniforms.size.value.set(...size);
        beam.lamp = material.uniforms.lamp.value.toArray();
        beam.size = size;
        beam.near = spec.near;
        isNear = new THREE.Line3(lamp, middle).closestPointToPoint(env.eyes(), true, new THREE.Vector3())
            .distanceTo(env.eyes()) <= WITHIN;
    };
    const inSheet = (point) => point.clone().applyMatrix4(material.uniforms.tosheet.value).toArray();

    /**
     * What a thing is made of, to be drawn once more, and its box in its own frame.
     *
     * @param {Object} object
     * @returns {Object} {object, count (of its meshes), copies: [{mesh, of}], box}
     */
    const copyOf = (object) => {
        const parts = [];
        object.updateWorldMatrix(true, true);
        object.traverse((part) => {
            if (part.isMesh && part.geometry && part.geometry.attributes.position && !part.userData.vrroomWide) {
                parts.push(part);
            }
        });
        const back = object.matrixWorld.clone().invert();
        const box = new THREE.Box3();
        const copies = parts.map((part) => {
            let mesh = null;
            if (part.isInstancedMesh) {
                mesh = new THREE.InstancedMesh(part.geometry, material, part.count);
                mesh.instanceMatrix = part.instanceMatrix;
            } else if (part.isSkinnedMesh) {
                mesh = new THREE.SkinnedMesh(part.geometry, material);
                mesh.bind(part.skeleton, part.bindMatrix);
                // (It is told below where the bones are: three.js would work that out from where the shadow is.)
                mesh.updateMatrixWorld = () => undefined;
            } else {
                mesh = new THREE.Mesh(part.geometry, material);
            }
            if (part.morphTargetInfluences) {
                mesh.morphTargetInfluences = part.morphTargetInfluences;
            }
            mesh.frustumCulled = false;
            mesh.matrixAutoUpdate = false;
            mesh.matrixWorldAutoUpdate = false;
            mesh.raycast = () => undefined;
            if (!part.geometry.boundingBox) {
                part.geometry.computeBoundingBox();
            }
            box.union(part.geometry.boundingBox.clone().applyMatrix4(back.clone().multiply(part.matrixWorld)));
            return {mesh: mesh, of: part};
        });
        return {object: object, count: parts.length, copies: copies, box: box};
    };

    const drop = (key) => {
        const one = drawn.get(key);
        if (one) {
            one.copies.forEach(({mesh}) => group.remove(mesh));
            drawn.delete(key);
        }
    };

    /**
     * The shadow of a thing, made when it is not there yet or has got another shape.
     *
     * @param {string} key
     * @param {Object} object
     * @param {boolean} look Whether it is looked at afresh.
     * @returns {Object} copyOf()
     */
    const shadowFor = (key, object, look) => {
        const known = drawn.get(key);
        if (known && known.object === object) {
            let count = 0;
            if (look) {
                object.traverse((part) => {
                    count += part.isMesh && part.geometry && part.geometry.attributes.position && !part.userData.vrroomWide ? 1 : 0;
                });
            }
            if (!look || count === known.count) {
                return known;
            }
        }
        drop(key);
        const made = copyOf(object);
        drawn.set(key, made);
        made.copies.forEach(({mesh}) => group.add(mesh));
        return made;
    };

    /**
     * Where something is that a button holds up: in the light, beside whatever else is held up there.
     *
     * @param {string} way near, far, one or two.
     * @param {number} place Its number among those.
     * @param {number} of How many they are.
     * @returns {Object} {at: THREE.Vector3, to: THREE.Vector3 (towards the sheet, one long), up: THREE.Vector3}
     */
    const heldUp = (way, place, of) => {
        const goal = new THREE.Vector3(((place + 1) / (of + 1) - 0.5) * beam.size[0], 0, 0)
            .applyMatrix4(material.uniforms.fromsheet.value);
        const to = goal.sub(lamp);
        const far = to.length();
        to.normalize();
        const nearest = Math.min(beam.near, far * 0.9);
        const away = way === 'near' ? nearest * HELD_AT : (nearest + far) / 2;
        const up = new THREE.Vector3(0, 1, 0).transformDirection(material.uniforms.fromsheet.value);
        up.addScaledVector(to, -up.dot(to)).normalize();
        return {at: lamp.clone().addScaledVector(to, away), to: to, up: up};
    };

    /**
     * A thing held up there, its broadest side to the lamp.
     *
     * @param {Object} shadow copyOf()
     * @param {Object} shadow.object
     * @param {Object} shadow.box
     * @param {Object} spot heldUp()
     * @returns {Object} THREE.Matrix4: from where the thing is to there
     */
    const carryTo = ({object, box}, spot) => {
        const size = box.getSize(new THREE.Vector3());
        // What lies flat is held up by its lower edge.
        const side = size.x < size.z ? 'x' : 'z';
        const thin = size.y < Math.min(size.x, size.z) ? 'y' : side;
        const back = spot.to.clone().negate();
        const right = spot.up.clone().cross(back);
        const axes = {
            x: [back, spot.up, right.clone().negate()],
            y: [right, back, spot.up.clone().negate()],
            z: [right, spot.up, back],
        }[thin];
        const scale = object.getWorldScale(new THREE.Vector3());
        const there = new THREE.Matrix4().makeBasis(...axes).scale(scale).setPosition(spot.at);
        return there.multiply(new THREE.Matrix4().makeTranslation(box.getCenter(new THREE.Vector3()).negate()))
            .multiply(object.matrixWorld.clone().invert());
    };

    // What buttons hold up now, things and hands: each has a place of its own on the sheet.
    const heldByButton = () => casters.filter((caster) => caster.state.chosen());

    const handMesh = (i) => {
        if (!hands[i]) {
            hands[i] = new THREE.InstancedMesh(bone, material, BONES.length);
            hands[i].frustumCulled = false;
            hands[i].raycast = () => undefined;
            hands[i].matrixAutoUpdate = false;
            hands[i].matrixWorldAutoUpdate = false;
            group.add(hands[i]);
        }
        return hands[i];
    };

    /**
     * Draw the shadow of a hand.
     *
     * @param {number} i Its number.
     * @param {Function} jointAt (name) → THREE.Vector3 in the world, or null
     */
    const drawHand = (i, jointAt) => {
        const mesh = handMesh(i);
        const up = new THREE.Vector3(0, 1, 0);
        const matrix = new THREE.Matrix4();
        BONES.forEach(([from, to, thick], n) => {
            const [a, b] = [jointAt(from), jointAt(to)];
            if (!a || !b) {
                matrix.makeScale(0, 0, 0);
            } else {
                const way = b.clone().sub(a);
                const long = Math.max(0.001, way.length());
                matrix.compose(a.clone().add(b).multiplyScalar(0.5),
                    new THREE.Quaternion().setFromUnitVectors(up, way.divideScalar(long)),
                    // (The capsule is one long between two round ends of radius one.)
                    new THREE.Vector3(thick, (long + 2 * thick) / 3, thick));
            }
            mesh.setMatrixAt(n, matrix);
        });
        mesh.instanceMatrix.needsUpdate = true;
        mesh.visible = true;
    };
    const openHand = (matrix) => (name) => new THREE.Vector3(0, ...OPEN[name]).applyMatrix4(matrix);

    /**
     * The hands that are drawn: the visitor's, whatever they hold, or those a button holds up.
     *
     * @param {Object|null} pose
     * @returns {number} How many
     */
    const drawHands = (pose) => {
        const held = heldByButton();
        const caster = held.find((one) => one.id === 'hands');
        const chosen = caster ? caster.state.chosen() : '';
        if (chosen) {
            const spot = heldUp('near', held.indexOf(caster), held.length);
            const flat = spot.up.clone().cross(spot.to);
            const many = chosen === 'two' ? [-1, 1] : [0];
            many.forEach((side, i) => {
                // Thumbs together, fingers up.
                const down = spot.up.clone().negate();
                const thumb = flat.clone().multiplyScalar(side > 0 ? 1 : -1);
                const matrix = new THREE.Matrix4().makeBasis(down.clone().cross(thumb), down, thumb)
                    .setPosition(spot.at.clone().addScaledVector(flat, side * HANDS_APART / 2));
                drawHand(i, openHand(matrix));
            });
            return many.length;
        }
        const own = pose ? pose.hands : [];
        own.forEach((hand, i) => {
            hand.grip.updateWorldMatrix(true, false);
            const {joints} = hand;
            const jointAt = (name) => (joints[name] && joints[name].visible
                ? joints[name].getWorldPosition(new THREE.Vector3()) : null);
            drawHand(i, joints ? jointAt : openHand(hand.grip.matrixWorld));
        });
        return own.length;
    };

    /**
     * What is in the light now: draw it, and see what counts.
     *
     * @param {number} dt Seconds.
     * @param {boolean} look Whether things are looked at afresh.
     */
    const play = (dt, look) => {
        const holds = env.holds();
        const pose = env.pose();
        const things = casters.filter((caster) => caster.id !== 'hands');
        const chosen = heldByButton();
        const wanted = new Map();
        things.filter((caster) => !caster.hidden).forEach((caster) => {
            const hold = holds.find((one) => one.key.split('#')[0] === caster.id);
            wanted.set(caster.id, {object: (hold && env.heldObject(hold.key)) || env.objectOf(caster.id), caster: caster,
                isHeld: !!hold});
        });
        holds.filter((hold) => !wanted.has(hold.key.split('#')[0])).forEach((hold) => wanted.set(hold.key.split('#')[0],
            {object: env.heldObject(hold.key), caster: null, isHeld: true}));
        Array.from(drawn.keys()).filter((key) => !wanted.has(key) || !wanted.get(key).object).forEach(drop);
        wanted.forEach(({object, caster, isHeld}, key) => {
            if (!object) {
                return;
            }
            const shadow = shadowFor(key, object, look);
            const up = caster ? caster.state.chosen() : '';
            object.updateWorldMatrix(true, true);
            const moved = up ? carryTo(shadow, heldUp(up, chosen.indexOf(caster), chosen.length)) : null;
            shadow.copies.forEach(({mesh, of}) => {
                mesh.visible = !!moved || of.visible;
                mesh.matrixWorld.copy(of.matrixWorld);
                if (mesh.isSkinnedMesh) {
                    mesh.bindMatrixInverse.copy(of.matrixWorld).invert();
                }
                if (moved) {
                    mesh.matrixWorld.premultiply(moved);
                }
            });
            if (caster && !shadow.box.isEmpty()) {
                const point = object.localToWorld(shadow.box.getCenter(new THREE.Vector3()));
                // What stands in the light from the start has not been held there.
                caster.state.step(isHeld || caster.state.way() ? thingWay(beam, inSheet(point), caster.state.way()) : '', dt);
            }
        });
        const count = drawHands(isNear ? pose : null);
        hands.forEach((mesh, i) => {
            mesh.visible = i < count;
        });
        const caster = casters.find((one) => one.id === 'hands');
        if (caster) {
            const free = isNear && pose ? pose.hands.filter((hand) => !hand.busy) : [];
            caster.state.step(handsWay(beam, free.map((hand) => inSheet(hand.grip.getWorldPosition(new THREE.Vector3())))), dt);
        }
    };

    /** Whether the room has started again since it was looked last: then nothing is in the light. */
    const lookAnew = () => {
        if (env.resets() !== rounds) {
            api.forget();
        }
    };

    const api = {
        /**
         * A room is shown.
         *
         * @param {Object} doc The room.
         */
        enter(doc) {
            lookAnew();
            api.reset();
            Array.from(drawn.keys()).forEach(drop);
            spec = shadowOf(doc);
            sceneid = String(doc.id);
            looked = -Infinity;
            casters = (spec ? spec.casters : []).map((one) => {
                const caster = Object.assign({hidden: false, pressed: false}, one);
                caster.state = createCaster(one.ways.map(({way}) => way), (way) => tell(caster, way, caster.pressed));
                return caster;
            });
            group.removeFromParent();
            if (!spec) {
                return;
            }
            // (Beside the room, not in it: what is drawn has its place in the world.)
            (env.root().parent || env.root()).add(group);
            // The page was left with something in the light: it is out of it.
            const before = env.events().filter((event) => event.verb === 'interacted'
                && (!event.scene || String(event.scene) === sceneid));
            casters.forEach((caster) => {
                const ids = shadowEvents(spec, caster).map((one) => one.id);
                const last = before.filter((event) => ids.includes(event.id)).pop();
                if (last && last.id !== ids[ids.length - 1]) {
                    tell(caster, 'off', false);
                }
            });
        },

        /**
         * Once a frame, when everything has moved.
         *
         * @param {number} dt Seconds.
         */
        update(dt) {
            if (!spec) {
                return;
            }
            const look = now() - looked >= LOOK_EVERY;
            if (look) {
                looked = now();
                casters.forEach((caster) => {
                    caster.hidden = caster.id !== 'hands' && env.hidden(caster.id);
                });
                lookAnew();
            }
            aim();
            casters.filter((caster) => caster.state.way()
                && (caster.hidden || (!isNear && !env.paused() && caster.state.chosen())))
                .forEach((caster) => caster.state.end());
            // (Meanwhile a cut scene shows itself, or the room changes: shadows go on falling, and nothing counts.)
            play(env.paused() ? 0 : dt, look);
        },

        /**
         * A button.
         *
         * @param {string} choice <thing>:near, <thing>:far, hands:one or hands:two, as in shown().
         */
        choose(choice) {
            lookAnew();
            const [id, way] = choice.split(':');
            const caster = casters.find((one) => one.id === id);
            const named = caster && !caster.hidden ? caster.ways.find((one) => one.way === way) : null;
            if (!named || env.paused()) {
                return;
            }
            const event = `${spec.id}-${id}-${way}`;
            if (asked(event) && env.locked(event)) {
                env.showLocked(event);
                return;
            }
            caster.pressed = true;
            const is = caster.state.choose(way);
            caster.pressed = false;
            if (is === way) {
                env.said(named.name);
            }
        },

        /**
         * What buttons there are now.
         *
         * @returns {Object[]} [{id, name, on}]
         */
        shown: () => (!spec || !isNear || env.paused() ? [] : casters.filter((caster) => !caster.hidden)
            .flatMap((caster) => caster.ways.map(({way, name}) => ({id: `${caster.id}:${way}`, name: name,
                on: caster.state.way() === way})))),

        /** Everything is out of the light: the headset is put on or taken off. */
        reset: () => casters.forEach((caster) => caster.state.end()),

        /** The room starts again: nothing is in the light, without a word. */
        forget() {
            casters.forEach((caster) => caster.state.clear());
            rounds = env.resets();
        },

        /** The view goes. */
        dispose() {
            api.reset();
            Array.from(drawn.keys()).forEach(drop);
            hands.forEach((mesh) => mesh.dispose());
            group.removeFromParent();
            material.dispose();
            bone.dispose();
            spec = null;
            casters = [];
        },
    };
    return api;
};
