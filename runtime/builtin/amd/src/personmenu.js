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
 * The person menu of a live room (0.2.6): a small toolbar of buttons over another person, opened by clicking or
 * tapping them in the room or with "Actions" beside their name in the live panel's list (the keyboard and screen
 * reader path). Follow, Message (in the room), Message in Moodle, Hear clearly, Mute for me, Report to the teacher,
 * and for teachers Mute for everyone and Remove from the room; a teacher's room actions (Bring everyone here,
 * Everyone follow me, Stop everyone following) sit in the live panel. It is a real DOM toolbar: named buttons, arrow
 * keys move between them, Escape closes it and gives the focus back. Toasts tell of followers, messages and teacher
 * actions, and a polite live region says them.
 *
 * @module     vrroomruntime_builtin/personmenu
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** Longest message, in characters (codec MAX_MESSAGE). */
const MAX_MESSAGE = 280;

/** Longest report reason, in characters (server reports::MAX_REASON). */
const MAX_REASON = 1000;

/** How long a toast stays (ms). */
const TOAST_MS = 12000;

/** Most toasts at once. */
const MAX_TOASTS = 4;

/** What a toast is, least first: when there are too many, the least of them goes, the oldest first; a teacher's never. */
export const TOAST = Object.freeze({follower: 0, plain: 1, invitation: 2, teacher: 3});

/** The string key of each action's button label ({$a}: the person's name). */
const LABELS = Object.freeze({
    follow: 'personfollow', unfollow: 'personunfollow', message: 'personmessage', moodlemessage: 'personmoodlemessage',
    invite: 'personinvite', endtalk: 'personendtalk', clear: 'personclear', normal: 'personnormal',
    mute: 'personmute', unmute: 'personunmute', report: 'personreport', silence: 'personsilence',
    unsilence: 'personunsilence', remove: 'personremove', letthrough: 'personletthrough',
});

/** Actions that are on/off states (aria-pressed). */
const PRESSED = Object.freeze({unfollow: true, endtalk: true, normal: true, unmute: true, unsilence: true});

/**
 * The menu's items for a person: each action with its label and whether it is a pressed toggle.
 *
 * @param {string[]} actions The actions offered (people.actionsFor()).
 * @param {string} name The person's name.
 * @param {Function} str (key, a) => string.
 * @returns {Object[]} [{action, label, pressed}]
 */
export const menuItems = (actions, name, str) => (Array.isArray(actions) ? actions : [])
    .filter((action) => Object.prototype.hasOwnProperty.call(LABELS, action))
    .map((action) => ({action: action, label: str(LABELS[action], name), pressed: PRESSED[action] === true}));

/**
 * Make an element.
 *
 * @param {string} tag Tag name.
 * @param {string} className Classes.
 * @param {string} [text] Text content.
 * @returns {HTMLElement}
 */
const make = (tag, className, text) => {
    const el = document.createElement(tag);
    if (className) {
        el.className = className;
    }
    if (text !== undefined) {
        el.textContent = text;
    }
    return el;
};

/**
 * The person menu of a stage.
 *
 * @param {HTMLElement} stage The room's stage (the menu and toasts are placed in it).
 * @param {Object} options {str(key, a), actionsFor(peerid), nameOf(peerid), messageUrlOf(peerid), onAction(action,
 *     peerid, text): Promise|undefined}
 * @returns {Object} {open(peerid, at, opener, start ('message': at the message form), focus (default true)), close(),
 *     isOpen(), holds(node), toast(text, actions), announce(text), dispose()}
 */
export const createPersonMenu = (stage, options) => {
    const str = options.str;
    const live = make('div', 'visually-hidden');
    live.setAttribute('aria-live', 'polite');
    live.setAttribute('role', 'status');
    stage.appendChild(live);
    const toasts = make('div', 'vrroom-person-toasts');
    stage.appendChild(toasts);
    // The toasts there now, the oldest first: {el, rank, key, timer}.
    let shown = [];
    let menu = null;
    let opener = null;
    let current = null;

    const close = () => {
        if (!menu) {
            return;
        }
        menu.remove();
        menu = null;
        current = null;
        if (opener && typeof opener.focus === 'function' && document.contains(opener)) {
            opener.focus();
        }
        opener = null;
    };

    const announce = (text) => {
        live.textContent = '';
        window.setTimeout(() => {
            live.textContent = text;
        }, 50);
    };

    /**
     * A small form in the menu: a text field and Send (message, report).
     *
     * @param {string} action 'message' or 'report'.
     * @param {string} peerid Peer id.
     */
    const askText = (action, peerid) => {
        const name = options.nameOf(peerid);
        const form = make('form', 'vrroom-person-form');
        const id = 'vrroom-person-' + action + '-' + Date.now();
        const label = make('label', 'form-label small mb-1', str(action === 'message' ? 'personmessagelabel'
            : 'personreportlabel', name));
        label.htmlFor = id;
        const field = make(action === 'message' ? 'input' : 'textarea', 'form-control form-control-sm');
        field.id = id;
        field.maxLength = action === 'message' ? MAX_MESSAGE : MAX_REASON;
        if (action === 'message') {
            field.type = 'text';
            field.required = true;
        } else {
            field.rows = 3;
        }
        const send = make('button', 'btn btn-primary btn-sm mt-1', str(action === 'message' ? 'personsend'
            : 'personreportsend'));
        send.type = 'submit';
        form.append(label, field, send);
        form.addEventListener('submit', (e) => {
            e.preventDefault();
            const text = field.value.trim();
            if (action === 'message' && !text) {
                return;
            }
            close();
            Promise.resolve(options.onAction(action, peerid, text)).catch(() => undefined);
        });
        menu.appendChild(form);
        field.focus();
    };

    const open = (peerid, at, from, start, focus = true) => {
        close();
        const name = options.nameOf(peerid);
        const items = menuItems(options.actionsFor(peerid), name, str);
        if (!items.length) {
            return false;
        }
        current = peerid;
        opener = from || document.activeElement;
        menu = make('div', 'vrroom-person-menu');
        menu.setAttribute('role', 'dialog');
        menu.setAttribute('aria-label', str('personmenu', name));
        const title = make('div', 'vrroom-person-menu-name', name);
        const bar = make('div', 'vrroom-person-menu-bar');
        bar.setAttribute('role', 'toolbar');
        bar.setAttribute('aria-label', str('personmenu', name));
        items.forEach((item, i) => {
            let button;
            if (item.action === 'moodlemessage') {
                button = make('a', 'btn btn-outline-secondary btn-sm', item.label);
                button.href = options.messageUrlOf(peerid);
                button.target = '_blank';
                button.rel = 'noopener';
            } else {
                button = make('button', 'btn btn-outline-secondary btn-sm', item.label);
                button.type = 'button';
                if (item.pressed) {
                    button.setAttribute('aria-pressed', 'true');
                }
                button.addEventListener('click', () => {
                    if (item.action === 'message' || item.action === 'report') {
                        bar.remove();
                        askText(item.action, peerid);
                        return;
                    }
                    close();
                    Promise.resolve(options.onAction(item.action, peerid, '')).catch(() => undefined);
                });
            }
            button.dataset.action = item.action;
            button.tabIndex = i === 0 ? 0 : -1;
            bar.appendChild(button);
        });
        const shut = make('button', 'btn-close vrroom-person-menu-close');
        shut.type = 'button';
        shut.setAttribute('aria-label', str('personmenuclose'));
        shut.addEventListener('click', close);
        menu.append(shut, title, bar);
        menu.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                close();
                return;
            }
            const buttons = Array.from(bar.children);
            const index = buttons.indexOf(document.activeElement);
            if (index === -1 || (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft' && e.key !== 'Home' && e.key !== 'End')) {
                return;
            }
            e.preventDefault();
            let next = index;
            if (e.key === 'ArrowRight') {
                next = (index + 1) % buttons.length;
            } else if (e.key === 'ArrowLeft') {
                next = (index - 1 + buttons.length) % buttons.length;
            } else {
                next = e.key === 'Home' ? 0 : buttons.length - 1;
            }
            buttons[index].tabIndex = -1;
            buttons[next].tabIndex = 0;
            buttons[next].focus();
        });
        stage.appendChild(menu);
        if (start === 'message' && items.some((item) => item.action === 'message')) {
            // Reply: straight to the message form.
            bar.remove();
            askText('message', peerid);
        }
        // Over the person (at: stage pixels of their head), kept inside the stage.
        const box = stage.getBoundingClientRect();
        const width = menu.offsetWidth;
        const height = menu.offsetHeight;
        const x = at ? Math.min(Math.max(8, at.x - width / 2), Math.max(8, box.width - width - 8)) : 8;
        const y = at ? Math.min(Math.max(8, at.y - height - 12), Math.max(8, box.height - height - 8)) : 8;
        menu.style.left = `${x}px`;
        menu.style.top = `${y}px`;
        // Shown by hovering over the person: the focus stays where it was (walking with the keys goes on).
        if (bar.isConnected && focus) {
            bar.firstChild.focus();
        }
        return true;
    };

    /**
     * Make room for one more toast. One that holds the keyboard's focus stays.
     *
     * @param {number} rank The new one's (TOAST).
     * @returns {boolean} Whether it may be shown: not when only more important ones could go for it.
     */
    const roomFor = (rank) => {
        shown = shown.filter((one) => toasts.contains(one.el));
        if (shown.length < MAX_TOASTS) {
            return true;
        }
        const least = shown.filter((one) => one.rank < TOAST.teacher && !one.el.contains(document.activeElement))
            .reduce((a, b) => (a && a.rank <= b.rank ? a : b), null);
        if (rank < TOAST.teacher && (!least || least.rank > rank)) {
            return false;
        }
        if (least) {
            least.el.remove();
        }
        return true;
    };

    /**
     * A toast in the stage, with optional buttons; it goes after TOAST_MS, or when a button is pressed. At most MAX_TOASTS
     * are there at once, and only what is shown is announced.
     *
     * @param {string} text Plain text.
     * @param {Object[]} [actions] [{label, run()}]
     * @param {Object} [kind] {rank (TOAST; a plain one if not given), key (another with the same key is this one again)}
     * @returns {HTMLElement|null} null when it is not shown
     */
    const toast = (text, actions = [], {rank = TOAST.plain, key = ''} = {}) => {
        const same = key ? shown.find((one) => one.key === key && toasts.contains(one.el)) : null;
        if (same) {
            window.clearTimeout(same.timer);
            same.timer = window.setTimeout(() => same.el.remove(), TOAST_MS);
            announce(text);
            return same.el;
        }
        if (!roomFor(rank)) {
            return null;
        }
        const el = make('div', 'vrroom-person-toast');
        el.appendChild(make('span', '', text));
        actions.forEach((action) => {
            const button = make('button', 'btn btn-link btn-sm p-0 ms-2', action.label);
            button.type = 'button';
            button.addEventListener('click', () => {
                el.remove();
                action.run();
            });
            el.appendChild(button);
        });
        toasts.appendChild(el);
        shown.push({el: el, rank: rank, key: key, timer: window.setTimeout(() => el.remove(), TOAST_MS)});
        announce(text);
        return el;
    };

    return {
        open: open,
        close: close,
        isOpen: () => !!menu,
        holds: (node) => !!menu && !!node && menu.contains(node),
        openFor: () => current,
        toast: toast,
        announce: announce,
        dispose() {
            close();
            live.remove();
            toasts.remove();
        },
    };
};
