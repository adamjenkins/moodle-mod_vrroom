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
 * A guided tour that begins by itself (tour.js; the character's tour.begins: "arrival"): the guide opens their conversation
 * once the visitor is in the room and sees it. With a tour one must stay on, the visitor stands and the question stays until
 * it is answered; looking round always works. A reply that ends the conversation without a tour lets them go.
 *
 * It begins until an ending of the tour is recorded, after a reload as well; one that visitors may leave (own, taken) opens
 * the talk only for somebody who has not talked with the guide before. For one who is there alone, in a headset too (env.may()).
 *
 * @module     vrroomruntime_builtin/tourgreet
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** How long (s) the visitor waits for a guide who does not come into the room; then the room is as any other. */
export const GREET = Object.freeze({patience: 15});

/**
 * Who begins a tour here, if anybody.
 *
 * @param {Object[]} people The room's characters.
 * @param {Function} tourOf (character) → its tour, or null
 * @param {Function} endingsOf (character) → the endings of its ways
 * @param {Function} recorded (object id) → whether that was recorded in this attempt
 * @returns {Object|null} {id, stays}
 */
export const greeterOf = (people, tourOf, endingsOf, recorded) => {
    const found = people.map((data) => ({data: data, tour: tourOf(data)})).find(({data, tour}) => tour && tour.begins
        && !endingsOf(data).some((ending) => ending && recorded(data.id + '-' + ending))
        && (tour.along === 'stay' || !recorded(String(data.id))));
    return found ? {id: String(found.data.id), stays: found.tour.along === 'stay'} : null;
};

/**
 * The opening of a room's tour.
 *
 * @param {Object} env {who() → greeterOf() or null (once a room), may(), busy(), open(id) → whether the guide's talk opened,
 *     talking(id) → whether it is open, running() → whether a tour is on, hold(on) (the visitor stands, or no longer)}
 * @returns {Object} {update(dt), holds() → whether the visitor stands, asks(id) → whether that guide's talk cannot be closed,
 *     ended(id) (it came to an ending), free() (it never begins by itself any more), leave() (the room is left)}
 */
export const createTourGreet = (env) => {
    // {id, stays, opened, waited (s)}
    let greeter = null;
    let looked = false;
    let freed = false;

    const over = () => {
        const held = !!greeter && greeter.stays;
        greeter = null;
        if (held) {
            env.hold(false);
        }
    };

    return {
        update(dt) {
            if (freed || !env.may()) {
                over();
                return;
            }
            if (!looked) {
                looked = true;
                const found = env.who();
                greeter = found ? {id: found.id, stays: found.stays, opened: false, waited: 0} : null;
            }
            if (!greeter) {
                return;
            }
            if (env.running()) {
                // On the tour now: the ride has the visitor.
                greeter = null;
                return;
            }
            if (env.busy()) {
                return;
            }
            if (greeter.stays) {
                env.hold(true);
            }
            if (greeter.opened && !env.talking(greeter.id)) {
                if (!greeter.stays) {
                    over();
                    return;
                }
                // A film or another line took its place: it asks again.
                greeter.opened = false;
            }
            if (!greeter.opened) {
                greeter.opened = env.open(greeter.id);
                greeter.waited = greeter.opened ? 0 : greeter.waited + dt;
                if (greeter.waited > GREET.patience) {
                    over();
                }
            }
        },
        holds: () => !!greeter && greeter.stays,
        asks: (id) => !!greeter && greeter.stays && greeter.opened && greeter.id === id,
        ended(id) {
            if (greeter && greeter.id === id) {
                over();
            }
        },
        free() {
            freed = true;
            over();
        },
        leave() {
            over();
            looked = false;
        },
    };
};
