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
 * Tests of the number machines' list for the server (sim/numbers/machines.json): the same parameters and outputs as the machines have.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/numbers_machines.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {VARIANTS} from '../../sim/numbers/amd/src/sim.js';

const list = JSON.parse(readFileSync(new URL('../../sim/numbers/machines.json', import.meta.url), 'utf8'));

test('The server\'s list and the machines have the same parameters, limits, steps, starts and outputs', async() => {
    assert.deepEqual(Object.keys(list).sort(), Array.from(VARIANTS).sort());
    for (const name of VARIANTS) {
        const machine = await import(`../../sim/numbers/amd/src/machines/${name}.js`);
        const told = list[name];
        assert.deepEqual(told.outputs, machine.OUTPUTS, name);
        assert.deepEqual(told.params.map((p) => p.id), machine.PARAMS.map((p) => p.id), name);
        machine.PARAMS.forEach((p, i) => {
            const t = told.params[i];
            [['min', p.min], ['max', p.max], ['step', p.step], ['default', p.start]].forEach(([key, value]) =>
                assert.ok(Math.abs(t[key] - value) < 1e-5, `${name} ${p.id} ${key}: ${t[key]}, not ${value}`));
            assert.equal(t.scale || 1, p.scale || 1, `${name} ${p.id}`);
            if (t.names) {
                assert.equal(t.names.length, Math.round((p.max - p.min) / p.step) + 1, `${name} ${p.id}: a name for each step`);
            }
        });
    }
});
