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
 * Things too heavy for one (physics.needs, DESIGN-shared-state §7.1): what a pick-up does alone, in a live room, as the
 * first or a helper, and for a student who can do group tasks alone.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {needsOf, pickUp} from '../../runtime/builtin/amd/src/heavy.js';

test('needsOf reads physics.needs 2 to 4, else 1', () => {
    assert.equal(needsOf({physics: {needs: 2}}), 2);
    assert.equal(needsOf({physics: {needs: 4}}), 4);
    assert.equal(needsOf({physics: {needs: 5}}), 1);
    assert.equal(needsOf({physics: {needs: 2.5}}), 1);
    assert.equal(needsOf({physics: {}}), 1);
    assert.equal(needsOf(undefined), 1);
});

test('a pick-up of a heavy thing: alone no, unless allowed; in a live room the first takes it, a near second helps', () => {
    const heavy = {needs: 2, live: false, groupalone: false, holder: '', distance: 1};
    assert.equal(pickUp({...heavy, needs: 1}), 'take');
    assert.equal(pickUp(heavy), 'alone');
    assert.equal(pickUp({...heavy, groupalone: true}), 'take');
    assert.equal(pickUp({...heavy, live: true}), 'take');
    assert.equal(pickUp({...heavy, live: true, holder: 'me'}), 'take');
    assert.equal(pickUp({...heavy, live: true, holder: 'p2'}), 'help');
    assert.equal(pickUp({...heavy, live: true, holder: 'p2', distance: 6}), 'far');
});
