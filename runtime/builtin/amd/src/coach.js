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
 * "Drag to look around" does not wait for ever: any key, click or tap in the room moves on to the next
 * tip, and after 8 seconds with no input the coach shows what it means (the view turns gently 15° left,
 * then right, then back, through options.look) and the tip pulses with two amber rings. With reduced
 * motion the view does not turn and the tip only turns amber. A click-to-walk or "Take me there"
 * (options.walking() while the student acts) counts as having moved.
 *
 * While a panel is open over the room (a station's panel, the progress panel, the guide, the More menu,
 * the view settings, the Exit dialog, the people list, the finish card or the intro) the stage carries
 * vrroom-panelopen and the tip is hidden; it comes back when they close.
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
/** @var {number} Time with no input on "Drag to look around" before the coach shows it (ms). */
const DEMO_WAIT = 8000;
/** @var {number} How long the shown look round lasts (ms). */
const DEMO_TIME = 1600;
/** @var {number} How far the shown look round turns each way (degrees). */
const DEMO_ANGLE = 15;
/** @var {string[]} Regions over the room that, while shown, hide the tip. */
const PANEL_REGIONS = ['vrroom-progress', 'vrroom-guide', 'vrroom-moremenu', 'vrroom-settings', 'vrroom-exitmenu',
    'vrroom-peoplepop', 'vrroom-finishcard', 'vrroom-intro'];
/** @var {number} How often whether a click could walk is looked at again (ms). */
const WALK_CHECK_EVERY = 300;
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
 * @param {boolean} [state.canWalk] False when a click could not walk now (flying, carried by an exhibit's follow view,
 *     no floor in view): then the walking tip waits, with nothing shown.
 * @returns {string} 'look', 'move', 'movetouch', 'station', 'stationphoto', 'done' or 'none' (nothing for now).
 */
export const tipFor = ({looked, moved, stationsDone, touch, panorama = false, canDo = true, canWalk = true}) => {
    if (!looked) {
        return 'look';
    }
    if (!moved && !panorama) {
        if (!canWalk) {
            return 'none';
        }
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
 * Whether the user asks for less motion.
 *
 * @returns {boolean}
 */
const reducedMotion = () => {
    try {
        return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (e) {
        return false;
    }
};

/**
 * The shown look round at a moment: left, then right, then back, eased (smooth at both ends).
 *
 * @param {number} f Fraction of the time, 0 to 1.
 * @returns {number} Degrees to add to the starting yaw (positive turns left).
 */
export const demoOffset = (f) => {
    const t = Math.max(0, Math.min(1, Number(f) || 0));
    // An eased clock, then one full sine: 0 → +A → 0 → −A → 0.
    const eased = t * t * (3 - 2 * t);
    return DEMO_ANGLE * Math.sin(eased * 2 * Math.PI);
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
 * 360° photo), highlightNext(on) (glow the next station's marker while the tip asks to walk to it),
 * look {getYaw() → degrees, setYaw(degrees)} (turns the view for the shown look round), walking() →
 * boolean (a click-to-walk or "Take me there" is on its way), panelOpen() → boolean (more panels the
 * coach cannot see), canWalk() → boolean (a click could walk now: in a walk mode, not carried by a follow view, a
 * floor in view; "Click the floor to walk there" shows only then).
 *
 * @param {HTMLElement} root The viewer root (holding the vrroom-coach region).
 * @param {Object} session The session (getState(), on()).
 * @param {Object} options {touch, panorama, highlightNext, look, walking, panelOpen, canWalk}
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
    // The look tip's wait: when the last input (or the tip) came, whether it was shown, the look round on its way.
    let idlesince = Date.now();
    let demoed = false;
    let demo = null;
    let panelopen = false;
    // Whether a click could walk (options.canWalk), looked at every WALK_CHECK_EVERY ms.
    let canwalk = true;
    let walkcheckat = 0;
    const panelregions = PANEL_REGIONS.map((name) => region(root, name)).filter((element) => !!element);
    const overlay = region(root, 'vrroom-overlay');

    // Whether anything is open over the room (then the tip is hidden and does not count the wait).
    const anyPanelOpen = () => {
        if (overlay && overlay.childElementCount > 0) {
            return true;
        }
        if (panelregions.some((element) => !element.classList.contains('d-none'))) {
            return true;
        }
        try {
            return typeof options.panelOpen === 'function' && !!options.panelOpen();
        } catch (e) {
            return false;
        }
    };

    const canWalk = () => {
        try {
            return typeof options.canWalk !== 'function' || !!options.canWalk();
        } catch (e) {
            return true;
        }
    };

    const walking = () => {
        try {
            return typeof options.walking === 'function' && !!options.walking();
        } catch (e) {
            return false;
        }
    };

    const setPulse = (on) => {
        pill.classList.remove('vrroom-coach-pulse');
        if (on) {
            // Restart the animation: a reflow between removing and adding the class.
            pill.getBoundingClientRect();
            pill.classList.add('vrroom-coach-pulse');
        }
    };

    // The look round ends (finished or cut short by the student): back to the start when it finished.
    const endDemo = (finished) => {
        if (!demo) {
            return;
        }
        if (finished && options.look && typeof options.look.setYaw === 'function') {
            try {
                options.look.setYaw(demo.yaw);
            } catch (e) {
                Log.debug(e);
            }
        }
        demo = null;
    };

    // The wait is over: turn the view to show what the tip means, then pulse (only the colour with reduced motion).
    const startDemo = () => {
        demoed = true;
        const look = options.look;
        if (reducedMotion() || !look || typeof look.getYaw !== 'function' || typeof look.setYaw !== 'function') {
            setPulse(true);
            return;
        }
        demo = {start: Date.now(), yaw: Number(look.getYaw()) || 0};
    };

    const stepDemo = () => {
        const f = (Date.now() - demo.start) / DEMO_TIME;
        if (f >= 1) {
            endDemo(true);
            setPulse(true);
            return;
        }
        try {
            options.look.setYaw(demo.yaw + demoOffset(f));
        } catch (e) {
            Log.debug(e);
            demo = null;
        }
    };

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
        endDemo(false);
        setPulse(false);
        pill.classList.add('d-none');
        stage.classList.remove('vrroom-coaching');
        stage.classList.remove('vrroom-panelopen');
        panelopen = false;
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
            canWalk: canwalk,
        });
        if (now === tip) {
            return;
        }
        tip = now;
        endDemo(false);
        setPulse(false);
        idlesince = Date.now();
        if (now === 'none') {
            // The walking tip waits until a click could walk.
            glow(false);
            pill.classList.add('d-none');
            stage.classList.remove('vrroom-coaching');
            return;
        }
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
        idlesince = Date.now();
        demoed = false;
        if (donetimer) {
            window.clearTimeout(donetimer);
            donetimer = null;
        }
        active = true;
        render();
    };

    // The student's own input starts the counting (not an opening camera sweep). Any key, click or tap
    // moves "Drag to look around" on: they have found the room answers.
    const onInput = (e) => {
        if (!active) {
            return;
        }
        started = true;
        idlesince = Date.now();
        endDemo(false);
        const closing = !!(e.target && e.target.closest && e.target.closest('[data-action="vrroom-coach-close"]'));
        if (e.type !== 'wheel' && !looked && !closing) {
            looked = true;
            render();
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
        // eslint-disable-next-line complexity
        update(yaw, position) {
            if (!active || !Array.isArray(position)) {
                return;
            }
            const open = anyPanelOpen();
            if (open !== panelopen) {
                panelopen = open;
                stage.classList.toggle('vrroom-panelopen', open);
            }
            if (Date.now() - walkcheckat >= WALK_CHECK_EVERY) {
                walkcheckat = Date.now();
                const now = canWalk();
                if (now !== canwalk) {
                    canwalk = now;
                    render();
                }
            }
            if (demo) {
                stepDemo();
            } else if (open || tip !== 'look' || demoed) {
                // The wait counts only while the look tip shows on its own.
                idlesince = Date.now();
            } else if (Date.now() - idlesince >= DEMO_WAIT) {
                startDemo();
            }
            if (!started || !base) {
                // Until the student acts, the view's place is the baseline.
                base = {yaw: Number(yaw) || 0, x: Number(position[0]) || 0, z: Number(position[2]) || 0};
                if (!started) {
                    return;
                }
            } else if (!canwalk) {
                // While a click could not walk, the place is the baseline: a sim's follow view carrying the visitor
                // moves the view, which is not the student walking. Looking round still counts.
                base.x = Number(position[0]) || 0;
                base.z = Number(position[2]) || 0;
            }
            let changed = false;
            if (!moved && walking()) {
                // A click-to-walk or "Take me there": that is moving.
                moved = true;
                looked = true;
                changed = true;
            }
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
