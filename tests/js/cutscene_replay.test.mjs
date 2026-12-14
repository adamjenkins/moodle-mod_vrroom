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
 * The airport throw-out, now a script (cutscene.js THROWN_OUT) played by the cut-scene player, replays exactly as it
 * did when it was code: frame by frame (every 40 ms) the visitor's feet and facing, each guard's place and facing, the
 * camera and where it looks, and every door, pose, line and the end, against the trace recorded from the code before
 * (tests/fixtures/cutscene/airport-thrown-out.json), in the airport as built, with its check-in cameras, and in a room
 * with only the two named cameras. Moving any one beat of the script changes the replay, so this test fails on it.
 * Run with `node --import ./tests/js/support/amd-names.mjs --test tests/js/cutscene_replay.test.mjs`.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createCutScene, registerScene, sceneOf, validateScript, THROWN_OUT, placesFit}
    from '../../runtime/builtin/amd/src/cutscene.js';
import {GOLDEN, SCENARIOS, trace} from './support/cutscene-trace.mjs';
import {english} from './support/lang-en.mjs';

const golden = JSON.parse(readFileSync(GOLDEN)).scenarios;

/**
 * The first frame where two traces differ, said plainly; null when they are the same.
 *
 * @param {Object} want
 * @param {Object} got
 * @returns {string|null}
 */
const firstDifference = (want, got) => {
    const n = Math.max(want.frames.length, got.frames.length);
    for (let i = 0; i < n; i++) {
        const a = want.frames[i];
        const b = got.frames[i];
        if (JSON.stringify(a) !== JSON.stringify(b)) {
            if (!a || !b) {
                return `the scene ends at ${got.end} ms, not ${want.end} ms`;
            }
            const what = ['self', 'guards', 'camera', 'look', 'events'].find((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
            return `at ${a.t} ms the ${what} differ: ${JSON.stringify(b[what])} instead of ${JSON.stringify(a[what])}`;
        }
    }
    return null;
};

const copy = (o) => JSON.parse(JSON.stringify(o));

Object.keys(SCENARIOS).forEach((name) => {
    test(`the airport throw-out replays frame by frame as before (${name})`, async() => {
        const got = await trace(createCutScene, name);
        assert.equal(firstDifference(golden[name], got), null);
        assert.equal(got.frames.length, golden[name].frames.length);
    });
});

test('the script is valid, registered by its name, and needs the airport\'s places', () => {
    assert.deepEqual(validateScript(THROWN_OUT), []);
    assert.equal(sceneOf('airport-thrown-out'), THROWN_OUT);
    assert.equal(sceneOf('nothing-here'), null);
    assert.equal(placesFit('airport-thrown-out', {cameras: [{name: 'hall_security', position: [0, 0, 0], look: [1, 0, 0]}],
        doors: [{}]}), false);
});

test('moving any one beat changes the replay', async() => {
    // Each cue, each move's start (after 0) and end, and each change of shot, 400 ms later in a copy of the script (a guard's switch
    // from beside the visitor to beside the mark they stand on is seen only once the visitor moves on).
    const changes = [];
    THROWN_OUT.cues.forEach((c, i) => changes.push([`cue ${i} (${c.act || c.door || c.say || 'end'})`,
        (s) => {
            s.cues[i].at += 400;
        }]));
    THROWN_OUT.moves.forEach((m, i) => {
        if (m.from > 0) {
            changes.push([`move ${i} (${m.who}) start`, (s) => {
                s.moves[i].from += 400;
            }]);
        }
        if (m.path.length > 1 || m.face.turn) {
            changes.push([`move ${i} (${m.who}) end`, (s) => {
                s.moves[i][s.moves[i].over ? 'over' : 'to'] += 400;
            }]);
        }
    });
    THROWN_OUT.shots.slice(1).forEach((sh, i) => changes.push([`shot ${i + 1} (${sh.shot}) start`, (s) => {
        s.shots[i].to += 400;
        s.shots[i + 1].from += 400;
    }]));
    const unchanged = [];
    for (const [label, change] of changes) {
        const script = copy(THROWN_OUT);
        change(script);
        assert.deepEqual(registerScene('airport-changed', script), [], label);
        let differs = false;
        for (const name of Object.keys(SCENARIOS)) {
            if (firstDifference(golden[name], await trace(createCutScene, name, 'airport-changed')) !== null) {
                differs = true;
                break;
            }
        }
        if (!differs) {
            unchanged.push(label);
        }
    }
    assert.deepEqual(unchanged, []);
});

test('a script that cannot be played is refused', () => {
    const bad = copy(THROWN_OUT);
    bad.moves[2].path = ['nowhere'];
    bad.cues[0].act = 'dance';
    bad.cues = bad.cues.filter((c) => !c.end);
    bad.shots[0].shot = 'drone';
    bad.moves[0].from = 100;
    assert.deepEqual(english(validateScript(bad)), [
        'moves[2].path[0] names no mark "nowhere"',
        'moves: the visitor needs a move from 0',
        'cues[0] needs act (an avatar pose), who (a figure) and, if any, target (the visitor or a person)',
        'cues: the script must have exactly one end cue ({end: true})',
        'shots[0].shot must be grab, walk, outside or shove, with needs.doors at least 1 (room doors)',
    ]);
    assert.notDeepEqual(registerScene('broken', bad), []);
    assert.equal(sceneOf('broken'), null);
    assert.deepEqual(english(registerScene('Not a word', THROWN_OUT)),
        ['a cut scene\'s name is a-z, 0-9, _ and -, from a letter, at most 64 characters']);
});
