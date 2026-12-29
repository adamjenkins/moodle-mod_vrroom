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
 * The list view's buttons for what is done with a thing in the hand (an item's "held"), with the body (a room's "gestures") and in
 * the light of a lamp (its "shadow").
 * Pressing one records the same as doing it in the 3D room (held.js, bodymoves.js), so tasks and rules hear the same.
 *
 * To carry a thing crooked, to spill it or to hurry with it is a mistake: there is a button for it only where the author has given
 * it a name, for then the story wants it to be a choice.
 *
 * @module     vrroomruntime_builtin/listheld
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {endsWith, moveEvents, movesOf, MOVES} from 'vrroomruntime_builtin/bodymoves';
import {askedBy} from 'vrroomruntime_builtin/handlesteps';
import {heldSpec} from 'vrroomruntime_builtin/held';
import {createCaster, shadowEvents, shadowOf} from 'vrroomruntime_builtin/shadowplay';

/**
 * The buttons for what is done with a thing in the hand.
 *
 * @param {Object} item The thing.
 * @returns {Object[]} [{id, name, toggles (it stays until it is pressed again)}]
 */
export const heldChoices = (item) => {
    const spec = heldSpec(item);
    if (!spec) {
        return [];
    }
    return [
        ...spec.tips.map((tip) => ({id: `tip:${tip.way}`, name: tip.name, toggles: false})),
        ...spec.shield.map((one) => ({id: `shield:${one.side}`, name: one.name, toggles: true})),
        ...['tilted', 'spilt', 'hasty'].filter((what) => spec.names[what] && (what === 'hasty' ? spec.fast : spec.level))
            .map((what) => ({id: `held:${what}`, name: String(spec.names[what]), toggles: what === 'tilted'})),
    ];
};

/**
 * The buttons for the gestures of a room that the story waits for.
 *
 * @param {Object} scene The room.
 * @param {Function} asked handlesteps.js askedBy().
 * @param {string} zone The zone's id; '' for those that count anywhere in the room.
 * @returns {Object[]} [{id, name}]
 */
export const moveChoices = (scene, asked, zone) => movesOf(scene).filter((move) => move.zone === zone
    && moveEvents(move).some(asked)).map((move) => ({id: move.id, name: move.name}));

/**
 * The buttons for the shadow play of a room.
 *
 * @param {Object} scene The room.
 * @returns {Object[]} [{id: <thing>:near, <thing>:far, hands:one or hands:two, name}]
 */
export const shadowChoices = (scene) => {
    const spec = shadowOf(scene);
    return (spec ? spec.casters : []).flatMap((caster) => caster.ways
        .map(({way, name}) => ({id: `${caster.id}:${way}`, name: name})));
};

/**
 * What is done with things in the hand, with the body and in the light of a lamp, in all rooms.
 *
 * @param {Object[]} scenes The activity's rooms.
 * @param {Object} env {graph, events() → [{verb, id, scene}] since the room last started, record(event, scene id) → its status,
 *     used(id), locked(id), hidden(id), resets(), stop() → what a button says that ends a gesture without a name for that}
 * @returns {Object|null} As createListWorked(), with '' as the thing's id for a gesture and a shadow; null when no room has any
 */
export const createListHeld = (scenes, env) => {
    const asked = askedBy(env.graph, scenes);
    const things = new Map();
    const keyOf = (scene, id) => JSON.stringify([String(scene), String(id)]);
    let refused = '';
    let rounds = env.resets();

    // What goes on as the page was left: of some events the one recorded last.
    const lastOf = (scene, ids) => {
        const last = env.events().filter((event) => event.verb === 'interacted' && ids.includes(event.id)
            && (!event.scene || String(event.scene) === String(scene))).pop();
        return last ? last.id : '';
    };
    scenes.forEach((scene) => {
        (Array.isArray(scene.interactables) ? scene.interactables : []).forEach((item) => {
            const spec = heldSpec(item);
            if (!spec) {
                return;
            }
            const {id} = spec;
            const side = ['left', 'right'].find((one) => lastOf(scene.id, [`${id}-shield-left`, `${id}-shield-right`,
                `${id}-shield-off`]) === `${id}-shield-${one}`) || '';
            const tilted = ['', `${id}-level`].indexOf(lastOf(scene.id, [`${id}-tilted`, `${id}-spilt`, `${id}-level`])) < 0;
            things.set(keyOf(scene.id, id), {scene: scene.id, spec: spec, side: side, tilted: tilted});
        });
        movesOf(scene).filter((move) => moveEvents(move).some(asked)).forEach((move) => {
            things.set(keyOf(scene.id, `:${move.id}`), {scene: scene.id, move: move,
                on: !MOVES[move.is].moment && lastOf(scene.id, moveEvents(move)) === move.id});
        });
        const play = shadowOf(scene);
        (play ? play.casters : []).forEach((caster) => {
            const events = shadowEvents(play, caster);
            const last = events.find((event) => event.id === lastOf(scene.id, events.map((one) => one.id)));
            const thing = {scene: scene.id, play: play, caster: caster};
            thing.state = createCaster(caster.ways.map(({way}) => way), (way) => {
                const event = `${play.id}-${caster.id}-${way}`;
                if (asked(event)) {
                    record(thing, event);
                }
            });
            thing.state.restore(last ? last.way : '');
            caster.ways.forEach(({way}) => things.set(keyOf(scene.id, `:${caster.id}:${way}`), thing));
        });
    });
    if (!things.size) {
        return null;
    }

    const record = (thing, event) => {
        if (env.record(event, thing.scene) === 'locked') {
            refused = refused || event;
        }
    };
    const tell = (thing, what) => {
        const event = `${thing.spec.id}-${what}`;
        if (asked(event)) {
            record(thing, event);
        }
    };
    const shield = (thing, side) => {
        thing.side = thing.side === side ? '' : side;
        tell(thing, `shield-${thing.side || 'off'}`);
    };
    const does = {
        tip: (thing, way) => tell(thing, `tipped-${way}`),
        shield: shield,
        held: (thing, what) => {
            if (what === 'hasty') {
                tell(thing, 'hasty');
                return;
            }
            if (what === 'tilted' || !thing.tilted) {
                thing.tilted = !thing.tilted;
                tell(thing, thing.tilted ? 'tilted' : 'level');
            }
            if (what === 'spilt') {
                // Spilt, and set right again.
                tell(thing, 'spilt');
                thing.tilted = false;
                tell(thing, 'level');
            }
        },
    };
    const switchMove = (thing) => {
        const over = (one) => {
            one.on = false;
            if (asked(`${one.move.id}-over`)) {
                record(one, `${one.move.id}-over`);
            }
        };
        if (thing.on) {
            over(thing);
            return;
        }
        things.forEach((other) => other.move && other.on && other.scene === thing.scene && endsWith(other.move, thing.move)
            && over(other));
        thing.on = !MOVES[thing.move.is].moment;
        if (asked(thing.move.id)) {
            record(thing, thing.move.id);
        }
    };
    /** Everything is as at the start, without a word: the room has started again. */
    const clear = (thing) => {
        thing.on = false;
        thing.side = '';
        thing.tilted = false;
        if (thing.state) {
            thing.state.clear();
        }
    };
    // What it is done with, or towards: with that hidden there is nothing to do, and no button.
    const needs = (thing) => {
        if (thing.move) {
            return thing.move.at;
        }
        return thing.spec ? thing.spec.id : thing.caster.id;
    };
    const isGone = (thing) => !!needs(thing) && env.hidden(needs(thing));
    const seen = (thing, choice) => (isGone(thing) ? Object.assign(choice, {gone: true}) : choice);

    return {
        press(scene, id, choice) {
            const thing = things.get(keyOf(scene, id || `:${choice}`));
            if (!thing || isGone(thing)) {
                return 'gone';
            }
            refused = '';
            if (thing.move) {
                const events = moveEvents(thing.move).filter(asked);
                if (events.every((event) => env.locked(event))) {
                    return {locked: events[0]};
                }
                switchMove(thing);
                return refused ? {locked: refused} : 'done';
            }
            const [what, which] = choice.split(':');
            if (thing.state) {
                const cast = `${thing.play.id}-${what}-${which}`;
                if (asked(cast) && env.locked(cast)) {
                    return {locked: cast};
                }
                thing.state.choose(which);
                return refused ? {locked: refused} : 'done';
            }
            const event = `${id}-${{tip: 'tipped-', shield: 'shield-', held: ''}[what]}${which}`;
            const locked = [...(thing.spec.carried ? [id] : []), event]
                .find((one) => (one === id || asked(one)) && env.locked(one));
            if (locked) {
                return {locked: locked};
            }
            // One takes it up for that.
            if (thing.spec.carried && !env.used(id)) {
                record(thing, id);
            }
            does[what](thing, which);
            return refused ? {locked: refused} : 'done';
        },

        choices(scene, id) {
            if (!id) {
                const here = Array.from(new Set(things.values())).filter((thing) => String(thing.scene) === String(scene));
                const moves = here.filter((thing) => thing.move).map((thing) => seen(thing, {id: thing.move.id,
                    name: thing.on ? thing.move.after || env.stop() : thing.move.name}));
                const casts = here.filter((thing) => thing.state).flatMap((thing) => thing.caster.ways.map(({way, name}) => (
                    seen(thing, {id: `${thing.caster.id}:${way}`, name: name, on: thing.state.way() === way}))));
                return moves.concat(casts);
            }
            const thing = things.get(keyOf(scene, id));
            return thing ? [{id: `shield:${thing.side}`, on: !!thing.side}, {id: 'held:tilted', on: thing.tilted}] : [];
        },

        update() {
            const anew = env.resets() !== rounds;
            rounds = env.resets();
            things.forEach((thing) => {
                if (anew) {
                    clear(thing);
                } else if (thing.state && thing.state.way() && env.hidden(thing.caster.id)) {
                    thing.state.end();
                } else if (thing.spec && (thing.side || thing.tilted) && env.hidden(thing.spec.id)) {
                    // It is put away: what began with it has ended.
                    if (thing.side) {
                        shield(thing, thing.side);
                    }
                    if (thing.tilted) {
                        does.held(thing, 'tilted');
                    }
                }
            });
        },
    };
};
