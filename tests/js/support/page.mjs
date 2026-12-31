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
 * A stand-in for the page, for tests that open speech bubbles: elements that keep their children and listeners.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const noop = () => undefined;
globalThis.self = globalThis;
globalThis.window = globalThis;
window.addEventListener = noop;
window.removeEventListener = noop;
window.matchMedia = () => ({matches: false, addEventListener: noop, removeEventListener: noop});

let made = [];

/**
 * An element.
 *
 * @param {string} [tag]
 * @returns {Object}
 */
export const element = (tag = 'div') => {
    const classes = new Set();
    const listeners = {};
    const one = {tag: tag, style: {}, dataset: {}, attributes: {}, textContent: '', children: [], offsetWidth: 100, offsetHeight: 50,
        get className() {
            return Array.from(classes).join(' ');
        },
        set className(names) {
            classes.clear();
            String(names).split(' ').filter((n) => n).forEach((n) => classes.add(n));
        },
        get parentElement() {
            return one.parent || null;
        },
        classList: {add: (...names) => names.forEach((n) => classes.add(n)),
            remove: (...names) => names.forEach((n) => classes.delete(n)),
            contains: (n) => classes.has(n), toggle: (n, on) => (on ? classes.add(n) : classes.delete(n))},
        setAttribute: (name, value) => {
            one.attributes[name] = value;
        },
        removeAttribute: (name) => {
            delete one.attributes[name];
        },
        append: (...all) => all.forEach((child) => one.appendChild(child)), prepend: noop,
        contains: (other) => other === one || one.children.some((child) => child.contains && child.contains(other)),
        appendChild: (child) => {
            child.parent = one;
            one.children.push(child);
        },
        insertBefore: (child, before) => {
            child.parent = one;
            const at = before ? one.children.indexOf(before) : one.children.length;
            one.children.splice(at, 0, child);
        },
        remove: () => {
            if (one.parent) {
                one.parent.children = one.parent.children.filter((child) => child !== one);
            }
        },
        replaceChildren: (...all) => {
            if (one.children.some((child) => child.contains && child.contains(document.activeElement))) {
                // Out of the page, out of the keyboard's reach.
                document.activeElement = null;
            }
            one.children = [];
            all.forEach((child) => one.appendChild(child));
        },
        addEventListener: (type, fn) => {
            (listeners[type] = listeners[type] || []).push(fn);
        },
        removeEventListener: noop, fire: (type, e) => (listeners[type] || []).forEach((fn) => fn(e)),
        click: () => one.fire('click', {preventDefault: noop}),
        querySelector: (what) => one.querySelectorAll(what)[0] || null,
        // By tag among its children; by a class ('.a, .b') at any depth.
        querySelectorAll: (what) => (what.startsWith('.') ? one.children.flatMap((child) => (what.split(', ')
            .some((name) => child.classList.contains(name.slice(1))) ? [child] : []).concat(child.querySelectorAll(what)))
            : one.children.filter((child) => child.tag === what)),
        focus: () => {
            document.activeElement = one;
        }, setPointerCapture: noop, releasePointerCapture: noop,
        getBoundingClientRect: () => ({left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600})};
    return one;
};

globalThis.document = {addEventListener: noop, removeEventListener: noop, hidden: false, activeElement: null, createElement: (tag) => {
    const one = element(tag);
    made.push(one);
    return one;
}};

export const page = {
    /** Forget the elements made so far. */
    reset() {
        made = [];
    },
    /**
     * The speech bubble's parts, of the elements made since reset().
     *
     * @returns {Object} {replies, close (the cross)}
     */
    bubble: () => ({replies: made.find((one) => /replies/.test(one.className || '')),
        close: made.find((one) => /vrroom-npc-close/.test(one.className || ''))}),
};
