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
 * Slides in the built-in viewer: a declared quick way down to the floor below, such as the fire
 * station's pole.
 *
 * A room's manifest may declare slides ({name, trigger, axis: [x, z], top: [x, y, z], bottom: [x, y, z]},
 * environment_registry). Clicking (tapping, selecting) the trigger node of the room model from the upper
 * floor carries the walker down: from where they stand to the pole's axis, down it, and out to the bottom
 * point, in one eased movement of about half a second per metre of drop (2 s for a 3.6 m pole, 1.5 to 3 s;
 * controls.rideAlong). The real position moves, so the others
 * in a live room see the avatar travel down. In a headset the move is a short fade instead (a fast vertical
 * drop is uncomfortable there). One way only: from below, a click on the pole just says so.
 *
 * Where it is offered: within REACH of the top point on its floor. Farther away on the same floor, the
 * walker first walks to the top point (around the furniture) and slides from there. The pole has the
 * affordance other usable things have: the pointer cursor and an amber outline when pointed at.
 *
 * @module     vrroomruntime_builtin/slides
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {get_string as getString} from 'core/str';
import Log from 'core/log';

/** @var {number} How far from the pole's centre line the walker rides (metres): beside the pole, not inside it. */
const HUG = 0.35;

/** @var {number} How far from a slide's top point (on its floor, metres) the slide starts at once. */
const REACH = 1.5;

/** @var {number} How far above or below the top point (metres) still counts as the top floor. */
const LEVEL = 0.8;

/** @var {number} Seconds of slide per metre of drop: a taller pole takes longer, so it never feels faster. */
const RIDE_PER_METRE = 0.5;

/** @var {number[]} Shortest and longest ride, in seconds. */
const RIDE_LIMITS = [1.5, 3];

/** @var {number} Seconds between checks of what the pointer is on. */
const HOVER_INTERVAL = 0.15;

/** @var {number} The outline: 3% bigger than the pole, amber. */
const OUTLINE_SCALE = 1.03;

/**
 * A node name as three.js keeps it (GLTFLoader drops [ ] . : / and turns spaces into underscores).
 *
 * @param {string} name A name from the manifest.
 * @returns {string}
 */
const sanitise = (name) => String(name).replace(/\s/g, '_').replace(/[[\].:/]/g, '');

/**
 * The first node of a room named as the manifest names it (as authored, or as three.js keeps it).
 *
 * @param {Object} root The room's root group.
 * @param {string} want A node name from the manifest.
 * @returns {Object|null}
 */
export const findNode = (root, want) => {
    let node = null;
    if (root && want) {
        const clean = sanitise(want);
        root.traverse((o) => {
            if (!node && (o.userData.name === want || o.name === want || o.name === clean)) {
                node = o;
            }
        });
    }
    return node;
};

/**
 * Create the slides of the current room.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} env {controls, camera, canvas, scene3, isXr(), jump(position, yaw) (a headset's fade
 *     move), isPaused() (another move is under way), announce(text), helpLines (the help's slide lines),
 *     closed(position) (optional: true refuses a slide whose foot lies there, a zone a house rule keeps the visitor
 *     out of now; it says why)}
 * @returns {Object} {setRoom(root, ...environments), click(ndc), select(object), update(dt), dispose()}
 */
export const createSlides = (THREE, env) => {
    const {controls, camera, canvas} = env;
    const raycaster = new THREE.Raycaster();
    // This room's slides: [{slide, node}].
    let slides = [];
    let roomroot = null;
    // A walk to a slide's top point under way: the slide to take on arrival.
    let pending = null;
    let ndc = null;
    let hoverclock = 0;
    let hovered = null;
    let cursorset = false;
    let disposed = false;
    const outline = new THREE.Group();
    outline.name = 'vrroom-slide-outline';
    outline.matrixAutoUpdate = false;
    env.scene3.add(outline);
    const hullmaterial = new THREE.MeshBasicMaterial({color: 0xffc107, side: THREE.BackSide, depthWrite: false});
    let hulls = [];
    const strings = {};
    getString('slideonlydown', 'vrroomruntime_builtin').then((s) => {
        strings.onlydown = s;
        return s;
    }).catch((e) => Log.debug(e));
    getString('slidingdown', 'vrroomruntime_builtin').then((s) => {
        strings.sliding = s;
        return s;
    }).catch((e) => Log.debug(e));

    const onMove = (e) => {
        const rect = canvas.getBoundingClientRect();
        ndc = {x: (e.clientX - rect.left) / rect.width * 2 - 1, y: -((e.clientY - rect.top) / rect.height) * 2 + 1};
    };
    const onLeave = () => {
        ndc = null;
    };
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerleave', onLeave);

    /**
     * The slide a node belongs to (the trigger node itself or anything under it), or null.
     *
     * @param {Object} object A three.js object.
     * @returns {Object|null} {slide, node}
     */
    const slideOf = (object) => {
        const nodes = new Set();
        for (let o = object; o; o = o.parent) {
            nodes.add(o);
        }
        return slides.find((s) => nodes.has(s.node)) || null;
    };

    /**
     * The slide under a screen point, when the first thing there is its trigger (not a wall in front of it).
     *
     * @param {Object} point {x, y} normalised device coordinates.
     * @returns {Object|null} {slide, node}
     */
    const slideAt = (point) => {
        if (!slides.length || !roomroot || !point) {
            return null;
        }
        camera.updateMatrixWorld(true);
        raycaster.setFromCamera(new THREE.Vector2(point.x, point.y), camera);
        raycaster.far = 60;
        const hits = raycaster.intersectObject(roomroot, true);
        for (const hit of hits) {
            if (!hit.object.isMesh || hit.object.visible === false) {
                continue;
            }
            const material = Array.isArray(hit.object.material) ? hit.object.material[0] : hit.object.material;
            if (material && material.visible === false) {
                continue;
            }
            return slideOf(hit.object);
        }
        return null;
    };

    // Outline every mesh of the pole (an inverted hull, as stations.js outlines usable things).
    const clearOutline = () => {
        hulls.forEach((h) => outline.remove(h.hull));
        hulls = [];
    };
    const buildOutline = (node) => {
        const centre = new THREE.Vector3();
        node.traverse((mesh) => {
            if (!mesh.isMesh || !mesh.geometry || hulls.length >= 16) {
                return;
            }
            if (!mesh.geometry.boundingBox) {
                mesh.geometry.computeBoundingBox();
            }
            mesh.geometry.boundingBox.getCenter(centre);
            const local = new THREE.Matrix4().makeTranslation(centre.x, centre.y, centre.z)
                .multiply(new THREE.Matrix4().makeScale(OUTLINE_SCALE, OUTLINE_SCALE, OUTLINE_SCALE))
                .multiply(new THREE.Matrix4().makeTranslation(-centre.x, -centre.y, -centre.z));
            const hull = new THREE.Mesh(mesh.geometry, hullmaterial);
            hull.matrixAutoUpdate = false;
            hull.raycast = () => null;
            outline.add(hull);
            hulls.push({hull: hull, mesh: mesh, local: local});
        });
    };
    const followOutline = () => {
        hulls.forEach((h) => {
            h.hull.matrix.multiplyMatrices(h.mesh.matrixWorld, h.local);
            h.hull.matrixWorldNeedsUpdate = true;
        });
    };
    const setHover = (entry) => {
        const mouse = !!entry && !env.isXr();
        if (mouse !== cursorset) {
            canvas.style.cursor = mouse ? 'pointer' : '';
            cursorset = mouse;
        }
        if (entry === hovered) {
            return;
        }
        clearOutline();
        hovered = entry;
        if (entry) {
            buildOutline(entry.node);
        }
    };

    /**
     * Where the walker stands relative to a slide: 'top' (within REACH on its floor), 'upstairs' (its
     * floor, farther away) or 'below'.
     *
     * @param {Object} slide The slide.
     * @returns {string}
     */
    const placeOf = (slide) => {
        const p = controls.getPosition();
        if (Math.abs(p[1] - slide.top[1]) > LEVEL) {
            return 'below';
        }
        return Math.hypot(p[0] - slide.top[0], p[2] - slide.top[2]) <= REACH ? 'top' : 'upstairs';
    };

    /**
     * Go down: a ride (on the screen) or a fade (in a headset).
     *
     * @param {Object} slide The slide.
     */
    const goDown = (slide) => {
        pending = null;
        // The foot in a zone closed to the visitor now (it may have closed during the walk to the top).
        if (typeof env.closed === 'function' && env.closed(slide.bottom)) {
            return;
        }
        if (env.isXr()) {
            env.jump(slide.bottom, null);
            return;
        }
        const p = controls.getPosition();
        // Ride down beside the pole, on the side the walker comes from (the view hugs the pole).
        let ox = p[0] - slide.axis[0];
        let oz = p[2] - slide.axis[1];
        const off = Math.hypot(ox, oz);
        if (off < 1e-3) {
            ox = 0;
            oz = 1;
        } else {
            ox /= off;
            oz /= off;
        }
        const hug = [slide.axis[0] + ox * HUG, slide.axis[1] + oz * HUG];
        const path = [p, [hug[0], p[1], hug[1]], [hug[0], slide.bottom[1], hug[1]], slide.bottom];
        const approach = Math.hypot(p[0] - hug[0], p[2] - hug[1]);
        // About 0.5 s per metre of drop plus a little for the way to the pole: 2 s for the fire station's 3.6 m.
        const drop = Math.max(0, p[1] - slide.bottom[1]);
        const wanted = drop * RIDE_PER_METRE + Math.min(0.4, approach * 0.2);
        const seconds = Math.min(RIDE_LIMITS[1], Math.max(RIDE_LIMITS[0], wanted));
        if (controls.rideAlong(path, seconds) && strings.sliding && env.announce) {
            env.announce(strings.sliding);
        }
    };

    /**
     * Use a slide: down at once from its top, after a walk to the top from farther on its floor, never from below.
     *
     * @param {Object} entry {slide, node}
     * @returns {boolean} whether the click was the slide's (taken)
     */
    const use = (entry) => {
        if (!entry || controls.isRiding() || (env.isPaused && env.isPaused())) {
            return !!entry;
        }
        const slide = entry.slide;
        const where = placeOf(slide);
        if (where === 'top') {
            // The call goDown() refuses a foot in a closed zone.
            goDown(slide);
        } else if (where === 'upstairs') {
            // No walk to a pole whose foot is closed to the visitor now.
            if (typeof env.closed === 'function' && env.closed(slide.bottom)) {
                return true;
            }
            if (controls.getMovement() !== 'walk' || !controls.walkToGoal(slide.top, {land: true, nojump: true})) {
                // Flying, or no way there on foot: nothing surprising happens.
                return true;
            }
            pending = slide;
        } else if (strings.onlydown && env.announce) {
            env.announce(strings.onlydown);
        }
        return true;
    };

    return {
        /**
         * The slides of a room, from the first environment that declares them; their trigger nodes found in
         * the room model under root.
         *
         * @param {Object|null} root The room's root group (null: none, e.g. a photo room).
         * @param {...Object} environments Environment objects to look in (doc.environment, handle.environment).
         */
        setRoom(root, ...environments) {
            pending = null;
            setHover(null);
            slides = [];
            roomroot = root;
            const source = environments.find((e) => e && Array.isArray(e.slides) && e.slides.length);
            if (root && source) {
                source.slides.forEach((slide) => {
                    const want = String(slide.trigger || '');
                    const node = findNode(root, want);
                    if (node && Array.isArray(slide.axis) && Array.isArray(slide.top) && Array.isArray(slide.bottom)) {
                        slides.push({slide: slide, node: node});
                    } else {
                        Log.debug('vrroom slide ' + slide.name + ': trigger node ' + want + ' not found');
                    }
                });
            }
            (env.helpLines || []).forEach((line) => line.classList.toggle('d-none', !slides.length));
        },

        /**
         * A click or tap at a screen point: a slide's trigger there is used.
         *
         * @param {Object} point {x, y} normalised device coordinates.
         * @returns {boolean} whether the click was a slide's
         */
        click(point) {
            return use(slideAt(point));
        },

        /**
         * A headset selection (or a test): the slide the selected object belongs to is used.
         *
         * @param {Object} object A three.js object.
         * @returns {boolean} whether it was a slide's
         */
        select(object) {
            return use(slideOf(object));
        },

        /**
         * Whether this room has a slide.
         *
         * @returns {boolean}
         */
        has() {
            return slides.length > 0;
        },

        /**
         * Each frame: a walk to a slide's top ends in the slide; the pointer's outline and cursor.
         *
         * @param {number} dt Seconds.
         */
        update(dt) {
            if (disposed) {
                return;
            }
            if (pending && !controls.isWalking()) {
                const slide = pending;
                pending = null;
                if (placeOf(slide) === 'top') {
                    goDown(slide);
                }
            }
            hoverclock -= dt;
            if (hoverclock <= 0) {
                hoverclock = HOVER_INTERVAL;
                setHover(env.isXr() || controls.isRiding() ? null : slideAt(ndc));
            }
            followOutline();
        },

        /** Stop listening and remove the outline. */
        dispose() {
            disposed = true;
            canvas.removeEventListener('pointermove', onMove);
            canvas.removeEventListener('pointerleave', onLeave);
            clearOutline();
            env.scene3.remove(outline);
            hullmaterial.dispose();
            if (cursorset) {
                canvas.style.cursor = '';
            }
        },
    };
};
