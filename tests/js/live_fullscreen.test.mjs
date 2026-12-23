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
 * In fullscreen before joining, the live room panel no longer takes the bottom of the screen: it is folded away
 * behind a "Join the live room" HUD button that opens it (what joining shares, then Join), and once joined both go.
 * The browser check is dev-docs live-fullscreen-trial/fullscreen-join.py.
 *
 * Run from the repository root:
 * node --import ./tests/js/support/amd-names.mjs --test tests/js/live_fullscreen.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read = (path) => readFileSync(new URL('../../runtime/builtin/' + path, import.meta.url), 'utf8');

test('bug: in fullscreen before joining, the live room panel is folded away until opened', () => {
    const css = read('styles.css');
    assert.match(css, /\.vrroom-viewport\.vrroom-fullscreen\.vrroom-live-folded:not\(\.vrroom-live-joined\) > \.vrroom-liveroom:not\(\.vrroom-liveroom-open\) \{\s*display: none;/,
        'the panel is hidden in fullscreen until its button opens it');
    assert.match(css, /\.vrroom-viewport\.vrroom-fullscreen\.vrroom-live-joined > \.vrroom-liveroom \{\s*display: none;/,
        'once joined, it stays hidden (the HUD has the live controls)');
});

test('a "Join the live room" HUD button opens the panel, only in fullscreen before joining', () => {
    const shell = read('templates/shell.mustache');
    const button = shell.match(/<button[^>]*data-action="vrroom-hud-livejoin"[^>]*>/);
    assert.ok(button, 'the button is in the HUD');
    assert.match(button[0], /aria-expanded="false"/);
    assert.match(button[0], /aria-controls="vrroom-liveroom-\{\{cmid\}\}"/);
    assert.match(shell, /<section[^>]*id="vrroom-liveroom-\{\{cmid\}\}"[^>]*data-region="vrroom-liveroom"/);
    const css = read('styles.css');
    assert.match(css, /\n\.vrroom-gbtn\.vrroom-hud-livejoin \{\s*display: none;/, 'hidden by default');
    assert.match(css, /\.vrroom-viewport\.vrroom-fullscreen\.vrroom-live-folded:not\(\.vrroom-live-joined\) \.vrroom-gbtn\.vrroom-hud-livejoin \{\s*display: inline-flex;/,
        'shown in fullscreen, in a live room, before joining');
    const js = read('amd/src/stagebar.js');
    assert.match(js, /liveroom\.classList\.toggle\('vrroom-liveroom-open', open\)/, 'the button opens and closes it');
    assert.match(js, /viewport\.classList\.toggle\('vrroom-live-folded', fold\)/,
        'folded only in a live room, set by the script (no :has(), so an older browser shows the panel as before)');
    assert.match(js, /!liveroom\.classList\.contains\('d-none'\)\s*&& !viewport\.classList\.contains\('vrroom-live-joined'\)/,
        'folded: the live panel shown and not joined');
    assert.match(js, /liveplace = null;\s*syncLiveFold\(\);/, 'leaving fullscreen unfolds it and takes the button away');
});

test('bug: the HUD join button is not in the page unless the script puts it there (Behat: "should not exist")', () => {
    // A hidden button still exists: live_room_notice.feature found "Join the live room" in an activity without live
    // mode and in list view. The markup waits in a <template> (not part of the page) for stagebar.js.
    const shell = read('templates/shell.mustache');
    const outside = shell.replace(/<template\b[\s\S]*?<\/template>/g, '');
    assert.doesNotMatch(outside, /vrroom-hud-livejoin/, 'no join button in the page as rendered');
    assert.match(shell, /<template data-region="vrroom-hud-livejoin-template">\s*<button[^>]*data-action="vrroom-hud-livejoin"/);
    const js = read('amd/src/stagebar.js');
    assert.match(js, /livejoin\.remove\(\)/, 'the script takes it out again (joined, or out of fullscreen)');
    assert.match(js, /new MutationObserver/, 'it follows joining and leaving');
});

test('bug: leaving fullscreen with rooms still to join brings a room\'s Join into view, above the sticky footer', () => {
    // A touch phone (390 x 844, 2026-12-15 15:00): out of fullscreen the panel came back with the first room's Join
    // at (253,775)-(296,806), under Moodle's sticky footer, so a tap there hit the footer. Scrolling it into view
    // ("nearest": no further than needed) lets its scroll-margin-bottom (styles.css) keep it above the footer.
    const js = read('amd/src/stagebar.js');
    const leave = js.slice(js.indexOf('} else if (!inside && liveplace) {'));
    const branch = leave.slice(0, leave.indexOf('\n        }\n    };'));
    assert.match(branch, /querySelector\('\[data-action="vrroom-live-joinroom"\]'\)/, 'it finds a room\'s Join');
    assert.match(branch, /!viewport\.classList\.contains\('vrroom-live-joined'\)/, 'only before joining');
    assert.match(branch, /!liveroom\.classList\.contains\('d-none'\)/, 'only with the panel shown');
    assert.match(branch, /\.scrollIntoView\(\{block: 'nearest'\}\)/, 'scrolled no further than needed');
});

test('bug: on a low screen the opened live room panel is one low bar, so notices beside a bubble stay in view', () => {
    const css = read('styles.css');
    const low = css.match(/@media \(max-height: 26rem\) \{\s*\.vrroom-viewport\.vrroom-fullscreen > \.vrroom-liveroom\.vrroom-liveroom-open \{([^}]*)\}/);
    assert.ok(low, 'a rule of its own for a phone held sideways');
    assert.match(low[1], /display: flex;/, 'what joining shares and the rooms stand side by side');
    // The second notice beside a bubble ends 303 px from the top, the bar 374 px (measured on 844 x 390).
    const most = low[1].match(/max-height: ([\d.]+)rem;/);
    assert.ok(most && Number(most[1]) * 16 <= 70, 'and it is no higher than the notices leave');
    // Its space below it in the page (mb-3) wins over m-0: it goes in fullscreen, or a dark strip shows under the bar (16 px).
    assert.match(read('amd/src/stagebar.js'), /liveroom\.classList\.remove\(LIVE_PAGE_CLASS\)/);
    // A height the script writes on the panel itself would win over it (seen on the site, 2026-12-24: 99 px).
    assert.doesNotMatch(read('amd/src/stagebar.js'), /liveroom\.style\.maxHeight = [^'\s]/);
    assert.match(css, /\n\.vrroom-viewport\.vrroom-fullscreen > \.vrroom-liveroom \{[^}]*max-height: 12rem;/, 'on a higher screen as before');
    assert.ok(low.index > css.indexOf('.vrroom-viewport.vrroom-fullscreen > .vrroom-liveroom {'), 'after the rule it changes');
});
