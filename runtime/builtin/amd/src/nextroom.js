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
 * The next room, made ready while the visitor still stands in this one.
 *
 * As soon as it is certain (or, at a door, all but certain) which room comes next, that room is fetched and built out of
 * sight, and then what it is drawn with is made ready a piece a frame: its pictures, and its shaders, which take by far the
 * longest. Those only where the browser builds them beside the page; where it does not, each would halt the room the visitor
 * stands in. Going there takes the room as far as it is ready. At most one
 * room is kept ahead; one nobody goes to is let go again after LINGER seconds. Its files stay in the browser's cache.
 *
 * Building it can halt the picture for a moment. So it waits for a calm one (createCalm()): not the visitor's first steps in
 * a room, and never an open talk.
 *
 * Nothing of it shows or sounds: a file that fails is not reported, and the room is then built the ordinary way.
 *
 * Imports nothing, so that node --test loads it.
 *
 * @module     vrroomruntime_builtin/nextroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number} How long a room that is no longer expected is kept, in seconds. */
export const LINGER = 20;

/** @var {number} How near a door its room is made ready, in metres. */
export const DOOR_NEAR = 3;

/** @var {number} How long the visitor has stood still when a room may be made ready, in seconds. */
export const STILL = 1.5;

/** @var {number} How long the visitor has been in a room when the next may be made ready though they walk, in seconds. */
export const SETTLED = 15;

/** @var {number} Moving no further than this is standing still, in metres (a head sways). */
const SWAY = 0.3;

/** @var {string} What a piece says that is not done yet. */
export const AGAIN = 'again';

/** @var {string} What a piece says that is done, and is enough for this frame. */
export const ENOUGH = 'enough';

/** @var {number} The longest that asking for a finished shader may halt the page (ms): a slower one is the last. */
const HITCH = 25;

/** @var {number} The time a frame may spend on it, in milliseconds (one piece is always done). */
const BUDGET = 3;

/**
 * The start point a conversation is certain to lead to: every way on from here is an ending, and each moves the visitor there.
 *
 * @param {string[]|null} endings What each way on records ('' for one that goes on talking).
 * @param {Function} moves moves(id) → the start point using that thing moves the visitor to, or null.
 * @returns {string|null}
 */
export const certainEnd = (endings, moves) => {
    if (!endings || !endings.length || endings.includes('')) {
        return null;
    }
    const places = new Set(endings.map(moves));
    return places.size === 1 ? Array.from(places)[0] : null;
};

/**
 * Tells which door the visitor comes up to. One they stand at as they come into the room is the one they came by: it counts
 * only when they have been away from it.
 *
 * @param {number} [near] How near is at a door, in metres.
 * @returns {Object} {ahead(doors, feet) → the room behind the nearest door come up to, or null, with doors
 *     {id, at: [x, y, z], scene}; arrive(): the visitor comes into a room}
 */
export const createDoors = (near = DOOR_NEAR) => {
    // The doors the visitor has been away from since they came in.
    let left = new Set();
    return {
        ahead(doors, feet) {
            const placed = doors.map((door) => ({door: door, far: Math.hypot(door.at[0] - feet[0], door.at[2] - feet[2]),
                up: Math.abs(door.at[1] - feet[1])}));
            const isAt = (place) => place.far <= near && place.up <= near;
            placed.filter((place) => !isAt(place)).forEach((place) => left.add(place.door.id));
            const reached = placed.filter((place) => isAt(place) && left.has(place.door.id)).sort((a, b) => a.far - b.far);
            return reached.length ? reached[0].door.scene : null;
        },
        arrive() {
            left = new Set();
        },
    };
};

/**
 * Tells when a short halt of the picture would disturb least.
 *
 * @returns {Object} {step(dt, feet, talking) → whether now is such a moment, arrive(): the visitor comes into a room}
 */
export const createCalm = () => {
    let here = 0;
    let still = 0;
    let from = null;
    return {
        step(dt, feet, talking) {
            here += dt;
            still += dt;
            if (!from || Math.hypot(feet[0] - from[0], feet[2] - from[2]) > SWAY) {
                from = Array.from(feet);
                still = 0;
            }
            return !talking && (still >= STILL || here >= SETTLED);
        },
        arrive() {
            here = 0;
            still = 0;
            from = null;
        },
    };
};

/**
 * The people that stand in a room (characters.js).
 *
 * @param {Object} root The room's root.
 * @returns {Object[]}
 */
export const peopleIn = (root) => {
    const people = [];
    root.traverse((node) => {
        if (node.userData && node.userData.vrroomCharacter) {
            people.push(node);
        }
    });
    return people;
};

/**
 * What things are drawn with: one mesh for each material (and kind of mesh), and their pictures.
 *
 * @param {Object[]} roots
 * @returns {Object} {meshes, textures}
 */
export const drawnWith = (roots) => {
    const meshes = new Map();
    const textures = new Set();
    roots.forEach((root) => root.traverse((node) => {
        if (!node.material || !(node.isMesh || node.isPoints || node.isLine || node.isSprite)) {
            return;
        }
        [].concat(node.material).filter(Boolean).forEach((material) => {
            const geometry = node.geometry || {};
            const key = [material.uuid, !!node.isInstancedMesh, !!node.isSkinnedMesh,
                Object.keys(geometry.attributes || {}).sort(), Object.keys(geometry.morphAttributes || {}).length].join();
            if (!meshes.has(key)) {
                meshes.set(key, node);
            }
            Object.values(material).filter((value) => value && value.isTexture && !value.isVideoTexture
                && !value.isRenderTargetTexture && value.image).forEach((texture) => textures.add(texture));
        });
    }));
    return {meshes: Array.from(meshes.values()), textures: Array.from(textures)};
};

/**
 * The piece that asks for shaders the browser has finished, one a frame, so that the first picture of the room need not ask
 * for them all. Where asking for one halts the page the others are left to that picture: nobody sees the room halt then.
 *
 * @param {Object[]} programs three.js programs being built (emptied).
 * @param {Function} [now] Milliseconds.
 * @returns {Function}
 */
export const askFinished = (programs, now = () => performance.now()) => () => {
    const at = programs.findIndex((program) => program.isReady());
    if (at >= 0) {
        const start = now();
        programs.splice(at, 1)[0].getUniforms();
        if (now() - start > HITCH) {
            programs.length = 0;
        }
    }
    return programs.length ? AGAIN : ENOUGH;
};

/**
 * Keeps at most one room ahead.
 *
 * @param {Object} env {build(id, onerror) → Promise of the room's handle, or null (no such room), prepare(handle, id) → pieces:
 *     functions done one after the other, each AGAIN when it is to be asked again in the next frame, or ENOUGH when nothing
 *     more is to be done in this one, done(taken) (optional: the
 *     visitor goes there, or the room was let go: what prepare() made for itself goes too), later(error) (optional), now()
 *     (optional: milliseconds)}
 * @returns {Object} {want(id|null, calm), step(), take(id) → Promise of a handle or null, id(), dispose()}
 */
export const createNextRoom = (env) => {
    const now = typeof env.now === 'function' ? env.now : () => performance.now();
    // {id, room (a promise), handle, pieces, failed, taken, since (no longer expected since)}
    let ahead = null;
    // A room whose files failed is not tried again: going there builds it, and says what is wrong.
    const failed = new Set();

    const finish = (taken) => {
        if (typeof env.done === 'function') {
            env.done(taken);
        }
    };
    const drop = () => {
        const old = ahead;
        ahead = null;
        if (old) {
            old.gone = true;
            finish(false);
            if (old.handle) {
                old.handle.dispose();
            }
        }
    };
    const fail = (entry, error) => {
        failed.add(entry.id);
        if (typeof env.later === 'function') {
            env.later(error);
        }
        if (ahead === entry) {
            drop();
        }
    };
    // Once all of it is loaded; nothing waits for that.
    const prepare = async(entry) => {
        try {
            await entry.handle.ready;
            if (ahead === entry) {
                entry.pieces = env.prepare(entry.handle, entry.id);
            }
        } catch (error) {
            fail(entry, error);
        }
    };
    const begin = (id) => {
        const entry = {id: id, handle: null, pieces: null, taken: null, gone: false, since: null};
        const onerror = (error, item) => {
            if (entry.taken) {
                entry.taken(error, item);
            } else if (!entry.gone) {
                fail(entry, error);
            }
        };
        const room = env.build(id, onerror);
        if (!room) {
            return;
        }
        ahead = entry;
        entry.room = room.then((handle) => {
            entry.handle = handle;
            if (entry.gone) {
                handle.dispose();
                return null;
            }
            prepare(entry);
            return handle;
        }).catch((error) => {
            fail(entry, error);
            return null;
        });
    };

    return {
        /**
         * The room that comes next as things stand (asked now and then).
         *
         * @param {string|null} id
         * @param {boolean} [calm] Whether one may be begun now; one begun already is kept.
         */
        want(id, calm = true) {
            if (ahead && id === ahead.id) {
                ahead.since = null;
                return;
            }
            if (id !== null && calm && !failed.has(id)) {
                drop();
                begin(id);
            } else if (ahead) {
                ahead.since = ahead.since === null ? now() : ahead.since;
                if (now() - ahead.since >= LINGER * 1000) {
                    drop();
                }
            }
        },

        /** Make the room a little readier (each frame, once it is drawn). */
        step() {
            const entry = ahead;
            if (!entry || !entry.pieces || !entry.pieces.length) {
                return;
            }
            const start = now();
            try {
                let said = '';
                while (said !== ENOUGH && entry.pieces.length && now() - start < BUDGET) {
                    said = entry.pieces[0]();
                    if (said === AGAIN) {
                        return;
                    }
                    entry.pieces.shift();
                }
            } catch (error) {
                // What is not ready is made as the room is first drawn.
                entry.pieces = [];
                if (typeof env.later === 'function') {
                    env.later(error);
                }
            }
        },

        /**
         * The visitor goes to a room: the one kept ahead, if it is that one. Any other is let go.
         *
         * @param {string} id
         * @param {Function} onerror Told of a file that fails from now on.
         * @returns {Promise<Object|null>} Its handle; null: to be built.
         */
        take(id, onerror) {
            const entry = ahead;
            if (!entry || entry.id !== id) {
                drop();
                return Promise.resolve(null);
            }
            ahead = null;
            entry.taken = onerror;
            return entry.room.then((handle) => {
                finish(!!handle);
                return handle;
            });
        },

        /** @returns {string|null} The room kept ahead. */
        id: () => (ahead ? ahead.id : null),

        /** @returns {boolean} Whether it is as ready as it gets. */
        ready: () => !!ahead && !!ahead.pieces && !ahead.pieces.length,

        /** Let it go. */
        dispose: drop,
    };
};
