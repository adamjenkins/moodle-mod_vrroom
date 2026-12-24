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
 * People in the room editor's 3D view: each person of the room drawn as in the room (VR Avatar's avatar model in
 * 'npc' mode, the same look), standing or sitting at their place, and a patrol's points as dots joined in a loop.
 * Where a person stands is the runtime's own placeOf() (characters.js), read-only; nothing here changes the room.
 *
 * @module     mod_vrroom/editor_people-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {placeOf, besideSeat, headOf} from 'vrroomruntime_builtin/characters';
import {createFigure, figureOf} from 'vrroomruntime_builtin/figure';

/** @var {string} Colour of a patrol's dots and loop. */
const PATROL_COLOUR = '#f0b429';

/** @var {number} Radius (m) of a patrol point's dot. */
const DOT = 0.09;

/** @var {number} Height (m) above the floor the loop is drawn at, clear of the floor. */
const LIFT = 0.04;

/**
 * The room's seats and role-play places for placeOf(), from the activity's own environment and the editor's list of
 * spots (editor_manager character_spots: {spot: 'seat:name' | 'roleplay:pair:side', position, yaw}).
 *
 * @param {Object} scene The scene.
 * @param {Object[]} spots The room's spots.
 * @returns {Object} {seats, roleplay}
 */
export const placesOf = (scene, spots) => {
    const env = scene && scene.environment && typeof scene.environment === 'object' ? scene.environment : {};
    const seats = (Array.isArray(env.seats) ? env.seats : []).slice();
    const roleplay = (Array.isArray(env.roleplay) ? env.roleplay : []).slice();
    (Array.isArray(spots) ? spots : []).forEach((s) => {
        const parts = s && typeof s.spot === 'string' && Array.isArray(s.position) ? s.spot.split(':') : [];
        if (parts[0] === 'seat' && !seats.some((seat) => seat.name === parts[1])) {
            seats.push({name: parts[1], position: s.position, yaw: Number(s.yaw) || 0});
        } else if (parts[0] === 'roleplay' && parts.length === 3) {
            let pair = roleplay.find((r) => r.name === parts[1]);
            if (!pair) {
                pair = {name: parts[1]};
                roleplay.push(pair);
            }
            const side = parts[2] === 'a' ? 'a' : 'b';
            if (!pair[side]) {
                pair[side] = {position: s.position, yaw: Number(s.yaw) || 0};
            }
        }
    });
    return {seats: seats, roleplay: roleplay};
};

/**
 * The people of a room as the room puts them: one person a seat (a later one on a held seat stands beside it), and a
 * patrol's points when a standing person has two or more (characters.js createCharacters).
 *
 * @param {Object} scene The scene (its characters).
 * @param {Object[]} spots The room's spots (seats, role-play places).
 * @param {Object[]} figures The room's figures ([{name, eye, height, seat, url}]).
 * @returns {Object[]} [{id, name, look, figure (or null), at: [x, y, z], yaw (degrees), seated, floor, patrol: [[x, y, z]...]}]
 */
export const peopleOf = (scene, spots = [], figures = []) => {
    const env = placesOf(scene, spots);
    const held = new Set();
    return (scene && Array.isArray(scene.characters) ? scene.characters : [])
        .filter((c) => c && typeof c === 'object' && c.id !== undefined)
        .map((c) => {
            let place = placeOf(c, env);
            const figure = figureOf(c.look, {figures: figures});
            if (place.seated && ((figure && !figure.seat) || held.has(place.seat))) {
                place = besideSeat(place);
            } else if (place.seated) {
                held.add(place.seat);
            }
            const routine = c.routine || {};
            const points = routine.kind === 'patrol' && Array.isArray(routine.points)
                ? routine.points.filter((q) => Array.isArray(q) && q.length === 3).map((q) => q.map(Number)) : [];
            return {id: String(c.id), name: String(c.name || ''), look: c.look || {}, figure: figure, at: place.position,
                yaw: place.yaw, seated: place.seated, floor: place.floor,
                patrol: !place.seated && points.length >= 2 ? points : []};
        });
};

/**
 * The people layer of the editor's view.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} options {loadModel: () → Promise of live/avatarmodel-lazy, onBroken(person's name, figure's name) (optional): the
 *     figure's model could not be loaded, an ordinary avatar stands there}
 * @returns {Object} {group, sync(scene, spots) → Promise, update(nowms), list(), dispose()}
 */
/**
 * The person a click in the 3D view hit: a part of their body, or one of their patrol's dots (then which point).
 *
 * @param {Object} object the THREE.Object3D hit
 * @returns {Object|null} {id, point: the patrol point's index, or -1 for the body}, or null for no one
 */
export const personOfHit = (object) => {
    for (let o = object; o; o = o.parent) {
        const data = o.userData || {};
        if (data.vrroomPatrolPoint) {
            return {id: String(data.vrroomPatrolPoint), point: Number(data.vrroomPatrolIndex) || 0};
        }
        if (data.vrroomCharacter) {
            return {id: String(data.vrroomCharacter), point: -1};
        }
    }
    return null;
};

export const createPeopleLayer = (THREE, options) => {
    const group = new THREE.Group();
    group.name = 'vrroom-editor-people';
    /** @var {Map<string, Object>} id → {key, avatar, patrol} */
    const drawn = new Map();
    let model = null;
    let token = 0;
    let gone = false;
    const dotgeometry = new THREE.SphereGeometry(DOT, 12, 8);
    const material = new THREE.MeshBasicMaterial({color: PATROL_COLOUR});
    const linematerial = new THREE.LineBasicMaterial({color: PATROL_COLOUR});

    const drop = (entry) => {
        if (entry.avatar) {
            group.remove(entry.avatar.group);
            entry.avatar.dispose();
        }
        if (entry.patrol) {
            group.remove(entry.patrol);
            entry.patrol.traverse((o) => {
                if (o.isLine) {
                    o.geometry.dispose();
                }
            });
        }
    };

    const patrolOf = (person) => {
        if (!person.patrol.length) {
            return null;
        }
        const marks = new THREE.Group();
        marks.name = `vrroom-editor-patrol-${person.id}`;
        person.patrol.forEach((q, i) => {
            const dot = new THREE.Mesh(dotgeometry, material);
            dot.position.set(q[0], q[1] + DOT, q[2]);
            dot.userData.vrroomPatrolPoint = person.id;
            dot.userData.vrroomPatrolIndex = i;
            marks.add(dot);
        });
        // The patrol walks its points round and round (characters.js: index + 1 modulo the points).
        const line = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(
            person.patrol.map((q) => new THREE.Vector3(q[0], q[1] + LIFT, q[2]))), linematerial);
        marks.add(line);
        return marks;
    };

    // As characters.js pose(), seated or not: the head at eye height over the place (a seated one's lower), facing its yaw.
    // Without it a seated avatar has no head pose and lies wherever its body falls.
    const placeHead = (avatar, person) => {
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, person.yaw * Math.PI / 180 + Math.PI, 0, 'YXZ'));
        avatar.setPose({h: [person.at[0], headOf(person), person.at[2], q.x, q.y, q.z, q.w], l: null, r: null}, '3d');
    };

    const avatarOf = (person) => {
        const ordinary = () => {
            const made = model.createAvatar(THREE, person.look.avatar || null, {name: person.name, seed: person.id, mode: 'npc'});
            if (person.look.costume && made.setLook) {
                made.setLook({costume: person.look.costume});
            }
            return made;
        };
        const avatar = person.figure ? createFigure(THREE, person.figure, {model: model, name: person.name, seed: person.id,
            ordinary: ordinary, onReady: (came) => {
                if (!came) {
                    placeHead(avatar, Object.assign({}, person, {figure: null}));
                    if (options.onBroken) {
                        options.onBroken(person.name, person.figure.name);
                    }
                }
            }}) : ordinary();
        if (avatar.setGround) {
            avatar.setGround(person.floor);
        }
        if (person.seated && avatar.sit) {
            avatar.sit({position: person.at, yaw: person.yaw * Math.PI / 180 + Math.PI});
        }
        placeHead(avatar, person);
        avatar.group.userData.vrroomCharacter = person.id;
        return avatar;
    };

    return {
        group: group,

        /**
         * Draw the room's people as the document has them: a person whose place, look or patrol changed is drawn
         * again, one removed is taken away, the others are left as they are.
         *
         * @param {Object|null} scene The scene being edited.
         * @param {Object[]} spots The room's spots.
         * @param {Object[]} figures The room's figures.
         * @returns {Promise}
         */
        sync(scene, spots, figures) {
            const people = peopleOf(scene, spots, figures);
            const mine = ++token;
            const ids = new Set(people.map((p) => p.id));
            drawn.forEach((entry, id) => {
                if (!ids.has(id)) {
                    drop(entry);
                    drawn.delete(id);
                }
            });
            const todo = people.filter((p) => {
                const key = JSON.stringify(p);
                const entry = drawn.get(p.id);
                return !entry || entry.key !== key;
            });
            if (!todo.length) {
                return Promise.resolve();
            }
            const loaded = model ? Promise.resolve(model) : options.loadModel();
            return loaded.then((m) => {
                model = m;
                if (mine !== token || gone) {
                    return null;
                }
                todo.forEach((person) => {
                    const old = drawn.get(person.id);
                    if (old) {
                        drop(old);
                    }
                    const entry = {key: JSON.stringify(person), avatar: avatarOf(person), patrol: patrolOf(person)};
                    group.add(entry.avatar.group);
                    if (entry.patrol) {
                        group.add(entry.patrol);
                    }
                    drawn.set(person.id, entry);
                });
                return null;
            });
        },

        /**
         * Animate the people (idle breathing and looking round, as in the room).
         *
         * @param {number} nowms The frame's time.
         */
        update(nowms) {
            drawn.forEach((entry) => {
                if (entry.avatar && entry.avatar.update) {
                    entry.avatar.update(nowms);
                }
            });
        },

        /**
         * The people drawn, for browser tests: where each is meant to be and the box its avatar fills (the avatar moves
         * its parts, not its group, so the group's own position says nothing).
         *
         * @returns {Object[]} [{id, seated, at: [x, y, z], min: [x, y, z]|null, max: [x, y, z]|null}]
         */
        list() {
            const out = [];
            drawn.forEach((entry, id) => {
                const person = JSON.parse(entry.key);
                entry.avatar.group.updateMatrixWorld(true);
                const box = new THREE.Box3().setFromObject(entry.avatar.group);
                const empty = box.isEmpty();
                out.push({id: id, seated: person.seated, at: person.at, min: empty ? null : box.min.toArray(),
                    max: empty ? null : box.max.toArray()});
            });
            return out;
        },

        /**
         * Take every person away and free what they hold.
         */
        dispose() {
            gone = true;
            drawn.forEach(drop);
            drawn.clear();
            dotgeometry.dispose();
            material.dispose();
            linematerial.dispose();
        },
    };
};
