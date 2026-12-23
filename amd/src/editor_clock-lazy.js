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
 * The room clock in the Story tab (DESIGN-story-editor.md): the scene's clock {times: {name: minutes after the start},
 * deadlines: [names]} as a sortable table, with a time renamed everywhere the story uses it (conditions, the time
 * trigger of rules, {time:name} in any text, the deadlines) and removed only when nothing uses it.
 *
 * The pure functions run in Node (tests/js/storyclock.test.mjs); the table is drawn by draw().
 *
 * @module     mod_vrroom/editor_clock-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {helpFor} from 'mod_vrroom/editor_help';

/** A time's name, as conditions.php TIME_PATTERN. */
export const TIME_PATTERN = /^[a-z][a-z0-9_]{0,23}$/;
/** Most times on a clock (conditions.php MAX_TIMES). */
export const MAX_TIMES = 8;
/** Latest time, minutes after the start (conditions.php MAX_MINUTES). */
export const MAX_MINUTES = 600;

/**
 * A name typed in words as a time's name: lower case, underscores for spaces, letters and digits only, starting with a
 * letter ('Boarding call' → 'boarding_call'); '' when nothing is left.
 *
 * @param {string} text
 * @returns {string}
 */
export const timeNameOf = (text) => {
    const name = String(text || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
        .replace(/[^a-z0-9]+/g, '_').replace(/^[^a-z]+/, '').replace(/_+$/, '').slice(0, 24).replace(/_+$/, '');
    return TIME_PATTERN.test(name) ? name : '';
};

/**
 * Walk a value, calling visit on every object and every string, and replacing strings by visit's answer.
 *
 * @param {*} value
 * @param {Function} onobject (object) → void, may change it
 * @param {Function} onstring (string) → string
 * @returns {*} the value, strings replaced
 */
const walk = (value, onobject, onstring) => {
    if (typeof value === 'string') {
        return onstring(value);
    }
    if (Array.isArray(value)) {
        for (let i = 0; i < value.length; i++) {
            value[i] = walk(value[i], onobject, onstring);
        }
        return value;
    }
    if (value && typeof value === 'object') {
        onobject(value);
        Object.keys(value).forEach((k) => {
            value[k] = walk(value[k], onobject, onstring);
        });
    }
    return value;
};

/**
 * Whether an object is a time condition atom {time, is}.
 *
 * @param {Object} o
 * @returns {boolean}
 */
const isTimeAtom = (o) => typeof o.time === 'string' && (o.is === 'before' || o.is === 'after');
/**
 * Whether an object is a time trigger {on: 'time_reached', time}.
 *
 * @param {Object} o
 * @returns {boolean}
 */
const isTimeTrigger = (o) => o.on === 'time_reached' && typeof o.time === 'string';

/**
 * Where the story uses a time: conditions, rule triggers, texts and the deadlines.
 *
 * @param {Object} doc The editor document.
 * @param {string} name The time's name.
 * @returns {number} how many uses
 */
export const usesOfTime = (doc, name) => {
    let uses = 0;
    const token = `{time:${name}}`;
    const copy = JSON.parse(JSON.stringify({scenes: doc.scenes || [], graph: doc.graph || {}}));
    walk(copy, (o) => {
        if ((isTimeAtom(o) || isTimeTrigger(o)) && o.time === name) {
            uses++;
        }
    }, (s) => {
        uses += s.split(token).length - 1;
        return s;
    });
    // A deadline is part of the time itself, not a use: clock.deadlines holds bare names, which walk() does not count.
    return uses;
};

/**
 * Rename a time everywhere in the document (to be called inside model.transact()).
 *
 * @param {Object} doc The editor document (changed).
 * @param {Object} scene The scene whose clock has it (within doc).
 * @param {string} from The old name.
 * @param {string} to The new name.
 * @returns {boolean} whether it was renamed (false: the new name is taken or not a name)
 */
export const renameTime = (doc, scene, from, to) => {
    const times = scene.clock && scene.clock.times ? scene.clock.times : null;
    if (!times || !Object.prototype.hasOwnProperty.call(times, from) || !TIME_PATTERN.test(to) || from === to ||
            Object.prototype.hasOwnProperty.call(times, to)) {
        return false;
    }
    // Keep the times in their order, with the new name in the old one's place.
    scene.clock.times = Object.fromEntries(Object.entries(times).map(([k, v]) => [k === from ? to : k, v]));
    if (Array.isArray(scene.clock.deadlines)) {
        scene.clock.deadlines = scene.clock.deadlines.map((d) => (d === from ? to : d));
    }
    const token = `{time:${from}}`;
    walk(doc.scenes, (o) => {
        if ((isTimeAtom(o) || isTimeTrigger(o)) && o.time === from) {
            o.time = to;
        }
    }, (s) => s.split(token).join(`{time:${to}}`));
    walk(doc.graph, (o) => {
        if ((isTimeAtom(o) || isTimeTrigger(o)) && o.time === from) {
            o.time = to;
        }
    }, (s) => s.split(token).join(`{time:${to}}`));
    return true;
};

/**
 * Set a time's minutes, adding the time when it is new (to be called inside model.transact()).
 *
 * @param {Object} scene The scene (changed).
 * @param {string} name The time's name.
 * @param {number} minutes Minutes after the start.
 * @returns {boolean} whether the clock changed
 */
export const setTime = (scene, name, minutes) => {
    const m = Math.round(Number(minutes) * 100) / 100;
    if (!TIME_PATTERN.test(name) || !Number.isFinite(m) || m < 0 || m > MAX_MINUTES) {
        return false;
    }
    if (!scene.clock || typeof scene.clock !== 'object') {
        scene.clock = {times: {}, deadlines: []};
    }
    if (!scene.clock.times || typeof scene.clock.times !== 'object') {
        scene.clock.times = {};
    }
    const isnew = !Object.prototype.hasOwnProperty.call(scene.clock.times, name);
    if (isnew && Object.keys(scene.clock.times).length >= MAX_TIMES) {
        return false;
    }
    scene.clock.times[name] = m;
    return true;
};

/**
 * Mark a time as a deadline or not (to be called inside model.transact()).
 *
 * @param {Object} scene The scene (changed).
 * @param {string} name The time's name.
 * @param {boolean} on Whether it is a deadline.
 */
export const setDeadline = (scene, name, on) => {
    if (!scene.clock || !scene.clock.times || !Object.prototype.hasOwnProperty.call(scene.clock.times, name)) {
        return;
    }
    const list = Array.isArray(scene.clock.deadlines) ? scene.clock.deadlines.filter((d) => d !== name) : [];
    if (on) {
        list.push(name);
    }
    scene.clock.deadlines = list;
};

/**
 * Remove a time no part of the story uses (to be called inside model.transact()); a clock left with no time goes.
 *
 * @param {Object} doc The editor document.
 * @param {Object} scene The scene (changed).
 * @param {string} name The time's name.
 * @returns {boolean} whether it was removed
 */
export const removeTime = (doc, scene, name) => {
    if (!scene.clock || !scene.clock.times || usesOfTime(doc, name) > 0) {
        return false;
    }
    delete scene.clock.times[name];
    if (Array.isArray(scene.clock.deadlines)) {
        scene.clock.deadlines = scene.clock.deadlines.filter((d) => d !== name);
    }
    if (!Object.keys(scene.clock.times).length) {
        delete scene.clock;
    }
    return true;
};

/**
 * Sort rows by a column.
 *
 * @param {Object[]} rows [{name, minutes}]
 * @param {Object} sort {key: 'name'|'minutes', dir: 1|-1}
 * @returns {Object[]}
 */
export const sortTimes = (rows, sort) => rows.slice().sort((a, b) => {
    const x = sort.key === 'minutes' ? a.minutes - b.minutes : a.name.localeCompare(b.name);
    return (x || a.name.localeCompare(b.name)) * sort.dir;
});

/**
 * Draw the clock's table and its add form.
 *
 * @param {HTMLElement} container Where.
 * @param {Object} api {doc(), scene(), change(label, mutate(doc, scene)), words, problemsOf(kind, id), sort: {key, dir}}
 */
export const draw = (container, api) => {
    const w = (key) => (api.words && api.words[key]) || key;
    const make = (tag, cls, text) => {
        const el = document.createElement(tag);
        if (cls) {
            el.className = cls;
        }
        if (text !== undefined) {
            el.textContent = text;
        }
        return el;
    };
    container.replaceChildren();
    const scene = api.scene();
    if (!scene) {
        return;
    }
    const doc = api.doc();
    const times = scene.clock && scene.clock.times ? scene.clock.times : {};
    const deadlines = scene.clock && Array.isArray(scene.clock.deadlines) ? scene.clock.deadlines : [];
    const sort = api.sort;
    const rows = sortTimes(Object.keys(times).map((n) => ({name: n, minutes: Number(times[n])})), sort);
    container.append(helpFor(w('storyclock'), w('storyclockintro')));
    if (rows.length) {
        const table = make('table', 'table table-sm vrroom-story-table w-auto');
        const caption = make('caption', 'visually-hidden', w('storyclock'));
        table.append(caption);
        const head = make('tr');
        const th = (key, label) => {
            const cell = make('th');
            cell.scope = 'col';
            if (key) {
                const on = sort.key === key;
                const up = sort.dir > 0;
                let state = 'none';
                let arrow = '';
                if (on) {
                    state = up ? 'ascending' : 'descending';
                    arrow = up ? ' ▲' : ' ▼';
                }
                cell.setAttribute('aria-sort', state);
                const b = make('button', 'btn btn-link btn-sm p-0 vrroom-story-sort', label + arrow);
                b.type = 'button';
                b.addEventListener('click', () => {
                    sort.dir = on ? -sort.dir : 1;
                    sort.key = key;
                    draw(container, api);
                });
                cell.append(b);
            } else {
                cell.textContent = label;
            }
            head.append(cell);
        };
        th('name', w('storyclockname'));
        th('minutes', w('storyclockminutes'));
        th('', w('storyclockdeadline'));
        th('', w('storyclockused'));
        th('', w('storyactions'));
        const thead = make('thead');
        thead.append(head);
        const tbody = make('tbody');
        rows.forEach((row) => {
            const tr = make('tr');
            tr.dataset.storyItem = 'time:' + row.name;
            const name = make('input', 'form-control form-control-sm');
            name.value = row.name;
            name.setAttribute('aria-label', w('storyclockname'));
            name.size = 14;
            name.addEventListener('change', () => {
                const to = timeNameOf(name.value);
                if (!api.change(w('storyclockrename'), (d, s) => renameTime(d, s, row.name, to))) {
                    name.value = row.name;
                }
            });
            const minutes = make('input', 'form-control form-control-sm');
            minutes.type = 'number';
            minutes.min = '0';
            minutes.max = String(MAX_MINUTES);
            minutes.step = 'any';
            minutes.value = String(row.minutes);
            minutes.setAttribute('aria-label', w('storyclockminutes') + ': ' + row.name);
            minutes.addEventListener('change', () => {
                if (!api.change(w('storyclockset'), (d, s) => setTime(s, row.name, minutes.value))) {
                    minutes.value = String(row.minutes);
                }
            });
            const deadline = make('input', 'form-check-input');
            deadline.type = 'checkbox';
            deadline.checked = deadlines.includes(row.name);
            deadline.setAttribute('aria-label', w('storyclockdeadline') + ': ' + row.name);
            deadline.addEventListener('change', () => api.change(w('storyclockdeadline'),
                (d, s) => setDeadline(s, row.name, deadline.checked)));
            const uses = usesOfTime(doc, row.name);
            const remove = make('button', 'btn btn-sm btn-outline-danger', w('storyremove'));
            remove.type = 'button';
            remove.disabled = uses > 0;
            remove.setAttribute('aria-label', w('storyremove') + ': ' + row.name);
            remove.addEventListener('click', () => api.change(w('storyclockremove'), (d, s) => removeTime(d, s, row.name)));
            const cells = [name, minutes, deadline, make('span', '', String(uses)), remove];
            cells.forEach((el, i) => {
                const td = make('td');
                td.append(el);
                if (i === 0 && typeof api.problemsOf === 'function') {
                    api.problemsOf('time', row.name, td);
                }
                tr.append(td);
            });
            tbody.append(tr);
        });
        table.append(thead, tbody);
        container.append(table);
    }
    if (rows.length < MAX_TIMES) {
        const form = make('div', 'd-flex flex-wrap align-items-end gap-2');
        const field = (label, input) => {
            const box = make('div');
            const id = 'vrroom-story-clock-' + label.replace(/\W+/g, '');
            input.id = id;
            const l = make('label', 'form-label small mb-0', label);
            l.htmlFor = id;
            box.append(l, input);
            return box;
        };
        const name = make('input', 'form-control form-control-sm');
        const minutes = make('input', 'form-control form-control-sm');
        minutes.type = 'number';
        minutes.min = '0';
        minutes.max = String(MAX_MINUTES);
        minutes.step = 'any';
        const add = make('button', 'btn btn-sm btn-secondary', w('storyclockadd'));
        add.type = 'button';
        const note = make('span', 'small text-danger');
        note.setAttribute('aria-live', 'polite');
        add.addEventListener('click', () => {
            const n = timeNameOf(name.value);
            if (!n || Object.prototype.hasOwnProperty.call(times, n) || minutes.value === '') {
                note.textContent = w('storyclockbadname');
                return;
            }
            if (api.change(w('storyclockadd'), (d, s) => setTime(s, n, minutes.value))) {
                note.textContent = '';
            }
        });
        form.append(field(w('storyclocknewname'), name), field(w('storyclockminutes'), minutes), add, note);
        container.append(form);
    }
};
