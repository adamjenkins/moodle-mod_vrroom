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
 * Things students carry and show, in the room editor (dev-docs mavr/moodle-mod_vrroom DESIGN-carry-and-show.md §5, §9).
 *
 * - The room's Items list (the scene key items, room_items.php): add, edit (name, id, text, picture), delete. It sits
 *   in the Mechanics panel of the Tasks tab (editor_mechanics) and edits the room being edited. An id is made from the
 *   name, kept valid and unique in the room; changing an id changes the rules and conversations that name it. An item
 *   still used by a rule, a conversation, a house rule or a screen is not deleted: the card says where it is used.
 * - replyControls(reply, onChange, options): the "Shows an item" and "Shown only if..." pair the conversation editor
 *   (editor_dialogue, VRRoom's) mounts in each reply row.
 * - hasItemAtom and registerAtoms(registerAtom): the condition "Has an item" for the shared condition picker
 *   (editor_conditions, VRRoom's), written against its agreed registry {key, label, options(story), toCondition,
 *   fromCondition}. This module does not import that picker.
 *
 * Edits go through model.transact(), so undo covers them; the server validates the room again on save.
 *
 * @module     mod_vrroom/editor_items-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import Notification from 'core/notification';
import {getStrings} from 'core/str';
import {registerAtom} from 'mod_vrroom/editor_conditions-lazy';
import {helpFor, withHelp} from 'mod_vrroom/editor_help';

/** @var {number} Most items a room declares (room_items::MAX_ITEMS). */
export const MAX_ITEMS = 32;

/** @var {number} Longest name of an item (room_items::MAX_NAME). */
export const MAX_NAME = 60;

/** @var {number} Longest text of an item (room_items::MAX_TEXT). */
export const MAX_TEXT = 400;

/** @var {number} Longest id of an item (conditions::ITEM_PATTERN). */
export const MAX_ID = 32;

/** @var {string[]} The pictures an item may be shown with, in menu order (room_items::ICONS). */
export const ICONS = ['ticket', 'card', 'key', 'document', 'badge', 'coin', 'map', 'bag', 'phone', 'other'];

/** @var {string} The picture of an item that names none (room_items::DEFAULT_ICON). */
export const DEFAULT_ICON = 'other';

/** @var {RegExp} An item's id (conditions::ITEM_PATTERN, graph.js ITEM_PATTERN). */
export const ITEM_PATTERN = /^[a-z][a-z0-9_]{0,31}$/;

/** @var {string[]} Lang strings (mod_vrroom). */
const STRINGS = ['items', 'items_help', 'itemsadd', 'itemsadded', 'itemsconditionalways', 'itemsconditionhas',
    'itemsconditionhasnamed', 'itemsconditionother', 'itemsicon', ...ICONS.map((i) => `itemsicon_${i}`), 'itemsid',
    'itemsid_help', 'itemsidinvalid', 'itemsinuse', 'itemsinuse_houserule', 'itemsinuse_person',
    'itemsinuse_rule', 'itemsinuse_screen', 'itemsmax', 'itemsname', 'itemsnew', 'itemsnone', 'itemsnote', 'itemsremove',
    'itemsreplyshow', 'itemsreplyshownone', 'itemsreplywhen', 'itemsroom', 'itemstext', 'itemstext_help',
    'editorchange_add', 'editorchange_delete', 'editorchange_edit'];

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const list = (value) => (Array.isArray(value) ? value : []);
const fill = (text, a) => String(text ?? '').split('{$a}').join(String(a));

// Strings, loaded once for the whole module (the Items list and every reply row share them).
const str = {};
let loading = null;

/**
 * Load this module's strings (once).
 *
 * @returns {Promise<Object>} the strings by key
 */
export const loadStrings = () => {
    if (!loading) {
        loading = getStrings(STRINGS.map((key) => ({key, component: 'mod_vrroom'}))).then((values) => {
            STRINGS.forEach((key, i) => {
                str[key] = values[i];
            });
            return str;
        });
    }
    return loading;
};

// The data -----------------------------------------------------------------------------------------------------------

/**
 * An item id made from a name, valid and not yet taken: "Boarding pass" → boarding_pass, then boarding_pass2...
 *
 * @param {string} name
 * @param {Set<string>} taken the room's item ids
 * @returns {string}
 */
export const itemId = (name, taken = new Set()) => {
    let base = String(name ?? '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
        .replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    if (!/^[a-z]/.test(base)) {
        base = base ? `item_${base}` : 'item';
    }
    base = base.slice(0, MAX_ID).replace(/_+$/, '');
    let id = base;
    for (let n = 2; taken.has(id); n++) {
        id = `${base.slice(0, MAX_ID - String(n).length)}${n}`;
    }
    return id;
};

/**
 * What is wrong with an id for an item of a room, or '' when it is fine.
 *
 * @param {string} id
 * @param {Set<string>} others the ids of the room's other items
 * @returns {string} '', 'id' (not a valid id) or 'duplicate'
 */
export const idProblem = (id, others = new Set()) => {
    if (typeof id !== 'string' || !ITEM_PATTERN.test(id)) {
        return 'id';
    }
    return others.has(id) ? 'duplicate' : '';
};

/**
 * Every problem of a room's items list, as room_items::check() would find it.
 *
 * @param {*} items the scene's items
 * @returns {Object[]} [{index (-1: the list), problem: 'list'|'object'|'id'|'duplicate'|'name'|'text'|'icon'|'note'}]
 */
export const itemProblems = (items) => {
    if (!Array.isArray(items) || items.length > MAX_ITEMS) {
        return [{index: -1, problem: 'list'}];
    }
    const found = [];
    const seen = new Set();
    items.forEach((item, index) => {
        if (!isObject(item)) {
            found.push({index, problem: 'object'});
            return;
        }
        const problem = idProblem(item.id, seen);
        if (problem) {
            found.push({index, problem});
        } else {
            seen.add(item.id);
        }
        if (typeof item.name !== 'string' || item.name.trim() === '' || item.name.length > MAX_NAME) {
            found.push({index, problem: 'name'});
        }
        if (Object.hasOwn(item, 'text') && (typeof item.text !== 'string' || item.text.length > MAX_TEXT)) {
            found.push({index, problem: 'text'});
        }
        if (Object.hasOwn(item, 'icon') && !ICONS.includes(item.icon)) {
            found.push({index, problem: 'icon'});
        }
        if (Object.hasOwn(item, 'note') && typeof item.note !== 'boolean') {
            found.push({index, problem: 'note'});
        }
    });
    return found;
};

/**
 * A scene's items (none when it has no list), each with its picture filled in; malformed entries left out
 * (room_items::of()).
 *
 * @param {Object} scene
 * @returns {Object[]} [{id, name, text, icon}]
 */
export const itemsOf = (scene) => list(scene && scene.items)
    .filter((i) => isObject(i) && typeof i.id === 'string' && ITEM_PATTERN.test(i.id) && typeof i.name === 'string')
    .map((i) => ({id: i.id, name: i.name, text: typeof i.text === 'string' ? i.text : '',
        icon: ICONS.includes(i.icon) ? i.icon : DEFAULT_ICON}));

/**
 * The items of a document's rooms, each id once (the first room's; room_items::of_scenes()).
 *
 * @param {Object} doc The editor document {scenes}.
 * @returns {Object[]} [{id, name, text, icon}]
 */
export const itemsOfDoc = (doc) => {
    const byid = new Map();
    list(doc && doc.scenes).filter(isObject).forEach((scene) => itemsOf(scene).forEach((item) => {
        if (!byid.has(item.id)) {
            byid.set(item.id, item);
        }
    }));
    return Array.from(byid.values());
};

/**
 * The items a story offers, whatever it is: a document {scenes}, a scene {items}, or a list of items.
 *
 * @param {*} story
 * @returns {Object[]} [{id, name, text, icon}]
 */
export const itemsOfStory = (story) => {
    if (Array.isArray(story)) {
        return itemsOf({items: story});
    }
    if (isObject(story) && Array.isArray(story.scenes)) {
        return itemsOfDoc(story);
    }
    if (isObject(story) && isObject(story.scene)) {
        return itemsOf(story.scene);
    }
    return itemsOf(story);
};

/**
 * The items as select options.
 *
 * @param {*} story See itemsOfStory().
 * @returns {Object[]} [{value, label}]
 */
export const itemOptions = (story) => itemsOfStory(story).map((i) => ({value: i.id, label: i.name}));

/**
 * A new item for a room: a name, its id from the name, the default picture.
 *
 * @param {Object} scene (changed in place)
 * @param {string} name
 * @returns {string|null} the new item's id, or null at the limit
 */
export const addItem = (scene, name) => {
    scene.items = list(scene.items);
    if (scene.items.length >= MAX_ITEMS) {
        return null;
    }
    const clean = String(name ?? '').trim().slice(0, MAX_NAME) || 'Item';
    const id = itemId(clean, new Set(scene.items.filter(isObject).map((i) => String(i.id))));
    scene.items.push({id, name: clean, icon: DEFAULT_ICON});
    return id;
};

/**
 * Change one field of an item, keeping it valid (the id is changed with renameItem()).
 *
 * @param {Object} item (changed in place)
 * @param {string} field name, text, icon or note
 * @param {string|boolean} value the form value
 * @returns {boolean} whether it changed
 */
export const setItemField = (item, field, value) => {
    const before = JSON.stringify(item);
    switch (field) {
        case 'name': {
            const name = String(value ?? '').trim().slice(0, MAX_NAME);
            if (name !== '') {
                item.name = name;
            }
            break;
        }
        case 'text': {
            const text = String(value ?? '').trim().slice(0, MAX_TEXT);
            if (text === '') {
                delete item.text;
            } else {
                item.text = text;
            }
            break;
        }
        case 'icon':
            if (ICONS.includes(value)) {
                item.icon = value;
            }
            break;
        case 'note':
            if (value) {
                item.note = true;
            } else {
                delete item.note;
            }
            break;
    }
    return JSON.stringify(item) !== before;
};

/**
 * Call fn on every object in a value, depth first.
 *
 * @param {*} node
 * @param {Function} fn (object) => void
 */
const walk = (node, fn) => {
    if (Array.isArray(node)) {
        node.forEach((n) => walk(n, fn));
    } else if (isObject(node)) {
        fn(node);
        Object.values(node).forEach((n) => walk(n, fn));
    }
};

/**
 * Whether a value holds the condition {"has": id} anywhere.
 *
 * @param {*} node
 * @param {string} id
 * @returns {boolean}
 */
const mentions = (node, id) => {
    let found = false;
    walk(node, (o) => {
        found = found || (o.has === id && Object.keys(o).length === 1);
    });
    return found;
};

/**
 * The replies of a character's conversation.
 *
 * @param {Object} character
 * @returns {Object[]}
 */
const repliesOf = (character) => {
    const lines = isObject(character) && isObject(character.dialogue) && isObject(character.dialogue.lines)
        ? character.dialogue.lines : {};
    return Object.values(lines).flatMap((line) => list(line && line.replies)).filter(isObject);
};

/** @var {string[]} The rule actions that name an item. */
const ITEM_ACTIONS = ['give', 'take', 'show_item'];

// The items a rule's start_again keeps, when it lists them one by one.
const keptBy = (action) => (isObject(action) && action.do === 'start_again' && isObject(action.keep)
    ? list(action.keep.items) : []);

/**
 * Whether a rule gives, takes, keeps, shows or waits for the showing of an item, or asks in its condition whether it is held.
 *
 * @param {Object} rule
 * @param {string} id
 * @returns {boolean}
 */
const ruleUses = (rule, id) => (isObject(rule.on) && rule.on.on === 'event' && rule.on.verb === 'showed'
    && rule.on.type === 'item' && rule.on.id === id) || mentions(rule.when, id)
    || list(rule.actions).some((a) => isObject(a) && ((ITEM_ACTIONS.includes(a.do) && a.item === id)
        || keptBy(a).includes(id)));

/**
 * Where an item of a room is used: the task graph's rules (give, take, shown, a condition), the room's conversations (a start or a
 * reply by condition, a reply that shows it), its house rules and its screens.
 *
 * @param {Object} doc The editor document.
 * @param {Object} scene The room.
 * @param {string} id The item's id.
 * @returns {Object[]} [{kind: 'rule'|'person'|'houserule'|'screen', label}] (a rule's label is its number)
 */
export const usesOf = (doc, scene, id) => {
    const found = [];
    list(doc && doc.graph && doc.graph.rules).forEach((rule, i) => {
        if (isObject(rule) && ruleUses(rule, id)) {
            found.push({kind: 'rule', label: String(i + 1)});
        }
    });
    list(scene && scene.characters).filter(isObject).forEach((c) => {
        if (mentions(c.dialogue, id) || repliesOf(c).some((r) => r.show === id)) {
            found.push({kind: 'person', label: String(c.name || c.id)});
        }
    });
    list(scene && scene.houserules).filter(isObject).forEach((r) => {
        if (mentions([r.from, r.until], id)) {
            found.push({kind: 'houserule', label: String(r.name || r.id)});
        }
    });
    const screens = isObject(scene && scene.screens) ? scene.screens : {};
    Object.keys(screens).forEach((name) => {
        if (mentions(screens[name], id)) {
            found.push({kind: 'screen', label: name});
        }
    });
    return found;
};

/**
 * Change an item's id in a room, and every use of it: the rules of the task graph (unless another room still declares
 * the old id: then the rules mean that room's item), and the room's conversations, house rules and screens.
 *
 * @param {Object} doc The editor document (changed in place).
 * @param {Object} scene The room, a scene of doc (changed in place).
 * @param {string} from The old id.
 * @param {string} to The new id (valid and not taken: see idProblem()).
 * @returns {boolean} whether it changed
 */
export const renameItem = (doc, scene, from, to) => {
    const item = list(scene.items).find((i) => isObject(i) && i.id === from);
    if (!item || from === to || idProblem(to, new Set(list(scene.items).filter(isObject).map((i) => i.id))) !== '') {
        return false;
    }
    item.id = to;
    const swap = (node) => walk(node, (o) => {
        if (o.has === from && Object.keys(o).length === 1) {
            o.has = to;
        }
    });
    list(scene.characters).filter(isObject).forEach((c) => {
        swap(c.dialogue);
        repliesOf(c).forEach((r) => {
            if (r.show === from) {
                r.show = to;
            }
        });
    });
    list(scene.houserules).filter(isObject).forEach((r) => swap([r.from, r.until]));
    if (isObject(scene.screens)) {
        swap(Object.values(scene.screens));
    }
    const elsewhere = list(doc.scenes).some((s) => isObject(s) && s !== scene && itemsOf(s).some((i) => i.id === from));
    if (!elsewhere) {
        list(doc.graph && doc.graph.rules).filter(isObject).forEach((rule) => {
            if (isObject(rule.on) && rule.on.on === 'event' && rule.on.verb === 'showed' && rule.on.type === 'item'
                    && rule.on.id === from) {
                rule.on.id = to;
            }
            swap(rule.when);
            list(rule.actions).forEach((a) => {
                if (isObject(a) && ITEM_ACTIONS.includes(a.do) && a.item === from) {
                    a.item = to;
                }
                if (keptBy(a).includes(from)) {
                    a.keep.items = a.keep.items.map((one) => (one === from ? to : one));
                }
            });
        });
    }
    return true;
};

/**
 * Remove an item from a room (only one nothing uses: see usesOf()).
 *
 * @param {Object} scene (changed in place)
 * @param {string} id
 * @returns {boolean} whether it was there
 */
export const removeItem = (scene, id) => {
    const before = list(scene.items);
    scene.items = before.filter((i) => !(isObject(i) && i.id === id));
    if (scene.items.length === 0) {
        delete scene.items;
    }
    return scene.items === undefined ? before.length > 0 : scene.items.length < before.length;
};

// The condition "Has an item" ----------------------------------------------------------------------------------------

/**
 * The atom {"has": id} for the shared condition picker (editor_conditions' registerAtom()): its key, its label (a
 * mod_vrroom lang string key, which the picker loads), the choices a story offers ({doc, scene, ...}: the scene's
 * items), and the two ways between a choice and a condition (the picker round-trips {has: id} by itself).
 * fromCondition() gives null for a condition that is not this atom.
 *
 * @var {Object}
 */
export const hasItemAtom = {
    key: 'has',
    label: 'itemsconditionhas',
    options: (story) => itemOptions(story),
    toCondition: (value) => (typeof value === 'string' && ITEM_PATTERN.test(value) ? {has: value} : null),
    fromCondition: (condition) => (isObject(condition) && Object.keys(condition).length === 1
        && typeof condition.has === 'string' ? condition.has : null),
};

/**
 * Register this module's condition atoms with the shared picker: editor_conditions calls
 * registerAtoms(registerAtom) once (its own registerAtom). The label follows once the strings are loaded.
 *
 * @param {Function} registerAtom editor_conditions' registerAtom({key, label, options, toCondition, fromCondition})
 * @returns {Promise} resolved once the strings (the label) are loaded
 */
export const registerAtoms = (registerAtom) => {
    registerAtom(hasItemAtom);
    return loadStrings().catch(() => str);
};

// Registered when this module loads, so the picker offers "Has an item" wherever a place allows it.
registerAtom(hasItemAtom);

// A conversation reply's controls -------------------------------------------------------------------------------------

/**
 * A reply with one of its fields changed (a copy; the reply given is not changed).
 *
 * @param {Object} reply {text, next|end, when?, show?}
 * @param {string} field show (an item id, '' for none) or when (a condition, null for none)
 * @param {*} value
 * @returns {Object} the new reply
 */
export const replyChange = (reply, field, value) => {
    const next = Object.assign({}, isObject(reply) ? reply : {});
    if (field === 'show') {
        if (typeof value === 'string' && ITEM_PATTERN.test(value)) {
            next.show = value;
        } else {
            delete next.show;
        }
    } else if (field === 'when') {
        if (isObject(value) && Object.keys(value).length > 0) {
            next.when = value;
        } else {
            delete next.when;
        }
    }
    return next;
};

/**
 * The value of the minimal "Shown only if..." select for a condition: '' (always), 'has:<id>', or 'other' (a condition
 * this select cannot show, kept as it is).
 *
 * @param {*} when
 * @returns {string}
 */
export const whenValue = (when) => {
    if (when === undefined || when === null) {
        return '';
    }
    const id = hasItemAtom.fromCondition(when);
    return id === null ? 'other' : `has:${id}`;
};

// The model of the Items list, if it is mounted: its room is the one a reply row's items come from when none is given.
let mountedModel = null;

let counter = 0;

/**
 * The "Shows an item" and "Shown only if..." controls of one conversation reply, for the conversation editor's reply
 * row. Each change calls onChange with the whole new reply (replyChange()); the row stores it as it stores its text.
 *
 * @param {Object} reply The reply {text, next|end, when?, show?}.
 * @param {Function} onChange (newReply) => void
 * @param {Object} [options]
 * @param {*} [options.story] Where the items come from: the reply's scene (best: show must name an item of that room),
 *     a document or a list of items. Default: the room being edited (when the Items list is mounted).
 * @param {Function} [options.conditionPicker] (when, onWhen(condition|null)) => HTMLElement: the shared condition
 *     picker for "Shown only if..."; without it a small select offers "Always" and "Has: <item>" for each item.
 * @returns {HTMLElement}
 */
export const replyControls = (reply, onChange, options = {}) => {
    const mounted = mountedModel && mountedModel.getActiveScene ? mountedModel.getActiveScene() : null;
    const story = options.story !== undefined ? options.story : mounted;
    const items = itemOptions(story);
    const uid = `vrroom-items-reply-${++counter}`;
    const wrap = document.createElement('div');
    wrap.className = 'row g-2 vrroom-items-reply';
    wrap.dataset.region = 'vrroom-items-reply';

    const labelled = (id, control) => {
        const col = document.createElement('div');
        col.className = 'col-12 col-md-6';
        const label = document.createElement('label');
        label.className = 'form-label small';
        if (!control.id) {
            control.id = id;
        }
        label.htmlFor = control.id;
        col.append(label, control);
        return {col, label};
    };
    const option = (value, selected) => {
        const node = document.createElement('option');
        node.value = value;
        node.selected = selected;
        return node;
    };

    // Shows an item: none, or one of the room's items (a missing one stays visible; the save names it).
    const show = document.createElement('select');
    show.className = 'form-select form-select-sm';
    show.dataset.action = 'vrroom-items-reply-show';
    const current = isObject(reply) && typeof reply.show === 'string' ? reply.show : '';
    const showoptions = [{value: '', label: () => str.itemsreplyshownone}].concat(items.map((i) => ({value: i.value,
        label: () => i.label})));
    if (current && !items.some((i) => i.value === current)) {
        showoptions.push({value: current, label: () => current});
    }
    const shownodes = showoptions.map((o) => option(o.value, o.value === current));
    show.append(...shownodes);
    show.addEventListener('change', () => onChange(replyChange(reply, 'show', show.value)));
    const showfield = labelled(`${uid}-show`, show);

    // Shown only if...: the shared picker when given, else Always / Has: <item> (another condition kept as it is).
    const when = isObject(reply) ? reply.when : undefined;
    let whencontrol;
    let whennodes = [];
    let whenoptions = [];
    if (typeof options.conditionPicker === 'function') {
        whencontrol = options.conditionPicker(when, (condition) => onChange(replyChange(reply, 'when', condition)));
    } else {
        whencontrol = document.createElement('select');
        whencontrol.className = 'form-select form-select-sm';
        whencontrol.dataset.action = 'vrroom-items-reply-when';
        const value = whenValue(when);
        whenoptions = [{value: '', label: () => str.itemsconditionalways}].concat(items.map((i) => ({value: `has:${i.value}`,
            label: () => fill(str.itemsconditionhasnamed, i.label)})));
        if (value === 'other') {
            whenoptions.push({value: 'other', label: () => str.itemsconditionother});
        } else if (value !== '' && !whenoptions.some((o) => o.value === value)) {
            whenoptions.push({value, label: () => fill(str.itemsconditionhasnamed, value.slice(4))});
        }
        whennodes = whenoptions.map((o) => option(o.value, o.value === value));
        whencontrol.append(...whennodes);
        const select = whencontrol;
        select.addEventListener('change', () => {
            if (select.value === 'other') {
                return;
            }
            onChange(replyChange(reply, 'when', select.value === '' ? null : {has: select.value.slice(4)}));
        });
    }
    const whenfield = labelled(`${uid}-when`, whencontrol);
    wrap.append(whenfield.col, showfield.col);

    const label = () => {
        showfield.label.textContent = str.itemsreplyshow || '';
        whenfield.label.textContent = str.itemsreplywhen || '';
        showoptions.forEach((o, i) => {
            shownodes[i].textContent = o.label() || '';
        });
        whenoptions.forEach((o, i) => {
            whennodes[i].textContent = o.label() || '';
        });
    };
    label();
    loadStrings().then(label).catch(Notification.exception);
    return wrap;
};

// The Items list -----------------------------------------------------------------------------------------------------

/**
 * Create the room's Items list in a container (the Mechanics panel mounts it).
 *
 * @param {HTMLElement} container An element of its own (data-region="vrroom-editor-items").
 * @param {Object} model The editor model (mod_vrroom/editor_model).
 * @param {Object} hooks {announce(text)}
 * @returns {Object} {refresh(), destroy()}
 */
export const init = (container, model, hooks = {}) => {
    let ready = false;
    let destroyed = false;
    const uid = `vrroom-items-${Math.random().toString(36).slice(2, 8)}`;
    mountedModel = model;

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
    const sceneNow = () => model.getActiveScene();

    /**
     * Change the room being edited as one undoable step.
     *
     * @param {string} key editorchange_add, _edit or _delete
     * @param {string} what the item's name
     * @param {Function} mutate (scene, draft) => boolean|undefined (false: nothing changed)
     * @returns {boolean}
     */
    const change = (key, what, mutate) => {
        const scene = sceneNow();
        if (!scene) {
            return false;
        }
        return model.transact(fill(str[key], what), (draft) => {
            const target = list(draft.scenes).find((s) => isObject(s) && s.id === scene.id);
            return target ? mutate(target, draft) : false;
        });
    };
    const editItem = (index, name, mutate) => change('editorchange_edit', name, (scene, draft) => {
        const item = list(scene.items)[index];
        return isObject(item) ? mutate(item, scene, draft) : false;
    });

    const usedText = (uses) => uses.map((u) => (u.kind === 'rule' ? fill(str.itemsinuse_rule, u.label)
        : fill(str[`itemsinuse_${u.kind}`], u.label))).join(', ');

    const card = (item, index, scene, doc) => {
        const li = el('li', 'card mb-2');
        li.dataset.itemIndex = String(index);
        const body = el('fieldset', 'card-body row g-2');
        body.append(el('legend', 'h6 col-12 mb-0', String(item.name || item.id)));
        const id = (field) => `${uid}-i${index}-${field}`;
        const field = (label, control, col, help) => {
            const wrap = el('div', col);
            const lab = el('label', 'form-label', label);
            lab.htmlFor = control.id;
            wrap.append(lab, ...(help ? [helpFor(label, help)] : []), control);
            return wrap;
        };

        const name = el('input', 'form-control');
        name.type = 'text';
        name.id = id('name');
        name.maxLength = MAX_NAME;
        name.required = true;
        name.value = String(item.name ?? '');
        name.addEventListener('change', () => editItem(index, item.name, (it) => setItemField(it, 'name', name.value)));

        const others = new Set(list(scene.items).filter((o, i) => isObject(o) && i !== index).map((o) => String(o.id)));
        const idbox = el('input', 'form-control font-monospace');
        idbox.type = 'text';
        idbox.id = id('id');
        idbox.maxLength = MAX_ID;
        idbox.pattern = '[a-z][a-z0-9_]{0,31}';
        idbox.value = String(item.id ?? '');
        const idhelp = el('div', 'invalid-feedback', str.itemsidinvalid);
        idhelp.id = `${idbox.id}-invalid`;
        idbox.addEventListener('change', () => {
            const value = idbox.value.trim().toLowerCase();
            idbox.classList.remove('is-invalid');
            idbox.removeAttribute('aria-invalid');
            if (idProblem(value, others) !== '') {
                idbox.classList.add('is-invalid');
                idbox.setAttribute('aria-invalid', 'true');
                idbox.setAttribute('aria-errormessage', idhelp.id);
                return;
            }
            editItem(index, item.name, (it, sc, draft) => renameItem(draft, sc, it.id, value));
        });

        const icon = el('select', 'form-select');
        icon.id = id('icon');
        ICONS.forEach((value) => {
            const option = el('option', '', str[`itemsicon_${value}`]);
            option.value = value;
            option.selected = value === (ICONS.includes(item.icon) ? item.icon : DEFAULT_ICON);
            icon.append(option);
        });
        icon.addEventListener('change', () => editItem(index, item.name, (it) => setItemField(it, 'icon', icon.value)));

        const text = el('textarea', 'form-control');
        text.id = id('text');
        text.rows = 2;
        text.maxLength = MAX_TEXT;
        text.value = typeof item.text === 'string' ? item.text : '';
        text.addEventListener('change', () => editItem(index, item.name, (it) => setItemField(it, 'text', text.value)));

        const note = el('div', 'col-12 form-check ms-2');
        const notebox = el('input', 'form-check-input');
        notebox.type = 'checkbox';
        notebox.id = id('note');
        notebox.checked = item.note === true;
        notebox.addEventListener('change', () => editItem(index, item.name, (it) => setItemField(it, 'note', notebox.checked)));
        const notelabel = el('label', 'form-check-label', str.itemsnote);
        notelabel.htmlFor = notebox.id;
        note.append(notebox, notelabel);

        const idfield = field(str.itemsid, idbox, 'col-12 col-md-4', str.itemsid_help);
        idfield.append(idhelp);
        body.append(field(str.itemsname, name, 'col-12 col-md-5'), idfield, field(str.itemsicon, icon, 'col-12 col-md-3'),
            field(str.itemstext, text, 'col-12', str.itemstext_help), note);

        // Deleting: not while something uses it (say where), as the meters do.
        const foot = el('div', 'col-12 d-flex justify-content-end align-items-center');
        const uses = usesOf(doc, scene, String(item.id));
        const remove = el('button', 'btn btn-outline-danger btn-sm', str.itemsremove);
        remove.type = 'button';
        remove.id = id('remove');
        remove.dataset.action = 'vrroom-items-remove';
        remove.disabled = uses.length > 0;
        if (uses.length) {
            const used = el('span', 'small text-body-secondary me-2', fill(str.itemsinuse, usedText(uses)));
            used.id = `${remove.id}-inuse`;
            remove.setAttribute('aria-describedby', used.id);
            foot.append(used);
        }
        remove.addEventListener('click', () => {
            const label = String(item.name || item.id);
            if (change('editorchange_delete', label, (sc) => removeItem(sc, String(item.id))) && hooks.announce) {
                hooks.announce(fill(str.editorchange_delete, label));
            }
        });
        foot.append(remove);
        body.append(foot);
        li.append(body);
        return li;
    };

    const refresh = () => {
        if (!ready || destroyed) {
            return;
        }
        // Focus comes back to the same field after the list is drawn again.
        const active = document.activeElement;
        const focusid = active && container.contains(active) ? active.id : '';
        const doc = model.getDocument();
        const scene = sceneNow();
        container.replaceChildren();
        const heading = el('h4', 'h6', str.items);
        heading.id = `${uid}-heading`;
        container.setAttribute('aria-labelledby', heading.id);
        container.append(withHelp(heading, str.items_help));
        if (!scene) {
            return;
        }
        if (list(doc.scenes).length > 1) {
            container.append(el('p', 'small mb-2', fill(str.itemsroom, String(scene.name || scene.id))));
        }
        const items = list(scene.items);
        const ul = el('ul', 'list-unstyled');
        ul.setAttribute('aria-labelledby', heading.id);
        items.forEach((item, i) => {
            if (isObject(item)) {
                ul.append(card(item, i, scene, doc));
            }
        });
        container.append(items.length ? ul : el('p', 'text-body-secondary', str.itemsnone));
        const add = el('button', 'btn btn-secondary btn-sm', str.itemsadd);
        add.type = 'button';
        add.id = `${uid}-add`;
        add.dataset.action = 'vrroom-items-add';
        add.disabled = items.length >= MAX_ITEMS;
        add.addEventListener('click', () => {
            let index = -1;
            if (change('editorchange_add', str.itemsnew, (sc) => {
                const added = addItem(sc, str.itemsnew);
                index = sc.items.length - 1;
                return added !== null;
            })) {
                const name = document.getElementById(`${uid}-i${index}-name`);
                if (name) {
                    name.focus();
                    name.select();
                }
                if (hooks.announce) {
                    hooks.announce(fill(str.itemsadded, str.itemsnew));
                }
            }
        });
        container.append(add);
        if (add.disabled) {
            container.append(el('p', 'small text-body-secondary mt-1', fill(str.itemsmax, MAX_ITEMS)));
        }
        if (focusid) {
            const target = document.getElementById(focusid);
            if (target && container.contains(target)) {
                target.focus({preventScroll: true});
            }
        }
    };

    const unsubscribe = model.on('change', () => refresh());
    const unscene = model.on('scene', () => refresh());
    loadStrings().then(() => {
        ready = true;
        refresh();
        return undefined;
    }).catch(Notification.exception);

    return {
        refresh,
        destroy: () => {
            destroyed = true;
            if (mountedModel === model) {
                mountedModel = null;
            }
            [unsubscribe, unscene].forEach((off) => {
                if (typeof off === 'function') {
                    off();
                }
            });
            container.replaceChildren();
        },
    };
};
