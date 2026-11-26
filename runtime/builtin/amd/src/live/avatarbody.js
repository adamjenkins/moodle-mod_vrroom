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
 * The avatar's upper body: a neck, shoulders and two arms that reach the hands.
 *
 * Arms for everyone: every body shape gets them, in the body colour (sleeves), with a joint at the
 * shoulder and the elbow and a cuff in the accent colour at the wrist. Each arm is a two-bone chain
 * (upper arm, forearm) solved by the law of cosines from the shoulder to the wrist, with the elbow
 * bending down, out and a little back, as an arm hangs. A tracked hand (headset) may be further
 * than the arm reaches: the arm then stretches up to STRETCH times its length, and further than
 * that it points straight at the hand. A hand that is not there (null) lets the arm hang.
 *
 * The module draws nothing on its own: the avatar builder (live/avatarmodel) owns the head, the
 * body, the hands and their poses, adds this group to the avatar's group (both in room
 * coordinates) and calls update() each time it places the body and the hands. The avatar looks
 * along -Z; its left is -X, side 0 is the left arm.
 *
 * Plain three.js passed in, no imports. Materials are the caller's (shared, counted by the caller):
 * this module never disposes them, only its own geometries.
 *
 * @module     vrroomruntime_builtin/live/avatarbody
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/**
 * Version of this module's interface: 1 the arms and neck, 2 adds createTorso(), 3 adds the idle
 * motion (bodyIdle(), torso.update(now)).
 */
export const AVATAR_BODY_API = 3;

/** Arm sizes for the capsule body (m); other body shapes scale them by their height. */
const ARM = Object.freeze({
    upper: 0.245,
    fore: 0.225,
    upperradius: 0.062,
    foreradius: 0.054,
    shoulderradius: 0.078,
    elbowradius: 0.058,
    cuffradius: 0.06,
    cufflength: 0.04,
});

/** Height of the capsule body (2 radius + length), the size the arm sizes are for (m). */
const CAPSULE_HEIGHT = 0.86;

/** How far an arm may stretch to reach a tracked hand (times its own length). */
const STRETCH = 1.4;

/** Where the shoulder joint sits, in body radii: out from the axis, and down from the body top. */
const SHOULDER = Object.freeze({out: 0.9, down: 0.65});

/** Which way the elbow bends, in the body's frame: mostly back, then down and a little out (left arm; x is mirrored). */
const POLE = Object.freeze([-0.25, -0.7, 1]);

/** Neck: radius and how far it reaches into the head and the body (m). */
const NECK = Object.freeze({radius: 0.058, overlap: 0.03});

/**
 * The torso's outline, bottom to top, for the lathe: [radius in body radii, height in half body
 * heights from the body's centre]. A hem that flares a little at the bottom (the body's intended
 * end, a short hover skirt), hips, a narrower waist, a chest, shoulders wider than the waist, and a
 * rounded top round the neck.
 */
const TORSO = Object.freeze([
    [0, -0.93], [0.55, -0.93], [0.97, -0.91], [1.02, -0.86], [0.9, -0.62], [0.84, -0.4], [0.8, -0.12],
    [0.86, 0.12], [0.98, 0.36], [1.05, 0.58], [1.0, 0.72], [0.82, 0.86], [0.5, 0.97], [0, 1.0],
]);

/** The torso is a little flatter front to back than side to side. */
const TORSO_DEPTH = 0.84;

/** Accent rings on the torso: [height in half body heights, radius in body radii, tube (m)]. */
const TORSO_RINGS = Object.freeze({hem: [-0.885, 1.0, 0.012], belt: [-0.2, 0.81, 0.016], collar: [0.95, 0.56, 0.014]});

/** Breathing: how far the shoulders rise (m), how much the chest widens (share) and the period (s). */
const BREATH = Object.freeze({rise: 0.012, chest: 0.015, period: 4.6});

/** A slow weight shift: how far the body tilts to each side (radians) and the period (s). */
const SHIFT = Object.freeze({tilt: 0.025, period: 6.5});

/**
 * The calm idle motion at a moment, shared by the torso and the arms so they move together.
 *
 * @param {number} now Time (ms); NaN (reduced motion) for none.
 * @returns {Object} {rise (m, shoulders up), chest (share, chest wider), tilt (radians about the
 *     body's front-to-back axis, as Object3D.rotation.z of the torso)}
 */
export const bodyIdle = (now) => {
    if (!Number.isFinite(now)) {
        return {rise: 0, chest: 0, tilt: 0};
    }
    const b = Math.sin((now / 1000) * (Math.PI * 2 / BREATH.period));
    return {
        rise: BREATH.rise * b,
        chest: BREATH.chest * b,
        tilt: SHIFT.tilt * Math.sin((now / 1000) * (Math.PI * 2 / SHIFT.period)),
    };
};

// Small vector helpers on [x, y, z] arrays.
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const length = (a) => Math.sqrt(dot(a, a));
const unit = (a) => {
    const l = length(a);
    return l > 1e-9 ? scale(a, 1 / l) : [0, -1, 0];
};

/**
 * A point given in the body's frame (x right of the avatar's left, z behind it), in room
 * coordinates, for a body whose axis passes through centre and that is turned by yaw.
 *
 * @param {number[]} centre [x, y, z] on the body's axis.
 * @param {number} yaw Body yaw (radians, as Object3D.rotation.y).
 * @param {number[]} local [x, y, z] in the body's frame.
 * @returns {number[]} [x, y, z]
 */
export const bodyPoint = (centre, yaw, local) => {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    return [centre[0] + local[0] * c + local[2] * s, centre[1] + local[1], centre[2] - local[0] * s + local[2] * c];
};

/**
 * Solve one two-bone arm: where the elbow goes.
 *
 * @param {number[]} shoulder [x, y, z].
 * @param {number[]} wrist [x, y, z] wanted.
 * @param {number} upper Upper arm length (m).
 * @param {number} fore Forearm length (m).
 * @param {number[]} pole Direction the elbow bends towards (any length).
 * @returns {Object} {elbow, wrist (where the forearm ends), stretch (1 when not stretched)}
 */
export const solveArm = (shoulder, wrist, upper, fore, pole) => {
    const toward = sub(wrist, shoulder);
    const distance = length(toward);
    const dir = unit(toward);
    const reach = upper + fore;
    // Out of reach: stretch evenly up to STRETCH, then straight towards the hand.
    let stretch = 1;
    let a = upper;
    let b = fore;
    if (distance > reach * 0.999) {
        stretch = Math.min(STRETCH, distance / (reach * 0.999));
        a *= stretch;
        b *= stretch;
    }
    const d = Math.min(distance, (a + b) * 0.999);
    // Too close (a hand at the shoulder): keep a sensible fold.
    const dd = Math.max(d, Math.abs(a - b) + 1e-3);
    const along = (a * a - b * b + dd * dd) / (2 * dd);
    const across = Math.sqrt(Math.max(0, a * a - along * along));
    // The pole without its part along the arm: the direction the elbow goes out.
    let side = sub(pole, scale(dir, dot(pole, dir)));
    if (length(side) < 1e-6) {
        side = Math.abs(dir[1]) < 0.9 ? [0, -1, 0] : [1, 0, 0];
        side = sub(side, scale(dir, dot(side, dir)));
    }
    side = unit(side);
    const elbow = add(shoulder, add(scale(dir, along), scale(side, across)));
    const end = add(elbow, scale(unit(sub(add(shoulder, scale(dir, dd)), elbow)), b));
    return {elbow: elbow, wrist: end, stretch: stretch};
};

/**
 * Create the upper body of one avatar.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} materials {sleeve, skin, accent}: MeshStandardMaterial (roughness >= 0.45,
 *     metalness <= 0.2), the caller's.
 * @returns {Object} {group, setMaterials(materials), update(state), setVisible(bool), dispose()}
 */
export const createUpperBody = (THREE, materials) => {
    const group = new THREE.Group();
    group.name = 'upperbody';
    const geometries = [];
    const keep = (geometry) => {
        geometries.push(geometry);
        return geometry;
    };
    // Unit pieces, sized per frame: open tubes along +Y (length 1, centred) and balls (radius 1).
    const tube = keep(new THREE.CylinderGeometry(1, 1, 1, 12, 1, true));
    const ball = keep(new THREE.SphereGeometry(1, 14, 10));
    const cufftube = keep(new THREE.CylinderGeometry(1, 1, 1, 12, 1, false));

    let mats = Object.assign({}, materials);
    const mesh = (geometry, material, name) => {
        const m = new THREE.Mesh(geometry, material);
        m.name = name;
        m.castShadow = false;
        group.add(m);
        return m;
    };

    const neck = mesh(tube, mats.skin, 'neck');
    const arms = [0, 1].map((side) => ({
        side: side,
        shoulder: mesh(ball, mats.sleeve, side === 0 ? 'leftshoulder' : 'rightshoulder'),
        upper: mesh(tube, mats.sleeve, side === 0 ? 'leftupperarm' : 'rightupperarm'),
        elbow: mesh(ball, mats.sleeve, side === 0 ? 'leftelbow' : 'rightelbow'),
        fore: mesh(tube, mats.sleeve, side === 0 ? 'leftforearm' : 'rightforearm'),
        cuff: mesh(cufftube, mats.accent, side === 0 ? 'leftcuff' : 'rightcuff'),
    }));

    const up = new THREE.Vector3(0, 1, 0);
    const vec = new THREE.Vector3();

    /**
     * Lay a unit tube (or cuff) from a to b with a radius.
     *
     * @param {Object} piece THREE.Mesh.
     * @param {number[]} a [x, y, z].
     * @param {number[]} b [x, y, z].
     * @param {number} radius (m).
     */
    const lay = (piece, a, b, radius) => {
        const span = sub(b, a);
        const l = length(span);
        piece.visible = l > 1e-4;
        if (!piece.visible) {
            return;
        }
        piece.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
        vec.set(span[0] / l, span[1] / l, span[2] / l);
        piece.quaternion.setFromUnitVectors(up, vec);
        piece.scale.set(radius, l, radius);
    };

    /**
     * Put a ball at a point.
     *
     * @param {Object} piece THREE.Mesh.
     * @param {number[]} at [x, y, z].
     * @param {number} radius (m).
     */
    const place = (piece, at, radius) => {
        piece.position.set(at[0], at[1], at[2]);
        piece.scale.setScalar(radius);
        piece.visible = true;
    };

    return {
        /** @type {Object} THREE.Group, to add to the avatar's group (room coordinates). */
        group: group,

        /**
         * Use other materials (after an appearance change).
         *
         * @param {Object} next {sleeve, skin, accent}; a missing one is kept.
         */
        setMaterials(next) {
            mats = Object.assign({}, mats, next || {});
            neck.material = mats.skin;
            arms.forEach((arm) => {
                arm.shoulder.material = mats.sleeve;
                arm.upper.material = mats.sleeve;
                arm.elbow.material = mats.sleeve;
                arm.fore.material = mats.sleeve;
                arm.cuff.material = mats.accent;
            });
        },

        /**
         * Place the neck and the arms.
         *
         * @param {Object} state {head: [x, y, z] head centre, headradius (m), yaw (radians),
         *     body: {drop (head centre to body centre), radius, length} (m), wrists: [left, right]
         *     each [x, y, z] or null, now (ms, NaN for no breathing)}
         */
        update(state) {
            const head = state.head;
            const body = state.body;
            const yaw = Number(state.yaw) || 0;
            const centre = [head[0], head[1] - body.drop, head[2]];
            const top = body.length / 2 + body.radius;
            const size = (body.length + 2 * body.radius) / CAPSULE_HEIGHT;
            const idle = bodyIdle(state.now);
            const breath = idle.rise;
            // The weight shift tilts the body about its centre: a point (x, y) of the body's frame
            // turns by the tilt in the body's side-to-side plane, like the torso (torso.update()).
            const tilted = (x, y) => [x * Math.cos(idle.tilt) - y * Math.sin(idle.tilt),
                x * Math.sin(idle.tilt) + y * Math.cos(idle.tilt)];

            // Neck: from inside the head down into the top of the body.
            const headradius = Number(state.headradius) || 0.15;
            const necktop = [head[0], head[1] - headradius + NECK.overlap, head[2]];
            const [nx, ny] = tilted(0, top - NECK.overlap);
            const neckbottom = bodyPoint(centre, yaw, [nx, ny, 0]);
            lay(neck, neckbottom, necktop, NECK.radius * Math.min(1.2, Math.max(0.85, size)));

            const upper = ARM.upper * size;
            const fore = ARM.fore * size;
            arms.forEach((arm) => {
                const sign = arm.side === 0 ? -1 : 1;
                const [sx, sy] = tilted(sign * body.radius * SHOULDER.out, top - body.radius * SHOULDER.down + breath);
                const shoulder = bodyPoint(centre, yaw, [sx, sy, 0]);
                const pole = sub(bodyPoint([0, 0, 0], yaw, [sign * -POLE[0], POLE[1], POLE[2]]), [0, 0, 0]);
                let wrist = state.wrists ? state.wrists[arm.side] : null;
                if (!Array.isArray(wrist) || wrist.length !== 3 || !wrist.every((v) => Number.isFinite(v))) {
                    // No hand: the arm hangs beside the body, the elbow a little bent.
                    wrist = bodyPoint(centre, yaw, [sign * (body.radius + 0.06), top - body.radius * SHOULDER.down -
                        (upper + fore) * 0.92 + breath, -0.04]);
                }
                const solved = solveArm(shoulder, wrist, upper, fore, pole);
                const stretch = solved.stretch;
                place(arm.shoulder, shoulder, ARM.shoulderradius * size);
                lay(arm.upper, shoulder, solved.elbow, ARM.upperradius * size);
                place(arm.elbow, solved.elbow, ARM.elbowradius * size);
                // The forearm stops a cuff short of the wrist; the cuff covers the join with the hand.
                const forearmdir = unit(sub(solved.wrist, solved.elbow));
                const cuffstart = sub(solved.wrist, scale(forearmdir, ARM.cufflength * size));
                lay(arm.fore, solved.elbow, cuffstart, ARM.foreradius * size / Math.sqrt(stretch));
                lay(arm.cuff, cuffstart, solved.wrist, ARM.cuffradius * size);
            });
        },

        /**
         * Show or hide the whole upper body (a costume brings its own).
         *
         * @param {boolean} visible
         */
        setVisible(visible) {
            group.visible = !!visible;
        },

        /** Free the geometries (the materials are the caller's). */
        dispose() {
            group.removeFromParent();
            geometries.forEach((geometry) => geometry.dispose());
            geometries.length = 0;
        },
    };
};

/**
 * Create the torso that replaces the capsule body: same height and centre as the capsule of that
 * body shape (so the head, the arms and the name tag stay where they were), but shaped: shoulders
 * wider than the waist, a hint of chest and hips, and a flared hem as its bottom. The accent colour
 * makes a hem, a belt and a collar that sit on the surface (the capsule's own collar and belt are
 * not needed with it).
 *
 * Place its group like the body: at the body's centre, turned by the body's yaw.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} shape {radius, length} of the body shape (m), as BODIES.
 * @param {Object} materials {body, accent}: the caller's MeshStandardMaterial.
 * @returns {Object} {group, bottom (m below the centre), setMaterials(materials), setShape(shape), dispose()}
 */
export const createTorso = (THREE, shape, materials) => {
    const group = new THREE.Group();
    group.name = 'torso';
    let mats = Object.assign({}, materials);
    let made = [];
    const api = {group: group, bottom: 0};

    const build = (spec) => {
        made.forEach((thing) => {
            thing.removeFromParent();
            thing.geometry.dispose();
        });
        made = [];
        const radius = spec.radius;
        const half = spec.length / 2 + spec.radius;
        const points = TORSO.map(([r, y]) => new THREE.Vector2(r * radius, y * half));
        const body = new THREE.Mesh(new THREE.LatheGeometry(points, 28), mats.body);
        body.name = 'torsobody';
        body.scale.z = TORSO_DEPTH;
        group.add(body);
        made.push(body);
        Object.keys(TORSO_RINGS).forEach((name) => {
            const [y, r, tube] = TORSO_RINGS[name];
            const ring = new THREE.Mesh(new THREE.TorusGeometry(r * radius, tube, 8, 28), mats.accent);
            ring.name = 'torso' + name;
            ring.rotation.x = Math.PI / 2;
            ring.position.y = y * half;
            ring.scale.y = TORSO_DEPTH;
            group.add(ring);
            made.push(ring);
        });
        api.bottom = -TORSO[0][1] * half;
    };
    build(shape);

    api.setMaterials = (next) => {
        mats = Object.assign({}, mats, next || {});
        made.forEach((mesh) => {
            mesh.material = mesh.name === 'torsobody' ? mats.body : mats.accent;
        });
    };
    api.setShape = (next) => build(next);
    /**
     * The calm idle motion: breathing in the chest and a slow weight shift (the arms do the same
     * from bodyIdle(), given the same time). Call it each time the body is placed.
     *
     * @param {number} now Time (ms); NaN under reduced motion.
     */
    api.update = (now) => {
        const idle = bodyIdle(now);
        group.rotation.z = idle.tilt;
        group.scale.set(1 + idle.chest, 1, 1 + idle.chest);
    };
    api.dispose = () => {
        made.forEach((thing) => {
            thing.removeFromParent();
            thing.geometry.dispose();
        });
        made = [];
        group.removeFromParent();
    };
    return api;
};
