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
 * The condition picker of the room editor (DESIGN-story-editor.md §4): one control that builds a condition of
 * conditions.php from lists of what the story has, so no id is ever typed.
 *
 * A condition the picker edits is a list of rows, all of which must hold or any of which may, each row one atom,
 * possibly negated: {mode: 'all'|'any', rows: [{negate, key, value, is}]}. toCondition() writes the smallest condition
 * for it (one row: the atom itself); fromCondition() reads one back, or null for a condition deeper than that (the
 * picker then shows it in words with a Replace button, and leaves it as it is: an untouched condition is never
 * rewritten).
 *
 * The atoms are a registry: registerAtom({key, label, options(story), hasIs}) adds one (VR Assign's "Has an item")
 * without editing this file. Built in: a conversation ending, a task done, a time of the room clock (before or after),
 * how often the room has started, a card of a random order (editor_shuffles),
 * a house rule cleared (only in a house rule's from), a course activity complete, a thing used, and someone at a
 * role-play place letting the student through (only in a house rule's until).
 *
 * @module     mod_vrroom/editor_conditions-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import Log from 'core/log';
import {getStrings} from 'core/str';
import {countedNames} from 'mod_vrroom/editor_dialogue-lazy';
import {endingOf} from 'mod_vrroom/editor_storyflow-lazy';

/** @var {Map} key → atom definition. */
const ATOMS = new Map();

/**
 * Add an atom to the picker.
 *
 * @param {Object} atom {key, label (lang string key of mod_vrroom, or text), options(story) → [{value, label}],
 *     hasIs (a time's before/after), is ([[value, words key]]: a second choice of another kind, the first by default),
 *     isLabel (words key of what that choice is called)}
 */
export const registerAtom = (atom) => {
    if (atom && typeof atom.key === 'string' && typeof atom.options === 'function') {
        // The atom itself, not a copy: a label may be a getter that has its words only once they are loaded.
        ATOMS.set(atom.key, atom);
    }
};

/**
 * The atoms the picker offers.
 *
 * @param {string[]|null} allowed Only these keys (a place's allowed atoms), or null for all.
 * @returns {Object[]}
 */
export const atoms = (allowed = null) => [...ATOMS.values()].filter((a) => !allowed || allowed.includes(a.key));

/**
 * Every conversation ending of the scene's people: [{value: '<charid>-<End>', label: '<End> (<person>)'}].
 *
 * @param {Object|null} scene The story's scene.
 * @returns {Object[]}
 */
export const endingsOf = (scene) => {
    const out = [];
    ((scene && scene.characters) || []).forEach((c) => {
        const lines = c && c.dialogue && c.dialogue.lines ? c.dialogue.lines : {};
        Object.keys(lines).forEach((id) => (lines[id].replies || []).forEach((reply) => {
            if (reply && typeof reply.end === 'string' && reply.end !== '') {
                const value = c.id + '-' + reply.end;
                if (!out.some((o) => o.value === value)) {
                    out.push({value: value, label: `${reply.end.replace(/_/g, ' ')} (${c.name || c.id})`});
                }
            }
        }));
        // A person who talks with the AI reaches goal and effort through it (host::SERVER_ENDINGS).
        if (c && c.ai && c.ai.enabled) {
            ['goal', 'effort'].forEach((end) => {
                const value = c.id + '-' + end;
                if (!out.some((o) => o.value === value)) {
                    out.push({value: value, label: `${end} (${c.name || c.id})`});
                }
            });
        }
        // What a reply counts as while the talk goes on.
        countedNames(c).forEach((counts) => out.push({value: c.id + '-' + counts,
            label: `${counts.replace(/[_-]/g, ' ')} (${c.name || c.id})`}));
    });
    return out;
};

registerAtom({key: 'ending', label: 'storyatomending', options: (story) => endingsOf(story.scene)});
registerAtom({key: 'objective', label: 'storyatomobjective',
    options: (story) => ((story.doc.graph || {}).objectives || []).map((o) => ({value: o.id, label: o.title || o.id}))});
registerAtom({key: 'time', label: 'storyatomtime', hasIs: true,
    options: (story) => Object.keys((story.scene && story.scene.clock && story.scene.clock.times) || {})
        .map((t) => ({value: t, label: t}))});
registerAtom({key: 'rule', label: 'storyatomrule',
    options: (story) => ((story.scene && story.scene.houserules) || []).filter((r) => !(r.from || []).length)
        .map((r) => ({value: r.id, label: r.name || r.id}))});
registerAtom({key: 'activity', label: 'storyatomactivity',
    options: (story) => (story.activities || []).map((a) => ({value: Number(a.cmid || a.id), label: a.name || ''}))});
registerAtom({key: 'object', label: 'storyatomobject',
    options: (story) => ((story.scene && story.scene.interactables) || []).filter((i) => i && i.id)
        .map((i) => ({value: i.id, label: i.title || i.name || i.id}))});
registerAtom({key: 'cleared', label: 'storyatomcleared',
    options: (story) => (story.spots || []).filter((s) => /^roleplay:/.test(String(s.spot)))
        .map((s) => ({value: s.spot, label: s.label || s.spot}))});

/** @var {number} The highest round a condition may ask for (conditions.php MAX_ROUND). */
const MAX_ROUND = 50;
// How often the room has started: from that round on, or in that one only.
registerAtom({key: 'round', label: 'storyatomround', is: [['from', 'storypickfrom'], ['only', 'storypickonly']],
    options: () => Array.from({length: MAX_ROUND}, (_, i) => ({value: i + 1, label: String(i + 1)}))});

/**
 * A condition on a card of a random order as a row: its atom knows how (editor_shuffles).
 *
 * @param {boolean} negate
 * @param {Object} atom
 * @returns {Object|null}
 */
const cardRow = (negate, atom) => {
    const row = ATOMS.has('shuffle') ? ATOMS.get('shuffle').fromCondition(atom) : null;
    return row && {negate: negate, key: 'shuffle', ...row};
};

/**
 * One atom (possibly under a not) as a row, or null.
 *
 * @param {*} node A condition.
 * @returns {Object|null} {negate, key, value, is}
 */
const rowOf = (node) => {
    if (!node || typeof node !== 'object' || Array.isArray(node)) {
        return null;
    }
    let negate = false;
    let atom = node;
    if (Object.keys(node).length === 1 && Object.prototype.hasOwnProperty.call(node, 'not')) {
        negate = true;
        atom = node.not;
        if (!atom || typeof atom !== 'object' || Array.isArray(atom)) {
            return null;
        }
    }
    if (Object.prototype.hasOwnProperty.call(atom, 'time')) {
        return Object.keys(atom).length === 2 && (atom.is === 'before' || atom.is === 'after')
            ? {negate: negate, key: 'time', value: atom.time, is: atom.is} : null;
    }
    if (Object.prototype.hasOwnProperty.call(atom, 'round')) {
        return Object.keys(atom).length === 2 && (atom.is === 'from' || atom.is === 'only')
            ? {negate: negate, key: 'round', value: atom.round, is: atom.is} : null;
    }
    const keys = Object.keys(atom);
    if (keys.includes('shuffle')) {
        return cardRow(negate, atom);
    }
    if (keys.length !== 1 || ['not', 'all', 'any'].includes(keys[0])) {
        return null;
    }
    return {negate: negate, key: keys[0], value: atom[keys[0]]};
};

/**
 * A condition as the picker's rows, or null when it is deeper than rows can say.
 *
 * @param {*} condition A condition, or null/undefined for none.
 * @returns {Object|null} {mode, rows}
 */
export const fromCondition = (condition) => {
    if (condition === null || condition === undefined) {
        return {mode: 'all', rows: []};
    }
    const one = rowOf(condition);
    if (one) {
        return {mode: 'all', rows: [one]};
    }
    if (condition && typeof condition === 'object' && Object.keys(condition).length === 1) {
        const mode = Object.keys(condition)[0];
        if ((mode === 'all' || mode === 'any') && Array.isArray(condition[mode])) {
            const rows = condition[mode].map(rowOf);
            return rows.every((r) => r) ? {mode: mode, rows: rows} : null;
        }
    }
    return null;
};

/**
 * The rows as a condition: the atom itself for one row, all/any of them for more, null for none.
 *
 * @param {Object} picked {mode, rows}
 * @returns {Object|null}
 */
export const toCondition = (picked) => {
    const plainOf = (row) => {
        if (row.key === 'shuffle') {
            return ATOMS.get('shuffle').toCondition(row);
        }
        return row.key === 'round' ? {round: row.value, is: row.is === 'only' ? 'only' : 'from'} : {[row.key]: row.value};
    };
    const atomOf = (row) => {
        const atom = row.key === 'time' ? {time: row.value, is: row.is === 'before' ? 'before' : 'after'} : plainOf(row);
        return row.negate ? {not: atom} : atom;
    };
    const rows = (picked && picked.rows ? picked.rows : []).filter((r) => r && r.key && r.value !== '' &&
        r.value !== null && r.value !== undefined);
    if (!rows.length) {
        return null;
    }
    if (rows.length === 1) {
        return atomOf(rows[0]);
    }
    return {[picked.mode === 'any' ? 'any' : 'all']: rows.map(atomOf)};
};

/**
 * A house rule's from/until (a list, all of which… in the stored form: any one clears/starts it) as rows: each entry
 * one row, mode any. Null when an entry is deeper than a row.
 *
 * @param {Array} list The rule's from or until.
 * @returns {Object|null}
 */
export const fromList = (list) => {
    const rows = (Array.isArray(list) ? list : []).map(rowOf);
    return rows.every((r) => r) ? {mode: 'any', rows: rows} : null;
};

/**
 * Rows as a house rule's list (one entry a row).
 *
 * @param {Object} picked {rows}
 * @returns {Object[]}
 */
export const toList = (picked) => {
    const one = (row) => toCondition({mode: 'all', rows: [row]});
    return (picked && picked.rows ? picked.rows : []).map(one).filter((c) => c);
};

/**
 * Whether the person of an ending row still has that ending (for a warning beside a row whose ending is gone).
 *
 * @param {Object|null} scene The story's scene.
 * @param {string} value An ending id.
 * @returns {boolean}
 */
export const endingExists = (scene, value) => !!endingOf((scene && scene.characters) || [], value) &&
    endingsOf(scene).some((e) => e.value === value);

/**
 * Draw the picker into a container.
 *
 * The rows on screen are the picker's own state: read once from the value (and again by set()), changed by the
 * controls, and written back through onChange() as a condition (rows without a value yet are left out of it).
 *
 * @param {HTMLElement} container Where.
 * @param {Object} options {story: {doc, scene, activities, spots}, allowed: atom keys or null, value: the condition
 *     (or, with list: true, the list), list: whether it is a house rule's list, words: lang strings (storyatom*,
 *     storypick*), describe: condition → words, onChange: (condition or list) → void, idprefix}
 * @returns {Object} {set(value)}
 */
export const picker = (container, options) => {
    const words = options.words || {};
    const w = (key) => words[key] || key;
    const read = (value) => (options.list ? fromList(value) : fromCondition(value));
    // Null: a condition deeper than rows, kept as it is (raw) until replaced.
    let picked = read(options.value);
    let raw = options.value;
    let counter = 0;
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
    const select = (label, choices, current, onchange) => {
        const el = make('select', 'form-select form-select-sm w-auto');
        el.id = `${options.idprefix || 'vrroom-cond'}-${++counter}`;
        el.setAttribute('aria-label', label);
        choices.forEach(([value, text]) => {
            const o = make('option', '', text);
            o.value = String(value);
            o.selected = String(value) === String(current);
            el.append(o);
        });
        el.addEventListener('change', () => onchange(el.value));
        return el;
    };
    const emit = () => {
        // A row still being filled in (no value yet) holds the change back, so the caller's redraw never takes it away.
        const incomplete = picked && picked.rows.some((row) => row.value === undefined || row.value === '');
        if (typeof options.onChange === 'function' && !incomplete) {
            options.onChange(options.list ? toList(picked) : toCondition(picked));
        }
    };
    const choicesOf = (row) => {
        const atom = ATOMS.get(row.key);
        const choices = atom ? atom.options(options.story, words) : [];
        const list = choices.map((c) => [c.value, c.label]);
        if (row.value === '' || row.value === undefined) {
            list.unshift(['', w('storypickchoose')]);
        } else if (!choices.some((c) => c.value === row.value)) {
            // A value the story no longer has (a renamed ending): kept and shown as it is.
            list.unshift([row.value, String(row.value)]);
        }
        return list;
    };
    const draw = () => {
        container.replaceChildren();
        // The same row has the same id each time, so that whoever draws all of it anew can find the focus again.
        counter = 0;
        if (!picked) {
            const p = make('p', 'mb-1', options.describe ? options.describe(raw) : JSON.stringify(raw));
            const replace = make('button', 'btn btn-sm btn-outline-secondary', w('storypickreplace'));
            replace.type = 'button';
            replace.addEventListener('click', () => {
                picked = {mode: options.list ? 'any' : 'all', rows: []};
                emit();
                draw();
            });
            container.append(p, replace);
            return;
        }
        const box = make('div', 'vrroom-condpicker');
        if (!options.list && picked.rows.length > 1) {
            box.append(select(w('storypickmode'), [['all', w('storypickall')], ['any', w('storypickany')]], picked.mode,
                (v) => {
                    picked.mode = v;
                    emit();
                }));
        }
        picked.rows.forEach((row, index) => {
            const line = make('div', 'd-flex flex-wrap align-items-center gap-1 my-1');
            const neg = select(w('storypicknegate'), [['', w('storypickis')], ['not', w('storypicknot')]],
                row.negate ? 'not' : '', (v) => {
                    row.negate = v === 'not';
                    emit();
                });
            const kind = select(w('storypickkind'), atoms(options.allowed).map((a) => [a.key, w(a.label)]), row.key,
                (v) => {
                    row.key = v;
                    row.value = '';
                    emit();
                    draw();
                });
            const value = select(w('storypickvalue'), choicesOf(row), row.value === undefined ? '' : row.value, (v) => {
                const atom = ATOMS.get(row.key);
                const choice = (atom ? atom.options(options.story) : []).find((c) => String(c.value) === v);
                row.value = choice ? choice.value : v;
                emit();
            });
            line.append(neg, kind, value);
            const atom = ATOMS.get(row.key);
            if (atom && atom.hasIs) {
                line.append(select(w('storypicktimeis'), [['after', w('storypickafter')], ['before', w('storypickbefore')]],
                    row.is || 'after', (v) => {
                        row.is = v;
                        emit();
                    }));
            }
            if (atom && atom.is) {
                line.append(select(w(atom.isLabel || 'storypickround'), atom.is.map(([value, key]) => [value, w(key)]),
                    atom.is.some(([value]) => value === row.is) ? row.is : atom.is[0][0], (v) => {
                        row.is = v;
                        emit();
                    }));
            }
            const remove = make('button', 'btn btn-sm btn-outline-danger', w('storypickremove'));
            remove.type = 'button';
            remove.addEventListener('click', () => {
                picked.rows.splice(index, 1);
                emit();
                draw();
            });
            line.append(remove);
            box.append(line);
        });
        const add = make('button', 'btn btn-sm btn-outline-secondary', w('storypickadd'));
        add.type = 'button';
        add.addEventListener('click', () => {
            const first = atoms(options.allowed)[0];
            picked.rows.push({negate: false, key: first ? first.key : 'ending', value: '', is: 'after'});
            draw();
            const selects = container.querySelectorAll('select');
            if (selects.length) {
                selects[selects.length - 1].focus();
            }
        });
        box.append(add);
        container.append(box);
    };
    draw();
    return {
        set: (value) => {
            raw = value;
            picked = read(value);
            draw();
        },
    };
};

/**
 * The words every picker uses (mod_vrroom strings). An atom another module registers brings its label as text (it may be
 * a getter that has the words once that module has loaded them); a label that is none of these words is shown as it is.
 */
const PICKER_WORDS = ['storyatomactivity', 'storyatomcleared', 'storyatomending', 'storyatomobject', 'storyatomobjective',
    'storyatomround', 'storyatomrule', 'storyatomshuffle', 'storyatomtime', 'storycondactivity', 'storycondafter', 'storycondand',
    'storycondbefore', 'storycondcleared', 'storycondending', 'storycondnot', 'storycondobject', 'storycondobjective',
    'storycondor', 'storycondround_from', 'storycondround_only', 'storycondrule', 'storypickadd', 'storypickafter',
    'storypickall', 'storypickany', 'storypickbefore', 'storypickcard_done', 'storypickcard_drawn', 'storypickcard_here',
    'storypickcard_next', 'storypickcardis', 'storypickcardover', 'storypickchoose', 'storypickfrom', 'storypickis',
    'storypickkind', 'storypickmode', 'storypicknegate', 'storypicknot', 'storypickonly', 'storypickremove', 'storypickreplace',
    'storypickround', 'storypicktimeis', 'storypickvalue'];

/** @var {Object} The words loaded so far, by key. */
const loadedWords = {};

/**
 * The picker's words (PICKER_WORDS), loaded once.
 *
 * @returns {Promise<Object>} words by key
 */
export const loadWords = () => {
    const keys = PICKER_WORDS.filter((k) => loadedWords[k] === undefined);
    // An atom's label that looks like a lang key of mod_vrroom ('itemsconditionhas') is loaded too, each on its own, so a
    // label that is no key (text, or a getter's word before its strings load) leaves the others as they are.
    const labels = Array.from(ATOMS.values()).map((a) => a.label)
        .filter((k, i, all) => typeof k === 'string' && /^[a-z][a-z0-9_]{3,}$/.test(k) && all.indexOf(k) === i
            && loadedWords[k] === undefined && !keys.includes(k));
    const own = keys.length ? getStrings(keys.map((key) => ({key: key, component: 'mod_vrroom'}))).then((list) => {
        keys.forEach((key, i) => {
            loadedWords[key] = list[i];
        });
        return null;
    }) : Promise.resolve(null);
    const theirs = labels.map((key) => getStrings([{key: key, component: 'mod_vrroom'}]).then(([text]) => {
        loadedWords[key] = text;
        return null;
    }).catch(() => null));
    return Promise.all([own].concat(theirs)).then(() => loadedWords);
};

/**
 * A picker ready to put anywhere: an element now, drawn once the words are loaded.
 *
 * @param {Function} storyOf () → {doc, scene, activities, spots}: read when the picker draws its choices
 * @param {Object} options {allowed: atom keys or null, list, idprefix}
 * @returns {Function} (value, onChange) → HTMLElement
 */
export const conditionPicker = (storyOf, options = {}) => (value, onChange) => {
    const box = document.createElement('div');
    box.className = 'vrroom-condition-picker';
    loadWords().then((words) => {
        picker(box, {story: storyOf(), allowed: options.allowed || null, list: !!options.list, value: value,
            words: words, onChange: onChange, idprefix: options.idprefix});
        return null;
    }).catch(Log.debug);
    return box;
};
