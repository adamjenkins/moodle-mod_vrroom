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
 * Carrying in the list view (room mechanics): each carried_into rule, and each collect task counted in a zone, whose
 * thing can be carried (a prop, or a thing of its own) gets a button
 * ("Carry Log to Fire pit", or the rule's own label) that records what walking it there records, a took and a carried
 * naming one free piece. The same rules count it: the piece must be taken again after its last delivery, min_interval,
 * a meter's max_rate, and a used-up piece is not free until it is back (the server refuses it as well). So the list
 * view does what the 3D room does, and no faster.
 *
 * Dependency-free, so that node --test loads it.
 *
 * @module     vrroomruntime_builtin/listcarry
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {thingOf, usedUp} from 'vrroomruntime_builtin/deliveries';

/**
 * Whether a prop's physics make it something to pick up and carry (as physics.js and scene_validator decide).
 *
 * @param {*} physics
 * @returns {boolean}
 */
export const carryable = (physics) => !!physics && typeof physics === 'object' && !physics.plate
    && (physics.body ?? 'dynamic') === 'dynamic' && (physics.carry ?? true) !== false;

/**
 * A carryable prop's pieces: its own id, then <id>#1 .. #(count - 1) for a set.
 *
 * @param {Object} prop
 * @returns {string[]}
 */
export const piecesOf = (prop) => {
    const set = prop.physics && typeof prop.physics.set === 'object' && prop.physics.set ? prop.physics.set : null;
    const count = set ? Math.max(1, Math.floor(Number(set.count) || 1)) : 1;
    const pieces = [String(prop.id)];
    for (let n = 1; n < count; n++) {
        pieces.push(`${prop.id}#${n}`);
    }
    return pieces;
};

/**
 * The list view's carrying actions: one per thing and zone of a carried_into rule or a collect task counted in a zone
 * ("into"), whose thing is a carryable prop or interactable of a room that has the zone. A rule's label names its button.
 *
 * @param {Object} graph The activity's graph.
 * @param {Object[]} scenes The rooms (props, interactables, zones).
 * @returns {Object[]} [{rule, thing, thingname, zone, zonename, scene, label, pieces, respawn}]
 */
export const carryActions = (graph, scenes) => {
    const actions = [];
    const seen = new Set();
    const wanted = [];
    (Array.isArray(graph && graph.rules) ? graph.rules : []).forEach((rule) => {
        const on = rule && rule.on;
        if (on && on.on === 'carried_into' && typeof on.object === 'string' && typeof on.zone === 'string') {
            wanted.push({rule: String(rule.id || ''), object: on.object, zone: on.zone, label: on.label});
        }
    });
    (Array.isArray(graph && graph.objectives) ? graph.objectives : []).forEach((o) => {
        if (o && o.type === 'collect' && typeof o.into === 'string' && o.into !== '' && Array.isArray(o.targets)) {
            o.targets.filter((t) => typeof t === 'string').forEach((t) => wanted.push({rule: '', object: t, zone: o.into}));
        }
    });
    wanted.forEach((on) => {
        const thing = thingOf(on.object);
        (Array.isArray(scenes) ? scenes : []).forEach((scene) => {
            const prop = [scene.props, scene.interactables].flatMap((list) => (Array.isArray(list) ? list : []))
                .find((p) => p && String(p.id) === thing);
            const zone = (Array.isArray(scene.zones) ? scene.zones : []).find((z) => z && String(z.id) === on.zone);
            const key = `${scene.id}|${thing}|${on.zone}`;
            if (!prop || !zone || !carryable(prop.physics) || seen.has(key)) {
                return;
            }
            seen.add(key);
            const all = piecesOf(prop);
            const every = prop.physics.respawn && Number(prop.physics.respawn.every);
            actions.push({
                rule: on.rule,
                thing,
                thingname: String(prop.name || thing),
                zone: on.zone,
                zonename: String(zone.name || on.zone),
                scene: scene.id === undefined ? null : String(scene.id),
                label: typeof on.label === 'string' ? on.label.trim() : '',
                // A rule on one piece (<id>#<n>) is carried with that piece only.
                pieces: on.object.includes('#') ? all.filter((p) => p === on.object) : all,
                respawn: Number.isFinite(every) && every > 0 ? every : null,
            });
        });
    });
    return actions;
};

/**
 * The first piece of an action that is not used up now, or null when none is free.
 *
 * @param {Object} action A carryActions() action.
 * @param {Map} gone piece => when it comes back (deliveries usedUp()).
 * @returns {string|null}
 */
export const freePiece = (action, gone) => action.pieces.find((piece) => !gone.has(piece)) || null;

/**
 * Whether an action's button is there now: not for a thing or a place that is hidden, nor one whose task is still locked.
 * The list would tell what is still to come.
 *
 * @param {Object} session The session (isLocked).
 * @param {Object} action A carryActions() action.
 * @param {Set} hidden Ids of what is hidden, with what lies on it (lieswith.js hiddenWith()).
 * @returns {boolean}
 */
export const carryShown = (session, action, hidden) => !hidden.has(action.thing) && !hidden.has(action.zone)
    && !session.isLocked('took', 'object', action.thing, action.pieces[0])
    && !session.isLocked('carried', 'zone', action.zone, action.pieces[0]);

/**
 * Carry one free piece of an action: record took then carried, as walking it there does.
 *
 * @param {Object} session The session (record, getState, local, allEvents, attemptSeconds).
 * @param {Object} action A carryActions() action.
 * @param {Object[]} actions Every action (for the pieces and respawns of the room).
 * @returns {Object} {status, piece}: status 'none' (no piece free), 'locked' or 'closed' (nothing recorded), 'refused'
 *     (recorded, did not count: too soon), else the carried event's status ('applied' when it moved a task on,
 *     'ignored' when it only fired the room's rule)
 */
export const carryOnce = (session, action, actions) => {
    const pieces = Array.from(new Set(actions.flatMap((a) => a.pieces)));
    const respawns = new Map(actions.map((a) => [a.thing, a.respawn]));
    const gone = usedUp(session.local.effects, session.allEvents(), pieces, (thing) => respawns.get(thing) ?? null,
        session.attemptSeconds());
    const piece = freePiece(action, gone);
    if (!piece) {
        return {status: 'none', piece: null};
    }
    const took = session.record('took', 'object', action.thing, action.scene, piece);
    if (took === 'locked' || took === 'closed') {
        return {status: took, piece};
    }
    return {status: session.record('carried', 'zone', action.zone, action.scene, piece), piece};
};
