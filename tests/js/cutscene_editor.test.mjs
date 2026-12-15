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
 * The cut-scene editor's model (editor_cutscenes-lazy.js) makes scenes the player plays: the airport throw-out, built
 * beat by beat through the editor's own functions as a teacher's choices would build it, comes out as the same script
 * and replays the recorded trace frame by frame in all three stand-in rooms (tests/fixtures/cutscene); a scene with no
 * doors (the fire station's helmet) made only through them is valid; and the list view says every beat in words.
 * Run with `node --import ./tests/js/support/amd-names.mjs --test tests/js/cutscene_editor.test.mjs`.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createCutScene, registerScene, validateScript, THROWN_OUT} from '../../runtime/builtin/amd/src/cutscene.js';
import {addCue, addDir, addMark, addMove, addShot, beatsInWords, besideWay, blankScene, fromBuiltin, needsOf, setGuardsOut,
    setNeeds, toEntry, toScript} from '../../amd/src/editor_cutscenes-lazy.js';
import {GOLDEN, SCENARIOS, trace} from './support/cutscene-trace.mjs';
import {english} from './support/lang-en.mjs';

const golden = JSON.parse(readFileSync(GOLDEN)).scenarios;

/** THROWN_OUT without its registry name (a stored scene's name is its entry's id). */
const airport = (() => {
    const copy = JSON.parse(JSON.stringify(THROWN_OUT));
    delete copy.name;
    return copy;
})();

/**
 * The airport throw-out made in the editor: its two room cameras kept, each place, when the guards leave the shot, then
 * every move, cue and shot added one at a time in the order a teacher would add them (the script's order).
 *
 * @returns {Object} the editor scene
 */
const rebuildAirport = () => {
    let s = blankScene('airport-rebuilt', 'Thrown out of the airport');
    s = setNeeds(s, {cameras: ['hall_security', 'doors_outside']});
    Object.entries(THROWN_OUT.marks).forEach(([name, mark]) => {
        s = addMark(s, name, mark);
    });
    s = setGuardsOut(s, THROWN_OUT.guardsout);
    THROWN_OUT.moves.forEach((m) => {
        s = addMove(s, m);
    });
    THROWN_OUT.cues.forEach((c) => {
        s = addCue(s, c);
    });
    THROWN_OUT.shots.forEach((sh) => {
        s = addShot(s, sh);
    });
    return s;
};

test('the airport throw-out rebuilt in the editor is the same script', () => {
    const script = toScript(rebuildAirport());
    assert.deepEqual(script, airport);
    assert.deepEqual(Object.keys(script), Object.keys(airport), 'the keys come in the script\'s order');
    assert.deepEqual(validateScript(script), []);
    // Started from the built-in instead, it is the same too.
    assert.deepEqual(toScript(fromBuiltin('airport-thrown-out', 'copy', 'Copy')), airport);
});

Object.keys(SCENARIOS).forEach((name) => {
    test(`the airport throw-out rebuilt in the editor replays frame by frame as the recorded one (${name})`, async() => {
        const entry = toEntry(rebuildAirport());
        assert.deepEqual(registerScene(entry.id, entry.script), []);
        const got = await trace(createCutScene, name, entry.id);
        assert.equal(got.frames.length, golden[name].frames.length);
        for (let i = 0; i < got.frames.length; i++) {
            assert.deepEqual(got.frames[i], golden[name].frames[i], `frame ${i} (${golden[name].frames[i].t} ms)`);
        }
    });
});

test('the fire station\'s "helmet on" scene made only in the editor: no doors, a person of the room, placed views', () => {
    let s = blankScene('helmet-on', 'Helmet on in the bay');
    s = addMark(s, 'pegs', {place: 'spot:helmet', offset: [0.8, 0]});
    s = addMark(s, 'desk', {place: 'roleplay:watch_desk:b'});
    s = addDir(s, 'topegs', 'visitor', 'pegs');
    s = addMove(s, {who: 'visitor', from: 0, to: 2500, path: ['start'], face: {towards: 'c-officer'}});
    s = addMove(s, {who: 'c-officer', from: 0, to: 2500, over: 2000, path: ['post', {beside: 'visitor', dir: 'topegs', side: 1}],
        face: {towards: 'visitor'}});
    s = addMove(s, {who: 'visitor', from: 2500, to: 6000, path: ['start', 'pegs'], face: {going: 'topegs'}});
    s = addMove(s, {who: 'c-officer', from: 2500, to: 6000, path: [{beside: 'visitor', dir: 'topegs', side: 1}],
        face: {towards: 'pegs'}});
    s = addCue(s, {at: 2000, who: 'c-officer', gesture: 'point', target: 'pegs'});
    s = addCue(s, {at: 2200, who: 'c-officer', say: {text: 'Helmet on in the bay, please.'}, when: 'after'});
    s = addCue(s, {at: 6200, who: 'visitor', gesture: 'nod'});
    s = addCue(s, {at: 7000, end: true, when: 'after'});
    s = addShot(s, {from: 0, to: 2500, view: {position: [-1, 1.7, -3], look: {who: 'visitor'}}});
    s = addShot(s, {from: 2500, to: 7000, view: {position: [-8, 1.8, 9], look: [-7, 1, 5]}});
    const entry = toEntry(s);
    assert.deepEqual(validateScript(entry.script), []);
    assert.deepEqual(entry.script.needs, {cameras: [], doors: 0}, 'no doors and no room cameras are needed');
    assert.equal(entry.id, 'helmet-on');
    assert.equal(entry.title, 'Helmet on in the bay');
    const words = beatsInWords(s, {who: {'c-officer': 'Station officer'}});
    assert.equal(words.length, 4 + 4 + 2, 'one line per move, cue and shot');
    assert.deepEqual(words.map((w) => w.at), words.map((w) => w.at).slice().sort((a, b) => a - b), 'in time order');
    assert.ok(words.some((w) => w.text.includes('Station officer')), 'people are named, not shown by id');
    assert.ok(!words.some((w) => w.text.includes('c-officer')), 'no ids in the list view');
});

test('needs follow what a scene uses: a door cue or a doorway shot needs the doors, a room camera is kept', () => {
    let s = blankScene('x', 'X');
    s = addMove(s, {who: 'visitor', from: 0, to: 1000, path: ['start'], face: {towards: 'start'}});
    s = addCue(s, {at: 1000, end: true, when: 'after'});
    s = addShot(s, {from: 0, to: 1000, camera: 'gate_view'});
    assert.deepEqual(needsOf(toScript(s)), {cameras: ['gate_view'], doors: 0});
    s = addCue(s, {at: 200, door: 'open'});
    assert.equal(needsOf(toScript(s)).doors, 1);
});

test('a mark at a scene object is {object: id}, its id alone (for the id registry); "object:<id>" is no place', () => {
    let s = blankScene('x', 'X');
    s = addMark(s, 'box', {object: 'crate-1', offset: [0.5, 0]});
    s = addMove(s, {who: 'visitor', from: 0, to: 1000, path: ['start', 'box'], face: {towards: 'box'}});
    s = addCue(s, {at: 1000, end: true, when: 'after'});
    const script = toScript(s);
    assert.deepEqual(script.marks.box, {object: 'crate-1', offset: [0.5, 0]});
    assert.deepEqual(validateScript(script), []);
    assert.deepEqual(english(validateScript(Object.assign({}, script, {marks: {box: {place: 'object:crate-1'}}}))),
        ['marks.box.place must be \'<kind>:<name>\', kind one of spawn, spot, anchor, roleplay, zone '
            + '(roleplay:<name> may end in :a or :b)']);
    assert.deepEqual(english(validateScript(Object.assign({}, script, {marks: {box: {object: 'a crate'}}}))),
        ['marks.box.object names no object of the scene']);
    const words = beatsInWords(s, {places: {'object:crate-1': 'the crate'}});
    assert.ok(words.some((w) => w.text.includes('the crate')), 'the list view names the object');
});

test('the list view reads as sentences: the student in lower case, "the Fire helmet", no "stays at beside", one full stop', () => {
    let s = blankScene('x', 'X');
    s = addMark(s, 'fs_helmet', {object: 'fs-helmet'});
    s = addMove(s, {who: 'visitor', from: 0, to: 2500, path: ['start'], face: {towards: 'c-officer'}});
    s = addMove(s, {who: 'c-officer', from: 0, to: 1000, path: ['post'], face: {towards: 'visitor'}});
    s = addMove(s, {who: 'c-officer', from: 4500, to: 5500, path: [{beside: 'visitor', side: 1}], face: {towards: 'visitor'}});
    s = addCue(s, {at: 2600, who: 'c-officer', say: {text: 'Helmet first. They hang on the pegs.'}});
    s = addMove(s, {who: 'visitor', from: 4000, to: 7000, path: ['start', 'fs_helmet'], face: {towards: 'fs_helmet'}});
    const names = {who: {visitor: 'The student', 'c-officer': 'Station officer'},
        places: {'object:fs-helmet': 'By the object: Fire helmet'}, placewords: {'object:fs-helmet': 'the Fire helmet'}};
    const text = beatsInWords(s, names).map((l) => l.text);
    assert.ok(text.includes('0 to 2.5 s: the student stays where the student stands, facing towards Station officer.'), text[0]);
    assert.ok(text.includes('0 to 1 s: Station officer stays at their own place, facing towards the student.'));
    assert.ok(text.includes('4.5 to 5.5 s: Station officer stays beside the student, facing towards the student.'));
    assert.ok(text.includes('2.6 s: Station officer says "Helmet first. They hang on the pegs."'));
    assert.ok(text.includes('4 to 7 s: the student walks from where the student stands to the Fire helmet, facing towards '
        + 'the Fire helmet.'));
});

test('walking to beside someone from their own post: the way starts at the person, not at "post" (the 00:48 save)', () => {
    // As the panel does it: the officer ticked in (a move at their post), the student standing at the start, then
    // "Station officer walks to beside the student" at 0.5 s. The way the editor made ran from "post", which the server
    // refuses (no point of the scene: every figure has its own), so the teacher's save was refused (2026-12-15).
    let s = blankScene('helmet', 'Helmet on in the engine bay');
    s = addMove(s, {who: 'c-officer', from: 0, to: 1000, path: ['post'], face: {towards: 'visitor'}});
    s = addMove(s, {who: 'visitor', from: 0, to: 2500, path: ['start'], face: {towards: 'c-officer'}});
    const made = besideWay(s, 'c-officer', 'visitor', 500);
    s = addMove(made.ed, {who: 'c-officer', from: 500, to: 2500, path: ['post', made.point], face: {towards: 'visitor'}});
    s = addCue(s, {at: 2500, end: true, when: 'after'});
    const way = s.dirs[made.point.dir];
    assert.deepEqual(way, {from: 'c-officer', to: 'visitor'});
    assert.deepEqual(validateScript(toEntry(s).script), []);
    // Later beside walks reuse the way; the guards, who are no point either, go from the student's start.
    assert.equal(besideWay(s, 'c-officer', 'visitor', 3000).point.dir, made.point.dir);
    assert.deepEqual(besideWay(blankScene('g', 'G'), 'guards', 'visitor', 0).ed.dirs, {'start_to_visitor': {from: 'start', to: 'visitor'}});
});
