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
 * What other people of a live room ride in (lineride.js). Everybody rides for themselves: here the boat may stand at the
 * pier while somebody else is out on the water in theirs. Their place says enough: one whose head goes along the line at
 * the height of its seat rides, and a copy of the thing goes under them. Nothing more is sent.
 *
 * @module     vrroomruntime_builtin/linecopies
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/**
 * near and level: so near the seat (m, along the floor and in height) a head is a rider's; sure: for so long (ms), and so
 * far along the line (moved, m) or still at a stop, before somebody is taken for a rider; same: the thing that stands here
 * is the one they sit in while it is no further off (m); lost: without a seat for so long (ms) they have got off; fade: how
 * long (s) a copy takes to come and go; apart: the room (m) between two beside each other; aside: how fast (m/s) one goes
 * to the side.
 */
const COPY = Object.freeze({near: 0.35, level: 0.35, sure: 500, moved: 0.15, same: 0.05, lost: 300, fade: 0.5, apart: 0.3,
    aside: 2});

const wrapped = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));

/**
 * A copy of a thing to look at: its meshes as they stand now, sharing geometry and materials; nothing clicks it.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} object The thing's Object3D.
 * @returns {Object} An Object3D.
 */
const lookalike = (THREE, object) => {
    const twins = new Map();
    const twin = (node) => {
        if (node.isSprite || node.isLight || !node.visible) {
            return null;
        }
        // What the room keeps on a thing (userData) may lead back to it, and is not the copy's.
        const kept = node.userData;
        node.userData = {};
        const copy = node.clone(false);
        node.userData = kept;
        copy.raycast = () => undefined;
        twins.set(node, copy);
        node.children.map(twin).filter(Boolean).forEach((child) => copy.add(child));
        return copy;
    };
    const copy = twin(object);
    twins.forEach((mine, node) => {
        if (node.isSkinnedMesh && node.skeleton) {
            mine.bind(new THREE.Skeleton(node.skeleton.bones.map((bone) => twins.get(bone) || bone), node.skeleton.boneInverses),
                node.bindMatrix);
        }
    });
    return copy;
};

/**
 * A copy's own materials, to fade; what a material does by its own code goes along (clone() leaves it out).
 *
 * @param {Object} material
 * @returns {Object}
 */
const fading = (material) => {
    const own = material.clone();
    own.onBeforeCompile = material.onBeforeCompile;
    own.customProgramCacheKey = material.customProgramCacheKey;
    own.transparent = true;
    return own;
};

/**
 * What the others ride in.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} env {objectOf(id) → a thing's Object3D, now() (ms), seatOf(line) → the eyes over the thing's place, turn
 *     (how fast a thing turns to its way, radians a second)}
 * @returns {Object} {see(id, head, lines) → [dx, 0, dz] or null, update(), clear()}
 */
export const createLineCopies = (THREE, env) => {
    const people = new Map();
    const up = new THREE.Vector3(0, 1, 0);
    let frame = 0;

    const setLight = (who, light) => {
        who.light = light;
        if (light >= 1 && !who.faded) {
            return;
        }
        if (!who.faded) {
            who.faded = [];
            who.copy.traverse((node) => {
                if (node.isMesh) {
                    const was = node.material;
                    node.material = Array.isArray(was) ? was.map(fading) : fading(was);
                    who.faded.push({node: node, was: was});
                }
            });
        }
        who.faded.forEach(({node, was}) => [].concat(node.material).forEach((material, i) => {
            material.opacity = [].concat(was)[i].opacity * light;
        }));
        if (light >= 1) {
            who.faded.forEach(({node, was}) => {
                [].concat(node.material).forEach((material) => material.dispose());
                node.material = was;
            });
            who.faded = null;
        }
    };

    const drop = (who) => {
        if (who.copy) {
            (who.faded || []).forEach(({node}) => [].concat(node.material).forEach((material) => material.dispose()));
            who.copy.removeFromParent();
        }
        Object.assign(who, {copy: null, faded: null, light: 0, aside: 0});
    };

    // How wide and long a thing is, as it goes (m).
    const sizeOf = (line, object) => {
        if (!line.size) {
            const still = lookalike(THREE, object);
            still.position.set(0, 0, 0);
            still.quaternion.copy(line.own || object.quaternion);
            still.updateMatrixWorld(true);
            const size = new THREE.Box3().setFromObject(still).getSize(new THREE.Vector3());
            line.size = {wide: size.x, length: size.z};
        }
        return line.size;
    };

    /**
     * The line somebody's head is on, at its seat.
     *
     * @param {number[]} head
     * @param {Object[]} lines As see() has them.
     * @param {Object} who What is known of them.
     * @returns {Object|null} {on: one of lines, place: its course's nearest()}
     */
    const seatAt = (head, lines, who) => {
        let found = null;
        lines.forEach((on) => {
            const seat = env.seatOf(on.line);
            const rough = on.line.course.nearest([head[0], head[1] - seat[1], head[2]]);
            const ahead = Math.atan2(rough.ahead[0], rough.ahead[2]);
            // A seat that is not over the middle: whichever way the thing looks now.
            const yaws = !seat[0] && !seat[2] ? [0] : (who.on === on.line ? [who.yaw] : []).concat(
                on.line.item.line.faces === false ? [0] : [ahead, ahead + Math.PI]);
            yaws.forEach((yaw) => {
                const over = new THREE.Vector3(...seat).applyAxisAngle(up, yaw);
                const point = [head[0] - over.x, head[1] - over.y, head[2] - over.z];
                const place = on.line.course.nearest(point);
                const off = Math.hypot(point[0] - place.at[0], point[2] - place.at[2]);
                if (off <= COPY.near && Math.abs(point[1] - place.at[1]) <= COPY.level && (!found || off < found.off)) {
                    found = {on: on, place: place, off: off};
                }
            });
        });
        return found;
    };

    // How many are at the same place of the line before them: the visitor, then the others by their ids.
    const placeInRow = (id, on, place, length) => {
        const isHere = (at) => Math.hypot(at[0] - place.at[0], at[2] - place.at[2]) < length;
        return (on.ridden && isHere(on.line.at) ? 1 : 0) + Array.from(people).filter(([other, who]) => other < id
            && who.on === on.line && who.at && isHere(who.at)).length;
    };

    // Seen on a line: since when, where to, and turned as the thing itself would be.
    const follow = (who, on, place, seconds) => {
        const now = env.now();
        const {line} = on;
        if (who.on !== line) {
            drop(who);
            Object.assign(who, {on: line, since: now, from: place.metres, metres: place.metres, way: 0, yaw: null});
        }
        const by = place.metres - who.metres;
        if (Math.abs(by) > 0.002) {
            // Over the end of a loop it goes on the same way.
            who.way = Math.abs(by) > 5 ? who.way : Math.sign(by);
        }
        Object.assign(who, {good: now, metres: place.metres, at: place.at});
        const isTurned = line.item.line.faces !== false;
        const want = Math.atan2(place.ahead[0] * (who.way || 1), place.ahead[2] * (who.way || 1));
        if (who.yaw === null || !isTurned) {
            const isOwn = Math.hypot(line.at[0] - place.at[0], line.at[2] - place.at[2]) < 1;
            who.yaw = !isTurned ? 0 : (isOwn && line.yaw) || want;
        } else if (who.way) {
            const most = env.turn * seconds;
            who.yaw = wrapped(who.yaw + Math.max(-most, Math.min(most, wrapped(want - who.yaw))));
        }
    };

    const isRiding = (who, place) => env.now() - who.since >= COPY.sure && (Math.abs(place.metres - who.from) > COPY.moved
        || who.on.course.stops.some((stop) => Math.hypot(stop.at[0] - place.at[0], stop.at[2] - place.at[2]) < 0.1));

    // One that comes out of the thing standing here is there at once; one in the middle of its way comes up.
    const begin = (who, object, aside) => {
        who.copy = lookalike(THREE, object);
        object.parent.add(who.copy);
        who.aside = aside;
        setLight(who, Math.hypot(who.on.at[0] - who.at[0], who.on.at[2] - who.at[2]) < 0.5 ? 1 : 0.02);
    };

    const show = (who, seconds) => {
        const {copy, on, yaw} = who;
        copy.position.set(who.at[0] + Math.cos(yaw) * who.aside, who.at[1], who.at[2] - Math.sin(yaw) * who.aside);
        copy.quaternion.setFromAxisAngle(up, yaw).multiply(on.own || new THREE.Quaternion());
        if (who.light < 1) {
            setLight(who, Math.min(1, who.light + seconds / COPY.fade));
        }
    };

    // Where they sit in it: beside the way as far as it is shown there.
    const sitting = (who) => env.sits(who.on, [who.at[0] + Math.cos(who.yaw) * who.aside, who.at[1],
        who.at[2] - Math.sin(who.yaw) * who.aside], who.yaw);

    // Off their seat: what they rode in stays where it is, and fades.
    const letGo = (who, seconds) => {
        if (env.now() - who.good < COPY.lost) {
            return;
        }
        who.at = null;
        if (who.copy) {
            const light = who.light - seconds / COPY.fade;
            if (light > 0) {
                setLight(who, light);
                return;
            }
        }
        drop(who);
        who.on = null;
    };

    return {
        /**
         * Somebody else, each frame.
         *
         * @param {string} id Who.
         * @param {number[]} head Where their head is.
         * @param {Object[]} lines [{line (lineride.js), stands (whether the thing is at a stop here), ridden (by the visitor)}]
         * @returns {number[]|null} [dx, 0, dz]: so far from there they are shown, with what they ride in.
         */
        see(id, head, lines) {
            const now = env.now();
            const who = people.get(id) || {on: null, copy: null, light: 0, aside: 0, seen: now};
            people.set(id, who);
            const seconds = Math.min(0.25, Math.max(0, (now - who.seen) / 1000));
            Object.assign(who, {seen: now, frame: frame});
            const found = seatAt(head, lines, who);
            who.seat = null;
            if (!found) {
                if (who.on) {
                    letGo(who, seconds);
                }
                return null;
            }
            const {on, place} = found;
            follow(who, on, place, seconds);
            const object = env.objectOf(on.line.item.id);
            const {wide, length} = sizeOf(on.line, object);
            const row = placeInRow(id, on, place, length);
            const own = Math.hypot(on.line.at[0] - place.at[0], on.line.at[2] - place.at[2]);
            if (!row && on.stands && !on.ridden && own < COPY.same) {
                // They sit in the one that stands here.
                drop(who);
                who.seat = isRiding(who, place) ? sitting(who) : null;
                return null;
            }
            const aside = row * (wide + COPY.apart);
            if (!who.copy) {
                if (!isRiding(who, place)) {
                    return null;
                }
                begin(who, object, aside);
            }
            const most = COPY.aside * seconds;
            who.aside += Math.max(-most, Math.min(most, aside - who.aside));
            show(who, seconds);
            who.seat = sitting(who);
            return who.aside ? [Math.cos(who.yaw) * who.aside, 0, -Math.sin(who.yaw) * who.aside] : null;
        },

        /**
         * The seat somebody else is on, as see() found them last.
         *
         * @param {string} id Who.
         * @returns {Object|null} As env.sits() gives it.
         */
        seatOf(id) {
            const who = people.get(id);
            return (who && who.seat) || null;
        },

        /** Each frame, before the others are seen: whoever was not seen in the last one is not there any more. */
        update() {
            people.forEach((who, id) => {
                if (who.frame !== frame) {
                    drop(who);
                    people.delete(id);
                }
            });
            frame++;
        },

        /** The room changes. */
        clear() {
            people.forEach(drop);
            people.clear();
        },
    };
};
