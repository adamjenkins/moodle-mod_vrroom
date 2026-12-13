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

/** @var {number} How far beside the visitor a guard holds their arm (m), as the avatar's ACTIONS.heldwalk.beside. */
const BESIDE = 0.5;

/** @var {number} When a shove starts to move the one shoved (ms), as the avatar's ACTIONS.shove.contact. */
const CONTACT = 300;

/** @var {number} How far a stumble carries the visitor (m) and over how long (ms), as ACTIONS.stumble. */
const STUMBLE = Object.freeze({travel: 1.0, lurch: 850});

/** @var {number} How far the guards walk the visitor towards the doors in the hall at most (m). */
const HALL_WALK = 2.0;

/** @var {number[]} Where the walk out begins and ends, along the way out from the doorway (m: inside < 0 < outside). */
const WALK_OUT = Object.freeze([-2.4, 0.4]);

/** @var {number} How long the three stand still at the doors before the shove (ms). */
const HALT = 300;

/** @var {number} Where the guards go back to inside the doorway (m). */
const BACK_INSIDE = 1.4;

/**
 * The airport scene's beats (ms from the start): the guards take the visitor's arms (grab), walk them towards the
 * doors in the hall (hall), then outside through the opening doors to the shove; the visitor stumbles out and lands
 * sitting, facing away; the guards go back in (back, inside) and the doors shut; the visitor gets up and says the line.
 */
export const BEATS = Object.freeze({
    grab: 1500, hall: 3300, shove: 5300, back: 6300, inside: 7500, shut: 7600, standup: 9000, line: 9800, end: 11200,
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
 * The shortest turn from one yaw to another (degrees, -180..180).
 *
 * @param {number} from Degrees.
 * @param {number} to Degrees.
 * @returns {number}
 */
export const angleTo = (from, to) => ((((to - from) % 360) + 540) % 360) - 180;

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
 * Where a tracking camera may sit, from the middle of the people it shows: in front of them to one side (their faces
 * and the way they go), then side-on; far first, then nearer.
 *
 * @param {number[]} dir The way they go [x, 0, z] (a unit).
 * @returns {number[][]} offsets [x, y, z] in the order to try
 */
export const trackOffsets = (dir) => {
    const perp = [-dir[2], 0, dir[0]];
    const offsets = [];
    [[3.6, 1.5], [3.6, 2.3], [2.8, 1.5], [2.8, 2.3], [4.5, 2.3], [2.0, 1.6]].forEach(([distance, height]) =>
        [1, -1].forEach((side) => [[0.75, 0.65], [1, 0], [0.4, 0.9]].forEach(([across, ahead]) => {
            const v = [perp[0] * side * across + dir[0] * ahead, 0, perp[2] * side * across + dir[2] * ahead];
            const length = Math.hypot(v[0], v[2]) || 1;
            offsets.push([v[0] / length * distance, height, v[2] / length * distance]);
        })));
    return offsets;
};

/**
 * Where the shove is filmed from: high, out in front of the doors and to one side, so both guards beside the visitor,
 * their arms coming forwards and the lurch towards the camera all show (side-on, the three stand in a row and hide
 * one another).
 *
 * @param {number[]} dir The way they go [x, 0, z] (a unit).
 * @returns {number[][]} offsets [x, y, z] in the order to try
 */
export const shoveOffsets = (dir) => {
    const perp = [-dir[2], 0, dir[0]];
    const offsets = [];
    [[3.4, 2.4], [2.8, 2.2], [4.0, 2.6], [3.4, 1.8]].forEach(([distance, height]) => [1, -1].forEach((side) =>
        [[0.45, 0.9], [0.65, 0.75], [0.25, 1]].forEach(([across, ahead]) => {
            const v = [perp[0] * side * across + dir[0] * ahead, 0, perp[2] * side * across + dir[2] * ahead];
            const length = Math.hypot(v[0], v[2]) || 1;
            offsets.push([v[0] / length * distance, height, v[2] / length * distance]);
        })));
    return offsets;
};

/**
 * Create the cut-scene player of a room view.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} env {camera (the visitor's, for its lens), canvas, places() (the room's places or null), isXr(),
 *     standing() ({position [x, y, z] feet, yaw degrees}), spawnAt(id) ([x, y, z] or null), nodeAt(name) ([x, y, z] in
 *     the world, or null), door(clip, how, seconds), lend() (Promise of the own avatar), giveBack(), characters
 *     {script(id, at, yaw), release(id), avatarOf(id), placeOf(id)}, say(text, at) (the line in a bubble by the visitor's
 *     head, their feet at at), hush() (closes a speech bubble still open), finish(land) (the end: land() behind a fade),
 *     blocked(a, b) (optional: whether a wall or a fixed thing is between two points; without it the room's named
 *     cameras are used)}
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

    const middle = (points) => [0, 1, 2].map((i) => points.reduce((sum, p) => sum + p[i], 0) / points.length);
    const chest = (p) => [p[0], p[1] + 1.2, p[2]];
    const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
    // Whether someone stands in the way of the line from the eye to a person (seen from above, within a body's width).
    const hides = (eye, target, other) => {
        const dx = target[0] - eye[0];
        const dz = target[2] - eye[2];
        const length2 = dx * dx + dz * dz || 1;
        const u = ((other[0] - eye[0]) * dx + (other[2] - eye[2]) * dz) / length2;
        if (u <= 0 || u >= 1) {
            return false;
        }
        return Math.hypot(eye[0] + dx * u - other[0], eye[2] + dz * u - other[2]) < 0.4;
    };
    // How well a camera sees the people: each seen (chest and head clear) counts, the first (the visitor) twice, and
    // only if nobody else stands in front of them.
    const head = (p) => [p[0], p[1] + 1.6, p[2]];
    const seen = (eye, points) => points.reduce((score, p, i) => {
        // The visitor is seen whole: their waist too (a barrier post or a sign in front of them is in the way).
        const clear = !env.blocked(eye, chest(p)) && !env.blocked(eye, head(p))
            && (i > 0 || (!env.blocked(eye, [p[0], p[1] + 0.9, p[2]])
                && points.slice(1).every((other) => !hides(eye, p, other))));
        const worth = i === 0 ? 2 : 1;
        return score + (clear ? worth : 0);
    }, 0);
    const best = (points) => points.length + 1;

    /**
     * The shot for a stretch of the scene: a named camera that sees everyone at each moment given, or a tracking
     * offset from their middle that does, or the named camera anyway.
     *
     * @param {Object|null} named The room's camera for it {position, look}.
     * @param {number[][][]} moments The people's feet at a few moments.
     * @param {number[]} dir The way they go.
     * @param {boolean} namedfirst Try the named camera first.
     * @param {number[][]} offsets The tracking offsets to try (trackOffsets() by default).
     * @returns {Object} {named} or {offset}
     */
    const pickShot = (named, moments, dir, namedfirst, offsets = null) => {
        if (typeof env.blocked !== 'function') {
            return {named: named};
        }
        const total = moments.reduce((sum, people) => sum + best(people), 0);
        const namedscore = named ? moments.reduce((sum, people) => sum + seen(named.position, people), 0) : -1;
        if (namedfirst && namedscore === total) {
            return {named: named};
        }
        // The first that sees everyone at every moment, else the one that sees most.
        let pick = named ? {named: named, score: namedscore} : null;
        for (const offset of offsets || trackOffsets(dir)) {
            const score = moments.reduce((sum, people) => sum + seen(add(middle(people), offset), people), 0);
            if (!pick || score > pick.score) {
                pick = {offset: offset, score: score};
            }
            if (score === total) {
                break;
            }
        }
        return pick || {named: named};
    };

    const film = (pick, people) => {
        if (pick.named) {
            shot(pick.named);
            return;
        }
        const centre = middle(people);
        shot({position: add(centre, pick.offset), look: [centre[0], centre[1] + 1.0, centre[2]]});
    };

    // Beside someone walking along dir: side 1 is their right.
    const besideOf = (p, dir, side) => [p[0] - dir[2] * side * BESIDE, p[1], p[2] + dir[0] * side * BESIDE];
    const along = (plan, metres) => [plan.doorway[0] + plan.out[0] * metres, plan.doorway[1],
        plan.doorway[2] + plan.out[2] * metres];

    /**
     * The scene's fixed points and shots, worked out as it starts.
     *
     * @param {Object} r The run.
     */
    const stage = (r) => {
        const plan = r.plan;
        const todoor = [plan.doorway[0] - r.from[0], 0, plan.doorway[2] - r.from[2]];
        const far = Math.hypot(todoor[0], todoor[2]) || 1;
        const hdir = [todoor[0] / far, 0, todoor[2] / far];
        let walk = Math.max(0, Math.min(HALL_WALK, far - 3));
        const knee = (p) => [p[0], p[1] + 0.5, p[2]];
        const reach = (m) => [r.from[0] + hdir[0] * m, r.from[1], r.from[2] + hdir[2] * m];
        while (walk > 0.3 && typeof env.blocked === 'function' && env.blocked(knee(r.from), knee(reach(walk)))) {
            walk /= 2;
        }
        const hallend = reach(walk);
        const outstart = along(plan, WALK_OUT[0]);
        const outend = along(plan, WALK_OUT[1]);
        const landed = along(plan, WALK_OUT[1] + STUMBLE.travel);
        const trio = (p, dir) => [p, besideOf(p, dir, 1), besideOf(p, dir, -1)];
        r.hdir = hdir;
        r.hallend = hallend;
        r.outstart = outstart;
        r.outend = outend;
        // While the guards come up (half way), holding at the start, and at the end of the walk.
        const coming = [r.from].concat(r.guards.map((g) => lerp(g.home, besideOf(r.from, hdir, g.side), 0.5)));
        r.hallshot = pickShot(r.cameras.hall, [coming, trio(r.from, hdir), trio(lerp(r.from, hallend, 0.5), hdir),
            trio(hallend, hdir)], hdir, false);
        r.outshot = pickShot(r.cameras.outside, [trio(outend, plan.out), [landed]], plan.out, false);
        const lurched = along(plan, WALK_OUT[1] + STUMBLE.travel / 2);
        r.shoveshot = pickShot(null, [trio(outend, plan.out), [lurched].concat(trio(outend, plan.out).slice(1))],
            plan.out, false, shoveOffsets(plan.out));
    };

    const heldwalk = (r) => {
        if (r.held) {
            return;
        }
        r.held = true;
        const left = r.guards.find((g) => g.side < 0);
        const right = r.guards.find((g) => g.side > 0);
        r.avatar.act('heldwalk', {by: [left ? left.avatar : null, right ? right.avatar : null], backwards: false});
    };

    /**
     * A frame in the hall: the guards take the visitor's arms, then walk them towards the doors.
     *
     * @param {Object} r The run.
     * @param {number} t Milliseconds since it began.
     */
    const inHall = (r, t) => {
        const dir = r.hdir;
        const yaw = yawTowards([0, 0, 0], dir);
        const self = t < BEATS.grab ? r.from : lerp(r.from, r.hallend, (t - BEATS.grab) / (BEATS.hall - BEATS.grab));
        poseSelf(r.avatar, self, t < BEATS.grab ? r.fromyaw + angleTo(r.fromyaw, yaw) * Math.min(1, t / BEATS.grab)
            : yaw);
        const people = [self];
        r.guards.forEach((g) => {
            const target = besideOf(self, dir, g.side);
            const at = t < BEATS.grab ? lerp(g.home, target, t / BEATS.grab) : target;
            env.characters.script(g.id, at, t < BEATS.grab && Math.hypot(target[0] - at[0], target[2] - at[2]) > 0.05
                ? yawTowards(at, target) : yaw);
            people.push(at);
        });
        if (t >= BEATS.grab) {
            heldwalk(r);
        }
        // While the guards come up from their posts the shot keeps the visitor in the middle.
        film(r.hallshot, t < BEATS.grab ? [self] : people);
    };

    /**
     * Where the visitor is outside: walked out, then stumbling on from the shove, then where they sat.
     *
     * @param {Object} r The run.
     * @param {number} t Milliseconds since it began.
     * @returns {number[]} feet
     */
    const outsideAt = (r, t) => {
        const plan = r.plan;
        if (t >= BEATS.shove && !r.shoved) {
            r.shoved = true;
            r.guards.forEach((g) => g.avatar.act('shove', {target: r.avatar, side: g.side > 0 ? 'right' : 'left'}));
        }
        if (t >= BEATS.shove + CONTACT && !r.stumbled) {
            r.stumbled = true;
            r.stumbling = r.avatar.act('stumble') > 0;
        }
        if (!r.stumbled) {
            return lerp(r.outstart, r.outend, (t - BEATS.hall) / (BEATS.shove - HALT - BEATS.hall));
        }
        // Kept once they sit: standing up there travels no further.
        if (!r.stood) {
            r.travel = r.stumbling && typeof r.avatar.actTravel === 'function' ? r.avatar.actTravel()
                : STUMBLE.travel * Math.min(1, (t - BEATS.shove - CONTACT) / STUMBLE.lurch);
        }
        return [r.outend[0] + plan.out[0] * r.travel, r.outend[1], r.outend[2] + plan.out[2] * r.travel];
    };

    /**
     * One frame of the airport scene.
     *
     * @param {number} t Milliseconds since it began.
     */
    const airport = (t) => {
        const r = run;
        const plan = r.plan;
        if (!r.hallshot) {
            stage(r);
        }
        if (t < BEATS.hall) {
            inHall(r, t);
            return;
        }
        if (!r.outside) {
            r.outside = true;
            heldwalk(r);
            env.door(r.door.clip, 'close', 0);
            env.door(r.door.clip, 'open', r.door.duration);
        }
        const outyaw = yawTowards(plan.inside, plan.outside);
        const inyaw = yawTowards(plan.outside, plan.inside);
        // Out through the doors, held; the shove; the stumble out onto the forecourt, landing sitting, facing away.
        const self = outsideAt(r, t);
        poseSelf(r.avatar, self, outyaw);
        const people = [self];
        r.guards.forEach((g) => {
            const front = besideOf(t < BEATS.shove ? self : r.outend, plan.out, g.side);
            if (t < BEATS.back) {
                env.characters.script(g.id, front, outyaw);
                people.push(front);
            } else {
                const home = besideOf(along(plan, -BACK_INSIDE), plan.out, g.side);
                const at = lerp(besideOf(r.outend, plan.out, g.side), home, (t - BEATS.back) / (BEATS.inside - BEATS.back));
                env.characters.script(g.id, at, inyaw);
            }
        });
        // The shove from the side, from just before it lands until the guards turn back.
        const shoving = t >= BEATS.shove - HALT && t < BEATS.back && r.shoveshot && r.shoveshot.offset;
        if (shoving) {
            film(r.shoveshot, [r.outend].concat(r.guards.map((g) => besideOf(r.outend, plan.out, g.side))));
        } else {
            // Fixed where it was chosen (at the doors), not following them from inside the building.
            film(r.outshot, r.outshot.offset ? [r.outend] : people);
        }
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
                env.say(r.line, self.slice());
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
