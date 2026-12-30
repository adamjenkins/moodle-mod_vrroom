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
 * The room's live text screens in the editor (DESIGN-story-editor.md stage 4): what each screen of the room says,
 * changed by condition like a person's opening line. The scene key screens is {name: [{when, ...fields}, ...,
 * {...fields}]} (room_screens): the first entry whose condition holds is shown, else the last; a field left out
 * keeps what the room's screen says (its today).
 *
 * @module     mod_vrroom/editor_screens-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import Notification from 'core/notification';
import {getStrings} from 'core/str';
import {findScene} from 'mod_vrroom/editor_model-lazy';
import {conditionPicker} from 'mod_vrroom/editor_conditions-lazy';
import {cardOptions} from 'mod_vrroom/editor_shuffles-lazy';
import {screenName} from 'mod_vrroom/editor_storyflow-lazy';
import {withHelp} from 'mod_vrroom/editor_help';

/** @var {number} Most entries of one screen (conditions::MAX_CHOICES). */
export const MAX_ENTRIES = 8;
/** @var {number} Most characters of one text (room_screens::MAX_TEXT). */
export const MAX_TEXT = 80;
/** @var {number} Most lines of a sheet (room_screens::MAX_LINES). */
export const MAX_LINES = 6;
/** @var {string[]} The condition kinds a screen may test (as a person's opening). */
export const SCREEN_ATOMS = Object.freeze(['ending', 'objective', 'time', 'activity', 'object', 'has', 'round', 'shuffle']);

const STRINGS = ['shuffleinsert', 'shuffleref_here', 'shuffleref_next', 'storyscreeninsert', 'storyscreenminutes',
    'storyscreennever', 'storyscreenpreview',
    'storyscreenremoveentry', 'storyscreens', 'storyscreenshelp', 'storyscreenchange', 'storyscreenstop', 'storyscreenif',
    'storyscreenshows', 'storyscreenotherwise', 'storyscreenalways', 'storyscreenadd', 'storyscreentext', 'storyscreencolor',
    'storyscreentitle', 'storyscreenlines', 'storyscreentoday', 'storyscreenunknown'];

/**
 * The fields a teacher edits on a screen of this layout (the rest stay as the room's screen has them).
 *
 * @param {Object|null} today The room screen's today.
 * @returns {string[]}
 */
export const editableFields = (today) => (today && today.layout === 'sheet' ? ['title', 'lines'] : ['text', 'color']);

/**
 * A screen's entries as rows chosen by condition and the entry otherwise.
 *
 * @param {Object[]} list The scene's entries for the screen.
 * @returns {Object} {rules: [{when, fields}], otherwise: fields}
 */
export const entriesOf = (list) => {
    const all = (Array.isArray(list) ? list : []).filter((e) => e && typeof e === 'object');
    const fieldsOf = (e) => {
        const copy = Object.assign({}, e);
        delete copy.when;
        return copy;
    };
    const rules = all.filter((e) => e.when !== undefined).map((e) => ({when: e.when, fields: fieldsOf(e)}));
    const last = all.filter((e) => e.when === undefined).pop();
    return {rules: rules, otherwise: last ? fieldsOf(last) : {}};
};

/**
 * Store a screen's entries on a scene; with no rules and nothing changed otherwise the screen is the room's again.
 *
 * @param {Object} scene The scene (changed).
 * @param {string} name The screen's name.
 * @param {Object[]} rules [{when, fields}]
 * @param {Object|null} otherwise The fields otherwise; null: stop changing this screen.
 */
export const setEntries = (scene, name, rules, otherwise) => {
    const screens = scene.screens && typeof scene.screens === 'object' && !Array.isArray(scene.screens)
        ? scene.screens : {};
    if (otherwise === null) {
        delete screens[name];
    } else {
        screens[name] = rules.map((r) => Object.assign({when: r.when}, r.fields)).concat([Object.assign({}, otherwise)]);
    }
    if (Object.keys(screens).length) {
        scene.screens = screens;
    } else {
        delete scene.screens;
    }
};

/**
 * Set one field of an entry's fields: empty means "as the room's screen says".
 *
 * @param {Object} fields The entry's fields (changed).
 * @param {string} key text, color, title or lines.
 * @param {string} value What was typed (lines: one a line).
 */
export const setField = (fields, key, value) => {
    if (key === 'lines') {
        const lines = String(value).split('\n').map((l) => l.slice(0, MAX_TEXT)).slice(0, MAX_LINES);
        while (lines.length && lines[lines.length - 1].trim() === '') {
            lines.pop();
        }
        if (lines.length) {
            fields.lines = lines;
        } else {
            delete fields.lines;
        }
        return;
    }
    const text = String(value).slice(0, MAX_TEXT);
    if (text.trim() === '') {
        delete fields[key];
    } else {
        fields[key] = text;
    }
};

/**
 * A screen's text as the editor previews it: each {time:name} of the room clock written as minutes after the start
 * (there is no attempt here to give a clock time), a time without minutes as the "never" words, others as written.
 *
 * @param {string} text The text.
 * @param {Object} times The scene clock's times {name: minutes, or null for never}.
 * @param {Object} words {minutes: '{$a} min', never: '...'}
 * @returns {string}
 */
export const previewText = (text, times, words) => String(text === null || text === undefined ? '' : text)
    .replace(/\{time:([a-z][a-z0-9_]*)\}/g, (whole, name) => {
        if (!times || typeof times !== 'object' || !Object.prototype.hasOwnProperty.call(times, name)) {
            return whole;
        }
        const m = times[name];
        return typeof m === 'number' && Number.isFinite(m) ? words.minutes.replace('{$a}', String(m)) : words.never;
    });

/**
 * Write {time:name} into a text box at its cursor (else at its end).
 *
 * @param {HTMLInputElement|HTMLTextAreaElement} input The box.
 * @param {string} name The clock time's name.
 */
export const insertTime = (input, name) => insertCode(input, `{time:${name}}`);

/**
 * Write something into a text box at its cursor (else at its end).
 *
 * @param {HTMLInputElement|HTMLTextAreaElement} input The box.
 * @param {string} code {time:name} or {card:order.next.name}
 */
export const insertCode = (input, code) => {
    const value = String(input.value || '');
    const start = Number.isInteger(input.selectionStart) ? input.selectionStart : value.length;
    const end = Number.isInteger(input.selectionEnd) ? input.selectionEnd : start;
    input.value = value.slice(0, start) + code + value.slice(end);
    if (typeof input.setSelectionRange === 'function') {
        input.setSelectionRange(start + code.length, start + code.length);
    }
};

/**
 * One entry being added to a screen (in the list of a screen's entries being added): its fields as typed, and what
 * is stored once its condition is picked.
 *
 * @param {Object[]} extra The screen's entries being added (changed).
 * @param {number} k This entry's place in extra.
 * @returns {Object} {fields, setFields(fields), picked(when) → {when, fields} to store (the entry leaves extra)}
 */
export const pendingEntry = (extra, k) => {
    // The entry is its fields object, changed in place: handlers drawn before still hold it after the list changes.
    const fields = extra[k];
    return {
        fields: fields,
        setFields: (changed) => {
            Object.keys(fields).forEach((key) => delete fields[key]);
            Object.assign(fields, changed);
        },
        picked: (when) => {
            const at = extra.indexOf(fields);
            if (at >= 0) {
                extra.splice(at, 1);
            }
            return {when: when, fields: Object.assign({}, fields)};
        },
    };
};

/**
 * The screens panel.
 *
 * @param {HTMLElement} region The panel's section.
 * @param {Object} model The editor model.
 * @param {Object} context The editor context (presets, info).
 * @returns {Object} {refresh, open(name)}
 */
export const init = (region, model, context) => {
    const str = {};
    let ready = false;
    /** @var {Set} The screens opened, kept while the list is drawn again. */
    const opened = new Set();
    /** @var {Map} Entries being added, per screen: [fields] until a condition is picked (then they are stored). */
    const pending = new Map();
    const sceneNow = () => model.getActiveScene();
    const roomScreens = (scene) => {
        const env = scene && scene.environment;
        const def = env && env.type === 'pack' ? (context.presets || {})[`${env.pack}/${env.room}`] : null;
        return def && Array.isArray(def.screens) ? def.screens : [];
    };
    const storyNow = () => ({doc: model.getDocument(), scene: sceneNow(),
        activities: (context.info && context.info.activities) || [], spots: []});
    const pick = conditionPicker(storyNow, {allowed: SCREEN_ATOMS, idprefix: 'vrroom-screen'});
    const store = (name, rules, otherwise) => {
        const scene = sceneNow();
        if (!scene) {
            return;
        }
        model.transact(str.storyscreens, (draft) => {
            const target = findScene(draft, scene.id);
            if (!target) {
                return false;
            }
            setEntries(target, name, rules, otherwise);
            return true;
        });
    };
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
    const button = (text, key, className, onclick) => {
        const b = make('button', className, text);
        b.type = 'button';
        b.dataset.key = key;
        b.addEventListener('click', onclick);
        return b;
    };
    const todayWords = (today) => {
        if (!today) {
            return '';
        }
        return today.layout === 'sheet'
            ? [today.title || ''].concat(Array.isArray(today.lines) ? today.lines : []).filter((l) => l).join(' / ')
            : String(today.text || '');
    };

    /**
     * The fields of one entry: inputs whose placeholder is what the room's screen says.
     *
     * @param {string} name The screen.
     * @param {string} key The entry's key.
     * @param {Object} today The room screen's today.
     * @param {Object} fields The entry's fields.
     * @param {Function} onchange Called with the changed fields.
     * @returns {HTMLElement}
     */
    const fieldsBox = (name, key, today, fields, onchange) => {
        const outer = make('div', 'd-flex flex-column gap-1');
        const box = make('div', 'd-flex flex-wrap align-items-start gap-2');
        const times = (sceneNow() && sceneNow().clock && sceneNow().clock.times) || {};
        const inputs = {};
        // The live preview: what the screen shows for this entry, times written as minutes after the start.
        const preview = make('div', 'small text-muted vrroom-editor-screenpreview');
        preview.dataset.key = `${name}|${key}|preview`;
        const showPreview = () => {
            const value = (field) => {
                const typed = inputs[field] ? inputs[field].value : '';
                if (field === 'lines') {
                    const lines = typed.split('\n').filter((l) => l.trim() !== '');
                    const own = Array.isArray(today && today.lines) ? today.lines : [];
                    return lines.length ? lines : own;
                }
                return typed.trim() !== '' ? typed : String((today && today[field]) || '');
            };
            const words = {minutes: str.storyscreenminutes, never: str.storyscreennever};
            const shown = today && today.layout === 'sheet' ? [value('title')].concat(value('lines')) : [value('text')];
            preview.textContent = str.storyscreenpreview.replace('{$a}',
                shown.filter((l) => l).map((l) => previewText(l, times, words)).join(' / '));
        };
        editableFields(today).forEach((field) => {
            const label = make('label', 'small d-flex flex-column');
            const id = `vrroom-screen-${name}-${key}-${field}`;
            label.htmlFor = id;
            label.append(make('span', '', str[`storyscreen${field}`]));
            let input;
            if (field === 'lines') {
                input = make('textarea', 'form-control form-control-sm');
                input.rows = MAX_LINES;
                input.cols = 40;
                input.value = Array.isArray(fields.lines) ? fields.lines.join('\n') : '';
                input.placeholder = Array.isArray(today && today.lines) ? today.lines.join('\n') : '';
            } else if (field === 'color') {
                input = make('input', 'form-control form-control-sm form-control-color');
                input.type = 'color';
                const colour = (v) => (/^#[0-9a-f]{6}$/i.test(v || '') ? v : '');
                input.value = colour(fields.color) || colour(today && today.color) || '#ffffff';
            } else {
                input = make('input', 'form-control form-control-sm');
                input.type = 'text';
                input.maxLength = MAX_TEXT;
                input.size = field === 'title' ? 30 : 24;
                input.value = typeof fields[field] === 'string' ? fields[field] : '';
                input.placeholder = today && typeof today[field] === 'string' ? today[field] : '';
            }
            input.id = id;
            input.dataset.key = `${name}|${key}|${field}`;
            inputs[field] = input;
            input.addEventListener('input', showPreview);
            input.addEventListener('change', () => {
                const changed = Object.assign({}, fields);
                setField(changed, field, input.value);
                onchange(changed);
            });
            label.append(input);
            box.append(label);
        });
        // "Insert a clock time": writes {time:name}, or what a random order's card has,
        // into the lines (a board) or the text (a cell) where the cursor is.
        const target = inputs.lines || inputs.text;
        const names = Object.keys(times);
        const cards = cardOptions(model.getDocument().graph, ['text', 'number'], str);
        if (target && (names.length || cards.length)) {
            const label = make('label', 'small d-flex flex-column');
            label.htmlFor = `${target.id}-time`;
            label.append(make('span', '', cards.length ? str.shuffleinsert : str.storyscreeninsert));
            const select = make('select', 'form-select form-select-sm w-auto');
            select.id = `${target.id}-time`;
            select.dataset.key = `${name}|${key}|inserttime`;
            select.add(new Option('', ''));
            names.forEach((n) => select.add(new Option(n, `{time:${n}}`)));
            cards.forEach((one) => select.add(new Option(one.label, one.value)));
            // Remember the cursor: choosing in the menu takes the focus from the box.
            let cursor = null;
            target.addEventListener('blur', () => {
                cursor = [target.selectionStart, target.selectionEnd];
            });
            select.addEventListener('change', () => {
                if (!select.value) {
                    return;
                }
                if (cursor) {
                    target.setSelectionRange(cursor[0], cursor[1]);
                }
                insertCode(target, select.value);
                select.value = '';
                target.dispatchEvent(new Event('change'));
            });
            label.append(select);
            box.append(label);
        }
        showPreview();
        outer.append(box, preview);
        return outer;
    };

    const screenBox = (scene, name, today, known) => {
        const list = scene.screens && scene.screens[name];
        const changing = Array.isArray(list);
        const {rules, otherwise} = entriesOf(list);
        const extra = pending.get(name) || [];
        const box = make('details', 'vrroom-editor-screen border rounded p-2 mb-2');
        box.open = opened.has(name);
        box.addEventListener('toggle', () => (box.open ? opened.add(name) : opened.delete(name)));
        const summary = make('summary', 'small fw-bold', screenName(name));
        summary.dataset.key = `${name}|summary`;
        box.append(summary);
        if (!known) {
            box.append(make('p', 'small text-danger mb-1', str.storyscreenunknown));
        }
        box.append(make('p', 'small text-muted mb-1', str.storyscreentoday.replace('{$a}', todayWords(today) || '-')));
        if (!changing) {
            box.append(button(str.storyscreenchange, `${name}|change`, 'btn btn-sm btn-outline-primary',
                () => store(name, [], {})));
            return box;
        }
        const row = (n, when, fields, onwhen, onfields, onremove) => {
            const div = make('div', 'd-flex flex-wrap align-items-start gap-2 mb-2 border-bottom pb-2');
            div.append(make('span', 'small fw-bold pt-1', str.storyscreenif), pick(when, onwhen),
                make('span', 'small pt-1', str.storyscreenshows), fieldsBox(name, `e${n}`, today, fields, onfields),
                button(str.storyscreenremoveentry, `${name}|e${n}|remove`, 'btn btn-sm btn-outline-secondary', onremove));
            return div;
        };
        const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
        rules.forEach((r, i) => box.append(row(i, r.when, r.fields, (when) => {
            if (when && !same(when, r.when)) {
                store(name, rules.map((x, j) => (j === i ? {when: when, fields: x.fields} : x)), otherwise);
            }
        }, (fields) => store(name, rules.map((x, j) => (j === i ? {when: x.when, fields: fields} : x)), otherwise),
        () => store(name, rules.filter((x, j) => j !== i), otherwise))));
        extra.forEach((fields, k) => box.append(row(rules.length + k, null, fields, (when) => {
            if (when) {
                store(name, rules.concat([pendingEntry(extra, k).picked(when)]), otherwise);
            }
        }, (changed) => {
            pendingEntry(extra, k).setFields(changed);
        }, () => {
            extra.splice(extra.indexOf(fields), 1);
            refresh();
        })));
        const last = make('div', 'd-flex flex-wrap align-items-start gap-2');
        last.append(make('span', 'small fw-bold pt-1',
            rules.length || extra.length ? str.storyscreenotherwise : str.storyscreenalways),
            fieldsBox(name, 'otherwise', today, otherwise, (fields) => store(name, rules, fields)));
        box.append(last);
        const actions = make('div', 'd-flex flex-wrap gap-2 mt-2');
        if (rules.length + extra.length < MAX_ENTRIES - 1) {
            actions.append(button(str.storyscreenadd, `${name}|add`, 'btn btn-sm btn-outline-primary', () => {
                extra.push({});
                pending.set(name, extra);
                opened.add(name);
                refresh();
            }));
        }
        actions.append(button(str.storyscreenstop, `${name}|stop`, 'btn btn-sm btn-outline-danger', () => {
            pending.delete(name);
            store(name, [], null);
        }));
        box.append(actions);
        return box;
    };

    const refresh = () => {
        if (!ready) {
            return;
        }
        const scene = sceneNow();
        const room = roomScreens(scene);
        const changed = scene && scene.screens && typeof scene.screens === 'object' ? Object.keys(scene.screens) : [];
        const names = room.map((s) => s.name).concat(changed.filter((n) => !room.some((s) => s.name === n)));
        const focused = region.contains(document.activeElement) && document.activeElement.dataset
            ? document.activeElement.dataset.key : '';
        region.classList.toggle('d-none', !names.length);
        region.replaceChildren();
        if (!names.length) {
            return;
        }
        const heading = make('h3', 'h6 mt-2 mb-1', str.storyscreens);
        heading.id = (region.id || 'vrroom-editor-screens') + '-heading';
        region.setAttribute('aria-labelledby', heading.id);
        region.append(withHelp(heading, str.storyscreenshelp));
        names.forEach((name) => {
            const def = room.find((s) => s.name === name);
            region.append(screenBox(scene, name, def ? def.today : null, !!def));
        });
        if (focused) {
            const again = region.querySelector(`[data-key="${CSS.escape(focused)}"]`);
            if (again) {
                again.focus();
            }
        }
    };

    /**
     * Open one screen and go to it (the Story tab's Edit).
     *
     * @param {string} name The screen.
     * @returns {boolean} Whether it was found.
     */
    const open = (name) => {
        opened.add(name);
        refresh();
        const summary = region.querySelector(`summary[data-key="${CSS.escape(String(name))}|summary"]`);
        if (!summary) {
            return false;
        }
        summary.scrollIntoView({block: 'start'});
        summary.focus();
        return true;
    };

    getStrings(STRINGS.map((key) => ({key: key, component: 'mod_vrroom'}))).then((list) => {
        STRINGS.forEach((key, i) => {
            str[key] = list[i];
        });
        ready = true;
        refresh();
        return null;
    }).catch(Notification.exception);
    model.on('change', refresh);
    model.on('scene', refresh);
    return {refresh: refresh, open: open};
};
