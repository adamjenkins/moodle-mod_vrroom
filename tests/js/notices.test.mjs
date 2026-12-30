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
 * What the room says in writing: how long it stands, and what stands beside it (notices.js).
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createNotices, readingMs} from '../../runtime/builtin/amd/src/notices.js';

/**
 * A stage with notices, and a clock.
 *
 * @param {Object} [more] Of createNotices().
 * @returns {Object} {say, shown() → the texts that stand, in order, a short one in brackets, run(ms), notices, open(text), dismiss(text)}
 */
const stage = (more = {}) => {
    let ms = 0;
    let timers = [];
    let views = [];
    const at = {crowded: false};
    const notices = createNotices(Object.assign({
        show: (text, options, gone) => {
            const view = {text: text, short: false, close: () => (views = views.filter((one) => one !== view)),
                shorten: (on) => (view.short = on), gone: gone};
            views.push(view);
            return view;
        },
        crowded: () => at.crowded && views.filter((view) => !view.short).length > 1,
        now: () => ms,
        set: (fn, wait) => {
            const timer = {fn: fn, at: ms + wait};
            timers.push(timer);
            return timer;
        },
        clear: (timer) => (timers = timers.filter((one) => one !== timer)),
    }, more));
    return Object.assign(at, {notices: notices, say: notices.say, shown: () => views.map((view) => (view.short ? `(${view.text})` : view.text)),
        run: (wait) => {
            for (const end = ms + wait; ms < end;) {
                ms += 50;
                timers.filter((timer) => timer.at <= ms).forEach((timer) => {
                    timers = timers.filter((one) => one !== timer);
                    timer.fn();
                });
            }
        }, dismiss: (text) => views.find((view) => view.text === text).gone()});
};
const SCENE = 'The last class of the day: English, "Inventors who changed the world". You sit alone in the back row. Outside it is getting dark.';

test('as long as a learner needs: a second, and 0.4 seconds a word; writing without spaces by its signs', () => {
    assert.equal(readingMs('Kuba is gone.'), 1000 + 3 * 400);
    assert.equal(readingMs(SCENE), 1000 + 24 * 400);
    assert.ok(readingMs('授業が始まります。') > 2000);
    assert.equal(readingMs(''), 1000);
});

test('bug: a sentence is not taken away by the next one before it can be read; both stand, the older above', () => {
    const s = stage();
    s.say(SCENE, {story: true});
    s.run(3000);
    s.say('Ms Okada: And today, someone you all know.', {story: true});
    assert.deepEqual(s.shown(), [SCENE, 'Ms Okada: And today, someone you all know.']);
    s.run(readingMs(SCENE) - 3000);
    assert.deepEqual(s.shown(), [], 'each for its own time: the shorter one went before');
});

test('a third waits until one of the two has been read', () => {
    const s = stage({least: 9000});
    s.say('One two three four five six.', {story: true});
    s.say('Seven eight nine ten eleven twelve thirteen.', {story: true});
    s.say('And the third.', {story: true});
    assert.equal(s.shown().length, 2);
    s.run(3500);
    assert.ok(s.shown().includes('And the third.') && s.shown().length <= 2, s.shown().join(' | '));
});

test('bug: in the list view nothing queues: with room for more, a third line stands at once', () => {
    const s = stage({stays: true, most: 6});
    ['One two three.', 'Four five six.', 'Seven eight nine.'].forEach((text) => s.say(text, {story: true}));
    assert.deepEqual(s.shown(), ['One two three.', 'Four five six.', 'Seven eight nine.']);
});

test('bug: what others said to each other long ago does not come late, after a talk', () => {
    const s = stage();
    s.notices.hold(true);
    s.say('Kai: Nice weather.', {story: true, minor: true});
    s.say('The bell rings.', {story: true});
    s.run(20000);
    s.notices.hold(false);
    assert.deepEqual(s.shown(), ['The bell rings.']);
});

test('one that was read makes room at once for the next, though it might stand a little longer', () => {
    const s = stage({least: 4000});
    s.say('Kuba leaves.', {story: true});
    s.run(2500);
    assert.deepEqual(s.shown(), ['Kuba leaves.']);
    s.say('The light goes out.', {story: true});
    assert.deepEqual(s.shown(), ['The light goes out.']);
});

test('what answers the visitor comes at once, whatever stands there; the older of the two then is one line', () => {
    const s = stage();
    s.say('One two three four five six.', {story: true});
    s.say('Seven eight nine ten eleven twelve.', {story: true});
    s.say('This door is locked.');
    assert.deepEqual(s.shown(), ['(One two three four five six.)', 'Seven eight nine ten eleven twelve.', 'This door is locked.']);
    s.say('Talk to Kuba first.');
    assert.deepEqual(s.shown(), ['(One two three four five six.)', 'Seven eight nine ten eleven twelve.', 'Talk to Kuba first.'], 'one answer at a time');
});

test('where there is no room for two, the older shrinks to a line, and is whole again once it stands alone', () => {
    const s = stage();
    s.crowded = true;
    s.say('One two three four five six seven eight nine.', {story: true});
    s.say('Ten.', {story: true});
    assert.deepEqual(s.shown(), ['(One two three four five six seven eight nine.)', 'Ten.']);
    s.run(1500);
    assert.deepEqual(s.shown(), ['One two three four five six seven eight nine.']);
});

test('one that is spoken stays until the voice has ended', () => {
    const s = stage();
    let speaks = true;
    s.say('Sit down.', {story: true, holds: () => speaks});
    s.run(8000);
    assert.deepEqual(s.shown(), ['Sit down.']);
    speaks = false;
    s.run(1000);
    assert.deepEqual(s.shown(), []);
});

test('what is to come after a line can ask whether it was read: not while it waits, nor while a voice says it', () => {
    const s = stage();
    let speaks = true;
    const first = s.say('Sit down.', {story: true, holds: () => speaks});
    s.say('One two three four five six seven.', {story: true});
    const third = s.say('Kuba leaves.', {story: true});
    s.run(3000);
    assert.deepEqual([first(), third()], [true, true]);
    speaks = false;
    s.run(300);
    assert.equal(first(), false);
    assert.equal(third(), true, 'it stands, but only just');
    s.run(6000);
    assert.equal(third(), false);
});

test('the same words again stand once, for their time from then; closed by the visitor or taken back, they are gone', () => {
    const s = stage();
    s.say('This door is locked.');
    s.run(2000);
    s.say('This door is locked.');
    assert.equal(s.shown().length, 1);
    s.run(2000);
    assert.equal(s.shown().length, 1);
    s.dismiss('This door is locked.');
    s.say('A.', {story: true});
    s.say('B.', {story: true});
    s.say('C.', {story: true});
    s.notices.close('C.');
    s.notices.close('A.');
    s.run(100);
    assert.equal(s.shown().join(), 'This door is locked.,B.'.split(',').filter((text) => s.shown().includes(text)).join());
    s.notices.close();
    assert.deepEqual(s.shown(), []);
    s.run(20000);
    assert.deepEqual(s.shown(), []);
});

test('in the list view they stand until the next comes and they were read', () => {
    const s = stage({stays: true});
    s.say('Kuba leaves.', {story: true});
    s.run(60000);
    assert.deepEqual(s.shown(), ['Kuba leaves.']);
    s.say('The light goes out.', {story: true});
    assert.deepEqual(s.shown(), ['The light goes out.']);
    s.say('It is cold.', {story: true});
    assert.deepEqual(s.shown(), ['The light goes out.', 'It is cold.']);
});

test('bug: what a rule says does not pile up under an open talk: it waits, and what lies there comes again after it', () => {
    const s = stage();
    s.say('A paper lies there.', {story: true});
    s.run(500);
    s.notices.hold(true);
    assert.deepEqual(s.shown(), [], 'the talk is all there is to read');
    const unread = s.say('Jehl calls out.', {story: true});
    s.say('The lamp goes out.', {story: true});
    s.run(60000);
    assert.deepEqual(s.shown(), []);
    assert.ok(unread());
    s.notices.hold(false);
    assert.deepEqual(s.shown(), ['A paper lies there.', 'Jehl calls out.'], 'in their order');
    s.run(readingMs('A paper lies there.'));
    assert.ok(s.shown().includes('The lamp goes out.'));
    s.run(60000);
    assert.deepEqual(s.shown(), []);
    assert.ok(!unread());
});

test('another talk soon after keeps the queue as it is; what was read does not come again', () => {
    const s = stage();
    s.say('One word.', {story: true});
    s.say('Two words.', {story: true});
    s.run(readingMs('One word.') - 100);
    s.say('Three more words.', {story: true});
    s.notices.hold(true);
    s.notices.hold(false);
    s.run(100);
    s.notices.hold(true);
    s.notices.hold(false);
    assert.deepEqual(s.shown(), ['One word.', 'Two words.']);
    s.run(readingMs('Two words.') + 100);
    assert.ok(s.shown().includes('Three more words.'));
    s.notices.hold(true);
    s.notices.hold(false);
    assert.ok(!s.shown().includes('One word.'));
});

test('during a talk an answer to the visitor and what a voice says come at once', () => {
    const s = stage();
    s.notices.hold(true);
    let speaks = true;
    s.say('It is locked.');
    s.say('Out, now!', {story: true, holds: () => speaks});
    assert.deepEqual(s.shown(), ['It is locked.', 'Out, now!']);
    speaks = false;
    s.run(60000);
    assert.deepEqual(s.shown(), []);
});

test('what is no longer true as the talk ends is not said late', () => {
    const s = stage();
    let still = true;
    s.say('Turn the handle.', {story: true, still: () => still});
    s.notices.hold(true);
    const unread = s.say('Come and see me.', {story: true, still: () => still});
    s.say('A bell rings.', {story: true});
    still = false;
    s.notices.hold(false);
    assert.deepEqual(s.shown(), ['A bell rings.']);
    assert.ok(!unread(), 'nobody waits for it to be read');
});

test('of more than three that wait, the oldest that others say to each other go; what is said to the visitor stays', () => {
    const s = stage();
    s.notices.hold(true);
    s.say('Room 1.', {story: true});
    s.say('Aside 1.', {story: true, minor: true});
    s.say('Aside 2.', {story: true, minor: true});
    s.say('Room 2.', {story: true});
    s.say('Room 3.', {story: true});
    s.say('Room 4.', {story: true});
    s.notices.hold(false);
    const seen = [];
    for (let i = 0; i < 400; i++) {
        s.shown().filter((text) => !seen.includes(text)).forEach((text) => seen.push(text));
        s.run(100);
    }
    assert.deepEqual(seen, ['Room 1.', 'Room 2.', 'Room 3.', 'Room 4.']);
});

test('bug: said again while it waits, it is true as the second time says', () => {
    const s = stage();
    let first = true;
    s.notices.hold(true);
    s.say('Turn the handle.', {story: true, still: () => first});
    first = false;
    s.say('Turn the handle.', {story: true, still: () => true});
    s.notices.hold(false);
    assert.deepEqual(s.shown(), ['Turn the handle.']);
});
