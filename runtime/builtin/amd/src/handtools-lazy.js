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
 * Tools in the hand: a thing of the room with a "tool" (room_tools.php) that one takes once and that stays in the hand, in the
 * place of the controller, until it is put down; or that is always there. Its working part strikes, touches, wipes, lights or
 * finds the things that have a "struck", and whatever comes along a lane (wordlanes-lazy.js).
 *
 * In a headset the part is where the hand carries it: what it went through since the last picture counts, not where it is now.
 * On a screen the tools hang before the view, and a click, a key or a button swings the one in use at a thing.
 *
 * With one hand there, that hand has all the tools, one of them in use.
 *
 * @module     vrroomruntime_builtin/handtools-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {askedBy} from 'vrroomruntime_builtin/handlesteps';
import {crosses, findEvery, isRightHand, struckSpec, toolSpec, worksOn} from 'vrroomruntime_builtin/toolrules';

const DEG = Math.PI / 180;

/** @var {string[]} */
const SIDES = ['left', 'right'];

/** @var {number} The same thing counts again after so long (ms), and only when the tool has left it. */
const AGAIN = 300;

/** @var {number} How often (ms) it is looked whether a rule has given or taken a tool, or the room has started anew. */
const LOOK_EVERY = 300;

/** @var {number} Points of a blade are no further apart than this (m), and there are no more than so many. */
const POINTS_APART = 0.05;
const POINTS_MOST = 24;

/** @var {number} How long (s) a hand must be gone before the other has all the tools. */
const ALONE_AFTER = 1.5;

/** @var {number} A finder is at the thing so near (m) to it. */
const FOUND = 0.15;

/** @var {number} How long (s) a swing before the view takes, and where in it the tool strikes. */
const SWING = 0.3;

/** @var {number} So near (m) a hand takes a tool without pointing at it. */
const NEAR = 0.12;

/** @var {number} How long (ms) the tick or the cross is there. */
const MARKED = 700;

/** @var {number} How often (ms) it is looked whether a wall is between a beam and a thing. */
const WALL_EVERY = 150;

/** Where the tools hang before the view: to the side, down and ahead (m); and how they lean (degrees). */
const VIEW = {aside: 0.4, down: 0.42, ahead: 0.72, lean: [12, -12]};

/**
 * @param {Object} THREE three.js namespace.
 * @param {Object} env {graph, scenes, events() (since the room last started), record(event, scene), locked(id), showLocked(id),
 *     objectOf(id), hidden(id), resets(), reduced(), said(text), root() (the room), camera,
 *     view() (the camera it is drawn with), rig, headset() (whether one is on),
 *     pose() (xrinput.js getPose()), pulse(holder, strength, ms), hideGrip(holder, whether), covered() (a menu is open: tools make
 *     room for it), sound(media id), walls() → meshes, floorAt(point) → the height of what is under it or null, paused(),
 *     words: {taken, put, putdown}, elsewhere() → [] targets of the lanes, other(side) → whether the hand has a brush}
 * @returns {Object}
 */
export const createHandTools = (THREE, env) => {
    const asked = askedBy(env.graph, env.scenes);
    let sceneid = '';
    let tools = [];
    let struck = [];
    let looked = -Infinity;
    let rounds = env.resets();
    // Which of the tools is in use: on a screen, and in each hand.
    const chosen = {view: '', left: '', right: ''};
    // Since when (s) a hand has been missing.
    let missing = 0;
    let marks = [];
    const usedgrips = new Set();
    const now = () => performance.now();

    // Kept for the sums of every picture: nothing is made anew there.
    const hand = new THREE.Matrix4();
    const inverse = new THREE.Matrix4();
    const torig = new THREE.Matrix4();
    const place = new THREE.Vector3();
    const other = new THREE.Vector3();
    const third = new THREE.Vector3();
    const turned = new THREE.Quaternion();
    const scaled = new THREE.Vector3();
    const before = new THREE.Vector3();
    const after = new THREE.Vector3();
    const euler = new THREE.Euler();
    const inturn = new THREE.Quaternion();
    const parentturn = new THREE.Quaternion();
    const shone = new THREE.Vector3();
    const contact = {speed: 0, way: 0, at: null};
    const ray = new THREE.Raycaster();
    // A model stands up in its room; in the hand a rod lies along the hand's -Z.
    const upright = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));

    const tell = (event, scene, always = false) => {
        if (env.resets() !== rounds) {
            return;
        }
        if ((always || asked(event)) && env.record(event, scene) === 'locked') {
            env.showLocked(event);
        }
    };
    const has = (event) => env.events().some((one) => one.verb === 'interacted' && String(one.id) === event);

    /**
     * The box of a thing in its own space, before its size; anew once more of it has loaded.
     *
     * @param {Object} one What keeps the box: {box, meshes}
     * @param {Object} object
     * @returns {Object|null} THREE.Box3
     */
    const boxOf = (one, object) => {
        let meshes = 0;
        object.traverse((node) => {
            meshes += node.isMesh ? 1 : 0;
        });
        if (one.box && one.meshes === meshes) {
            return one.box;
        }
        object.updateWorldMatrix(true, true);
        inverse.copy(object.matrixWorld).invert();
        const box = new THREE.Box3();
        const part = new THREE.Box3();
        object.traverse((node) => {
            if (node.isMesh && node.geometry) {
                if (!node.geometry.boundingBox) {
                    node.geometry.computeBoundingBox();
                }
                box.union(part.copy(node.geometry.boundingBox).applyMatrix4(new THREE.Matrix4()
                    .multiplyMatrices(inverse, node.matrixWorld)));
            }
        });
        one.meshes = meshes;
        one.box = box.isEmpty() ? null : box;
        one.points = null;
        return one.box;
    };

    /**
     * The working part of a tool, as points in its own metres: as its maker says, else from its far end.
     *
     * @param {Object} tool
     * @param {Object} object
     * @returns {Object[]} THREE.Vector3; of a beam where it begins, and a point further along it
     */
    const pointsOf = (tool, object) => {
        const box = boxOf(tool, object);
        if (tool.points) {
            return tool.points;
        }
        const {part, grip} = tool.spec;
        const held = new THREE.Vector3(...grip);
        const size = object.scale;
        let end = new THREE.Vector3(0, 0.3, 0);
        let near = held.clone();
        if (box) {
            const low = box.min.clone().multiply(size);
            const high = box.max.clone().multiply(size);
            const middle = low.clone().add(high).multiplyScalar(0.5);
            const wide = high.clone().sub(low);
            const axis = ['x', 'y', 'z'].reduce((most, one) => (wide[one] > wide[most] ? one : most));
            const far = Math.abs(high[axis] - held[axis]) >= Math.abs(low[axis] - held[axis]) ? high : low;
            end = middle.clone();
            end[axis] = far[axis];
            near = middle.clone();
            near[axis] = held[axis] + (far[axis] - held[axis]) * 0.25;
        }
        const from = part.from ? new THREE.Vector3(...part.from) : null;
        const to = part.to ? new THREE.Vector3(...part.to) : null;
        if (part.kind === 'line') {
            const a = from || near;
            const b = to || end;
            const count = Math.min(POINTS_MOST, Math.max(2, Math.ceil(a.distanceTo(b) / POINTS_APART) + 1));
            tool.points = Array.from({length: count}, (_, i) => a.clone().lerp(b, i / (count - 1)));
        } else if (part.kind === 'beam') {
            const a = from || end;
            const way = (to || end).clone().sub(from || held);
            tool.points = [a, a.clone().add(way.lengthSq() > 1e-6 ? way.normalize() : new THREE.Vector3(0, 1, 0))];
        } else {
            tool.points = [to || from || end];
        }
        tool.was = tool.points.map(() => new THREE.Vector3());
        tool.is = tool.points.map(() => new THREE.Vector3());
        tool.known = false;
        return tool.points;
    };

    const objectOf = (tool) => env.objectOf(tool.spec.id);
    const find = (id) => tools.find((tool) => tool.spec.id === id);
    const held = () => tools.filter((tool) => tool.held && !tool.gone);

    /**
     * Whether only one hand is there: on a screen there are always two.
     *
     * @returns {boolean}
     */
    const isAlone = () => env.headset() && missing >= ALONE_AFTER;

    // The tools a hand has, and the one of them in use.
    const ofHand = (side, alone) => held().filter((tool) => alone || tool.side === side);
    const inUse = (side, alone) => {
        const all = ofHand(side, alone);
        return all.find((tool) => tool.spec.id === chosen[side]) || all[0] || null;
    };
    const viewed = () => held().find((tool) => tool.spec.id === chosen.view) || held()[0] || null;

    // What is in the hand is in nobody's way: no ray meets it, no click, and no step.
    const untouched = new Map();
    const setTouched = (object, touched) => {
        object.traverse((node) => {
            if (touched && untouched.has(node)) {
                const own = untouched.get(node);
                untouched.delete(node);
                if (own) {
                    node.raycast = own;
                } else {
                    delete node.raycast;
                }
            } else if (!touched && !untouched.has(node)) {
                untouched.set(node, Object.hasOwn(node, 'raycast') ? node.raycast : null);
                node.raycast = () => undefined;
            }
        });
    };

    /**
     * Put a thing where it lay, or somewhere else.
     *
     * @param {Object} tool
     * @param {Object} [at] THREE.Vector3 in the room
     */
    const layDown = (tool, at = null) => {
        const object = objectOf(tool);
        tool.held = false;
        tool.known = false;
        if (tool.beam) {
            tool.beam.light.intensity = 0;
            tool.beam.cone.visible = false;
        }
        if (object) {
            setTouched(object, true);
        }
        if (object && tool.home) {
            object.position.copy(at || tool.home.position);
            object.quaternion.copy(tool.home.quaternion);
        }
        if (object && !env.hidden(tool.spec.id)) {
            object.visible = !tool.spec.stays;
        }
    };

    /**
     * A light of the room for each tool that lights: there from the start, dark, so that taking the tool changes nothing in how
     * the room is drawn. In rooms painted with their light a cone is seen instead.
     *
     * @param {Object} tool
     */
    const makeBeam = (tool) => {
        const {part} = tool.spec;
        const light = new THREE.SpotLight(0xfff2d6, 0, part.far, part.angle * DEG, 0.35, 1);
        const target = new THREE.Object3D();
        light.target = target;
        const wide = Math.tan(part.angle * DEG);
        const geometry = new THREE.ConeGeometry(wide, 1, 28, 1, true);
        geometry.translate(0, -0.5, 0);
        const cone = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({color: 0xfff2d6, transparent: true, opacity: 0.1,
            depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false}));
        cone.visible = false;
        cone.raycast = () => undefined;
        env.root().add(light, target, cone);
        tool.beam = {light: light, target: target, cone: cone};
    };

    const hold = (tool, side, said = true) => {
        const object = objectOf(tool);
        if (!object || tool.gone) {
            return false;
        }
        if (!tool.home) {
            tool.home = {position: object.position.clone(), quaternion: object.quaternion.clone()};
        }
        // Another that can be put down makes room; one that stays is joined by this one.
        held().filter((one) => one !== tool && one.side === side && !one.spec.stays && !tool.spec.stays).forEach((one) => {
            layDown(one);
            tell(`${one.spec.id}-put`, one.scene);
        });
        setTouched(object, false);
        tool.held = true;
        tool.side = side;
        tool.known = false;
        chosen[side] = tool.spec.id;
        if (said || !chosen.view) {
            chosen.view = tool.spec.id;
        }
        return true;
    };

    // The hand for a tool: its own, else the one that takes it, else a free one.
    const handFor = (tool, side) => {
        if (tool.spec.hand !== 'either') {
            return tool.spec.hand;
        }
        const busy = (one) => held().some((thing) => thing !== tool && thing.side === one && thing.spec.stays);
        if (SIDES.includes(side) && !busy(side)) {
            return side;
        }
        return ['right', 'left'].find((one) => !held().some((thing) => thing !== tool && thing.side === one)) || side || 'right';
    };

    /**
     * What a rule has given or taken, and what is there from the start.
     *
     * @param {boolean} first The room has just been entered.
     */
    const lookAnew = (first) => {
        tools.forEach((tool) => {
            const hidden = env.hidden(tool.spec.id) || !objectOf(tool);
            // One that stays goes with the visitor from the room where they were given it.
            const mine = !tool.from || has(`${tool.spec.id}-taken`);
            if ((hidden || !mine) && (tool.held || !tool.gone)) {
                if (tool.held) {
                    layDown(tool);
                }
                tool.gone = true;
                if (!mine && objectOf(tool)) {
                    objectOf(tool).visible = false;
                }
            } else if (!hidden && mine && tool.gone) {
                tool.gone = false;
                if (tool.spec.begins) {
                    hold(tool, handFor(tool, 'right'), !first);
                    tell(`${tool.spec.id}-taken`, tool.scene, tool.spec.stays && !has(`${tool.spec.id}-taken`));
                }
            }
        });
    };

    // The tick and the cross: a shape, not only a colour.
    const pictures = new Map();
    const pictureOf = (right) => {
        if (!pictures.has(right)) {
            const canvas = document.createElement('canvas');
            canvas.width = 64;
            canvas.height = 64;
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = right ? '#1b7f4d' : '#b3261e';
            ctx.beginPath();
            ctx.arc(32, 32, 30, 0, 7);
            ctx.fill();
            ctx.strokeStyle = '#fff';
            ctx.lineWidth = 8;
            ctx.lineCap = 'round';
            ctx.beginPath();
            (right ? [[18, 33, 28, 44], [28, 44, 47, 21]] : [[21, 21, 43, 43], [43, 21, 21, 43]]).forEach(([a, b, c, d]) => {
                ctx.moveTo(a, b);
                ctx.lineTo(c, d);
            });
            ctx.stroke();
            const map = new THREE.CanvasTexture(canvas);
            map.colorSpace = THREE.SRGBColorSpace;
            pictures.set(right, map);
        }
        return pictures.get(right);
    };

    /**
     * A tick or a cross where something has been struck, for a moment.
     *
     * @param {Object} at THREE.Vector3 in the world
     * @param {boolean} right
     */
    const mark = (at, right) => {
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({map: pictureOf(right), depthTest: false, transparent: true}));
        sprite.renderOrder = 900;
        sprite.raycast = () => undefined;
        sprite.scale.setScalar(0.12);
        sprite.position.copy(env.root().worldToLocal(at.clone()));
        env.root().add(sprite);
        marks.push({sprite: sprite, until: now() + MARKED, from: sprite.position.y});
    };
    const dropMark = (one) => {
        one.sprite.removeFromParent();
        one.sprite.material.dispose();
    };

    /**
     * A tool has done its work on a thing.
     *
     * @param {Object} tool
     * @param {Object} thing One of the room's (struck), or a target of a lane.
     * @param {string} side The hand that holds the tool.
     * @param {Object} [at] THREE.Vector3 in the world: where
     */
    const work = (tool, thing, side, at = null) => {
        const alone = isAlone();
        let right = true;
        if (thing.strike) {
            right = thing.strike(tool.spec, side, alone);
        } else {
            const {spec} = thing;
            right = isRightHand(tool.spec, side, spec.side, alone);
            const ending = right ? 'hit' : 'wrong';
            if (right && spec.gone) {
                thing.gone = true;
                thing.object.visible = false;
            }
            tell(`${spec.id}-${ending}`, sceneid, right && spec.gone);
            if (right) {
                tell(`${spec.id}-hit-${side}`, sceneid);
            }
        }
        tell(`${tool.spec.id}-${right ? 'hit' : 'wrong'}`, tool.scene);
        const sound = right ? tool.spec.sound : tool.spec.wrong;
        if (sound) {
            env.sound(sound);
        }
        if (tool.holder) {
            env.pulse(tool.holder, right ? tool.spec.buzz : Math.min(1, tool.spec.buzz * 1.4), right ? 40 : 160);
        }
        if (tool.spec.does !== 'light' || !right) {
            mark(at || thing.object.getWorldPosition(new THREE.Vector3()), right);
        }
    };

    const targets = () => struck.concat(env.elsewhere());
    const isThere = (thing) => !thing.gone && !!thing.object && (thing.unseen || thing.object.visible)
        && (!thing.spec || !env.hidden(thing.spec.id));
    const suits = (tool, thing) => (thing.strike ? ['strike', 'touch'].includes(tool.spec.does) : worksOn(tool.spec, thing.spec));

    // How the tool lies in the hand, in the hand's own space.
    const layIn = (tool, point, into) => {
        const {grip, turn} = tool.spec;
        into.copy(point);
        into.x -= grip[0];
        into.y -= grip[1];
        into.z -= grip[2];
        return into.applyQuaternion(turned.setFromEuler(euler.set(turn[0] * DEG, turn[1] * DEG, turn[2] * DEG)))
            .applyQuaternion(upright);
    };

    /**
     * Put a held tool where the hand is.
     *
     * @param {Object} tool
     * @param {Object} matrix THREE.Matrix4 of the hand in the world
     */
    const follow = (tool, matrix) => {
        const object = objectOf(tool);
        const {turn} = tool.spec;
        // The points first: they use the same helpers.
        pointsOf(tool, object).forEach((point, i) => layIn(tool, point, tool.is[i]).applyMatrix4(matrix));
        layIn(tool, place.set(0, 0, 0), other).applyMatrix4(matrix);
        matrix.decompose(place, turned, scaled);
        turned.multiply(upright);
        turned.multiply(inturn.setFromEuler(euler.set(turn[0] * DEG, turn[1] * DEG, turn[2] * DEG)));
        object.parent.updateWorldMatrix(true, false);
        object.position.copy(object.parent.worldToLocal(other));
        object.quaternion.copy(object.parent.getWorldQuaternion(parentturn).invert().multiply(turned));
        object.updateMatrixWorld(true);
    };

    /**
     * How far the part of a tool went through a thing since the last picture, and how fast.
     *
     * @param {Object} tool
     * @param {Object} thing
     * @param {number} dt Seconds.
     * @returns {Object|null} {speed (m/s), way (m), at} or null when it does not touch it
     */
    const touched = (tool, thing, dt) => {
        const box = boxOf(thing, thing.object);
        if (!box) {
            return null;
        }
        thing.object.updateWorldMatrix(true, false);
        inverse.copy(thing.object.matrixWorld).invert();
        thing.object.getWorldScale(scaled);
        const near = (tool.spec.part.radius + (thing.reach || 0)) / Math.max(1e-6, (scaled.x + scaled.y + scaled.z) / 3);
        for (let i = tool.is.length - 1; i >= 0; i--) {
            // (Where the hand was is kept in the visitor's own space: a jump over the floor is no swing.)
            before.copy(tool.was[i]).applyMatrix4(env.rig.matrixWorld);
            const way = before.distanceTo(tool.is[i]);
            after.copy(tool.is[i]).applyMatrix4(inverse);
            before.applyMatrix4(inverse);
            if (crosses(before, after, box, near)) {
                contact.speed = way / Math.max(dt, 1e-3);
                contact.way = way;
                contact.at = tool.is[i];
                return contact;
            }
        }
        return null;
    };

    /**
     * What a tool in a hand does to a thing in this picture.
     *
     * @param {Object} tool
     * @param {Object} thing
     * @param {string} side
     * @param {number} dt
     */
    const workWith = (tool, thing, side, dt) => {
        const state = thing.contacts.get(tool) || {inside: false, rubbed: 0, at: -Infinity};
        thing.contacts.set(tool, state);
        const met = touched(tool, thing, dt);
        if (!met) {
            state.inside = false;
            return;
        }
        if (tool.spec.does === 'wipe') {
            state.rubbed += met.way;
            if (state.rubbed >= tool.spec.rub && now() - state.at > AGAIN) {
                state.rubbed = 0;
                state.at = now();
                work(tool, thing, side, met.at.clone());
            }
            return;
        }
        if (state.inside || now() - state.at < AGAIN || met.speed < tool.spec.speed) {
            // (Too slow a touch does not count, and a harder one after it may.)
            state.inside = state.inside || met.speed >= tool.spec.speed;
            return;
        }
        state.inside = true;
        state.at = now();
        work(tool, thing, side, met.at.clone());
    };

    // Whether a wall stands between a beam and a thing.
    const isBehindWall = (thing, from, to) => {
        if (now() - (thing.walled || -Infinity) < WALL_EVERY) {
            return thing.behind;
        }
        thing.walled = now();
        const way = third.copy(to).sub(from);
        const far = way.length();
        ray.set(from, way.normalize());
        ray.near = 0.05;
        ray.far = Math.max(0.05, far - 0.1);
        thing.behind = ray.intersectObjects(env.walls(), false).some((hit) => {
            for (let node = hit.object; node; node = node.parent) {
                if (node === thing.object) {
                    return false;
                }
            }
            return true;
        });
        return thing.behind;
    };

    const middleOf = (thing, into) => {
        const box = boxOf(thing, thing.object);
        thing.object.updateWorldMatrix(true, false);
        return box ? box.getCenter(into).applyMatrix4(thing.object.matrixWorld) : thing.object.getWorldPosition(into);
    };

    /**
     * What a beam of light meets.
     *
     * @param {Object} tool
     * @param {string} side
     * @param {number} dt
     */
    const shine = (tool, side, dt) => {
        const {part, dwell} = tool.spec;
        const {light, target, cone} = tool.beam;
        const root = env.root();
        light.intensity = 14;
        light.position.copy(root.worldToLocal(place.copy(tool.is[0])));
        target.position.copy(root.worldToLocal(place.copy(tool.is[1])));
        cone.visible = true;
        cone.position.copy(light.position);
        other.copy(tool.is[1]).sub(tool.is[0]).normalize();
        cone.quaternion.setFromUnitVectors(third.set(0, -1, 0), other);
        const long = Math.min(part.far, 2.5);
        cone.scale.set(long, long, long);
        const way = shone.copy(other);
        struck.forEach((thing) => {
            if (!isThere(thing) || !worksOn(tool.spec, thing.spec)) {
                return;
            }
            const middle = middleOf(thing, after);
            const line = before.copy(middle).sub(tool.is[0]);
            const far = line.length();
            const box = thing.box ? thing.box.getSize(scaled).length() / 2 : 0.1;
            const wide = part.angle * DEG + Math.atan2(Math.min(box, 0.6) * 0.6, Math.max(far, 0.1));
            const lit = far <= part.far && line.normalize().angleTo(way) <= wide && !isBehindWall(thing, tool.is[0], middle);
            thing.lit = lit ? (thing.lit || 0) + dt : 0;
            if (thing.unseen) {
                thing.shown = thing.shown || lit;
            }
            if (lit && !thing.found && thing.lit >= dwell) {
                thing.found = true;
                work(tool, thing, side);
            } else if (!lit) {
                thing.found = false;
            }
        });
    };

    /**
     * A finder: it buzzes more often the nearer it is; on a screen a mark at its tip grows.
     *
     * @param {Object} tool
     * @param {string} side
     */
    const seek = (tool, side) => {
        let least = Infinity;
        let nearest = null;
        struck.filter((thing) => isThere(thing) && worksOn(tool.spec, thing.spec) && !thing.found).forEach((thing) => {
            const box = boxOf(thing, thing.object);
            thing.object.updateWorldMatrix(true, false);
            inverse.copy(thing.object.matrixWorld).invert();
            const from = before.copy(env.headset() ? tool.is[0] : env.camera.getWorldPosition(other));
            const local = after.copy(from).applyMatrix4(inverse);
            const at = box ? box.clampPoint(local, third) : third.set(0, 0, 0);
            const distance = at.applyMatrix4(thing.object.matrixWorld).distanceTo(from);
            if (distance < least) {
                least = distance;
                nearest = thing;
            }
        });
        const every = findEvery(least, tool.spec.part.far);
        tool.nearness = Number.isFinite(every) ? 1 - least / tool.spec.part.far : 0;
        if (tool.holder && now() - (tool.buzzed || 0) >= every) {
            tool.buzzed = now();
            env.pulse(tool.holder, Math.max(0.15, tool.spec.buzz * (0.4 + 0.6 * tool.nearness)), 30);
        }
        if (nearest && env.headset() && least <= Math.max(FOUND, tool.spec.part.radius)) {
            nearest.found = true;
            work(tool, nearest, side);
        }
        if (!tool.dot) {
            tool.dot = new THREE.Sprite(new THREE.SpriteMaterial({color: 0x37b26c, depthTest: false, transparent: true}));
            tool.dot.renderOrder = 901;
            tool.dot.raycast = () => undefined;
            env.root().add(tool.dot);
        }
        tool.dot.visible = tool.nearness > 0;
        tool.dot.position.copy(env.root().worldToLocal(place.copy(tool.is[0])));
        tool.dot.scale.setScalar(0.01 + 0.07 * tool.nearness);
    };

    /**
     * The tools of a hand, for this picture.
     *
     * @param {string} side
     * @param {Object} matrix THREE.Matrix4
     * @param {boolean} busy The hand holds something else, or a menu is open.
     * @param {boolean} alone
     * @param {number} dt
     * @param {string} holder xr0 or xr1; '' before the view
     */
    const useHand = (side, matrix, busy, alone, dt, holder) => {
        const tool = inUse(side, alone);
        ofHand(side, alone).forEach((one) => {
            const object = objectOf(one);
            const shown = one === tool && !busy && !!object;
            one.holder = holder;
            if (object) {
                object.visible = shown;
            }
            if (!shown) {
                one.known = false;
                if (one.beam) {
                    one.beam.light.intensity = 0;
                    one.beam.cone.visible = false;
                }
                if (one.dot) {
                    one.dot.visible = false;
                }
            }
        });
        if (!tool || busy || !objectOf(tool)) {
            return;
        }
        follow(tool, matrix);
        const side2 = tool.spec.hand === 'either' ? side : tool.spec.hand;
        if (tool.spec.does === 'light' && tool.is.length > 1) {
            if (!tool.beam) {
                makeBeam(tool);
            }
            shine(tool, side2, dt);
        } else if (tool.spec.does === 'find') {
            seek(tool, side2);
        } else if (holder && tool.known) {
            targets().filter((thing) => isThere(thing) && !thing.unseen && suits(tool, thing))
                .forEach((thing) => workWith(tool, thing, side2, dt));
        }
        torig.copy(env.rig.matrixWorld).invert();
        tool.is.forEach((point, i) => tool.was[i].copy(point).applyMatrix4(torig));
        tool.known = true;
    };

    const inHeadset = (dt) => {
        const pose = env.pose();
        const hands = pose ? pose.hands : [];
        missing = hands.length === 1 ? missing + dt : 0;
        const alone = isAlone();
        const covered = env.covered();
        const seen = new Set();
        hands.forEach((one) => {
            const side = one.side || 'right';
            const busy = one.busy || covered || env.other(side);
            one.grip.updateWorldMatrix(true, false);
            hand.copy(one.grip.matrixWorld);
            useHand(side, hand, busy, alone, dt, one.holder);
            seen.add(side);
            const inhand = !busy && !!inUse(side, alone);
            if (inhand !== usedgrips.has(one.holder) && !env.other(side)) {
                env.hideGrip(one.holder, inhand);
                usedgrips[inhand ? 'add' : 'delete'](one.holder);
            }
        });
        if (!alone) {
            // A hand that is out of sight for a moment: its tool waits.
            held().filter((tool) => !seen.has(tool.side)).forEach((tool) => {
                tool.known = false;
                if (objectOf(tool)) {
                    objectOf(tool).visible = false;
                }
            });
        }
    };

    // The swing before the view that is on: {tool, thing, at (s since it began), done}
    let swing = null;
    const viewmatrix = new THREE.Matrix4();
    const viewturn = new THREE.Quaternion();
    const one1 = new THREE.Vector3(1, 1, 1);
    const inView = (dt) => {
        // (The camera the room is drawn with: with the view from behind, that one.)
        const eye = env.view();
        eye.updateWorldMatrix(true, false);
        const wide = Math.min(1, eye.aspect || 1);
        SIDES.forEach((side) => {
            const sign = side === 'left' ? -1 : 1;
            const tool = inUse(side, false);
            let share = 0;
            if (swing && tool === swing.tool) {
                share = Math.sin(Math.min(1, swing.at / SWING) * Math.PI);
            }
            const used = held().length < 2 || tool === viewed() ? 0 : 0.05;
            place.set(sign * VIEW.aside * wide * (1 - share * 0.75), -VIEW.down - used + share * 0.2, -VIEW.ahead - share * 0.35);
            viewturn.setFromEuler(euler.set((VIEW.lean[0] - share * 75) * DEG, sign * -VIEW.lean[1] * DEG, 0));
            if (tool && tool.spec.does === 'light') {
                viewturn.setFromEuler(euler.set(4 * DEG, sign * 3 * DEG, 0));
            }
            viewmatrix.compose(place, viewturn, one1).premultiply(eye.matrixWorld);
            useHand(side, viewmatrix, false, false, dt, '');
        });
        if (swing) {
            swing.at += dt;
            if (!swing.done && swing.at >= SWING * 0.45) {
                swing.done = true;
                if (isThere(swing.thing)) {
                    work(swing.tool, swing.thing, swing.tool.side, middleOf(swing.thing, new THREE.Vector3()));
                }
            }
            if (swing.at >= SWING) {
                swing = null;
            }
        }
    };

    const strikeAt = (tool, thing) => {
        swing = {tool: tool, thing: thing, at: 0, done: false};
        chosen.view = tool.spec.id;
        return true;
    };

    const clean = () => {
        tools.forEach((tool) => {
            if (tool.beam) {
                [tool.beam.light, tool.beam.target, tool.beam.cone].forEach((part) => part.removeFromParent());
                tool.beam.cone.geometry.dispose();
                tool.beam.cone.material.dispose();
                tool.beam.light.dispose();
            }
            if (tool.dot) {
                tool.dot.removeFromParent();
                tool.dot.material.dispose();
            }
        });
        marks.forEach(dropMark);
        marks = [];
        swing = null;
        untouched.clear();
    };

    const api = {
        /**
         * A room is entered.
         *
         * @param {Object} doc
         */
        enter(doc) {
            clean();
            // What was in the hand in the room before stays the one in use.
            sceneid = String(doc.id);
            rounds = env.resets();
            const items = Array.isArray(doc.interactables) ? doc.interactables : [];
            tools = items.map((item) => ({spec: toolSpec(item), scene: item.broughtfrom || sceneid, from: item.broughtfrom || ''}))
                .filter((one) => one.spec).map((one) => Object.assign(one, {held: false, gone: true, side: '', holder: '',
                    home: null}));
            struck = items.map((item) => struckSpec(item)).filter(Boolean).map((spec) => ({spec: spec, unseen: spec.unseen,
                object: env.objectOf(spec.id), contacts: new Map(), gone: spec.gone && has(`${spec.id}-hit`), found: false,
                shown: false}));
            struck = struck.filter((thing) => thing.object);
            tools.filter((tool) => tool.spec.does === 'light').forEach(makeBeam);
            lookAnew(true);
            looked = now();
        },

        /**
         * Once a picture.
         *
         * @param {number} dt Seconds.
         */
        update(dt) {
            if (env.resets() !== rounds && !env.paused()) {
                api.forget();
            }
            if (now() - looked > LOOK_EVERY) {
                looked = now();
                lookAnew(false);
            }
            if (!env.paused()) {
                if (env.headset()) {
                    inHeadset(dt);
                } else {
                    inView(dt);
                }
            }
            // (The room shows its things again with each change of its tasks.)
            struck.forEach((thing) => {
                if (thing.gone || (thing.unseen && !thing.shown)) {
                    thing.object.visible = false;
                } else if (thing.unseen && !env.hidden(thing.spec.id)) {
                    thing.object.visible = true;
                }
                thing.shown = thing.unseen && held().some((tool) => tool.beam && tool.beam.cone.visible) && thing.lit > 0;
            });
            if (marks.length) {
                marks = marks.filter((one) => {
                    if (now() > one.until) {
                        dropMark(one);
                        return false;
                    }
                    if (!env.reduced()) {
                        one.sprite.position.y = one.from + 0.12 * (1 - (one.until - now()) / MARKED);
                    }
                    return true;
                });
            }
        },

        /**
         * A thing has been clicked, or chosen with Enter, or with the trigger of a headset.
         *
         * @param {string} id
         * @param {string} [side] The hand it was chosen with.
         * @returns {boolean} Whether that was something for a tool.
         */
        click(id, side = '') {
            const tool = find(id);
            if (tool) {
                if (!tool.held && !tool.gone) {
                    api.take(id, side);
                }
                return true;
            }
            const thing = struck.find((one) => one.spec.id === id && isThere(one));
            if (!thing || env.headset()) {
                return false;
            }
            const inuse = viewed();
            const fit = inuse && worksOn(inuse.spec, thing.spec) ? inuse : null;
            return fit && fit.spec.does !== 'light' ? strikeAt(fit, thing) : false;
        },

        /**
         * Take a tool into a hand.
         *
         * @param {string} id
         * @param {string} [side] left or right
         * @returns {boolean}
         */
        take(id, side = '') {
            const tool = find(id);
            if (!tool || tool.held || tool.gone) {
                return false;
            }
            if (env.locked(id)) {
                env.showLocked(id);
                return true;
            }
            if (!hold(tool, handFor(tool, side))) {
                return false;
            }
            tell(id, tool.scene);
            tell(`${id}-taken`, tool.scene);
            env.said(env.words.taken.replace('{$a}', tool.spec.name));
            return true;
        },

        /**
         * Put a tool down: where it lay, or on what is under the hand.
         *
         * @param {string} id
         * @returns {boolean} Whether it was in a hand and may be put down.
         */
        put(id) {
            const tool = find(id);
            if (!tool || !tool.held || tool.spec.stays) {
                return false;
            }
            const object = objectOf(tool);
            let at = null;
            if (env.headset() && object) {
                const under = env.floorAt(object.getWorldPosition(place));
                if (under !== null) {
                    at = env.root().worldToLocal(place.setY(under).clone());
                }
            }
            layDown(tool, at);
            tell(`${id}-put`, tool.scene);
            env.said(env.words.put.replace('{$a}', tool.spec.name));
            return true;
        },

        /**
         * A hand in a headset closes: on a tool, or on nothing.
         *
         * @param {string} holder xr0 or xr1
         * @param {string} side
         * @param {string|null} id The thing its ray meets; null for none that a hand can take.
         * @returns {boolean}
         */
        squeeze(holder, side, id) {
            if (id !== null) {
                return !!find(id) && !find(id).held && api.take(id, side);
            }
            const mine = ofHand(side, isAlone());
            if (mine.length > 1) {
                const at = mine.indexOf(inUse(side, isAlone()));
                chosen[side] = mine[(at + 1) % mine.length].spec.id;
                env.pulse(holder, 0.3, 20);
                env.said(mine[(at + 1) % mine.length].spec.name);
                return true;
            }
            return mine.length === 1 && api.put(mine[0].spec.id);
        },

        /**
         * The tool that lies where a hand is, wherever the hand points.
         *
         * @param {Object} controller
         * @returns {string|null} Its id.
         */
        nearest(controller) {
            controller.updateWorldMatrix(true, false);
            const found = tools.filter((tool) => !tool.held && !tool.gone && objectOf(tool) && objectOf(tool).visible)
                .find((tool) => {
                    const object = objectOf(tool);
                    const box = boxOf(tool, object);
                    const at = object.worldToLocal(new THREE.Vector3().setFromMatrixPosition(controller.matrixWorld));
                    return !!box && box.distanceToPoint(at) * object.getWorldScale(new THREE.Vector3()).x < NEAR;
                });
            return found ? found.spec.id : null;
        },

        // Returns Whether a thing is a tool that is in a hand.
        isHeld: (id) => !!find(id) && find(id).held,

        /** @returns {boolean} Whether only one hand is there. */
        alone: isAlone,

        // Returns Whether one of the tools in the hands is for what comes along a lane.
        fits: (thing) => !thing.mark || held().some((tool) => !tool.spec.marks.length || tool.spec.marks.includes(thing.mark)),

        /** Before a lane starts: a hand without a tool for it takes one that lies in the room. */
        equip() {
            const strikes = (tool) => !tool.gone && ['strike', 'touch'].includes(tool.spec.does);
            ['right', 'left'].filter((side) => !held().some((tool) => strikes(tool) && tool.side === side)).forEach((side) => {
                const next = tools.find((tool) => strikes(tool) && !tool.held && ['either', side].includes(tool.spec.hand));
                if (next) {
                    api.take(next.spec.id, side);
                }
            });
        },

        /** @returns {Object[]} [{id, name}] the tools in the hands that strike or touch. */
        strikers: () => held().filter((tool) => ['strike', 'touch'].includes(tool.spec.does))
            .map((tool) => ({id: tool.spec.id, name: tool.spec.name})),

        // Returns Whether a hand holds a tool.
        holds: (side) => !!inUse(side, isAlone()),

        /** @returns {Object|null} toolSpec() of the tool in use on a screen. */
        view: () => (viewed() ? viewed().spec : null),

        /**
         * Swing a tool at something on a screen.
         *
         * @param {string} id The tool.
         * @param {Object} thing A target.
         * @returns {boolean}
         */
        swing: (id, thing) => (find(id) && find(id).held ? strikeAt(find(id), thing) : false),

        /**
         * The buttons.
         *
         * @returns {Object[]} As actionbar.js show() has them.
         */
        shown() {
            const mine = held();
            const inuse = env.headset() ? null : viewed();
            const groups = [];
            if (mine.length > 1) {
                groups.push({kind: 'tool', id: '', name: '', choices: mine.map((tool) => ({id: `use:${tool.spec.id}`,
                    name: tool.spec.name, on: env.headset() ? chosen[tool.side] === tool.spec.id : tool === inuse}))});
            }
            mine.filter((tool) => !tool.spec.stays).forEach((tool) => groups.push({kind: 'tool', id: tool.spec.id, name: '',
                choices: [{id: `put:${tool.spec.id}`, name: env.words.putdown.replace('{$a}', tool.spec.name)}]}));
            return groups;
        },

        /**
         * A button.
         *
         * @param {string} choice use:<id> or put:<id>
         */
        choose(choice) {
            const id = choice.slice(4);
            if (choice.startsWith('put:')) {
                api.put(id);
                return;
            }
            const tool = find(id);
            if (tool && tool.held) {
                chosen.view = id;
                chosen[tool.side] = id;
                if (isAlone()) {
                    chosen.left = id;
                    chosen.right = id;
                }
            }
        },

        /** The room has started again: everything is as at the start. */
        forget() {
            rounds = env.resets();
            tools.forEach((tool) => {
                if (tool.held) {
                    layDown(tool);
                }
                tool.gone = true;
            });
            struck.forEach((thing) => {
                thing.gone = false;
                thing.found = false;
                thing.contacts.clear();
                if (!env.hidden(thing.spec.id)) {
                    thing.object.visible = true;
                }
            });
            lookAnew(true);
        },

        /** The headset is put on or taken off: the tools go to the other hands. */
        reset() {
            missing = 0;
            swing = null;
            usedgrips.clear();
            tools.forEach((tool) => {
                tool.known = false;
                tool.holder = '';
            });
        },

        dispose() {
            clean();
            pictures.forEach((map) => map.dispose());
            pictures.clear();
            tools = [];
            struck = [];
        },
    };
    return api;
};
