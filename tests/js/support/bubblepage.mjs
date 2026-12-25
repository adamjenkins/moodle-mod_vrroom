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
 * A stand-in page for tests of the speech bubble: elements with children, classes, focus and events; import it before the
 * module under test.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const noop = () => undefined;

/** A page element with children: taking one out of the page takes its focus, as a browser does. */
export class El {
    constructor(tag) {
        Object.assign(this, {tag: tag, kids: [], parent: null, dataset: {}, style: {}, attributes: {}, words: '', on: {},
            offsetWidth: 100, offsetHeight: 50, disabled: false, value: ''});
        this.classes = new Set();
        this.classList = {add: (...c) => c.forEach((one) => this.classes.add(one)),
            remove: (...c) => c.forEach((one) => this.classes.delete(one)), contains: (c) => this.classes.has(c),
            toggle: (c, on = !this.classes.has(c)) => (on ? this.classes.add(c) : this.classes.delete(c))};
    }
    cloneNode() {
        const copy = new El(this.tag);
        copy.className = this.className;
        copy.words = this.words;
        copy.append(...this.kids.map((k) => (k instanceof El ? k.cloneNode() : k)));
        return copy;
    }
    contains(kid) {
        return kid === this || this.kids.some((k) => k instanceof El && k.contains(kid));
    }
    get parentElement() {
        return this.parent;
    }
    get className() {
        return Array.from(this.classes).join(' ');
    }
    set className(value) {
        this.classes.clear();
        String(value).split(' ').filter((c) => c).forEach((c) => this.classes.add(c));
    }
    get textContent() {
        return this.words + this.kids.map((k) => (k instanceof El ? k.textContent : k)).join('');
    }
    set textContent(value) {
        this.kids = [];
        this.words = String(value);
    }
    setAttribute(name, value) {
        this.attributes[name] = String(value);
    }
    removeAttribute(name) {
        delete this.attributes[name];
    }
    remove() {
        if (this.parent) {
            this.parent.kids = this.parent.kids.filter((k) => k !== this);
            this.parent = null;
        }
        if (document.activeElement === this) {
            document.activeElement = null;
        }
    }
    insertBefore(kid, before) {
        if (kid instanceof El) {
            kid.remove();
        }
        this.kids.splice(before ? this.kids.indexOf(before) : this.kids.length, 0, kid);
        if (kid instanceof El) {
            kid.parent = this;
        }
        return kid;
    }
    appendChild(kid) {
        return this.insertBefore(kid, null);
    }
    after(kid) {
        this.parent.insertBefore(kid, this.parent.kids[this.parent.kids.indexOf(this) + 1] || null);
    }
    append(...kids) {
        kids.forEach((kid) => this.insertBefore(kid, null));
    }
    prepend(...kids) {
        kids.filter((kid) => kid instanceof El).reverse().forEach((kid) => this.insertBefore(kid, this.kids[0] || null));
    }
    replaceChildren(...kids) {
        this.kids.filter((kid) => kid instanceof El).forEach((kid) => kid.remove());
        this.kids = [];
        this.words = '';
        this.append(...kids);
    }
    querySelectorAll(what) {
        const region = (/^\[data-region="([^"]+)"\]$/.exec(what) || [])[1];
        const fits = (k) => (region ? k.dataset.region === region
            : (what.startsWith('.') ? k.classes.has(what.slice(1)) : k.tag === what));
        return this.kids.filter((k) => k instanceof El).flatMap((k) => (fits(k) ? [k] : []).concat(k.querySelectorAll(what)));
    }
    querySelector(what) {
        return this.querySelectorAll(what)[0] || null;
    }
    addEventListener(name, act) {
        this.on[name] = act;
    }
    removeEventListener() {
        return null;
    }
    dispatchEvent(event) {
        this.on[event.type](event);
    }
    click() {
        this.on.click();
    }
    focus() {
        document.activeElement = this;
    }
    getBoundingClientRect() {
        return {left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600};
    }
}

globalThis.window = globalThis;
window.addEventListener = window.addEventListener || noop;
window.removeEventListener = window.removeEventListener || noop;
globalThis.document = {addEventListener: noop, removeEventListener: noop, hidden: false, activeElement: null,
    createElement: (tag) => new El(tag), createElementNS: (ns, tag) => new El(tag)};
