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
 * The "Open station" buttons of the list view, of a station and of a thing on its own: the first press shows what is in
 * it, the next puts it away. A thing the rules listen to is told at every press, as a click on it is in the 3D room.
 *
 * @module     vrroomruntime_builtin/listdrawer
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/**
 * Whether a rule listens to a touch of this very thing or zone.
 *
 * @param {Object} graph The activity's graph.
 * @param {string} type zone or object.
 * @param {string} id
 * @returns {boolean}
 */
const listensTo = (graph, type, id) => (graph && Array.isArray(graph.rules) ? graph.rules : []).some((rule) => {
    const on = rule && rule.on;
    return !!on && on.on === 'event' && String(on.id) === String(id) && (on.type || type) === type
        && (on.verb || 'interacted') === 'interacted';
});

/**
 * @param {Object} env {session, scenes, showLocked(station, id), readTables(body, sceneid), renderQuestions(body)}
 * @returns {Object} {station(button, quiet), item(button)}
 */
export const createDrawers = (env) => {
    const {session, scenes} = env;

    /**
     * The things a press on a station's button touches, as clicking them does in 3D: its hotspots.
     *
     * @param {string} zoneid The station's zone.
     * @param {string} sceneid Its room.
     * @returns {string[]} Their ids.
     */
    const hotspotsOf = (zoneid, sceneid) => {
        const scene = scenes.find((s) => s.id === sceneid);
        return (scene && Array.isArray(scene.interactables) ? scene.interactables : [])
            .filter((i) => i.zone === zoneid && i.kind === 'hotspot').map((i) => i.id);
    };

    // The station whose question a rule opens as its drawer is being put away: it stays open.
    let wanted = null;

    /**
     * Tell the rules of a press that puts a drawer away; of what none listens to, nothing is told.
     *
     * @param {string[][]} touched [type, id] of each thing touched.
     * @param {string} sceneid Their room.
     */
    const pressedAgain = (touched, sceneid) => touched.filter(([type, id]) => listensTo(session.graph, type, id))
        .forEach(([type, id]) => {
            session.setScene(sceneid);
            session.record('interacted', type, id, sceneid);
        });

    return {
        /**
         * A station's button.
         *
         * @param {HTMLElement} button The button.
         * @param {boolean} quiet Whether it only opens (a rule opens its question).
         */
        station(button, quiet) {
            const station = button.closest('[data-region="vrroom-station"]');
            const zoneid = button.dataset.zone;
            const sceneid = station.dataset.scene;
            const body = station.querySelector('[data-region="vrroom-station-body"]');
            if (button.getAttribute('aria-expanded') === 'true') {
                wanted = button;
                if (quiet) {
                    return;
                }
                wanted = null;
                pressedAgain([['zone', zoneid], ...hotspotsOf(zoneid, sceneid).map((id) => ['object', id])], sceneid);
                if (wanted !== button) {
                    body.hidden = true;
                    button.setAttribute('aria-expanded', 'false');
                }
                return;
            }
            if (session.isZoneLocked(zoneid)) {
                env.showLocked(station, zoneid);
                return;
            }
            station.querySelector('[data-region="vrroom-station-locked"]').hidden = true;
            // Expand first: recording may run graph effects that look at the expanded state.
            body.hidden = false;
            button.setAttribute('aria-expanded', 'true');
            session.setScene(sceneid);
            session.record('interacted', 'zone', zoneid, sceneid);
            hotspotsOf(zoneid, sceneid).forEach((id) => session.record('interacted', 'object', id, sceneid));
            env.readTables(body, sceneid);
            env.renderQuestions(body);
        },

        /**
         * The button of a thing that is in no station.
         *
         * @param {HTMLElement} button The button.
         */
        item(button) {
            const card = button.closest('[data-interactable]');
            const body = card.querySelector('[data-region="vrroom-item-body"]');
            if (button.getAttribute('aria-expanded') === 'true') {
                pressedAgain([['object', button.dataset.item]], card.dataset.scene);
                body.hidden = true;
                button.setAttribute('aria-expanded', 'false');
                return;
            }
            if (session.isObjectLocked(button.dataset.item)) {
                env.showLocked(null, button.dataset.item);
                return;
            }
            body.hidden = false;
            button.setAttribute('aria-expanded', 'true');
            session.setScene(card.dataset.scene);
            session.record('interacted', 'object', button.dataset.item, card.dataset.scene);
            env.readTables(body, card.dataset.scene);
            env.renderQuestions(body);
        },
    };
};
