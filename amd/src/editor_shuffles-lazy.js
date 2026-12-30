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
 * What comes in a random order, in the room editor (dev-docs mavr random-order/DESIGN.md): the section "Random orders" of
 * the Mechanics panel, the condition "card of a random order" of the shared picker, and the choices {card:...} that rules
 * and texts offer.
 *
 * A random order (graph.shuffles[]) has cards. Each card has a task, what appears with it, and the same few names (keys) as
 * every other card with values of its own: a text, a thing or place, or a number. The section shows the names once and, on each
 * card, its values. Edits go through model.transact(), so undo covers them; the graph is validated again on save.
 *
 * @module     mod_vrroom/editor_shuffles-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import Notification from 'core/notification';
import {getStrings} from 'core/str';
import {registerAtom} from 'mod_vrroom/editor_conditions-lazy';
import {KEY, MAX_CARDS, MAX_KEYS, MAX_SHUFFLES, MAX_WORDS} from 'vrroomruntime_builtin/shuffles';

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const list = (value) => (Array.isArray(value) ? value : []);
const fill = (text, a) => String(text).split('{$a}').join(String(a));
const fillAll = (text, a) => Object.keys(a).reduce((t, key) => t.split(`{$a->${key}}`).join(String(a[key])), String(text));

/** @var {string[]} The kinds of a name on the cards, in the order of the buttons that add one. */
export const KINDS = ['text', 'thing', 'number'];

/**
 * The random orders of a graph.
 *
 * @param {Object} graph
 * @returns {Object[]}
 */
export const shufflesIn = (graph) => list(graph && graph.shuffles).filter(isObject);

const cardsOf = (shuffle) => list(shuffle && shuffle.cards).filter(isObject);
const nameOf = (shuffle) => String(shuffle.name || shuffle.id);

/**
 * An id that is not taken: base, base2, base3 ...
 *
 * @param {string} base
 * @param {string[]} taken
 * @returns {string}
 */
const freeId = (base, taken) => {
    let id = base;
    for (let n = 2; taken.includes(id); n++) {
        id = `${base}${n}`;
    }
    return id;
};

/**
 * What a card is called: its task, else its id.
 *
 * @param {Object} graph
 * @param {Object} card
 * @returns {string}
 */
export const cardName = (graph, card) => {
    const task = list(graph && graph.objectives).find((o) => isObject(o) && card.task && o.id === card.task);
    return String((task && task.title) || card.task || card.id);
};

/**
 * The names the cards of an order have, each with its kind.
 *
 * @param {Object} shuffle
 * @returns {Object[]} [{key, kind}]
 */
export const keysOf = (shuffle) => {
    const found = new Map();
    cardsOf(shuffle).forEach((card) => {
        Object.keys(isObject(card.words) ? card.words : {}).forEach((key) => found.set(key, 'text'));
        Object.entries(isObject(card.things) ? card.things : {}).forEach(([key, value]) => {
            found.set(key, typeof value === 'number' ? 'number' : 'thing');
        });
    });
    return Array.from(found, ([key, kind]) => ({key, kind}));
};

const homeOf = (kind) => (kind === 'text' ? 'words' : 'things');

/**
 * Set a value of a card.
 *
 * @param {Object} card (changed in place)
 * @param {string} key
 * @param {string} kind text, thing or number
 * @param {string|number} value
 */
export const setValue = (card, key, kind, value) => {
    const home = homeOf(kind);
    const right = kind === 'number' ? Number(value) || 0 : String(value);
    card[home] = {...(isObject(card[home]) ? card[home] : {}), [key]: right};
};

/**
 * Add a name to every card of an order.
 *
 * @param {Object} shuffle (changed in place)
 * @param {string} kind text, thing or number
 * @param {string|number} value what each card has to begin with
 * @returns {string|null} the name, null when the cards are full
 */
export const addKey = (shuffle, kind, value) => {
    const taken = keysOf(shuffle).map((one) => one.key);
    if (taken.length >= MAX_KEYS) {
        return null;
    }
    const key = freeId({text: 'clue', thing: 'place', number: 'number'}[kind], taken);
    cardsOf(shuffle).forEach((card) => setValue(card, key, kind, value));
    return key;
};

/**
 * Take a name off every card.
 *
 * @param {Object} shuffle (changed in place)
 * @param {string} key
 */
export const removeKey = (shuffle, key) => cardsOf(shuffle).forEach((card) => ['words', 'things'].forEach((home) => {
    if (isObject(card[home])) {
        delete card[home][key];
        if (!Object.keys(card[home]).length) {
            delete card[home];
        }
    }
}));

/**
 * Every text of a document with something written otherwise, in place.
 *
 * @param {*} node
 * @param {Function} change (text) → text
 */
const eachText = (node, change) => {
    Object.keys(isObject(node) || Array.isArray(node) ? node : {}).forEach((key) => {
        if (typeof node[key] === 'string') {
            if (node[key].includes('{card:')) {
                node[key] = change(node[key]);
            }
        } else {
            eachText(node[key], change);
        }
    });
};

/**
 * Name a value of the cards otherwise, there and wherever the rules and rooms ask for it.
 *
 * @param {Object} doc The document (changed in place).
 * @param {Object} shuffle One of its graph's.
 * @param {string} from
 * @param {string} to
 * @returns {boolean} whether it was done: not for a name that is none, or is taken
 */
export const renameKey = (doc, shuffle, from, to) => {
    if (!KEY.test(to) || keysOf(shuffle).some((one) => one.key === to)) {
        return false;
    }
    cardsOf(shuffle).forEach((card) => ['words', 'things'].forEach((home) => {
        if (isObject(card[home])) {
            card[home] = Object.fromEntries(Object.entries(card[home]).map(([key, value]) => [key === from ? to : key, value]));
        }
    }));
    eachText({graph: doc.graph, scenes: doc.scenes}, (text) => ['next', 'here'].concat(cardsOf(shuffle).map((card, i) => i + 1))
        .reduce((now, which) => now.split(`{card:${shuffle.id}.${which}.${from}}`)
            .join(`{card:${shuffle.id}.${which}.${to}}`), text));
    return true;
};

/**
 * Add a random order with two cards to a graph, for the first tasks that are on no card yet.
 *
 * @param {Object} graph (changed in place)
 * @returns {Object|null} the order, null when there are enough of them
 */
export const addShuffle = (graph) => {
    const all = shufflesIn(graph);
    if (all.length >= MAX_SHUFFLES) {
        return null;
    }
    const shuffle = {id: freeId('order', all.map((one) => String(one.id))), cards: []};
    graph.shuffles = all.concat(shuffle);
    addCard(graph, shuffle);
    addCard(graph, shuffle);
    return shuffle;
};

/**
 * Add a card: with the first task that is on none, and with every name the others have.
 *
 * @param {Object} graph
 * @param {Object} shuffle (changed in place)
 * @returns {Object|null} the card, null when there are enough of them
 */
export const addCard = (graph, shuffle) => {
    const cards = cardsOf(shuffle);
    if (cards.length >= MAX_CARDS) {
        return null;
    }
    const used = shufflesIn(graph).flatMap(cardsOf).map((card) => card.task);
    const free = list(graph.objectives).find((o) => isObject(o) && o.type !== 'sequence' && !used.includes(o.id));
    const ids = cards.map((one) => one.id);
    const card = {id: Array.from({length: MAX_CARDS}, (_, i) => `card${i + 1}`).find((id) => !ids.includes(id))};
    if (free) {
        card.task = free.id;
    }
    keysOf(shuffle).forEach(({key, kind}) => {
        const like = cards.find((one) => isObject(one[homeOf(kind)]) && one[homeOf(kind)][key] !== undefined);
        setValue(card, key, kind, kind === 'text' ? '' : like[homeOf(kind)][key]);
    });
    shuffle.cards = cards.concat(card);
    return card;
};

/**
 * Take a card out, and what named it as the first or the last.
 *
 * @param {Object} shuffle (changed in place)
 * @param {number} index
 */
export const removeCard = (shuffle, index) => {
    const [gone] = shuffle.cards.splice(index, 1);
    ['first', 'last'].filter((end) => gone && shuffle[end] === gone.id).forEach((end) => delete shuffle[end]);
    if (Number.isInteger(shuffle.take) && shuffle.take >= shuffle.cards.length) {
        delete shuffle.take;
    }
};

/**
 * Whether a rule or a room asks for a random order.
 *
 * @param {Object} doc
 * @param {string} id
 * @returns {boolean}
 */
export const isUsed = (doc, id) => {
    const all = JSON.stringify([(doc.graph || {}).rules || [], doc.scenes || []]);
    return all.includes(`"shuffle":${JSON.stringify(id)}`) || all.includes(`{card:${id}.`);
};

/**
 * Forget a task that is being removed: its card stays, without a task.
 *
 * @param {Object} graph (changed in place)
 * @param {string} id
 */
export const forgetCardTask = (graph, id) => shufflesIn(graph).flatMap(cardsOf).forEach((card) => {
    if (card.task === id) {
        delete card.task;
    }
    if (Array.isArray(card.shows)) {
        card.shows = card.shows.filter((one) => one !== id);
    }
});

/**
 * What a rule or a text can ask of the random orders.
 *
 * @param {Object} graph
 * @param {string[]} kinds text, thing or number
 * @param {Object} str With shuffleref_next and shuffleref_here.
 * @returns {Object[]} [{value: '{card:...}', label}]
 */
export const cardOptions = (graph, kinds, str) => shufflesIn(graph).flatMap((shuffle) => keysOf(shuffle)
    .filter(({kind}) => kinds.includes(kind)).flatMap(({key}) => ['next', 'here'].map((which) => ({
        value: `{card:${shuffle.id}.${which}.${key}}`,
        label: fillAll(str[`shuffleref_${which}`], {order: nameOf(shuffle), key}),
    }))));

/** @var {string} Between an order and a card in the picker's value: in no id. */
const BETWEEN = '/';

/** @var {string[]} Where a card can be, in menu order (conditions.js CARD_IS). */
const CARD_IS = ['next', 'here', 'done', 'drawn'];

/**
 * The condition {"shuffle": ..., "card": ..., "is": ...} for the shared picker: the value is the order and the card, or the
 * order alone for "all reached"; what it is, is one of CARD_IS or a place in the order ("1", "2" ...).
 *
 * @var {Object}
 */
export const cardAtom = {
    key: 'shuffle',
    label: 'storyatomshuffle',
    isLabel: 'storypickcardis',
    is: CARD_IS.map((is) => [is, `storypickcard_${is}`])
        .concat(Array.from({length: MAX_CARDS}, (_, i) => [String(i + 1), String(i + 1)])),
    options: (story, words = {}) => shufflesIn((story.doc || {}).graph).flatMap((shuffle) => cardsOf(shuffle)
        .map((card) => ({value: shuffle.id + BETWEEN + card.id,
            label: `${nameOf(shuffle)}: ${cardName(story.doc.graph, card)}`}))
        .concat({value: shuffle.id + BETWEEN, label: fill(words.storypickcardover || '{$a}', nameOf(shuffle))})),
    toCondition: ({value, is}) => {
        const [shuffle, card] = String(value).split(BETWEEN);
        if (!card) {
            return {shuffle, is: 'over'};
        }
        return /^[1-9]/.test(is) ? {shuffle, card, place: Number(is)} : {shuffle, card, is: CARD_IS.includes(is) ? is : 'next'};
    },
    fromCondition: (atom) => {
        const keys = Object.keys(atom).sort().join();
        if (keys === 'is,shuffle' && atom.is === 'over') {
            return {value: atom.shuffle + BETWEEN, is: 'next'};
        }
        if (keys === 'card,is,shuffle' && CARD_IS.includes(atom.is)) {
            return {value: atom.shuffle + BETWEEN + atom.card, is: atom.is};
        }
        return keys === 'card,place,shuffle' && Number.isInteger(atom.place)
            ? {value: atom.shuffle + BETWEEN + atom.card, is: String(atom.place)} : null;
    },
};

// Registered when this module loads, as "Has an item" is.
registerAtom(cardAtom);

/** @var {string[]} The section's words (mod_vrroom strings). */
const STRINGS = ['editorchange_add', 'editorchange_delete', 'editorchange_edit', 'logicmeter', 'logicnone', 'logicobjectives',
    'mechanicsinuse', 'shuffleadd', 'shuffleany', 'shufflecard', 'shufflecardadd', 'shufflecardremove', 'shuffleclears',
    'shufflefirst', 'shufflekeyname', 'shufflekeyremove', 'shufflekeys', 'shufflelast', 'shufflename', 'shufflenew',
    'shufflenumberadd', 'shuffleremove', 'shufflereveal', 'shufflereveal_all', 'shufflereveal_next', 'shuffles', 'shufflesame',
    'shuffleshows', 'shuffletake', 'shuffletask', 'shuffletextadd', 'shufflethingadd'];

/**
 * Whatever a card can name, by room: zones, start points, people, things, blocks and items; then the tasks and meters.
 *
 * @param {Object} doc
 * @param {Object} str
 * @param {boolean} shown Only what can appear with a card.
 * @returns {Object[]} [{label, options: [{value, label}]}]
 */
const thingsIn = (doc, str, shown) => {
    const graph = doc.graph || {};
    const named = (all) => list(all).filter((one) => isObject(one) && one.id !== undefined)
        .map((one) => ({value: String(one.id), label: String(one.name || one.title || one.id)}));
    const groups = list(doc.scenes).filter(isObject).map((scene) => ({label: String(scene.name || ''),
        options: ['zones', 'interactables', 'props', 'characters'].concat(shown ? [] : ['spawn', 'items'])
            .flatMap((what) => named(scene[what]))}));
    return groups.concat(shown ? [] : [{label: str.logicobjectives, options: named(graph.objectives)}],
        [{label: str.logicmeter, options: named(graph.meters)}]).filter((group) => group.options.length);
};

/**
 * Create the section in a container.
 *
 * @param {HTMLElement} container
 * @param {Object} model The editor model (mod_vrroom/editor_model).
 * @returns {Object} {refresh(), destroy()}
 */
export const init = (container, model) => {
    const str = {};
    const uid = `vrroom-shuffles-${Math.random().toString(36).slice(2, 8)}`;
    let ready = false;
    let destroyed = false;

    const el = (tag, cls, text) => {
        const node = document.createElement(tag);
        if (cls) {
            node.className = cls;
        }
        if (text !== undefined) {
            node.textContent = text;
        }
        return node;
    };

    /**
     * Change one order of the graph.
     *
     * @param {string} key The change's string.
     * @param {number} index Which.
     * @param {Function} mutate (shuffle, graph, draft)
     */
    const change = (key, index, mutate) => {
        const shuffle = shufflesIn(model.getDocument().graph)[index];
        model.transact(fill(str[key], shuffle ? nameOf(shuffle) : str.shufflenew), (draft) => {
            const now = shufflesIn(draft.graph)[index];
            if (!now) {
                return false;
            }
            draft.graph.shuffles = shufflesIn(draft.graph);
            now.cards = cardsOf(now);
            return mutate(now, draft.graph, draft) !== false;
        });
    };

    const field = (label, control, id, col) => {
        const wrap = el('div', col);
        const lab = el('label', control.type === 'checkbox' ? 'form-check-label ms-1' : 'form-label mb-1', label);
        control.id = `${uid}-${id}`;
        // What the place named in a refused save leads to (editor_words fieldAt()).
        control.dataset.key = id.split('-').pop();
        lab.htmlFor = control.id;
        wrap.append(...(control.type === 'checkbox' ? [control, lab] : [lab, control]));
        return wrap;
    };

    const input = (type, value, onchange, extra = {}) => {
        const node = el('input', type === 'checkbox' ? 'form-check-input' : 'form-control form-control-sm');
        node.type = type;
        if (type === 'checkbox') {
            node.checked = !!value;
        } else {
            node.value = value === undefined || value === null ? '' : String(value);
        }
        Object.assign(node, extra);
        node.addEventListener('change', () => onchange(type === 'checkbox' ? node.checked : node.value));
        return node;
    };

    /**
     * A menu; a value the document no longer has stays in it.
     *
     * @param {Object[]} groups [{label, options}]
     * @param {string[]} selected
     * @param {Function} onchange (values)
     * @param {boolean} multiple
     * @returns {HTMLSelectElement}
     */
    const select = (groups, selected, onchange, multiple = false) => {
        const node = el('select', 'form-select form-select-sm');
        node.multiple = multiple;
        const known = groups.flatMap((group) => group.options.map((o) => o.value));
        const gone = selected.filter((value) => !known.includes(value)).map((value) => ({value, label: value}));
        [{label: '', options: gone}].concat(groups).filter((group) => group.options.length).forEach((group) => {
            const into = group.label ? el('optgroup') : node;
            if (group.label) {
                into.label = group.label;
                node.append(into);
            }
            group.options.forEach((o) => into.append(new Option(o.label, o.value, false, selected.includes(o.value))));
        });
        node.addEventListener('change', () => onchange(Array.from(node.selectedOptions).map((o) => o.value)));
        return node;
    };

    const button = (text, id, cls, run) => {
        const node = el('button', `btn btn-sm ${cls}`, text);
        node.type = 'button';
        node.id = `${uid}-${id}`;
        node.addEventListener('click', run);
        return node;
    };

    /**
     * Set or leave out one of an order's own settings.
     *
     * @param {number} index
     * @param {string} key
     * @param {*} value undefined: left out
     */
    const set = (index, key, value) => change('editorchange_edit', index, (shuffle) => {
        if (value === undefined) {
            delete shuffle[key];
        } else {
            shuffle[key] = value;
        }
    });

    const settings = (shuffle, index, graph) => {
        const row = el('div', 'row g-2');
        const cards = cardsOf(shuffle);
        const ends = [{label: '', options: [{value: '', label: str.shuffleany}]
            .concat(cards.map((card) => ({value: String(card.id), label: cardName(graph, card)})))}];
        const reveal = [{label: '', options: ['next', 'all'].map((value) => ({value, label: str[`shufflereveal_${value}`]}))}];
        const at = `${index}-`;
        row.append(
            field(str.shufflename, input('text', shuffle.name, (v) => set(index, 'name', v.trim() || undefined),
                {maxLength: 100}), at + 'name', 'col-12 col-md-6'),
            field(str.shufflereveal, select(reveal, [shuffle.reveal === 'all' ? 'all' : 'next'],
                ([v]) => set(index, 'reveal', v === 'all' ? 'all' : undefined)), at + 'reveal', 'col-6 col-md-3'),
            field(str.shuffletake, input('number', shuffle.take, (v) => set(index, 'take', v === '' ? undefined
                : Math.min(cards.length, Math.max(1, Math.round(Number(v)) || 1))),
            {min: 1, max: cards.length, step: 1, placeholder: cards.length}), at + 'take', 'col-6 col-md-3'),
            field(str.shufflefirst, select(ends, [String(shuffle.first || '')], ([v]) => set(index, 'first', v || undefined)),
                at + 'first', 'col-6'),
            field(str.shufflelast, select(ends, [String(shuffle.last || '')], ([v]) => set(index, 'last', v || undefined)),
                at + 'last', 'col-6'),
            field(str.shufflesame, input('checkbox', shuffle.same === true, (v) => set(index, 'same', v || undefined)),
                at + 'same', 'col-12'),
            field(str.shuffleclears, input('checkbox', shuffle.clears === true, (v) => set(index, 'clears', v || undefined)),
                at + 'clears', 'col-12'));
        return row;
    };

    const keysBox = (shuffle, index, keys, first) => {
        const box = el('fieldset', 'mt-3');
        box.append(el('legend', 'h6', str.shufflekeys));
        keys.forEach(({key}, k) => {
            const line = el('div', 'd-flex flex-wrap align-items-end gap-2 mb-2');
            const name = input('text', key, (v) => {
                const to = v.trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_');
                let done = false;
                if (to !== key) {
                    change('editorchange_edit', index, (now, graph, draft) => {
                        done = renameKey(draft, now, key, to);
                        return done;
                    });
                }
                if (!done) {
                    name.value = key;
                }
            }, {maxLength: 32});
            line.append(field(str.shufflekeyname, name, `${index}-key${k}`, ''),
                el('code', 'small text-break', `{card:${shuffle.id}.next.${key}}  {card:${shuffle.id}.here.${key}}`),
                button(fill(str.shufflekeyremove, key), `${index}-key${k}-remove`, 'btn-outline-danger',
                    () => change('editorchange_edit', index, (now) => removeKey(now, key))));
            box.append(line);
        });
        const adds = el('div', 'd-flex flex-wrap gap-2');
        KINDS.forEach((kind) => {
            const add = button(str[`shuffle${kind}add`], `${index}-add${kind}`, 'btn-outline-secondary',
                () => change('editorchange_edit', index, (now) => addKey(now, kind, {text: '', thing: first, number: 1}[kind])));
            add.disabled = keys.length >= MAX_KEYS || (kind === 'thing' && !first);
            adds.append(add);
        });
        box.append(adds);
        return box;
    };

    const cardBox = (card, c, index, about) => {
        const {graph, keys, things, shown} = about;
        const box = el('li', 'border rounded p-2 mb-2');
        box.dataset.cardIndex = String(c);
        const body = el('fieldset', 'row g-2');
        const at = `${index}-card${c}-`;
        body.append(el('legend', 'h6 col-12 mb-0', fill(str.shufflecard, c + 1)));
        const edit = (mutate) => change('editorchange_edit', index, (now) => {
            if (now.cards[c]) {
                mutate(now.cards[c]);
            }
        });
        const tasks = [{label: '', options: [{value: '', label: str.logicnone}].concat(list(graph.objectives)
            .filter((o) => isObject(o) && o.type !== 'sequence')
            .map((o) => ({value: String(o.id), label: String(o.title || o.id)})))}];
        body.append(field(str.shuffletask, select(tasks, [String(card.task || '')], ([v]) => edit((now) => {
            if (v) {
                now.task = v;
            } else {
                delete now.task;
            }
        })), at + 'task', 'col-12 col-md-6'), field(str.shuffleshows, select(shown, list(card.shows).map(String),
            (values) => edit((now) => {
                if (values.length) {
                    now.shows = values;
                } else {
                    delete now.shows;
                }
            }), true), at + 'shows', 'col-12 col-md-6'));
        keys.forEach(({key, kind}) => {
            const value = (isObject(card[homeOf(kind)]) ? card[homeOf(kind)] : {})[key];
            const put = (v) => edit((now) => setValue(now, key, kind, v));
            const control = kind === 'thing' ? select(things, [String(value ?? '')], ([v]) => put(v))
                : input(kind, value, put, kind === 'text' ? {maxLength: MAX_WORDS} : {step: 'any'});
            body.append(field(key, control, `${at}value-${key}`, kind === 'text' ? 'col-12' : 'col-12 col-md-6'));
        });
        const foot = el('div', 'col-12 d-flex justify-content-end');
        const remove = button(str.shufflecardremove, at + 'remove', 'btn-outline-danger',
            () => change('editorchange_edit', index, (now) => removeCard(now, c)));
        remove.setAttribute('aria-label', `${str.shufflecardremove}: ${fill(str.shufflecard, c + 1)}`);
        remove.disabled = about.count < 2;
        foot.append(remove);
        body.append(foot);
        box.append(body);
        return box;
    };

    const orderBox = (shuffle, index, doc) => {
        const graph = doc.graph;
        const box = el('li', 'card mb-2');
        box.dataset.shuffleIndex = String(index);
        const body = el('fieldset', 'card-body');
        body.append(el('legend', 'h6', nameOf(shuffle)), settings(shuffle, index, graph));
        const keys = keysOf(shuffle);
        const things = thingsIn(doc, str, false);
        body.append(keysBox(shuffle, index, keys, things.length ? things[0].options[0].value : ''));
        const cards = cardsOf(shuffle);
        const cardlist = el('ul', 'list-unstyled mt-3 mb-2');
        cards.forEach((card, c) => cardlist.append(cardBox(card, c, index,
            {graph, keys, things, shown: thingsIn(doc, str, true), count: cards.length})));
        const foot = el('div', 'd-flex flex-wrap justify-content-between align-items-center gap-2');
        const add = button(str.shufflecardadd, `${index}-addcard`, 'btn-secondary',
            () => change('editorchange_edit', index, (now, g) => addCard(g, now)));
        add.disabled = cards.length >= MAX_CARDS;
        const remove = button(str.shuffleremove, `${index}-remove`, 'btn-outline-danger',
            () => change('editorchange_delete', index, (now, g) => {
                g.shuffles.splice(index, 1);
                if (!g.shuffles.length) {
                    delete g.shuffles;
                }
            }));
        remove.disabled = isUsed(doc, String(shuffle.id));
        foot.append(add, ...(remove.disabled ? [el('span', 'small text-body-secondary ms-auto', str.mechanicsinuse)] : []), remove);
        body.append(cardlist, foot);
        box.append(body);
        return box;
    };

    const refresh = () => {
        if (!ready || destroyed) {
            return;
        }
        const active = document.activeElement;
        const focus = active && container.contains(active) ? active.id : '';
        const doc = model.getDocument();
        const shuffles = shufflesIn(doc.graph);
        const heading = el('h4', 'h6', str.shuffles);
        heading.id = `${uid}-heading`;
        heading.tabIndex = -1;
        container.setAttribute('aria-labelledby', heading.id);
        container.replaceChildren(heading);
        if (shuffles.length) {
            const all = el('ul', 'list-unstyled');
            shuffles.forEach((shuffle, i) => all.append(orderBox(shuffle, i, doc)));
            container.append(all);
        }
        const add = button(str.shuffleadd, 'add', 'btn-secondary', () => {
            model.transact(fill(str.editorchange_add, str.shufflenew), (draft) => {
                draft.graph = isObject(draft.graph) ? draft.graph
                    : {schema: 'vrroom-graph/1', hidden: [], objectives: [], rules: []};
                addShuffle(draft.graph);
            });
            const name = document.getElementById(`${uid}-${shuffles.length}-name`);
            if (name) {
                name.focus();
            }
        });
        add.dataset.action = 'vrroom-shuffles-add';
        add.disabled = shuffles.length >= MAX_SHUFFLES;
        container.append(add);
        if (focus) {
            (document.getElementById(focus) || heading).focus({preventScroll: true});
        }
    };

    const unsubscribe = model.on('change', refresh);
    getStrings(STRINGS.map((key) => ({key, component: 'mod_vrroom'}))).then((values) => {
        STRINGS.forEach((key, i) => {
            str[key] = values[i];
        });
        ready = true;
        refresh();
        return undefined;
    }).catch(Notification.exception);

    return {
        refresh,
        destroy: () => {
            destroyed = true;
            unsubscribe();
            container.replaceChildren();
        },
    };
};
