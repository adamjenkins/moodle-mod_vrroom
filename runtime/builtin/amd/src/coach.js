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
 * The coached first start: one glass pill low in the middle of the room with one sentence that
 * changes as the student acts ("Drag to look around" → "Click the floor to walk there" → "Walk to
 * the glowing station" → "That's it! Keep going…", which goes by itself after 9 seconds).
 *
 * The same pattern as VR Makerspace's tips. It is shown once per user: the cookie vrroom_coached=1
 * (path /, one year) is set when the first station is done or the pill's × is pressed, because
 * Moodle empties localStorage at every login. The "?" guide's "Show me how to move again" button
 * shows it again. Not in a headset (the viewer stops updating it there) and not in the list view
 * (only the 3D viewer creates it).
 *
 * Looking and moving are seen by watching the camera (yaw and position, from the viewer's frame
 * loop), counted only after the student's first own input in the room, so an opening camera sweep
 * does not count.
 *
 * While the tip says "Walk to the glowing station", options.highlightNext(true) asks the viewer to
 * make the next station's marker glow; highlightNext(false) ends it.
 *
 * @module     vrroomruntime_builtin/coach
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import Log from 'core/log';
import {getStrings} from 'core/str';
import {region} from 'vrroomruntime_builtin/util';

/** @var {string} Cookie that says the coached start was seen (Moodle wipes localStorage at login). */
const COOKIE = 'vrroom_coached';
/** @var {number} Cookie lifetime in seconds (one year). */
const COOKIE_AGE = 31536000;
/** @var {number} How long "That's it! Keep going…" stays (ms). */
const DONE_TIME = 9000;
/** @var {number} Turn, in degrees, that counts as having looked around. */
const LOOK_ANGLE = 20;
/** @var {number} Distance on the floor, in metres, that counts as having moved. */
const MOVE_DISTANCE = 0.6;
/** @var {string[]} Every tip key; the string is 'coach' + key. */
const TIPS = ['look', 'move', 'movetouch', 'station', 'stationphoto', 'done'];

/**
 * The tip to show now: a pure function of what the student has done.
 *
 * @param {Object} state What the student has done.
 * @param {boolean} state.looked The student turned the view.
 * @param {boolean} state.moved The student moved.
 * @param {number} state.stationsDone Stations done since the coach started.
 * @param {boolean} state.touch A touch screen.
 * @param {boolean} [state.panorama] A 360° photo, where nobody walks.
 * @param {boolean} [state.canDo] False when the room has nothing left to do (no station step).
 * @returns {string} 'look', 'move', 'movetouch', 'station', 'stationphoto' or 'done'.
 */
export const tipFor = ({looked, moved, stationsDone, touch, panorama = false, canDo = true}) => {
    if (!looked) {
        return 'look';
    }
    if (!moved && !panorama) {
        return touch ? 'movetouch' : 'move';
    }
    if (canDo && !(Number(stationsDone) > 0)) {
        return panorama ? 'stationphoto' : 'station';
    }
    return 'done';
};

/**
 * Whether this browser has seen the coached start (the cookie).
 *
 * @returns {boolean}
 */
export const coachSeen = () => {
    try {
        return /(?:^|;\s*)vrroom_coached=1(?:;|$)/.test(document.cookie || '');
    } catch (e) {
        return false;
    }
};

/**
 * Remember that the coached start was seen, for a year.
 */
const markSeen = () => {
    try {
        const secure = window.location.protocol === 'https:' ? '; Secure' : '';
        document.cookie = `${COOKIE}=1; path=/; max-age=${COOKIE_AGE}; SameSite=Lax${secure}`;
    } catch (e) {
        Log.debug(e);
    }
};

/**
 * Smallest difference between two angles in degrees.
 *
 * @param {number} a Degrees.
 * @param {number} b Degrees.
 * @returns {number} 0 to 180.
 */
const angleBetween = (a, b) => {
    const d = Math.abs((((a - b) % 360) + 540) % 360 - 180);
    return Number.isFinite(d) ? d : 0;
};

/**
 * Number of completed objectives and whether any is still to do.
 *
 * @param {Object} session The session.
 * @returns {Object} {done, todo}
 */
const countObjectives = (session) => {
    try {
        const state = session.getState();
        const list = (state && Array.isArray(state.objectives) ? state.objectives : [])
            .filter((o) => !(state.hidden && state.hidden.has && state.hidden.has(o.id)));
        return {
            done: list.filter((o) => o.status === 'completed').length,
            todo: list.some((o) => o.status !== 'completed'),
        };
    } catch (e) {
        return {done: 0, todo: false};
    }
};

/**
 * Create the coach over a 3D stage.
 *
 * Options: touch() → boolean (the device is a touch screen), panorama() → boolean (the room is a
 * 360° photo), highlightNext(on) (glow the next station's marker while the tip asks to walk to it).
 *
 * @param {HTMLElement} root The viewer root (holding the vrroom-coach region).
 * @param {Object} session The session (getState(), on()).
 * @param {Object} options {touch, panorama, highlightNext}
 * @returns {Object} {update(yaw, position), replay(), setRoom(), dispose()}
 */
export const createCoach = (root, session, options = {}) => {
    const pill = region(root, 'vrroom-coach');
    const text = pill ? pill.querySelector('[data-region="vrroom-coach-text"]') : null;
    const stage = region(root, 'vrroom-stage');
    const noop = {update: () => null, replay: () => null, setRoom: () => null, dispose: () => null};
    if (!pill || !text || !stage) {
        return noop;
    }
    const touch = () => {
        if (typeof options.touch === 'function' ? options.touch() : stage.classList.contains('vrroom-touch')) {
            return true;
        }
        try {
            return !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
        } catch (e) {
            return false;
        }
    };
    const panorama = () => (typeof options.panorama === 'function' ? !!options.panorama() : false);
    let strings = null;
    let active = false;
    let disposed = false;
    let looked = false;
    let moved = false;
    // The first own input of the student: from then on camera changes count.
    let started = false;
    let base = null;
    let donebase = 0;
    let cando = true;
    let tip = null;
    let glowing = false;
    let donetimer = null;

    const glow = (on) => {
        if (glowing === on) {
            return;
        }
        glowing = on;
        if (typeof options.highlightNext === 'function') {
            try {
                options.highlightNext(on);
            } catch (e) {
                Log.debug(e);
            }
        }
    };

    const hide = () => {
        active = false;
        tip = null;
        glow(false);
        if (donetimer) {
            window.clearTimeout(donetimer);
            donetimer = null;
        }
        pill.classList.add('d-none');
        stage.classList.remove('vrroom-coaching');
    };

    // Gone for good: the cookie, then hidden.
    const finish = () => {
        markSeen();
        hide();
    };

    const render = () => {
        if (!active || !strings) {
            return;
        }
        const now = tipFor({
            looked: looked,
            moved: moved,
            stationsDone: countObjectives(session).done - donebase,
            touch: touch(),
            panorama: panorama(),
            canDo: cando,
        });
        if (now === tip) {
            return;
        }
        tip = now;
        text.textContent = strings[now] || '';
        pill.dataset.tip = now;
        pill.classList.remove('d-none');
        stage.classList.add('vrroom-coaching');
        glow(now === 'station' || now === 'stationphoto');
        if (now === 'done') {
            markSeen();
            donetimer = window.setTimeout(() => {
                donetimer = null;
                hide();
            }, DONE_TIME);
        }
    };

    const begin = () => {
        if (disposed) {
            return;
        }
        const counts = countObjectives(session);
        looked = false;
        moved = false;
        started = false;
        base = null;
        tip = null;
        donebase = counts.done;
        cando = counts.todo;
        if (donetimer) {
            window.clearTimeout(donetimer);
            donetimer = null;
        }
        active = true;
        render();
    };

    // The student's own input starts the counting (not an opening camera sweep).
    const onInput = () => {
        if (active) {
            started = true;
        }
    };
    const onClick = (e) => {
        if (e.target.closest('[data-action="vrroom-coach-close"]')) {
            e.preventDefault();
            finish();
            const canvas = region(root, 'vrroom-canvas');
            if (canvas) {
                canvas.focus({preventScroll: true});
            }
        }
    };
    const onRootClick = (e) => {
        if (e.target.closest('[data-action="vrroom-coach-replay"]')) {
            e.preventDefault();
            begin();
        }
    };
    const unsubscribe = typeof session.on === 'function' ? session.on((message) => {
        if (message && message.type === 'change') {
            render();
        }
    }) : () => null;
    stage.addEventListener('pointerdown', onInput, true);
    stage.addEventListener('keydown', onInput, true);
    stage.addEventListener('wheel', onInput, {capture: true, passive: true});
    pill.addEventListener('click', onClick);
    root.addEventListener('click', onRootClick);

    getStrings(TIPS.map((key) => ({key: `coach${key}`, component: 'vrroomruntime_builtin'}))).then((texts) => {
        strings = {};
        TIPS.forEach((key, i) => {
            strings[key] = texts[i];
        });
        render();
        return undefined;
    }).catch((error) => Log.debug(error));

    if (!coachSeen()) {
        begin();
    }

    return {
        /**
         * Watch the camera (call every frame outside a headset).
         *
         * @param {number} yaw The view's yaw in degrees.
         * @param {number[]} position The standing position [x, y, z].
         */
        update(yaw, position) {
            if (!active || !Array.isArray(position)) {
                return;
            }
            if (!started || !base) {
                // Until the student acts, the view's place is the baseline.
                base = {yaw: Number(yaw) || 0, x: Number(position[0]) || 0, z: Number(position[2]) || 0};
                if (!started) {
                    return;
                }
            }
            let changed = false;
            if (!looked && angleBetween(Number(yaw) || 0, base.yaw) >= LOOK_ANGLE) {
                looked = true;
                changed = true;
            }
            if (!moved && Math.hypot((Number(position[0]) || 0) - base.x, (Number(position[2]) || 0) - base.z) >= MOVE_DISTANCE) {
                moved = true;
                // Walking turns the view too: the walk counts as looking.
                looked = true;
                changed = true;
            }
            if (changed) {
                render();
            }
        },

        /** Show it again from the start ("Show me how to move again"). */
        replay: begin,

        /** A new room: the tip may change (a photo room has no walking step). */
        setRoom() {
            if (active && tip !== 'done') {
                tip = null;
                render();
            }
        },

        /** Hide it and remove the listeners (the cookie is left as it is). */
        dispose() {
            disposed = true;
            hide();
            unsubscribe();
            stage.removeEventListener('pointerdown', onInput, true);
            stage.removeEventListener('keydown', onInput, true);
            stage.removeEventListener('wheel', onInput, {capture: true, passive: true});
            pill.removeEventListener('click', onClick);
            root.removeEventListener('click', onRootClick);
        },
    };
};
