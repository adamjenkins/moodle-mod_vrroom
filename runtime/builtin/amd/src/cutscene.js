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
 * A house rule's cut scene (the rule's reset show 'cutscene'; plan 6.5): a few seconds told in fixed shots, then the
 * visitor lands on the rule's start point. One scene so far, 'airport-thrown-out': the airport's guards walk up and take
 * the visitor by the arms (seen from a camera in the hall), and outside the front doors (a second camera) the doors open,
 * the guards push the visitor out, the visitor falls and sits on the pavement, the guards go back in, the doors shut, and
 * the visitor gets up and says the rule's line.
 *
 * The room gives the places (its places: cameras [{name, position, look}], doors [{name, clip, nodes, duration}]),
 * the guards are the rule's enforcers the room has (characters.js script()), and the visitor is their own avatar,
 * borrowed from "See yourself" (selfview.js lend()); the poses are VR Avatar's act(): armhold, push, fall, standup. The
 * cameras never move during a shot. The scene can be skipped after its first second (Escape, a click or a tap); a skip
 * still lands. Not in a headset, and not where the room lacks a place: there the viewer shows the fade (can()).
 * Only this visitor sees it; others in a live room see the visitor land.
 *
 * @module     vrroomruntime_builtin/cutscene
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number} The scene can be skipped after this long (ms). */
export const SKIP_AFTER = 1000;

/** @var {number} Standing eye height above the feet (m), as the viewer's EYE. */
const EYE = 1.6;

/** @var {number} How far beside the visitor a guard holds their arm (m). */
const BESIDE = 0.5;

/**
 * The airport scene's beats (ms from the start).
 */
export const BEATS = Object.freeze({
    hold: 1800, outside: 2600, open: 2800, push: 4100, fall: 5000, back: 5300, shut: 6600, standup: 7900, line: 8600,
    end: 9600,
});

/** @var {Object} The scenes, by name: the places each needs. */
export const SCENES = Object.freeze({
    'airport-thrown-out': {cameras: ['hall_security', 'doors_outside'], doors: 1},
});

/**
 * Yaw (degrees) that faces from one floor point to another (forward is (−sin yaw, −cos yaw)).
 *
 * @param {number[]} from [x, y, z]
 * @param {number[]} to [x, y, z]
 * @returns {number}
 */
export const yawTowards = (from, to) => (Math.atan2(-(to[0] - from[0]), -(to[2] - from[2])) * 180 / Math.PI) || 0;

/**
 * A point between two (t 0..1, clamped).
 *
 * @param {number[]} a
 * @param {number[]} b
 * @param {number} t
 * @returns {number[]}
 */
export const lerp = (a, b, t) => {
    const k = Math.max(0, Math.min(1, t));
    return [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * k);
};

/**
 * One of a room's cameras by its name, or null.
 *
 * @param {Object|null} places The room's places.
 * @param {string} name The camera's name.
 * @returns {Object|null} {name, position, look}
 */
export const cameraOf = (places, name) => {
    const list = places && Array.isArray(places.cameras) ? places.cameras : [];
    const camera = list.find((c) => c && c.name === name);
    return camera && Array.isArray(camera.position) && Array.isArray(camera.look) ? camera : null;
};

/**
 * Whether a room's places can show a scene.
 *
 * @param {string} name The scene.
 * @param {Object|null} places The room's places.
 * @returns {boolean}
 */
export const placesFit = (name, places) => {
    const scene = Object.prototype.hasOwnProperty.call(SCENES, name) ? SCENES[name] : null;
    if (!scene || !places || typeof places !== 'object') {
        return false;
    }
    const doors = Array.isArray(places.doors) ? places.doors : [];
    return scene.cameras.every((c) => cameraOf(places, c) !== null) && doors.length >= scene.doors;
};

/**
 * Where the airport scene happens: the doorway, a point inside it and the landing outside, and which way is out.
 *
 * @param {number[]} doorway The doors' middle [x, y, z].
 * @param {number[]} landing The landing's feet [x, y, z] (outside the doors).
 * @returns {{inside: number[], doorway: number[], outside: number[], out: number[]}}
 */
export const doorwayPlan = (doorway, landing) => {
    let dx = landing[0] - doorway[0];
    let dz = landing[2] - doorway[2];
    const length = Math.hypot(dx, dz) || 1;
    dx /= length;
    dz /= length;
    const floor = landing[1];
    return {
        inside: [doorway[0] - dx * 1.2, floor, doorway[2] - dz * 1.2],
        doorway: [doorway[0], floor, doorway[2]],
        outside: [doorway[0] + dx * Math.min(2.2, length), floor, doorway[2] + dz * Math.min(2.2, length)],
        out: [dx, 0, dz],
    };
};

/**
 * Create the cut-scene player of a room view.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} env {camera (the visitor's, for its lens), canvas, places() (the room's places or null), isXr(),
 *     standing() ({position [x, y, z] feet, yaw degrees}), spawnAt(id) ([x, y, z] or null), nodeAt(name) ([x, y, z] in
 *     the world, or null), door(clip, how, seconds), lend() (Promise of the own avatar), giveBack(), characters
 *     {script(id, at, yaw), release(id), avatarOf(id), placeOf(id)}, say(text, at) (the line in a bubble by the visitor's
 *     head, their feet at at), hush() (closes a speech bubble still open), finish(land) (the end: land() behind a fade)}
 * @returns {Object} {can(rule), play(rule, landing) → Promise, playing(), camera(), update(nowms), skip(), dispose()}
 */
export const createCutScene = (THREE, env) => {
    const view = new THREE.PerspectiveCamera(env.camera.fov, env.camera.aspect, env.camera.near, env.camera.far);
    let run = null;

    const shot = (camera) => {
        view.position.set(camera.position[0], camera.position[1], camera.position[2]);
        view.aspect = env.camera.aspect;
        view.fov = env.camera.fov;
        view.updateProjectionMatrix();
        view.lookAt(camera.look[0], camera.look[1], camera.look[2]);
        view.updateMatrixWorld(true);
    };

    const poseSelf = (avatar, at, yaw) => {
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw * Math.PI / 180, 0, 'YXZ'));
        if (avatar.setGround) {
            avatar.setGround(at[1]);
        }
        avatar.setPose({h: [at[0], at[1] + EYE, at[2], q.x, q.y, q.z, q.w], l: null, r: null}, '3d');
    };

    const end = () => {
        if (!run || run.ending) {
            return;
        }
        const ending = run;
        ending.ending = true;
        env.canvas.removeEventListener('pointerdown', onSkip);
        window.removeEventListener('keydown', onKey, true);
        hush();
        env.finish(() => {
            env.door(ending.door.clip, 'rest', 0);
            ending.guards.forEach((g) => env.characters.release(g.id));
            env.giveBack();
            ending.land();
            run = null;
            ending.resolve();
        });
    };
    // A warning still open, or the line, closes: the scene is not drawn from the camera a bubble follows.
    const hush = () => {
        if (typeof env.hush === 'function') {
            env.hush();
        }
    };
    const skippable = () => run && !run.ending && Date.now() - run.start >= SKIP_AFTER;
    const onSkip = () => {
        if (skippable()) {
            end();
        }
    };
    const onKey = (e) => {
        if (run && e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            onSkip();
        }
    };

    /**
     * One frame of the airport scene.
     *
     * @param {number} t Milliseconds since it began.
     */
    const airport = (t) => {
        const r = run;
        const plan = r.plan;
        const intoyaw = yawTowards(plan.outside, plan.inside);
        if (t < BEATS.outside) {
            shot(r.cameras.hall);
            poseSelf(r.avatar, r.from, r.fromyaw);
            r.guards.forEach((g) => {
                const target = [r.from[0] + g.side * BESIDE * r.across[0], r.from[1], r.from[2] + g.side * BESIDE * r.across[2]];
                const at = lerp(g.home, target, t / BEATS.hold);
                env.characters.script(g.id, at, t < BEATS.hold ? yawTowards(g.home, target) : yawTowards(at, r.from));
                if (t >= BEATS.hold && !g.holding) {
                    g.holding = true;
                    g.avatar.act('armhold', {of: r.avatar, side: g.side > 0 ? 'right' : 'left'});
                }
            });
            return;
        }
        if (!r.outside) {
            r.outside = true;
            env.door(r.door.clip, 'close', 0);
        }
        shot(r.cameras.outside);
        if (t >= BEATS.open && !r.opened) {
            r.opened = true;
            env.door(r.door.clip, 'open', r.door.duration);
        }
        // Inside the doors, then pushed out: the visitor faces in and goes backwards.
        const pushed = (t - BEATS.push) / (BEATS.fall - BEATS.push);
        const self = lerp(plan.inside, plan.outside, pushed);
        poseSelf(r.avatar, self, intoyaw);
        if (t >= BEATS.push && !r.pushed) {
            r.pushed = true;
            r.guards.forEach((g) => g.avatar.act('push'));
        }
        if (t >= BEATS.fall && !r.fell) {
            r.fell = true;
            r.avatar.act('fall');
        }
        r.guards.forEach((g) => {
            const beside = (p) => [p[0] + g.side * BESIDE * plan.out[2], p[1], p[2] - g.side * BESIDE * plan.out[0]];
            const front = lerp(plan.inside, plan.doorway, pushed);
            if (t < BEATS.back) {
                env.characters.script(g.id, beside(front), yawTowards(plan.inside, plan.outside));
            } else {
                const back = lerp(beside(plan.doorway), beside(plan.inside), (t - BEATS.back) / (BEATS.shut - BEATS.back));
                env.characters.script(g.id, back, intoyaw);
            }
        });
        if (t >= BEATS.shut && !r.shut) {
            r.shut = true;
            env.door(r.door.clip, 'shut', r.door.duration);
        }
        if (t >= BEATS.standup && !r.stood) {
            r.stood = true;
            r.avatar.act('standup');
        }
        if (t >= BEATS.line && !r.said) {
            r.said = true;
            if (r.line) {
                env.say(r.line, plan.outside.slice());
            }
        }
        if (t >= BEATS.end) {
            end();
        }
    };

    return {
        /**
         * Whether a rule's cut scene can be shown here now.
         *
         * @param {Object} rule A rule of houserules.js rulesOf().
         * @returns {boolean}
         */
        can(rule) {
            const name = rule && rule.reset ? String(rule.reset.cutscene || '') : '';
            return !run && !env.isXr() && placesFit(name, env.places());
        },

        /**
         * Show a rule's cut scene, then land on the landing start point.
         *
         * @param {Object} rule The rule.
         * @param {string|null} landing The start point's id.
         * @param {Function} land Puts the visitor there (called behind the last fade).
         * @returns {Promise} done when the visitor has landed
         */
        play(rule, landing, land) {
            const places = env.places();
            const door = places.doors[0];
            const nodes = (Array.isArray(door.nodes) ? door.nodes : []).map((n) => env.nodeAt(n)).filter(Boolean);
            const landat = (landing && env.spawnAt(landing)) || null;
            if (!nodes.length || !landat) {
                return Promise.reject(new Error('cutscene: the room lacks its doors or the landing'));
            }
            const doorway = [0, 1, 2].map((i) => nodes.reduce((sum, p) => sum + p[i], 0) / nodes.length);
            const standing = env.standing();
            const from = standing.position.slice(0, 3);
            const fromyaw = Number(standing.yaw) || 0;
            const yaw = fromyaw * Math.PI / 180;
            const across = [Math.cos(yaw), 0, -Math.sin(yaw)];
            const guards = rule.enforcers.map((id) => ({id: id, avatar: env.characters.avatarOf(id)}))
                .filter((g) => g.avatar && typeof g.avatar.act === 'function').slice(0, 2)
                .map((g, i) => Object.assign(g, {side: i === 0 ? 1 : -1, home: null, holding: false}));
            hush();
            return env.lend().then((avatar) => new Promise((resolve) => {
                guards.forEach((g) => {
                    g.home = env.characters.placeOf(g.id) || from;
                });
                run = {rule: rule, avatar: avatar, guards: guards, from: from, fromyaw: fromyaw, across: across,
                    cameras: {hall: cameraOf(places, 'hall_security'), outside: cameraOf(places, 'doors_outside')},
                    door: {clip: String(door.clip), duration: Number(door.duration) || 1.2},
                    plan: doorwayPlan(doorway, landat), line: String(rule.reset.line || ''), land: land,
                    start: Date.now(), resolve: resolve, ending: false};
                env.canvas.addEventListener('pointerdown', onSkip);
                window.addEventListener('keydown', onKey, true);
            }));
        },

        /**
         * Whether a cut scene is showing (the room is drawn from camera(); the visitor's controls wait).
         *
         * @returns {boolean}
         */
        playing: () => !!run,

        /**
         * The camera to draw from while playing.
         *
         * @returns {Object}
         */
        camera: () => view,

        /**
         * Each frame while playing.
         *
         * @param {number} nowms Milliseconds (performance.now()).
         */
        update(nowms) {
            if (!run || run.ending) {
                if (run && run.avatar) {
                    run.avatar.update(nowms);
                }
                return;
            }
            const avatar = run.avatar;
            airport(Date.now() - run.start);
            avatar.update(nowms);
        },

        /** Skip to the end (it still lands), when it may be skipped. */
        skip: onSkip,

        /** Release everything. */
        dispose() {
            env.canvas.removeEventListener('pointerdown', onSkip);
            window.removeEventListener('keydown', onKey, true);
            if (run) {
                run.guards.forEach((g) => env.characters.release(g.id));
                env.giveBack();
                run = null;
            }
        },
    };
};
