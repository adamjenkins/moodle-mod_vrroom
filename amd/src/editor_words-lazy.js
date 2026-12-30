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
 * What is wrong with a task or a rule, in the words of the page: "Rule 1, Action 3, After (seconds)", where the check says
 * "rules[0].actions[2].delay". The server says it the same way (classes/local/editor/path_words.php: the same fields).
 *
 * @module     mod_vrroom/editor_words-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {text} from 'vrroomruntime_builtin/problems';

/** @var {Object<string, string>} The lists of a graph: the lang string that numbers an entry. */
const LISTS = {objectives: 'logicobjective', rules: 'logicrule', actions: 'logicactionno', hints: 'logichint',
    shuffles: 'shufflen', cards: 'shufflecard'};

/** @var {Object<string, string>} A field: the lang string that labels it in the page. */
export const FIELDS = {
    after: 'logicafter',
    amount: 'logicamount',
    axis: 'logicturnaxis',
    card: 'shufflewhich',
    character: 'logicperson',
    clip: 'logicturnclip',
    color: 'logiccolor',
    delay: 'logicdelay',
    fade: 'logicfade',
    first: 'shufflefirst',
    from: 'logicfrom',
    into: 'logicinto',
    item: 'logicitem',
    label: 'logicbuttonlabel',
    last: 'shufflelast',
    media: 'logicmedia',
    meter: 'logicmeter',
    'min_interval': 'logicmininterval',
    objects: 'logicobjects',
    on: 'logicwhen',
    over: 'logicover',
    part: 'logicturnpart',
    'pass_fraction': 'logicpassfraction',
    penalty: 'logichintpenalty',
    people: 'logicpeople',
    place: 'shuffleplace',
    points: 'logicpoints',
    rate: 'logicrate',
    reason: 'logicreason',
    reveal: 'shufflereveal',
    'score_at_least': 'logicscoreatleast',
    shows: 'shuffleshows',
    shuffle: 'shuffleorder',
    take: 'shuffletake',
    target: 'logictarget',
    targets: 'logictargets',
    task: 'shuffletask',
    text: 'logictext',
    threshold: 'logicthreshold',
    time: 'logictime',
    title: 'logictitle',
    value: 'logicvalue',
    within: 'logicwithin',
    zone: 'logiczone',
    zones: 'logiczones',
};

/** @var {Object<string, string>} What a teacher can bring about in the page, said for teachers: the check's string → ours. */
const SAID = {
    'graphcheck_distinctids': 'graphsaid_choose',
    'graphcheck_integerpositive': 'graphsaid_onemore',
    'graphcheck_nonemptyarray': 'graphsaid_choose',
    'graphcheck_notid': 'graphsaid_choose',
    'graphcheck_notnegative': 'graphsaid_zeromore',
    'graphcheck_numberpositive': 'graphsaid_abovezero',
    'graphcheck_textlength': 'graphsaid_text',
};

/** @var {string[]} The lang strings (mod_vrroom) that problemInWords() needs besides the problem's own. */
export const WORD_KEYS = [...new Set([LISTS, FIELDS, SAID].flatMap(Object.values))];

/**
 * A place in the graph in words.
 *
 * @param {string} path As the check names it: "objectives[1].hints[0].text".
 * @param {Object} graph The tasks and rules.
 * @param {Object<string, string>} strings Lang strings by id.
 * @returns {string} the path itself where it is none of the graph's
 */
export const pathInWords = (path, graph, strings) => {
    if (!/^(objectives|rules|meters|roles|shuffles)\[\d+\]/.test(String(path))) {
        return String(path);
    }
    const words = [];
    let field = '';
    String(path).split('.').forEach((part, i) => {
        const [, name, number] = part.match(/^([a-z_]+)(?:\[(\d+)\])?/i) || [null, '', undefined];
        // A task, meter or role is called by its name besides.
        const entry = i === 0 && graph && Array.isArray(graph[name]) ? graph[name][Number(number)] : null;
        const called = entry ? entry.title || entry.name || (name === 'rules' ? '' : entry.id) : '';
        if (LISTS[name] && number !== undefined) {
            const numbered = String(strings[LISTS[name]]).split('{$a}').join(String(Number(number) + 1));
            words.push(numbered + (called ? ` "${called}"` : ''));
        } else if (called) {
            words.push(`"${called}"`);
        } else if (FIELDS[name] && strings[FIELDS[name]]) {
            // Without what stands in brackets ("After (seconds, 0 to 10)"): the problem says the range itself.
            field = strings[FIELDS[name]].replace(/\s*\([^()]*\)$/, '');
        }
    });
    return words.concat(field ? [field] : []).join(', ');
};

/**
 * A problem of the graph in the words of the page.
 *
 * @param {{key: string, a: *}} problem As the check gives it (graph.js validate()).
 * @param {Object} graph The tasks and rules.
 * @param {Object<string, string>} strings Lang strings by id: the problem's and WORD_KEYS.
 * @returns {string}
 */
export const problemInWords = (problem, graph, strings) => {
    const {a} = problem;
    const key = SAID[problem.key] && strings[SAID[problem.key]] ? SAID[problem.key] : problem.key;
    if (a && typeof a === 'object' && a.where) {
        return text({key: key, a: Object.assign({}, a, {where: pathInWords(a.where, graph, strings)})}, strings);
    }
    return text({key: key, a: typeof a === 'string' ? pathInWords(a, graph, strings) : a}, strings);
};

/**
 * Where a problem lies.
 *
 * @param {{key: string, a: *}} problem As the check gives it.
 * @param {Object} graph The tasks and rules.
 * @param {Object<string, string>} strings Lang strings by id.
 * @returns {?{path: string, words: string}} null when it lies in no card of the page
 */
export const placeOf = ({a}, graph, strings) => {
    const path = String((a && typeof a === 'object' ? a.where : a) || '');
    return selectorsOf(path) ? {path: path, words: pathInWords(path, graph, strings)} : null;
};

/** @var {Object<string, string>} Cards of the page by the list of the graph they show. */
const CARDS = {objectives: 'objective', rules: 'rule', meters: 'meter', roles: 'role', actions: 'action', hints: 'hint',
    shuffles: 'shuffle', cards: 'card'};

/** @var {Object<string, string>} Fields that the page (data-field) calls otherwise than the graph. */
export const PAGE_FIELDS = {
    'hints.text': 'hinttext',
    'hints.penalty': 'hintpenalty',
    'actions.target': 'actiontarget',
    'rules.on': 'trigger',
    'rules.objective': 'triggerobjective',
    'rules.id': 'eventid',
    'objectives.slot': 'question',
    'objectives.steps': 'step',
    'objectives.pass_fraction': 'passfraction',
    'objectives.score_at_least': 'score',
};

/**
 * How to find a place of the graph in the page.
 *
 * @param {string} path As the check names it: "rules[0].actions[2].delay".
 * @returns {?{cards: string[], fields: string[]}} the cards, outer first, and the field's selectors; null for no card's place
 */
export const selectorsOf = (path) => {
    if (!/^(objectives|rules|meters|roles|shuffles)\[\d+\]/.test(path)) {
        return null;
    }
    const cards = [];
    let list = '';
    let field = '';
    path.split('.').forEach((part) => {
        const [, name, number] = part.match(/^([a-z_]+)(?:\[(\d+)\])?/i) || [null, '', undefined];
        if (CARDS[name] && number !== undefined) {
            cards.push(`[data-${CARDS[name]}-index="${number}"]`);
            list = name;
            field = '';
        } else if (name) {
            field = name;
        }
    });
    const other = PAGE_FIELDS[`${list}.${field}`];
    return {cards: cards, fields: field ? [`[data-key="${field}"]`, `[data-field="${field}"]`]
        .concat(other ? [`[data-field="${other}"]`] : []) : []};
};

/**
 * The control of the page for a place of the graph.
 *
 * @param {HTMLElement} root The panel with the cards.
 * @param {string} path As for selectorsOf().
 * @returns {?HTMLElement} the first control of the nearest card when the field itself is not shown
 */
export const fieldAt = (root, path) => {
    const found = selectorsOf(path);
    let card = found && root.querySelector(found.cards[0]);
    if (!card) {
        return null;
    }
    found.cards.slice(1).forEach((selector) => {
        card = card.querySelector(selector) || card;
    });
    return found.fields.map((selector) => card.querySelector(selector)).find(Boolean)
        || card.querySelector('input, select, textarea');
};

/**
 * What a meter's mark waits for, in words.
 *
 * @param {{at: number, direction: string}} threshold
 * @param {Object<string, string>} strings With mechanicsrisesto and mechanicsfallsto.
 * @returns {string}
 */
export const thresholdInWords = ({at, direction}, strings) =>
    String(strings[direction === 'up' ? 'mechanicsrisesto' : 'mechanicsfallsto']).split('{$a}').join(String(at));

/**
 * The number of a field, within what the field takes.
 *
 * @param {HTMLInputElement} input A number field: its min and max.
 * @returns {number} NaN when it holds no number
 */
export const numberWithin = (input) => {
    const [min, max] = [input.min, input.max].map((limit) => (limit === '' || limit === undefined ? null : Number(limit)));
    let number = input.value === '' ? NaN : Number(input.value);
    if (max !== null && number > max) {
        number = max;
    }
    if (min !== null && number < min) {
        number = min;
    }
    return number;
};
