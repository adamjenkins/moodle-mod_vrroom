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
 * Things that come in a random order (a graph's shuffles; dev-docs mavr random-order/DESIGN.md).
 *
 * A shuffle is a deck of cards. A card holds everything that belongs to one checkpoint (one gift, one suspect): its task,
 * what is there only while it is its turn (shows), ids and numbers (things) and texts (words). Each time the room starts, some
 * or all of the cards are drawn in an order. An action or a text asks for what the order brought by {card:<shuffle>.<which>.<key>}:
 * which is next, here (the card reached last) or a place (1, 2 ...); {card:<shuffle>.done} and {card:<shuffle>.all} are how many
 * are reached and drawn.
 *
 * The order is worked out from a seed the server keeps with the attempt, the shuffle's id and the round, so the page and the
 * server always have the same one and nothing the page sends can change it. Twin of \mod_vrroom\local\graph\shuffles (PHP): the
 * same orders for the same seed (the shared fixture tests/fixtures/shuffles/orders.json).
 *
 * Dependency-free so that node --test loads it.
 *
 * @module     vrroomruntime_builtin/shuffles
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number} Most shuffles in a graph. */
export const MAX_SHUFFLES = 8;

/** @var {number} Most cards in one shuffle. */
export const MAX_CARDS = 24;

/** @var {number} Most keys on one card (things and words together). */
export const MAX_KEYS = 12;

/** @var {number} Longest text on a card, in Unicode code points. */
export const MAX_WORDS = 500;

/** @var {number} How many things of the cards one action may ask for (shuffles::MAX_REFS). */
export const MAX_REFS = 20;

/** @var {RegExp} The key of a thing or a text on a card. */
export const KEY = /^[a-z][a-z0-9_]{0,31}$/;

/** @var {RegExp} An id on a card: a thing, a piece of a set, or somebody's side or home (graph.js isAlong()). */
export const THING = /^@?[A-Za-z0-9_-]{1,64}(#[1-9][0-9]{0,4})?$/;

/** @var {number} So many times another order is looked for when a round's would be that of the round before. */
const TRIES = 8;

const TOKEN = /\{card:([A-Za-z0-9_-]{1,64})\.(?:(done|all)|(next|here|[1-9][0-9]?)\.([a-z][a-z0-9_]{0,31}))\}/g;

/** @var {string[]} What of an action is never filled in: what it does, and a question's number. */
const PLAIN = ['do', 'slot'];

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isName = (value) => typeof value === 'string' && value !== '';
const listOf = (value) => (Array.isArray(value) ? value : []);

/**
 * A graph's shuffles as the evaluator uses them; what is no shuffle or no card is left out.
 *
 * @param {Object} graph
 * @returns {Map<string, Object>} id → {id, cards: Map(id → {task, shows, fields: Map}), take, first, last, next (one at a time),
 *     clears, same, pooled (not every card is drawn)}
 */
export const shufflesOf = (graph) => {
    const defs = new Map();
    listOf(isObject(graph) ? graph.shuffles : null).slice(0, MAX_SHUFFLES).forEach((raw) => {
        if (!isObject(raw) || !isName(raw.id) || defs.has(raw.id)) {
            return;
        }
        const cards = new Map();
        listOf(raw.cards).slice(0, MAX_CARDS).forEach((card) => {
            if (!isObject(card) || !isName(card.id) || cards.has(card.id)) {
                return;
            }
            const fields = new Map();
            [card.things, card.words].filter(isObject).forEach((list) => Object.keys(list).forEach((key) => {
                if (typeof list[key] === 'string' || Number.isFinite(list[key])) {
                    fields.set(key, list[key]);
                }
            }));
            cards.set(card.id, {task: isName(card.task) ? card.task : '', shows: listOf(card.shows).filter(isName), fields});
        });
        if (!cards.size) {
            return;
        }
        const first = cards.has(raw.first) ? raw.first : null;
        const last = cards.has(raw.last) && raw.last !== first ? raw.last : null;
        const fixed = (first === null ? 0 : 1) + (last === null ? 0 : 1);
        const take = Math.max(1, fixed, Math.min(cards.size, Number.isInteger(raw.take) ? raw.take : cards.size));
        defs.set(raw.id, {id: raw.id, cards, take, first, last, next: raw.reveal !== 'all', clears: raw.clears === true,
            same: raw.same === true, pooled: take < cards.size});
    });
    return defs;
};

/**
 * Random numbers from a text: mulberry32 (Tommy Ettinger, public domain) on the text's FNV-1a hash.
 *
 * @param {string} text ASCII
 * @returns {Function} the next whole number from 0 to 2^32 - 1
 */
/* eslint-disable no-bitwise */
const numbersFrom = (text) => {
    let hash = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
        hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193) >>> 0;
    }
    return () => {
        hash = (hash + 0x6d2b79f5) >>> 0;
        let t = Math.imul(hash ^ (hash >>> 15), hash | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return (t ^ (t >>> 14)) >>> 0;
    };
};
/* eslint-enable no-bitwise */

/**
 * The order of a round: never that of the round before while there is another.
 *
 * @param {Object} def the shuffle (shufflesOf())
 * @param {number} seed
 * @param {number} round
 * @param {string[]} before the order of the round before; [] for none
 * @returns {string[]} the ids of the cards drawn
 */
export const deal = (def, seed, round, before = []) => {
    const pool = Array.from(def.cards.keys()).filter((id) => id !== def.first && id !== def.last);
    const count = def.take - (def.first === null ? 0 : 1) - (def.last === null ? 0 : 1);
    let order = [];
    for (let attempt = 0; attempt < TRIES; attempt++) {
        const number = numbersFrom(`${seed}:${def.id}:${round}:${attempt}`);
        const cards = pool.slice();
        for (let i = cards.length - 1; i > 0; i--) {
            const j = number() % (i + 1);
            [cards[i], cards[j]] = [cards[j], cards[i]];
        }
        order = [def.first, ...cards.slice(0, count), def.last].filter((id) => id !== null);
        if (order.join(' ') !== before.join(' ')) {
            break;
        }
    }
    return order;
};

/**
 * Whether a text, or anything in an action, asks for a card.
 *
 * @param {*} value
 * @returns {boolean}
 */
export const asksForCard = (value) => {
    if (typeof value === 'string') {
        return value.indexOf('{card:') >= 0;
    }
    return value !== null && typeof value === 'object' && Object.values(value).some(asksForCard);
};

/**
 * What a card reference stands for.
 *
 * @param {Map} defs shufflesOf()
 * @param {Object} states shuffle id → {order, done, next} (Shuffles.states())
 * @param {string[]} parts the shuffle, the count asked for, which card, its key
 * @returns {string|number|null} null when there is no such card or it lacks the key
 */
const lookUp = (defs, states, [shuffle, count, which, key]) => {
    const def = defs.get(shuffle);
    const state = states[shuffle];
    if (!def || !state) {
        return null;
    }
    if (count) {
        return count === 'done' ? state.done.length : state.order.length;
    }
    const ids = {next: state.next, here: state.done[state.done.length - 1]};
    const card = def.cards.get(which in ids ? ids[which] : state.order[Number(which) - 1]);
    return card && card.fields.has(key) ? card.fields.get(key) : null;
};

/**
 * A text with its card references written out; one with nothing to stand for is left out.
 *
 * @param {string} text
 * @param {Map} defs shufflesOf()
 * @param {Object} states Shuffles.states()
 * @returns {string}
 */
export const fillCards = (text, defs, states) => text.replace(TOKEN, (whole, ...parts) => {
    const found = lookUp(defs, states || {}, parts.slice(0, 4));
    return found === null ? '' : String(found);
});

/**
 * An action with its card references filled in. A value that is a reference and nothing else becomes what the card has: a
 * number stays a number.
 *
 * @param {*} value the action, or a part of it
 * @param {Function} find (parts) → string, number or null
 * @returns {*} undefined when something it asks for is not there
 */
const fillIn = (value, find) => {
    if (typeof value === 'string') {
        let missing = false;
        let only = null;
        const filled = value.replace(TOKEN, (whole, ...parts) => {
            const found = find(parts.slice(0, 4));
            missing = missing || found === null;
            only = whole === value ? found : null;
            return String(found);
        });
        return missing ? undefined : only ?? filled;
    }
    if (Array.isArray(value)) {
        const list = value.map((one) => fillIn(one, find));
        return list.includes(undefined) ? undefined : list;
    }
    if (!isObject(value)) {
        return value;
    }
    const out = {};
    for (const key of Object.keys(value)) {
        out[key] = PLAIN.includes(key) ? value[key] : fillIn(value[key], find);
        if (out[key] === undefined) {
            return undefined;
        }
    }
    return out;
};

/**
 * Every card reference in an action: [{ref, parts}]; parts null for one that is not written right.
 *
 * @param {*} value
 * @returns {Object[]}
 */
export const cardRefs = (value) => {
    if (typeof value === 'string') {
        const refs = Array.from(value.matchAll(TOKEN), (match) => ({ref: match[0], parts: match.slice(1, 5)}));
        return refs.concat(value.replace(TOKEN, '').indexOf('{card:') >= 0 ? [{ref: value, parts: null}] : []);
    }
    return value !== null && typeof value === 'object' ? Object.values(value).flatMap(cardRefs) : [];
};

/**
 * An action once for each card it could be about, as checks need it: with what every card in turn would put into it.
 *
 * @param {*} action
 * @param {Map} defs shufflesOf()
 * @returns {Array} [the action itself] when it asks for no card
 */
export const variants = (action, defs) => {
    const refs = cardRefs(action);
    if (!refs.length) {
        return [action];
    }
    const sizes = refs.map(({parts}) => (parts && defs.has(parts[0]) ? defs.get(parts[0]).cards.size : 0));
    const out = [];
    for (let k = 0; k < Math.max(...sizes); k++) {
        const filled = fillIn(action, ([shuffle, count, , key]) => {
            if (!defs.has(shuffle)) {
                return null;
            }
            const cards = Array.from(defs.get(shuffle).cards.values());
            const {fields} = cards[k % cards.length];
            return count ? 1 : fields.get(key) ?? null;
        });
        if (filled !== undefined) {
            out.push(filled);
        }
    }
    return out;
};

/**
 * A graph whose rules name everything outright, for what reads them without running them: each action that asks for a card once
 * for every card (shuffles::spelled_out()), and each card's things as shown by a rule.
 *
 * @param {Object|null} graph
 * @returns {Object|null} the graph itself when nothing in it comes in a random order
 */
export const spelledOut = (graph) => {
    const defs = shufflesOf(graph || {});
    if (!defs.size) {
        return graph;
    }
    const rules = (Array.isArray(graph.rules) ? graph.rules : []).map((rule) => (rule && Array.isArray(rule.actions)
        ? {...rule, actions: rule.actions.flatMap((action) => variants(action, defs))} : rule));
    const shown = Array.from(defs.values()).flatMap((def) => Array.from(def.cards.values()))
        .flatMap((card) => card.shows).map((id) => ({'do': 'show', target: id}));
    return {...graph, rules: rules.concat({id: '', on: {on: 'start'}, actions: shown})};
};

/**
 * The orders of one evaluation: drawn at the start of every round, and how far the student is in them.
 */
export class Shuffles {
    /**
     * @param {Map} defs shufflesOf()
     * @param {Object} [seeds] {own: the attempt's, shared: everybody's of the day}
     */
    constructor(defs, seeds = {}) {
        this.defs = defs;
        this.seeds = isObject(seeds) ? seeds : {};
        /** @type {Map<string, string[]>} shuffle → its cards in the order drawn */
        this.order = new Map();
        /** @type {Map<string, string[]>} shuffle → the cards reached, in the order they were */
        this.done = new Map();
        /** @type {Map<string, string[]>} task → [shuffle, card] */
        this.cardOf = new Map();
        /** @type {Map<string, number[]>} shuffle → the most each place earned in a round that is over */
        this.places = new Map();
        defs.forEach((def, id) => def.cards.forEach((card, cid) => {
            if (card.task && !this.cardOf.has(card.task)) {
                this.cardOf.set(card.task, [id, cid]);
            }
        }));
    }

    /**
     * Draw the orders of a round.
     *
     * @param {number} round
     * @param {Function} isDone (task id) → whether the task is done already (an answered question stays answered)
     */
    draw(round, isDone) {
        this.defs.forEach((def, id) => {
            const seed = Math.trunc(Number(this.seeds[def.same ? 'shared' : 'own']) || 0);
            const order = deal(def, seed, round, this.order.get(id));
            this.order.set(id, order);
            this.done.set(id, order.filter((cid) => def.cards.get(cid).task && isDone(def.cards.get(cid).task)));
        });
    }

    /**
     * The next card of a shuffle: the first in its order that is not reached.
     *
     * @param {string} id the shuffle
     * @returns {string|null}
     */
    next(id) {
        return this.order.get(id).find((cid) => !this.done.get(id).includes(cid)) ?? null;
    }

    /**
     * Whether a task is in the game this round: on no card, or on one that was drawn.
     *
     * @param {string} task
     * @returns {boolean}
     */
    isDrawn(task) {
        const at = this.cardOf.get(task);
        return !at || this.order.get(at[0]).includes(at[1]);
    }

    /**
     * Whether a task's card has been turned over: it is reached, next, or lies open with all the others.
     *
     * @param {string} task
     * @returns {boolean}
     */
    isOpen(task) {
        const at = this.cardOf.get(task);
        return !at || (this.isDrawn(task) && (!this.defs.get(at[0]).next || this.done.get(at[0]).includes(at[1])
            || this.next(at[0]) === at[1]));
    }

    /**
     * Whether a task's marks belong to its place in the order: not all cards are drawn each round.
     *
     * @param {string} task
     * @returns {boolean}
     */
    isPooled(task) {
        const at = this.cardOf.get(task);
        return !!at && this.defs.get(at[0]).pooled;
    }

    /**
     * A task is done: its card is reached.
     *
     * @param {string} task
     * @returns {Object|null} the trigger, with the states as they are now
     */
    reach(task) {
        const at = this.cardOf.get(task);
        if (!at || !this.isDrawn(task) || this.done.get(at[0]).includes(at[1])) {
            return null;
        }
        const done = this.done.get(at[0]).concat(at[1]);
        this.done.set(at[0], done);
        return {on: 'card_done', shuffle: at[0], card: at[1], place: done.length, last: this.isOver(at[0]), states: this.states()};
    }

    /**
     * Whether every card drawn that has a task is reached.
     *
     * @param {string} id the shuffle
     * @returns {boolean}
     */
    isOver(id) {
        const tasks = this.order.get(id).filter((cid) => this.defs.get(id).cards.get(cid).task);
        return tasks.length > 0 && tasks.length === this.done.get(id).length;
    }

    /**
     * What is not there now: the things of the cards that are not turned over, or that have been cleared, and their tasks.
     *
     * @returns {string[]} ids
     */
    heldBack() {
        const there = new Set();
        const all = new Set();
        this.defs.forEach((def, id) => {
            const over = this.next(id) === null;
            const done = this.done.get(id);
            const gone = def.clears ? done.slice(0, over ? -1 : undefined) : [];
            const open = def.next ? done.concat(this.next(id) ?? []) : this.order.get(id);
            def.cards.forEach((card, cid) => {
                card.shows.concat(card.task || []).forEach((one) => all.add(one));
                if (open.includes(cid)) {
                    (gone.includes(cid) ? [] : card.shows).concat(card.task || []).forEach((one) => there.add(one));
                }
            });
        });
        return Array.from(all).filter((one) => !there.has(one));
    }

    /**
     * Keep what a place has earned, now that its round is over.
     *
     * @param {string} task
     * @param {number} earned
     */
    bank(task, earned) {
        const [id, cid] = this.cardOf.get(task);
        const place = this.order.get(id).indexOf(cid);
        if (place >= 0) {
            const places = this.places.get(id) || [];
            places[place] = Math.max(places[place] ?? 0, earned);
            this.places.set(id, places);
        }
    }

    /**
     * What the place a task has now earned in the rounds before.
     *
     * @param {string} task
     * @returns {number|null} null when that place was never reached
     */
    bankedAt(task) {
        const [id, cid] = this.cardOf.get(task);
        return (this.places.get(id) || [])[this.order.get(id).indexOf(cid)] ?? null;
    }

    /**
     * An action with its card references filled in.
     *
     * @param {Object} action
     * @param {Object|null} states the states when its trigger came (reach()); null: now
     * @returns {Object|null} null when it asks for a card that is not there: it is not done
     */
    fill(action, states = null) {
        if (!asksForCard(action)) {
            return action;
        }
        const at = states || this.states();
        return fillIn(action, (parts) => lookUp(this.defs, at, parts)) ?? null;
    }

    /**
     * Every order and how far it is: what conditions and texts are held against, and what the result says.
     *
     * @returns {Object} shuffle id → {order, done, next, over}
     */
    states() {
        const out = {};
        this.defs.forEach((def, id) => {
            out[id] = {order: this.order.get(id).slice(), done: this.done.get(id).slice(), next: this.next(id),
                over: this.isOver(id)};
        });
        return out;
    }
}
