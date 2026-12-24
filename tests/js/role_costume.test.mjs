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
 * A room role's costume (owner, 2026-12-22: "if your role is to be the security guard, then suddenly you're wearing
 * the security guard's outfit ... when you take on a role ... maybe your clothes change"): graph.roles[i].costume, a
 * costume id of the avatar wardrobe.
 * - the appearance worn: one's own design with the outfit replaced (avatarmodel-lazy dressedAppearance());
 * - the roles as the page holds them carry it (session rolesOf(), roleCostumes()); graph.js checks it as the PHP does;
 * - the room editor's role card sets it (editor_mechanics-lazy setRoleField(), roleCostumeOptions());
 * - in a live room the others wear their role's costume by the role their live state names (rl), a late joiner's too,
 *   and their own clothes again without it (avatars-lazy setRoleCostumes());
 * - the own avatar (follow view, See yourself) wears the taken role's costume (selfview setCostume()).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/role_costume.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

const noop = () => undefined;

/** A stand-in 2D context: every call does nothing, measureText gives a width, gradients take colour stops. */
const context = () => new Proxy({}, {
    get: (target, key) => {
        if (key in target) {
            return target[key];
        }
        if (key === 'measureText') {
            return () => ({width: 10});
        }
        if (key === 'createRadialGradient' || key === 'createLinearGradient' || key === 'createPattern') {
            return () => ({addColorStop: noop});
        }
        return noop;
    },
    set: (target, key, value) => {
        target[key] = value;
        return true;
    },
});

globalThis.window = globalThis;
window.addEventListener = window.addEventListener || noop;
window.removeEventListener = window.removeEventListener || noop;
globalThis.document = {
    addEventListener: noop,
    removeEventListener: noop,
    hidden: false,
    createElement: () => {
        const canvas = {width: 0, height: 0, style: {}};
        canvas.getContext = () => context();
        return canvas;
    },
};

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const {dressedAppearance, createAvatar, DEFAULT_APPEARANCE} =
    await import('../../runtime/builtin/amd/src/live/avatarmodel-lazy.js');
const {createAvatarLayer} = await import('../../runtime/builtin/amd/src/live/avatars-lazy.js');
const {createSelfView} = await import('../../runtime/builtin/amd/src/selfview.js');
const {rolesOf, roleCostumes} = await import('../../runtime/builtin/amd/src/session.js');
const {validate} = await import('../../runtime/builtin/amd/src/graph.js');
const {setRoleField, roleCostumeOptions} = await import('../../amd/src/editor_mechanics-lazy.js');
const {COSTUMES} = await import('../../amd/src/editor_characters-lazy.js');

/** A visitor's own design: long auburn hair, a skin tone, glasses, a summer outfit. */
const ANA = Object.freeze({schema: 'vrroom-avatar/1', body: 'slim', head: 'oval', skin: 'tone3', hair: 'long',
    haircolor: 'auburn', glasses: true, color: 'teal', accent: 'white', outfit: 'summer', face: 'drawn'});

test('the appearance worn in a role\'s costume: one\'s own design, only the outfit changed', () => {
    const own = dressedAppearance(ANA, '');
    const dressed = dressedAppearance(ANA, 'security');
    assert.equal(own.outfit, 'summer');
    assert.equal(dressed.outfit, 'security');
    // Everything else is theirs.
    Object.keys(own).filter((key) => key !== 'outfit').forEach((key) => assert.deepEqual(dressed[key], own[key], key));
    assert.equal(dressed.hair, 'long');
    assert.equal(dressed.haircolor, 'auburn');
    assert.equal(dressed.skin, own.skin);
    // The JSON text the peer list carries does the same; the saved design is not touched.
    const text = JSON.stringify(ANA);
    assert.deepEqual(dressedAppearance(text, 'security'), dressed);
    assert.equal(ANA.outfit, 'summer');
    // No costume, or a bad id: their own, unchanged.
    for (const none of ['', null, undefined, 'Security', 'police-', 42]) {
        assert.deepEqual(dressedAppearance(ANA, none), own, String(none));
    }
    // No design of their own: the default design wears it (today's look has no clothes to change); none: today's look.
    assert.equal(dressedAppearance(null, ''), null);
    assert.equal(dressedAppearance('', ''), null);
    const plain = dressedAppearance(null, 'security');
    assert.equal(plain.outfit, 'security');
    assert.equal(plain.hair, DEFAULT_APPEARANCE.hair);
    // A hat the costume brings, only when nothing is on the head.
    assert.equal(dressedAppearance(ANA, 'captain').hat, 'piratehat');
    assert.equal(dressedAppearance(Object.assign({}, ANA, {hat: 'tophat'}), 'captain').hat, 'tophat');
    assert.equal(dressed.hat, 'none');
});

test('the roles the page holds carry their costume; graph.js checks it as the PHP does', () => {
    const graph = {schema: 'vrroom-graph/1', hidden: [], rules: [], objectives: [
        {id: 'board', title: 'Board', type: 'visit_zone', zone: 'gate', points: 1, required: true}], roles: [
        {id: 'officer', name: 'Security officer', costume: 'security', spot: 'security#b', max: 2},
        {id: 'passenger', name: 'Passenger', max: 0},
        {id: 'odd', name: 'Odd', costume: 'Not An Id'},
    ]};
    assert.deepEqual(rolesOf(graph).map((r) => [r.id, r.costume]), [['officer', 'security'], ['passenger', ''], ['odd', '']]);
    assert.deepEqual(roleCostumes(rolesOf(graph)), {officer: 'security'});
    assert.deepEqual(roleCostumes(null), {});
    // The validator: the bad one is named with the PHP's words (key graphcheck_rolecostume), the good ones pass.
    assert.deepEqual(validate(graph), [{key: 'graphcheck_rolecostume', a: 'roles[2].costume'}]);
    graph.roles.pop();
    assert.deepEqual(validate(graph), []);
    for (const bad of ['', 'Security', 'police-', ['security'], 7]) {
        graph.roles[1].costume = bad;
        assert.deepEqual(validate(graph), [{key: 'graphcheck_rolecostume', a: 'roles[1].costume'}], JSON.stringify(bad));
    }
});

test('the editor\'s role card: a costume set, kept valid, left out when emptied; its menu', () => {
    const role = {id: 'officer', name: 'Security officer'};
    setRoleField(role, 'costume', 'security');
    assert.deepEqual(role, {id: 'officer', name: 'Security officer', costume: 'security'});
    setRoleField(role, 'costume', 'Not an id');
    assert.equal(role.costume, 'security');
    setRoleField(role, 'costume', '  ');
    assert.deepEqual(role, {id: 'officer', name: 'Security officer'});
    // The menu: their own clothes first, then the wardrobe by name (the id until the names come).
    const options = roleCostumeOptions(role, {security: 'Security officer'}, 'None: their own clothes');
    assert.deepEqual(options[0], {value: '', label: 'None: their own clothes'});
    assert.deepEqual(options.slice(1).map((o) => o.value), COSTUMES);
    assert.equal(options.find((o) => o.value === 'security').label, 'Security officer');
    assert.equal(options.find((o) => o.value === 'police').label, 'police');
    // A costume the list lacks stays listed.
    const odd = roleCostumeOptions({id: 'x', name: 'X', costume: 'astronaut'}, {}, '-');
    assert.equal(odd[odd.length - 1].value, 'astronaut');
});

/**
 * The colours an avatar is drawn in (every mesh's material colours), to tell its clothes apart.
 *
 * @param {Object} object THREE.Object3D
 * @returns {Set<string>}
 */
const coloursOf = (object) => {
    const colours = new Set();
    object.traverse((node) => {
        if (node.isMesh) {
            (Array.isArray(node.material) ? node.material : [node.material]).forEach((m) => {
                if (m && m.color) {
                    colours.add(m.color.getHexString());
                }
            });
        }
    });
    return colours;
};

/**
 * Whether an avatar wears the clothes of one appearance and not of another: the colours only `wearing` has are all
 * there, and none of the colours only `other` has.
 *
 * @param {Set<string>} drawn the avatar's colours
 * @param {Set<string>} wearing a reference avatar's colours, in the clothes expected
 * @param {Set<string>} other a reference avatar's colours, in the other clothes
 * @returns {boolean}
 */
const wears = (drawn, wearing, other) => {
    const only = [...wearing].filter((c) => !other.has(c));
    const notours = [...other].filter((c) => !wearing.has(c));
    assert.ok(only.length > 0 && notours.length > 0, 'the two looks differ in colour');
    return only.every((c) => drawn.has(c)) && notours.every((c) => !drawn.has(c));
};

test('in a live room the others wear their role\'s costume by their live state\'s rl, a late joiner\'s too', () => {
    const real = globalThis.performance.now;
    let at = 1000;
    globalThis.performance.now = () => at;
    const handlers = {};
    const peers = [{peerid: 'p1', name: 'Ana', appearance: JSON.stringify(ANA), picture: '', assets: ''}];
    const live = {on: (type, handler) => {
        handlers[type] = handler;
        return () => delete handlers[type];
    }, isJoined: () => true, getPeers: () => peers, getPeerName: () => 'Ana', sendPose: () => true, setLocalMode: noop};
    const root = new THREE.Group();
    const layer = createAvatarLayer(THREE, {live, camera: new THREE.PerspectiveCamera(), getRoomRoot: () => root,
        getSceneId: () => 'room1'});
    // The references: Ana as she is, and Ana in the officer's uniform.
    const own = coloursOf(createAvatar(THREE, dressedAppearance(ANA, ''), {seed: 'p1', name: 'Ana'}).object);
    const uniform = coloursOf(createAvatar(THREE, dressedAppearance(ANA, 'security'), {seed: 'p1', name: 'Ana'}).object);
    try {
        layer.setRoleCostumes({officer: 'security', passenger: ''});
        // She already holds the officer's role when this page first hears of her (a late joiner here): her state
        // comes before her poses, so her avatar is made in the uniform.
        handlers.peerstate({peerid: 'p1', state: {sc: 'room1', m: '3d', rl: 'officer'}});
        let q = 0;
        const step = (ms) => {
            for (let t = 0; t < ms; t += 33) {
                at += 33;
                handlers.pose({peerid: 'p1', pose: {q: ++q, ts: at, h: [1, 1.6, -2, 0, 0, 0, 1], l: null, r: null,
                    sc: 'room1', m: '3d'}});
                layer.update(0.033, at);
            }
        };
        step(600);
        const avatar = layer.avatarOf('p1');
        assert.ok(avatar, 'her avatar is made');
        assert.ok(wears(coloursOf(avatar.object), uniform, own), 'made in the uniform');
        // What it is told from now on.
        const told = [];
        const set = avatar.setAppearance.bind(avatar);
        avatar.setAppearance = (value, url, models) => {
            told.push(value ? value.outfit : null);
            return set(value, url, models);
        };
        // A role with no costume: her own clothes again.
        handlers.peerstate({peerid: 'p1', state: {sc: 'room1', m: '3d', rl: 'passenger'}});
        assert.deepEqual(told, ['summer']);
        assert.ok(wears(coloursOf(avatar.object), own, uniform), 'her own clothes');
        // The officer again, then no role at all (rl left out of her state).
        handlers.peerstate({peerid: 'p1', state: {sc: 'room1', m: '3d', rl: 'officer'}});
        handlers.peerstate({peerid: 'p1', state: {sc: 'room1', m: '3d', rl: 'officer'}});
        assert.deepEqual(told, ['summer', 'security'], 'told once per change');
        handlers.peerstate({peerid: 'p1', state: {sc: 'room1', m: '3d'}});
        assert.deepEqual(told, ['summer', 'security', 'summer']);
        // A new version of the room: the officer's role has no costume any more; she keeps her own clothes.
        handlers.peerstate({peerid: 'p1', state: {sc: 'room1', m: '3d', rl: 'officer'}});
        layer.setRoleCostumes({});
        layer.setRoleCostumes({});
        assert.deepEqual(told, ['summer', 'security', 'summer', 'security', 'summer']);
        // Her look itself is never changed: the peer list still has her design.
        assert.equal(JSON.parse(peers[0].appearance).outfit, 'summer');
    } finally {
        globalThis.performance.now = real;
        layer.dispose();
    }
});

test('the own avatar (follow view, See yourself) wears the taken role\'s costume, before and after it is made', async() => {
    const made = [];
    const told = [];
    const avatar = {group: new THREE.Group(), setGround: noop, sit: noop, setPose: noop, update: noop, stand: noop,
        dispose: noop, setAppearance: (value, url) => told.push([value ? value.outfit : null, url])};
    const model = {createAvatar: (three, appearance) => {
        made.push(appearance ? appearance.outfit : null);
        return avatar;
    }, dressedAppearance};
    const element = {addEventListener: noop, removeEventListener: noop, classList: {toggle: noop}, setAttribute: noop};
    const view = createSelfView(THREE, {camera: new THREE.PerspectiveCamera(), canvas: element, stage: null,
        scene: {add: noop}, seatOf: () => ({position: [0, 0.47, 0], yaw: 0, floor: 0}), look: () => ({yaw: 0, pitch: 0}),
        obstacles: () => [], isXr: () => false, loadModel: () => Promise.resolve(model),
        selflook: {appearance: JSON.stringify(ANA), picture: 'https://example.org/me.png', assets: ''}, name: 'Me'});
    // The role is taken before the avatar is ever shown: it is made in the costume.
    view.setCostume('security');
    await view.lend();
    assert.deepEqual(made, ['security']);
    // A role with no costume: their own clothes, their picture kept.
    view.setCostume('');
    assert.deepEqual(told, [['summer', 'https://example.org/me.png']]);
    view.setCostume('');
    view.setCostume('security');
    assert.deepEqual(told.map((t) => t[0]), ['summer', 'security']);
    // The saved look is untouched.
    assert.equal(ANA.outfit, 'summer');
    view.giveBack();
});

test('every costume of the editor has a name of this plugin, so the lists need no other plugin', async() => {
    const fs = await import('node:fs');
    const read = (path) => fs.readFileSync(new URL('../../' + path, import.meta.url), 'utf8');
    const lang = read('lang/en/vrroom.php');
    assert.deepEqual(COSTUMES.filter((id) => !lang.includes(`$string['costume_${id}'] = '`)), []);
    fs.readdirSync(new URL('../../amd/src/', import.meta.url)).filter((file) => file.endsWith('.js')).forEach((file) => {
        assert.doesNotMatch(read('amd/src/' + file), /component: 'local_/, file);
    });
});
