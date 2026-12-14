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
 * Room labels in the room editor (dev-docs mavr/moodle-mod_vrroom DESIGN-room-labels.md §2, §5): the scene key labels,
 * [{id, text, position, size?}], short names the room shows facing the viewer.
 *
 * This module holds what the editor does to a room's labels, kept to what room_labels::check() accepts: new ids
 * label-1, label-2, ... (the first free one in the room), text cut to MAX_TEXT characters, size kept between MIN_SIZE
 * and MAX_SIZE, each coordinate within MAX_COORD, at most MAX_LABELS labels, no keys of its own. The editor's other
 * modules use it: editor_app adds one from the Add menu (then a click in the 3D view places it, as objects are
 * placed), editor_view selects one by its sprite (userData.vrroomRoomLabel, drawn by scenebuilder.js) and moves it by
 * dragging or with the gizmo, editor_inspector edits its text, size and position, and editor_outline lists them.
 *
 * Not to be confused with editor_labels, which is the editor's own UI wording.
 *
 * @module     mod_vrroom/editor_roomlabels-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {string} The selection kind of a room label (editor_model COLLECTIONS). */
export const KIND = 'roomlabel';

/** @var {string} The scene key that holds the labels. */
export const KEY = 'labels';

/** @var {number} Most labels a room places (room_labels::MAX_LABELS). */
export const MAX_LABELS = 64;

/** @var {number} Longest text of a label, in characters (room_labels::MAX_TEXT). */
export const MAX_TEXT = 60;

/** @var {number} Height of a label's text in metres when it names none (room_labels::DEFAULT_SIZE). */
export const DEFAULT_SIZE = 0.3;

/** @var {number} Smallest height of a label, in metres (room_labels::MIN_SIZE). */
export const MIN_SIZE = 0.05;

/** @var {number} Largest height of a label, in metres (room_labels::MAX_SIZE). */
export const MAX_SIZE = 3;

/** @var {number} Farthest a label may be from the room's centre on any axis, in metres (room_labels::MAX_COORD). */
export const MAX_COORD = 1000;

/** @var {RegExp} A label's id (room_labels::ID_PATTERN). */
export const ID_PATTERN = /^[a-z][a-z0-9_-]{0,31}$/;

/** @var {number} Height over the floor (m) of a new label's centre: above the heads of people standing under it. */
export const NEW_HEIGHT = 2;

/** @var {number} How far to the side (m) a copy of a label goes. */
const COPY_OFFSET = 0.5;

/**
 * A number rounded to millimetres.
 *
 * @param {number} value Number.
 * @returns {number}
 */
const r3 = (value) => Math.round(value * 1000) / 1000;

/**
 * The labels of a room (none when it has no list).
 *
 * @param {Object|null} scene Scene document.
 * @returns {Object[]}
 */
export const labelsOf = (scene) => (scene && Array.isArray(scene[KEY]) ? scene[KEY] : []);

/**
 * The first free id label-1, label-2, ... of a room.
 *
 * @param {Object|null} scene Scene document.
 * @returns {string}
 */
export const newLabelId = (scene) => {
    const taken = new Set(labelsOf(scene).map((l) => (l && typeof l.id === 'string' ? l.id : '')));
    let n = 1;
    while (taken.has(`label-${n}`)) {
        n++;
    }
    return `label-${n}`;
};

/**
 * A label's text as it may be stored: plain text of at most MAX_TEXT characters (Unicode characters, as PHP's
 * core_text::strlen() counts them, so an emoji or a kanji counts once).
 *
 * @param {*} text What was typed.
 * @returns {string}
 */
export const cutText = (text) => {
    const chars = Array.from(text === null || text === undefined ? '' : String(text));
    return chars.length > MAX_TEXT ? chars.slice(0, MAX_TEXT).join('') : chars.join('');
};

/**
 * A label's size as it may be stored: a number of metres from MIN_SIZE to MAX_SIZE (DEFAULT_SIZE when not a number).
 *
 * @param {*} value What was typed.
 * @returns {number}
 */
export const clampSize = (value) => {
    const n = value === '' || value === null || value === undefined ? NaN : Number(value);
    if (!Number.isFinite(n)) {
        return DEFAULT_SIZE;
    }
    return r3(Math.min(MAX_SIZE, Math.max(MIN_SIZE, n)));
};

/**
 * One coordinate as it may be stored: within MAX_COORD of 0, to the millimetre (0 when not a number).
 *
 * @param {*} value Coordinate.
 * @returns {number}
 */
export const clampCoord = (value) => {
    const n = value === '' || value === null || value === undefined ? NaN : Number(value);
    return Number.isFinite(n) ? r3(Math.min(MAX_COORD, Math.max(-MAX_COORD, n))) : 0;
};

/**
 * A position as it may be stored: three coordinates, each within MAX_COORD.
 *
 * @param {*} position [x, y, z].
 * @returns {number[]}
 */
export const clampPosition = (position) => {
    const p = Array.isArray(position) ? position : [];
    return [0, 1, 2].map((i) => clampCoord(p[i]));
};

/**
 * A label with only the keys room_labels::check() knows, each value kept within its rules.
 *
 * @param {Object} label A label.
 * @returns {Object} {id, text, position, size}
 */
export const cleanLabel = (label) => ({
    id: String(label && label.id !== undefined ? label.id : ''),
    text: cutText(label ? label.text : ''),
    position: clampPosition(label ? label.position : null),
    size: clampSize(label && label.size !== undefined ? label.size : DEFAULT_SIZE),
});

/**
 * Find a label of a room.
 *
 * @param {Object|null} scene Scene document.
 * @param {string} id Label id.
 * @returns {Object|null}
 */
export const findLabel = (scene, id) => labelsOf(scene).find((l) => l && l.id === id) || null;

/**
 * Add a label to a room (changes the scene): the next free id, the text cut to MAX_TEXT, at a position.
 *
 * @param {Object} scene Draft scene document.
 * @param {number[]} position Its centre [x, y, z] in room metres.
 * @param {string} text Its text.
 * @param {number} [size] Its text height in metres.
 * @returns {Object|null} The new label, or null when the room already has MAX_LABELS.
 */
export const addLabel = (scene, position, text, size = DEFAULT_SIZE) => {
    if (!scene || labelsOf(scene).length >= MAX_LABELS) {
        return null;
    }
    const label = {id: newLabelId(scene), text: cutText(text), position: clampPosition(position), size: clampSize(size)};
    if (!Array.isArray(scene[KEY])) {
        scene[KEY] = [];
    }
    scene[KEY].push(label);
    return label;
};

/**
 * Copy a label of a room (changes the scene): a new id, half a metre to the side.
 *
 * @param {Object} scene Draft scene document.
 * @param {string} id The label to copy.
 * @returns {Object|null} The copy, or null when there is no such label or no room for another.
 */
export const duplicateLabel = (scene, id) => {
    const label = findLabel(scene, id);
    if (!label) {
        return null;
    }
    const p = clampPosition(label.position);
    return addLabel(scene, [p[0] + COPY_OFFSET, p[1], p[2]], label.text, label.size);
};

/**
 * Move a label (changes it).
 *
 * @param {Object} label The label (in a draft document).
 * @param {number[]} position New centre [x, y, z].
 * @returns {boolean} Whether it could be moved.
 */
export const moveLabel = (label, position) => {
    if (!label || !Array.isArray(position) || position.length !== 3
            || !position.every((v) => v !== '' && v !== null && Number.isFinite(Number(v)))) {
        return false;
    }
    label.position = clampPosition(position);
    return true;
};

/**
 * Set one field of a label from the inspector (changes it): text, size, or position.0 / .1 / .2.
 *
 * @param {Object} label The label (in a draft document).
 * @param {string} path text, size, position.0, position.1 or position.2.
 * @param {*} raw The field's value.
 * @returns {boolean} False when the value is not usable (nothing changes).
 */
export const setLabelField = (label, path, raw) => {
    if (!label) {
        return false;
    }
    if (path === 'text') {
        label.text = cutText(raw);
        return true;
    }
    const empty = raw === '' || raw === null || raw === undefined;
    if (path === 'size') {
        if (empty || !Number.isFinite(Number(raw))) {
            return false;
        }
        label.size = clampSize(raw);
        return true;
    }
    const match = /^position\.([012])$/.exec(path);
    if (match) {
        if (empty || !Number.isFinite(Number(raw))) {
            return false;
        }
        const p = clampPosition(label.position);
        p[Number(match[1])] = clampCoord(raw);
        label.position = p;
        return true;
    }
    return false;
};

/**
 * Remove a label from a room (changes the scene). A room left with none loses the key, as a room that never had one.
 *
 * @param {Object} scene Draft scene document.
 * @param {string} id Label id.
 * @returns {boolean} Whether it was there.
 */
export const removeLabel = (scene, id) => {
    const list = labelsOf(scene);
    const index = list.findIndex((l) => l && l.id === id);
    if (index < 0) {
        return false;
    }
    list.splice(index, 1);
    if (!list.length) {
        delete scene[KEY];
    }
    return true;
};

/**
 * What room_labels::check() would refuse in a room's labels, as short codes (none for a room the server accepts).
 *
 * @param {*} labels The scene's labels (undefined: the room has none).
 * @returns {string[]} Codes such as 'list', 'id:0', 'duplicate:1', 'text:2', 'position:0', 'size:3', 'keys:1'.
 */
export const labelProblems = (labels) => {
    if (labels === undefined) {
        return [];
    }
    if (!Array.isArray(labels) || labels.length > MAX_LABELS) {
        return ['list'];
    }
    const problems = [];
    const seen = new Set();
    labels.forEach((label, i) => {
        if (!label || typeof label !== 'object' || Array.isArray(label)) {
            problems.push(`object:${i}`);
            return;
        }
        if (Object.keys(label).some((k) => !['id', 'text', 'position', 'size'].includes(k))) {
            problems.push(`keys:${i}`);
        }
        if (typeof label.id !== 'string' || !ID_PATTERN.test(label.id)) {
            problems.push(`id:${i}`);
        } else if (seen.has(label.id)) {
            problems.push(`duplicate:${i}`);
        } else {
            seen.add(label.id);
        }
        if (typeof label.text !== 'string' || Array.from(label.text).length > MAX_TEXT) {
            problems.push(`text:${i}`);
        }
        const p = label.position;
        if (!Array.isArray(p) || p.length !== 3
                || !p.every((v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= MAX_COORD)) {
            problems.push(`position:${i}`);
        }
        if (label.size !== undefined
                && (typeof label.size !== 'number' || !(label.size >= MIN_SIZE && label.size <= MAX_SIZE))) {
            problems.push(`size:${i}`);
        }
    });
    return problems;
};

/**
 * What of a room's labels the 3D view draws other than where they stand (ids, texts, sizes, in order): when this
 * changes the view draws the room again; when only positions change it moves the drawn labels.
 *
 * @param {Object|null} scene Scene document.
 * @returns {string}
 */
export const drawnKey = (scene) => JSON.stringify(labelsOf(scene).map((l) => (l ? [l.id, l.text, l.size] : null)));

/**
 * The positions of a room's labels, by id.
 *
 * @param {Object|null} scene Scene document.
 * @returns {Map<string, number[]>}
 */
export const positionsOf = (scene) => {
    const positions = new Map();
    labelsOf(scene).forEach((l) => {
        if (l && typeof l.id === 'string') {
            positions.set(l.id, clampPosition(l.position));
        }
    });
    return positions;
};

/**
 * The room label a 3D object stands for: the id in its own or a parent's userData.vrroomRoomLabel (scenebuilder.js).
 *
 * @param {Object|null} object3d THREE.Object3D that was hit.
 * @returns {string|null} The label's id.
 */
export const labelIdOf = (object3d) => {
    for (let o = object3d; o; o = o.parent) {
        const data = o.userData ? o.userData.vrroomRoomLabel : null;
        if (data && typeof data.id === 'string') {
            return data.id;
        }
    }
    return null;
};

/**
 * The drawn object of a room label in a built room (the outermost object that carries its userData).
 *
 * @param {Object|null} root THREE.Object3D the room is drawn under.
 * @param {string} id Label id.
 * @returns {Object|null} THREE.Object3D
 */
export const labelObject = (root, id) => {
    let found = null;
    if (root && typeof root.traverse === 'function') {
        // Depth first, parents before children: the first match is the outermost.
        root.traverse((o) => {
            const data = !found && o.userData ? o.userData.vrroomRoomLabel : null;
            if (data && data.id === id) {
                found = o;
            }
        });
    }
    return found;
};

/** The editor open(id) works in: its model and inspector actions (bind()), or null before the editor starts. */
let bound = null;

/**
 * Tell open() which editor to work in (editor_app, once it has its model and inspector).
 *
 * @param {Object|null} model The editor model (editor_model createModel()), or null to forget it.
 * @param {Object} actions The editor's actions; focusField(path) focuses a field of the selection once drawn.
 */
export const bind = (model, actions) => {
    bound = model ? {model: model, actions: actions || {}} : null;
};

/**
 * Open a room label in the editor, as the Story tab's Edit does for a problem with a ['label', id] ref: choose it (in
 * whichever room has it, the room being edited first) and focus its text field, which the browser scrolls into view.
 * The Story tab shows the Room tab first.
 *
 * @param {string} id Label id.
 * @returns {boolean} Whether the label was found.
 */
export const open = (id) => {
    if (!bound || typeof bound.model.getDocument !== 'function') {
        return false;
    }
    const doc = bound.model.getDocument();
    const scenes = doc && Array.isArray(doc.scenes) ? doc.scenes.slice() : [];
    const active = typeof bound.model.getActiveScene === 'function' ? bound.model.getActiveScene() : null;
    if (active) {
        scenes.sort((a, b) => (a && a.id === active.id ? -1 : 0) - (b && b.id === active.id ? -1 : 0));
    }
    const scene = scenes.find((s) => findLabel(s, String(id)));
    if (!scene) {
        return false;
    }
    bound.model.select({scene: scene.id, kind: KIND, id: String(id)});
    if (typeof bound.actions.focusField === 'function') {
        bound.actions.focusField('text');
    }
    return true;
};
