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
 * The goals of a person's AI talk in the room editor's AI card (a character brain's field of type "goals", dev-docs mavr
 * moodle-vrroomcharacter_ai/DESIGN.md "Goal lists"): one text input a goal with "Optional" beside it, and a button for
 * one more. The list is stored under the brain's key on the person: [{id, text, optional?, opening?, ...}].
 *
 * An entry with an "opening" (the id of the line a talk opens with) belongs to that talk of the person's: those stand in
 * a group of their own under that line's words, so an edit never mixes two lists. What an entry holds besides is kept.
 * What the person wants from a talk (a field of type "wants") is a list of the same kind: [{text, opening?}].
 * A person who has an old goal text and no list sees that text in the first row; it is stored as a list only when the
 * teacher changes the rows. Empty rows are never stored: they live here, with the rows as the form shows them.
 *
 * @module     mod_vrroom/editor_goals-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {helpFor} from 'mod_vrroom/editor_help';

/** @var {number} Characters of a line shown as a group's heading. */
const HEADING = 80;

const clone = (value) => JSON.parse(JSON.stringify(value));
const isObject = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const textOf = (row) => String(row.text || '').trim();

/**
 * The line a goal's talk opens with, '' for the list every other opening has.
 *
 * @param {Object} entry The goal.
 * @returns {string}
 */
export const openingOf = (entry) => (isObject(entry) && typeof entry.opening === 'string' ? entry.opening : '');

/**
 * An old goal text as one goal: as it is when it fits, else its first sentence, else as many whole words as fit.
 *
 * @param {string} text The text, on one line.
 * @param {number} maxlength Most characters of a goal.
 * @returns {string}
 */
export const asGoal = (text, maxlength) => {
    if (text.length <= maxlength) {
        return text;
    }
    const sentence = (text.match(/^.*?(?:[.!?](?=\s|$)|[。！？])/) || [text])[0];
    if (sentence.length <= maxlength) {
        return sentence;
    }
    const cut = text.slice(0, maxlength + 1);
    const space = cut.lastIndexOf(' ');
    return space > 0 ? cut.slice(0, space) : text.slice(0, maxlength);
};

/**
 * The rows that are goals: those with something written in them.
 *
 * @param {Object[]} rows The rows.
 * @returns {Object[]}
 */
export const written = (rows) => rows.filter((row) => textOf(row) !== '');

/**
 * The goals of one talk.
 *
 * @param {*} list The stored list (anything else is no list).
 * @param {string} opening The line the talk opens with, or ''.
 * @returns {Object[]} copies
 */
export const goalsOf = (list, opening) => (Array.isArray(list) ? list : [])
    .filter((entry) => isObject(entry) && openingOf(entry) === opening).map(clone);

/**
 * The list with the goals of one talk replaced, where they stood; every other entry is left as it is.
 *
 * @param {*} list The stored list.
 * @param {string} opening The line the talk opens with, or ''.
 * @param {Object[]} rows The talk's rows; empty ones are left out.
 * @returns {Object[]}
 */
export const withGoals = (list, opening, rows) => {
    const own = written(rows).map(clone);
    const old = Array.isArray(list) ? list : [];
    const mine = (entry) => isObject(entry) && openingOf(entry) === opening;
    const at = old.findIndex(mine);
    const others = old.filter((entry) => !mine(entry));
    // The first goals for every other opening go before the talks' own, those of a talk after all there are.
    const last = opening === '' ? 0 : others.length;
    const before = at < 0 ? last : old.slice(0, at).filter((entry) => !mine(entry)).length;
    return others.slice(0, before).concat(own, others.slice(before));
};

/**
 * What the person wants from one talk.
 *
 * @param {*} list The stored list (anything else is no list).
 * @param {string} opening The line the talk opens with, or ''.
 * @returns {string}
 */
export const wantOf = (list, opening) => textOf(goalsOf(list, opening)[0] || {});

/**
 * The list with what the person wants from one talk replaced; empty words take it out.
 *
 * @param {*} list The stored list.
 * @param {string} opening The line the talk opens with, or ''.
 * @param {string} text What they want.
 * @returns {Object[]}
 */
export const withWant = (list, opening, text) => withGoals(list, opening,
    [Object.assign({}, goalsOf(list, opening)[0], {text: text.trim()}, opening ? {opening: opening} : {})]);

/**
 * A new goal's id: g and 8 hexadecimal digits.
 *
 * @param {string[]} [taken] Ids there are.
 * @returns {string}
 */
export const newGoalId = (taken = []) => {
    let id;
    do {
        id = 'g' + Array.from(window.crypto.getRandomValues(new Uint8Array(4)), (b) => b.toString(16).padStart(2, '0')).join('');
    } while (taken.includes(id));
    return id;
};

/**
 * The lines that lead to a goal, as typed: one a line.
 *
 * @param {string} text What was typed.
 * @param {number} most Most lines.
 * @param {number} length Most characters of one.
 * @returns {string[]}
 */
export const leadsIn = (text, most, length) => text.split('\n').map((line) => line.trim().slice(0, length).trim())
    .filter((line) => line !== '').slice(0, most);

/**
 * What the server would refuse in one talk's rows.
 *
 * @param {Object[]} rows The rows.
 * @param {number} maxlength Most characters of a goal.
 * @returns {{required: boolean, rows: string[]}} required: no goal has to be met; rows: 'long', 'twice' or '' for each row
 */
export const problemsOf = (rows, maxlength) => {
    const texts = rows.map((row) => textOf(row).toLowerCase());
    return {
        required: !written(rows).some((row) => row.optional !== true),
        rows: rows.map((row, i) => {
            if (textOf(row).length > maxlength) {
                return 'long';
            }
            return texts[i] !== '' && texts.indexOf(texts[i]) < i ? 'twice' : '';
        }),
    };
};

/**
 * Lines taken out of a person's conversation: the goals, last lines (closing) and wishes (wants) of the talks
 * they opened go too. Kept, they
 * would go to the next line that gets the same id.
 *
 * @param {Object} c The person (changed).
 * @param {string[]} gone The ids of the lines taken out.
 */
export const forgetTalks = (c, gone) => {
    if (!gone.length) {
        return;
    }
    Object.values(c).filter(isObject).forEach((own) => ['goals', 'closing', 'wants'].filter((key) => Array.isArray(own[key]))
        .forEach((key) => {
            const kept = own[key].filter((entry) => !gone.includes(openingOf(entry)));
            if (kept.length) {
                own[key] = kept;
            } else {
                delete own[key];
            }
        }));
};

const el = (tag, classes, text = '') => {
    const one = document.createElement(tag);
    one.className = classes;
    if (text) {
        one.textContent = text;
    }
    return one;
};

/**
 * The goal rows of the people list, with the rows not stored yet (they outlive the list's redrawing).
 *
 * @param {Object} deps {str: the strings (filled in later), redraw(), focus(key): the field with that data-key gets the focus,
 *     announce(text)}
 * @returns {{field: Function}}
 */
export const goalRows = (deps) => {
    const {str} = deps;
    /** @var {Map} By field, by opening: {rows, offered: the old goal text shown but not stored, touched}. */
    const drafts = new Map();
    const same = (a, b) => JSON.stringify(written(a)) === JSON.stringify(written(b));

    /**
     * The rows of one talk as the form shows them: those here while they say what is stored, else the stored ones.
     *
     * @param {Map} own The field's drafts.
     * @param {Object} o field()'s options.
     * @param {string} opening The talk.
     * @returns {Object} the draft
     */
    const draftOf = (own, o, opening) => {
        const stored = goalsOf(o.list, opening);
        const listed = Array.isArray(o.list) && o.list.length > 0;
        const old = opening === '' && !listed ? String(o.old || '').replace(/\s+/g, ' ').trim() : '';
        const have = own.get(opening);
        if (have && (have.offered ? have.offered === old : same(have.rows, stored))) {
            return have;
        }
        const draft = {rows: stored, offered: old, touched: false};
        if (!stored.length) {
            draft.rows.push(newRow(o, opening, asGoal(old, o.maxlength)));
        }
        own.set(opening, draft);
        return draft;
    };

    /**
     * A row of its own id.
     *
     * @param {Object} o field()'s options.
     * @param {string} opening The talk.
     * @param {string} [text] Its text.
     * @returns {Object}
     */
    const newRow = (o, opening, text = '') => {
        const taken = (Array.isArray(o.list) ? o.list : []).filter(isObject).map((entry) => entry.id);
        return Object.assign({id: newGoalId(taken), text: text}, opening ? {opening: opening} : {});
    };

    /**
     * One talk's rows, the message under them and the button for one more.
     *
     * @param {Object} o field()'s options.
     * @param {string} opening The talk.
     * @param {Object} draft Its draft.
     * @returns {HTMLElement[]}
     */
    const talk = (o, opening, draft) => {
        const {rows} = draft;
        const keyOf = (row, part) => `${o.key}|${opening}|${row.id}|${part}`;
        const found = problemsOf(rows, o.maxlength);
        const domid = `vrroom-goals-${o.key}-${opening}`.replace(/[^A-Za-z0-9_-]+/g, '-');
        const lacking = found.required && (draft.touched || written(rows).length > 0);
        const wordsOf = {'long': str.editorgoallong.replace('{$a}', String(o.maxlength)), 'twice': str.editorgoaltwice};
        const commit = () => {
            draft.offered = '';
            draft.touched = true;
            const now = problemsOf(rows, o.maxlength);
            const words = now.rows.filter((p) => p).map((p) => wordsOf[p]).concat(now.required ? [str.editorgoalsrequired] : []);
            if (!o.store(opening, rows)) {
                deps.redraw();
            }
            if (words.length) {
                deps.announce(words[0]);
            }
        };
        const lines = rows.map((row, i) => {
            const name = str.editorgoaln.replace('{$a}', String(i + 1));
            const line = el('div', 'd-flex flex-wrap align-items-end gap-2 mb-1 w-100');
            line.dataset.region = 'vrroom-goal';
            const label = el('label', 'd-flex flex-column small flex-grow-1');
            const input = el('input', 'form-control form-control-sm');
            input.type = 'text';
            input.maxLength = o.maxlength;
            input.value = String(row.text || '');
            input.dataset.key = keyOf(row, 'text');
            input.addEventListener('change', () => {
                const was = textOf(row);
                row.text = input.value.trim();
                if (row.text !== was) {
                    commit();
                }
            });
            label.append(el('span', '', name), input);
            const optional = el('label', 'd-flex align-items-center gap-1 small mb-1');
            const box = el('input', 'form-check-input mt-0');
            box.type = 'checkbox';
            box.checked = row.optional === true;
            box.dataset.key = keyOf(row, 'optional');
            box.setAttribute('aria-label', `${str.editorgoaloptional}: ${name}`);
            box.addEventListener('change', () => {
                if (box.checked) {
                    row.optional = true;
                } else {
                    delete row.optional;
                }
                if (textOf(row)) {
                    commit();
                }
            });
            optional.append(box, el('span', '', str.editorgoaloptional));
            line.append(label, optional);
            if (o.leads > 0) {
                const lead = el('label', 'd-flex flex-column small w-100 order-last');
                const says = el('textarea', 'form-control form-control-sm');
                says.rows = 2;
                says.value = (Array.isArray(row.leads) ? row.leads : []).join('\n');
                says.dataset.key = keyOf(row, 'leads');
                says.setAttribute('aria-label', `${str.editorgoalleads}: ${name}`);
                says.addEventListener('change', () => {
                    const leads = leadsIn(says.value, o.leads, o.leadlength);
                    says.value = leads.join('\n');
                    if (leads.length) {
                        row.leads = leads;
                    } else {
                        delete row.leads;
                    }
                    if (textOf(row)) {
                        commit();
                    }
                });
                lead.append(el('span', '', str.editorgoalleads), says);
                line.append(lead);
            }
            if (rows.length > 1) {
                const remove = el('button', 'btn btn-sm btn-outline-secondary',
                    str.editorgoalremove.replace('{$a}', String(i + 1)));
                remove.type = 'button';
                remove.dataset.key = keyOf(row, 'remove');
                remove.addEventListener('click', () => {
                    rows.splice(i, 1);
                    if (textOf(row)) {
                        commit();
                    } else {
                        deps.redraw();
                    }
                    // The goal that took its place, or the last one.
                    deps.focus(keyOf(rows[Math.min(i, rows.length - 1)], 'text'));
                });
                line.append(remove);
            }
            const said = lacking ? [`${domid}-required`] : [];
            if (found.rows[i]) {
                const problem = el('p', 'small text-danger w-100 mb-1', wordsOf[found.rows[i]]);
                problem.id = `${domid}-${i}`;
                said.unshift(problem.id);
                input.setAttribute('aria-invalid', 'true');
                line.append(problem);
            }
            if (said.length) {
                input.setAttribute('aria-describedby', said.join(' '));
            }
            return line;
        });
        if (lacking) {
            const message = el('p', 'small text-danger mb-1 w-100', str.editorgoalsrequired);
            message.id = `${domid}-required`;
            lines.push(message);
        }
        const add = el('button', 'btn btn-sm btn-outline-primary mb-1', str.editorgoaladd);
        add.type = 'button';
        add.disabled = rows.length >= o.max;
        add.dataset.key = `${o.key}|${opening}|add`;
        add.addEventListener('click', () => {
            if (rows.length >= o.max) {
                return;
            }
            const row = newRow(o, opening);
            rows.push(row);
            deps.redraw();
            deps.focus(keyOf(row, 'text'));
        });
        return lines.concat([add]);
    };

    /**
     * The field: the goals of every opening without a list of its own, then each talk that has one.
     *
     * @param {Object} o {key: the field's name in data-key, label, help, max: most goals of a list, maxlength: most characters of
     *     one, leads: most lines that lead to a goal (0: none), leadlength: most characters of one, list: the stored
     *     list, old: the person's old goal text, lines: the conversation's lines by id,
     *     store(opening, rows): stores them and draws the list again; false when nothing changed}
     * @returns {HTMLElement}
     */
    const field = (o) => {
        if (!drafts.has(o.key)) {
            drafts.set(o.key, new Map());
        }
        const own = drafts.get(o.key);
        const lines = isObject(o.lines) ? o.lines : {};
        // A talk whose last goal was just emptied stays in the form while its line is there.
        const openings = (Array.isArray(o.list) ? o.list : []).map(openingOf)
            .concat(Array.from(own.keys()).filter((id) => own.get(id).touched && lines[id]));
        const box = el('fieldset', 'w-100 mb-2 vrroom-editor-goals');
        const legend = el('legend', 'small fw-bold float-none w-auto mb-0', o.label);
        box.append(legend);
        if (o.help) {
            legend.append(' ', helpFor(o.label, o.help));
        }
        box.append(...talk(o, '', draftOf(own, o, '')));
        Array.from(new Set(openings)).filter((opening) => opening !== '').forEach((opening) => {
            const words = String((lines[opening] || {}).text || '').trim() || opening;
            const group = el('fieldset', 'border-start ps-2 mt-2 w-100');
            group.dataset.opening = opening;
            group.append(el('legend', 'small fw-bold float-none w-auto mb-0', str.editorgoalsopening
                .replace('{$a}', () => (words.length > HEADING ? words.slice(0, HEADING - 1) + '…' : words))),
            ...talk(o, opening, draftOf(own, o, opening)));
            box.append(group);
        });
        return box;
    };

    return {field: field};
};

/**
 * What a person wants from their talks: one box for every talk, and one for each talk with goals or wishes of its own.
 *
 * @param {Object} o {key: the field's name in data-key, label, help, maxlength, list: the stored list, goals: the person's
 *     goal list, lines: the conversation's lines by id, str: the strings, store(opening, text)}
 * @returns {HTMLElement}
 */
export const wantsField = (o) => {
    const lines = isObject(o.lines) ? o.lines : {};
    const openings = [o.goals, o.list].flatMap((list) => (Array.isArray(list) ? list : []).map(openingOf));
    const box = el('div', 'w-100 mb-2 vrroom-editor-wants');
    Array.from(new Set([''].concat(openings))).forEach((opening) => {
        const words = String((lines[opening] || {}).text || '').trim() || opening;
        const label = opening === '' ? o.label : o.str.editorgoalsopening
            .replace('{$a}', () => (words.length > HEADING ? words.slice(0, HEADING - 1) + '…' : words));
        const wrap = el('div', 'd-flex align-items-start w-100' + (opening === '' ? '' : ' border-start ps-2'));
        const labelled = el('label', 'd-flex flex-column small flex-grow-1 mb-1');
        const input = el('textarea', 'form-control form-control-sm');
        input.rows = 2;
        input.maxLength = o.maxlength;
        input.value = wantOf(o.list, opening);
        input.dataset.key = `${o.key}|${opening}`;
        if (opening !== '') {
            input.setAttribute('aria-label', `${o.label}: ${label}`);
        }
        input.addEventListener('change', () => o.store(opening, input.value));
        labelled.append(el('span', '', label), input);
        wrap.append(labelled);
        if (opening === '' && o.help) {
            const help = helpFor(o.label, o.help);
            help.dataset.key = `${o.key}|help`;
            wrap.append(help);
        }
        box.append(wrap);
    });
    return box;
};
