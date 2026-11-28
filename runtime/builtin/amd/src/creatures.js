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
 * Creatures of a room (its manifest's 'creatures': for now a house cat) living on their own.
 *
 * Each creature is VR Avatar's live/creature.js body (built in code, loaded only for a room that has one), moved
 * by a small state machine:
 *
 * - rest: sits, lies, grooms or looks about for a random while (the creature's behaviour.rest, seconds);
 * - wander: picks a goal: a perch (1 in 5, when it has perches), the other floor (1 in 4, when behaviour.floors),
 *   home (when farther than HOME_FAR) or a random place RANGE metres away;
 * - walk: follows the path at its walk pace (a trot now and then), up and down stairs, then rests;
 * - jump: up to a perch at the end of a walk, or down from it to the floor below when it leaves.
 *
 * Paths come from a second nav grid (nav.js) made for a cat: its body radius as the clearance, blocked only by
 * what is in the way at a cat's height (RAYS), so it goes under tables and chairs; on the room's uncut floor
 * (manifest 'floor', every level and stair) when there is one, else on the walk mesh. The grid is built in idle
 * time, once per room. It ignores people (H2 adds fleeing) and is not live-synced: each browser has its own cat.
 *
 * @module     vrroomruntime_builtin/creatures
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import Log from 'core/log';
import {createNav} from 'vrroomruntime_builtin/nav';
import {createWalk} from 'vrroomruntime_builtin/environment';

/** @var {number[]} Heights (m) above its floor where an obstacle stops a cat: over a stair riser, under a table. */
export const RAYS = [0.24, 0.32];
/** @var {number[]} Least and most distance (m) of a random goal. */
const RANGE = [3, 12];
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
/** @var {string[]} What it does at rest. */
const POSTURES = ['sit', 'lie', 'groom', 'look', 'sit', 'lie'];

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

/**
 * Whether a mesh is a decal: every material of it named "decal-…" (the room kit's convention).
 *
 * @param {Object} mesh THREE.Mesh.
 * @returns {boolean}
 */
export const isDecal = (mesh) => {
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    return list.length > 0 && list.every((m) => !!m && typeof m.name === 'string' && m.name.startsWith('decal-'));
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
 * Create the creatures of the rooms.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} env {loader (GLTFLoader), obstacles() (meshes), loadModel() → Promise of live/creature}
 * @returns {Object} {setRoom(root, doc, handle), update(dt, nowms), list(), goTo(name, point), dispose()}
 */
export const createCreatures = (THREE, env) => {
    let room = null;
    let creatures = [];
    let nav = null;
    let floor = null;
    let token = 0;

    const clearRoom = () => {
        token++;
        creatures.forEach((c) => {
            if (c.body) {
                if (c.body.group.parent) {
                    c.body.group.parent.remove(c.body.group);
                }
                c.body.dispose();
            }
        });
        creatures = [];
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
     * The floor under a point, near a height.
     *
     * @param {number} x X.
     * @param {number} z Z.
     * @param {number} y Near this height.
     * @returns {number|null}
     */
    const floorAt = (x, z, y) => (floor ? floor.heightAt(x, z, y, 1.5) : 0);

    /**
     * Rest: a posture for a while.
     *
     * @param {Object} c The creature.
     * @param {number} [seconds] How long (default: from its behaviour).
     */
    const rest = (c, seconds) => {
        const [least, most] = c.def.behaviour.rest || [8, 40];
        c.mode = 'rest';
        c.path = null;
        c.until = c.clock + (Number.isFinite(seconds) ? seconds : least + c.rnd() * (most - least));
        const posture = POSTURES[Math.floor(c.rnd() * POSTURES.length)];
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
        c.body.setState('jump', {target: target.slice(), onend: () => {
            c.position = target.slice();
            c.body.setPose({position: c.position.slice(), yaw: c.yaw});
            then();
        }});
    };

    /**
     * Follow a path; then(c) at its end.
     *
     * @param {Object} c The creature.
     * @param {number[][]} points The path.
     * @param {Function} then Called at its end.
     */
    const walk = (c, points, then) => {
        c.mode = 'walk';
        c.path = points.slice(1);
        c.then = then;
        c.speed = c.rnd() < 0.15 ? (c.def.behaviour.trot || 1.2) : (c.def.behaviour.walk || 0.5);
        c.body.setState('move', {});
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
     * @returns {boolean} whether it set off
     */
    const toPerch = (c, place) => {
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
        if (!path) {
            return false;
        }
        walk(c, path.points, () => {
            c.landed = c.position.slice();
            c.yaw = yawOf(perch[0] - c.position[0], perch[2] - c.position[2]);
            jump(c, perch, () => {
                c.perch = perch;
                rest(c);
            });
        });
        return true;
    };

    /**
     * Go to a point (on its floor).
     *
     * @param {Object} c The creature.
     * @param {number[]} point The point.
     * @returns {boolean} whether it set off
     */
    const toPoint = (c, point) => {
        const path = nav.findPath(c.position, point);
        if (!path || path.points.length < 2) {
            return false;
        }
        walk(c, path.points, () => rest(c));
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
            const distance = RANGE[0] + c.rnd() * (RANGE[1] - RANGE[0]);
            const x = c.position[0] + Math.sin(angle) * distance;
            const z = c.position[2] + Math.cos(angle) * distance;
            if (b && (x < b.min[0] || x > b.max[0] || z < b.min[2] || z > b.max[2])) {
                continue;
            }
            const y = floorAt(x, z, nearY);
            if (y !== null && toPoint(c, [x, y, z])) {
                return true;
            }
        }
        return false;
    };

    /**
     * Wander: pick the next goal.
     *
     * @param {Object} c The creature.
     */
    const wander = (c) => {
        if (c.perch) {
            leavePerch(c);
            return;
        }
        const home = c.def.home;
        const perches = c.def.perches || [];
        const levels = room.levels;
        let gone = false;
        if (Math.hypot(home[0] - c.position[0], home[2] - c.position[2]) > HOME_FAR) {
            gone = toPoint(c, home);
        }
        if (!gone && perches.length && c.rnd() < 0.2) {
            gone = toPerch(c, perches[Math.floor(c.rnd() * perches.length)]);
        }
        if (!gone && c.def.behaviour.floors && levels.length > 1 && c.rnd() < 0.25) {
            const others = levels.filter((y) => Math.abs(y - c.position[1]) > 1);
            gone = others.length > 0 && randomGoal(c, others[Math.floor(c.rnd() * others.length)]);
        }
        if (!gone) {
            gone = randomGoal(c, c.position[1]);
        }
        if (!gone) {
            rest(c, 3);
        }
    };

    /**
     * Move along the path for dt seconds.
     *
     * @param {Object} c The creature.
     * @param {number} dt Seconds.
     */
    const step = (c, dt) => {
        let left = c.speed * dt;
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
        c.body.setPose({position: c.position.slice(), yaw: c.yaw});
        if (!c.path || !c.path.length) {
            c.path = null;
            c.body.setState('stop', {});
            const then = c.then;
            c.then = null;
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
    const start = (defs, mine) => env.loadModel().then((model) => {
        if (mine !== token || !room) {
            return null;
        }
        creatures = defs.map((def) => {
            const body = model.createCreature(THREE, {kind: def.kind, coat: def.coat || undefined, seed: def.name});
            room.root.add(body.group);
            const c = {def: def, body: body, rnd: random(def.name), position: def.home.slice(), yaw: 0, mode: 'start',
                clock: 0, until: 0, path: null, then: null, perch: null, landed: null, speed: 0.5};
            body.setPose({position: c.position.slice(), yaw: c.yaw});
            rest(c, 2 + c.rnd() * 4);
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
            const defs = root && environment && Array.isArray(environment.creatures) ? environment.creatures : [];
            if (!defs.length) {
                return;
            }
            const mine = token;
            room = {root: root, bounds: handle && handle.bounds ? handle.bounds : null,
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
            const ready = nav && nav.isReady();
            creatures.forEach((c) => {
                c.clock += dt;
                if (c.mode === 'walk') {
                    step(c, dt);
                } else if (c.mode === 'rest' && c.clock >= c.until && ready) {
                    wander(c);
                }
                c.body.update(nowms);
            });
        },

        /**
         * The creatures now (for tests and pictures).
         *
         * @returns {Object[]} [{name, mode, position, perch (where it sits, or null), state}]
         */
        list: () => creatures.map((c) => ({name: c.def.name, mode: c.mode, position: c.position.slice(),
            perch: c.perch ? c.perch.slice() : null, state: c.body.status().state})),

        /**
         * Send a creature somewhere now (tests and pictures): a point on a floor, or 'perch:<n>', or 'rest'.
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
