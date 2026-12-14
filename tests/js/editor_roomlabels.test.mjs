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
 * Room labels in the room editor (editor_roomlabels-lazy.js, DESIGN-room-labels §5): new ids label-1, label-2, ...;
 * adding, moving, editing and deleting a label in the document; text cut to 60 characters and size kept from 0.05 to
 * 3, so the editor only makes labels room_labels::check() accepts; labels kept through the editor's model, undo and
 * the save payload; a label found by its sprite's userData.
 * Run with `node --import ./tests/js/support/amd-names.mjs --test tests/js/editor_roomlabels.test.mjs`.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_SIZE, KEY, KIND, MAX_COORD, MAX_LABELS, MAX_SIZE, MAX_TEXT, MIN_SIZE, addLabel, clampPosition, clampSize,
    bind, cleanLabel, cutText, drawnKey, duplicateLabel, findLabel, labelIdOf, labelObject, labelProblems, labelsOf, moveLabel,
    newLabelId, open, positionsOf, removeLabel, setLabelField,
} from '../../amd/src/editor_roomlabels-lazy.js';
import {COLLECTIONS, createModel, findRef} from '../../amd/src/editor_model-lazy.js';
import {displayName} from '../../amd/src/editor_inspector-lazy.js';

// The model copies documents with window.structuredClone (a browser has it; node has it on globalThis).
globalThis.window = globalThis.window || globalThis;

/** An airport hall with two labels, as the server stores them. */
const hall = () => ({
    schema: 'vrroom-scene/1', id: 'hall', name: 'Hall',
    environment: {type: 'preset', preset: 'gallery', bounds: {min: [-10, 0, -10], max: [10, 4, 10]}},
    spawn: [{id: 's1', position: [0, 0, 0], yaw: 0}], zones: [], props: [], interactables: [],
    labels: [
        {id: 'checkin', text: 'Check-in', position: [2, 2.2, -3], size: 0.3},
        {id: 'label-1', text: 'Gate 7', position: [-4, 2.5, 6]},
    ],
});

test('new ids: label-1, label-2, ... the first one free in the room', () => {
    assert.equal(newLabelId({}), 'label-1');
    assert.equal(newLabelId(null), 'label-1');
    assert.equal(newLabelId(hall()), 'label-2');
    assert.equal(newLabelId({labels: [{id: 'label-2'}, {id: 'label-3'}]}), 'label-1');
    assert.equal(newLabelId({labels: [{id: 'label-1'}, {id: 'label-2'}, {id: 'label-4'}]}), 'label-3');
    // A hand-written list with a broken entry still gives a usable id.
    assert.equal(newLabelId({labels: [null, {id: 7}, {id: 'label-1'}]}), 'label-2');
    const scene = {};
    for (let i = 0; i < 12; i++) {
        addLabel(scene, [0, 2, 0], `L${i}`);
    }
    assert.deepEqual(scene.labels.map((l) => l.id).slice(-3), ['label-10', 'label-11', 'label-12']);
    assert.deepEqual(labelProblems(scene.labels), []);
});

test('adding a label: the next id, text, position and the default size, no other keys; at most 64', () => {
    const scene = hall();
    const added = addLabel(scene, [1, 2, 3], 'Security');
    assert.deepEqual(added, {id: 'label-2', text: 'Security', position: [1, 2, 3], size: DEFAULT_SIZE});
    assert.equal(scene.labels.length, 3);
    assert.equal(findLabel(scene, 'label-2'), added);
    assert.deepEqual(labelProblems(scene.labels), []);
    // A room without the key gets one.
    const empty = {};
    addLabel(empty, [0, 0, 0], '');
    assert.deepEqual(empty.labels, [{id: 'label-1', text: '', position: [0, 0, 0], size: 0.3}]);
    // Full: nothing added.
    const full = {labels: Array.from({length: MAX_LABELS}, (_, i) => ({id: `l${i}`, text: 'x', position: [0, 0, 0]}))};
    assert.equal(addLabel(full, [0, 0, 0], 'One more'), null);
    assert.equal(full.labels.length, MAX_LABELS);
    assert.equal(duplicateLabel(full, 'l0'), null);
});

test('moving a label: by the view (drag or gizmo) and by the position fields, kept within ±1000', () => {
    const label = hall().labels[0];
    assert.equal(moveLabel(label, [5.12345, 1.5, -2]), true);
    assert.deepEqual(label.position, [5.123, 1.5, -2]);
    assert.equal(moveLabel(label, [2000, -5000, 0]), true);
    assert.deepEqual(label.position, [MAX_COORD, -MAX_COORD, 0]);
    assert.equal(moveLabel(label, [1, 'x', 2]), false);
    assert.equal(moveLabel(label, [1, 2]), false);
    assert.equal(moveLabel(label, null), false);
    assert.deepEqual(label.position, [MAX_COORD, -MAX_COORD, 0]);
    assert.equal(setLabelField(label, 'position.1', '2.75'), true);
    assert.deepEqual(label.position, [MAX_COORD, 2.75, 0]);
    assert.equal(setLabelField(label, 'position.0', '-1e6'), true);
    assert.equal(label.position[0], -MAX_COORD);
    assert.equal(setLabelField(label, 'position.2', ''), false);
    assert.equal(setLabelField(label, 'position.2', 'abc'), false);
    assert.equal(setLabelField(label, 'position.3', '1'), false);
    assert.deepEqual(clampPosition([1, 2]), [1, 2, 0]);
    assert.deepEqual(labelProblems([label]), []);
});

test('editing a label: text cut to 60 characters, size kept from 0.05 to 3', () => {
    const label = hall().labels[1];
    assert.equal(setLabelField(label, 'text', 'Departures'), true);
    assert.equal(label.text, 'Departures');
    setLabelField(label, 'text', 'x'.repeat(80));
    assert.equal(label.text, 'x'.repeat(MAX_TEXT));
    // Characters, as the server counts them (core_text::strlen), not UTF-16 units: a kanji or an emoji is one.
    setLabelField(label, 'text', '搭'.repeat(70));
    assert.equal(Array.from(label.text).length, 60);
    setLabelField(label, 'text', '🛫'.repeat(61));
    assert.equal(Array.from(label.text).length, 60);
    assert.equal(cutText(null), '');
    assert.equal(cutText(42), '42');
    // Empty while being written: allowed (the story checker warns).
    setLabelField(label, 'text', '');
    assert.equal(label.text, '');
    assert.equal(setLabelField(label, 'size', '0.5'), true);
    assert.equal(label.size, 0.5);
    setLabelField(label, 'size', '0.01');
    assert.equal(label.size, MIN_SIZE);
    setLabelField(label, 'size', '12');
    assert.equal(label.size, MAX_SIZE);
    assert.equal(setLabelField(label, 'size', ''), false);
    assert.equal(setLabelField(label, 'size', 'big'), false);
    assert.equal(label.size, MAX_SIZE);
    assert.equal(setLabelField(label, 'colour', '#fff'), false);
    assert.equal(setLabelField(null, 'text', 'x'), false);
    assert.equal(clampSize(undefined), DEFAULT_SIZE);
    assert.equal(clampSize(-1), MIN_SIZE);
    assert.equal(clampSize('0.123456'), 0.123);
    assert.deepEqual(labelProblems([label]), []);
});

test('deleting a label; a room left with none has no labels key', () => {
    const scene = hall();
    assert.equal(removeLabel(scene, 'nothing'), false);
    assert.equal(removeLabel(scene, 'checkin'), true);
    assert.deepEqual(scene.labels.map((l) => l.id), ['label-1']);
    assert.equal(removeLabel(scene, 'label-1'), true);
    assert.equal(Object.prototype.hasOwnProperty.call(scene, KEY), false);
    assert.deepEqual(labelsOf(scene), []);
    assert.equal(removeLabel(scene, 'label-1'), false);
});

test('a copy: the next id, half a metre to the side, same text and size', () => {
    const scene = hall();
    const copy = duplicateLabel(scene, 'checkin');
    assert.deepEqual(copy, {id: 'label-2', text: 'Check-in', position: [2.5, 2.2, -3], size: 0.3});
    assert.equal(duplicateLabel(scene, 'nothing'), null);
    assert.deepEqual(labelProblems(scene.labels), []);
});

test('the server\'s rules, as the editor checks them; a cleaned label passes them', () => {
    assert.deepEqual(labelProblems(undefined), []);
    assert.deepEqual(labelProblems(hall().labels), []);
    assert.deepEqual(labelProblems('nope'), ['list']);
    assert.deepEqual(labelProblems(Array.from({length: MAX_LABELS + 1}, (_, i) => ({id: `l${i}`, text: '',
        position: [0, 0, 0]}))), ['list']);
    assert.deepEqual(labelProblems([
        {id: 'Gate', text: 'x', position: [0, 0, 0]},
        {id: 'a', text: 'x'.repeat(61), position: [0, 0, 1001], size: 4, colour: 'red'},
        {id: 'a', text: 'y', position: [0, 0, 0]},
    ]), ['id:0', 'keys:1', 'text:1', 'position:1', 'size:1', 'duplicate:2']);
    const cleaned = cleanLabel({id: 'gate', text: 'z'.repeat(99), position: [0, 5000, 'x'], size: 9, colour: 'red'});
    assert.deepEqual(cleaned, {id: 'gate', text: 'z'.repeat(60), position: [0, 1000, 0], size: 3});
    assert.deepEqual(labelProblems([cleaned]), []);
});

test('labels are kept through the editor\'s model, undo, redo and the save payload', () => {
    assert.equal(COLLECTIONS[KIND], KEY);
    const model = createModel({schema: 'vrroom-editdoc/1', revision: '5', scenes: [hall()]});
    // Opening the document keeps them.
    assert.deepEqual(model.getDocument().scenes[0].labels, hall().labels);
    // A label is a selection like an object.
    model.select({scene: 'hall', kind: KIND, id: 'checkin'});
    assert.deepEqual(model.getSelection(), {scene: 'hall', kind: KIND, id: 'checkin'});
    assert.equal(findRef(model.getDocument(), model.getSelection()).text, 'Check-in');
    // Add, move, edit as undoable steps.
    let added = null;
    assert.equal(model.transact('Add', (draft) => {
        added = addLabel(draft.scenes[0], [0, 2, 0], 'Security');
        return !!added;
    }), true);
    model.transact('Move', (draft) => moveLabel(findRef(draft, {scene: 'hall', kind: KIND, id: added.id}), [3, 2, 1]));
    model.transact('Edit', (draft) => setLabelField(findRef(draft, {scene: 'hall', kind: KIND, id: added.id}), 'size',
        '0.6'));
    assert.deepEqual(findLabel(model.getDocument().scenes[0], 'label-2'),
        {id: 'label-2', text: 'Security', position: [3, 2, 1], size: 0.6});
    // A change elsewhere in the room leaves them alone.
    model.transact('Rename', (draft) => {
        draft.scenes[0].name = 'Departures hall';
        return true;
    });
    assert.equal(model.getDocument().scenes[0].labels.length, 3);
    model.undo();
    model.undo();
    assert.equal(findLabel(model.getDocument().scenes[0], 'label-2').size, 0.3);
    model.redo();
    model.redo();
    // What save() sends (editor_app: schema, revision, scenes, graph, bindings) is the document, labels and all.
    const doc = model.getDocument();
    const payload = JSON.parse(JSON.stringify({schema: doc.schema, revision: model.getRevision(), scenes: doc.scenes,
        graph: doc.graph, bindings: doc.bindings}));
    assert.deepEqual(payload.scenes[0].labels, [
        {id: 'checkin', text: 'Check-in', position: [2, 2.2, -3], size: 0.3},
        {id: 'label-1', text: 'Gate 7', position: [-4, 2.5, 6]},
        {id: 'label-2', text: 'Security', position: [3, 2, 1], size: 0.6},
    ]);
    assert.deepEqual(labelProblems(payload.scenes[0].labels), []);
    // The saved document opens again with the same labels.
    const again = createModel(payload);
    assert.deepEqual(again.getDocument().scenes[0].labels, payload.scenes[0].labels);
    // Deleting the selected label clears the selection.
    model.select({scene: 'hall', kind: KIND, id: 'label-2'});
    model.transact('Delete', (draft) => removeLabel(draft.scenes[0], 'label-2'));
    assert.equal(model.getSelection(), null);
});

test('a label is named by its text in the outline and the undo list (its id when it has none)', () => {
    assert.equal(displayName({id: 'checkin', text: 'Check-in', position: [0, 0, 0]}), 'Check-in');
    assert.equal(displayName({id: 'label-3', text: '  ', position: [0, 0, 0]}), 'label-3');
    // An object's name still comes first, and a text board without one is still named by its id.
    assert.equal(displayName({id: 't-1', kind: 'text', name: 'Board', text: 'Welcome'}), 'Board');
    assert.equal(displayName({id: 't-1', kind: 'text', name: '', text: 'Welcome'}), 't-1');
});

test('the 3D view finds a label by its sprite\'s userData, redraws on text and size, moves on position', () => {
    const node = (userData, children = []) => {
        const o = {userData: userData, children: children, parent: null,
            traverse(fn) {
                fn(this);
                this.children.forEach((c) => c.traverse(fn));
            }};
        children.forEach((c) => {
            c.parent = o;
        });
        return o;
    };
    const canvasmesh = node({});
    const sprite = node({vrroomRoomLabel: {id: 'checkin'}}, [canvasmesh]);
    const other = node({vrroomItem: 'h-1'});
    const root = node({}, [other, node({}, [sprite])]);
    assert.equal(labelIdOf(canvasmesh), 'checkin');
    assert.equal(labelIdOf(sprite), 'checkin');
    assert.equal(labelIdOf(other), null);
    assert.equal(labelIdOf(null), null);
    assert.equal(labelObject(root, 'checkin'), sprite);
    assert.equal(labelObject(root, 'gate'), null);
    assert.equal(labelObject(null, 'checkin'), null);
    const scene = hall();
    const before = drawnKey(scene);
    moveLabel(scene.labels[0], [0, 3, 0]);
    assert.equal(drawnKey(scene), before);
    assert.deepEqual(positionsOf(scene).get('checkin'), [0, 3, 0]);
    setLabelField(scene.labels[0], 'text', 'Check-in A');
    assert.notEqual(drawnKey(scene), before);
    const resized = drawnKey(scene);
    setLabelField(scene.labels[1], 'size', '1');
    assert.notEqual(drawnKey(scene), resized);
    assert.equal(drawnKey({}), '[]');
});

test('open(id) chooses the label in whichever room has it and focuses its text; false when there is none', () => {
    bind(null);
    assert.equal(open('checkin'), false, 'before the editor binds it, nothing to open');
    const doc = {scenes: [{id: 'a', labels: [{id: 'checkin', text: 'Check-in', position: [0, 2, 0], size: 0.3}]},
        {id: 'b', labels: [{id: 'gate-7', text: 'Gate 7', position: [1, 2, 1], size: 0.3}]}]};
    const selected = [];
    const focused = [];
    const model = {getDocument: () => doc, getActiveScene: () => doc.scenes[0], select: (ref) => selected.push(ref)};
    bind(model, {focusField: (path) => focused.push(path)});
    assert.equal(open('gate-7'), true);
    assert.deepEqual(selected, [{scene: 'b', kind: KIND, id: 'gate-7'}], 'in the other room');
    assert.deepEqual(focused, ['text'], 'its text field');
    assert.equal(open('nowhere'), false, 'an id no room has');
    assert.equal(selected.length, 1, 'and nothing chosen for it');
    // Two rooms with the same id: the room being edited first.
    doc.scenes[1].labels.push({id: 'checkin', text: 'Check-in too', position: [0, 2, 0], size: 0.3});
    assert.equal(open('checkin'), true);
    assert.deepEqual(selected[1], {scene: 'a', kind: KIND, id: 'checkin'});
    bind(null);
});
