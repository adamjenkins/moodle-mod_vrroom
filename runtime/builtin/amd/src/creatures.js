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
 * Creatures of a room (its manifest's 'creatures', and those a scene places itself) living on their own: cats, dogs,
 * parrots, small birds and hens. What each kind is like is in creatureways.js.
 *
 * Each creature is VR Avatar's live/creature-lazy.js or live/bird-lazy.js body (built in code, loaded only
 * for a room that has one), moved
 * by a small state machine:
 *
 * - rest: sits, lies, grooms or looks about for a random while (the creature's behaviour.rest, seconds);
 * - wander: picks a goal: a perch (1 in 5, when it has perches), the other floor (1 in 4, when behaviour.floors),
 *   home (when farther than HOME_FAR) or a random place RANGE metres away;
 * - walk: follows the path at its walk pace (a trot now and then), up and down stairs, then rests;
 * - jump: up to a perch at the end of a walk, or down from it to the floor below when it leaves; a bird flies.
 *
 * A dog runs from nobody: it stops, looks up and wags its tail at whoever comes near. A parrot keeps to its perches,
 * looks at whoever is near, and may say a word its author gave it. A small bird flies off when somebody comes close.
 *
 * Paths come from a second nav grid (nav.js) made for a cat: its body radius as the clearance, blocked only by
 * what is in the way at a cat's height (RAYS), so it goes under tables and chairs; on the room's uncut floor
 * (manifest 'floor', every level and stair) when there is one, else on the walk mesh. The grid is built in idle
 * time, once per room.
 *
 * Whoever wants less motion (env.reduced) sees the creatures at rest: alone in the room they stay where they are and
 * run from nobody; in a live room they go on for the others, and are shown to this visitor only where they rest.
 *
 * @module     vrroomruntime_builtin/creatures
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import Log from 'core/log';
import {isDecal} from 'vrroomruntime_builtin/util';
import {createNav} from 'vrroomruntime_builtin/nav';
import {createWalk} from 'vrroomruntime_builtin/environment';
import {STAND, STATES, waysOf} from 'vrroomruntime_builtin/creatureways';
import {createWord, STAYS} from 'vrroomruntime_builtin/creatureword';
import {createChaseWatch, chooseRefuge, creatureInstances, createStallWatch, dropReached, passStep, pathLeft, PASS}
    from 'vrroomruntime_builtin/creaturechase';

/** @var {number[]} Heights (m) above its floor where an obstacle stops a cat: over a stair riser, under a table. */
export const RAYS = [0.24, 0.32];
/** @var {number} Nearer than this (m) to another animal an author's animal does not start. */
const APART = 0.7;
/** @var {Object} Where an animal put off the floor looks for one: rings step (m) apart up to far (m), round places in each. */
const SETTLE = Object.freeze({step: 0.35, far: 7, round: 16});
/** @var {RegExp} The names of the materials nothing stands on. */
const WET = /(^|[-_ ])(water|liquid|sea|lagoon|lava)(?![a-z])/i;
/** @var {number} How far up (m) it is looked for the thing an animal may be inside of. */
const OVERHEAD = 4;
/** @var {number} How near (m) under an animal's feet a thing is that carries it. */
const CARRIES = 0.08;
/** @var {number} How far (m) to the side the wall of a thing an animal is in may be. */
const SIDES = 2.5;
/** @var {number} Farther than this (m) from home, it goes home. */
const HOME_FAR = 15;
/** @var {number} Highest step (m) between neighbouring nodes of the cat's grid. */
const STEP = 0.35;
/** @var {number} Farthest (m) a perch may be from the end of the path to it, across. */
const JUMP_ACROSS = 1.6;
/** @var {number} Highest (m) a perch may be above the floor it is jumped to from. */
const JUMP_UP = 1.6;
/** @var {number[]} Distances (m) round a perch's foot where a jump up may start. */
const FOOT_RINGS = [0.5, 0.8, 1.1, 1.4];
/** @var {number} Seconds a goal search may take before it rests again. */
const TRIES = 12;
/** @var {number} Seconds after a flight before a new chase counts. */
const CALM = 2;
/** @var {number} Grid step (m) of the places a creature may flee to on another floor. */
const SPOT_GRID = 1;
/** @var {number} Such a place has its floor this far (m) round it (no stair head or foot, no edge). */
const SPOT_CLEAR = 0.6;
/** @var {number} How far (m) over the room's highest and under its lowest place another browser may show an animal. */
const ABOVE = 4;
/** @var {number} Most new ways a fleeing creature tries after stalling, before it gives up and rests. */
const REPLANS = 3;
/** @var {number} A follower snaps to the driver's position beyond this (m). */
const FOLLOW_SNAP = 3;
/** @var {number} Seconds a follower takes to glide to the driver's position. */
const FOLLOW_LAG = 0.25;
/** @var {number} Side (m) of the squares a floor's places are spread over for refuges. */
const SPREAD = 3;
/** @var {number} Most refuge places tried per floor. */
const PER_FLOOR = 6;
/** @var {number} A dash past a cornering chaser goes this far (m) to its side. */
const DASH = 1.2;
/** @var {number} How long (s) a dog is pleased to see somebody. */
const PLEASED = 5;
/** @var {number} A way round this many times longer than the straight line has a wall in it: nothing flies there. */
const ROUND = 1.5;
/** @var {number} How often a parrot with words says one when somebody comes near, or while it sits (0 to 1). */
const TALKS = 0.4;
/**
 * @var {number[]} What is sent for an animal that talks, by which of its (up to three) words it says: "talk", and two
 * numbers from the end of those a relay passes on (0 to 31), clear of STATES, which grows from the front.
 */
const TALKING = Object.freeze([STATES.indexOf('talk'), 30, 31]);
/** @var {number} Its word is shown to a visitor this near (m). */
const HEARD = 6;

/**
 * A random number generator from a seed (Park and Miller's minimal standard).
 *
 * @param {string} seed Text.
 * @returns {Function} () → [0, 1)
 */
const random = (seed) => {
    let a = 1;
    for (let i = 0; i < seed.length; i++) {
        a = (a * 31 + seed.charCodeAt(i)) % 2147483646;
    }
    a = a + 1;
    return () => {
        a = (a * 16807) % 2147483647;
        return (a - 1) / 2147483646;
    };
};

// Whether a mesh is a decal (util isDecal()), kept here for those that took it from here.
export {isDecal};

/**
 * Shuffle a list in place (Fisher-Yates).
 *
 * @param {Array} list The list.
 * @param {Function} rnd () → [0, 1)
 * @returns {Array} the list
 */
const shuffle = (list, rnd) => {
    for (let i = list.length - 1; i > 0; i--) {
        const j = Math.floor(rnd() * (i + 1));
        [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
};

/**
 * The yaw (Object3D.rotation.y; 0 faces -Z) of a direction on the floor.
 *
 * @param {number} dx X.
 * @param {number} dz Z.
 * @returns {number}
 */
export const yawOf = (dx, dz) => Math.atan2(-dx, -dz);

/**
 * A parrot's stand: a foot, a pole and a bar across, its top at STAND.
 *
 * @param {Object} THREE three.js namespace.
 * @param {number[]} at Its place on the floor.
 * @returns {Object} {object, dispose()}
 */
const createStand = (THREE, at) => {
    const wood = new THREE.MeshStandardMaterial({color: '#7a5230', roughness: 0.8});
    const group = new THREE.Group();
    group.name = 'creature-stand';
    const foot = new THREE.CylinderGeometry(0.17, 0.2, 0.03, 20);
    const pole = new THREE.CylinderGeometry(0.016, 0.02, STAND - 0.03, 10);
    const bar = new THREE.CylinderGeometry(0.0125, 0.0125, 0.46, 10);
    bar.rotateZ(Math.PI / 2);
    [[foot, 0.015], [pole, 0.03 + (STAND - 0.045) / 2], [bar, STAND - 0.0125]].forEach(([geometry, y]) => {
        const mesh = new THREE.Mesh(geometry, wood);
        mesh.position.y = y;
        mesh.raycast = () => undefined;
        group.add(mesh);
    });
    group.position.set(at[0], at[1], at[2]);
    return {object: group, dispose: () => {
        group.removeFromParent();
        [foot, pole, bar, wood].forEach((x) => x.dispose());
    }};
};

/**
 * Create the creatures of the rooms.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} env {loader (GLTFLoader), obstacles() (meshes), loadModel(bird) → Promise of live/creature-lazy, or of
 *     live/bird-lazy for a bird, people() →
 *     [{id, pos: [x, y, z] feet}] (the visitor and the others in the room), drives() → whether this browser drives
 *     the room's creatures (live: the lowest peer id in the room; alone: always), publish(actors or null) (what the
 *     driver sends), reduced() → whether the visitor wants less motion (optional)}
 * @returns {Object} {setRoom(root, doc, handle), update(dt, nowms), list(), goTo(name, point), dispose()}
 */
export const createCreatures = (THREE, env) => {
    let room = null;
    let creatures = [];
    let nav = null;
    let floor = null;
    let token = 0;
    // Driving (this browser runs the behaviour) or following (another browser's actor state is shown).
    let driving = true;
    // Milliseconds spent in update(), over the last frames (the measurement of how heavy the cats are).
    const cost = {frames: 0, ms: 0};

    const clearRoom = () => {
        token++;
        creatures.forEach((c) => {
            hush(c);
            c.stands.forEach((stand) => stand.dispose());
            if (c.body) {
                if (c.body.group.parent) {
                    c.body.group.parent.remove(c.body.group);
                }
                c.body.dispose();
            }
        });
        creatures = [];
        if (typeof env.publish === 'function') {
            env.publish(null);
        }
        if (nav) {
            nav.dispose();
            nav = null;
        }
        if (floor && floor.dispose) {
            floor.dispose();
        }
        floor = null;
        room = null;
    };

    /**
     * Whether the visitor wants less motion.
     *
     * @returns {boolean}
     */
    const lessMotion = () => typeof env.reduced === 'function' && !!env.reduced();

    /**
     * The floor under a point, near a height.
     *
     * @param {number} x X.
     * @param {number} z Z.
     * @param {number} y Near this height.
     * @returns {number|null}
     */
    const floorAt = (x, z, y) => (floor ? floor.heightAt(x, z, y, 1.5) : 0);

    /**
     * Put a creature's body where it is; a bird off the floor holds on to its perch.
     *
     * @param {Object} c The creature.
     */
    const place = (c) => c.body.setPose({position: c.position.slice(), yaw: c.yaw,
        perch: c.ways.flies && !onLevel(c.position[1])});

    /**
     * Take a creature's word away.
     *
     * @param {Object} c The creature.
     */
    const hush = (c) => {
        if (c.word) {
            c.word.dispose();
            c.word = null;
        }
    };

    /**
     * Show the word a creature is saying over it, to a visitor who is near.
     *
     * @param {Object} c The creature.
     */
    const showWord = (c) => {
        const words = c.def.says || [];
        const me = typeof env.people === 'function' ? env.people()[0] : null;
        const at = c.body.status().position || c.position;
        if (!words.length || !room || !me || Math.hypot(me.pos[0] - at[0], me.pos[2] - at[2]) > HEARD) {
            return;
        }
        hush(c);
        const text = String(words[c.saying % words.length]);
        c.word = Object.assign(createWord(THREE, text), {text: text});
        c.worduntil = c.clock + STAYS;
        c.word.object.position.set(at[0], at[1] + 0.5, at[2]);
        room.root.add(c.word.object);
    };

    /**
     * Say a word (a parrot whose author gave it some).
     *
     * @param {Object} c The creature.
     * @param {number[]} [target] Whom it looks at.
     */
    const talk = (c, target) => {
        c.body.setState('talk', target ? {target: target} : {});
        c.talkuntil = c.clock + STAYS;
        // The next of its words, near or not: in a live room others may be near.
        c.saying = c.said++ % Math.max(1, (c.def.says || []).length);
        showWord(c);
    };

    /**
     * Rest: a posture for a while.
     *
     * @param {Object} c The creature.
     * @param {number} [seconds] How long (default: from its behaviour).
     */
    const rest = (c, seconds) => {
        // An author's animal is settled first.
        if (!c.perch && !c.stays && (c.settled || !c.def.own) && offFloor(c)) {
            return;
        }
        const [least, most] = c.def.behaviour.rest || [8, 40];
        c.mode = 'rest';
        c.path = null;
        c.until = c.clock + (Number.isFinite(seconds) ? seconds : least + c.rnd() * (most - least));
        if ((c.def.says || []).length && c.rnd() < TALKS) {
            talk(c);
            return;
        }
        const posture = c.ways.rests[Math.floor(c.rnd() * c.ways.rests.length)];
        c.body.setState(posture, posture === 'look' ? {posture: c.rnd() < 0.5 ? 'sit' : 'stand'} : {});
    };

    /**
     * Jump to a point, then go on.
     *
     * @param {Object} c The creature.
     * @param {number[]} target Where it lands.
     * @param {Function} then Called when it has landed.
     */
    const jump = (c, target, then) => {
        c.mode = 'jump';
        c.path = null;
        c.body.setState(c.ways.flies ? 'fly' : 'jump', {target: target.slice(), perch: !onLevel(target[1]), onend: () => {
            c.position = target.slice();
            place(c);
            then();
        }});
    };

    /**
     * Follow a path; then(c) at its end.
     *
     * @param {Object} c The creature.
     * @param {number[][]} points The path.
     * @param {Function} then Called at its end.
     * @param {boolean} [run] Running away (run speed, ears flat).
     */
    const walk = (c, points, then, run = false) => {
        c.mode = 'walk';
        c.goal = null;
        c.stall.reset();
        c.path = points.slice(1);
        c.then = then;
        c.fleeing = run;
        if (run) {
            c.speed = c.def.behaviour.run || 3.5;
            c.body.setState('run', {flee: true});
        } else {
            c.speed = c.rnd() < c.ways.trots ? (c.def.behaviour.trot || 1.2) : (c.def.behaviour.walk || 0.5);
            c.body.setState('move', {});
        }
    };

    /**
     * Whether a height is one of the room's floors (not part way up a stair).
     *
     * @param {number} y Height.
     * @returns {boolean}
     */
    const onLevel = (y) => room.levels.some((l) => Math.abs(l - y) < 0.12);

    /**
     * The flat ground an author put an animal on is a floor of the room too, though the room does not name it (a yard lower
     * than the house): else the animal would go indoors, to the nearest floor it knows, and never come back.
     *
     * @param {Object[]} defs The room's creatures.
     */
    const addGrounds = (defs) => {
        defs.filter((def) => def.own && !(def.perches || []).length).forEach(({home}) => {
            const y = floorAt(home[0], home[2], home[1]);
            const flat = y !== null && [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dz]) => {
                const beside = floorAt(home[0] + dx * SPOT_CLEAR / 2, home[2] + dz * SPOT_CLEAR / 2, y);
                return beside === null || Math.abs(beside - y) < 0.05;
            });
            if (flat && !onLevel(y)) {
                room.levels.push(y);
            }
        });
    };

    /**
     * Whether a creature may stand at a point: free floor, and no other animal (or its stand) within APART.
     *
     * @param {Object} c The creature.
     * @param {number[]} p [x, y, z]
     * @returns {boolean}
     */
    const standsAt = (c, p) => nav.freeAt(p) && !creatures.some((o) => o !== c && (o.perch || o.def.index < c.def.index)
        && Math.hypot(o.position[0] - p[0], o.position[2] - p[2]) < APART);

    /**
     * What a vertical line meets, nearest first (no decals); a surface once, though the line may run along two triangles' seam.
     *
     * @param {number[]} p [x, y, z] Where it starts.
     * @param {number} far How far (m); below zero: downwards.
     * @returns {Object[]} three.js's intersections
     */
    const meets = (p, far) => new THREE.Raycaster(new THREE.Vector3(...p), new THREE.Vector3(0, Math.sign(far), 0), 0,
        Math.abs(far))
        .intersectObjects(env.obstacles().filter((mesh) => !isDecal(mesh)), false)
        .filter((hit, i, all) => !all.slice(0, i).some((o) => o.object === hit.object && hit.distance - o.distance < 0.001));

    /**
     * Whether what a point meets first to one side is the inner side of a thing it is in (a cupboard's wall), not the
     * outside of another one.
     *
     * @param {THREE.Vector3} from The point.
     * @param {number[]} way [x, z] A level direction, of length 1.
     * @returns {boolean}
     */
    const walled = (from, [x, z]) => {
        const way = new THREE.Vector3(x, 0, z);
        const things = env.obstacles().filter((mesh) => !isDecal(mesh));
        // Only a face's front is met: a wall's outside from beyond it, another thing's side from here.
        const out = new THREE.Raycaster(from.clone().addScaledVector(way, SIDES), way.clone().negate(), 0, SIDES)
            .intersectObjects(things, false).pop();
        const [next] = new THREE.Raycaster(from, way, 0, SIDES).intersectObjects(things, false);
        return !!out && (!next || SIDES - out.distance < next.distance - 0.001);
    };

    /**
     * Whether a point is inside a thing (a closed cupboard): more tops over it than undersides, and walls all round (a lamp's
     * shade over a table is a top without an underside too).
     *
     * @param {number[]} p [x, y, z]
     * @returns {boolean}
     */
    const inside = ([x, y, z]) => {
        const above = OVERHEAD - CARRIES;
        const from = [x, y + CARRIES, z];
        return meets([x, y + OVERHEAD, z], -above).length > meets(from, above).length &&
            [[1, 0], [0, 1], [-1, 0], [0, -1]].every((way) => walled(new THREE.Vector3(...from), way));
    };

    /**
     * Whether something solid that is no floor (a table, a wall's top) carries an animal at a point: right under it, and
     * not water.
     *
     * @param {number[]} p [x, y, z]
     * @returns {boolean}
     */
    const carried = (p) => {
        const [under] = meets([p[0], p[1] + CARRIES, p[2]], -CARRIES * 2);
        return !!under && !WET.test((under.object.material && under.object.material.name) || '') && !inside(p);
    };

    /**
     * An author's animal put where it cannot stand (in a fountain, in a table, in another animal or its stand) starts
     * from the nearest place where it can, and calls that its home: from the first one it had no way to anywhere. One put
     * on something solid, a cat on a table, stays there. Once.
     *
     * @param {Object} c The creature.
     */
    const settle = (c) => {
        c.settled = true;
        const home = c.position;
        if (!c.def.own || c.perch || standsAt(c, home)) {
            return;
        }
        c.stays = !onLevel(home[1]) && carried(home);
        if (c.stays) {
            return;
        }
        const count = Math.round(SETTLE.far / SETTLE.step) * SETTLE.round;
        for (let i = SETTLE.round; i < count; i++) {
            const r = Math.floor(i / SETTLE.round) * SETTLE.step;
            const a = i / SETTLE.round * Math.PI * 2;
            const x = home[0] + Math.sin(a) * r;
            const z = home[2] + Math.cos(a) * r;
            const y = floorAt(x, z, home[1]);
            if (y !== null && onLevel(y) && standsAt(c, [x, y, z]) && !inside([x, y, z])) {
                c.position = [x, y, z];
                c.def.home = c.position.slice();
                place(c);
                return;
            }
        }
    };

    /**
     * The floor point below a perch to jump from: the level just under it.
     *
     * @param {number[]} perch The perch.
     * @returns {number[]|null}
     */
    const perchFoot = (perch) => {
        // The surface right under it, or (a sill against the wall, past the floor's edge) the level below it: the
        // path's end snaps to the nearest free place there.
        let y = floor ? floor.heightBelow(perch[0], perch[2], perch[1] - 0.2) : 0;
        if (y === null && room) {
            const below = room.levels.filter((h) => h <= perch[1] - 0.2);
            y = below.length ? Math.max(...below) : null;
        }
        return y === null || perch[1] - y > JUMP_UP ? null : [perch[0], y, perch[2]];
    };

    /**
     * Leave a perch: jump down to where it jumped up from; then next(c) (default: wander).
     *
     * @param {Object} c The creature.
     * @param {Function} [next] What next.
     */
    const leavePerch = (c, next) => {
        c.perch = null;
        c.goal = null;
        jump(c, c.landed, () => (next ? next(c) : wander(c)));
    };

    /**
     * A path to somewhere the creature can jump up from: the point itself, or the nearest of the places round it
     * (rings of FOOT_RINGS m, 8 ways) that a path really reaches. The grid's own snap may pick a free pocket nobody
     * can get to (under a counter's kick board), so each is checked by its path's end.
     *
     * @param {number[]} from From.
     * @param {number[]} foot The floor point under the perch.
     * @returns {Object|null} findPath's result
     */
    const pathNear = (from, foot) => {
        const tries = [foot];
        FOOT_RINGS.forEach((r) => {
            for (let k = 0; k < 8; k++) {
                const a = k * Math.PI / 4;
                tries.push([foot[0] + Math.sin(a) * r, foot[1], foot[2] + Math.cos(a) * r]);
            }
        });
        for (const to of tries) {
            const path = nav.findPath(from, to);
            const end = path && path.points.length ? path.points[path.points.length - 1] : null;
            if (end && Math.hypot(end[0] - to[0], end[2] - to[2]) < 0.3
                    && Math.hypot(end[0] - foot[0], end[2] - foot[2]) <= JUMP_ACROSS && Math.abs(end[1] - foot[1]) < 0.3) {
                return path;
            }
        }
        return null;
    };

    /**
     * Go up to a perch at the end of a walk: to the floor spot the room gives for it (from), else to the nearest
     * reachable place round the point under it.
     *
     * @param {Object} c The creature.
     * @param {Object} place The perch {at, from (or null)}.
     * @param {boolean} [run] Running away to it.
     * @returns {boolean} whether it set off
     */
    const toPerch = (c, place, run = false) => {
        const path = perchPath(c, place);
        if (!path || taken(c, place.at)) {
            return false;
        }
        climb(c, place, path, run);
        return true;
    };

    /**
     * A path to where a perch is jumped up to from, or null.
     *
     * @param {Object} c The creature.
     * @param {Object} place The perch {at, from (or null)}.
     * @returns {Object|null} findPath's result
     */
    const perchPath = (c, place) => {
        const perch = place.at;
        let path = null;
        if (place.from) {
            path = nav.findPath(c.position, place.from);
            const end = path && path.points.length ? path.points[path.points.length - 1] : null;
            if (!end || Math.hypot(end[0] - place.from[0], end[2] - place.from[2]) > 0.3) {
                path = null;
            }
        } else {
            const foot = perchFoot(perch);
            path = foot ? pathNear(c.position, foot) : null;
        }
        return path;
    };

    /**
     * Walk a path to a perch's jump-off spot, then jump up and rest there.
     *
     * @param {Object} c The creature.
     * @param {Object} place The perch {at, from}.
     * @param {Object} path perchPath().
     * @param {boolean} run Running away to it.
     */
    const climb = (c, place, path, run) => {
        const perch = place.at;
        walk(c, path.points, () => {
            c.landed = c.position.slice();
            c.yaw = yawOf(perch[0] - c.position[0], perch[2] - c.position[2]);
            jump(c, perch, () => {
                c.perch = perch;
                rest(c, run ? 6 + c.rnd() * 8 : undefined);
            });
        }, run);
        c.goal = perch;
    };

    /**
     * Whether another creature sits on a perch or is on its way there.
     *
     * @param {Object} c The creature asking.
     * @param {number[]} at The perch.
     * @returns {boolean}
     */
    const taken = (c, at) => creatures.some((o) => o !== c && ((o.perch && o.perch === at) || o.goal === at));

    /**
     * Go to a point (on its floor).
     *
     * @param {Object} c The creature.
     * @param {number[]} point The point.
     * @returns {boolean} whether it set off
     */
    const toPoint = (c, point) => {
        // Only a path that really ends there, on a floor (a goal by a stair foot can snap onto a tread).
        const found = reach(c, point);
        if (!found) {
            return false;
        }
        walk(c, found.points, () => rest(c));
        return true;
    };

    /**
     * A random goal on a floor.
     *
     * @param {Object} c The creature.
     * @param {number} nearY The floor's height.
     * @returns {boolean} whether it set off
     */
    const randomGoal = (c, nearY) => {
        const b = room.bounds;
        for (let i = 0; i < TRIES; i++) {
            const angle = c.rnd() * Math.PI * 2;
            const distance = c.ways.range[0] + c.rnd() * (c.ways.range[1] - c.ways.range[0]);
            const x = c.position[0] + Math.sin(angle) * distance;
            const z = c.position[2] + Math.cos(angle) * distance;
            if (b && (x < b.min[0] || x > b.max[0] || z < b.min[2] || z > b.max[2])) {
                continue;
            }
            const y = floorAt(x, z, nearY);
            // Never a goal on a stair.
            if (y !== null && onLevel(y) && toPoint(c, [x, y, z])) {
                return true;
            }
        }
        return false;
    };

    /**
     * Whether nothing but air is between a flier and a place: a perch (its author put it in the same room), or a point
     * the way on foot to which is no long way round.
     *
     * @param {Object} c The creature.
     * @param {number[]} to The point on a floor.
     * @returns {boolean}
     */
    const openTo = (c, to) => {
        const from = c.perch ? c.landed : c.position;
        const path = from ? nav.findPath(from, to) : null;
        return !!path && path.points.length > 1 && path.length <= ROUND * Math.hypot(to[0] - from[0], to[2] - from[2]) + 0.3;
    };

    /**
     * Fly to a perch, or down to a floor point, and rest there.
     *
     * @param {Object} c The creature.
     * @param {Object|null} place The perch {at, from}, or null.
     * @param {number[]} [point] The floor point.
     */
    const flyTo = (c, place, point) => {
        const to = place ? place.at : point;
        const foot = place ? place.from || perchFoot(place.at) : null;
        const landed = foot || c.landed || c.position.slice();
        c.perch = null;
        c.goal = place ? place.at : null;
        c.yaw = yawOf(to[0] - c.position[0], to[2] - c.position[2]);
        jump(c, to, () => {
            c.goal = null;
            c.perch = place ? place.at : null;
            c.landed = place ? landed : null;
            rest(c);
        });
    };

    /**
     * A flier's next place: another perch, or (a small bird) down to the floor under it. Away from somebody: the perch
     * farthest from them, else a floor point well away.
     *
     * @param {Object} c The creature.
     * @param {number[]} [from] Whom it flies from.
     * @returns {boolean} whether it set off
     */
    const flutter = (c, from) => {
        const away = (p) => (from ? Math.hypot(p[0] - from[0], p[2] - from[2]) : 0);
        const free = (c.def.perches || []).filter((pl) => pl.at !== c.perch && !taken(c, pl.at)
            && Math.hypot(pl.at[0] - c.position[0], pl.at[2] - c.position[2]) > 0.3 && (!from || away(pl.at) > away(c.position)));
        if (free.length && (from || c.rnd() < c.ways.perches)) {
            flyTo(c, from ? free.sort((a, b) => away(b.at) - away(a.at))[0] : free[Math.floor(c.rnd() * free.length)]);
            return true;
        }
        if (from) {
            const spot = shuffle(levelSpots(nearestLevel(c.position[1])).slice(), c.rnd)
                .slice(0, TRIES).find((p) => away(p) > 3 && openTo(c, p));
            if (spot) {
                flyTo(c, null, spot);
            }
            return !!spot;
        }
        // Down from its perch now and then, if it is a bird of the floor too (one that always goes to perches stays up).
        if (c.perch && c.landed && c.ways.perches < 1) {
            flyTo(c, null, c.landed);
            return true;
        }
        return false;
    };

    /**
     * The room's floor nearest a height.
     *
     * @param {number} y Height.
     * @returns {number}
     */
    const nearestLevel = (y) => room.levels.reduce((best, l) => (Math.abs(l - y) < Math.abs(best - y) ? l : best), room.levels[0]);

    /**
     * Off to another floor now and then, if it is one that goes there.
     *
     * @param {Object} c The creature.
     * @returns {boolean} Whether it set off.
     */
    const otherFloor = (c) => {
        if (!c.def.behaviour.floors || room.levels.length < 2 || c.rnd() >= 0.25) {
            return false;
        }
        const others = room.levels.filter((y) => Math.abs(y - c.position[1]) > 1);
        return others.length > 0 && randomGoal(c, others[Math.floor(c.rnd() * others.length)]);
    };

    /**
     * Wander: pick the next goal.
     *
     * @param {Object} c The creature.
     */
    const wander = (c) => {
        if (c.ways.flies && flutter(c)) {
            return;
        }
        if (c.stays) {
            rest(c);
            return;
        }
        if (c.perch) {
            (c.ways.flies ? rest : leavePerch)(c);
            return;
        }
        const home = c.def.home;
        const perches = c.def.perches || [];
        let gone = false;
        if (Math.hypot(home[0] - c.position[0], home[2] - c.position[2]) > HOME_FAR) {
            gone = toPoint(c, home);
        }
        if (!gone && !c.ways.flies && perches.length && c.rnd() < c.ways.perches) {
            gone = toPerch(c, perches[Math.floor(c.rnd() * perches.length)]);
        }
        gone = gone || otherFloor(c);
        if (!gone) {
            gone = randomGoal(c, c.position[1]);
        }
        // A path that fails twice running: home.
        c.fails = gone ? 0 : c.fails + 1;
        if (!gone && c.fails >= 2) {
            c.fails = 0;
            gone = toPoint(c, home);
        }
        if (!gone) {
            rest(c, 3);
        }
    };

    /**
     * A reachable place round a point on a floor: a path and its end, or null.
     *
     * @param {Object} c The creature.
     * @param {number[]} to The place.
     * @returns {Object|null} {end, points, length}
     */
    const reach = (c, to) => {
        const path = nav.findPath(c.position, to);
        const end = path && path.points.length > 1 ? path.points[path.points.length - 1] : null;
        if (!end || Math.hypot(end[0] - to[0], end[2] - to[2]) > 0.5 || !onLevel(end[1])) {
            return null;
        }
        return {end: end, points: path.points, length: path.length};
    };

    /**
     * A creature about to stop part way up a stair goes to the nearest place on the nearest floor instead (whoever is
     * near): true when it set off.
     *
     * @param {Object} c The creature.
     * @returns {boolean}
     */
    const offFloor = (c) => {
        if (!room || !nav || !nav.isReady() || onLevel(c.position[1])) {
            return false;
        }
        const nearest = room.levels.slice().sort((p, q) => Math.abs(p - c.position[1]) - Math.abs(q - c.position[1]));
        for (const y of nearest) {
            const spots = levelSpots(y).slice().sort((p, q) => Math.hypot(p[0] - c.position[0], p[2] - c.position[2])
                - Math.hypot(q[0] - c.position[0], q[2] - c.position[2]));
            for (const spot of spots.slice(0, 20)) {
                const found = reach(c, spot);
                if (found) {
                    walk(c, found.points, (x) => rest(x));
                    return true;
                }
            }
        }
        return false;
    };

    /**
     * Places on a floor well clear of its edges and stairs: a grid over the room (SPOT_GRID m) of points on that floor
     * whose neighbours SPOT_CLEAR m away are on it too. Made once per room and floor.
     *
     * @param {number} levelY The floor's height.
     * @returns {number[][]}
     */
    const levelSpots = (levelY) => {
        const key = String(levelY);
        if (room.spots[key]) {
            return room.spots[key];
        }
        const spots = [];
        const b = room.bounds;
        if (b) {
            const on = (x, z) => {
                const y = floorAt(x, z, levelY);
                return y !== null && Math.abs(y - levelY) < 0.05;
            };
            for (let x = b.min[0] + 0.5; x < b.max[0]; x += SPOT_GRID) {
                for (let z = b.min[2] + 0.5; z < b.max[2]; z += SPOT_GRID) {
                    if (on(x, z) && on(x + SPOT_CLEAR, z) && on(x - SPOT_CLEAR, z) && on(x, z + SPOT_CLEAR)
                            && on(x, z - SPOT_CLEAR)) {
                        spots.push([x, levelY, z]);
                    }
                }
            }
        }
        room.spots[key] = spots;
        return spots;
    };

    /**
     * The places a chased creature may run to, spread over the house: on each floor a few spots far apart (the
     * floor's places bucketed into SPREAD m squares, one from each, the garden included), and each free perch. Only
     * places a path really reaches count.
     *
     * @param {Object} c The creature.
     * @returns {Object[]} [{end, points, length, perch?}]
     */
    const refuges = (c) => {
        const found = [];
        const levels = c.def.behaviour.floors ? room.levels : room.levels.filter((y) => Math.abs(y - c.position[1]) < 1);
        levels.forEach((y) => {
            const buckets = new Map();
            levelSpots(y).forEach((p) => {
                if (Math.hypot(p[0] - c.position[0], p[2] - c.position[2]) < 2.5) {
                    return;
                }
                const key = Math.floor(p[0] / SPREAD) + ',' + Math.floor(p[2] / SPREAD);
                const list = buckets.get(key) || [];
                list.push(p);
                buckets.set(key, list);
            });
            const picks = Array.from(buckets.values()).map((list) => list[Math.floor(c.rnd() * list.length)]);
            shuffle(picks, c.rnd).slice(0, PER_FLOOR).forEach((spot) => {
                const way = reach(c, spot);
                if (way) {
                    found.push(way);
                }
            });
        });
        (c.ways.flies || !c.ways.perches ? [] : c.def.perches || []).forEach((place) => {
            if (taken(c, place.at)) {
                return;
            }
            const path = perchPath(c, place);
            if (path && path.points.length > 1) {
                found.push({end: path.points[path.points.length - 1], points: path.points, length: path.length,
                    perch: place});
            }
        });
        return found;
    };

    /**
     * Run from a chaser (the owner's rule): to one of the refuges, chosen at random after dropping the nearest
     * (chooseRefuge); cornered, slip past the chaser DASH m to whichever side a path reaches.
     *
     * @param {Object} c The creature.
     * @param {number[]} chaser The chaser's feet.
     */
    const flee = (c, chaser) => {
        const calm = (x) => {
            x.calmuntil = x.clock + CALM;
            rest(x, 4 + x.rnd() * 6);
        };
        if (c.perch) {
            c.perch = null;
        }
        c.chaser = chaser.slice();
        // Not where another fleeing creature is running, nor (after a stall) where this one could not get to.
        const taken = creatures.filter((o) => o !== c && o.fleeing && o.goalend).map((o) => o.goalend)
            .concat(c.avoid || []);
        const refuge = chooseRefuge(refuges(c), chaser, c.rnd, taken);
        if (refuge && refuge.perch) {
            climb(c, refuge.perch, refuge, true);
            c.lastrefuge = 'perch';
            c.goalend = refuge.end.slice();
            return;
        }
        if (refuge) {
            c.lastrefuge = Math.abs(refuge.end[1] - c.position[1]) > 1 ? 'other floor' : 'same floor';
            walk(c, refuge.points, calm, true);
            c.goalend = refuge.end.slice();
            return;
        }
        // Cornered: slip past, DASH m to whichever side of the chaser a path reaches, one quick run.
        const dx = chaser[0] - c.position[0];
        const dz = chaser[2] - c.position[2];
        const d = Math.hypot(dx, dz) || 1;
        for (const side of [1, -1]) {
            const to = [chaser[0] + (dx / d) * (PASS + DASH) - side * (dz / d) * DASH, c.position[1],
                chaser[2] + (dz / d) * (PASS + DASH) + side * (dx / d) * DASH];
            const way = reach(c, to);
            if (way) {
                c.lastrefuge = 'past';
                walk(c, way.points, calm, true);
                c.goalend = to;
                return;
            }
        }
        c.lastrefuge = 'none';
        calm(c);
    };

    /**
     * The state the driver sends: per creature [key, x, y, z, yaw (degrees), state code].
     *
     * @returns {Array}
     */
    const actorState = () => creatures.map((c) => {
        const shown = c.body.status().position || c.position;
        let yaw = Math.round(((c.yaw * 180 / Math.PI) % 360 + 540) % 360 - 180);
        yaw = Math.max(-180, Math.min(180, yaw));
        const state = c.body.status().state;
        const st = (state === 'talk' && TALKING[c.saying]) || Math.max(0, STATES.indexOf(state));
        return [c.def.name, shown[0], shown[1], shown[2], yaw, Math.min(31, st)];
    });

    /**
     * A point kept inside the room's bounds (followers never show an actor outside the room). Its height only within
     * reason: most rooms' bounds are flat (up to 0), and a bird sits on a perch or flies above them.
     *
     * @param {number[]} p [x, y, z]
     * @returns {number[]}
     */
    const clampToRoom = (p) => {
        const b = room && room.bounds;
        if (!b) {
            return p.slice();
        }
        const heights = [b.min[1], b.max[1]].concat(room.levels,
            ...creatures.map((c) => (c.def.perches || []).map((place) => place.at[1])));
        const least = [b.min[0], Math.min(...heights) - ABOVE, b.min[2]];
        const most = [b.max[0], Math.max(...heights) + ABOVE, b.max[2]];
        return p.map((v, i) => Math.max(least[i], Math.min(most[i], Number(v) || 0)));
    };

    /**
     * Show a creature where the driver says: glide to it (a new driver's first state may be a little off), snap
     * when far, take its posture.
     *
     * @param {Object} c The creature.
     * @param {number} dt Seconds.
     * @param {number} nowms Milliseconds.
     */
    const follow = (c, dt, nowms) => {
        const r = c.remote;
        if (r) {
            const d = Math.hypot(r.position[0] - c.position[0], r.position[1] - c.position[1], r.position[2] - c.position[2]);
            if (d > FOLLOW_SNAP || lessMotion()) {
                c.position = r.position.slice();
            } else if (d > 1e-3) {
                const f = Math.min(1, dt / FOLLOW_LAG);
                c.position = c.position.map((v, i) => v + (r.position[i] - v) * f);
            }
            c.yaw = r.yaw;
            const word = TALKING.indexOf(r.st);
            const name = word >= 0 ? 'talk' : STATES[r.st] || 'stand';
            if (name !== c.shownstate || (word >= 0 && word !== c.saying)) {
                c.shownstate = name;
                c.saying = Math.max(0, word);
                if (name === 'run') {
                    c.body.setState('run', {flee: true});
                } else if (name === 'jump' || name === 'walk' || name === 'trot') {
                    c.body.setState('move', {});
                } else {
                    c.body.setState(name, {});
                    if (name === 'talk') {
                        showWord(c);
                    }
                }
            }
            place(c);
        }
        c.body.update(nowms);
    };

    /**
     * Driving starts (the driver left, or one is alone now) or stops (another browser drives).
     *
     * @param {boolean} drives Whether this browser drives now.
     */
    const handOver = (drives) => {
        creatures.forEach((c) => {
            c.path = null;
            c.then = null;
            c.fleeing = false;
            c.shownstate = null;
            if (drives) {
                // Carry on from where it is shown; on a perch when it is up off the floor at a perch.
                const perch = (c.def.perches || []).find((pl) => Math.hypot(pl.at[0] - c.position[0],
                    pl.at[2] - c.position[2]) < 0.3 && Math.abs(pl.at[1] - c.position[1]) < 0.3);
                c.perch = perch ? perch.at : null;
                c.landed = perch && perch.from ? perch.from.slice() : c.landed;
                c.mode = 'start';
                rest(c, 1 + c.rnd() * 2);
            } else {
                c.mode = 'follow';
                c.remote = null;
            }
        });
    };

    /**
     * Add one frame's time to the measurement.
     *
     * @param {number} began performance.now() at the start of update().
     */
    const measure = (began) => {
        cost.frames++;
        cost.ms += performance.now() - began;
    };

    /**
     * What a look at somebody near is: a dog is pleased (its tail going, its eyes on them), a parrot with words may say
     * one, the others look.
     *
     * @param {Object} c The creature.
     * @param {number[]} eyes Where to look.
     */
    const notice = (c, eyes) => {
        if (c.ways.greets) {
            c.body.setState('wag', {target: eyes, posture: c.rnd() < 0.5 ? 'sit' : 'stand'});
            c.until = Math.max(c.until, c.clock + PLEASED);
        } else if ((c.def.says || []).length && c.rnd() < TALKS * 2) {
            talk(c, eyes);
        } else {
            c.body.setState('look', {target: eyes, posture: 'sit'});
        }
    };

    /**
     * A word said has been there long enough: its sign goes, and the beak shuts.
     *
     * @param {Object} c The creature.
     */
    const pipeDown = (c) => {
        if (c.word && c.clock >= c.worduntil) {
            hush(c);
        }
        if (c.talkuntil && c.clock >= c.talkuntil) {
            c.talkuntil = 0;
            if (c.mode === 'rest') {
                c.body.setState('stand', {});
            }
        }
    };

    /**
     * At rest, a look at someone passing close (once per pass).
     *
     * @param {Object} c The creature.
     * @param {Object[]} people [{id, pos}]
     */
    const glance = (c, people) => {
        if (!c.ways.sees) {
            return;
        }
        // People, and now and then another creature walking by.
        const others = creatures.filter((o) => o !== c && o.mode === 'walk').map((o) => ({pos: o.position, cat: true}));
        const near = people.concat(others).find(({pos}) => Math.abs(pos[1] - c.position[1]) < 2
            && Math.hypot(pos[0] - c.position[0], pos[2] - c.position[2]) < c.ways.sees);
        if (near && !c.glanced) {
            c.glanced = true;
            const height = near.cat ? 0.2 : 1.5;
            notice(c, [near.pos[0], near.pos[1] + height, near.pos[2]]);
        } else if (!near) {
            c.glanced = false;
        }
    };

    /**
     * Whom a creature must get away from now, if anybody: somebody who chases it, or (a small bird) who comes close, on
     * its perch too.
     *
     * @param {Object} c The creature.
     * @param {Object[]} people [{id, pos}]
     * @param {number} nowms Milliseconds.
     * @returns {number[]|null} Their feet.
     */
    const chaserOf = (c, people, nowms) => {
        if (!c.ways.flees || (c.stays && !c.ways.flies) || c.mode === 'jump' || c.fleeing || c.clock < c.calmuntil) {
            return null;
        }
        if (c.ways.flees === 'near') {
            const close = people.find(({pos}) => Math.hypot(pos[0] - c.position[0], pos[2] - c.position[2]) < c.def.behaviour.flee
                && Math.abs(pos[1] - c.position[1]) < 1.7);
            return close ? close.pos : null;
        }
        return c.perch ? null : c.watch.see(people, c.position, nowms);
    };

    /**
     * Get away from somebody: a small bird flies, the others run.
     *
     * @param {Object} c The creature.
     * @param {number[]} chaser Their feet.
     */
    const escape = (c, chaser) => {
        if (!c.ways.flies) {
            flee(c, chaser);
            return;
        }
        c.calmuntil = c.clock + CALM;
        if (!flutter(c, chaser) && !c.perch) {
            flee(c, chaser);
        }
    };

    /**
     * A dog on its way stops for whoever comes near (once per meeting), and looks up at them at rest.
     *
     * @param {Object} c The creature.
     * @param {Object[]} people [{id, pos}]
     */
    const meet = (c, people) => {
        const near = people.find(({pos}) => Math.abs(pos[1] - c.position[1]) < 1
            && Math.hypot(pos[0] - c.position[0], pos[2] - c.position[2]) < c.ways.sees * 0.7);
        if (near && !c.glanced && onLevel(c.position[1])) {
            c.path = null;
            c.then = null;
            c.yaw = yawOf(near.pos[0] - c.position[0], near.pos[2] - c.position[2]);
            place(c);
            rest(c);
            glance(c, people);
        } else if (!near) {
            c.glanced = false;
        }
    };

    /**
     * A frame off the path: a step aside, a step back to let another by, or a wait (passStep()).
     *
     * @param {Object} c The creature.
     * @param {Object} res passStep()'s {to, how}.
     */
    const stepAside = (c, res) => {
        if (res.how !== 'wait') {
            const dx = res.to[0] - c.position[0];
            const dz = res.to[2] - c.position[2];
            if (Math.hypot(dx, dz) > 1e-4) {
                c.yaw = yawOf(dx, dz);
            }
            const y = floorAt(res.to[0], res.to[2], c.position[1]);
            c.position = [res.to[0], y === null ? c.position[1] : y, res.to[2]];
        }
        place(c);
        if (c.stall.see(pathLeft(c.position, c.path), c.clock * 1000, true)) {
            unstick(c);
        }
    };

    /**
     * A walk that has made no progress for STALL ms: a fleeing creature runs somewhere else (up to REPLANS times),
     * another rests a moment and then goes its way.
     *
     * @param {Object} c The creature.
     */
    const unstick = (c) => {
        c.stall.reset();
        c.replans++;
        if (c.fleeing && c.chaser && c.replans <= REPLANS) {
            c.avoid = c.goalend ? [c.goalend] : null;
            flee(c, c.chaser);
            c.avoid = null;
            return;
        }
        c.replans = 0;
        c.path = null;
        c.then = null;
        c.fleeing = false;
        rest(c, 1 + c.rnd());
    };

    /**
     * Move along the path for dt seconds.
     *
     * @param {Object} c The creature.
     * @param {number} dt Seconds.
     */
    const step = (c, dt) => {
        // Round the other creatures (passStep: single file, step aside, give way); never into one of them.
        dropReached(c.path, c.position);
        const next = c.path && c.path[0];
        let left = c.speed * dt;
        if (next) {
            const others = creatures.filter((o) => o !== c).map((o) => ({pos: o.position, index: o.def.index,
                fleeing: o.fleeing, moving: o.mode === 'walk', heading: [-Math.sin(o.yaw), -Math.cos(o.yaw)]}));
            const res = passStep({pos: c.position, index: c.def.index, fleeing: c.fleeing}, others, next, left,
                (p) => nav.freeAt(p));
            if (res.how === 'wait' || res.how === 'side' || res.how === 'back') {
                stepAside(c, res);
                return;
            }
            if (res.how === 'follow') {
                left = Math.hypot(res.to[0] - c.position[0], res.to[2] - c.position[2]);
            }
        }
        while (left > 0 && c.path && c.path.length) {
            const next = c.path[0];
            const dx = next[0] - c.position[0];
            const dz = next[2] - c.position[2];
            const d = Math.hypot(dx, dz);
            if (d > 1e-4) {
                c.yaw = yawOf(dx, dz);
            }
            if (d <= left) {
                c.position = [next[0], next[1], next[2]];
                c.path.shift();
                left -= d;
            } else {
                const f = left / d;
                c.position = [c.position[0] + dx * f, c.position[1], c.position[2] + dz * f];
                left = 0;
            }
        }
        const y = floorAt(c.position[0], c.position[2], c.position[1]);
        if (y !== null) {
            c.position[1] = y;
        }
        place(c);
        if (c.path && c.path.length && c.stall.see(pathLeft(c.position, c.path), c.clock * 1000, true)) {
            unstick(c);
            return;
        }
        if (!c.path || !c.path.length) {
            c.path = null;
            c.stall.reset();
            c.replans = 0;
            c.body.setState('stop', {});
            const then = c.then;
            c.then = null;
            c.fleeing = false;
            if (then) {
                then(c);
            }
        }
    };

    /**
     * Bring the creatures of a room to life once its grid and their bodies are there.
     *
     * @param {Object[]} defs The room's creatures.
     * @param {number} mine The room's token.
     * @returns {Promise}
     */
    const start = (defs, mine) => Promise.all([false, true].map((bird) => (
        defs.some((def) => waysOf(def.kind).bird === bird) ? env.loadModel(bird) : null))).then(([beasts, birds]) => {
        if (mine !== token || !room) {
            return null;
        }
        const perches = (defs[0] && defs[0].perches) || [];
        const spots = levelSpots(room.levels[0] || 0);
        creatures = defs.map((given, i) => {
            const ways = waysOf(given.kind);
            const def = Object.assign({}, given, {behaviour: Object.assign({}, ways.behaviour, given.behaviour)});
            const body = (ways.bird ? birds : beasts).createCreature(THREE,
                {kind: def.kind, coat: def.coat || undefined, seed: def.name});
            room.root.add(body.group);
            const stands = (def.perches || []).filter((pl) => pl.stand).map((pl) => createStand(THREE, pl.stand));
            stands.forEach((stand) => room.root.add(stand.object));
            const c = {def: def, body: body, ways: ways, stands: stands, word: null, worduntil: 0, talkuntil: 0,
                said: 0, saying: 0, rnd: random(def.name + ':' + i), position: def.home.slice(), yaw: 0,
                mode: 'start', clock: 0, until: 0, path: null, then: null, perch: null, landed: null, goal: null,
                speed: 0.5, fleeing: false, fails: 0, calmuntil: 0, glanced: false, remote: null,
                watch: createChaseWatch(def.behaviour), stall: createStallWatch(), goalend: null, chaser: null,
                replans: 0, avoid: null, settled: false, stays: false};
            // Several cats start in different places: home, then the perches, then spots spread over the floor.
            const perched = ways.flies && (def.perches || []).find((pl) => pl.at.every((v, k) => Math.abs(v - def.home[k]) < 0.05));
            if (perched && !onLevel(def.home[1])) {
                c.perch = perched.at;
                c.landed = perched.from || perchFoot(perched.at);
            } else if (i > 0 && !def.own && !ways.bird && perches[i - 1] && perches[i - 1].from) {
                c.position = perches[i - 1].at.slice();
                c.perch = perches[i - 1].at;
                c.landed = perches[i - 1].from.slice();
            } else if (i > 0 && !def.own && spots.length) {
                c.position = spots[Math.floor(c.rnd() * spots.length)].slice();
            }
            c.yaw = c.rnd() * Math.PI * 2;
            place(c);
            // Out of step: each rests a different while first.
            rest(c, 2 + c.rnd() * 10);
            return c;
        });
        return null;
    });

    return {
        /**
         * Show the creatures of a room (none in a room without them, or in a photo room).
         *
         * @param {Object|null} root The room's root.
         * @param {Object|null} doc The scene document (environment.creatures, floor, walk via handle).
         * @param {Object|null} handle The built environment (walk, bounds).
         */
        setRoom(root, doc, handle) {
            clearRoom();
            const environment = doc && doc.environment;
            const templates = root && environment && Array.isArray(environment.creatures) ? environment.creatures : [];
            const defs = creatureInstances(templates, doc ? doc.creatures : undefined);
            if (!defs.length) {
                return;
            }
            const mine = token;
            room = {root: root, bounds: handle && handle.bounds ? handle.bounds : null, spots: {},
                levels: (Array.isArray(environment.levels) ? environment.levels.map((l) => Number(l.y) || 0) : [0])};
            const radius = Math.max(...defs.map((d) => Number(d.body && d.body.radius) || 0.15));
            const surface = typeof environment.floor === 'string' && environment.floor !== ''
                ? env.loader.loadAsync(environment.floor).then((gltf) => {
                    const scene = gltf.scene || (gltf.scenes && gltf.scenes[0]);
                    return scene ? createWalk(THREE, scene) : null;
                }).catch((e) => {
                    Log.debug(e);
                    return null;
                })
                : Promise.resolve(null);
            surface.then((made) => {
                if (mine !== token) {
                    if (made) {
                        made.dispose();
                    }
                    return null;
                }
                floor = made || (handle && handle.walk) || null;
                addGrounds(defs);
                nav = createNav(THREE, {
                    // Decals (the kit's "decal-" materials: shadow strips, marks) are pictures, not things in the way.
                    obstacles: () => env.obstacles().filter((mesh) => !isDecal(mesh)),
                    walkmesh: () => floor,
                    bounds: () => (room ? room.bounds : null),
                    step: STEP,
                    clear: radius,
                    rays: () => RAYS,
                });
                nav.ensure();
                return start(defs, mine);
            }).catch((e) => Log.debug(e));
        },

        /**
         * Once a frame.
         *
         * @param {number} dt Seconds since the last frame.
         * @param {number} nowms Milliseconds.
         */
        update(dt, nowms) {
            if (!creatures.length) {
                return;
            }
            const began = performance.now();
            const less = lessMotion();
            creatures.forEach((c) => c.body.setStill(less));
            const drives = typeof env.drives !== 'function' || env.drives();
            if (drives !== driving) {
                driving = drives;
                handOver(drives);
            }
            if (!driving) {
                if (typeof env.publish === 'function') {
                    env.publish(null);
                }
                creatures.forEach((c) => {
                    c.clock += dt;
                    follow(c, dt, nowms);
                    pipeDown(c);
                });
                measure(began);
                return;
            }
            const ready = nav && nav.isReady();
            const people = ready && typeof env.people === 'function' ? env.people() : [];
            // Less motion wanted, and nobody else there to see them go about: they rest.
            const resting = less && people.length < 2;
            if (ready) {
                creatures.filter((c) => !c.settled).forEach(settle);
            }
            creatures.forEach((c) => {
                c.clock += dt;
                // Chased: run (not from a perch, where nobody can reach it, and not while already running).
                const chaser = ready && !resting ? chaserOf(c, people, nowms) : null;
                if (chaser) {
                    escape(c, chaser);
                } else if (c.mode === 'rest') {
                    glance(c, people);
                } else if (c.mode === 'walk' && c.ways.greets) {
                    meet(c, people);
                }
                if (c.mode === 'walk') {
                    step(c, dt);
                } else if (c.mode === 'rest' && c.clock >= c.until && ready && !resting) {
                    wander(c);
                }
                pipeDown(c);
                c.body.update(nowms);
            });
            if (typeof env.publish === 'function') {
                env.publish(actorState());
            }
            measure(began);
        },

        /**
         * The driver's actor state arrived (live, "actors1"): what followers show.
         *
         * @param {Array} list [[k, x, y, z, yaw, st]]
         */
        applyRemote(list) {
            (Array.isArray(list) ? list : []).forEach(([k, x, y, z, yaw, st]) => {
                const c = creatures.find((o) => o.def.name === k);
                if (c) {
                    c.remote = {position: clampToRoom([x, y, z]), yaw: yaw * Math.PI / 180, st: st};
                }
            });
        },

        /**
         * Milliseconds the creatures cost per frame (the mean over the frames since the last call), and how many.
         *
         * @returns {Object} {ms, frames, count}
         */
        cost() {
            const result = {ms: cost.frames ? cost.ms / cost.frames : 0, frames: cost.frames, count: creatures.length};
            cost.frames = 0;
            cost.ms = 0;
            return result;
        },

        /**
         * The creatures now (for tests and pictures).
         *
         * @returns {Object[]} [{name, mode, position, perch (where it sits, or null), state}]
         */
        list: () => creatures.map((c) => ({name: c.def.name, mode: c.mode, position: c.position.slice(),
            perch: c.perch ? c.perch.slice() : null, state: c.body.status().state,
            word: c.word ? c.word.text : '', levels: room ? room.levels.slice() : [],
            refuge: c.lastrefuge || null})),

        /**
         * Send a creature somewhere now (tests and pictures): a point on a floor, 'perch:<n>', 'rest', or {at: point} to
         * put it there at once.
         *
         * @param {string} name The creature.
         * @param {Array|string} where Where.
         * @returns {boolean} whether it set off
         */
        goTo(name, where) {
            const c = creatures.find((x) => x.def.name === name);
            if (!c || !nav || !nav.isReady()) {
                return false;
            }
            if (where === 'rest') {
                rest(c);
                return true;
            }
            if (where && Array.isArray(where.at)) {
                // Tests and pictures: put it there, at rest.
                c.perch = null;
                c.fleeing = false;
                c.position = where.at.map(Number);
                place(c);
                rest(c, 60);
                return true;
            }
            const go = (x) => {
                if (typeof where === 'string' && where.startsWith('perch:')) {
                    const perch = (x.def.perches || [])[Number(where.slice(6))];
                    return !!perch && toPerch(x, perch);
                }
                return Array.isArray(where) && toPoint(x, where);
            };
            if (c.perch) {
                leavePerch(c, (x) => go(x) || rest(x));
                return true;
            }
            return go(c);
        },

        /**
         * A path on the creatures' grid (tests): what findPath gives, or null.
         *
         * @param {number[]} from From.
         * @param {number[]} to To.
         * @returns {Object|null} {points, length}
         */
        path: (from, to) => (nav && nav.isReady() ? nav.findPath(from, to) : null),

        /**
         * Where a creature would stand to jump up to one of its perches (tests).
         *
         * @param {number[]} perch The perch.
         * @returns {number[]|null}
         */
        perchFoot: (perch) => perchFoot(perch),

        /** Release everything. */
        dispose() {
            clearRoom();
        },
    };
};
