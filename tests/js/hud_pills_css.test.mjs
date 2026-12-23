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
 * The HUD's status pills row (styles.css): a flex row whose items keep their own height. With the roles panel open
 * beside it, a meter pill stretched to the panel's height (a big empty dark oval, showcase 2026-12-15, cm 1324).
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('the pills row does not stretch its items to the tallest one', () => {
    const css = readFileSync(new URL('../../runtime/builtin/styles.css', import.meta.url), 'utf8');
    const rule = css.match(/\n\.vrroom-hud-pills \{([^}]*)\}/);
    assert.ok(rule, 'the .vrroom-hud-pills rule');
    assert.match(rule[1], /align-items:\s*flex-start;/);
});

test('a meter only shows: a tap on it reaches the room (it lay over the middle of a phone held sideways, 2026-12-23)', () => {
    const css = readFileSync(new URL('../../runtime/builtin/styles.css', import.meta.url), 'utf8');
    // Of the rules for a pill in the row, the one that counts for a meter (.vrroom-meter): the last of the most exact ones.
    const rules = [...css.matchAll(/\n(\.vrroom-hud-pills > (\*|\.vrroom-meter)) \{([^}]*pointer-events:\s*(\w+);[^}]*)\}/g)]
        .map((m) => ({exact: m[2] !== '*', value: m[4]}));
    const counts = rules.filter((r) => r.exact).pop() || rules.pop();
    assert.equal(counts.value, 'none');
});

/** The stylesheet's phone block that places the notices. */
const phoneBlock = () => {
    const css = readFileSync(new URL('../../runtime/builtin/styles.css', import.meta.url), 'utf8');
    return css.split(/\n@media /).map((block) => block.split(/\n\}/)[0])
        .find((block) => /^\(max-width: 575\.98px\)/.test(block) && block.includes('.vrroom-notices {'));
};

test('on a phone the notices have no foot of their own beside a bubble either: their height says how much stands there', () => {
    const rule = phoneBlock().match(/\.vrroom-stage\.vrroom-notices-left \.vrroom-notices,\s*\.vrroom-stage\.vrroom-notices-right \.vrroom-notices \{([^}]*)\}/);
    assert.ok(rule, 'as exact as the rule that sets it');
    assert.match(rule[1], /bottom:\s*auto;/);
});

test('on a phone a hint is not hidden under the open panel of the machine it is about', () => {
    const rule = phoneBlock().match(/\.vrroom-stage:has\(\.vrroom-exhibit:not\(\.d-none\)\) \.vrroom-notices \{([^}]*)\}/);
    assert.ok(rule);
    assert.ok(Number(rule[1].match(/z-index:\s*(\d+)/)[1]) > 6, 'over the panel');
});
