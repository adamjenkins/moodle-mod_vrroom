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
 * A small page for the tests of the exhibits' panel: enough of a document, with a tree of elements, selectors and clicks.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** A small page: elements in a tree, simple selectors ([attr="v"], tag, both), closest(), click events that bubble. */
const nothing = new Proxy(function() {
    return undefined;
}, {get: (target, key) => (key === 'width' || key === 'height' ? 10 : nothing), apply: () => nothing});
const matches = (el, selector) => selector.split(',').some((one) => {
    if (one.trim().startsWith('.')) {
        return el.classList.contains(one.trim().slice(1));
    }
    const m = one.trim().match(/^([a-z0-9]*)((?:\[[a-z-]+(?:="[^"]*")?\])*)$/i);
    if (!m) {
        return false;
    }
    if (m[1] && el.tagName !== m[1].toUpperCase()) {
        return false;
    }
    return [...m[2].matchAll(/\[([a-z-]+)(?:="([^"]*)")?\]/gi)].every(([, name, value]) =>
        (value === undefined ? el.getAttribute(name) !== null : el.getAttribute(name) === value));
});
export const element = (tag) => {
    const classes = new Set();
    const attrs = new Map();
    const el = {
        tagName: String(tag).toUpperCase(), children: [], parentNode: null, listeners: {}, style: {}, hidden: false,
        textContent: '', value: '', checked: false, disabled: false, type: '', tabIndex: 0, offsetWidth: 100,
        offsetHeight: 20, scrollTop: 0, scrollHeight: 0, clientHeight: 0,
        get className() {
            return [...classes].join(' ');
        },
        set className(v) {
            classes.clear();
            String(v).split(/\s+/).filter((c) => c).forEach((c) => classes.add(c));
        },
        classList: {
            add: (...c) => c.forEach((x) => classes.add(x)), remove: (...c) => c.forEach((x) => classes.delete(x)),
            contains: (c) => classes.has(c),
            toggle: (c, on) => {
                const v = on === undefined ? !classes.has(c) : !!on;
                if (v) {
                    classes.add(c);
                } else {
                    classes.delete(c);
                }
                return v;
            },
        },
        dataset: new Proxy({}, {
            get: (t, k) => attrs.get('data-' + String(k).replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())),
            set: (t, k, v) => {
                attrs.set('data-' + String(k).replace(/[A-Z]/g, (c) => '-' + c.toLowerCase()), String(v));
                return true;
            },
            deleteProperty: (t, k) => {
                attrs.delete('data-' + String(k).replace(/[A-Z]/g, (c) => '-' + c.toLowerCase()));
                return true;
            },
            has: (t, k) => attrs.has('data-' + String(k).replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())),
        }),
        setAttribute: (n, v) => attrs.set(n, String(v)),
        getAttribute: (n) => (attrs.has(n) ? attrs.get(n) : null),
        removeAttribute: (n) => attrs.delete(n),
        hasAttribute: (n) => attrs.has(n),
        append(...kids) {
            kids.forEach((k) => {
                if (k && typeof k === 'object') {
                    if (k.parentNode) {
                        k.remove();
                    }
                    k.parentNode = el;
                    el.children.push(k);
                }
            });
        },
        appendChild(k) {
            el.append(k);
            return k;
        },
        prepend(...kids) {
            el.append(...kids);
        },
        before() {
            return undefined;
        },
        after(...kids) {
            if (el.parentNode) {
                el.parentNode.append(...kids);
            }
        },
        insertBefore(k) {
            el.append(k);
            return k;
        },
        replaceChildren(...kids) {
            el.children.forEach((k) => {
                k.parentNode = null;
            });
            el.children = [];
            el.append(...kids);
        },
        remove() {
            if (el.parentNode) {
                el.parentNode.children = el.parentNode.children.filter((k) => k !== el);
                el.parentNode = null;
            }
        },
        get firstChild() {
            return el.children[0] || null;
        },
        get firstElementChild() {
            return el.children[0] || null;
        },
        get lastElementChild() {
            return el.children[el.children.length - 1] || null;
        },
        get nextElementSibling() {
            const sibs = el.parentNode ? el.parentNode.children : [];
            return sibs[sibs.indexOf(el) + 1] || null;
        },
        get previousElementSibling() {
            const sibs = el.parentNode ? el.parentNode.children : [];
            return sibs[sibs.indexOf(el) - 1] || null;
        },
        get isConnected() {
            return true;
        },
        get ownerDocument() {
            return globalThis.document;
        },
        all() {
            return el.children.flatMap((k) => [k, ...k.all()]);
        },
        querySelectorAll: (s) => el.all().filter((k) => matches(k, s)),
        querySelector: (s) => el.all().find((k) => matches(k, s)) || null,
        closest(s) {
            for (let n = el; n; n = n.parentNode) {
                if (matches(n, s)) {
                    return n;
                }
            }
            return null;
        },
        contains(k) {
            for (let n = k; n; n = n.parentNode) {
                if (n === el) {
                    return true;
                }
            }
            return false;
        },
        addEventListener(type, fn) {
            (el.listeners[type] = el.listeners[type] || []).push(fn);
        },
        removeEventListener(type, fn) {
            el.listeners[type] = (el.listeners[type] || []).filter((f) => f !== fn);
        },
        click() {
            const e = {type: 'click', target: el, preventDefault() {}, stopPropagation() {}};
            for (let n = el; n; n = n.parentNode) {
                (n.listeners.click || []).forEach((fn) => fn(e));
            }
        },
        focus() {
            globalThis.document.activeElement = el;
        },
        blur() {},
        scrollIntoView() {},
        scrollTo() {},
        getBoundingClientRect: () => ({left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600}),
        getContext: () => nothing,
        animate: () => ({finished: Promise.resolve(), cancel() {}}),
    };
    return el;
};
class Observer {
    observe() {}
    disconnect() {}
    unobserve() {}
    takeRecords() {
        return [];
    }
}
globalThis.MutationObserver = Observer;
globalThis.ResizeObserver = Observer;
globalThis.IntersectionObserver = Observer;
const docel = element('html');
globalThis.document = {
    createElement: element, createElementNS: (ns, tag) => element(tag),
    createTextNode: (text) => Object.assign(element('span'), {textContent: text}), documentElement: docel, body: element('body'),
    activeElement: null, addEventListener() {}, removeEventListener() {}, querySelector: () => null,
    querySelectorAll: () => [], getElementById: () => null, hidden: false,
};
globalThis.window = globalThis.window || globalThis;
globalThis.window.addEventListener = globalThis.window.addEventListener || (() => undefined);
globalThis.window.removeEventListener = globalThis.window.removeEventListener || (() => undefined);
globalThis.window.matchMedia = globalThis.window.matchMedia || (() => ({matches: false, addEventListener() {}}));
globalThis.requestAnimationFrame = globalThis.requestAnimationFrame || ((fn) => setTimeout(fn, 0));
globalThis.getComputedStyle = globalThis.getComputedStyle || (() => ({}));
