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
 * Tests that the progress panel's "Finish attempt" button stays the same button, in its place, while the panel is brought up to date
 * (vrroomruntime_builtin/panels createProgress()): replaced with the rest, a click under way at that moment was lost, and so was the
 * keyboard's focus.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/progressfinish.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

const FINISH = 'vrroom-finish-attempt';
const noop = () => undefined;

/** A small page: nodes that know their place, and lose the focus when they leave it. */
class Part {
    constructor(name, action = '') {
        Object.assign(this, {name: name, dataset: {}, childNodes: [], parentNode: null, hidden: false, disabled: false,
            textContent: '', left: 0, classList: {contains: () => false}, tagName: action ? 'BUTTON' : 'DIV', attributes: {}});
        if (action) {
            this.setAttribute('data-action', action);
        }
    }
    getAttributeNames() {
        return Object.keys(this.attributes);
    }
    getAttribute(name) {
        return this.attributes[name] ?? null;
    }
    setAttribute(name, value) {
        this.attributes[name] = value;
        if (name.startsWith('data-')) {
            this.dataset[name.slice(5)] = value;
        }
    }
    removeAttribute(name) {
        delete this.attributes[name];
    }
    get parentElement() {
        return this.parentNode;
    }
    take(node) {
        node.remove();
        node.parentNode = this;
    }
    append(...nodes) {
        nodes.forEach((node) => {
            this.take(node);
            this.childNodes.push(node);
        });
    }
    beside(nodes, after) {
        nodes.forEach((node) => node.remove());
        const all = this.parentNode.childNodes;
        all.splice(all.indexOf(this) + after, 0, ...nodes);
        nodes.forEach((node) => {
            node.parentNode = this.parentNode;
        });
    }
    before(...nodes) {
        this.beside(nodes, 0);
    }
    after(...nodes) {
        this.beside(nodes, 1);
    }
    remove() {
        if (this.parentNode) {
            this.parentNode.childNodes = this.parentNode.childNodes.filter((node) => node !== this);
            this.parentNode = null;
            this.left++;
            if (document.activeElement === this) {
                document.activeElement = null;
            }
        }
    }
    replaceChildren(...nodes) {
        this.childNodes.slice().forEach((node) => node.remove());
        this.append(...nodes);
    }
    focus() {
        document.activeElement = this;
    }
    querySelector(what) {
        const action = (what.match(/data-action="([^"]+)"/) || [])[1];
        const all = (node) => node.childNodes.flatMap((one) => [one, ...all(one)]);
        return (action && all(this).find((node) => node.dataset.action === action)) || null;
    }
    closest() {
        return null;
    }
    addEventListener() {}
    removeEventListener() {}
}

/** What the template gives, as a text that the page below reads again. */
const written = (context) => JSON.stringify(context);
const read = (html) => {
    const context = JSON.parse(html);
    const tasks = new Part('');
    tasks.setAttribute('data-region', 'vrroom-objectives');
    Object.defineProperty(tasks, 'name', {get: () => 'tasks ' + tasks.childNodes.map((one) => one.dataset.status).join(',')});
    context.objectives.forEach((o) => {
        const task = new Part('task');
        const buttons = [['canplace', 'vrroom-take-me-there'], ['canhint', 'vrroom-get-hint']].filter(([can]) => o[can])
            .map(([, action]) => new Part(action, action));
        [task, ...buttons].forEach((one) => one.setAttribute('data-objective', o.id));
        task.setAttribute('data-status', o.status);
        task.append(new Part('chip ' + o.status), ...buttons, new Part('hints ' + o.hints.length));
        tasks.append(task);
    });
    // The template's heading has neither an action nor a region.
    const title = globalThis.vrroomTestTitle ? [Object.assign(new Part('title'), {tagName: 'H2'})] : [];
    return title.concat(new Part('points ' + context.scoretext + (context.counttext ? ' · ' + context.counttext : '')), tasks)
        .concat(context.canfinish ? [new Part(FINISH, FINISH)] : []);
};

globalThis.window = globalThis;
globalThis.document = {activeElement: null, documentElement: {}, createElement: (tag) => {
    const made = new Part(tag);
    made.content = new Part('content');
    Object.defineProperty(made, 'innerHTML', {set: (html) => made.content.replaceChildren(...read(html))});
    return made;
}};
globalThis.vrroomTestStrings = {scoreprogress: 'Points'};
globalThis.vrroomTestCore = {
    renderForPromise: (name, context) => Promise.resolve({html: written(context), js: ''}),
    replaceNodeContents: (host, html) => host.replaceChildren(...read(html)),
};
const {createProgress} = await import('../../runtime/builtin/amd/src/panels.js');

/**
 * A progress panel of an attempt with one task.
 *
 * @returns {Promise<Object>} {host, session, change(status), names(), button()}
 */
const panel = async() => {
    const task = {id: 'a', type: 'visit', status: 'available', required: true, points: 1, earned: 1, hints: [], hintstotal: 0};
    const state = {objectives: [task], byid: {a: task}, hidden: new Set(), earnedpoints: 0, maxpoints: 1};
    let tell = noop;
    const session = {preview: false, closed: false, getState: () => state, getConfig: () => ({}), getTimeLeft: () => null,
        getDeadline: () => null, getHints: () => null, on: (listener) => {
            tell = listener;
            return noop;
        }};
    const host = new Part('host');
    const progress = await createProgress(host, session, {root: host});
    return {host, session, names: () => host.childNodes.map((node) => node.name), button: () => host.querySelector(`[data-action="${FINISH}"]`),
        change: async(status) => {
            task.status = status;
            tell({type: 'change', completed: [], state: state});
            await progress.refresh();
        }};
};

test('While tasks are done the Finish button stays where it is, focus and all, and the rest is brought up to date', async() => {
    const p = await panel();
    const button = p.button();
    assert.ok(button, p.names().join(' | '));
    button.focus();
    const left = button.left;
    await p.change('completed');
    assert.deepEqual(p.names(), ['points Points', 'tasks completed', FINISH]);
    assert.equal(document.activeElement, button, 'the keyboard is still on it');
    assert.equal(p.button(), button, 'the same button');
    assert.equal(button.left, left, 'it never left the page: a click under way arrives');
});

test('It goes when the attempt is closed, and comes when it can be finished again', async() => {
    const p = await panel();
    p.session.closed = true;
    await p.change('completed');
    assert.deepEqual(p.names(), ['points Points', 'tasks completed']);
    p.session.closed = false;
    await p.change('available');
    assert.deepEqual(p.names(), ['points Points', 'tasks available', FINISH]);
});

test('locked tasks can stay out of the list until they open: how many there are is still said, without their names', async() => {
    // Week 1: in the first minute the list read "Follow Kuba through the frame", "Ask Pythagoras to hear Lykon's question".
    const tasks = ['completed', 'available', 'locked', 'locked'].map((status, i) => ({id: 't' + i, title: 'Task ' + i, type: 'interact',
        status: status, required: true, points: 1, earned: 1, hints: [], hintstotal: 0}));
    const state = {objectives: tasks, byid: {}, hidden: new Set(), earnedpoints: 1, maxpoints: 4};
    const strings = globalThis.vrroomTestStrings;
    const filled = (words) => ({replace: (mark, a) => words(a)});
    Object.assign(strings, {progresspill: filled((a) => `Next: ${a.title} ${a.done} of ${a.total}`),
        progresspillcount: filled((a) => `${a.done} of ${a.total} done`), progresspilldone: 'All done'});
    const shown = async(hides) => {
        const host = new Part('host');
        const pill = new Part('pill');
        const session = {preview: false, closed: false, getState: () => state, getConfig: () => ({}), getTimeLeft: () => null,
            getDeadline: () => null, getHints: () => null, on: () => noop, hidesLocked: () => hides};
        await createProgress(host, session, {root: host, pill: pill});
        await new Promise((resolve) => setTimeout(resolve, 5));
        return [host.childNodes.map((node) => node.name).find((name) => name.startsWith('tasks')), pill.textContent];
    };
    assert.deepEqual(await shown(false), ['tasks completed,available,locked,locked', 'Next: Task 1 1 of 4']);
    assert.deepEqual(await shown(true), ['tasks completed,available', 'Next: Task 1 1 of 4']);
    // Nothing open for a moment (a rule opens the next one): not "All tasks done".
    tasks[1].status = 'completed';
    assert.deepEqual(await shown(true), ['tasks completed,completed', '2 of 4 done']);
    tasks.forEach((task) => (task.status = 'completed'));
    assert.deepEqual(await shown(true), ['tasks completed,completed,completed,completed', 'All done']);
});

test('a room without tasks has no task pill; it comes with the first task a rule shows', async() => {
    const task = {id: 'a', title: 'A', type: 'interact', status: 'available', required: true, points: 1, earned: 1, hints: [], hintstotal: 0};
    const state = {objectives: [], byid: {}, hidden: new Set(['a']), earnedpoints: 0, maxpoints: 0};
    const session = {preview: false, closed: false, getState: () => state, getConfig: () => ({}), getTimeLeft: () => null,
        getDeadline: () => null, getHints: () => null, on: () => noop};
    const [host, pill, button] = [new Part('host'), new Part('pill'), new Part('button')];
    button.classList = {toggle: noop};
    button.querySelector = () => null;
    pill.closest = () => button;
    const progress = await createProgress(host, session, {root: host, pill: pill});
    const shown = async() => {
        await progress.refresh();
        return !button.hidden;
    };
    assert.equal(await shown(), false);
    state.objectives = [task];
    assert.equal(await shown(), false, 'one that is not shown yet');
    state.hidden.clear();
    assert.equal(await shown(), true);
});

test('bug: "Take me there" and "Get hint" of a task stay where they are while the panel is brought up to date', async() => {
    const task = (id, status) => ({id: id, title: id, type: 'interact', status: status, required: true, points: 1, earned: 1,
        hints: [], hintstotal: 2, hintsused: 0});
    const state = {objectives: [task('a', 'available'), task('b', 'available'), task('c', 'locked')], byid: {}, hidden: new Set(),
        earnedpoints: 0, maxpoints: 3};
    const [asked, used] = [[], []];
    const session = {preview: false, closed: false, getState: () => state, getConfig: () => ({}), getTimeLeft: () => null,
        getDeadline: () => null, getHints: () => ({total: 2, used: used}), on: () => noop,
        requestHint: (id) => new Promise((resolve) => asked.push([id, resolve]))};
    const host = new Part('host');
    let click = null;
    host.addEventListener = (what, listener) => (click = listener);
    const progress = await createProgress(host, session, {root: host, onTakeMeThere: noop, placeOf: () => true});
    const list = () => host.childNodes.find((node) => node.name.startsWith('tasks'));
    const button = (id, action) => list().childNodes.find((node) => node.dataset.objective === id)
        .querySelector(`[data-action="${action}"]`);
    const [take, hint] = ['vrroom-take-me-there', 'vrroom-get-hint'].map((action) => button('b', action));
    assert.ok(take && hint, list().childNodes[1].childNodes.map((node) => node.name).join(' | '));
    take.focus();
    // The first task is done, the third opens, the second gets its place in front of a new one.
    state.objectives[0].status = 'completed';
    state.objectives[2].status = 'available';
    state.objectives.splice(1, 0, task('new', 'available'));
    await progress.refresh();
    assert.equal(list().name, 'tasks completed,available,available,available');
    assert.deepEqual(list().childNodes.map((node) => node.dataset.objective), ['a', 'new', 'b', 'c']);
    assert.deepEqual([button('b', 'vrroom-take-me-there'), button('b', 'vrroom-get-hint')], [take, hint], 'the same buttons');
    assert.deepEqual([take.left, hint.left, document.activeElement], [0, 0, take], 'a click under way arrives, the focus stays');
    // A hint asked for: the button waits for it, also through a change, and can be pressed again afterwards.
    hint.closest = (what) => (what.includes('vrroom-get-hint') ? hint : null);
    click({target: hint, preventDefault: noop});
    assert.equal(hint.disabled, true);
    await progress.refresh();
    assert.equal(hint.disabled, true, 'still on its way');
    used.push({text: 'Look at the base.'});
    asked[0][1]({text: 'Look at the base.'});
    await progress.refresh();
    await new Promise((resolve) => setTimeout(resolve, 5));
    assert.equal(button('b', 'vrroom-get-hint'), hint);
    assert.equal(hint.disabled, false);
    assert.ok(list().childNodes[2].childNodes.some((node) => node.name === 'hints 1'), 'and the hint is there');
});

test('bug: the heading that gets the keyboard when the panel opens keeps it while the panel is brought up to date', async() => {
    globalThis.vrroomTestTitle = true;
    try {
        const p = await panel();
        const title = p.host.childNodes[0];
        assert.equal(title.tagName, 'H2');
        // As launch.js toggleProgress() does; the refresh of the opening follows.
        title.setAttribute('tabindex', '-1');
        title.focus();
        const left = title.left;
        await p.change('completed');
        assert.deepEqual(p.names(), ['title', 'points Points', 'tasks completed', FINISH]);
        assert.ok(document.activeElement === title, 'the keyboard is still on it');
        assert.equal(title.left, left, 'it never left the page');
        assert.equal(title.getAttribute('tabindex'), '-1', 'without it the browser takes the keyboard away');
    } finally {
        delete globalThis.vrroomTestTitle;
    }
});
