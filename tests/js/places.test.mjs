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
 * Tests of the places a character directs someone to (vrroomruntime_builtin/places): doors named by the room they lead to,
 * what is left out, where they are from the visitor, and the "Where is...?" choice, which leaves the conversation as it
 * was (dev-docs DESIGN-directions-2026-12-22).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/places.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {LIMITS, placesOf, placeNamed, withDirections, nameablePlaces, pointWord, wordTurn}
    from '../../runtime/builtin/amd/src/places.js';
import {scriptedSource} from '../../runtime/builtin/amd/src/characters.js';

const WORDS = {placeahead: 'ahead', placebehind: 'behind you', placeleft: 'on your left', placeright: 'on your right',
    placeaheadfar: 'ahead, far', placebehindfar: 'behind you, far', placeleftfar: 'on your left, far',
    placerightfar: 'on your right, far', placeaheadclose: 'just ahead', placebehindclose: 'just behind you', placeleftclose: 'close on your left',
    placerightclose: 'close on your right', placenextto: '{where}, next to {place}', placeup: 'upstairs, {where}', placedown: 'downstairs, {where}', directions: 'Where is…?',
    directionsask: 'What are you looking for?', directionsnone: 'Never mind.', directionsanswer: '{name}: {words}.'};

// Market Street (cm 1651, 2026-12-22): doors that are zones with a rule into the next room, two people, and a thing.
const STREET = {id: 'street', name: 'Market Street', spawn: [{id: 'outside-cafe'}], zones: [
    {id: 'door-cafe', name: 'Door: The Corner Café', center: [-34.4, 1.2, -3]},
    {id: 'door-hotel', name: 'Door: The Park View Hotel', center: [-14, 1.4, -3.8]},
    {id: 'door-post', name: 'Door: The Post Office', center: [26, 1.5, -4.1]},
    {id: 'visit-kerb', name: 'Go to the kerb and wait', center: [0, 1, 5]},
    {id: 'bus-stop', name: 'Bus stop', center: [-25, 1, 15]},
], interactables: [
    {id: 'vase', kind: 'model', name: 'Red vase', position: [-14, 1, -1]},
    {id: 'to-cafe', kind: 'portal', name: 'In', position: [-33, 1, -3], target: {scene: 'cafe', spawn: 'inside-cafe'}},
    {id: 'bench', kind: 'model', name: 'Bench', position: [3, 0, 3]},
    {id: 'nameless', kind: 'model', name: '', position: [3, 0, 3]},
], characters: [{id: 'doorman', name: 'Hotel doorman', place: {position: [-10.8, 0, 1.5]}},
    {id: 'postie', name: 'Postal worker', place: {position: [30, 0, 3.5]}}]};
const SCENES = [STREET, {id: 'cafe', name: 'The Corner Café', spawn: [{id: 'inside-cafe'}]},
    {id: 'hotel', name: 'The Park View Hotel', spawn: [{id: 'inside-hotel'}]},
    {id: 'post', name: 'The Post Office', spawn: [{id: 'inside-post'}]}];
const door = (zone, to) => ({id: 'r-' + zone, on: {on: 'event', verb: 'entered', type: 'zone', id: zone},
    actions: [{'do': 'teleport', target: to}]});
const GRAPH = {objectives: [{id: 'find', type: 'interact', title: 'Find the vase', target: 'vase'},
    {id: 'kerb', type: 'visit_zone', title: 'Go to the kerb and wait', zone: 'visit-kerb'}],
rules: [door('door-cafe', 'inside-cafe'), door('door-hotel', 'inside-hotel'), door('door-post', 'inside-post')]};

/**
 * What the doorman can direct a visitor to.
 *
 * @param {Object} [change] What differs: scene, done (objective ids), gone (ids), visitor.
 * @returns {Object[]}
 */
const asked = (change = {}) => {
    const scene = Object.assign({}, STREET, change.scene);
    return placesOf({scene: scene, scenes: SCENES, graph: change.graph || GRAPH, self: 'doorman', at: [-10.8, 0, 1.5],
        people: scene.characters.map((c) => ({id: c.id, name: c.name, at: c.place.position})),
        visitor: change.visitor || [-10.8, 0, 4], words: WORDS, done: (id) => (change.done || []).includes(id),
        gone: (id) => (change.gone || []).includes(id)});
};
const names = (places) => places.map((p) => p.name);

test('doors come first, the nearest first, named by the room they lead to and once each; then zones, people, things', () => {
    assert.deepEqual(names(asked()), ['The Park View Hotel', 'The Corner Café', 'The Post Office', 'Bus stop', 'Postal worker',
        'Bench']);
});

test('left out: himself, a task\'s own words, what is hidden, and the thing of an unfinished find-it task, by word too', () => {
    const before = asked();
    assert.ok(!before.some((p) => ['doorman', 'visit-kerb', 'vase', 'nameless'].includes(p.id)));
    assert.ok(!JSON.stringify(before).includes('vase'), 'not as a landmark either: ' + JSON.stringify(before));
    assert.ok(names(asked({done: ['find']})).includes('Red vase'), 'found: he may say where it is');
    const collect = {rules: [], objectives: [{id: 'c', type: 'collect', targets: ['bench'], count: 1}]};
    assert.ok(!names(asked({graph: collect})).includes('Bench'), 'nor what a task collects');
    assert.ok(!names(asked({gone: ['bench']})).includes('Bench'));
});

test('a scene may name a place its own way or leave it out', () => {
    const places = asked({scene: {places: [{id: 'door-cafe', name: 'The café'}, {id: 'to-cafe', hide: true},
        {id: 'postie', hide: true}, {id: 'visit-kerb', name: 'The kerb'}]}});
    assert.ok(names(places).includes('The café') && names(places).includes('The kerb'));
    assert.ok(!names(places).includes('Postal worker') && !names(places).includes('The Corner Café'));
});

test('the words are the visitor\'s side, facing him, wherever they stand', () => {
    const words = (visitor, id) => asked({visitor: visitor}).find((p) => p.id === id).words;
    // From the road (south of him, looking north) the café is to the left and the post office to the right.
    assert.match(words([-10.8, 0, 4], 'bus-stop'), /^on your left|^behind you/);
    assert.match(words([-10.8, 0, 4], 'door-post'), /^on your right/);
    assert.match(words([-10.8, 0, 4], 'door-hotel'), /^(just )?ahead|on your left/);
    // From the hotel's side (north of him, looking south) they are the other way round.
    assert.match(words([-10.8, 0, -1], 'door-post'), /^on your left/);
    // He stands between the visitor and the post office, then the visitor between him and it.
    assert.match(words([-15, 0, 1.5], 'door-post'), /^ahead/);
    assert.match(words([-6, 0, 1.5], 'door-post'), /^behind you/);
    const near = asked({scene: {zones: STREET.zones.concat({id: 'bank', name: 'Bank', center: [22, 1, -4]})}});
    assert.match(near.find((p) => p.id === 'door-post').words, /, next to Bank$/);
    near.forEach((p) => assert.ok(p.words && p.words.length <= LIMITS.words));
});

test('a place on another floor is upstairs or downstairs, and is never next to one on this floor', () => {
    // VR CharacterAI's live check, 2026-12-22: the gallery's mezzanine, 3.8 m up, was "just ahead of you" from under it.
    const zones = [{id: 'room-104', name: 'Room 104', center: [-10, 4.2, -2], size: [2, 2.4, 2]},
        {id: 'stairs', name: 'The stairs', center: [-10, 0, -3], size: [2, 3, 2]}];
    const scene = {zones: zones, interactables: [], characters: STREET.characters.concat(
        {id: 'friend', name: 'Friend', place: {position: [-8, 3.8, 0]}})};
    const words = (visitor) => Object.fromEntries(asked({scene: scene, visitor: visitor}).map((p) => [p.id, p.words]));
    const below = words([-10.8, 0, 4]);
    assert.match(below['room-104'], /^upstairs, /);
    assert.match(below.friend, /^upstairs, /);
    assert.doesNotMatch(below.stairs, /stairs,/, 'a zone that dips under the floor is on this one');
    assert.doesNotMatch(below.stairs, /next to/);
    assert.doesNotMatch(below['room-104'], /next to/);
    assert.match(below.friend, /next to Room 104$/, 'they are on the same floor');
    const above = words([-10.8, 3.8, 4]);
    assert.match(above.stairs, /^downstairs, /);
    assert.match(above.postie, /^downstairs, /);
    assert.doesNotMatch(above.friend, /stairs,/);
});

test('a house rule\'s zone is no place to send anyone, unless the scene names it', () => {
    // cm 1675: asked for the helmet (to be found), the crew manager pointed at the rule's zone "Helmet in the engine bay".
    const bay = {zones: STREET.zones.concat({id: 'engine_bay', name: 'Helmet in the engine bay', center: [2, 1, 2]}),
        houserules: [{id: 'hr', zone: 'engine_bay'}]};
    assert.ok(!asked({scene: bay}).some((p) => p.id === 'engine_bay'));
    const named = Object.assign({places: [{id: 'engine_bay', name: 'Engine bay'}]}, bay);
    assert.ok(names(asked({scene: named})).includes('Engine bay'));
});

test('near, a walk away and far are told apart', () => {
    // By the doorman the hotel (9 m) and the café (26 m) got the same words (VR Assign, 2026-12-22).
    const words = Object.fromEntries(asked().map((p) => [p.name, p.words]));
    assert.match(words['The Park View Hotel'], /^ahead(?!, far)/);
    assert.match(words['The Corner Café'], /, far/);
    assert.match(words['The Post Office'], /, far/);
});

test('next to a door, a thing or a place of its own: never where someone stands or what a task or rule waits on', () => {
    const at = (x, z) => ({center: [x, 1, z], size: [2, 2, 2]});
    const zones = [{id: 'kiosk', name: 'Kiosk', ...at(10, 0)}, {id: 'outside-104', name: 'Outside room 104', ...at(12, 0)},
        {id: 'desk', name: 'At the desk', ...at(8, 0)}, {id: 'bell', name: 'Ring the bell', ...at(10, 2)}];
    const characters = STREET.characters.concat({id: 'clerk', name: 'Clerk', place: {position: [8, 0, 0]}});
    const graph = {objectives: [{id: 'o', type: 'visit_zone', title: 'Go up', zone: 'outside-104'}],
        rules: [{id: 'r', on: {on: 'event', verb: 'entered', type: 'zone', id: 'bell'}, actions: [{'do': 'say'}]}]};
    const kiosk = (extra) => asked({graph: graph, scene: Object.assign({zones: zones, interactables: [], characters: characters},
        extra)}).find((p) => p.id === 'kiosk').words;
    assert.doesNotMatch(kiosk(), /next to/);
    assert.match(kiosk({interactables: [{id: 'm', kind: 'model', name: 'Map', position: [11, 1, 1]}]}), /next to Map$/);
});

test('a place named in Japanese, Chinese or Korean, where nothing stands between the words', () => {
    const places = [['eki', '駅'], ['byoin', '病院'], ['daigaku', '大学病院'], ['cafe', 'カフェ'], ['post', 'ゆうびんきょく']]
        .map(([id, name]) => ({id: id, name: name}));
    const named = (text) => placeNamed(text, places);
    assert.equal(named('駅はあちらです。'), 'eki');
    assert.equal(named('まっすぐ行くと駅があります。'), 'eki');
    assert.equal(named('病院の隣です。'), 'byoin');
    assert.equal(named('大学病院の隣です。'), 'daigaku', 'the longest');
    assert.equal(named('あのカフェはおいしいよ！'), 'cafe');
    assert.equal(named('ゆうびんきょくはどこですか'), 'post');
    // A part of another word is not the place.
    assert.equal(named('駅前で待っています。'), '');
    assert.equal(named('駅前から駅まで歩きます。'), 'eki', 'the second one is');
    assert.equal(named('カフェテリアは二階です。'), '');
    assert.equal(placeNamed('駅前で待っています。', places.concat({id: 'mae', name: '駅前'})), 'mae');
    // Chinese has no word ends to see; Korean puts particles after a name.
    assert.equal(placeNamed('医院在山后面。', [{id: 'hill', name: '山'}]), 'hill');
    assert.equal(placeNamed('저기 역에서 만나요.', [{id: 'yeok', name: '역'}]), 'yeok');
    assert.equal(placeNamed('저는 역사를 좋아해요.', [{id: 'yeok', name: '역'}]), '');
    // English as before: whole words, more than three letters.
    assert.equal(placeNamed('The pub is a public house.', [{id: 'pub', name: 'Pub'}]), '');
});

test('a line that names a place finds it; one that names none finds nothing', () => {
    const places = asked();
    assert.equal(placeNamed('Hey, have you tried out the corner café? It\'s awesome!', places), places[1].id);
    assert.equal(placeNamed('Try The Post Office.', places), 'door-post');
    assert.equal(placeNamed('The benches are nice, and so is posting letters.', places), '');
});

test('"Where is...?" lists the places, answers with a point, and the conversation goes on as if never asked', () => {
    const heard = [];
    const dialogue = {start: 'a', lines: {a: {text: 'Hello.', gesture: 'wave', replies: [{text: 'Hi', next: 'b'},
        {text: 'Bye', end: 'Left'}]}, b: {text: 'Nice day.', replies: [{text: 'Yes', end: 'Chatted'}]}}};
    const source = withDirections(scriptedSource(dialogue, {show: (id) => heard.push(id)}), () => asked(), WORDS);
    const first = source.start();
    assert.deepEqual(first.replies, ['Hi', 'Bye', 'Where is…?']);
    const list = source.choose(2);
    assert.equal(list.text, 'What are you looking for?');
    assert.deepEqual(list.replies, names(asked()).slice(0, LIMITS.offered).concat('Never mind.'));
    const answer = source.choose(2);
    assert.equal(answer.gesture, 'point');
    assert.equal(answer.point, 'door-post');
    assert.match(answer.text, /^The Post Office: on your right.*\.$/);
    assert.deepEqual(answer.replies, first.replies, 'the line\'s own replies are back');
    // Never mind: the line again, without its wave.
    source.choose(2);
    const back = source.choose(list.replies.length - 1);
    assert.deepEqual([back.text, back.gesture, back.replies], ['Hello.', '', first.replies]);
    // And on to the end, as written.
    assert.equal(source.choose(0).text, 'Nice day.');
    assert.equal(source.choose(0).ending, 'Chatted');
    assert.deepEqual(heard, []);
});

test('with no place to offer the conversation is as it was', () => {
    const plain = () => scriptedSource({start: 'a', lines: {a: {text: 'Hello.', replies: [{text: 'Bye', end: 'Left'}]}}});
    assert.deepEqual(withDirections(plain(), () => [], WORDS).start(), plain().start());
});

test('the editor lists every place by name, and a point travels to the others as a short word', () => {
    assert.deepEqual(nameablePlaces(STREET, SCENES, GRAPH).map((p) => p.id).slice(0, 4),
        ['door-cafe', 'to-cafe', 'door-hotel', 'door-post'].sort((a, b) => ['to-cafe', 'door-cafe', 'door-hotel', 'door-post']
            .indexOf(a) - ['to-cafe', 'door-cafe', 'door-hotel', 'door-post'].indexOf(b)));
    const word = pointWord(STREET, 'point', 'postie');
    assert.match(word, /^[a-z][a-z0-9_]{0,17}$/);
    assert.deepEqual(wordTurn(STREET, word), {gesture: 'point', point: 'postie'});
    assert.equal(pointWord(STREET, 'wave'), 'wave');
    assert.deepEqual(wordTurn(STREET, 'wave'), {gesture: 'wave'});
    assert.deepEqual(wordTurn(STREET, 'point_999'), {gesture: 'point'});
    assert.equal(pointWord(STREET, 'point', [1, 2, 3]), 'point');
});
