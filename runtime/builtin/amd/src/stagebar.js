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
 * The room's view controls: the fullscreen icon button in the HUD, and the view settings popover
 * (the gear button: reversed drag directions and the vertical lock), plus the strip under the room.
 *
 * Fullscreen covers the whole viewport (the room and the strip under it), so the HUD buttons and
 * panels stay usable. The live room panel sits above the viewport on the page; while the viewport
 * is fullscreen it is moved in under the bar (a strip of at most a third of the screen that
 * scrolls), so joining stays in reach, and put back when fullscreen ends. Once joined, the panel is
 * hidden there and the HUD's live buttons (live/hudlive) take over, so the room keeps the screen; the
 * viewport carries vrroom-fullscreen while it is fullscreen. Nothing scrolls the stage or the viewport
 * (pinScroll), so no panel opening in fullscreen can slide the room up. In fullscreen, "Hide
 * controls" (among the room's buttons, so it stays in reach) hides the bar and that panel until
 * "Show controls" or the end of fullscreen. The drag
 * settings are the user preferences mod_vrroom_invertx,
 * mod_vrroom_inverty and mod_vrroom_locky, so they apply in every VR room activity. So is the ring in the middle of
 * the picture, off until somebody turns it on (mod_vrroom_middlering).
 *
 * In a 360° photo room on a device with orientation events the bar also offers "Look around by
 * moving your phone" (controls.setMotionLook); it is not remembered, as iOS asks again each time.
 *
 * The guide to the controls (the stage's vrroom-guide region) shows the list for the device: keys
 * and mouse, the stick and taps on a touch screen, or dragging and zooming in a 360° photo. The "?"
 * button among the room's buttons opens it. It opens by itself on the first entry into a room only
 * where the shell has no coached start (vrroom-coach, coach.js): the coach's tips replace it.
 * "Got it" closes it for good (the user preference mod_vrroom_controlsseen). It also closes, without
 * being remembered, when a station's panel opens (so it never covers that panel) and on "Show me how
 * to move again" (the coach takes over). Closing gives the focus back to the "?" button.
 *
 * On a phone the room's buttons are cut down to Walk/Fly, "?", fullscreen, More and Exit; the others
 * (.vrroom-hud-extra) become labelled rows of the More menu (vrroom-moremenu, a glass popover inside
 * the stage, so it shows in fullscreen too). A row presses the hidden button it stands for. Escape
 * closes the menu, the arrow keys move between rows, and the focus goes back to More.
 *
 * Under the room, a "Scroll for more" hint shows once per visit when the page goes on below the
 * room (not in fullscreen) and goes on the first scroll.
 *
 * Moodle's dialogs (core/modal, the finish confirmation) are added to the page's body, which the
 * Fullscreen API does not show; while the viewport is fullscreen they are moved into it, so they
 * stay visible over the room.
 *
 * enterStageFullscreen() is for launch.js: on a phone, entering the room goes fullscreen straight
 * from the user's click (browsers allow fullscreen only during one).
 *
 * Where the browser has no element fullscreen (iPhone Safari) or refuses it, the viewport goes
 * "pseudo fullscreen" instead: the class vrroom-pseudo-fullscreen fixes it over the whole page, above
 * Moodle's navigation bar, footer and drawers, and the page under it stops scrolling. Both kinds count
 * as fullscreen everywhere here (vrroom-fullscreen, the HUD button, the live room panel). Pseudo
 * fullscreen adds a history entry, so the phone's back gesture leaves it rather than the page; the HUD
 * button and Escape leave it too.
 *
 * @module     vrroomruntime_builtin/stagebar
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import Log from 'core/log';
import {getStrings} from 'core/str';
import {setUserPreference} from 'core_user/repository';
import {region} from 'vrroomruntime_builtin/util';
import {motionLookAvailable} from 'vrroomruntime_builtin/controls';
import {attachScrollCue} from 'vrroomruntime_builtin/scrollcue';

/** @var {string} Preference that reverses left/right dragging. */
const PREFX = 'mod_vrroom_invertx';
/** @var {string} Preference that reverses up/down dragging. */
const PREFY = 'mod_vrroom_inverty';
/** @var {string} Preference that stops up/down dragging. */
const PREFLOCK = 'mod_vrroom_locky';
/** @var {string} Preference that shows the ring in the middle of the picture. */
const PREFRING = 'mod_vrroom_middlering';
/** @var {string} Preference set once the user has closed the guide to the controls with "Got it". */
const PREFGUIDE = 'mod_vrroom_controlsseen';
/** @var {boolean} The guide was closed with "Got it" in this page (the launch config is not reloaded). */
let guidedismissed = false;
/** @var {string} The live room panel's space below it in the page; in fullscreen it would be a dark strip under the panel. */
const LIVE_PAGE_CLASS = 'mb-3';
/** @var {string[]} Bootstrap classes of the live room panel while it is inside the fullscreen viewport. */
const LIVE_FULLSCREEN_CLASSES = ['overflow-auto', 'flex-shrink-0', 'rounded-0', 'm-0'];

/**
 * The element shown fullscreen right now, with the WebKit fallback.
 *
 * @returns {Element|null}
 */
const fullscreenElement = () => document.fullscreenElement || document.webkitFullscreenElement || null;

/**
 * Whether this browser lets a page element go fullscreen.
 *
 * @param {HTMLElement} element The element.
 * @returns {boolean}
 */
const canFullscreen = (element) => !!(document.fullscreenEnabled || document.webkitFullscreenEnabled)
    && !!(element.requestFullscreen || element.webkitRequestFullscreen);

/** @var {number} How long a fullscreen request that gives no promise may go unanswered (ms). */
const FULLSCREEN_WAIT = 1000;

/**
 * Enter fullscreen on an element.
 *
 * @param {HTMLElement} element The element.
 * @returns {Promise} Rejected when the browser refuses, or does not answer.
 */
const enterFullscreen = (element) => new Promise((resolve, reject) => {
    if (element.requestFullscreen) {
        resolve(element.requestFullscreen());
        return;
    }
    // Safari's older prefixed call gives no promise: its events tell, and no event at all counts as a refusal, or the
    // button would do nothing.
    let timer = null;
    const answered = () => {
        clearTimeout(timer);
        document.removeEventListener('webkitfullscreenchange', answered);
        document.removeEventListener('webkitfullscreenerror', answered);
        if (fullscreenElement() === element) {
            resolve();
        } else {
            reject(new Error('fullscreen refused'));
        }
    };
    document.addEventListener('webkitfullscreenchange', answered);
    document.addEventListener('webkitfullscreenerror', answered);
    timer = setTimeout(answered, FULLSCREEN_WAIT);
    element.webkitRequestFullscreen();
});

/**
 * Leave fullscreen.
 *
 * @returns {Promise}
 */
const exitFullscreen = () => Promise.resolve(
    document.exitFullscreen ? document.exitFullscreen() : document.webkitExitFullscreen()
);

/** @var {string} Class of the viewport while it covers the page without the Fullscreen API. */
const PSEUDO = 'vrroom-pseudo-fullscreen';
/** @var {string} Class of <html> and <body> while a viewport is pseudo fullscreen: the page stops scrolling. */
const NOSCROLL = 'vrroom-noscroll';
/** @var {string} Event fired on the document when pseudo fullscreen starts or ends. */
const PSEUDO_CHANGE = 'vrroom-pseudofullscreenchange';
/** @var {string} Key of the history state that pseudo fullscreen adds. */
const HISTORY_KEY = 'vrroomPseudoFullscreen';
/** @var {Object|null} The pseudo fullscreen now: {viewport, onPop, onKey}. */
let pseudo = null;

/**
 * Whether a viewport is pseudo fullscreen.
 *
 * @param {HTMLElement} viewport The viewport.
 * @returns {boolean}
 */
const isPseudo = (viewport) => !!pseudo && pseudo.viewport === viewport;

/**
 * Whether a viewport is fullscreen, by the Fullscreen API or pseudo fullscreen.
 *
 * @param {HTMLElement} viewport The viewport.
 * @returns {boolean}
 */
const isViewportFullscreen = (viewport) => fullscreenElement() === viewport || isPseudo(viewport);

/**
 * Tell the stage bars that pseudo fullscreen started or ended.
 */
const firePseudoChange = () => {
    document.dispatchEvent(new CustomEvent(PSEUDO_CHANGE));
};

/**
 * Leave pseudo fullscreen.
 *
 * @param {boolean} back Go back over the history entry it added (the user left it with a button or
 *     Escape). False when the back gesture already did, or when the page may be navigating away.
 */
const leavePseudo = (back) => {
    if (!pseudo) {
        return;
    }
    const {viewport, onPop, onKey} = pseudo;
    pseudo = null;
    viewport.classList.remove(PSEUDO);
    document.documentElement.classList.remove(NOSCROLL);
    document.body.classList.remove(NOSCROLL);
    window.removeEventListener('popstate', onPop);
    document.removeEventListener('keydown', onKey);
    const ours = !!(window.history.state && window.history.state[HISTORY_KEY]);
    if (ours && back) {
        window.history.back();
    } else if (ours) {
        // No going back while the page may be leaving: just drop the mark from the entry.
        window.history.replaceState(null, '');
    }
    firePseudoChange();
};

/**
 * Cover the page with the viewport (pseudo fullscreen): for browsers without element fullscreen
 * (iPhone Safari) or when they refuse it.
 *
 * @param {HTMLElement} viewport The viewport.
 */
const enterPseudo = (viewport) => {
    if (isPseudo(viewport)) {
        return;
    }
    leavePseudo(false);
    // The phone's back gesture leaves the room's fullscreen, not the page.
    const onPop = () => leavePseudo(false);
    // Escape leaves it, unless a dialog or panel in the room used the key first.
    const onKey = (e) => {
        if (e.key === 'Escape' && !e.defaultPrevented) {
            leavePseudo(true);
        }
    };
    pseudo = {viewport, onPop, onKey};
    viewport.classList.add(PSEUDO);
    document.documentElement.classList.add(NOSCROLL);
    document.body.classList.add(NOSCROLL);
    try {
        window.history.pushState({[HISTORY_KEY]: true}, '');
    } catch (e) {
        Log.debug(e);
    }
    window.addEventListener('popstate', onPop);
    document.addEventListener('keydown', onKey);
    firePseudoChange();
};

/**
 * Go fullscreen on a viewport: by the Fullscreen API when the browser has it and allows it,
 * otherwise pseudo fullscreen.
 *
 * @param {HTMLElement} viewport The viewport.
 * @returns {Promise<boolean>} Always true: one way or the other the viewport covers the screen.
 */
const enterViewportFullscreen = (viewport) => {
    if (isViewportFullscreen(viewport)) {
        return Promise.resolve(true);
    }
    if (!canFullscreen(viewport)) {
        enterPseudo(viewport);
        return Promise.resolve(true);
    }
    return enterFullscreen(viewport).then(() => true).catch((error) => {
        Log.debug(error);
        enterPseudo(viewport);
        return true;
    });
};

/**
 * Go fullscreen on the room's viewport (the room and the bar under it): the Fullscreen API when the
 * browser has it, otherwise (or when it refuses) pseudo fullscreen.
 *
 * Call it straight from a click handler: browsers refuse fullscreen outside a user gesture.
 *
 * @param {HTMLElement} root The viewer root.
 * @returns {Promise<boolean>} Whether the viewport is fullscreen now.
 */
export const enterStageFullscreen = (root) => {
    const viewport = region(root, 'vrroom-viewport');
    if (!viewport) {
        return Promise.resolve(false);
    }
    return enterViewportFullscreen(viewport);
};

/**
 * Whether the room's viewport is fullscreen (by the Fullscreen API or pseudo fullscreen).
 *
 * @param {HTMLElement} root The viewer root.
 * @returns {boolean}
 */
export const isStageFullscreen = (root) => {
    const viewport = region(root, 'vrroom-viewport');
    return !!viewport && isViewportFullscreen(viewport);
};

/**
 * Leave fullscreen when the room's viewport is shown that way (the room failed to open, say).
 *
 * @param {HTMLElement} root The viewer root.
 */
export const leaveStageFullscreen = (root) => {
    const viewport = region(root, 'vrroom-viewport');
    if (!viewport) {
        return;
    }
    if (isPseudo(viewport)) {
        leavePseudo(false);
    }
    if (fullscreenElement() === viewport) {
        exitFullscreen().catch((error) => Log.debug(error));
    }
};

/**
 * Whether the device's main pointer is a finger (phones and tablets).
 *
 * @returns {boolean}
 */
const isTouchDevice = () => {
    try {
        return !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    } catch (e) {
        return false;
    }
};

/**
 * Wire the guide to the controls over the stage.
 *
 * @param {HTMLElement} root The viewer root.
 * @param {Function} save save(name, on) stores a preference.
 * @param {boolean} seen The user closed the guide with "Got it" before (preference).
 * @returns {Object} {setPanorama(on), dispose()}
 */
const createGuide = (root, save, seen) => {
    const guide = region(root, 'vrroom-guide');
    const toggle = root.querySelector('[data-action="vrroom-guide-toggle"]');
    if (!guide) {
        return {setPanorama: () => null, dispose: () => null};
    }
    const overlay = region(root, 'vrroom-overlay');
    const canvas = region(root, 'vrroom-canvas');
    // The coached start replaces the guide opening by itself on the first entry.
    const coached = !!region(root, 'vrroom-coach');
    let panorama = false;
    let shownonce = false;
    let open = false;
    // Where the focus goes back to when the guide closes (the "?" button that opened it).
    let returnto = null;

    // The list for this device and room: a photo room, a touch screen, or keys and mouse.
    const showList = () => {
        let kind = isTouchDevice() ? 'touch' : 'desktop';
        if (panorama) {
            kind = 'panorama';
        }
        guide.querySelectorAll('[data-guide]').forEach((list) => {
            list.classList.toggle('d-none', list.dataset.guide !== kind);
        });
    };
    const setOpen = (show, focus) => {
        open = !!show;
        guide.classList.toggle('d-none', !open);
        if (toggle) {
            toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
        }
        if (open && focus) {
            const done = guide.querySelector('[data-action="vrroom-guide-done"]');
            if (done) {
                // No scrolling: the stage must never move under the room (in fullscreen too).
                done.focus({preventScroll: true});
            }
        }
    };
    const giveBackFocus = () => {
        const target = returnto && root.contains(returnto) && returnto.offsetParent !== null ? returnto : canvas;
        returnto = null;
        if (target) {
            target.focus({preventScroll: true});
        }
    };
    const dismiss = () => {
        setOpen(false);
        if (!seen && !guidedismissed) {
            save(PREFGUIDE, true);
        }
        seen = true;
        guidedismissed = true;
        giveBackFocus();
    };
    const onGuideClick = (e) => {
        if (e.target.closest('[data-action="vrroom-guide-done"]')) {
            e.preventDefault();
            dismiss();
        } else if (e.target.closest('[data-action="vrroom-coach-replay"]')) {
            // The coach (listening on the root) shows its tips again; the guide makes way, not remembered.
            setOpen(false);
            returnto = null;
            if (canvas) {
                canvas.focus({preventScroll: true});
            }
        }
    };
    const onGuideKey = (e) => {
        if (e.key === 'Escape') {
            e.preventDefault();
            dismiss();
        }
    };
    const onToggle = (e) => {
        e.preventDefault();
        showList();
        if (open) {
            setOpen(false);
            giveBackFocus();
            return;
        }
        returnto = toggle;
        setOpen(true, true);
    };
    guide.addEventListener('click', onGuideClick);
    guide.addEventListener('keydown', onGuideKey);
    if (toggle) {
        toggle.addEventListener('click', onToggle);
    }
    // A station's panel opening closes the guide (not remembered): the panel comes first.
    const observer = overlay && typeof MutationObserver !== 'undefined' ? new MutationObserver(() => {
        if (open && overlay.childElementCount > 0) {
            setOpen(false);
        }
    }) : null;
    if (observer) {
        observer.observe(overlay, {childList: true});
    }

    return {
        /**
         * Show the list for the current kind of room; the first call opens the guide unless the
         * user closed it with "Got it" before.
         *
         * @param {boolean} on Whether the current room is a 360° photo.
         */
        setPanorama(on) {
            panorama = !!on;
            showList();
            if (!shownonce) {
                shownonce = true;
                if (!seen && !guidedismissed && !coached) {
                    setOpen(true, false);
                }
            }
        },

        /** Close the guide and remove the listeners. */
        dispose() {
            setOpen(false);
            guide.removeEventListener('click', onGuideClick);
            guide.removeEventListener('keydown', onGuideKey);
            if (toggle) {
                toggle.removeEventListener('click', onToggle);
            }
            if (observer) {
                observer.disconnect();
            }
        },
    };
};

/**
 * Put a label on an icon button: its hidden text (or its whole text without one) and its tooltip.
 *
 * @param {HTMLElement} button The button.
 * @param {HTMLElement|null} label Its visually hidden label, if it has one.
 * @param {string} text The label.
 */
const setLabel = (button, label, text) => {
    if (label) {
        label.textContent = text;
        button.setAttribute('title', text);
    } else {
        button.textContent = text;
    }
};

/**
 * Wire the view settings popover: the gear button opens and closes it; Escape, its Close button
 * and a click elsewhere in the room close it, and the focus goes back to the gear button.
 *
 * @param {HTMLElement} root The viewer root.
 * @returns {Object} {dispose()}
 */
const createSettings = (root) => {
    const popover = region(root, 'vrroom-settings');
    const toggle = root.querySelector('[data-action="vrroom-settings-toggle"]');
    const stage = region(root, 'vrroom-stage');
    if (!popover || !toggle || !stage) {
        return {dispose: () => null};
    }
    const setOpen = (open, refocus) => {
        popover.classList.toggle('d-none', !open);
        toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
        if (open) {
            const first = popover.querySelector('input:not([disabled]), button');
            if (first) {
                first.focus({preventScroll: true});
            }
        } else if (refocus) {
            // On a phone the gear is a row of the More menu: the focus goes back to More.
            const more = root.querySelector('[data-action="vrroom-more-toggle"]');
            const target = toggle.offsetParent === null && more && more.offsetParent !== null ? more : toggle;
            target.focus({preventScroll: true});
        }
    };
    const isOpen = () => !popover.classList.contains('d-none');
    const onToggle = (e) => {
        e.preventDefault();
        setOpen(!isOpen(), true);
    };
    const onPopoverClick = (e) => {
        if (e.target.closest('[data-action="vrroom-settings-close"]')) {
            e.preventDefault();
            setOpen(false, true);
        }
    };
    const onKey = (e) => {
        if (e.key === 'Escape' && isOpen()) {
            e.preventDefault();
            setOpen(false, true);
        }
    };
    const onStageDown = (e) => {
        if (isOpen() && !popover.contains(e.target) && !toggle.contains(e.target)) {
            setOpen(false, false);
        }
    };
    toggle.addEventListener('click', onToggle);
    popover.addEventListener('click', onPopoverClick);
    popover.addEventListener('keydown', onKey);
    stage.addEventListener('pointerdown', onStageDown);
    return {
        /** Close the popover and remove the listeners. */
        dispose() {
            setOpen(false, false);
            toggle.removeEventListener('click', onToggle);
            popover.removeEventListener('click', onPopoverClick);
            popover.removeEventListener('keydown', onKey);
            stage.removeEventListener('pointerdown', onStageDown);
        },
    };
};

/**
 * The label of a room button: its visually hidden text, else its tooltip, else its text.
 *
 * @param {HTMLElement} button The button.
 * @returns {string}
 */
const labelOf = (button) => {
    const hidden = button.querySelector('.visually-hidden');
    return ((hidden && hidden.textContent) || button.getAttribute('title') || button.textContent || '').trim();
};

/**
 * The buttons that are rows of the More menu: the less used ones; all but the microphone while the bar is folded to its "..."
 * button for a machine somebody works at (workview.js), as styles.css hides them there.
 *
 * @param {HTMLElement} root The viewer root.
 * @param {boolean} folded Whether it is.
 * @returns {HTMLElement[]}
 */
export const menuButtons = (root, folded) => {
    const live = root.querySelector('.vrroom-hud-buttons .vrroom-hud-live');
    const isJoined = !!live && window.getComputedStyle(live).display !== 'none';
    return Array.from(root.querySelectorAll(folded ? '.vrroom-hud-buttons button' : '.vrroom-hud-buttons .vrroom-hud-extra'))
        .filter((button) => !button.classList.contains('d-none') && !button.disabled && !!button.dataset.action
            && !['vrroom-more-toggle', 'vrroom-hud-mic'].includes(button.dataset.action)
            && (isJoined || !live || !live.contains(button)));
};

/**
 * Wire the More menu: on a phone the room's less used buttons (.vrroom-hud-extra, hidden there) are
 * rows of a glass popover inside the stage. Each row has the button's icon and label and presses it.
 *
 * @param {HTMLElement} root The viewer root.
 * @returns {Object} {dispose()}
 */
const createMoreMenu = (root) => {
    const button = root.querySelector('[data-action="vrroom-more-toggle"]');
    const menu = region(root, 'vrroom-moremenu');
    const stage = region(root, 'vrroom-stage');
    if (!button || !menu || !stage) {
        return {dispose: () => null};
    }
    let open = false;
    // A long menu on a small screen scrolls: a fade and a chevron while more rows follow.
    const cue = attachScrollCue(menu);
    const rows = () => Array.from(menu.querySelectorAll('[data-more-for]'));
    const build = () => {
        menu.replaceChildren();
        menuButtons(root, stage.classList.contains('vrroom-working')).forEach((original) => {
            const row = document.createElement('button');
            row.type = 'button';
            row.className = 'vrroom-moremenu-row';
            row.dataset.moreFor = original.dataset.action;
            if (original.hasAttribute('aria-pressed')) {
                row.setAttribute('aria-pressed', original.getAttribute('aria-pressed'));
            }
            const icon = Array.from(original.querySelectorAll('svg')).find((svg) => !svg.classList.contains('d-none'));
            if (icon) {
                const copy = icon.cloneNode(true);
                copy.removeAttribute('data-region');
                copy.removeAttribute('id');
                row.appendChild(copy);
            }
            const text = document.createElement('span');
            text.textContent = labelOf(original);
            row.appendChild(text);
            menu.appendChild(row);
        });
    };
    const setOpen = (show, refocus) => {
        open = !!show;
        if (open) {
            build();
        }
        menu.classList.toggle('d-none', !open);
        button.setAttribute('aria-expanded', open ? 'true' : 'false');
        if (open) {
            const first = rows()[0];
            if (first) {
                first.focus({preventScroll: true});
            }
        } else if (refocus) {
            button.focus({preventScroll: true});
        }
    };
    const onToggle = (e) => {
        e.preventDefault();
        setOpen(!open, true);
    };
    const onMenuClick = (e) => {
        const row = e.target.closest('[data-more-for]');
        if (!row) {
            return;
        }
        e.preventDefault();
        const original = root.querySelector(`.vrroom-hud-buttons [data-action="${CSS.escape(row.dataset.moreFor)}"]`);
        setOpen(false, false);
        if (original) {
            original.click();
        }
        // When the button did not move the focus somewhere visible (a popover), it goes back to More.
        const active = document.activeElement;
        if (!active || active === document.body || active.offsetParent === null) {
            button.focus({preventScroll: true});
        }
    };
    const onMenuKey = (e) => {
        if (e.key === 'Escape') {
            e.preventDefault();
            setOpen(false, true);
            return;
        }
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') {
            return;
        }
        const list = rows();
        if (!list.length) {
            return;
        }
        e.preventDefault();
        const at = list.indexOf(document.activeElement);
        let next = 0;
        if (e.key === 'End') {
            next = list.length - 1;
        } else if (e.key === 'ArrowDown') {
            next = at < 0 ? 0 : (at + 1) % list.length;
        } else if (e.key === 'ArrowUp') {
            next = at <= 0 ? list.length - 1 : at - 1;
        }
        list[next].focus({preventScroll: true});
    };
    const onFocusOut = (e) => {
        // Tabbing out of the menu closes it.
        if (open && e.relatedTarget && !menu.contains(e.relatedTarget) && e.relatedTarget !== button) {
            setOpen(false, false);
        }
    };
    const onStageDown = (e) => {
        if (open && !menu.contains(e.target) && !button.contains(e.target)) {
            setOpen(false, false);
        }
    };
    button.addEventListener('click', onToggle);
    menu.addEventListener('click', onMenuClick);
    menu.addEventListener('keydown', onMenuKey);
    menu.addEventListener('focusout', onFocusOut);
    stage.addEventListener('pointerdown', onStageDown);
    return {
        /** Close the menu and remove the listeners. */
        dispose() {
            setOpen(false, false);
            cue.dispose();
            menu.replaceChildren();
            button.removeEventListener('click', onToggle);
            menu.removeEventListener('click', onMenuClick);
            menu.removeEventListener('keydown', onMenuKey);
            menu.removeEventListener('focusout', onFocusOut);
            stage.removeEventListener('pointerdown', onStageDown);
        },
    };
};

/** @var {string} sessionStorage key: the "Scroll for more" hint went in this visit. */
const SCROLLHINT_KEY = 'vrroom_scrollhint';
/** @var {number} Scrolls in the first moments after the room opens are the page bringing it into view (ms). */
const SCROLLHINT_GRACE = 1500;

/**
 * Wire the one-time "Scroll for more" hint under the room: shown when the page goes on below the
 * room (not in fullscreen), gone for this visit on the first scroll by the student.
 *
 * @param {HTMLElement} root The viewer root.
 * @param {HTMLElement} viewport The viewport.
 * @returns {Object} {check(), dispose()}
 */
const createScrollHint = (root, viewport) => {
    const hint = region(root, 'vrroom-scrollhint');
    let seen = false;
    try {
        seen = window.sessionStorage.getItem(SCROLLHINT_KEY) === '1';
    } catch (e) {
        seen = false;
    }
    if (!hint || seen) {
        return {check: () => null, dispose: () => null};
    }
    const stage = region(root, 'vrroom-stage');
    const since = Date.now();
    let done = false;
    let timer = null;
    const check = () => {
        if (done) {
            return;
        }
        const page = document.scrollingElement || document.documentElement;
        const below = page.scrollHeight - ((window.scrollY || page.scrollTop || 0) + window.innerHeight);
        const show = below > 48 && !isViewportFullscreen(viewport) && !!stage && !stage.classList.contains('d-none');
        hint.classList.toggle('d-none', !show);
    };
    const onScroll = () => {
        if (Date.now() - since < SCROLLHINT_GRACE || hint.classList.contains('d-none')) {
            check();
            return;
        }
        done = true;
        hint.classList.add('d-none');
        try {
            window.sessionStorage.setItem(SCROLLHINT_KEY, '1');
        } catch (e) {
            // Only for this page then.
        }
        window.removeEventListener('scroll', onScroll);
        window.removeEventListener('resize', check);
    };
    const remove = () => {
        window.removeEventListener('scroll', onScroll);
        window.removeEventListener('resize', check);
        if (timer) {
            window.clearTimeout(timer);
            timer = null;
        }
    };
    window.addEventListener('scroll', onScroll, {passive: true});
    window.addEventListener('resize', check);
    timer = window.setTimeout(() => {
        timer = null;
        check();
    }, SCROLLHINT_GRACE);
    check();
    return {
        check: check,
        /** Hide the hint and remove the listeners. */
        dispose() {
            done = true;
            hint.classList.add('d-none');
            remove();
        },
    };
};

/**
 * While the viewport is fullscreen (Fullscreen API), move Moodle's dialogs added to the page's body
 * (core/modal and its backdrop, e.g. the finish confirmation) into it: the browser shows only the
 * fullscreen element, so they would open unseen behind the room.
 *
 * @param {HTMLElement} viewport The viewport.
 * @returns {Function} Stops watching.
 */
const keepDialogsInFullscreen = (viewport) => {
    if (typeof MutationObserver === 'undefined' || !document.body) {
        return () => null;
    }
    const observer = new MutationObserver((records) => {
        if (fullscreenElement() !== viewport) {
            return;
        }
        records.forEach((record) => {
            record.addedNodes.forEach((node) => {
                if (node.nodeType !== 1 || node.parentNode !== document.body) {
                    return;
                }
                const dialog = node.matches('.modal, .modal-backdrop, [data-region="modal-container"]')
                    || !!node.querySelector('.modal');
                if (!dialog) {
                    return;
                }
                // Moving an element drops the focus inside it: give it back.
                const active = document.activeElement;
                viewport.appendChild(node);
                if (active && node.contains(active) && document.activeElement !== active) {
                    active.focus({preventScroll: true});
                }
            });
        });
    });
    observer.observe(document.body, {childList: true});
    return () => observer.disconnect();
};

/**
 * Keep the stage and the viewport from ever scrolling (focus moving into a panel, a scrollIntoView):
 * the room must never slide up under its panels, in fullscreen or not. Both clip their overflow;
 * this puts them back should a browser scroll them anyway.
 *
 * @param {HTMLElement} viewport The viewport.
 * @param {HTMLElement|null} stage The stage.
 * @returns {Function} Removes the listeners.
 */
const pinScroll = (viewport, stage) => {
    const elements = [viewport, stage].filter((element) => !!element);
    const onScroll = (e) => {
        const element = e.currentTarget;
        if (element.scrollTop || element.scrollLeft) {
            element.scrollTop = 0;
            element.scrollLeft = 0;
        }
    };
    elements.forEach((element) => element.addEventListener('scroll', onScroll));
    return () => elements.forEach((element) => element.removeEventListener('scroll', onScroll));
};

/**
 * The ring in the middle of the picture and its switch in the view settings: off until the visitor turns it on.
 *
 * @param {HTMLElement} root The viewer root.
 * @param {HTMLElement} bar The popover (or an older shell's bar) holding the checkbox.
 * @param {Object} look {middlering} from the launch config.
 * @param {Function} save save(name, on) stores a preference.
 * @returns {Object} {dispose()}
 */
export const createMiddleRing = (root, bar, look, save) => {
    const ring = root.querySelector('.vrroom-crosshair');
    const box = bar.querySelector('[data-action="vrroom-middlering"]');
    const show = (on) => ring && ring.classList.toggle('d-none', !on);
    const on = !!(look && look.middlering);
    show(on);
    if (box) {
        box.checked = on;
    }
    const onChange = (e) => {
        if (box && e.target === box) {
            show(box.checked);
            save(PREFRING, box.checked);
        }
    };
    bar.addEventListener('change', onChange);
    return {
        /** Stop listening. */
        dispose() {
            bar.removeEventListener('change', onChange);
        },
    };
};

/**
 * Wire the dragging settings in the view settings popover: reversed left/right and up/down
 * dragging, the vertical lock (user preferences) and "look around by moving your phone".
 *
 * @param {HTMLElement} root The viewer root.
 * @param {HTMLElement} bar The popover (or an older shell's bar) holding the checkboxes.
 * @param {Object} controls The controls (setInvert(), setLockY(), setMotionLook()).
 * @param {Object} look {invertx, inverty, locky} from the launch config.
 * @param {Function} save save(name, on) stores a preference.
 * @returns {Object} {setPanorama(on), dispose()}
 */
const createLookSettings = (root, bar, controls, look, save) => {
    const motionrow = region(root, 'vrroom-motionlook');
    const boxmotion = bar.querySelector('[data-action="vrroom-motionlook"]');
    const boxx = bar.querySelector('[data-action="vrroom-invertx"]');
    const boxy = bar.querySelector('[data-action="vrroom-inverty"]');
    const boxlock = bar.querySelector('[data-action="vrroom-locky"]');
    // Reversed and locked dragging: start from the stored preferences.
    const invert = {x: !!(look && look.invertx), y: !!(look && look.inverty)};
    let locky = !!(look && look.locky);
    controls.setInvert(invert.x, invert.y);
    controls.setLockY(locky);
    // Reversing up/down means nothing while up/down is locked.
    const showLock = () => {
        if (boxy) {
            boxy.disabled = locky;
        }
    };
    [[boxx, invert.x], [boxy, invert.y], [boxlock, locky]].forEach(([box, on]) => {
        if (box) {
            box.checked = on;
        }
    });
    showLock();
    const onMotion = (wanted) => {
        // Straight from the change event: iOS asks for permission only during a gesture.
        controls.setMotionLook(wanted).then((on) => {
            boxmotion.checked = on;
            return undefined;
        }).catch((error) => {
            Log.debug(error);
            boxmotion.checked = false;
        });
    };
    const onChange = (e) => {
        if (boxmotion && e.target === boxmotion) {
            onMotion(e.target.checked);
            return;
        }
        if (e.target === boxlock) {
            locky = e.target.checked;
            controls.setLockY(locky);
            showLock();
            save(PREFLOCK, locky);
            return;
        }
        if (e.target !== boxx && e.target !== boxy) {
            return;
        }
        const axisx = e.target === boxx;
        invert[axisx ? 'x' : 'y'] = e.target.checked;
        controls.setInvert(invert.x, invert.y);
        save(axisx ? PREFX : PREFY, e.target.checked);
    };
    bar.addEventListener('change', onChange);
    return {
        /**
         * Show the "look around by moving your phone" toggle (photo rooms on devices with
         * orientation events), or hide it and stop following the device.
         *
         * @param {boolean} on Whether the current room is a 360° photo.
         */
        setPanorama(on) {
            const show = !!on && !!motionrow && !!boxmotion && motionLookAvailable();
            if (motionrow) {
                motionrow.classList.toggle('d-none', !show);
            }
            if (!show) {
                if (boxmotion) {
                    boxmotion.checked = false;
                }
                controls.setMotionLook(false).catch(() => null);
            }
        },

        /** Remove the listener. */
        dispose() {
            bar.removeEventListener('change', onChange);
        },
    };
};

/**
 * Wire the view controls of the room (fullscreen, the view settings, the guide, the More menu on a
 * phone, the scroll hint under the room).
 *
 * @param {HTMLElement} root The viewer root.
 * @param {Object} controls The controls from vrroomruntime_builtin/controls (setInvert()).
 * @param {Object} look {invertx, inverty, locky, middlering} from the launch config (the user's preferences).
 * @returns {Object} {setPanorama(on), dispose()}
 */
export const createStagebar = (root, controls, look) => {
    const viewport = region(root, 'vrroom-viewport');
    // The settings popover (an older shell kept the checkboxes in the bar under the room).
    const bar = region(root, 'vrroom-settings') || region(root, 'vrroom-stagebar');
    if (!viewport || !bar) {
        return {setPanorama: () => null, dispose: () => null};
    }
    const button = root.querySelector('[data-action="vrroom-fullscreen"]');
    const buttonlabel = button ? button.querySelector('[data-region="vrroom-fullscreen-label"]') : null;
    const labels = {enter: (buttonlabel || button || {}).textContent || '', exit: '', hide: '', show: ''};
    const togglebar = root.querySelector('[data-action="vrroom-togglebar"]');
    const togglelabel = togglebar ? togglebar.querySelector('[data-region="vrroom-togglebar-label"]') : null;
    if (togglebar) {
        labels.hide = (togglelabel || togglebar).textContent;
    }
    const settings = createSettings(root);
    const liveroom = region(root, 'vrroom-liveroom');
    // Where the live room panel goes back to after fullscreen.
    let liveplace = null;
    // In fullscreen before joining, the panel is folded away behind a HUD button. The button is in the page only
    // then (its markup waits in a <template>): a live room's list view and an activity without live mode have none.
    const livejointemplate = region(root, 'vrroom-hud-livejoin-template');
    let livejoin = null;
    const setLiveOpen = (open) => {
        if (!liveroom) {
            return;
        }
        liveroom.classList.toggle('vrroom-liveroom-open', open);
        if (livejoin) {
            livejoin.setAttribute('aria-expanded', open ? 'true' : 'false');
        }
    };
    const onLiveJoin = (e) => {
        e.preventDefault();
        setLiveOpen(!!liveroom && !liveroom.classList.contains('vrroom-liveroom-open'));
    };
    // Folded: fullscreen (the panel moved in), the live room panel shown and not joined. The button comes and goes
    // with it; a closed panel starts each time.
    const syncLiveFold = () => {
        const fold = !!liveplace && !!liveroom && !!livejointemplate && !liveroom.classList.contains('d-none')
            && !viewport.classList.contains('vrroom-live-joined');
        viewport.classList.toggle('vrroom-live-folded', fold);
        if (fold && !livejoin) {
            const first = livejointemplate.content ? livejointemplate.content.firstElementChild : null;
            if (first) {
                livejoin = first.cloneNode(true);
                livejoin.addEventListener('click', onLiveJoin);
                livejointemplate.parentNode.insertBefore(livejoin, livejointemplate);
                setLiveOpen(false);
            }
        } else if (!fold && livejoin) {
            livejoin.removeEventListener('click', onLiveJoin);
            livejoin.remove();
            livejoin = null;
            setLiveOpen(false);
        }
    };
    // Joining and leaving (hudlive.js, on the viewport) and live mode turning the panel on (live/panel.js).
    const foldwatch = typeof MutationObserver === 'function' ? new MutationObserver(syncLiveFold) : null;
    if (foldwatch) {
        foldwatch.observe(viewport, {attributes: true, attributeFilter: ['class']});
        if (liveroom) {
            foldwatch.observe(liveroom, {attributes: true, attributeFilter: ['class']});
        }
    }
    const save = (name, on) => {
        Promise.resolve(setUserPreference(name, on ? 1 : 0)).catch((error) => Log.debug(error));
    };
    const lookcontrols = createLookSettings(root, bar, controls, look, save);
    const middlering = createMiddleRing(root, bar, look, save);
    const guide = createGuide(root, save, !!(look && look.controlsseen));
    const more = createMoreMenu(root);
    const scrollhint = createScrollHint(root, viewport);
    const unwatchdialogs = keepDialogsInFullscreen(viewport);
    const unpin = pinScroll(viewport, region(root, 'vrroom-stage'));

    // The live room panel: inside the viewport while it is fullscreen, in its place otherwise.
    const placeLive = (inside) => {
        if (!liveroom) {
            return;
        }
        if (inside && !liveplace && liveroom.parentNode) {
            liveplace = document.createComment('vrroom-liveroom');
            liveroom.parentNode.insertBefore(liveplace, liveroom);
            // After the bar: the tab order runs room, bar, live panel.
            viewport.appendChild(liveroom);
            liveroom.classList.remove(LIVE_PAGE_CLASS);
            liveroom.classList.add(...LIVE_FULLSCREEN_CLASSES);
            // A live room (its panel shown): folded behind the HUD's join button until that opens it.
            syncLiveFold();
        } else if (!inside && liveplace) {
            // Moving an element drops the focus inside it: give it back.
            const active = document.activeElement;
            const refocus = active && liveroom.contains(active) ? active : null;
            if (liveplace.parentNode) {
                liveplace.parentNode.insertBefore(liveroom, liveplace);
                liveplace.parentNode.removeChild(liveplace);
            }
            liveplace = null;
            syncLiveFold();
            liveroom.classList.remove(...LIVE_FULLSCREEN_CLASSES);
            liveroom.classList.add(LIVE_PAGE_CLASS);
            if (refocus && typeof refocus.focus === 'function') {
                refocus.focus({preventScroll: true});
            }
            // Back in the page with rooms still to join: a phone leaves fullscreen with the panel at the screen's
            // foot, its first room's Join under the page's sticky footer. Bring it into view, no further than needed;
            // its scroll-margin-bottom (styles.css) keeps it above that footer.
            const joinroom = !viewport.classList.contains('vrroom-live-joined') && !liveroom.classList.contains('d-none')
                ? liveroom.querySelector('[data-action="vrroom-live-joinroom"]') : null;
            if (joinroom && typeof joinroom.scrollIntoView === 'function') {
                joinroom.scrollIntoView({block: 'nearest'});
            }
        }
    };

    // Hiding the controls in fullscreen: the bar and the live room panel moved in under it.
    let hidden = false;
    const showControls = (show) => {
        hidden = !show;
        viewport.classList.toggle('vrroom-controls-hidden', hidden);
        if (togglebar) {
            togglebar.setAttribute('aria-expanded', hidden ? 'false' : 'true');
            setLabel(togglebar, togglelabel, hidden && labels.show ? labels.show : labels.hide);
        }
    };
    const onToggle = (e) => {
        e.preventDefault();
        showControls(hidden);
    };

    // Fullscreen (by the Fullscreen API or pseudo fullscreen).
    const showLabel = () => {
        const on = isViewportFullscreen(viewport);
        viewport.classList.toggle('vrroom-fullscreen', on);
        placeLive(on);
        scrollhint.check();
        if (togglebar) {
            togglebar.classList.toggle('d-none', !on);
        }
        if (!on || !togglebar) {
            showControls(true);
        }
        if (!button) {
            return;
        }
        button.setAttribute('aria-pressed', on ? 'true' : 'false');
        setLabel(button, buttonlabel, on && labels.exit ? labels.exit : labels.enter);
    };
    const onClick = (e) => {
        e.preventDefault();
        if (isPseudo(viewport)) {
            leavePseudo(true);
            return;
        }
        const action = fullscreenElement() === viewport ? exitFullscreen() : enterViewportFullscreen(viewport);
        action.catch((error) => Log.debug(error));
    };
    if (button) {
        // Every browser gets the button: without the Fullscreen API it is pseudo fullscreen.
        button.classList.remove('d-none');
        button.addEventListener('click', onClick);
        if (togglebar) {
            togglebar.addEventListener('click', onToggle);
        }
        document.addEventListener('fullscreenchange', showLabel);
        document.addEventListener('webkitfullscreenchange', showLabel);
        document.addEventListener(PSEUDO_CHANGE, showLabel);
        // Fullscreen may have started before the bar existed (entering the room on a phone).
        showLabel();
        getStrings([
            {key: 'fullscreen', component: 'vrroomruntime_builtin'},
            {key: 'exitfullscreen', component: 'vrroomruntime_builtin'},
            {key: 'hidecontrols', component: 'vrroomruntime_builtin'},
            {key: 'showcontrols', component: 'vrroomruntime_builtin'},
        ]).then(([enter, exit, hide, show]) => {
            labels.enter = enter;
            labels.exit = exit;
            labels.hide = hide;
            labels.show = show;
            showLabel();
            return undefined;
        }).catch((error) => Log.debug(error));
    }

    return {
        /**
         * Show the "look around by moving your phone" toggle (photo rooms on devices with
         * orientation events), or hide it and stop following the device.
         *
         * @param {boolean} on Whether the current room is a 360° photo.
         */
        setPanorama(on) {
            guide.setPanorama(on);
            lookcontrols.setPanorama(on);
        },

        /** Remove the listeners and leave fullscreen if the room is shown that way. */
        dispose() {
            if (foldwatch) {
                foldwatch.disconnect();
            }
            if (livejoin) {
                livejoin.removeEventListener('click', onLiveJoin);
                livejoin.remove();
                livejoin = null;
            }
            guide.dispose();
            settings.dispose();
            more.dispose();
            scrollhint.dispose();
            unwatchdialogs();
            lookcontrols.dispose();
            middlering.dispose();
            unpin();
            if (button) {
                button.removeEventListener('click', onClick);
            }
            if (togglebar) {
                togglebar.removeEventListener('click', onToggle);
                togglebar.classList.add('d-none');
            }
            showControls(true);
            document.removeEventListener('fullscreenchange', showLabel);
            document.removeEventListener('webkitfullscreenchange', showLabel);
            document.removeEventListener(PSEUDO_CHANGE, showLabel);
            if (isPseudo(viewport)) {
                leavePseudo(false);
            }
            if (fullscreenElement() === viewport) {
                exitFullscreen().catch((error) => Log.debug(error));
            }
            placeLive(false);
            if (button) {
                button.classList.add('d-none');
            }
        },
    };
};
