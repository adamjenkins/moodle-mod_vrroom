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
 * Keyboard ways through the room editor: skip links at the top of each tab (one per panel shown), and long lists
 * (people, house rules, screens, tasks, rules, the story's items) as one tab stop each.
 *
 * A list marked data-roving is one tab stop: Tab lands on one of its items, the arrow keys (Up and Down, Home and End)
 * move between items, Enter goes into an item so its controls can be tabbed through, and Escape comes back out to
 * the item. Clicking a control goes into its item the same way, so the mouse works as before. Lists are redrawn
 * often; apply() is run again after every change of the page and remembers each list's item by the list's name.
 *
 * @module     mod_vrroom/editor_keyboard-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {string} What can take focus inside an item. */
const FOCUSABLE = 'a[href], button, input, select, textarea, summary, [tabindex]';

/** @var {Map<string, number>} The item each list (by its data-roving name) was last on. */
const current = new Map();

/**
 * The items of a list: its <li>, role="listitem" or <details> children.
 *
 * @param {HTMLElement} list The list.
 * @returns {HTMLElement[]}
 */
export const itemsOf = (list) => Array.from(list.children).filter((el) => el.tagName === 'LI' || el.tagName === 'DETAILS'
    || el.getAttribute('role') === 'listitem');

/**
 * What an item is read as: its own data-roving-name, the value of its name field, or its first heading or summary.
 *
 * @param {HTMLElement} item The item.
 * @returns {string}
 */
export const nameOf = (item) => {
    if (item.dataset.rovingName) {
        return item.dataset.rovingName;
    }
    const field = item.querySelector('input[data-key$="|name"], input[data-key$="-name"], input[data-field="title"]');
    if (field && field.value.trim()) {
        return field.value.trim();
    }
    const head = item.querySelector('summary, h2, h3, h4, h5, h6, legend, a[href], button');
    const text = ((head || item).textContent || '').trim().replace(/\s+/g, ' ');
    return text.slice(0, 80);
};

/**
 * The controls inside an item (not the item itself, nor the controls of a list inside it).
 *
 * @param {HTMLElement} item The item.
 * @returns {HTMLElement[]}
 */
const controlsOf = (item) => Array.from(item.querySelectorAll(FOCUSABLE)).filter((el) => el !== item);

/**
 * Take an item's controls out of the tab order (keeping what each had), or put them back.
 *
 * @param {HTMLElement} item The item.
 * @param {boolean} inside Whether the item has been gone into.
 */
const setInside = (item, inside) => {
    item.dataset.rovingInside = inside ? '1' : '';
    controlsOf(item).forEach((el) => {
        if (inside) {
            if (el.dataset.rovingTab !== undefined) {
                if (el.dataset.rovingTab === '') {
                    el.removeAttribute('tabindex');
                } else {
                    el.setAttribute('tabindex', el.dataset.rovingTab);
                }
                delete el.dataset.rovingTab;
            }
        } else if (el.dataset.rovingTab === undefined) {
            el.dataset.rovingTab = el.getAttribute('tabindex') ?? '';
            el.setAttribute('tabindex', '-1');
        }
    });
};

/**
 * Make one list a single tab stop (again, after it was redrawn).
 *
 * @param {HTMLElement} list The list (data-roving="<name>").
 * @param {string} hintid The id of the text telling how the keys work.
 * @param {Function} position (name, at, count) → "<name>, <at> of <count>".
 */
const rove = (list, hintid, position) => {
    const items = itemsOf(list);
    if (!items.length) {
        return;
    }
    const name = list.dataset.roving;
    const at = Math.min(current.get(name) || 0, items.length - 1);
    items.forEach((item, i) => {
        item.tabIndex = i === at ? 0 : -1;
        // Announced as "<name>, 3 of 16": the position on a list item, or in the label of an item that is no list
        // item (a screen's <details>, where aria-posinset is not allowed).
        if (item.tagName === 'LI' || item.getAttribute('role') === 'listitem') {
            item.setAttribute('aria-label', nameOf(item));
            item.setAttribute('aria-setsize', String(items.length));
            item.setAttribute('aria-posinset', String(i + 1));
        } else {
            item.setAttribute('aria-label', position(nameOf(item), i + 1, items.length));
        }
        if (hintid) {
            item.setAttribute('aria-describedby', hintid);
        }
        if (!item.classList.contains('vrroom-roving-item')) {
            // Only when missing: re-adding would be a change the observer below answers, again and again.
            item.classList.add('vrroom-roving-item');
        }
        // Drawn anew while a control in it had the focus, it is still gone into (the focus came back before this list listened).
        setInside(item, document.activeElement !== item && item.contains(document.activeElement));
    });
    if (list.dataset.rovingReady) {
        return;
    }
    list.dataset.rovingReady = '1';
    const itemOf = (el) => itemsOf(list).find((item) => item.contains(el)) || null;
    const go = (to) => {
        const all = itemsOf(list);
        const i = Math.max(0, Math.min(all.length - 1, to));
        current.set(name, i);
        all.forEach((item, k) => {
            item.tabIndex = k === i ? 0 : -1;
        });
        all[i].focus();
    };
    list.addEventListener('keydown', (e) => {
        const item = itemOf(e.target);
        if (!item) {
            return;
        }
        const all = itemsOf(list);
        const i = all.indexOf(item);
        if (e.target === item) {
            const to = {ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: all.length - 1}[e.key];
            if (to !== undefined) {
                e.preventDefault();
                go(to);
            } else if (e.key === 'Enter' || e.key === 'F2') {
                e.preventDefault();
                setInside(item, true);
                const first = controlsOf(item).find((el) => el.offsetParent !== null);
                if (first) {
                    first.focus();
                }
            }
        } else if (e.key === 'Escape' && item.dataset.rovingInside === '1') {
            e.preventDefault();
            e.stopPropagation();
            setInside(item, false);
            go(i);
        }
    });
    // A control reached by the mouse (or put back by a redraw) goes into its item; leaving the item comes out of it.
    list.addEventListener('focusin', (e) => {
        const item = itemOf(e.target);
        if (item && e.target !== item && item.dataset.rovingInside !== '1') {
            setInside(item, true);
        }
        if (item) {
            current.set(name, itemsOf(list).indexOf(item));
            itemsOf(list).forEach((other) => {
                other.tabIndex = other === item ? 0 : -1;
            });
        }
    });
    list.addEventListener('focusout', (e) => {
        const item = itemOf(e.target);
        if (item && item.dataset.rovingInside === '1' && !item.contains(e.relatedTarget)) {
            setInside(item, false);
        }
    });
};

/**
 * Skip links at the top of a tab: one per panel of it that is shown (data-skip), named by the panel's heading.
 *
 * @param {HTMLElement} panel The tab's panel (role="tabpanel").
 * @param {Function} label (name) → "Skip to <name>".
 */
const skipLinks = (panel, label) => {
    let nav = Array.from(panel.children).find((el) => el.dataset.region === 'vrroom-editor-skiplinks');
    if (!nav) {
        nav = document.createElement('nav');
        nav.dataset.region = 'vrroom-editor-skiplinks';
        nav.className = 'vrroom-editor-skiplinks w-100';
        nav.setAttribute('aria-label', label(''));
        panel.prepend(nav);
    }
    const targets = Array.from(panel.querySelectorAll('[data-skip]')).filter((el) => el.offsetParent !== null
        && !el.classList.contains('d-none'));
    const names = targets.map((el) => {
        const head = el.querySelector('h2, h3, h4, h5, h6');
        return (el.dataset.skip || (head && head.textContent) || el.getAttribute('aria-label') || '').trim()
            .replace(/\s+/g, ' ');
    });
    const sig = names.join('|');
    if (nav.dataset.sig === sig) {
        return;
    }
    nav.dataset.sig = sig;
    const ul = document.createElement('ul');
    ul.className = 'list-inline mb-0';
    targets.forEach((target, i) => {
        if (!names[i]) {
            return;
        }
        if (!target.id) {
            target.id = `vrroom-skip-${Math.random().toString(36).slice(2, 10)}`;
        }
        const li = document.createElement('li');
        li.className = 'list-inline-item';
        const a = document.createElement('a');
        a.href = '#' + target.id;
        a.className = 'visually-hidden-focusable';
        a.textContent = label(names[i]);
        a.addEventListener('click', (e) => {
            e.preventDefault();
            if (!target.matches(FOCUSABLE)) {
                target.setAttribute('tabindex', '-1');
            }
            target.focus();
            target.scrollIntoView({block: 'start'});
        });
        li.append(a);
        ul.append(li);
    });
    nav.replaceChildren(ul);
};

/**
 * Keep the editor's skip links and single-stop lists in place as the page changes.
 *
 * @param {HTMLElement} root The editor.
 * @param {Object} str {editorskipto: 'Skip to {$a}', editorskiplinks, editorrovinghint, editorrovingposition}
 * @returns {{apply: Function}}
 */
export const init = (root, str) => {
    const hint = document.createElement('p');
    hint.className = 'visually-hidden';
    hint.id = `vrroom-roving-hint-${Math.random().toString(36).slice(2, 10)}`;
    hint.textContent = str.editorrovinghint;
    root.append(hint);
    const label = (name) => (name ? str.editorskipto.replace('{$a}', name) : str.editorskiplinks);
    const position = (name, at, count) => str.editorrovingposition.replace('{$a->name}', name)
        .replace('{$a->at}', String(at)).replace('{$a->count}', String(count));
    let pending = false;
    const apply = () => {
        pending = false;
        root.querySelectorAll('[role="tabpanel"]').forEach((panel) => skipLinks(panel, label));
        root.querySelectorAll('[data-roving]').forEach((list) => rove(list, hint.id, position));
    };
    // Lists and panels are redrawn by every part of the editor: apply again once each change has settled.
    new MutationObserver(() => {
        if (!pending) {
            pending = true;
            window.requestAnimationFrame(apply);
        }
    }).observe(root, {childList: true, subtree: true, attributeFilter: ['class']});
    apply();
    return {apply};
};
