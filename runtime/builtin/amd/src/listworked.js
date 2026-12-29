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
 * The list view's things with a handle (an item's "handle"): a button for each stop, by its name, or one that sets a thing going
 * that is kept turning. Pressing it records the same as a hand on the thing in the 3D room (handlesteps.js), so tasks and rules
 * hear the same. What is kept turning runs longer here, because reading takes longer.
 *
 * @module     vrroomruntime_builtin/listworked
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {askedBy, createSteps, createTeller, handleSpec, lastDone} from 'vrroomruntime_builtin/handlesteps';

/** @var {number} So many times as long as in the 3D room a thing goes on turning. */
export const LONGER = 3;

/**
 * A thing's buttons.
 *
 * @param {Object} item The thing.
 * @returns {Object[]} [{id, name}]; none without a handle
 */
export const choicesOf = (item) => {
    const spec = handleSpec(item);
    if (!spec) {
        return [];
    }
    return spec.round ? [{id: '', name: spec.label}] : spec.stops.map((stop) => ({id: stop.id, name: stop.name}));
};

/**
 * The handles of all rooms.
 *
 * @param {Object[]} scenes The activity's rooms.
 * @param {Object} env {graph, events() → [{verb, id, scene}] since the room last started, record(event, scene id) → its status,
 *     used(id), locked(id), hidden(id), resets(), now() (ms)}
 * @returns {Object|null} {press(scene id, thing id, choice id) → 'done', 'gone' or {locked: the id that is},
 *     choices(scene id, thing id) → [{id, name, on}], update() (a few times a second)}; null when no room has any
 */
export const createListWorked = (scenes, env) => {
    const things = new Map();
    const asked = askedBy(env.graph, scenes);
    const before = env.events();
    const keyOf = (scene, id) => JSON.stringify([String(scene), String(id)]);
    let refused = '';
    scenes.forEach((scene) => (Array.isArray(scene.interactables) ? scene.interactables : []).forEach((item) => {
        const spec = handleSpec(item);
        if (!spec) {
            return;
        }
        const teller = createTeller(spec, {asked: asked, used: env.used, locked: env.locked, record: (event) => {
            if (env.record(event, scene.id) === 'locked') {
                refused = refused || event;
            }
        }});
        const steps = createSteps(spec, {tell: teller.tell, now: env.now, longer: LONGER});
        steps.stand(lastDone(spec, before.filter((event) => !event.scene || String(event.scene) === String(scene.id))));
        things.set(keyOf(scene.id, item.id), {spec: spec, teller: teller, steps: steps, hidden: env.hidden(spec.id)});
    }));
    if (!things.size) {
        return null;
    }
    let rounds = env.resets();
    // There at once; one that springs back from its only stop goes back at once too.
    const settle = ({spec, steps}) => {
        for (let i = 0; i < 3 && steps.isGoing() && !spec.round; i++) {
            steps.update(0, true);
        }
    };

    return {
        press(scene, id, choice) {
            const thing = things.get(keyOf(scene, id));
            if (!thing || env.hidden(thing.spec.id)) {
                return 'gone';
            }
            const locked = thing.teller.lockedBy();
            if (locked) {
                return {locked: locked};
            }
            refused = '';
            thing.teller.touch();
            thing.steps.choose(choice);
            settle(thing);
            return refused ? {locked: refused} : 'done';
        },

        choices(scene, id) {
            const thing = things.get(keyOf(scene, id));
            return thing ? thing.steps.choices() : [];
        },

        update() {
            const anew = env.resets() !== rounds;
            rounds = env.resets();
            things.forEach((thing) => {
                const hidden = env.hidden(thing.spec.id);
                if (anew) {
                    thing.steps.stand('');
                } else if (hidden !== thing.hidden) {
                    // One that was put away comes back as new.
                    thing.steps.leave();
                    thing.steps.stand('');
                }
                thing.hidden = hidden;
                thing.steps.update(0, true);
            });
        },
    };
};
