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
 * Arriving in a room and moving the camera for the student: a fade in from black, eased moves
 * (Home, level jumps, the test hooks' zone visits) and the opening view with its establishing sweep.
 *
 * A programmatic move glides only along a clear straight line on one floor (travel(): no wall, no
 * furniture, no floor slab in the way, and the floor rises or falls by GLIDE_RISE at most); otherwise it
 * fades out (JUMP_OUT), moves and fades in (JUMP_IN), so the camera never slides through geometry.
 * Flying with no-clip is the student's own movement and is not touched.
 *
 * The controls stay in charge of where the walker is. The director only changes what is drawn:
 * just before a frame is drawn it puts the camera on the eased or sweeping pose, and right after it
 * puts it back, so picking, zones and the controls always see the real place. Nothing moves under
 * prefers-reduced-motion, and nothing is eased or swept in a headset (it would make people sick).
 *
 * The opening view is the room's view {position, look}: position is the eye point (a y within
 * 0.6 m of the floor below it is a standing spot and gets the eye height), look the point the eyes
 * aim at. The student stands on the floor below position, facing look. Before that a 2 second
 * sweep comes down from about 2.5 m higher and 4 m further back (kept inside the room); any key,
 * click or touch skips it.
 *
 * @module     vrroomruntime_builtin/arrival
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** Degrees in a radian's place. */
const DEG = Math.PI / 180;

/** Fade in from black (s). */
const FADE_IN = 0.3;

/** An eased camera move (s). */
const EASE_TIME = 0.6;

/** Each half of the fade around a move that cannot glide: out, then in (s). */
const JUMP_OUT = 0.25;
const JUMP_IN = 0.25;

/** A move whose floor rises or falls more than this fades instead of gliding (m). */
const GLIDE_RISE = 0.5;

/** Heights above the floor at which the way of a glide must be clear (m): knee and eyes. */
const GLIDE_HEIGHTS = [0.5, 1.6];

/** The establishing sweep (s), and the quick settle when it is skipped (s). */
const SWEEP_TIME = 2;

/**
 * A frame longer than this (s) is a hitch (a long first frame after loading), not time to show: it counts as HITCH_STEP,
 * so the moves and the sweep run on real time on a slow phone without a hitch skipping them. A hidden tab ends them.
 */
const HITCH_TIME = 1;
const HITCH_STEP = 0.1;
const SKIP_TIME = 0.3;

/** How much higher and further back the sweep starts (m). */
const SWEEP_RAISE = 2.5;
const SWEEP_BACK = 4;

/** Room kept between the sweep's start and a ceiling or a wall (m). */
const SWEEP_CLEARANCE = 0.4;

/** A view eye point this close above the floor below it is a standing spot (m). */
const STANDING = 0.6;

/** Over a hole in the floor, the floor is looked for this far round it (m), a step at a time. */
const HOLE_REACH = 3;
const HOLE_STEP = 0.25;

/** A sweep shorter than this is not worth showing (m). */
const SWEEP_MIN = 0.75;

/**
 * Whether the user asked for reduced motion.
 *
 * @returns {boolean}
 */
export const reducedMotion = () => {
    try {
        return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (e) {
        return false;
    }
};

/**
 * Ease in and out (cubic).
 *
 * @param {number} t 0 to 1.
 * @returns {number}
 */
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/**
 * A finite 3-vector, or null.
 *
 * @param {*} value Value.
 * @returns {number[]|null}
 */
const vector = (value) => {
    if (!Array.isArray(value) || value.length !== 3) {
        return null;
    }
    const v = value.map(Number);
    return v.every(Number.isFinite) ? v : null;
};

/**
 * The yaw and pitch (degrees) from an eye point to a look point, as the controls count them.
 *
 * @param {number[]} eye [x, y, z]
 * @param {number[]} look [x, y, z]
 * @returns {Object} {yaw, pitch}
 */
const aim = (eye, look) => {
    const dx = look[0] - eye[0];
    const dz = look[2] - eye[2];
    const flat = Math.hypot(dx, dz);
    const yaw = flat > 1e-3 ? Math.atan2(-dx, -dz) / DEG : 0;
    return {yaw: yaw, pitch: Math.atan2(look[1] - eye[1], Math.max(flat, 1e-3)) / DEG};
};

/**
 * Whether a camera glide from one floor point to another is clear: the floor rises or falls by
 * GLIDE_RISE at most and nothing of the blockers (faces from either side) lies on the straight line
 * between them at knee or eye height.
 *
 * @param {Object} THREE three.js namespace.
 * @param {number[]} from Start feet [x, y, z].
 * @param {number[]} to End feet [x, y, z].
 * @param {Object[]} blockers THREE.Mesh list (walls, furniture, the room).
 * @returns {boolean}
 */
export const glideClear = (THREE, from, to, blockers) => {
    const a = vector(from);
    const b = vector(to);
    if (!a || !b) {
        return false;
    }
    if (Math.abs(b[1] - a[1]) > GLIDE_RISE) {
        return false;
    }
    const meshes = Array.isArray(blockers) ? blockers.filter((m) => m && m.isMesh && m.visible !== false) : [];
    if (!meshes.length) {
        return true;
    }
    const sides = new Map();
    meshes.forEach((mesh) => (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach((m) => {
        if (m && !sides.has(m)) {
            sides.set(m, m.side);
            m.side = THREE.DoubleSide;
        }
    }));
    try {
        const ray = new THREE.Raycaster();
        const start = new THREE.Vector3();
        const end = new THREE.Vector3();
        const dir = new THREE.Vector3();
        return GLIDE_HEIGHTS.every((h) => {
            start.set(a[0], a[1] + h, a[2]);
            end.set(b[0], b[1] + h, b[2]);
            dir.subVectors(end, start);
            const length = dir.length();
            if (length < 1e-3) {
                return true;
            }
            ray.set(start, dir.divideScalar(length));
            ray.near = 0;
            ray.far = length;
            return !ray.intersectObjects(meshes, false).length;
        });
    } finally {
        sides.forEach((side, m) => {
            m.side = side;
        });
    }
};

/**
 * The camera director: fade in, eased moves and the establishing sweep.
 *
 * Options: camera, rig (the controls' rig; the camera is its child at eye height), stage (element
 * whose keys, clicks and touches skip the sweep), isXr() (true in an immersive session).
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} options Options.
 * @returns {Object} {arrive(), easeMove(fn), fadeMove(fn), travel(fn, opts), sweepFrom(start, look), isSweeping(),
 *     update(dt), beforeRender(), afterRender(), dispose()}
 */
export const createDirector = (THREE, options) => {
    const camera = options.camera;
    const rig = options.rig;
    const stage = options.stage || null;
    const isXr = typeof options.isXr === 'function' ? options.isXr : () => false;

    // The fade veil hangs just in front of the camera, over the viewer's own jump veil.
    const veil = new THREE.Mesh(
        new THREE.PlaneGeometry(4, 4),
        new THREE.MeshBasicMaterial({color: 0x000000, transparent: true, opacity: 0, depthTest: false, depthWrite: false})
    );
    veil.material.toneMapped = false;
    veil.name = 'vrroom-arrival-fade';
    veil.position.set(0, 0, -0.12);
    veil.renderOrder = 1001;
    veil.frustumCulled = false;
    veil.visible = false;
    camera.add(veil);

    let fade = null;
    // A faded move: {from: {p, q} (drawn until the view is black), time}.
    let jump = null;
    // An eased move: {from: {p, q}, time, length}.
    let move = null;
    // The sweep: {from: THREE.Vector3, look: THREE.Vector3, time, length}.
    let sweep = null;
    // The pose last drawn while a move or the sweep ran ({p, q}), and the real pose to put back.
    let shown = null;
    let saved = null;
    const truepos = new THREE.Vector3();
    const truequat = new THREE.Quaternion();
    const drawpos = new THREE.Vector3();
    const drawquat = new THREE.Quaternion();
    const lookquat = new THREE.Quaternion();
    const lookmatrix = new THREE.Matrix4();
    const offset = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    const skipevents = ['keydown', 'pointerdown', 'wheel', 'touchstart'];

    /**
     * Where the camera really is now (the controls' pose).
     *
     * @returns {Object} {p, q} (copies)
     */
    const realPose = () => {
        rig.updateMatrixWorld(true);
        return {p: camera.getWorldPosition(new THREE.Vector3()), q: camera.getWorldQuaternion(new THREE.Quaternion())};
    };

    /**
     * Where the camera is seen now: the pose last drawn while moving, else the real one.
     *
     * @returns {Object} {p, q}
     */
    const seenPose = () => ((move || sweep || jump) && shown ? {p: shown.p.clone(), q: shown.q.clone()} : realPose());

    // Any key, click, touch or wheel in the stage skips the sweep (an object listener, so it can be removed).
    const skipper = {handleEvent: () => null};
    const removeSkip = () => {
        if (stage) {
            skipevents.forEach((type) => stage.removeEventListener(type, skipper, true));
        }
    };
    skipper.handleEvent = () => {
        removeSkip();
        if (!sweep) {
            return;
        }
        // Settle quickly onto the real view.
        const from = seenPose();
        sweep = null;
        move = {from: from, time: 0, length: SKIP_TIME};
    };

    // Back from a hidden tab, the room is shown as it is: no sweep or move goes on from where it stopped.
    const onHidden = () => {
        if (typeof document !== 'undefined' && document.hidden) {
            sweep = null;
            move = null;
            removeSkip();
        }
    };
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
        document.addEventListener('visibilitychange', onHidden);
    }

    return {
        /** Fade in from black (arriving in a room, or after a jump to another room or start point). */
        arrive() {
            if (reducedMotion()) {
                return;
            }
            fade = {time: 0, length: FADE_IN};
            veil.material.opacity = 1;
            veil.visible = true;
        },

        /**
         * Run a programmatic move (fn changes the controls' place at once) behind a short fade: the old
         * view darkens over JUMP_OUT, the new one comes up over JUMP_IN. At once under reduced motion or
         * in a headset (the viewer fades there itself).
         *
         * @param {Function} fn The move.
         */
        fadeMove(fn) {
            if (isXr() || reducedMotion()) {
                fn();
                return;
            }
            const from = seenPose();
            fn();
            removeSkip();
            sweep = null;
            move = null;
            fade = null;
            jump = {from: from, time: 0};
            veil.visible = true;
        },

        /**
         * Run a programmatic move (Home, a level jump, a test hook's visit): the camera glides there when
         * the straight way is clear on one floor (glideClear), else the view fades out and in.
         *
         * Options: feet() → the controls' feet [x, y, z]; blockers → THREE.Mesh[] (or a function giving them).
         *
         * @param {Function} fn The move.
         * @param {Object} [opts] Options.
         */
        travel(fn, opts = {}) {
            const feet = typeof opts.feet === 'function' ? opts.feet : null;
            if (!feet || isXr() || reducedMotion()) {
                fn();
                return;
            }
            const before = feet().slice();
            const from = seenPose();
            fn();
            const after = feet().slice();
            const blockers = typeof opts.blockers === 'function' ? opts.blockers() : opts.blockers;
            removeSkip();
            sweep = null;
            if (glideClear(THREE, before, after, blockers || [])) {
                jump = null;
                move = {from: from, time: 0, length: EASE_TIME};
            } else {
                move = null;
                fade = null;
                jump = {from: from, time: 0};
                veil.visible = true;
            }
        },

        /**
         * Run a programmatic move (fn changes the controls' place) and ease the camera from where it
         * was seen to the new place, instead of a snap. No easing in a headset or under reduced motion.
         *
         * @param {Function} fn The move.
         */
        easeMove(fn) {
            if (isXr() || reducedMotion()) {
                fn();
                return;
            }
            const from = seenPose();
            fn();
            removeSkip();
            sweep = null;
            move = {from: from, time: 0, length: EASE_TIME};
        },

        /**
         * Start the establishing sweep from a point down to the controls' place, aiming at a point.
         *
         * @param {Object} start Start eye point (THREE.Vector3).
         * @param {Object} look The point looked at (THREE.Vector3).
         */
        sweepFrom(start, look) {
            if (isXr() || reducedMotion()) {
                return;
            }
            move = null;
            sweep = {from: start.clone(), look: look.clone(), time: 0, length: SWEEP_TIME};
            if (stage) {
                skipevents.forEach((type) => stage.addEventListener(type, skipper, true));
            }
        },

        /**
         * The walker was put somewhere at once (controls.teleport: a seat, "Bring everyone here", a test hook): end
         * the sweep and any eased move, so the next frame draws the real pose. A move that eases from the old place
         * (travel(), easeMove()) is started after its teleport, so it is kept.
         */
        cut() {
            sweep = null;
            move = null;
            removeSkip();
        },

        /**
         * Whether the sweep is running.
         *
         * @returns {boolean}
         */
        isSweeping() {
            return !!sweep;
        },

        /**
         * Advance the fade, the move and the sweep.
         *
         * @param {number} dt Seconds since the last frame.
         */
        update(dt) {
            // Real elapsed time, so the 2 s sweep takes 2 s at 4 frames a second too; a hitch counts as one short step.
            const elapsed = Math.max(0, Number(dt) || 0);
            const step = elapsed > HITCH_TIME ? HITCH_STEP : elapsed;
            if (jump) {
                jump.time += step;
                const t = jump.time;
                veil.material.opacity = t < JUMP_OUT ? t / JUMP_OUT : Math.max(0, 1 - (t - JUMP_OUT) / JUMP_IN);
                veil.visible = true;
                if (t >= JUMP_OUT + JUMP_IN) {
                    jump = null;
                    veil.visible = false;
                    veil.material.opacity = 0;
                }
            }
            if (fade) {
                fade.time += step;
                const t = Math.min(1, fade.time / fade.length);
                veil.material.opacity = 1 - t;
                if (t >= 1) {
                    fade = null;
                    veil.visible = false;
                }
            }
            if (isXr()) {
                move = null;
                jump = null;
                if (sweep) {
                    sweep = null;
                    removeSkip();
                }
                return;
            }
            if (move) {
                move.time += step;
                if (move.time >= move.length) {
                    move = null;
                }
            }
            if (sweep) {
                sweep.time += step;
                if (sweep.time >= sweep.length) {
                    sweep = null;
                    removeSkip();
                }
            }
        },

        /** Just before drawing: put the camera on the eased or sweeping pose. */
        beforeRender() {
            saved = null;
            const holding = jump && jump.time < JUMP_OUT;
            if ((!move && !sweep && !holding) || isXr()) {
                shown = null;
                return;
            }
            rig.updateMatrixWorld(true);
            camera.getWorldPosition(truepos);
            camera.getWorldQuaternion(truequat);
            if (sweep) {
                const t = Math.min(1, sweep.time / sweep.length);
                drawpos.copy(sweep.from).lerp(truepos, easeInOut(t));
                // Aim at the look point all the way down, turning into the walker's own view at the end.
                lookmatrix.lookAt(drawpos, sweep.look, up);
                lookquat.setFromRotationMatrix(lookmatrix);
                const settle = Math.max(0, Math.min(1, (t - 0.7) / 0.3));
                drawquat.copy(lookquat).slerp(truequat, settle * settle * (3 - 2 * settle));
            } else if (holding) {
                // Still the old view while it darkens; the new one shows once it is black.
                drawpos.copy(jump.from.p);
                drawquat.copy(jump.from.q);
            } else {
                const e = easeInOut(Math.min(1, move.time / move.length));
                drawpos.copy(move.from.p).lerp(truepos, e);
                drawquat.copy(move.from.q).slerp(truequat, e);
            }
            shown = {p: drawpos.clone(), q: drawquat.clone()};
            saved = {rigpos: rig.position.clone(), rigquat: rig.quaternion.clone(), camquat: camera.quaternion.clone()};
            // The camera sits at its local offset (eye height) in the rig: the rig takes the whole turn.
            offset.copy(camera.position).applyQuaternion(drawquat);
            rig.position.copy(drawpos).sub(offset);
            rig.quaternion.copy(drawquat);
            camera.quaternion.identity();
            rig.updateMatrixWorld(true);
        },

        /** Right after drawing: put the camera back on the real pose. */
        afterRender() {
            if (!saved) {
                return;
            }
            rig.position.copy(saved.rigpos);
            rig.quaternion.copy(saved.rigquat);
            camera.quaternion.copy(saved.camquat);
            rig.updateMatrixWorld(true);
            saved = null;
        },

        /** Release the veil and the listeners. */
        dispose() {
            removeSkip();
            if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
                document.removeEventListener('visibilitychange', onHidden);
            }
            if (veil.parent) {
                veil.parent.remove(veil);
            }
            veil.geometry.dispose();
            veil.material.dispose();
        },
    };
};

/**
 * The floor nearest to a hole one looks down into: without it, one would come in on the storey above.
 *
 * @param {Object} walk The room's walk API.
 * @param {number[]} position [x, y, z] of the eye over the hole.
 * @returns {number|null} y, or null when there is none below the eye
 */
const floorBeside = (walk, position) => {
    for (let far = HOLE_STEP; far <= HOLE_REACH; far += HOLE_STEP) {
        for (let i = 0; i < 16; i++) {
            const a = i * Math.PI / 8;
            const y = walk.heightBelow(position[0] + Math.sin(a) * far, position[2] + Math.cos(a) * far, position[1] + 0.05);
            if (y !== null) {
                return y;
            }
        }
    }
    return null;
};

/**
 * Start a room at its opening view: stand on the floor below the view's eye point facing its look
 * point, after the establishing sweep. Without a usable view nothing happens and false is returned
 * (the caller uses the start point as before).
 *
 * Options: controls (the walking controls), director (createDirector), eye (eye height, m), walk (the
 * walk API or null: flat floor at 0), bounds ({min, max}), avoid ([[x, z]] people to keep away from),
 * blockers (THREE.Object3D[] the sweep must stay in front of: the room's walls and ceiling).
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} view The room's view {position, look}.
 * @param {Object} options Options.
 * @returns {boolean} whether the walker was put at the view
 */
// eslint-disable-next-line complexity
export const startAtView = (THREE, view, options) => {
    const position = vector(view && view.position);
    const look = vector(view && view.look);
    const controls = options.controls;
    if (!position || !look || !controls) {
        return false;
    }
    const eye = Number.isFinite(options.eye) ? options.eye : 1.6;
    const walk = options.walk || null;
    let floor = 0;
    if (walk) {
        const below = walk.heightBelow(position[0], position[2], position[1] + 0.05);
        let near = below === null ? walk.heightAt(position[0], position[2], position[1] - eye) : below;
        if (below === null && (near === null || near > position[1] + STANDING)) {
            const beside = floorBeside(walk, position);
            near = beside === null ? near : beside;
        }
        floor = near === null ? 0 : near;
    }
    // An eye point near the floor is a standing spot; either way the walker stands on that floor.
    const eyey = position[1] - floor <= STANDING ? floor + eye : position[1];
    const first = aim([position[0], eyey, position[2]], look);
    const spot = controls.findStart([position[0], floor, position[2]], first.yaw, {avoid: options.avoid || []});
    const stand = spot && Array.isArray(spot.position) ? spot.position : [position[0], floor, position[2]];
    controls.teleport(stand, first.yaw);
    const real = controls.getPosition();
    const standeye = [real[0], real[1] + eye, real[2]];
    const facing = aim(standeye, look);
    controls.setLook(facing.yaw, facing.pitch);

    // The sweep starts higher and further back along the view, short of the ceiling and the walls.
    const director = options.director;
    if (!director) {
        return true;
    }
    const target = new THREE.Vector3(look[0], look[1], look[2]);
    const from = new THREE.Vector3(standeye[0], standeye[1], standeye[2]);
    // The blockers' meshes only, cast without recursion: a sprite under a wall (a room label) would throw in a ray set
    // without a camera (three.js Sprite.raycast() reads raycaster.camera).
    const blockers = [];
    (Array.isArray(options.blockers) ? options.blockers : []).forEach((object) => {
        if (object && typeof object.traverseVisible === 'function') {
            object.traverseVisible((node) => {
                if (node.isMesh) {
                    blockers.push(node);
                }
            });
        }
    });
    const ray = new THREE.Raycaster();
    const reach = (origin, direction, most) => {
        if (!blockers.length) {
            return most;
        }
        ray.set(origin, direction);
        ray.far = most + SWEEP_CLEARANCE;
        const hit = ray.intersectObjects(blockers, false)[0];
        return hit ? Math.max(0, Math.min(most, hit.distance - SWEEP_CLEARANCE)) : most;
    };
    const raise = reach(from, new THREE.Vector3(0, 1, 0), SWEEP_RAISE);
    const start = from.clone().add(new THREE.Vector3(0, raise, 0));
    const back = new THREE.Vector3(-(look[0] - standeye[0]), 0, -(look[2] - standeye[2]));
    if (back.lengthSq() > 1e-6) {
        back.normalize();
        start.addScaledVector(back, reach(start, back, SWEEP_BACK));
    }
    const b = options.bounds;
    if (b && Array.isArray(b.min) && Array.isArray(b.max) && b.max[0] - b.min[0] > 0.4 && b.max[2] - b.min[2] > 0.4) {
        start.x = Math.max(Number(b.min[0]) + 0.2, Math.min(Number(b.max[0]) - 0.2, start.x));
        start.z = Math.max(Number(b.min[2]) + 0.2, Math.min(Number(b.max[2]) - 0.2, start.z));
    }
    if (start.distanceTo(from) >= SWEEP_MIN) {
        director.sweepFrom(start, target);
    }
    return true;
};
