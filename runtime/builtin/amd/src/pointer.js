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
 * The pointer of a desktop or phone person in a live room (REVIEW-rods-readiness-2026-12-15 stage 3): P, or the Point
 * button shown while seated, turns it on and off. While on, it shows the point in the middle of the view (where the
 * person looks) on the table or whatever is there: a dot for oneself, and for the others a ray from one's avatar to
 * the dot (the pose's pt, live/avatars-lazy.js; drawn by live/pointmarks.js). Turning it on or off is said to screen
 * readers. Off by default, off in a headset (a hand's ray shows there), and off on leaving the room or the seat's
 * table view with nothing to point at.
 *
 * @module     vrroomruntime_builtin/pointer
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {createPointerMark} from 'vrroomruntime_builtin/live/pointmarks';

/**
 * Create the pointer.
 *
 * @param {Object} THREE three.js.
 * @param {Object} env {button (the Point button, or null), root() → the room's root Object3D (or null), surfaceAt() →
 *     [x, y, z] in room coordinates where the middle of the view meets something (or null), isLive() (in a live room),
 *     isXr(), announce(text), strings {on, off} (filled in when loaded)}.
 * @returns {Object} {active(), point(), toggle(), key(e), setSeated(seated), update(), stop(), dispose()}
 */
export const createPointer = (THREE, env) => {
    let on = false;
    let seated = false;
    let at = null;
    let mark = null;
    // Whether the button was last shown: joining or leaving the live room, or a headset, changes it as the seat does.
    let shown = null;

    /** Show the button while seated in a live room on a screen, pressed while on. */
    const showButton = () => {
        shown = seated && env.isLive() && !env.isXr();
        if (!env.button) {
            return;
        }
        env.button.classList.toggle('d-none', !shown);
        env.button.setAttribute('aria-pressed', on ? 'true' : 'false');
    };

    /**
     * Turn the pointer on or off (said to screen readers).
     *
     * @param {boolean} next
     */
    const set = (next) => {
        const want = !!next && env.isLive() && !env.isXr();
        if (want === on) {
            return;
        }
        on = want;
        if (!on) {
            at = null;
            if (mark) {
                mark.hide();
            }
        }
        showButton();
        const text = on ? env.strings.on : env.strings.off;
        if (text) {
            env.announce(text);
        }
    };

    const onButton = () => set(!on);
    if (env.button) {
        env.button.addEventListener('click', onButton);
    }
    showButton();

    return {
        /** @returns {boolean} whether the pointer is on */
        active: () => on,

        /** @returns {number[]|null} the point shown now (room coordinates), or null */
        point: () => (on && at ? at.slice() : null),

        /** Turn it on or off. */
        toggle() {
            set(!on);
        },

        /**
         * P turns it on and off (a key held down counts once).
         *
         * @param {KeyboardEvent} e
         * @returns {boolean} whether the key was taken
         */
        key(e) {
            if (e.code !== 'KeyP' || !env.isLive() || env.isXr()) {
                return false;
            }
            e.preventDefault();
            if (!e.repeat) {
                set(!on);
            }
            return true;
        },

        /**
         * Seated or not: the Point button shows while seated.
         *
         * @param {boolean} now
         */
        setSeated(now) {
            seated = !!now;
            showButton();
        },

        /**
         * Each frame: show or hide the button as the live room is joined or left, follow the middle of the view, and
         * draw one's own dot.
         */
        update() {
            if (shown !== (seated && env.isLive() && !env.isXr())) {
                // Sitting and then joining (a phone's order) changes no seat, so the seat alone cannot show it.
                showButton();
            }
            if (!on) {
                return;
            }
            if (env.isXr() || !env.isLive()) {
                set(false);
                return;
            }
            const point = env.surfaceAt();
            at = Array.isArray(point) && point.length === 3 && point.every(Number.isFinite) ? point : null;
            const root = env.root();
            if (!at || !root) {
                if (mark) {
                    mark.hide();
                }
                return;
            }
            if (!mark) {
                mark = createPointerMark(THREE);
            }
            if (mark.object.parent !== root) {
                root.add(mark.object);
            }
            mark.show(at, at);
        },

        /** Turn it off quietly (leaving a room). */
        stop() {
            on = false;
            at = null;
            if (mark) {
                mark.hide();
            }
            showButton();
        },

        dispose() {
            if (env.button) {
                env.button.removeEventListener('click', onButton);
            }
            if (mark) {
                mark.dispose();
                mark = null;
            }
        },
    };
};
