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
 * The exhibit panel's layout (shell.mustache, arranged by exhibit.js arrangePanel): with a simulation, play and the
 * time stay above the part that scrolls, and the simulation's controls and its readouts scroll inside it, so nothing
 * runs off the bottom of a panel that cannot scroll.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/exhibitpanel.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {arrangePanel} from '../../runtime/builtin/amd/src/exhibit.js';

/**
 * A minimal element tree with the DOM calls arrangePanel uses (before, prepend, after, nextElementSibling, contains).
 */
class Node {
    constructor(region) {
        this.region = region;
        this.children = [];
        this.parent = null;
    }
    remove() {
        if (this.parent) {
            this.parent.children.splice(this.parent.children.indexOf(this), 1);
            this.parent = null;
        }
    }
    insertAt(node, index) {
        node.remove();
        node.parent = this;
        this.children.splice(index, 0, node);
    }
    before(node) {
        this.parent.insertAt(node, this.parent.children.indexOf(this));
    }
    after(node) {
        this.parent.insertAt(node, this.parent.children.indexOf(this) + 1);
    }
    prepend(node) {
        this.insertAt(node, 0);
    }
    append(node) {
        this.insertAt(node, this.children.length);
    }
    get nextElementSibling() {
        return this.parent ? this.parent.children[this.parent.children.indexOf(this) + 1] || null : null;
    }
    get previousElementSibling() {
        return this.parent ? this.parent.children[this.parent.children.indexOf(this) - 1] || null : null;
    }
    get firstElementChild() {
        return this.children[0] || null;
    }
    contains(node) {
        for (let n = node; n; n = n.parent) {
            if (n === this) {
                return true;
            }
        }
        return false;
    }
}

/**
 * The panel as the template builds it: each data-region="vrroom-exhibit-…" at its place in shell.mustache, the body's
 * own regions inside the body (read from the template, so the test follows it).
 *
 * @returns {{panel: Node, q: Function}}
 */
const panelFromTemplate = () => {
    const html = readFileSync(new URL('../../runtime/builtin/templates/shell.mustache', import.meta.url), 'utf8');
    const start = html.indexOf('data-region="vrroom-exhibit"');
    const part = html.slice(start, html.indexOf('data-region="vrroom-exhibit-follow"', start));
    const panel = new Node('panel');
    const regions = {};
    let into = panel;
    for (const m of part.matchAll(/data-region="vrroom-exhibit-([a-z]+)"/g)) {
        const node = new Node(m[1]);
        regions[m[1]] = node;
        // Only the top-level pieces of the panel and of its body matter here.
        if (['title', 'following', 'card', 'insidebox', 'readouts', 'body'].includes(m[1])) {
            panel.append(node);
        } else if (['time', 'sim', 'layers', 'cut', 'xray', 'explodebox', 'partsbox'].includes(m[1])) {
            into.append(node);
        }
        if (m[1] === 'body') {
            into = node;
        }
    }
    return {panel, q: (name) => regions[name] || null};
};

test('With a simulation, play stays above what scrolls; its controls and readouts scroll in the body', () => {
    const {q} = panelFromTemplate();
    arrangePanel(q);
    arrangePanel(q); // Showing a second exhibit arranges it again: the same.
    const body = q('body');
    assert.ok(body.contains(q('sim')), 'the simulation controls scroll with the body');
    assert.ok(body.contains(q('readouts')), 'the readouts scroll with the body (else they run off the panel)');
    assert.ok(!body.contains(q('time')), 'play and the time stay in view, outside what scrolls');
    assert.equal(q('time').nextElementSibling, body, 'play and the time just above the body');
    assert.equal(body.firstElementChild, q('sim'), 'the simulation controls first in the body');
    assert.equal(q('sim').nextElementSibling, q('readouts'), 'then its readouts');
});

test('bug: the mark for "more above" may stand first in the body: the controls are not moved again at every change (the slider in '
        + 'hand lost the keyboard after each press)', () => {
    const {q} = panelFromTemplate();
    arrangePanel(q);
    const body = q('body');
    const mark = new Node('mark');
    mark.className = 'vrroom-scrollcue vrroom-scrollcue-above d-none';
    body.prepend(mark);
    let moves = 0;
    const insertAt = Node.prototype.insertAt;
    Node.prototype.insertAt = function(node, index) {
        moves++;
        return insertAt.call(this, node, index);
    };
    arrangePanel(q);
    arrangePanel(q);
    Node.prototype.insertAt = insertAt;
    assert.equal(moves, 0);
    assert.ok(body.firstElementChild === mark);
});

test('The moments of a phenomenon, many and with long names, scroll with the rest, first of all; another exhibit has them by play', () => {
    const {q} = panelFromTemplate();
    const [body, markers, time] = [q('body'), q('markers'), q('time')];
    for (let i = 0; i < 2; i++) {
        arrangePanel(q, true);
        assert.equal(body.firstElementChild, markers);
        assert.equal(markers.nextElementSibling, q('sim'));
        assert.equal(q('sim').nextElementSibling, q('readouts'));
    }
    arrangePanel(q);
    assert.ok(time.contains(markers));
    assert.equal(body.firstElementChild, q('sim'));
});

// The panel's look for every simulation (exhibitpanel.js): sections, icons, the speed slider.
const {ICONS, SECTIONS, keyboardScroll, panelSections, speedChange, speedLabel, speedMarks, speedStep, speedSteps,
    tipPlace} =
    await import('../../runtime/builtin/amd/src/exhibitpanel.js');
const {clockAt} = await import('../../runtime/builtin/amd/src/exhibit.js');

test('The panel draws every icon and section a module may name (registry.php ICONS, SECTIONS)', () => {
    const php = readFileSync(new URL('../../classes/local/sim/registry.php', import.meta.url), 'utf8');
    const list = (name) => [...php.match(new RegExp(`const ${name} = \\[([^\\]]*)\\]`))[1].matchAll(/'([a-z]+)'/g)]
        .map((m) => m[1]);
    assert.deepEqual(list('ICONS').sort(), Object.keys(ICONS).sort());
    assert.deepEqual(list('SECTIONS'), SECTIONS);
});

test('A module with sections gets them in the panel\'s order, More last; one without gets its old panel', () => {
    // The orrery's (sim.php): its order for the panel kept within each section.
    const orrery = [{id: 'day', order: 7, section: 'time'}, {id: 'view', order: 1, section: 'time'},
        {id: 'moon', order: 5, section: 'show'}, {id: 'latitude', order: 8, section: 'place'},
        {id: 'heat', order: 0, section: 'show'}, {id: 'longitude', order: 9, section: 'place'},
        {id: 'follow', order: 3, section: 'view'}, {id: 'extra', order: 10}];
    const actions = [{id: 'now', place: 'time'}, {id: 'nexteclipse', place: 'sim', section: 'time'}, {id: 'odd', place: 'sim'}];
    const sections = panelSections(orrery, actions);
    assert.deepEqual(sections.map((s) => s.id), ['time', 'view', 'show', 'place', 'more']);
    assert.deepEqual(sections.map((s) => s.params.map(({p}) => p.id)),
        [['view', 'day'], ['follow'], ['heat', 'moon'], ['latitude', 'longitude'], ['extra']]);
    assert.deepEqual(sections.map((s) => s.actions.map((a) => a.id)), [['nexteclipse'], [], [], [], ['odd']]);
    // The particles module (sim/particles: no sections): one group with no heading, in the record's order, as before.
    const gas = panelSections([{id: 'particles'}, {id: 'temperature'}, {id: 'volume'}], []);
    assert.deepEqual(gas.map((s) => s.id), ['']);
    assert.deepEqual(gas[0].params.map(({p, i}) => `${i}:${p.id}`), ['0:particles', '1:temperature', '2:volume']);
});

test('The speed slider: Stopped among the speeds and marked, the same state as Pause, the moment kept', () => {
    const both = [-4, -2, -1, -0.5, -0.25, 0.25, 0.5, 1, 2, 4];
    const steps = speedSteps(both);
    assert.deepEqual(steps, [-4, -2, -1, -0.5, -0.25, 0, 0.25, 0.5, 1, 2, 4]);
    assert.deepEqual(speedSteps([0.25, 0.5, 1, 2, 4]), [0, 0.25, 0.5, 1, 2, 4]);
    assert.deepEqual(speedMarks(steps), [{at: 0.5, text: '■'}, {at: 0.8, text: '1×'}]);
    assert.equal(speedLabel(-2, true), '◀ 2×');
    assert.equal(speedLabel(0.25, true), '▶ ¼×');
    assert.equal(speedLabel(0.5, false), '½×');
    assert.equal(speedLabel(0, true, 'Stopped'), 'Stopped');
    // Pause shows Stopped; Play (rate back to the last moving speed) shows that speed again.
    assert.equal(steps[speedStep(steps, 0, -2)], 0);
    assert.equal(steps[speedStep(steps, -2, -2)], -2);
    // The slider: Stopped pauses and keeps the last moving speed for Play; any other step plays at its speed.
    assert.deepEqual(speedChange(steps, 5, -2), {rate: 0, speed: -2});
    assert.deepEqual(speedChange(steps, 9, -2), {rate: 2, speed: 2});
    assert.deepEqual(speedChange(steps, 1, 1), {rate: -2, speed: -2});
    // ... and so Play after the slider stopped it goes on at -2 (exhibit.js: rate = speed).
    const paused = speedChange(steps, 5, -2);
    assert.equal(steps[speedStep(steps, paused.speed, paused.speed)], -2);
    // The words a screen reader hears.
    const lang = readFileSync(new URL('../../runtime/builtin/lang/en/vrroomruntime_builtin.php', import.meta.url), 'utf8');
    assert.match(lang, /\$string\['exhibitspeedbackwards'\] = '\{\$a\} times, backwards';/);
    assert.match(lang, /\$string\['exhibitspeedstopped'\] = 'Stopped';/);
    // A new speed starts from the moment shown (exhibit.js change(): phase = clockAt(old), t0 = now); at Stopped the
    // moment holds exactly.
    const now = 1e6;
    const old = {phase: 100, t0: now - 20000, rate: 1};
    const stopped = {phase: clockAt(old, 3600, now), t0: now, rate: 0};
    assert.equal(clockAt(stopped, 3600, now), 120);
    assert.equal(clockAt(stopped, 3600, now + 60000), 120);
    const back = {phase: clockAt(stopped, 3600, now + 60000), t0: now + 60000, rate: -2};
    assert.equal(clockAt(back, 3600, now + 61000), 118);
});

test('The template: speed is a slider over the steps, and the toolbar has the controls\' button by the settings', () => {
    const html = readFileSync(new URL('../../runtime/builtin/templates/shell.mustache', import.meta.url), 'utf8');
    assert.match(html, /<input type="range" class="vrroom-exhibit-speed"[^>]*data-region="vrroom-exhibit-speed"/);
    assert.doesNotMatch(html, /<select data-region="vrroom-exhibit-speed"/);
    const settings = html.indexOf('data-action="vrroom-settings-toggle"');
    const button = html.indexOf('data-action="vrroom-exhibit-reopen"');
    const fullscreen = html.indexOf('data-action="vrroom-fullscreen"');
    assert.ok(settings < button && button < fullscreen, 'between the settings and full screen');
    assert.match(html.slice(button - 200, button + 200), /aria-expanded="false" aria-controls="vrroom-exhibit-body-\{\{cmid\}\}"/);
});

test('A tooltip goes beside the panel, level with its control; on a phone clear of its row', () => {
    const overlaps = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    const tip = {width: 220, height: 40};
    const box = (at) => ({left: at.left, top: at.top, right: at.left + tip.width, bottom: at.top + tip.height});
    const desk = {width: 1440, height: 900};
    // The panel at the left (exhibit's place): the tooltip right of it, covering nothing in it.
    const panel = {left: 12, top: 72, right: 396, bottom: 828};
    const row = {left: 25, top: 765, right: 383, bottom: 800};
    const button = {left: 117, top: 765, right: 206, bottom: 800};
    const at = tipPlace(row, button, tip, panel, desk);
    assert.ok(at.beside);
    assert.equal(at.left, 396 + 8);
    assert.equal(at.top, 782.5 - 20);
    assert.ok(!overlaps(box(at), panel), 'clear of the whole panel, so of every control in it');
    // Near the window's foot: kept inside it.
    const low = tipPlace(row, {left: 117, top: 880, right: 206, bottom: 898}, tip, panel, desk);
    assert.equal(low.top, 900 - 40 - 4);
    // A panel at the right: left of it.
    const right = tipPlace(row, button, tip, {left: 1040, top: 72, right: 1424, bottom: 828}, desk);
    assert.equal(right.left, 1040 - 8 - 220);
    // A phone (no room either side): above its row, inside the panel, else below it at the panel's top edge.
    const phone = {width: 360, height: 740};
    const small = {left: 20, top: 214, right: 340, bottom: 625};
    const mid = tipPlace({left: 33, top: 500, right: 327, bottom: 536}, {left: 100, top: 500, right: 160, bottom: 536}, tip,
        small, phone);
    assert.ok(!mid.beside);
    assert.equal(mid.top, 500 - 8 - 40);
    assert.ok(!overlaps(box(mid), {left: 33, top: 500, right: 327, bottom: 536}));
    const top = tipPlace({left: 33, top: 230, right: 327, bottom: 266}, {left: 100, top: 230, right: 160, bottom: 266}, tip,
        small, phone);
    assert.equal(top.top, 266 + 8);
});

test('The panel\'s scrolling body is reachable from the keyboard, named by the panel\'s title, with a focus ring', () => {
    // WCAG 2.1.1: a scrolling region with no focusable control in view cannot be scrolled from the keyboard otherwise.
    const attrs = {};
    const body = {tabIndex: -1, setAttribute: (k, v) => {
        attrs[k] = v;
    }, removeAttribute: (k) => {
        delete attrs[k];
    }};
    keyboardScroll(body, 'The Sun, the Earth and the Moon');
    assert.equal(body.tabIndex, 0);
    assert.equal(attrs.role, 'region');
    assert.equal(attrs['aria-label'], 'The Sun, the Earth and the Moon');
    keyboardScroll(body, '');
    assert.equal(attrs['aria-label'], undefined);
    keyboardScroll(null, 'x');
    const css = readFileSync(new URL('../../runtime/builtin/styles.css', import.meta.url), 'utf8');
    assert.match(css, /\.vrroom-exhibit-body:focus-visible \{\s*outline: 3px solid var\(--vrroom-glass-focus\);/);
    // In a panel that is the page's accent (styles.css :root), not the glass's amber, which cannot be seen on white.
    const panels = css.match(/\n\.vrroom-progress,\n[^{]*\.vrroom-exhibit,[^{]*\{([^}]*)\}/)[1];
    assert.match(panels, /--vrroom-glass-focus: var\(--vrroom-page-accent\);/);
    // WCAG 1.4.11: 3:1 for a focus ring. The colours a site without Moodle's or the plugin's gives; those two see to theirs.
    const root = css.match(/\n:root \{([^}]*)\}/)[1];
    const plain = (name) => root.match(new RegExp('--vrroom-page-' + name + ':[^;]*(#[0-9a-f]{3,6})\\)+;'))[1];
    const light = (hex) => {
        const full = hex.length === 4 ? hex.replace(/[0-9a-f]/g, '$&$&') : hex;
        const [r, g, b] = [1, 3, 5].map((i) => parseInt(full.slice(i, i + 2), 16) / 255)
            .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const [ring, panel] = [light(plain('accent')), light(plain('bg'))];
    const ratio = (Math.max(ring, panel) + 0.05) / (Math.min(ring, panel) + 0.05);
    assert.ok(ratio >= 3, 'the ring on the panel: ' + ratio.toFixed(2) + ':1');
});

test('bug: a long About text scrolls inside the panel, which has no height of its own a percentage could go by', () => {
    const css = readFileSync(new URL('../../runtime/builtin/styles.css', import.meta.url), 'utf8');
    const rule = (name) => css.match(new RegExp('\\n\\.' + name + ' \\{([^}]*)\\}'))[1];
    for (const name of ['vrroom-exhibit-about', 'vrroom-exhibit-card']) {
        assert.doesNotMatch(rule(name), /max-height: [\d.]+%/, name);
        assert.match(rule(name), /flex: 0 1 auto;/, name + ' gives way');
        assert.match(rule(name), /min-height: 0;/, name);
        assert.match(rule(name), /overflow-y: auto;/, name);
    }
    assert.match(css, /\.vrroom-exhibit-about:focus-visible[^{]*\{\s*outline: 3px solid var\(--vrroom-glass-focus\);/);
});
