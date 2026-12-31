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
 * The torches of a room: where the visitor's own shines (from the hand; on a screen where the pointer is, or as the keys turn
 * it), those of the other people in a live room, what each looks like, and what stands in how many beams.
 *
 * @module     vrroomruntime_builtin/torches-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {lightTools} from 'vrroomruntime_builtin/toolrules';

const DEG = Math.PI / 180;

/** @var {number} So long (s) after somebody's last word their lamp is gone. */
const SILENT = 9;

/** @var {number} How often (s) it is looked whether a wall is between a beam and a thing. */
const WALL_EVERY = 0.15;

/** Where a visitor on a screen holds their torch, from the eyes: to the side, down, ahead (m). */
const HELD = {aside: 0.26, down: 0.38, ahead: 0.42};

/** Keys that turn the beam: [across, up]. */
const KEYS = {KeyH: [-1, 0], KeyK: [1, 0], KeyU: [0, 1], KeyN: [0, -1]};

/** @var {number} How far the pointer and the keys take the beam towards the edge of the view. */
const ASIDE = 0.86;

/**
 * @param {Object} THREE three.js namespace.
 * @param {Object} env {doc() (the room), root(), camera, view() (the camera it is drawn with), headset(), stage,
 *     walls() → meshes, objectOf(id), reduced(), dark() → 0 to 1, company() → whether somebody else is here,
 *     held(peerid) (their hands are to be drawn anew)}
 * @returns {Object}
 */
export const createTorches = (THREE, env) => {
    const own = {at: new THREE.Vector3(), way: new THREE.Vector3(0, 0, -1), far: 8, angle: 14, own: true, shadows: false,
        spec: null, on: false, walls: new Map(), look: null};
    const others = new Map();
    const ray = new THREE.Raycaster();
    const place = new THREE.Vector3();
    const second = new THREE.Vector3();
    const third = new THREE.Vector3();
    const turned = new THREE.Quaternion();
    const down = new THREE.Vector3(0, -1, 0);
    const pointer = {x: 0, y: 0};
    const aimed = {x: 0, y: 0};
    const pressed = new Set();
    const ends = new AbortController();
    const canvas = env.stage.querySelector('canvas');
    let glow = null;
    let kinds = [];
    const lit = [];
    const sent = [];
    const now = () => performance.now() / 1000;

    if (canvas) {
        canvas.addEventListener('pointermove', (e) => {
            // (A finger looks around: the beam then is in the middle.)
            const box = canvas.getBoundingClientRect();
            if (e.pointerType !== 'touch' && box.width && box.height) {
                pointer.x = (e.clientX - box.left) / box.width * 2 - 1;
                pointer.y = 1 - (e.clientY - box.top) / box.height * 2;
            }
        }, {signal: ends.signal});
        canvas.addEventListener('keydown', (e) => {
            if (Object.hasOwn(KEYS, e.code) && own.on && !e.ctrlKey && !e.metaKey && !e.altKey) {
                pressed.add(e.code);
            }
        }, {signal: ends.signal});
        canvas.addEventListener('keyup', (e) => pressed.delete(e.code), {signal: ends.signal});
        canvas.addEventListener('blur', () => pressed.clear(), {signal: ends.signal});
    }

    // The glass of a lamp and the beam in the air, faintly.
    const glowPicture = () => {
        if (!glow) {
            const picture = document.createElement('canvas');
            picture.width = 64;
            picture.height = 64;
            const ctx = picture.getContext('2d');
            const rays = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
            rays.addColorStop(0, 'rgba(255, 250, 235, 1)');
            rays.addColorStop(0.18, 'rgba(255, 244, 214, 0.75)');
            rays.addColorStop(1, 'rgba(255, 240, 200, 0)');
            ctx.fillStyle = rays;
            ctx.fillRect(0, 0, 64, 64);
            glow = new THREE.CanvasTexture(picture);
            glow.colorSpace = THREE.SRGBColorSpace;
        }
        return glow;
    };
    const makeLook = () => {
        const group = new THREE.Group();
        group.userData.vrroomBright = true;
        const geometry = new THREE.ConeGeometry(1, 1, 24, 1, true);
        geometry.translate(0, -0.5, 0);
        // It fades towards its far end: black adds nothing.
        const at = geometry.attributes.position;
        geometry.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({length: at.count},
            (none, i) => Array(3).fill(1 + at.getY(i))).flat(), 3));
        const cone = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({color: 0xfff2d6, vertexColors: true, transparent: true,
            opacity: 0.03, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending, fog: false}));
        const glass = new THREE.Sprite(new THREE.SpriteMaterial({map: glowPicture(), transparent: true, depthWrite: false,
            blending: THREE.AdditiveBlending, fog: false}));
        [cone, glass].forEach((part) => {
            part.raycast = () => undefined;
            part.frustumCulled = false;
        });
        group.add(cone, glass);
        env.root().add(group);
        return {group: group, cone: cone, glass: glass};
    };
    const dropLook = (lamp) => {
        if (lamp.look) {
            lamp.look.group.removeFromParent();
            lamp.look.cone.geometry.dispose();
            lamp.look.cone.material.dispose();
            lamp.look.glass.material.dispose();
            lamp.look = null;
        }
        if (lamp.model) {
            lamp.model.removeFromParent();
            lamp.model = null;
        }
    };
    // At (in the world): the glass as it is drawn.
    const show = (lamp, at, shown) => {
        if (!lamp.look) {
            lamp.look = makeLook();
        }
        const {group, cone, glass} = lamp.look;
        group.visible = shown;
        if (!shown) {
            return;
        }
        const root = env.root();
        group.position.copy(root.worldToLocal(place.copy(at)));
        const long = Math.min(lamp.far, 3);
        const wide = Math.tan(lamp.angle * DEG * 0.8) * long;
        cone.quaternion.setFromUnitVectors(down, second.copy(lamp.way));
        cone.scale.set(wide, long, wide);
        cone.visible = env.dark() > 0.3;
        // The more it shines into one's own eyes the larger it is.
        env.view().getWorldPosition(third).sub(at).normalize();
        glass.scale.setScalar(0.07 + 0.4 * Math.max(0, third.dot(lamp.way)) ** 6);
    };

    /**
     * Somebody else's torch in the hand of their figure.
     *
     * @param {Object} lamp
     */
    const carry = (lamp) => {
        const from = env.objectOf(lamp.spec.id);
        if (!lamp.model && from && lamp.ends) {
            lamp.model = from.clone(true);
            lamp.model.visible = true;
            lamp.model.traverse((node) => {
                node.userData = {};
                node.raycast = () => undefined;
            });
            env.root().add(lamp.model);
            env.held(lamp.peerid);
        }
        if (lamp.model) {
            const [glass, further] = lamp.ends;
            lamp.model.quaternion.setFromUnitVectors(place.copy(further).sub(glass).normalize(), second.copy(lamp.way));
            lamp.model.position.copy(env.root().worldToLocal(third.copy(lamp.at)))
                .sub(place.copy(glass).applyQuaternion(lamp.model.quaternion));
        }
    };

    // Whether a wall stands between a lamp and a thing.
    const isBehind = (lamp, thing, middle) => {
        const known = lamp.walls.get(thing) || {at: -Infinity, behind: false};
        if (now() - known.at < WALL_EVERY) {
            return known.behind;
        }
        const far = middle.distanceTo(lamp.at);
        ray.set(lamp.at, place.copy(middle).sub(lamp.at).normalize());
        ray.near = 0.05;
        ray.far = Math.max(0.05, far - 0.1);
        known.at = now();
        known.behind = ray.intersectObjects(env.walls(), false).some((hit) => {
            for (let node = hit.object; node; node = node.parent) {
                if (node === thing.object) {
                    return false;
                }
            }
            return true;
        });
        lamp.walls.set(thing, known);
        return known.behind;
    };

    const api = {
        /** A room is entered. */
        enter() {
            [own, ...others.values()].forEach((lamp) => {
                dropLook(lamp);
                lamp.walls.clear();
            });
            others.clear();
            own.on = false;
            kinds = lightTools(env.doc());
        },

        /**
         * The own torch: where it is and where it shines, for this picture.
         *
         * @param {Object} spec toolSpec()
         * @param {Object} glass THREE.Vector3 of the world: as it is drawn.
         * @param {Object} further Another point along the beam.
         * @param {boolean} shown Whether the tool is to be seen.
         */
        shine(spec, glass, further, shown) {
            own.on = true;
            own.spec = spec;
            own.far = spec.part.far;
            own.angle = spec.part.angle;
            own.shadows = spec.shadows;
            if (env.headset()) {
                own.at.copy(glass);
                own.way.copy(further).sub(glass).normalize();
            }
            show(own, glass, shown);
        },

        /** Before the hands are looked at: nothing shines. */
        begin() {
            own.on = false;
        },

        /**
         * On a screen the beam goes where the pointer is, inside the view.
         *
         * @param {number} dt
         * @returns {Object} THREE.Vector3: where it falls, in the world.
         */
        aim(dt) {
            if (pressed.size) {
                pressed.forEach((code) => {
                    pointer.x = Math.max(-1, Math.min(1, pointer.x + KEYS[code][0] * dt * 0.9));
                    pointer.y = Math.max(-1, Math.min(1, pointer.y + KEYS[code][1] * dt * 0.9));
                });
            }
            const share = env.reduced() ? 1 : Math.min(1, dt * 14);
            aimed.x += (pointer.x * ASIDE - aimed.x) * share;
            aimed.y += (pointer.y * ASIDE - aimed.y) * share;
            const eye = env.view();
            ray.setFromCamera(aimed, eye);
            // (Seen from behind, what is between the picture and the visitor is not what they point at.)
            ray.near = 0.3 + (eye === env.camera ? 0 : env.camera.getWorldPosition(place).distanceTo(ray.ray.origin));
            ray.far = 30 + ray.near;
            const hit = ray.intersectObjects(env.walls(), false)[0];
            const away = hit ? Math.max(1, hit.distance) : 8 + ray.near;
            const spot = second.copy(ray.ray.direction).multiplyScalar(away).add(ray.ray.origin);
            const {camera} = env;
            camera.updateWorldMatrix(true, false);
            own.at.set(HELD.aside, -HELD.down, -HELD.ahead).applyMatrix4(camera.matrixWorld);
            own.way.copy(spot).sub(own.at).normalize();
            return spot;
        },

        /**
         * Somebody else's lamp, as their pose says it.
         *
         * @param {string} peerid
         * @param {number[]|null} lt [x, y, z, way x, y, z, which torch of the room]
         * @param {Function} endsOf (spec) → [glass, further] of the tool in its own space, or null
         */
        told(peerid, lt, endsOf) {
            const spec = lt ? kinds[lt[6]] : null;
            let lamp = others.get(peerid);
            if (!spec) {
                if (lamp) {
                    dropLook(lamp);
                    others.delete(peerid);
                    env.held(peerid);
                }
                return;
            }
            if (lamp && lamp.spec !== spec) {
                dropLook(lamp);
                lamp = null;
            }
            if (!lamp) {
                lamp = {peerid: peerid, at: null, way: new THREE.Vector3(), goal: new THREE.Vector3(), toway: new THREE.Vector3(),
                    far: spec.part.far, angle: spec.part.angle, own: false, spec: spec, on: true, walls: new Map(), look: null};
                others.set(peerid, lamp);
            }
            lamp.ends = lamp.ends || endsOf(spec);
            lamp.heard = now();
            lamp.goal.fromArray(lt);
            lamp.toway.fromArray(lt, 3).normalize();
            if (!lamp.at) {
                lamp.at = env.root().localToWorld(lamp.goal.clone());
                lamp.way.copy(lamp.toway).transformDirection(env.root().matrixWorld);
            }
        },

        /**
         * After the hands: everybody's lamps move on.
         *
         * @param {number} dt
         */
        update(dt) {
            if (!own.on && own.look) {
                own.look.group.visible = false;
            }
            const share = Math.min(1, dt * 12);
            const root = env.root();
            others.forEach((lamp, peerid) => {
                if (now() - lamp.heard > SILENT) {
                    api.told(peerid, null);
                    return;
                }
                lamp.at.lerp(root.localToWorld(place.copy(lamp.goal)), share);
                lamp.way.lerp(place.copy(lamp.toway).transformDirection(root.matrixWorld), share).normalize();
                carry(lamp);
                show(lamp, lamp.at, true);
            });
        },

        /**
         * How many beams fall on a thing.
         *
         * @param {Object} thing {object, box, middle (THREE.Vector3 in the world), wide (m)}
         * @param {Function} fits (toolSpec) → whether such a lamp counts for it
         * @returns {Object} {beams, mine}
         */
        on(thing, fits) {
            const {middle, wide} = thing;
            let beams = 0;
            let mine = false;
            api.lamps().forEach((lamp) => {
                if (!fits(lamp.spec)) {
                    return;
                }
                const line = second.copy(middle).sub(lamp.at);
                const far = line.length();
                const open = lamp.angle * DEG + Math.atan2(Math.min(wide, 0.6) * 0.6, Math.max(far, 0.1));
                if (far <= lamp.far && line.normalize().angleTo(lamp.way) <= open && !isBehind(lamp, thing, middle)) {
                    beams++;
                    mine = mine || lamp.own;
                }
            });
            thing.beams = beams;
            thing.mine = mine;
            return thing;
        },

        /** @returns {Object[]} The lamps that shine now. */
        lamps() {
            lit.length = 0;
            if (own.on) {
                lit.push(own);
            }
            others.forEach((lamp) => lit.push(lamp));
            return lit;
        },

        /** @returns {number[]|null} The own lamp for the others: told()'s lt. */
        sent() {
            if (!own.on) {
                return null;
            }
            const root = env.root();
            root.worldToLocal(place.copy(own.at)).toArray(sent);
            second.copy(own.way).transformDirection(turnBack(root)).toArray(sent, 3);
            sent[6] = Math.max(0, kinds.findIndex((spec) => spec.id === own.spec.id));
            return sent;
        },

        // Somebody's torch as it is drawn, for the hand of their figure; null when they have none.
        modelOf: (peerid) => (others.has(peerid) ? others.get(peerid).model || null : null),

        dispose() {
            ends.abort();
            [own, ...others.values()].forEach(dropLook);
            others.clear();
            if (glow) {
                glow.dispose();
            }
        },
    };
    const inverse = new THREE.Matrix4();
    const turnBack = (root) => inverse.makeRotationFromQuaternion(root.getWorldQuaternion(turned).invert());
    return api;
};
