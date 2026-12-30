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
 * The menu on the hand in a headset, and the guide to the controllers (xrmenu.js).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/xrmenu.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import './support/page.mjs';

const noop = () => undefined;
const drawn = [];
const context = new Proxy({}, {get: (target, key) => (key === 'measureText' ? (text) => ({width: text.length * 16})
    : key === 'fillText' ? (text) => drawn.push(text) : target[key] || noop), set: () => true});
const make = document.createElement;
document.createElement = (tag) => (tag === 'canvas' ? {getContext: () => context, width: 0, height: 0} : make(tag));
document.documentElement = {getAttribute: () => 'ltr'};

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const {WORDS, createXrMenu, guideRows} = await import('../../runtime/builtin/amd/src/xrmenu.js');
const {createWristPanel} = await import('../../runtime/builtin/amd/src/xr.js');

const lang = readFileSync(new URL('../../runtime/builtin/lang/en/vrroomruntime_builtin.php', import.meta.url), 'utf8');
const words = Object.fromEntries(WORDS.map((key) => {
    const found = lang.match(new RegExp(`\\$string\\['${key}'\\] = '(.*)';`));
    assert.ok(found, 'no string ' + key);
    return [key, found[1]];
}));
const TASKS = [{id: 'a', title: 'Find the key', status: 'completed', hints: []},
    {id: 'b', title: 'Open the door', status: 'available', hints: ['Look up.'], hint: true}];
const settled = () => new Promise((resolve) => {
    setTimeout(resolve, 0);
});

/**
 * Somebody in a headset with the menu on their hand.
 *
 * @param {Object} [more] More of its env.
 * @returns {Object}
 */
const wearing = (more = {}) => {
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(0, 1.6, 0);
    camera.updateMatrixWorld(true);
    const at = {pace: 'walk', muted: false, dancing: false, done: [], away: false, hands: 2};
    const did = (name) => (what) => at.done.push(what === undefined ? name : name + ' ' + what);
    at.world = new THREE.Group();
    at.menu = createXrMenu(THREE, {hand: new THREE.Group(), parent: at.world, camera: camera, floor: () => 0, taken: () => null,
        clear: () => true, words: words, onOpen: (open) => {
            at.away = open;
        },
        controls: () => ({hands: at.hands, left: false, moves: true, flies: true}), paces: () => ['walk', 'run', 'fly'],
        pace: () => at.pace, choosePace: (pace) => {
            at.pace = pace;
        },
        tasks: () => TASKS, mayGo: () => true, takeThere: did('there'), askHint: (id) => Promise.resolve(did('hint')(id)),
        bag: () => 'Things you carry (1)', openBag: did('bag'), muted: () => at.muted, mute: (on) => {
            at.muted = on;
        },
        mayDance: () => true, moves: () => Promise.resolve({moves: [{name: 'spin', label: 'Spin'}], note: ''}),
        dance: (name) => Promise.resolve(at.refuse || '').then((why) => {
            did('dance')(name);
            return why;
        }), dancing: () => at.dancing, stopDance: did('stop'), mic: () => null, toggleMic: noop, home: did('home'),
        list: did('list'), exit: did('exit'), seen: did('seen'), ...more});
    at.actions = () => at.menu.getTargets().map((mesh) => mesh.userData.vrroomPanelAction).filter((one) => one !== 'panel');
    at.press = (action) => {
        const target = at.menu.getTargets().find((mesh) => mesh.userData.vrroomPanelAction === action);
        assert.ok(target, action + ' among ' + at.actions());
        assert.ok(at.menu.select(target));
        return settled();
    };
    return at;
};

test('The menu on the hand has what the page\'s bar has: the paces, tasks, dance, sound, the start, the list view, the way out', () => {
    const v = wearing();
    assert.deepEqual(v.menu.getTargets(), []);
    v.menu.open();
    assert.equal(v.away, true, 'the board makes room');
    assert.deepEqual(v.actions(), ['close', 'choice:pace', 'choice:tasks', 'choice:bag',
        'choice:dance', 'choice:sound', 'choice:home', 'choice:controls', 'choice:list', 'choice:exit']);
    ['run', 'fly', 'walk', 'run'].forEach((next) => {
        drawn.length = 0;
        v.press('choice:pace');
        assert.equal(v.pace, next, 'one button goes round the ways to go');
        assert.ok(drawn.includes({walk: 'Walk', run: 'Run', fly: 'Fly'}[next]), `and says ${next}: ${drawn.join(' | ')}`);
    });
    v.press('choice:sound');
    assert.equal(v.muted, true);
    assert.ok(v.menu.isOpen(), 'a switch leaves it open');
    v.press('choice:list');
    assert.deepEqual(v.done, ['list']);
    assert.ok(!v.menu.isOpen() && !v.away);
});

test('A room with one way to move, no things, no dancing and no start offers none of them', () => {
    const v = wearing({paces: () => ['walk'], bag: () => '', mayDance: () => false, home: null, tasks: () => []});
    v.menu.open();
    assert.deepEqual(v.actions(), ['close', 'choice:sound', 'choice:controls', 'choice:list', 'choice:exit']);
});

test('The tasks: which are done, the hints, another hint, and the way there', async() => {
    const v = wearing();
    v.menu.open();
    drawn.length = 0;
    v.press('choice:tasks');
    assert.ok(drawn.includes('✓ Find the key') && drawn.includes('○ Open the door'), drawn.join(' | '));
    v.press('choice:task:b');
    assert.ok(drawn.includes('Look up.'));
    await v.press('choice:hint');
    v.press('back');
    v.press('choice:task:b');
    v.press('choice:there');
    assert.deepEqual(v.done, ['hint b', 'there b']);
    assert.ok(!v.menu.isOpen(), 'one sees where one is');
});

test('Dance: the moves; one that is danced closes the menu, one that cannot be says why', async() => {
    const v = wearing();
    v.menu.open();
    const loaded = v.press('choice:dance');
    assert.ok(!v.menu.state().buttons.some((one) => one.action === 'choice:dance'), 'its page at once, before the moves are there');
    await loaded;
    v.refuse = 'Wait a moment.';
    drawn.length = 0;
    await v.press('choice:move:spin');
    assert.ok(v.menu.isOpen() && drawn.includes('Wait a moment.'));
    v.refuse = '';
    await v.press('choice:move:spin');
    assert.ok(!v.menu.isOpen());
    v.dancing = true;
    v.menu.open();
    v.press('choice:stopdance');
    assert.deepEqual(v.done, ['dance spin', 'dance spin', 'stop']);
});

test('The guide stands before the visitor until it is closed, and says what each stick and button does', () => {
    const v = wearing();
    drawn.length = 0;
    v.menu.showGuide();
    const said = drawn.join(' ');
    ['Left stick', 'Right stick', 'Trigger', 'B or Y'].forEach((part) => assert.ok(said.includes(part), part));
    assert.deepEqual(v.actions(), ['done']);
    assert.ok(v.menu.where().at[2] < -1.7);
    v.hands = 1;
    drawn.length = 0;
    v.menu.update(1);
    assert.ok(!drawn.join(' ').includes('Left stick') && drawn.length, 'a controller has gone');
    v.press('done');
    assert.deepEqual(v.done, ['seen']);
    assert.deepEqual([v.menu.getTargets(), v.menu.where()], [[], null]);
    const keys = (now) => guideRows(now).map((row) => row.key);
    assert.ok(!keys({hands: 2, moves: true, flies: false}).some((key) => ['xrguiderise', 'xrguidefly'].includes(key)));
    assert.deepEqual(keys({hands: 2, moves: false, flies: false}),
        ['xrguideturn', 'xrguidetriggeronly', 'xrguidemenu', 'xrguideleave']);
});

test('The wrist has a Menu button beside Exit; while the menu is open the board and its buttons are away', () => {
    const wrist = createWristPanel(THREE, {exitlabel: 'Exit', menulabel: 'Menu', bag: true});
    new THREE.Group().add(wrist.object);
    const [menu] = wrist.getTargets().filter((mesh) => wrist.isMenu(mesh));
    const [exit] = wrist.getTargets().filter((mesh) => wrist.isExit(mesh));
    const edge = (mesh, side) => mesh.position.x + side * mesh.geometry.parameters.width / 2;
    assert.ok(edge(menu, 1) < edge(exit, -1));
    wrist.putAway(true);
    assert.deepEqual(wrist.getTargets(), []);
    wrist.putAway(false);
    assert.equal(wrist.getTargets().length, 3);
});

test('What one can do here has a page while there is something, with the names of the things when there are several', () => {
    const now = [{kind: 'held', id: 'tray', name: 'The tray', choices: [{id: 'tip:away', name: 'Pour'},
        {id: 'shield:left', name: 'Shield it', on: true}]},
    {kind: 'move', id: '', name: '', choices: [{id: 'duck', name: 'Get down'}]}];
    let groups = now;
    const done = [];
    const v = wearing({actions: () => groups, act: (...what) => done.push(what)});
    v.menu.open();
    drawn.length = 0;
    v.press('choice:actions');
    assert.deepEqual(v.actions().filter((action) => action.startsWith('choice:')), ['choice:do:0', 'choice:do:1', 'choice:do:2']);
    // (A long word goes on two lines.)
    assert.ok(drawn.join(' ').includes('The tray: Pour'), drawn.join(' | '));
    v.press('choice:do:0');
    v.press('choice:do:2');
    assert.deepEqual(done, [['held', 'tray', 'tip:away'], ['move', '', 'duck']]);
    assert.ok(v.menu.isOpen(), 'it stays: one can do it again');
    groups = [];
    v.menu.refresh();
    assert.equal(v.menu.state().shown, 'menu', 'one has gone away from it');
    assert.ok(!v.actions().includes('choice:actions'));
});
