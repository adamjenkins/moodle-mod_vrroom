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
 * Tests of the room composer's list view rules (mod_vrroom/composer_listview): the rows of a composition, editing
 * a field by keyboard (with the errors it refuses), removing a row, place names and what is announced.
 *
 * Run from the repository root: node --test tests/js/composer_listview.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
    applyEdit, changeText, defaultName, fill, nameTaken, removeRow, rowLabel, rows, wallShape, facing, placeFloor,
    addLevel, removeLevel, renameLevel, levelLabel, levelEmpty, placeLevel, placeStairs, flightOf, toChoices, chairTurn,
    setCeiling, propEntry, sizeOf,
} from '../../amd/src/composer_listview-lazy.js';

const CATALOGUE = JSON.parse(readFileSync(new URL('../../environments/composer/catalogue.json', import.meta.url), 'utf8'));

const STR = {
    composerpart_counter: 'Counter', composerpart_wall: 'Wall', composerpart_floor: 'Floor',
    composerplace_spot: 'Spot', composermoved: '{$a->name} moved to x {$a->x}, z {$a->z}',
    composerturned: '{$a->name} turned to {$a->rot}°', composerwidth: '{$a->name} is now {$a->w} m wide',
    composerdepth: '{$a->name} is now {$a->d} m deep', composerrenamed: 'Renamed to {$a->name}',
    composerfaces: '{$a->name} now faces {$a->yaw}°', composerpart_stairs: 'Stairs',
    composerlevelground: 'Level 1 (ground)', composerleveln: 'Level {$a}',
    composerstairsto: '{$a->name} now goes up to {$a->level}',
};

/**
 * A small shop: a floor, a wall with a door, a counter, a chair; the start, a spot, the PA, a seat, a zone and a screen.
 *
 * @returns {Object} A composition.
 */
const shop = () => ({
    schema: 'vrroom-composer/1', id: 'shop', title: 'Shop', grid: 0.5, base: {kind: 'kit'},
    levels: [{name: 'ground', y: 0}],
    parts: [
        {type: 'floor', level: 0, x: 0, z: 0, w: 8, d: 6, rot: 0},
        {type: 'wall', level: 0, x1: -4, z1: -3, x2: 4, z2: -3, openings: [{kind: 'door', at: 1}, {kind: 'door', at: 6}]},
        {type: 'counter', level: 0, x: 1, z: 0, w: 2, rot: 0},
        {type: 'chair', level: 0, x: -2, z: 1, rot: 0},
    ],
    places: [
        {kind: 'start', name: 'start', position: [0, 0, 2], yaw: 180},
        {kind: 'spot', name: 'till', position: [1, 0, 1], yaw: 0},
        {kind: 'pa', name: 'pa', position: [0, 0, 0]},
        {kind: 'seat', name: 'seat1', position: [-2, 0.45, 1], yaw: 0, approach: [-2, 0, 1.725]},
        {kind: 'zone', name: 'queue', min: [-1, 0, -1], max: [1, 2.5, 0]},
        {kind: 'screen', name: 'menu', position: [0, 1.6, -2.9], yaw: 0, size: [1.6, 0.9]},
    ],
    sky: '#20242a', mood: 'day',
});

test('rows lists every part and place with its editable fields', () => {
    const list = rows(shop(), CATALOGUE);
    assert.equal(list.length, 10);
    const floor = list.find((r) => r.key === 'part:0');
    assert.deepEqual(floor.fields, ['x', 'z', 'rot', 'w', 'd']);
    const counter = list.find((r) => r.key === 'part:2');
    assert.deepEqual(counter.fields, ['x', 'z', 'rot', 'w'], 'a counter only changes width');
    assert.equal(counter.values.w, 2);
    const chair = list.find((r) => r.key === 'part:3');
    assert.deepEqual(chair.fields, ['x', 'z', 'rot']);
    const wall = list.find((r) => r.key === 'part:1');
    assert.deepEqual(wall.fields, ['x', 'z', 'rot', 'w']);
    assert.deepEqual(wall.values, {x: 0, z: -3, rot: 0, w: 8});
    const zone = list.find((r) => r.key === 'place:4');
    assert.deepEqual(zone.fields, ['x', 'z', 'w', 'd', 'name']);
    assert.deepEqual(zone.values, {x: 0, z: -0.5, w: 2, d: 1, name: 'queue'});
    const screen = list.find((r) => r.key === 'place:5');
    assert.deepEqual(screen.fields, ['x', 'z', 'w', 'name', 'yaw']);
});

test('moving a part snaps it to 5 cm and leaves the old composition alone', () => {
    const doc = shop();
    const next = applyEdit(doc, 'part:2', 'x', '2.53', CATALOGUE);
    assert.equal(typeof next, 'object');
    assert.equal(next.parts[2].x, 2.55);
    assert.equal(doc.parts[2].x, 1, 'the old composition is unchanged');
});

test('a wall moves by whole grid steps, turns about its centre and shortens dropping openings that no longer fit', () => {
    const moved = applyEdit(shop(), 'part:1', 'z', '-2.2', CATALOGUE);
    assert.equal(moved.parts[1].z1, -2);
    assert.equal(moved.parts[1].z2, -2);
    const turned = applyEdit(shop(), 'part:1', 'rot', '90', CATALOGUE);
    const shape = wallShape(turned.parts[1]);
    assert.equal(shape.rot, 90);
    assert.equal(shape.length, 8);
    assert.equal(turned.parts[1].x1, turned.parts[1].x2, 'a turned wall runs along z');
    const shorter = applyEdit(shop(), 'part:1', 'w', '4', CATALOGUE);
    assert.equal(wallShape(shorter.parts[1]).length, 4);
    assert.deepEqual(shorter.parts[1].openings, [{kind: 'door', at: 1}], 'the door 6 m along is dropped');
});

test('edits that cannot be used give an error key', () => {
    const doc = shop();
    assert.equal(applyEdit(doc, 'part:2', 'x', 'abc', CATALOGUE), 'composererrornumber');
    assert.equal(applyEdit(doc, 'part:2', 'x', '', CATALOGUE), 'composererrornumber');
    assert.equal(applyEdit(doc, 'part:2', 'x', '500', CATALOGUE), 'composererrorrange');
    assert.equal(applyEdit(doc, 'part:2', 'rot', '45', CATALOGUE), 'composererrorrot');
    assert.equal(applyEdit(doc, 'part:2', 'w', '0', CATALOGUE), 'composererrorsize');
    assert.equal(applyEdit(doc, 'part:2', 'd', '1', CATALOGUE), 'composererrorfield', 'a counter has no depth field');
    assert.equal(applyEdit(doc, 'part:9', 'x', '1', CATALOGUE), 'composererrorrow');
    assert.equal(applyEdit(doc, 'place:1', 'name', 'Till!', CATALOGUE), 'composererrorname');
    assert.equal(applyEdit(doc, 'place:1', 'name', 'pa', CATALOGUE), 'composererrornametaken', 'a PA and a spot share names');
    assert.equal(applyEdit(doc, 'place:5', 'name', '1menu', CATALOGUE), 'composererrorname', 'a screen starts with a letter');
    assert.equal(applyEdit(doc, 'place:5', 'w', '5', CATALOGUE), 'composererrorsize', 'a screen is at most 4 m wide');
});

test('renaming, turning and moving places', () => {
    const renamed = applyEdit(shop(), 'place:1', 'name', 'till_2', CATALOGUE);
    assert.equal(renamed.places[1].name, 'till_2');
    const turned = applyEdit(shop(), 'place:1', 'yaw', '-90', CATALOGUE);
    assert.equal(turned.places[1].yaw, 270);
    const seat = applyEdit(shop(), 'place:3', 'x', '-1', CATALOGUE);
    assert.deepEqual(seat.places[3].position, [-1, 0.45, 1]);
    assert.deepEqual(seat.places[3].approach, [-1, 0, 1.725], 'the approach moves with the seat');
    const seatturned = applyEdit(shop(), 'place:3', 'yaw', '90', CATALOGUE);
    assert.deepEqual(seatturned.places[3].approach, [-1.275, 0, 1], 'the approach turns round the seat');
    const zone = applyEdit(shop(), 'place:4', 'w', '3', CATALOGUE);
    assert.deepEqual([zone.places[4].min[0], zone.places[4].max[0]], [-1.5, 1.5], 'a zone grows about its centre');
    assert.equal(zone.places[4].max[1], 2.5, 'its height is kept');
});

test('removing a row', () => {
    const next = removeRow(shop(), 'part:2');
    assert.equal(next.parts.length, 3);
    assert.equal(next.parts[2].type, 'chair');
    assert.equal(removeRow(shop(), 'place:42'), 'composererrorrow');
});

test('default names and taken names', () => {
    const doc = shop();
    assert.equal(defaultName(doc, 'seat'), 'seat2');
    assert.equal(defaultName(doc, 'spot'), 'spot1');
    assert.equal(defaultName(doc, 'pa'), 'pa1', 'the PA name is taken by the PA there is');
    assert.equal(nameTaken(doc, 'till', 'pa'), true);
    assert.equal(nameTaken(doc, 'till', 'zone'), false);
});

test('what is announced after a change', () => {
    const next = applyEdit(shop(), 'part:2', 'x', '2', CATALOGUE);
    const row = rows(next, CATALOGUE).find((r) => r.key === 'part:2');
    assert.equal(rowLabel(row, STR), 'Counter 1');
    assert.equal(changeText(row, 'x', STR), 'Counter 1 moved to x 2, z 0');
    const wider = rows(applyEdit(shop(), 'part:2', 'w', '2.5', CATALOGUE), CATALOGUE).find((r) => r.key === 'part:2');
    assert.equal(changeText(wider, 'w', STR), 'Counter 1 is now 2.5 m wide');
    const place = rows(shop(), CATALOGUE).find((r) => r.key === 'place:1');
    assert.equal(changeText(place, 'yaw', STR), 'till now faces 0°');
    assert.equal(fill('{$a->a} and {$a->missing}', {a: 1}), '1 and {$a->missing}');
});

test('a start, a spot and the PA face the way the visitor looks (-sin, -cos); a seat and a screen (sin, cos)', () => {
    const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 1e-9);
    // VR room turns the visitor's view by a start's or a spot's yaw (controls.teleport): yaw 0 looks along -z.
    assert.ok(near(facing('start', 0), [0, -1]), 'start, yaw 0');
    assert.ok(near(facing('spot', 90), [-1, 0]), 'spot, yaw 90');
    assert.ok(near(facing('pa', 180), [0, 1]), 'pa, yaw 180');
    // A seat's sitter and a screen's face look along (sin yaw, cos yaw) (seats.js, the screens contract).
    assert.ok(near(facing('seat', 0), [0, 1]), 'seat, yaw 0');
    assert.ok(near(facing('screen', 90), [1, 0]), 'screen, yaw 90');
});

test('floor clicked next to a floor grows that floor; on a floor adds nothing; far away starts a new one', () => {
    const cat = {grid: 0.5, parts: {floor: {size: [4, 0.1, 4], resizable: ['w', 'd']}}};
    const doc = {parts: [{type: 'floor', level: 0, x: 0, z: 0, w: 8, d: 6, rot: 0}], places: []};
    // 1 m past the floor's +x edge (x 4): the floor grows to take in a 2 m square round the click (x 4 to 6).
    const grown = placeFloor(doc, cat, 5, 0);
    assert.equal(grown.action, 'grown');
    assert.equal(grown.doc.parts.length, 1);
    assert.deepEqual([grown.doc.parts[0].x, grown.doc.parts[0].z, grown.doc.parts[0].w, grown.doc.parts[0].d], [1, 0, 10, 6]);
    // On the floor already: nothing changes.
    const inside = placeFloor(doc, cat, 1, 1);
    assert.equal(inside.action, 'inside');
    assert.deepEqual(inside.doc, doc);
    // A floor turned a quarter (8 along z, 6 along x) grows in plan the same way, and is then unturned.
    const turned = placeFloor({parts: [{type: 'floor', level: 0, x: 0, z: 0, w: 8, d: 6, rot: 90}], places: []}, cat, 0, 5);
    assert.deepEqual([turned.doc.parts[0].x, turned.doc.parts[0].z, turned.doc.parts[0].w, turned.doc.parts[0].d,
        turned.doc.parts[0].rot], [0, 1, 6, 10, 0]);
    // Far from any floor (more than a floor's own size away): a new floor of the catalogue's size.
    const added = placeFloor(doc, cat, 20, 0);
    assert.equal(added.action, 'added');
    assert.equal(added.doc.parts.length, 2);
    assert.deepEqual([added.doc.parts[1].x, added.doc.parts[1].w, added.doc.parts[1].d], [20, 4, 4]);
    // Another level's floor is not grown.
    assert.equal(placeFloor(doc, cat, 5, 0, 1).action, 'added');
});

/**
 * A building of three levels: a floor on each, stairs from the ground to floor 1, a spot upstairs and a seat on the
 * ground.
 *
 * @returns {Object} A composition.
 */
const building = () => ({
    schema: 'vrroom-composer/1', id: 'building', title: 'Building', grid: 0.5, base: {kind: 'kit'},
    levels: [{name: 'ground', y: 0}, {name: 'Floor 1', y: 3}, {name: 'Roof', y: 6}],
    parts: [
        {type: 'floor', level: 0, x: 0, z: 0, w: 8, d: 8, rot: 0},
        {type: 'floor', level: 1, x: 0, z: 0, w: 8, d: 8, rot: 0},
        {type: 'stairs', level: 0, to: 1, x: 2, z: 0, rot: 0, w: 1.2},
        {type: 'floor', level: 2, x: 0, z: 0, w: 4, d: 4, rot: 0},
    ],
    places: [
        {kind: 'start', name: 'start', position: [0, 0, 2], yaw: 0},
        {kind: 'spot', name: 'landing', position: [-2, 3, -2], yaw: 0},
        {kind: 'seat', name: 'seat1', position: [-2, 0.45, 1], yaw: 0, approach: [-2, 0, 1.5]},
        {kind: 'screen', name: 'board', position: [0, 4.6, -3.9], yaw: 0, size: [1.6, 0.9]},
        {kind: 'zone', name: 'queue', min: [-1, 3, -1], max: [1, 5.5, 0]},
    ],
    sky: '#20242a', mood: 'day',
});

test('every row has its level; a stairs row has its width and the level it goes up to', () => {
    const doc = building();
    const list = rows(doc, CATALOGUE);
    assert.deepEqual(list.filter((r) => r.group === 'part').map((r) => r.level), [0, 1, 0, 2]);
    // A place's level comes from its height: a seat and a screen above their floor stay on it.
    assert.deepEqual(list.filter((r) => r.group === 'place').map((r) => r.level), [0, 1, 0, 1, 1]);
    const stairs = list.find((r) => r.key === 'part:2');
    assert.deepEqual(stairs.fields, ['x', 'z', 'rot', 'w', 'to']);
    assert.deepEqual(stairs.values, {x: 2, z: 0, rot: 0, w: 1.2, to: 1});
    assert.equal(rowLabel(stairs, STR), 'Stairs 1');
    assert.deepEqual(toChoices(doc, stairs, STR), [{value: 1, label: 'Floor 1'}, {value: 2, label: 'Roof'}],
        'only the levels above');
    const floor = list.find((r) => r.key === 'part:0');
    assert.equal(floor.fields.includes('to'), false, 'only stairs have "to"');
    assert.equal(levelLabel(doc, 0, STR), 'Level 1 (ground)', 'the stored default name reads as the ground floor');
    assert.equal(levelLabel(doc, 2, STR), 'Roof');
    assert.equal(levelLabel({levels: [{name: 'ground', y: 0}, {name: '', y: 3}]}, 1, STR), 'Level 2');
});

test('editing a stairs row: its "to" only goes up to a level that exists, its width stays 1 to 3 m', () => {
    const doc = building();
    const up = applyEdit(doc, 'part:2', 'to', '2', CATALOGUE);
    assert.equal(up.parts[2].to, 2);
    const row = rows(up, CATALOGUE).find((r) => r.key === 'part:2');
    assert.equal(changeText(row, 'to', STR, up), 'Stairs 1 now goes up to Roof');
    assert.equal(applyEdit(doc, 'part:2', 'to', '0', CATALOGUE), 'composererrorto', 'not its own level');
    assert.equal(applyEdit(doc, 'part:2', 'to', '3', CATALOGUE), 'composererrorto', 'no level 3');
    assert.equal(applyEdit(doc, 'part:2', 'to', '1.5', CATALOGUE), 'composererrorto');
    assert.equal(applyEdit(doc, 'part:2', 'w', '1.5', CATALOGUE).parts[2].w, 1.5);
    assert.equal(applyEdit(doc, 'part:2', 'w', '0.8', CATALOGUE), 'composererrorstairwidth');
    assert.equal(applyEdit(doc, 'part:2', 'w', '3.5', CATALOGUE), 'composererrorstairwidth');
    assert.equal(applyEdit(doc, 'part:0', 'to', '1', CATALOGUE), 'composererrorfield', 'a floor has no "to"');
});

test('a flight: risers of at most 0.18 m, going 0.3 m, rising along its rot', () => {
    const doc = building();
    const flight = flightOf(doc, CATALOGUE, doc.parts[2]);
    // 3 m: 17 risers of 0.176 m, 5.1 m long, rising along +z (rot 0).
    assert.equal(flight.n, 17);
    assert.equal(flight.len, 5.1);
    assert.deepEqual(flight.foot, [2, -2.55]);
    assert.deepEqual(flight.head, [2, 2.55]);
    assert.deepEqual([flight.min, flight.max], [[1.4, -2.55], [2.6, 2.55]]);
    const turned = flightOf(doc, CATALOGUE, Object.assign({}, doc.parts[2], {rot: 90}));
    assert.deepEqual([turned.foot, turned.head], [[-0.55, 0], [4.55, 0]]);
    assert.equal(flightOf(doc, CATALOGUE, Object.assign({}, doc.parts[2], {to: 0})), null, 'not rising');
});

test('the stairs tool places a flight to the level above, or says there is none', () => {
    const doc = building();
    const next = placeStairs(doc, CATALOGUE, 1, -1, 1, 180);
    assert.deepEqual(next.parts[next.parts.length - 1], {type: 'stairs', level: 1, to: 2, x: 1, z: -1, rot: 180, w: 1.2});
    assert.equal(placeStairs(doc, CATALOGUE, 0, 0, 2, 0), 'composererrornolevelabove');
});

test('levels are added 3 m above the top, at most four; only an empty top level is removed; names are plain', () => {
    const one = {parts: [], places: [], levels: [{name: 'ground', y: 0}]};
    const two = addLevel(one, CATALOGUE, STR);
    assert.deepEqual(two.levels, [{name: 'ground', y: 0}, {name: 'Level 2', y: 3}]);
    assert.deepEqual(one.levels.length, 1, 'the old composition is unchanged');
    const four = addLevel(addLevel(two, CATALOGUE, STR), CATALOGUE, STR);
    assert.deepEqual(four.levels.map((l) => l.y), [0, 3, 6, 9]);
    assert.equal(addLevel(four, CATALOGUE, STR), 'composererrorlevelmost');
    assert.deepEqual(removeLevel(four).levels.length, 3);
    assert.equal(removeLevel(one), 'composererrorlevelnotempty', 'the ground stays');
    const doc = building();
    assert.equal(levelEmpty(doc, 2), false);
    assert.equal(removeLevel(doc), 'composererrorlevelnotempty', 'a floor is on the top level');
    const stairsup = building();
    stairsup.parts.splice(3, 1);
    stairsup.parts[2].to = 2;
    assert.equal(removeLevel(stairsup), 'composererrorlevelnotempty', 'stairs go up to it');
    const renamed = renameLevel(doc, 1, '  <b>Staff</b>   room ');
    assert.equal(renamed.levels[1].name, 'bStaff/b room');
    assert.equal(renameLevel(doc, 1, '   '), 'composererrorlevelname');
    assert.equal(renameLevel(doc, 1, 'x'.repeat(50)).levels[1].name.length, 40);
    assert.equal(placeLevel(doc, {kind: 'spot', position: [0, 6.2, 0]}), 2);
    assert.equal(fill('Floor {$a}', 3), 'Floor 3', 'a single value fills {$a}');
});

test('a new chair turns to face the nearest table on its level', () => {
    const cat = {grid: 0.5, parts: {table: {size: [1.2, 0.75, 0.8], resizable: ['w', 'd']}}};
    const doc = {levels: [{y: 0}, {y: 3}], parts: [
        {type: 'table', level: 0, x: 1.5, z: 0.5, w: 1.2, d: 0.8, rot: 0},
        {type: 'table', level: 1, x: 0, z: 0, w: 1.2, d: 0.8, rot: 0},
    ], places: []};
    // West of the table: faces +x (90); east: -x (270); north (-z): +z (0); south: -z (180).
    assert.equal(chairTurn(doc, cat, 0.5, 0.5, 0), 90);
    assert.equal(chairTurn(doc, cat, 2.5, 0.5, 0), 270);
    assert.equal(chairTurn(doc, cat, 1.5, -0.5, 0), 0);
    assert.equal(chairTurn(doc, cat, 1.5, 1.5, 0), 180);
    // Too far from any table: the default turn.
    assert.equal(chairTurn(doc, cat, 8, 8, 0), 0);
    // The table upstairs does not count downstairs, and turns a chair upstairs.
    assert.equal(chairTurn(doc, cat, -1, 0, 1), 90);
});

test('setCeiling gives a level a flat ceiling, and none takes the key away again', () => {
    const doc = {levels: [{name: 'ground', y: 0}, {name: 'Level 2', y: 3}], parts: [], places: []};
    const flat = setCeiling(doc, 1, 'flat');
    assert.equal(flat.levels[1].ceiling, 'flat');
    assert.ok(!('ceiling' in doc.levels[1]), 'the composition given is not changed');
    const back = setCeiling(flat, 1, 'none');
    assert.deepEqual(back.levels, doc.levels, 'none leaves no key behind');
    assert.equal(setCeiling(doc, 5, 'flat'), 'composererrorlevelname');
    assert.equal(addLevel(flat, CATALOGUE, STR).levels[1].ceiling, 'flat', 'a level added above keeps the one below\'s');
});

test('props are listed like parts, named and numbered by their prop, x z and rot only, and a prop table turns a chair', () => {
    const catalogue = {...CATALOGUE, props: [
        {key: 'rooms/chairwood', name: 'Wooden chair', category: 'seating', size: [0.5, 0.9, 0.5], seats: []},
        {key: 'rooms/tableround', name: 'Round table', category: 'tables', size: [1, 0.75, 1], seats: []},
    ]};
    const doc = {levels: [{name: 'ground', y: 0}], places: [], parts: [
        {type: 'prop', prop: 'rooms/chairwood', level: 0, x: 0, z: 0, rot: 0},
        {type: 'prop', prop: 'rooms/tableround', level: 0, x: 3, z: 0, rot: 0},
        {type: 'prop', prop: 'rooms/chairwood', level: 0, x: 1, z: 0, rot: 90},
        {type: 'prop', prop: 'rooms/gone', level: 0, x: 1, z: 1, rot: 0},
    ]};
    const list = rows(doc, catalogue);
    assert.deepEqual(list.map((r) => rowLabel(r, {composerpart_prop: 'Prop'})),
        ['Wooden chair 1', 'Round table 1', 'Wooden chair 2', 'rooms/gone 1']);
    assert.deepEqual(list[2].fields, ['x', 'z', 'rot']);
    assert.equal(propEntry(catalogue, 'rooms/tableround').name, 'Round table');
    assert.equal(propEntry(catalogue, 'rooms/gone'), null);
    assert.equal(sizeOf(catalogue, doc.parts[1], 'w'), 1);
    // A chair just west of the round table turns to face it, east (90).
    assert.equal(chairTurn(doc, catalogue, 1.5, 0, 0), 90);
});
