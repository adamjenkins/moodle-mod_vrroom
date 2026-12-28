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
 * Things a student carries and shows, in the room (DESIGN-carry-and-show §4): the logic without a page, so the node
 * tests load it (as conditions.js and graph.js).
 *
 * A scene may declare items ({id, name, text?, icon?, note?}; room_items.php); the same id in two rooms is the same item, the
 * first room's wins. Who holds what is the server's (its attempt state's items); the browser's own evaluation
 * (graph.js result.items) only fills the moment between a statement and the server's answer, and the server's list
 * wins whenever it is fresh, as session.js does with hidden. The browser never grants an item.
 *
 * A conversation's reply may have when (a condition) and show (an item id): it is offered only while its when holds and
 * while the item it shows is held. Choosing a show reply records "showed item <id>" (session.js showItem()).
 *
 * @module     vrroomruntime_builtin/inventory
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {holds} from 'vrroomruntime_builtin/conditions';

/** @var {RegExp} An item's id (conditions.php ITEM_PATTERN). */
export const ITEM_PATTERN = /^[a-z][a-z0-9_]{0,31}$/;

/** @var {string} The picture of an item that names none (room_items::DEFAULT_ICON). */
export const DEFAULT_ICON = 'other';

/**
 * @var {Object} The pictures an item may have (room_items::ICONS): each an SVG path on a 24 by 24 grid, drawn as a line
 *     (stroke, no fill), as the room's other icons.
 */
export const ICON_PATHS = {
    ticket: 'M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v3a2 2 0 0 0 0 4v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-3a2 2 0 0 0 0-4z'
        + 'M14 5v2M14 11v2M14 17v2',
    card: 'M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM2 10h20M6 15h4',
    key: 'M2 15.5a5.5 5.5 0 1 0 11 0a5.5 5.5 0 1 0-11 0M11.4 11.6L21 2M15.5 7.5l3 3L22 7l-3-3',
    document: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h8',
    badge: 'M12 2a6 6 0 1 0 0 12a6 6 0 1 0 0-12M8.2 12.6L7 22l5-3 5 3-1.2-9.4',
    coin: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M12 6.5v11M15 9.5c0-1.3-1.3-2-3-2s-3 .8-3 2 1.3 1.8 3 2.2 3 1 3 2.3-1.3 2-3 2'
        + '-3-.7-3-2',
    map: 'M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15',
    bag: 'M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4zM3 6h18M16 10a4 4 0 0 1-8 0',
    phone: 'M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM11 18h2',
    other: 'M21 8l-9-5-9 5v8l9 5 9-5zM3 8l9 5 9-5M12 13v8',
};

/**
 * The SVG path of an item's picture (the default one for a picture this list does not have).
 *
 * @param {string} icon The item's icon.
 * @returns {string}
 */
export const iconPath = (icon) => (Object.prototype.hasOwnProperty.call(ICON_PATHS, icon)
    ? ICON_PATHS[icon] : ICON_PATHS[DEFAULT_ICON]);

/**
 * An item's picture as an SVG element (a line icon, hidden from screen readers: the item's name says it).
 *
 * @param {string} icon The item's icon.
 * @param {Object} [doc] The document to make it in (the page's by default).
 * @returns {Element}
 */
export const createItemIcon = (icon, doc = null) => {
    const d = doc || document;
    const ns = 'http://www.w3.org/2000/svg';
    const svg = d.createElementNS(ns, 'svg');
    const attrs = {'class': 'vrroom-icon vrroom-item-icon', 'width': '20', 'height': '20', 'viewBox': '0 0 24 24',
        'fill': 'none', 'stroke': 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round',
        'stroke-linejoin': 'round', 'aria-hidden': 'true', 'focusable': 'false'};
    Object.keys(attrs).forEach((name) => svg.setAttribute(name, attrs[name]));
    const path = d.createElementNS(ns, 'path');
    path.setAttribute('d', iconPath(icon));
    svg.appendChild(path);
    return svg;
};

/**
 * The items of an activity's rooms by id (room_items::of_scenes): {id, name, text, icon}, the first room's for an id two
 * rooms declare, malformed entries left out; note: true on one the bag shows among the notes.
 *
 * @param {Object[]} scenes The rooms (the launch config's scenes).
 * @returns {Map<string, Object>}
 */
export const itemsOf = (scenes) => {
    const items = new Map();
    (Array.isArray(scenes) ? scenes : []).forEach((scene) => {
        const list = scene && Array.isArray(scene.items) ? scene.items : [];
        list.forEach((item) => {
            if (!item || typeof item.id !== 'string' || !ITEM_PATTERN.test(item.id) || typeof item.name !== 'string'
                    || items.has(item.id)) {
                return;
            }
            items.set(item.id, {
                id: item.id,
                name: item.name,
                text: typeof item.text === 'string' ? item.text : '',
                icon: Object.prototype.hasOwnProperty.call(ICON_PATHS, item.icon) ? item.icon : DEFAULT_ICON,
                ...(item.note === true ? {note: true} : {}),
            });
        });
    });
    return items;
};

/**
 * Sorted, each once, strings only (as the server's list).
 *
 * @param {*} list A list of ids.
 * @returns {string[]}
 */
const sortedIds = (list) => Array.from(new Set((Array.isArray(list) ? list : []).filter((id) => typeof id === 'string')))
    .sort(); // Ids are a-z, 0-9 and _: the default order is byte order, as the server's sort().

/**
 * The items the student holds now: the server's list while no local event is newer than it, else the browser's own
 * evaluation (graph.js), for the moment until the server answers.
 *
 * @param {Object|null} local The browser's evaluation (result.items).
 * @param {Object|null} server The server's attempt state (state.items).
 * @param {boolean} serverfresh Whether the server state is newer than every local event.
 * @returns {string[]} the ids, sorted
 */
export const heldItems = (local, server, serverfresh) => {
    if (server && serverfresh && Array.isArray(server.items)) {
        return sortedIds(server.items);
    }
    return sortedIds(local && Array.isArray(local.items) ? local.items : []);
};

/**
 * What changed between two lists of held items.
 *
 * @param {string[]|null} before The ids held before.
 * @param {string[]|null} after The ids held now.
 * @returns {Object} {given: [ids now held that were not], taken: [ids held before that are not now]}
 */
export const itemChanges = (before, after) => {
    const was = new Set(Array.isArray(before) ? before : []);
    const now = new Set(Array.isArray(after) ? after : []);
    return {
        given: sortedIds(Array.from(now).filter((id) => !was.has(id))),
        taken: sortedIds(Array.from(was).filter((id) => !now.has(id))),
    };
};

/**
 * The name of an item: the room's name for it, else its id written as words (an id no room declares).
 *
 * @param {Map<string, Object>} defs The items of the rooms (itemsOf()).
 * @param {string} id The item's id.
 * @returns {string}
 */
export const itemName = (defs, id) => {
    const def = defs instanceof Map ? defs.get(id) : null;
    return def ? def.name : String(id).replace(/_/g, ' ');
};

/**
 * The held items to show, in the held order, the notes after the other things: {id, name, text, icon, note (true, on a note
 * only)} (an id no room declares: its id as its name).
 *
 * @param {string[]} held The ids held.
 * @param {Map<string, Object>} defs The items of the rooms (itemsOf()).
 * @param {Function} [fill] Writes a text's {time:name} out (session.fill); none: the text as it is.
 * @returns {Object[]}
 */
export const heldList = (held, defs, fill = null) => (Array.isArray(held) ? held : []).map((id) => {
    const def = defs instanceof Map ? defs.get(id) : null;
    const text = def ? def.text : '';
    return {
        id: id,
        name: itemName(defs, id),
        text: typeof fill === 'function' && text ? String(fill(text)) : text,
        icon: def ? def.icon : DEFAULT_ICON,
        ...(def && def.note ? {note: true} : {}),
    };
}).sort((a, b) => (a.note ? 1 : 0) - (b.note ? 1 : 0));

/**
 * Whether a conversation's reply is offered now: its when holds (none: always), and the item it shows (none: any) is
 * held.
 *
 * @param {Object} reply The reply ({text, next | end, when?, show?}).
 * @param {Object} facts The condition facts now (conditions.js; items: the ids held).
 * @returns {boolean}
 */
export const replyOffered = (reply, facts) => {
    if (!reply || typeof reply !== 'object') {
        return false;
    }
    const f = facts || {};
    if (reply.when !== undefined && reply.when !== null && !holds(reply.when, f)) {
        return false;
    }
    if (reply.show !== undefined && reply.show !== null) {
        return typeof reply.show === 'string' && holds({has: reply.show}, f);
    }
    return true;
};

/**
 * The replies of a line offered now, each with its place in the line's own list.
 *
 * @param {Object[]} replies The line's replies.
 * @param {Object} facts The condition facts now.
 * @returns {Object[]} [{reply, index}]
 */
export const offeredReplies = (replies, facts) => (Array.isArray(replies) ? replies : [])
    .map((reply, index) => ({reply: reply, index: index}))
    .filter((entry) => replyOffered(entry.reply, facts));

/**
 * The room a "showed item" is recorded in: the current one when it declares the item (the server accepts an item of
 * the statement's room only), else the first room that does, else the current one.
 *
 * @param {string} itemid The item's id.
 * @param {string|null} sceneid The current room.
 * @param {Object[]} scenes The rooms.
 * @returns {string|null}
 */
export const showSceneOf = (itemid, sceneid, scenes) => {
    const list = Array.isArray(scenes) ? scenes : [];
    const declares = (scene) => !!scene && Array.isArray(scene.items)
        && scene.items.some((item) => item && item.id === itemid);
    const here = list.find((scene) => scene && scene.id === sceneid);
    if (declares(here)) {
        return sceneid;
    }
    const other = list.find(declares);
    return other ? other.id : (sceneid || null);
};
