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
 * The room keeps the keyboard (the owner, 2026-12-13: Space and Tab must not go to the page, the course index or the
 * navigation while one is in the room; and there must be a way out, so nobody is locked in).
 *
 * A click in the room, or Enter or Space on the focused room, captures the keyboard; tabbing onto the room does not.
 * While captured: Tab and Shift+Tab move only among the room's own controls, keys that would scroll the page (Space,
 * the arrows, Page Up/Down, Home, End) do not, and the course index and block drawers close (without changing their
 * saved state) so they cannot cover the room or take its keys. The room's own form fields (an answer, a checkbox, a
 * select) get their keys as always, and so does a panel that scrolls (Page Up/Down and the arrows scroll it). Escape
 * first does its job in the room (a panel, a dialog, a cut scene, the room's
 * fullscreen: any handler that uses it calls preventDefault()); an Escape nothing used releases the keyboard, as does
 * the "Leave keyboard control" button in the hint, or a click outside the room. After a release the next Tab starts
 * at the top of the page (its skip link, then the navigation). WCAG 2.1.2: there is always a stated way out.
 * A finger (or a pen) captures too, but brings no hint: a phone has no keyboard to leave, and the hint would only cover
 * the room. The first key pressed in the room, outside its form fields (a phone's own keyboard types there), brings it;
 * the next touch takes it away again.
 *
 * The decisions are in keyAction() (dependency-free, so node --test loads it); createKeyCapture() wires the page.
 *
 * @module     vrroomruntime_builtin/keycapture
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {string[]} Keys whose default would scroll the page. */
export const SCROLL_KEYS = Object.freeze([' ', 'Spacebar', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
    'PageUp', 'PageDown', 'Home', 'End']);

/** @var {number} How long the hint shows in full before it fades (ms); hovering the room brings it back. */
export const HINT_MS = 4000;

/** @var {number} BACKDROP_MS How long Boost takes to close a drawer and take its backdrop away. */
export const BACKDROP_MS = 400;

/** @var {string[]} TOUCHES The pointers of a screen one touches (PointerEvent.pointerType). */
const TOUCHES = ['touch', 'pen'];

/** @var {string} What a form field is: these keep their keys. */
const FIELDS = 'input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="textbox"]';

/** @var {string} What Tab can move to in the room. */
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), ' +
    'textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), canvas[tabindex]';

/**
 * What the room does with a key press.
 *
 * @param {Object} state {captured (the room has the keyboard), where ('canvas' the room's canvas, 'field' a form field
 *     in the room, 'room' anything else in the room, 'body' nothing has focus (a click on the room that left it on the
 *     page), 'page' something outside the room), key (KeyboardEvent.key), modified (Ctrl, Alt or Meta held)}
 * @returns {string} 'capture' (take the keyboard, and keep the key from the page), 'trap' (Tab: move among the room's
 *     controls), 'still' (keep the page from scrolling; the room still gets the key), 'escape' (release unless the room
 *     used it), 'redirect' (give the key to the room's canvas, which takes focus), or 'pass' (leave it alone)
 */
export const keyAction = (state) => {
    const key = String(state.key || '');
    if (state.modified) {
        return 'pass';
    }
    if (!state.captured) {
        return state.where === 'canvas' && (key === 'Enter' || key === ' ' || key === 'Spacebar') ? 'capture' : 'pass';
    }
    if (key === 'Escape') {
        return 'escape';
    }
    if (state.where === 'page') {
        return 'pass';
    }
    if (key === 'Tab') {
        return 'trap';
    }
    if (state.where === 'body') {
        return 'redirect';
    }
    if (state.where === 'field') {
        return 'pass';
    }
    // A button in the room still presses with Space and Enter (its default); only scrolling is stopped.
    if (state.where === 'room' && (key === ' ' || key === 'Spacebar' || key === 'Enter')) {
        return 'pass';
    }
    return SCROLL_KEYS.includes(key) ? 'still' : 'pass';
};

/**
 * The next control for Tab in a list (wrapping round), from the one with focus.
 *
 * @param {number} count How many there are.
 * @param {number} index The focused one's index (-1: none).
 * @param {boolean} back Shift+Tab.
 * @returns {number}
 */
export const nextIndex = (count, index, back) => {
    if (count <= 0) {
        return -1;
    }
    if (index < 0) {
        return back ? count - 1 : 0;
    }
    return ((index + (back ? -1 : 1)) % count + count) % count;
};

/**
 * Wire the keyboard capture of a room view.
 *
 * @param {Object} env {root (the room's element: what counts as in the room), canvas, stage (where the hint goes),
 *     strings {hint, leave, on, off}, announce(text) (read by screen readers), busy() (true while something in the room
 *     will take Escape without marking it, e.g. the browser's own fullscreen), onCapture() (the room took the keyboard)}
 * @returns {Object} {captured(), capture(), release(), dispose()}
 */
export const createKeyCapture = (env) => {
    const doc = env.root.ownerDocument || document;
    let captured = false;
    let fader = null;

    const hint = doc.createElement('div');
    hint.className = 'vrroom-keycapture';
    hint.dataset.region = 'vrroom-keycapture';
    hint.hidden = true;
    const text = doc.createElement('span');
    text.textContent = env.strings.hint;
    const leave = doc.createElement('button');
    leave.type = 'button';
    leave.className = 'btn btn-sm btn-light';
    leave.textContent = env.strings.leave;
    leave.setAttribute('aria-label', env.strings.leave);
    hint.append(text, leave);
    env.stage.appendChild(hint);

    const whereOf = (target) => {
        if (!target || target === doc.body || target === doc.documentElement) {
            return 'body';
        }
        if (!env.root.contains(target)) {
            return 'page';
        }
        if (target === env.canvas) {
            return 'canvas';
        }
        return target.matches && target.matches(FIELDS) ? 'field' : 'room';
    };
    // Whether something in the room that can scroll holds the target (a panel): its keys scroll it, not the page.
    const inScroller = (target) => {
        for (let el = target; el && el !== env.root; el = el.parentElement) {
            const style = doc.defaultView.getComputedStyle(el);
            if (/(auto|scroll)/.test(style.overflowY + ' ' + style.overflowX) &&
                    (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1)) {
                return true;
            }
        }
        return false;
    };
    const focusables = () => Array.from(env.root.querySelectorAll(FOCUSABLE))
        .filter((el) => el.getClientRects().length > 0 && !el.closest('[hidden], [inert]'));

    // The room's notices sit at the bottom in the middle ("Click the floor to walk there"): on a narrow stage the hint
    // would run into them, so it moves up above them while they show. Only where hudlayout.js is not placing the foot.
    const notices = env.stage ? env.stage.querySelector('[data-region="vrroom-notices"]') : null;
    const place = () => {
        // Where hudlayout.js places the chip (the stage carries its mark), clearing it here would undo that raise.
        if (env.stage && env.stage.dataset && env.stage.dataset.vrroomHudlayout) {
            return;
        }
        hint.style.bottom = '';
        if (hint.hidden || !notices || !env.stage) {
            return;
        }
        const mine = hint.getBoundingClientRect();
        let top = Infinity;
        Array.from(notices.children).forEach((n) => {
            const r = n.getBoundingClientRect();
            if (r.width && r.left < mine.right && r.right > mine.left) {
                top = Math.min(top, r.top);
            }
        });
        if (top !== Infinity) {
            hint.style.bottom = Math.round(env.stage.getBoundingClientRect().bottom - top + 8) + 'px';
        }
    };
    const watcher = notices && typeof MutationObserver === 'function' ? new MutationObserver(place) : null;
    if (watcher) {
        watcher.observe(notices, {childList: true, subtree: true, attributes: true});
    }
    const show = () => {
        hint.hidden = false;
        place();
        hint.classList.remove('vrroom-keycapture-faded');
        clearTimeout(fader);
        fader = setTimeout(() => hint.classList.add('vrroom-keycapture-faded'), HINT_MS);
    };
    // How to leave is told once the keyboard is in use: at once for a mouse or a key, not for a finger.
    const tell = () => {
        if (hint.hidden) {
            show();
            env.announce(env.strings.on);
        }
    };
    // A key pressed in the room, outside its form fields: a keyboard after all, on a device touched until now.
    const tellOnKey = (action, where) => {
        if (captured && action !== 'escape' && where !== 'field' && where !== 'page') {
            tell();
        }
    };
    const capture = (touch = false) => {
        if (touch) {
            clearTimeout(fader);
            hint.hidden = true;
        }
        if (captured) {
            if (!touch) {
                tell();
            }
            return;
        }
        captured = true;
        if (!touch) {
            tell();
        }
        if (typeof env.onCapture === 'function') {
            env.onCapture();
        }
    };
    const release = (moveon = true) => {
        if (!captured) {
            return;
        }
        captured = false;
        clearTimeout(fader);
        hint.hidden = true;
        env.announce(env.strings.off);
        // The next Tab starts at the top of the page (its skip link, then the navigation): a blur alone leaves the
        // browser's starting point in the room, so the page itself takes the focus for a moment.
        if (moveon && doc.activeElement && env.root.contains(doc.activeElement)) {
            const body = doc.body;
            const had = body.hasAttribute('tabindex');
            if (!had) {
                body.setAttribute('tabindex', '-1');
            }
            body.focus({preventScroll: true});
            if (!had) {
                body.removeAttribute('tabindex');
            }
        }
    };

    // Where the last click in the room landed: a click on a panel's text leaves the focus on the page, and the browser
    // then scrolls that panel with Page Up/Down and the arrows.
    let pointed = null;
    const onKeyDown = (e) => {
        if (captured && pointed && pointed !== env.canvas && whereOf(e.target) === 'body' && SCROLL_KEYS.includes(e.key) &&
                inScroller(pointed)) {
            return;
        }
        const where = whereOf(e.target);
        const action = keyAction({captured: captured, where: where, key: e.key,
            modified: e.ctrlKey || e.altKey || e.metaKey});
        tellOnKey(action, where);
        if (action === 'capture') {
            e.preventDefault();
            capture();
        } else if (action === 'trap') {
            e.preventDefault();
            const list = focusables();
            const next = list[nextIndex(list.length, list.indexOf(doc.activeElement), e.shiftKey)];
            if (next) {
                next.focus({preventScroll: true});
            }
        } else if (action === 'still') {
            if (!inScroller(e.target)) {
                e.preventDefault();
            }
        } else if (action === 'redirect') {
            // Clicked into the room but the focus stayed on the page: the room takes it, and this key.
            e.preventDefault();
            env.canvas.focus({preventScroll: true});
            env.canvas.dispatchEvent(new KeyboardEvent('keydown', {key: e.key, code: e.code, shiftKey: e.shiftKey,
                repeat: e.repeat, bubbles: true, cancelable: true}));
        } else if (action === 'escape') {
            // The room's own handlers run after this one; they call preventDefault() when they use the key.
            const busy = typeof env.busy === 'function' && env.busy();
            setTimeout(() => {
                if (!e.defaultPrevented && !busy) {
                    release();
                }
            }, 0);
        }
    };
    // A click on Boost's drawer backdrop (core/modal_backdrop) where the room is under it.
    const overRoom = (e) => {
        if (!e.target || typeof e.target.closest !== 'function' || !e.target.closest('.modal-backdrop')) {
            return false;
        }
        const r = env.root.getBoundingClientRect();
        return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    };
    const onPointerDown = (e) => {
        pointed = env.root.contains(e.target) ? e.target : null;
        if (pointed) {
            if (!leave.contains(e.target)) {
                capture(TOUCHES.includes(e.pointerType));
            }
            // A click on the room's picture gives it the focus (dragging to look keeps the page's focus otherwise).
            if (e.target === env.canvas) {
                setTimeout(() => env.canvas.focus({preventScroll: true}), 0);
            }
        } else if (overRoom(e)) {
            // Boost on a narrow screen lays a backdrop over the page while a drawer is open; a click on it only closes
            // the drawer (and moves the focus, and the page, to the drawer's button). Over the room, the page goes
            // back to where it was and the click goes on to what was under it, so it is not lost.
            const under = (typeof doc.elementsFromPoint === 'function' ? doc.elementsFromPoint(e.clientX, e.clientY) : [])
                .find((el) => env.root.contains(el));
            // Closing the drawer moves the page (Boost focuses the drawer's button): the room goes back to where it was on
            // the screen, by whichever of its ancestors scrolls.
            const before = env.root.getBoundingClientRect().top;
            const back = () => {
                for (let box = env.root.parentElement; box; box = box.parentElement) {
                    const moved = env.root.getBoundingClientRect().top - before;
                    if (Math.abs(moved) < 2) {
                        return;
                    }
                    box.scrollTop += moved;
                }
                doc.defaultView.scrollBy(0, env.root.getBoundingClientRect().top - before);
            };
            setTimeout(back, BACKDROP_MS * 2);
            setTimeout(() => {
                back();
                if (!under) {
                    return;
                }
                capture(TOUCHES.includes(e.pointerType));
                pointed = under;
                const control = under === env.canvas ? null
                    : under.closest('button, input, select, a[href], label, [role="button"]');
                if (control && env.root.contains(control)) {
                    control.focus({preventScroll: true});
                    control.click();
                } else {
                    env.canvas.focus({preventScroll: true});
                }
            }, BACKDROP_MS);
        } else {
            release(false);
        }
    };
    const onLeave = (e) => {
        e.preventDefault();
        release();
    };
    const onHover = (e) => {
        if (captured && !TOUCHES.includes(e.pointerType)) {
            show();
        }
    };
    doc.addEventListener('keydown', onKeyDown, true);
    doc.addEventListener('pointerdown', onPointerDown, true);
    leave.addEventListener('click', onLeave);
    env.root.addEventListener('pointerenter', onHover);

    return {
        captured: () => captured,
        capture: () => capture(),
        release: release,
        dispose() {
            clearTimeout(fader);
            if (watcher) {
                watcher.disconnect();
            }
            doc.removeEventListener('keydown', onKeyDown, true);
            doc.removeEventListener('pointerdown', onPointerDown, true);
            leave.removeEventListener('click', onLeave);
            env.root.removeEventListener('pointerenter', onHover);
            hint.remove();
        },
    };
};
