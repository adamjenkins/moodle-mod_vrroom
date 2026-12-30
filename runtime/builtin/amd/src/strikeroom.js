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
// along with Moodle.  If not, see <http://www.gnu.org/licenses/>.


/**
 * The lightning of the room one is in: its strikes (strikes.js) joined to the story, to the others in a live room and to a visit
 * that goes on after a reload.
 *
 * A strike one's own story calls is told to the others in a live room as a shared value of the room, "bolt:<place>": the
 * server's second it came down (counted from DAY_EPOCH). They see it; it is no step of theirs.
 *
 * @module     vrroomruntime_builtin/strikeroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {spelledOut} from 'vrroomruntime_builtin/shuffles';
import {createDirector, createStrikes, strikeEvent} from 'vrroomruntime_builtin/strikes';
import {DAY_EPOCH} from 'vrroomruntime_builtin/live/worldsync';

/** @var {string} What the shared value of a strike begins with. */
const KEY = 'bolt:';

/** @var {number} Seconds after which a strike of somebody else is over: whoever comes later does not see it. */
const FRESH = 5;

/**
 * Whether tasks or rules wait for a strike.
 *
 * @param {Object|null} graph The activity's graph.
 * @param {string} event strikeEvent().
 * @returns {boolean}
 */
export const waitsForStrike = (graph, event) => JSON.stringify([(graph && graph.objectives) || [], (graph && graph.rules) || []])
    .includes(JSON.stringify(event));

/**
 * Whether a strike is part of the story: a task or rule waits for it, or a rule calls one there.
 *
 * @param {Object|null} graph The activity's graph.
 * @param {string} id The place.
 * @returns {boolean}
 */
export const isStoryStrike = (graph, id) => waitsForStrike(graph, strikeEvent(id))
    || ((graph && Array.isArray(graph.rules)) ? spelledOut(graph).rules : [])
        .flatMap((rule) => (Array.isArray(rule.actions) ? rule.actions : []))
        .some((action) => action && ['strike', 'draw'].includes(action.do) && action.target === id);

/**
 * What the effects of an attempt so far leave to do for a room drawn now: which places draw, and the strikes that have not come
 * yet though the story waits for them.
 *
 * @param {Object[]} effects session.standing().
 * @param {Function} waits (place id) Whether the story waits for the strike there and it has not come.
 * @returns {Object[]} Effects to run, strike and draw
 */
export const strikesLeft = (effects, waits) => {
    const left = new Map();
    effects.filter((effect) => effect.do === 'draw').forEach((effect) => left.set(`draw ${effect.target}`,
        {...effect, next: effect.next === true && waits(effect.target)}));
    effects.filter((effect) => effect.do === 'strike' && waits(effect.target))
        .forEach((effect) => left.set(`strike ${effect.target}`, effect));
    return Array.from(left.values());
};

/**
 * The strikes of a story for the list view: they come as in the room, and those of the story are said.
 *
 * @param {Object[]} scenes The activity's rooms.
 * @param {Object} env {graph, standing(), events(), record(event id, scene id), now() (seconds), storm(), say(name)}
 * @returns {Object|null} {update(), run(effect)}, or null when no strike is part of the story
 */
export const createListStrikes = (scenes, env) => {
    const hasStruck = (event) => env.events().some((one) => one.verb === 'interacted' && String(one.id) === event);
    const waits = (id) => waitsForStrike(env.graph, strikeEvent(id)) && !hasStruck(strikeEvent(id));
    const rooms = scenes.map((scene) => {
        const all = scene.strikes && Array.isArray(scene.strikes.places) ? scene.strikes.places : [];
        const places = all.filter((place) => isStoryStrike(env.graph, place.id));
        return places.length ? createDirector({...scene.strikes, places: places}, {
            now: env.now, storm: env.storm, feet: () => [], spotOf: () => [0, 0, 0],
            show: (place) => env.say(place.name || place.id),
            record: (event) => {
                if (waitsForStrike(env.graph, event) && !hasStruck(event)) {
                    env.record(event, scene.id);
                }
            },
        }) : null;
    }).filter(Boolean);
    const run = (effect) => rooms.forEach((room) => (effect.do === 'strike' ? room.strike(effect.target)
        : room.draw(effect.target, effect.on, effect.next)));
    strikesLeft(env.standing(), waits).forEach(run);
    return rooms.length ? {update: () => rooms.forEach((room) => room.update()), run: run} : null;
};

/**
 * The strikes of whatever room is shown.
 *
 * @param {Object} THREE three.js.
 * @param {Object} env {graph, standing() (the attempt's effects), events() (its events), record(event id), serverNow() (seconds),
 *     storm() (whether there is one now), feet() (where everybody stands in the room, oneself first), floorAt(x, z, y),
 *     reduced(), thunder(url) (gives play(metres)), isShared() (a live room with others), isAuthority(), share(key, value)}
 * @returns {Object}
 */
export const createStrikeRoom = (THREE, env) => {
    let strikes = null;
    let root = null;
    let ids = new Set();
    // The strikes told in this live room: place => second.
    const told = new Map();
    const second = () => Math.floor(env.serverNow()) - DAY_EPOCH;
    const hasStruck = (event) => env.events().some((one) => one.verb === 'interacted' && String(one.id) === event);
    // Said again and again only where a rule wants each of them.
    const again = (event) => ((env.graph && env.graph.rules) || []).some((rule) => rule.once === false && rule.on
        && JSON.stringify(rule.on).includes(JSON.stringify(event)));
    const nodeOf = (model, name) => model.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name)) || null;
    const leave = () => {
        if (strikes) {
            strikes.dispose();
        }
        strikes = null;
        ids = new Set();
    };
    const run = (effect) => {
        if (!strikes) {
            return;
        }
        if (effect.do === 'strike') {
            strikes.strike(effect.target);
        } else {
            strikes.draw(effect.target, effect.on, effect.next);
        }
    };
    const take = (id, at) => {
        // The same one again, or another in the same place at once: one is enough to see.
        if (told.has(id) && at < told.get(id) + FRESH) {
            return;
        }
        told.set(id, at);
        if (strikes && Math.abs(second() - at) <= FRESH) {
            strikes.seen(id);
        }
    };

    return {
        /**
         * A room is shown.
         *
         * @param {Object} handle Its handle {root, objectOf(id), environment: {model}}.
         * @param {Object|null} doc Its scene.
         */
        enter: (handle, doc) => {
            leave();
            const own = doc && doc.strikes && Array.isArray(doc.strikes.places) && doc.strikes.places.length ? doc.strikes : null;
            if (!own) {
                return;
            }
            root = handle.root;
            ids = new Set(own.places.map((place) => place.id));
            const stays = new Set(own.places.filter((place) => place.stays).map((place) => strikeEvent(place.id)));
            const model = (handle.environment || {}).model || null;
            // A station is struck in its middle, at its foot.
            const zones = new Map((Array.isArray(doc.zones) ? doc.zones : []).map((zone) => [zone.id, zone]));
            const places = own.places.map((place) => {
                const zone = place.thing ? zones.get(place.thing) : null;
                return zone ? {...place, at: [zone.center[0], zone.center[1] - zone.size[1] / 2, zone.center[2]]} : place;
            });
            strikes = createStrikes(THREE, {...own, places: places}, {
                parent: root,
                now: env.serverNow,
                storm: env.storm,
                reduced: env.reduced,
                shared: env.isShared,
                feet: () => env.feet().filter(Boolean).map((foot) => root.localToWorld(new THREE.Vector3(...foot)).toArray()),
                floorAt: env.floorAt,
                objectOf: (place) => (place.thing ? handle.objectOf(place.thing) : (model && nodeOf(model, place.node))) || null,
                thunder: env.thunder((doc.environment || {}).thunder || null),
                hasStruck: hasStruck,
                compile: env.compile,
                record: (event) => {
                    const wanted = stays.has(event) || waitsForStrike(env.graph, event);
                    if (wanted && (!hasStruck(event) || again(event))) {
                        env.record(event);
                    }
                },
                tell: (id) => {
                    if (env.isShared()) {
                        const at = second();
                        told.set(id, at);
                        env.share(KEY + id, at);
                    }
                },
            });
            strikesLeft(env.standing(), (id) => waitsForStrike(env.graph, strikeEvent(id)) && !hasStruck(strikeEvent(id)))
                .forEach(run);
        },
        leave: leave,
        /** A frame. */
        update: () => {
            if (strikes) {
                strikes.update();
            }
        },
        /** A rule's effect, strike or draw. */
        run: run,
        /** What state() of strikes.js says, for tests. */
        state: () => (strikes ? strikes.state() : []),
        /**
         * The strikes just told, as values of the room's shared state (its driver sends them).
         *
         * @returns {Object}
         */
        sharedKeys: () => Object.fromEntries(Array.from(told).filter(([, at]) => second() - at <= FRESH)
            .map(([id, at]) => [KEY + id, at])),
        /**
         * The driver: somebody's strike.
         *
         * @param {string} key
         * @param {*} value
         * @returns {boolean} Whether it was one
         */
        onShared: (key, value) => {
            if (!key.startsWith(KEY)) {
                return false;
            }
            const id = key.slice(KEY.length);
            if (ids.has(id) && Number.isInteger(value) && Math.abs(second() - value) <= FRESH) {
                take(id, value);
            }
            return true;
        },
        /**
         * Everybody: the room's shared state.
         *
         * @param {Object} state
         */
        onSharedState: (state) => Object.keys(state).filter((key) => key.startsWith(KEY)).forEach((key) => {
            const id = key.slice(KEY.length);
            if (ids.has(id) && Number.isInteger(state[key])) {
                take(id, state[key]);
            }
        }),
    };
};
