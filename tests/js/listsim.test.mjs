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
 * The list view is the accessible way through a room, so every task must be doable there (2026-12-15: the orrery's
 * three "read" tasks, its daylight, noon height and distance, could not be done in the list view: a simulation's
 * readouts were left out of it). A simulation exhibit in the list now has its settings (the pin, the day) as numbers
 * and its readouts with their values from the module's reader(), read once shown.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/listsim.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

globalThis.document = globalThis.document || {createElement: () => ({getContext: () => null, style: {}})};

const listview = await import('../../runtime/builtin/amd/src/listview.js');
const orrery = await import('../../sim/orrery/amd/src/sim.js');

/** The orrery's parameters as the exhibit's item carries them (vrroomsim_orrery\sim::params(), registry describe()). */
const CHOICES = {view: [0, 2, 1], moon: [0, 1], heat: [0, 1, 2], follow: [0, 1, 2, 3, 4, 5], yearspin: [0, 1, 2],
    pinlock: [0, 1], shadows: [0, 1], diagram: [0, 1], seasons: [0, 1], axis: [0, 1]};
const PARAM = {day: {min: 1, max: 365, default: 1, step: 1, unit: ''},
    latitude: {min: -90, max: 90, default: 35.7, step: 0.1, unit: '°'},
    longitude: {min: -180, max: 180, default: 139.7, step: 0.1, unit: '°'}};
const params = orrery.PARAMS.map((id) => Object.assign({id: id, title: id}, PARAM[id] || {min: 0,
    max: Math.max(...CHOICES[id]), default: CHOICES[id][0], step: 1, unit: '',
    choices: CHOICES[id].map((v) => ({value: v, title: String(v)})), local: id === 'follow'}));

/** The orrery of the showcase activities 13, 14 and 16 (cm 1280, 1281, 1283), opening on 21 June at Tokyo's pin. */
const ITEM = {id: 'room-orrery', kind: 'exhibit', name: 'Orrery', opens_with: {sim: {day: 172}},
    exhibit: {title: 'Sun, Earth and Moon', builtin: true, sim: {module: 'orrery', available: true, params: params},
        readouts: ['daylight', 'noonheight', 'distance'].map((id) => ({id: id, title: id, source: 'sim', output: id,
            unit: {daylight: 'h', noonheight: '°', distance: 'million km'}[id]}))}};

test('the list view offers a simulation exhibit\'s readouts, and the orrery\'s three read tasks are theirs', () => {
    assert.equal(typeof listview.listSim, 'function', 'the list view shows a simulation\'s readouts');
    const sim = listview.listSim(ITEM);
    assert.ok(sim, 'the orrery has a part in the list');
    // The three tasks' targets (survey of cm 1280, 1281, 1283: read-daylight, read-noon, read-distance).
    assert.deepEqual(sim.events, ['room-orrery-readout-daylight', 'room-orrery-readout-noonheight',
        'room-orrery-readout-distance']);
    assert.deepEqual(sim.controls.map((c) => c.id), ['day', 'latitude', 'longitude'], 'the day and the pin, as numbers');
    assert.equal(sim.values[orrery.PARAMS.indexOf('day')], 172, 'the teacher\'s opening day');
});

test('the orrery\'s readouts without the 3D room: Tokyo on 21 June, as the 3D panel shows them', async() => {
    assert.equal(typeof orrery.reader, 'function', 'the orrery can be read without the 3D room');
    const r = orrery.reader({strings: {}});
    await r.ready;
    const sim = listview.listSim(ITEM);
    const out = r.outputs([], sim.values);
    // The 3D panel's values on cm 1281 (probe 2026-12-15 19:40): 21 June, 14.4 h, 77.7°, 152 million km.
    assert.equal(out.daylight, 14.4);
    assert.equal(out.noonheight, 77.7);
    assert.equal(Math.round(out.distance), 152);
    assert.match(out.date, /June 21|21 June/);
});

test('a setting changed in the list moves the readouts: the pin at Sydney in June has a short day', async() => {
    assert.equal(typeof orrery.reader, 'function', 'the orrery can be read without the 3D room');
    assert.equal(typeof listview.listSim, 'function', 'the list view shows a simulation\'s readouts');
    const r = orrery.reader({strings: {}});
    const sim = listview.listSim(ITEM);
    const values = sim.values.slice();
    values[orrery.PARAMS.indexOf('latitude')] = -33.9;
    values[orrery.PARAMS.indexOf('longitude')] = 151.2;
    const out = r.outputs([], values);
    assert.ok(out.daylight < 10.5, `Sydney's June day: ${out.daylight} h`);
});

/**
 * A stand-in for the list's readouts and its block: closest() finds the block and the room's scene, querySelector(All)
 * the readout cells and the setting inputs.
 *
 * @param {Object[]} readouts The item's readouts.
 * @returns {Object} {list, cells}
 */
const fakeList = (readouts) => {
    const cells = readouts.map((r) => ({dataset: {output: r.output}, textContent: ''}));
    const block = {querySelectorAll: () => []};
    const scene = {dataset: {scene: 'main'}};
    const list = {
        dataset: {item: ITEM.id, pending: '1'},
        isConnected: true,
        closest: (sel) => ({'[data-region="vrroom-list-sim"]': block, '[data-scene]': scene}[sel] || null),
        querySelector: (sel) => cells.find((c) => sel.includes(`"${c.dataset.output}"`)) || null,
        querySelectorAll: (sel) => (sel.startsWith('dd') ? cells : []),
    };
    return {list, cells};
};

test('a simulation\'s readouts are not read once the list view is closed while they load', async() => {
    // Review of list-sim (2026-12-15, dev-docs review-list-sim-2026-12-15.md finding 1): closing the list while the
    // module's strings loaded still recorded the readouts as read, after the session's 'terminated'.
    let release = null;
    const ready = new Promise((resolve) => {
        release = resolve;
    });
    const module = {reader: () => ({ready: ready, outputs: () => ({daylight: 14.4, noonheight: 77.7, distance: 152})})};
    const {list} = fakeList(ITEM.exhibit.readouts);
    let running = true;
    const reads = [];
    listview.wireSim(list, {item: ITEM, timezone: 'Asia/Tokyo', live: () => running,
        read: (block, scene) => reads.push(scene), load: (name, done) => done(module)});
    running = false;
    list.isConnected = false;
    release();
    await ready;
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.deepEqual(reads, [], 'no readout is read after the list view stopped');
});

test('a readout cell is found whatever its output id holds, and only a value is shown in it', async() => {
    // Review findings 2 and 3: an output id with a quote broke the cell's selector, and an output named 'tips' (the
    // module's hints, an object) showed "[object Object]".
    const item = JSON.parse(JSON.stringify(ITEM));
    item.exhibit.readouts = [{id: 'q', title: 'q', source: 'sim', output: 'a"b', unit: ''},
        {id: 't', title: 't', source: 'sim', output: 'tips', unit: ''},
        {id: 'd', title: 'd', source: 'sim', output: 'daylight', unit: 'h'}];
    const ready = Promise.resolve();
    const module = {reader: () => ({ready: ready, outputs: () => ({'a"b': 3, tips: {daylight: 'x'}, daylight: 14.4})})};
    const {list, cells} = fakeList(item.exhibit.readouts);
    // The browser's selector parser: a quote inside the attribute value must be escaped.
    list.querySelector = (sel) => {
        const m = /^dd\[data-output="((?:[^"\\]|\\.)*)"\]$/.exec(sel);
        if (!m) {
            throw new SyntaxError(`not a valid selector: ${sel}`);
        }
        return cells.find((c) => c.dataset.output === m[1].replace(/\\(.)/g, '$1')) || null;
    };
    globalThis.CSS = globalThis.CSS || {escape: (s) => String(s).replace(/["\\\]]/g, '\\$&')};
    listview.wireSim(list, {item: item, timezone: '', live: () => true, read: () => null,
        load: (name, done) => done(module)});
    await ready;
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.deepEqual(cells.map((c) => c.textContent), ['3', '', '14.4 h']);
});

/** The mixer as the server describes it (vrroomsim_numbers\\machine), with a goal and a job of the fair. */
const machineItem = async(name, goals, words = {}) => {
    const machine = await import(`../../sim/numbers/amd/src/machines/${name}.js`);
    return {id: 'm', kind: 'exhibit', name: name, goals: goals, exhibit: {title: name, builtin: 'numbers', variant: name,
        sim: {module: 'numbers', variant: name, available: true, params: machine.PARAMS.map((p) => Object.assign({id: p.id,
            title: p.id, min: p.min, max: p.max, step: p.step, default: p.start, unit: ''}, words[p.id] || {}))},
        readouts: machine.OUTPUTS.map((id) => ({id: id, title: id, source: 'sim', output: id, unit: ''}))}};
};

test('a machine for numbers can be worked in the list, and its goals are reached there', async() => {
    const numbers = await import('../../sim/numbers/amd/src/sim.js');
    const item = await machineItem('juice', [{id: 'g1', when: [{of: 'red', is: 2}, {of: 'yellow', is: 3}], asked: 'otto-Job'},
        {id: 'g2', when: [{of: 'all', is: 10}], set: {size: 1}, hint: {text: 'Two rows?', after: 20}}]);
    const before = globalThis.window;
    globalThis.window = Object.assign(Object.create(before || null), {require: (names, done, fail) =>
        import(`../../sim/numbers/amd/src/${names[0].replace('vrroomsim_numbers/', '')}.js`).then(done, fail)});
    try {
        const sim = listview.listSim(item);
        const {list, cells} = fakeList(item.exhibit.readouts);
        const inputs = sim.controls.map((c) => ({dataset: {index: String(c.index)}, value: String(c.value),
            addEventListener(type, handler) {
                this.change = handler;
            }}));
        const input = (id) => inputs[sim.controls.findIndex((c) => c.id === id)];
        const said = [];
        const block = {hidden: true, appendChild: () => null, querySelectorAll: (sel) => (sel.includes('simparam') ? inputs : [])};
        const closest = list.closest;
        list.closest = (sel) => ({'[data-region="vrroom-list-sim"]': block, '[hidden]': block.hidden ? block : null}[sel]
            || (sel === '[hidden]' ? null : closest(sel)));
        const events = [];
        let tick = null;
        let now = 0;
        listview.wireSim(list, {item: item, timezone: '', live: () => true, read: () => null, load: (name, done) => done(numbers),
            recorded: (id) => events.includes(id), record: (id) => events.push(id) > 0, hint: (text) => said.push(text),
            often: (step) => {
                tick = step;
            }});
        await new Promise((resolve) => setTimeout(resolve, 50));
        const set = (id, value) => {
            input(id).value = String(value);
            input(id).change();
        };
        const wait = (seconds) => {
            for (let t = 0; t < seconds; t += 0.25) {
                now += 250;
                tick(now);
            }
        };
        assert.equal(cells.find((c) => c.dataset.output === 'red').textContent, '1', 'its readouts are shown');
        assert.equal(typeof tick, 'function', 'its goals are followed');
        set('red', 2);
        set('yellow', 3);
        wait(3);
        assert.deepEqual(events, [], 'the card is closed, and nobody has given the job');
        block.hidden = false;
        events.push('otto-Job');
        wait(3);
        assert.deepEqual(events, ['otto-Job', 'm-goal-g1']);
        wait(30);
        assert.deepEqual(said, ['Two rows?']);
        set('size', 2);
        wait(2);
        assert.deepEqual(events.slice(1), ['m-goal-g1', 'm-goal-g2']);
        assert.equal(cells.find((c) => c.dataset.output === 'all').textContent, '10');
    } finally {
        globalThis.window = before;
    }
});

test('settings that have names are chosen by name, and hundredths are written as decimals', async() => {
    const pizza = listview.listSim(await machineItem('pizza', [], {cut: {names: ['2', '3', '4', '6', '8', '12']}}));
    const cut = pizza.controls.find((c) => c.id === 'cut');
    assert.deepEqual(cut.options.map((o) => o.label), ['2', '3', '4', '6', '8', '12']);
    assert.deepEqual(cut.options.filter((o) => o.selected).map((o) => o.value), [cut.value]);
    const hundredths = {scale: 0.01, decimals: 2};
    const coins = listview.listSim(await machineItem('coins', [], {amount: hundredths}));
    const amount = coins.controls.find((c) => c.id === 'amount');
    assert.deepEqual([amount.min, amount.max, amount.step], ['0.00', '10.00', '0.01']);
    assert.equal(amount.options, undefined);
});

/**
 * Work a machine for numbers in the list by its fields.
 *
 * @param {string} name The machine.
 * @param {Function} work Given {type(id, number) → what its field then says, said: what was announced, [title, value] each}
 * @param {Object} [more] {item (what its item has besides), how (what the list gives besides)}
 */
const workedInList = async(name, work, more = {}) => {
    const numbers = await import('../../sim/numbers/amd/src/sim.js');
    const item = Object.assign(await machineItem(name, []), more.item);
    const before = globalThis.window;
    globalThis.window = Object.assign(Object.create(before || null), {require: (names, done, fail) =>
        import(`../../sim/numbers/amd/src/${names[0].replace('vrroomsim_numbers/', '')}.js`).then(done, fail)});
    try {
        const sim = listview.listSim(item);
        const {list} = fakeList(item.exhibit.readouts);
        const inputs = sim.controls.map((c) => ({dataset: {index: String(c.index)}, value: String(c.value),
            addEventListener(type, handler) {
                this.change = handler;
            }}));
        const block = {querySelectorAll: (sel) => (sel.includes('simparam') ? inputs : [])};
        const {closest} = list;
        list.closest = (sel) => (sel === '[data-region="vrroom-list-sim"]' ? block : closest(sel));
        const said = [];
        listview.wireSim(list, Object.assign({item: item, timezone: '', live: () => true, read: () => null,
            load: (names, done) => done(numbers), say: (title, value) => said.push([title, value])}, more.how));
        await new Promise((resolve) => setTimeout(resolve, 50));
        work({said, type: (id, number) => {
            const input = inputs[sim.controls.findIndex((c) => c.id === id)];
            input.value = String(number);
            input.change();
            return Math.round(Number(input.value) * 1000) / 1000;
        }});
    } finally {
        globalThis.window = before;
    }
};

test('a number typed for the ribbon rests where its handles rest: after a whole piece, at its end, at a line of the blind', () =>
    workedInList('ribbons', ({type}) => {
        assert.equal(type('part', 1), 1);
        // The quarter wheel on three wholes: halfway it goes on to the end; the field's arrow keys go on by an eighth.
        assert.equal(type('roll', 2.875), 3);
        assert.equal(type('roll', 2.875), 2.75);
        assert.equal(type('roll', 2.875), 3);
        assert.equal(type('roll', 1.3), 1.25);
        // The wheel of a half on 1 3/4: its last place is the ribbon's end.
        assert.equal(type('length', 1.75), 1.75);
        assert.equal(type('size', 2), 2);
        assert.equal(type('roll', 1.7), 1.75);
        assert.equal(type('across', 0.3), 0.333);
        assert.equal(type('up', 0.52), 0.5);
        assert.equal(type('length', 2.6), 2.5);
    }));

test('a slice of the pizza typed in the list is one that some cut can meet', () => workedInList('pizza', ({type}) => {
    assert.equal(type('first', 0.3), 0.333);
    // Half a slice of the finest cut.
    assert.equal(type('second', 0.0417), 0.083);
    assert.equal(type('second', 0.6), 0.583);
    assert.equal(type('second', 0.5), 0.5);
}));

test('a number that was not taken as it was typed is said, with the one that was', () => workedInList('ribbons', ({type, said}) => {
    type('part', 1);
    type('roll', 1.5);
    assert.deepEqual(said, [], 'taken as it is: the field says it');
    type('roll', 2.875);
    type('length', 9);
    type('across', 0.3);
    assert.deepEqual(said, [['roll', '3'], ['length', '3'], ['across', '0.333']]);
}));

test('a crank whose task is locked says one thing when a number is typed: why it is held, not the number it went back to', async() => {
    let locked = true;
    const refused = [];
    await workedInList('crank', ({type, said}) => {
        assert.equal(type('turns', 2), 0, 'it springs back');
        assert.deepEqual([refused, said], [['m-goal-runs'], []]);
        // Free: taken as it is typed, there is nothing to say; out of range, the number that was taken.
        locked = false;
        assert.equal(type('turns', 2), 2);
        assert.deepEqual([refused.length, said], [1, []]);
        assert.equal(type('turns', 7), 3);
        assert.deepEqual([refused.length, said], [1, [['turns', '3']]]);
    }, {item: {goals: [{id: 'runs', when: [{of: 'turns', is: 3}]}], drives: [{object: 'wheel'}]},
        how: {recorded: () => false, locked: () => locked, refused: (id) => refused.push(id)}});
});
