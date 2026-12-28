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
 * What the rules say, play, ask and where they send the visitor while no room is to be seen: at the first loading, in an opening
 * cut scene or sweep, and while another room is built. It waits until the visitor is there and so are the room's people: a line
 * said before finds nobody to say it.
 *
 * What changes the room (shown, hidden, lit, sized) does not wait: it is done before the first picture.
 *
 * @module     vrroomruntime_builtin/unseen
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {string[]} What passes, and is lost on somebody who does not see the room yet. */
const PASSING = ['say', 'sound', 'play_media', 'open_question', 'show_item'];

/** @var {number} How long the room's people are waited for at most, in ms (their model may fail to load). */
const PATIENCE = 10000;

/**
 * What waits for the room to be seen. It begins unseen: the first room loads.
 *
 * @param {Object} env {
 *     there() → whether the visitor is in the room and sees it (loaded, no cut scene, no sweep, no other room being built),
 *     ready() → whether the room's people stand in it,
 *     has(id) → whether that person is in the room still shown,
 *     building() → whether another room is being built,
 *     seen() → called once each time a room is seen, before what waited is done,
 *     run(effect) → do it now,
 *     now() → ms (optional)}
 * @returns {Object} {leave() (another room is being built), arrive() (it takes the place of the old one), keep(effect) → whether
 *     it waits, update() (each frame), waits() → whether no room is seen}
 */
export const createUnseen = (env) => {
    const now = typeof env.now === 'function' ? env.now : () => Date.now();
    let phase = 'arriving';
    let since = null;
    let kept = [];
    return {
        leave() {
            phase = 'leaving';
            since = null;
        },
        arrive() {
            phase = 'arriving';
            since = null;
        },
        keep(effect) {
            if (effect.do === 'start_again' || (effect.do === 'teleport' && !effect.character)) {
                // One room at a time is built: the way on from there follows.
                if (!env.building()) {
                    return false;
                }
            } else if (!phase || !PASSING.includes(effect.do)
                    || (phase === 'leaving' && effect.do === 'say' && effect.target && env.has(String(effect.target)))) {
                // (Somebody of the room one still stands in says it there.)
                return false;
            }
            kept.push(effect);
            return true;
        },
        update() {
            if (!phase || !env.there()) {
                since = null;
                return;
            }
            since = since === null ? now() : since;
            if (!env.ready() && now() - since < PATIENCE) {
                return;
            }
            phase = '';
            const due = kept;
            kept = [];
            env.seen();
            due.forEach((effect) => {
                // (One of them may lead into yet another room: the rest waits for that one.)
                if (!this.keep(effect)) {
                    env.run(effect);
                }
            });
        },
        waits: () => phase !== '',
    };
};
