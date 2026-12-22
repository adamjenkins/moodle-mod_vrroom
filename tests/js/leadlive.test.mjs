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
 * Tests of "Lead the way" in a live room (vrroomruntime_builtin/characters, live/worldsync): three browsers, each with its
 * own characters and world sync, the messages through the codec, and the room's own paths (controls.js, nav.js). Whoever's
 * browser drives, everyone sees the same walk, and only the one who asked is led.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/leadlive.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

const noop = () => undefined;
globalThis.window = globalThis;
window.addEventListener = window.addEventListener || noop;
window.removeEventListener = window.removeEventListener || noop;
let made = [];
const element = (tag = 'div') => {
    const classes = new Set();
    const one = {tag: tag, className: '', style: {}, dataset: {}, textContent: '', kids: [], on: {},
        classList: {add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c),
            toggle: (c, on) => (on ? classes.add(c) : classes.delete(c))},
        setAttribute: noop, prepend: noop, remove: noop, focus: noop, removeEventListener: noop, setPointerCapture: noop,
        contains: () => false, append: (...all) => one.kids.push(...all), appendChild: (kid) => one.kids.push(kid),
        replaceChildren: (...all) => {
            one.kids = all;
        },
        insertBefore: (kid) => one.kids.push(kid),
        addEventListener: (type, act) => {
            one.on[type] = act;
        },
        querySelectorAll: (what) => one.kids.filter((kid) => kid.tag === what),
        querySelector: (what) => one.querySelectorAll(what)[0] || null, offsetWidth: 100, offsetHeight: 50,
        getBoundingClientRect: () => ({left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600})};
    made.push(one);
    return one;
};
globalThis.document = globalThis.document || {addEventListener: noop, removeEventListener: noop, hidden: false};
document.createElement = element;
globalThis.vrroomTestStrings = {personfollow: 'Follow {$a}'};

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const {attach} = await import('../../runtime/builtin/amd/src/controls.js');
const {createCharacters, ASK_FOR} = await import('../../runtime/builtin/amd/src/characters.js');
const {createWorldSync, JOIN_WAIT} = await import('../../runtime/builtin/amd/src/live/worldsync.js');
const {encode, decode} = await import('../../runtime/builtin/amd/src/live/codec.js');
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const POST = [8, 0, 0];
const SCENE = {id: 'yard', interactables: [], zones: [{id: 'other', name: 'The bench', center: [15, 1, 4], size: [1, 2, 1]},
    {id: 'cafe', name: 'The café', center: [-12, 1.2, -6], size: [2, 2.4, 3]}],
characters: [{id: 'doorman', name: 'Doorman', place: {position: POST, yaw: 20}, leads: true, dialogue: {start: 'a', lines: {
    a: {text: 'Yes?', replies: [{text: 'The café?', next: 'go'}, {text: 'The bench?', next: 'bench'}, {text: 'And coffee?', next: 'both'}]},
    bench: {text: 'This way.', gesture: 'point', point: 'other', lead: true, replies: []},
    both: {text: 'This way. Do you like coffee?', gesture: 'point', point: 'cafe', lead: true, replies: [{text: 'Yes', end: 'Coffee'}]},
    go: {text: 'This way.', gesture: 'point', point: 'cafe', lead: true, replies: []}}}}]};
const off = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);

/**
 * The yard: a wall across it, open at one end, the doorman on one side and the café on the other. ann asks; bob and cat are
 * there.
 *
 * @param {Object} [o] {driver, walks (ann goes along), old (browsers that know no lead), step (s, a frame), hidden (a place only
 *     this browser's visitor may not be told of), ruled (the doorman stands behind a house rule, which only these have met)}
 * @returns {Promise<Object>}
 */
const yard = async(o = {}) => {
    const {driver = 'bob', step = 1 / 20} = o;
    const wall = new THREE.Mesh(new THREE.BoxGeometry(0.3, 3, 9), new THREE.MeshBasicMaterial());
    wall.position.set(0, 1.5, -3.5);
    wall.updateMatrixWorld(true);
    let posts = () => [];
    const controls = attach(new THREE.PerspectiveCamera(70, 4 / 3, 0.05, 500), element('canvas'), {obstacles: () => [wall],
        walkmesh: () => null, isRoom: () => true, eyeHeight: 1.6, posts: () => posts(), bounds: {min: [-20, 0, -8], max: [20, 4, 8]}});
    controls.teleport([18, 0, 6], 0);
    const r = {driver: driver, walks: o.walks !== false, here: new Set(['ann', 'bob', 'cat']), pages: {}, seen: [],
        feet: {ann: [8, 0, 1.6], bob: [14, 0, 5], cat: [6, 0, 5]}};
    let now = 1e6;
    const realnow = Date.now;
    Date.now = () => now;
    const names = Object.keys(r.feet);
    const inbox = new Map(names.map((name) => [name, []]));
    names.forEach((me) => {
        made = [];
        const others = () => names.filter((name) => name !== me && r.here.has(name));
        const page = {did: [], follows: 0, until: 0, actors: null};
        const avatar = {group: new THREE.Group(), setPose: noop, update: noop, setTalking: noop, lookAt: noop, dispose: noop,
            stopPointing: () => {
                page.until = 0;
            },
            isPointing: () => now < page.until,
            gesture: (name, options) => {
                page.did.push(name + (options && options.target ? ' ' + Math.round(options.target[0]) : ''));
                page.until = name === 'point' && options.target ? now + 5680 : 0;
            }};
        page.c = createCharacters(THREE, {camera: new THREE.PerspectiveCamera(), canvas: element('canvas'), stage: element(),
            position: () => r.feet[me], announce: noop, record: noop, isXr: () => false, onPosts: noop,
            findPath: (from, to) => controls.findPathBetween(from, to), canStand: (p) => controls.canStand(p), canLead: () => true,
            loadModel: () => Promise.resolve({createAvatar: () => avatar}), shared: () => true, drives: () => r.driver === me,
            where: (peer) => (others().includes(peer) ? r.feet[peer] : null),
            everyone: () => others().map((id) => ({id: id, feet: r.feet[id]})),
            people: () => [r.feet[me]].concat(others().map((id) => r.feet[id])),
            ruleHolds: () => !(o.ruled || []).includes(me),
            guidance: () => ({scenes: [], graph: {}, done: () => false, gone: (id) => me === o.hidden && id === 'cafe'}),
            publish: (list) => {
                page.actors = list;
            },
            follow: () => {
                page.follows++;
            },
            filming: () => r.films === me,
            onTalk: (id, on) => page.sync.talk(id, on), onGesture: (id, word) => page.sync.gesture(id, word),
            askLead: (id, place) => page.sync.askLead(id, place)});
        page.replies = made.find((one) => one.className === 'vrroom-npc-replies');
        const live = {isJoined: () => true, sharesWorld: () => true, selfId: () => me, selfKind: () => 'attempt', joinedAt: () => 0,
            peerIdsIn: others, unlinkedPeerIdsIn: () => [], peersIn: () => others().length, peerKind: () => 'attempt',
            setNotReady: noop, worldDriver: () => r.driver,
            sendWorld: (m) => others().forEach((to) => inbox.get(to).push([me, decode('state', encode('state', m))]))};
        page.sync = createWorldSync({physics: null, characters: page.c, live: () => live, sceneid: () => 'yard', now: () => now,
            whereIs: (peer) => r.feet[peer]});
        if ((o.old || []).includes(me)) {
            page.c.lead = undefined;
        }
        page.c.setRoom(new THREE.Group(), o.ruled ? {...SCENE, houserules: [{id: 'security', zone: 'airside'}],
            zones: SCENE.zones.concat({id: 'airside', name: 'Airside', center: [8, 1.2, 0], size: [6, 2.4, 6]})} : SCENE);
        r.pages[me] = page;
    });
    posts = () => r.pages[r.driver].c.posts();
    for (let i = 0; i < 400 && !controls.findPathBetween([14, 0, 3], [-8, 0, 3]); i++) {
        await pause(5);
    }
    r.at = (me) => r.pages[me].c.state()[0];
    r.run = async(seconds, each = noop) => {
        for (let i = 0; i < seconds / step; i++) {
            now += step * 1000;
            names.filter((me) => r.here.has(me)).forEach((me) => {
                const page = r.pages[me];
                inbox.get(me).splice(0).forEach(([from, m]) => page.sync.receive(from, m));
                if (me !== r.driver) {
                    page.c.applyRemote(r.pages[r.driver].actors);
                }
                // As the viewer's frame has them (updatePhysics() before the characters).
                page.sync.update();
                page.c.update(step, now);
            });
            const guide = r.at(r.driver);
            if (r.walks && guide.lead && guide.lead.step !== 'home' && off(guide.at, r.feet.ann) > 2) {
                // ann comes along behind, at a walk.
                const d = off(guide.at, r.feet.ann);
                r.feet.ann = r.feet.ann.map((v, axis) => v + (guide.at[axis] - v) * Math.min(1, 1.8 * step / d));
            }
            each();
            if (i % 10 === 0) {
                await pause(0);
            }
        }
    };
    r.ask = () => {
        r.pages.ann.c.activate();
        r.pages.ann.replies.kids[0].on.click();
    };
    r.end = () => {
        Date.now = realnow;
    };
    await r.run((JOIN_WAIT + 1000) / 1000);
    return r;
};

['ann', 'bob'].forEach((driver) => test(`ann is led to the café and everyone sees the same walk (${driver}'s browser drives)`,
    async() => {
        const r = await yard({driver: driver});
        r.ask();
        assert.deepEqual(r.pages.ann.replies.kids.map((b) => b.textContent), ['1. Follow Doorman'], 'offered at once');
        assert.equal(r.pages.ann.c.leadsMe('doorman'), true, 'and following him may start');
        let apart = 0;
        let nearest = Infinity;
        await r.run(45, () => {
            ['ann', 'bob', 'cat'].forEach((me) => {
                apart = Math.max(apart, off(r.at(me).at, r.at(driver).at));
            });
            nearest = Math.min(nearest, off(r.at('cat').at, [-12, 0, -6]));
            assert.equal(r.pages.cat.c.leadsMe('doorman') || (driver !== 'bob' && r.pages.bob.c.leadsMe('doorman')), false);
        });
        assert.ok(nearest < 4, `cat saw him at the café: ${nearest} m`);
        assert.ok(apart < 0.8, `the same place for all: ${apart} m apart`);
        ['ann', 'bob', 'cat'].forEach((me) => assert.deepEqual(r.pages[me].did, ['beckon', 'point -12'],
            `${me} saw him set off and point it out, once each`));
        await r.run(40);
        ['ann', 'bob', 'cat'].forEach((me) => assert.ok(off(r.at(me).at, POST) < 0.1, `${me} sees him home: ${r.at(me).at}`));
        assert.equal(r.pages.ann.c.leadsMe('doorman'), false);
        r.end();
    }));

test('he waits for one who stops, and all see him beckon; when they leave the live room he goes home', async() => {
    const r = await yard({walks: false});
    r.ask();
    await r.run(9);
    assert.equal(r.at('bob').lead.step, 'wait');
    ['ann', 'bob', 'cat'].forEach((me) => assert.deepEqual(r.pages[me].did, ['beckon', 'beckon'], me));
    r.here.delete('ann');
    await r.run(30);
    ['bob', 'cat'].forEach((me) => assert.ok(off(r.at(me).at, POST) < 0.1, me));
    r.end();
});

test('while he leads ann nobody else has him: bob waits, and cannot send him elsewhere', async() => {
    const r = await yard({driver: 'cat'});
    r.ask();
    await r.run(2);
    const guide = r.at('cat').at;
    r.feet.bob = [guide[0], 0, guide[2] + 1.5];
    r.pages.bob.c.activate();
    r.pages.bob.sync.askLead('doorman', 0);
    await r.run(1);
    assert.deepEqual(r.at('cat').lead.who, 'ann');
    assert.equal(r.at('cat').lead.place, 'cafe');
    let nearest = Infinity;
    await r.run(35, () => {
        nearest = Math.min(nearest, off(r.at('cat').at, [-12, 0, -6]));
    });
    assert.ok(nearest < 4, `he went on with ann: ${nearest} m from the café`);
    r.end();
});

test('another browser takes over the driving on the way: he goes on to the café with ann', async() => {
    const r = await yard();
    r.ask();
    await r.run(6);
    const before = r.at('cat').at;
    assert.ok(off(before, POST) > 2, 'on the way');
    r.driver = 'cat';
    let jump = 0;
    let last = before;
    await r.run(35, () => {
        jump = Math.max(jump, off(r.at('cat').at, last));
        last = r.at('cat').at;
    });
    assert.ok(jump < 0.4, `he does not jump: ${jump}`);
    ['ann', 'bob', 'cat'].forEach((me) => assert.equal(r.pages[me].did.filter((name) => name === 'point -12').length, 1,
        `${me}: ${r.pages[me].did}`));
    await r.run(45);
    ['ann', 'bob', 'cat'].forEach((me) => assert.ok(off(r.at(me).at, POST) < 0.1, me));
    r.end();
});

test('a driver whose own tasks hide the place walks ann there all the same: what she may be told is hers', async() => {
    const r = await yard({hidden: 'bob'});
    r.ask();
    await r.run(3);
    assert.equal(r.at('bob').lead.place, 'cafe');
    r.end();
});

test('nobody answers (an older browser drives): after a moment he points, and Follow is not left standing', async() => {
    const r = await yard({old: ['bob']});
    r.ask();
    await r.run(ASK_FOR / 1000 + 0.5);
    assert.deepEqual(r.pages.ann.did, ['beckon', 'point -12']);
    assert.deepEqual(r.pages.ann.replies.kids, []);
    assert.equal(r.pages.ann.c.leadsMe('doorman'), false);
    assert.ok(off(r.at('ann').at, POST) < 0.01, 'and stays at his post');
    r.end();
});

test('she asks for another place on the way: he goes there instead, whoever drives', async() => {
    const r = await yard();
    r.ask();
    await r.run(5);
    r.walks = false;
    const at = r.at('bob').at;
    r.feet.ann = [at[0], 0, at[2] + 1.2];
    r.pages.ann.c.close();
    r.pages.ann.c.activate();
    await r.run(3);
    assert.ok(off(r.at('bob').at, at) < 1.6, `he stands while she talks to him: ${off(r.at('bob').at, at)} m on`);
    r.pages.ann.replies.kids[1].on.click();
    r.walks = true;
    let bench = Infinity;
    await r.run(40, () => {
        bench = Math.min(bench, off(r.at('cat').at, [15, 0, 4]));
    });
    assert.ok(bench < 3.5, `at the bench: ${bench} m`);
    r.end();
});

test('a line that leads and has replies of its own: he waits for her answer, then goes', async() => {
    const r = await yard();
    r.pages.ann.c.activate();
    r.pages.ann.replies.kids[2].on.click();
    await r.run(6);
    assert.ok(off(r.at('bob').at, POST) < 0.5, 'still with her');
    r.pages.ann.replies.kids[0].on.click();
    await r.run(6);
    assert.ok(off(r.at('bob').at, POST) > 2, 'and off');
    r.end();
});

test('whoever stops him on his way home has him for as long as they talk', async() => {
    const r = await yard();
    r.ask();
    await r.run(6);
    r.here.delete('ann');
    await r.run(1.5);
    const at = r.at('bob').at;
    r.feet.cat = [at[0], 0, at[2] + 1.4];
    r.pages.cat.c.activate();
    await r.run(1);
    const stood = r.at('bob').at;
    await r.run(8);
    assert.ok(off(r.at('bob').at, stood) < 0.05, 'he stands with cat');
    r.pages.cat.c.close();
    await r.run(30);
    ['bob', 'cat'].forEach((me) => assert.ok(off(r.at(me).at, POST) < 0.1, `${me}: home`));
    r.end();
});

test('a film in the browser that drives is that visitor\'s own: ann\'s walk goes on', async() => {
    const r = await yard();
    r.ask();
    await r.run(5);
    r.films = 'bob';
    await r.run(2);
    // One that uses him, too: he waits where he is, for the others.
    const at = r.at('cat').at;
    r.pages.bob.c.script('doorman', [0, 0, 7], 0);
    await r.run(3);
    assert.ok(off(r.at('cat').at, at) < 0.6, `cat sees him wait: ${off(r.at('cat').at, at)} m`);
    r.pages.bob.c.release('doorman');
    r.films = '';
    let nearest = Infinity;
    await r.run(35, () => {
        nearest = Math.min(nearest, off(r.at('cat').at, [-12, 0, -6]));
    });
    assert.ok(nearest < 4, `on to the café: ${nearest} m`);
    r.end();
});

test('a second without anyone driving (a teacher takes over): he waits where he is, and she is led all the time', async() => {
    const r = await yard();
    r.ask();
    await r.run(6);
    const at = r.at('cat').at;
    // Bob has stopped, cat has not begun: the poses that come say nothing of him.
    r.driver = 'nobody';
    r.pages.nobody = {c: {posts: () => r.pages.cat.c.posts(), state: () => r.pages.cat.c.state()}, actors: null};
    let led = true;
    await r.run(1.2, () => {
        led = led && r.pages.ann.c.leadsMe('doorman');
    });
    r.driver = 'cat';
    let jump = 0;
    let last = r.at('ann').at;
    assert.ok(off(last, at) < 1, `no jump home: ${off(last, at)} m`);
    await r.run(4, () => {
        led = led && r.pages.ann.c.leadsMe('doorman');
        jump = Math.max(jump, off(r.at('ann').at, last));
        last = r.at('ann').at;
    });
    assert.ok(led, 'following him never stopped');
    assert.ok(jump < 0.6, `ann sees no jump: ${jump} m`);
    assert.equal(r.at('cat').lead.place, 'cafe');
    r.end();
});

test('a bystander\'s own talk does not move his arm while he shows ann the café', async() => {
    const r = await yard();
    r.ask();
    for (let i = 0; i < 80 && !(r.at('bob').lead && r.at('bob').lead.step === 'show'); i++) {
        await r.run(0.5);
    }
    const at = r.at('bob').at;
    r.feet.bob = [at[0] + 1, 0, at[2] + 1];
    r.pages.bob.c.activate();
    await r.run(2);
    assert.equal(r.at('bob').lead.step, 'show', 'he goes on pointing');
    r.pages.bob.c.close();
    await r.run(1);
    assert.equal(r.at('bob').lead.step, 'show');
    r.end();
});

test('a slow browser drives: he walks as fast for the one he leads as in a quick one', async() => {
    const took = [];
    for (const step of [1 / 20, 1 / 3]) {
        const r = await yard({step: step});
        r.ask();
        let seconds = 0;
        while (seconds < 60 && !(r.at('bob').lead && r.at('bob').lead.step === 'show')) {
            await r.run(1);
            seconds++;
        }
        took.push(seconds);
        r.end();
    }
    assert.ok(took[1] <= took[0] * 1.5, `${took} s`);
});

test('on his way home there is nobody to keep pace with: a slow browser walks him there as fast, and a stalled one no jump', async() => {
    const took = [];
    for (const step of [1 / 20, 1 / 3]) {
        // The one led is this browser's own visitor, whose steps are short in a slow one (controls.js).
        const r = await yard({driver: 'ann', step: step, walks: false});
        r.ask();
        await r.run(7);
        r.feet.ann = [18, 0, -7];
        let seconds = 0;
        let jump = 0;
        let last = null;
        while (seconds < 120 && r.at('ann').lead) {
            await r.run(1, () => {
                const {at, lead} = r.at('ann');
                if (lead && lead.step === 'home') {
                    jump = last ? Math.max(jump, off(at, last)) : 0;
                    last = at;
                }
            });
            seconds += last ? 1 : 0;
        }
        took.push(seconds);
        assert.ok(jump < 0.6, `${jump} m in a frame`);
        assert.ok(off(r.at('ann').at, POST) < 0.1, 'home');
        r.end();
    }
    assert.ok(took[1] <= took[0] * 1.5 + 1, `${took} s`);
});

['ann', 'bob'].forEach((driver) => test(`a guide behind a house rule leads ann, who has met it, for all to see (${driver} drives)`, async() => {
    const r = await yard({driver: driver, ruled: ['ann']});
    r.ask();
    await r.run(6);
    ['ann', 'bob', 'cat'].forEach((me) => {
        assert.ok(off(r.at(me).at, POST) > 3, `${me} sees him go: ${r.at(me).at}`);
        assert.ok(off(r.at(me).at, r.at(driver).at) < 0.8, me);
    });
    // Another browser, whose visitor has not met it either, walks him on.
    r.driver = 'cat';
    await r.run(35);
    assert.ok(off(r.feet.ann, [-12, 0, -6]) < 6, `ann is at the café: ${r.feet.ann}`);
    r.end();
}));

test('a guide behind a house rule leads nobody who has not met it, whoever drives and has', async() => {
    const r = await yard({ruled: ['bob']});
    r.ask();
    await r.run(6);
    ['ann', 'bob', 'cat'].forEach((me) => assert.ok(off(r.at(me).at, POST) < 0.1, `${me}: ${r.at(me).at}`));
    r.end();
});

test('bug: ann\'s own browser walked him, and another takes over: he goes on, and does not wait for ever for her talk', async() => {
    const r = await yard({driver: 'ann'});
    r.ask();
    await r.run(6);
    r.driver = 'cat';
    await r.run(35);
    assert.ok(off(r.feet.ann, [-12, 0, -6]) < 6, `ann is at the café: ${r.feet.ann}`);
    r.end();
});
