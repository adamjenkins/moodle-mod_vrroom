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
 * The person menu in the room (0.2.6): opened by a right click or a long press on another person's avatar (a left click
 * pokes it), or with "Actions" beside their name in the live panel. It does what the menu asks through the live
 * controller (live/personlive), tells of what others did in toasts (personmenu), walks after a person being followed
 * (follow.js), moves a visitor a teacher brings, and keeps the muted, one-to-one talk and group marks over the avatars
 * (the avatar layer's setMutedMark, setTalkMark and setGroupMark, where it has them).
 *
 * @module     vrroomruntime_builtin/personview
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import Ajax from 'core/ajax';
import {getStrings} from 'core/str';
import Log from 'core/log';
import {createPersonMenu, TOAST} from 'vrroomruntime_builtin/personmenu';
import {createFollower} from 'vrroomruntime_builtin/follow';
import {createXrBar} from 'vrroomruntime_builtin/xrbar';
import {createOrbTalk} from 'vrroomruntime_builtin/orbtalk';
import {createGroupPanel} from 'vrroomruntime_builtin/grouppanel';

/** The strings the menu and its toasts use. */
const KEYS = [
    'personmenu', 'personmenuclose', 'personmessagelabel', 'personreportlabel', 'personsend', 'personreportsend',
    'personfollow', 'personunfollow', 'personmessage', 'personmoodlemessage', 'personinvite', 'personendtalk',
    'personclear', 'personnormal', 'personmute', 'personunmute', 'personreport', 'personsilence', 'personunsilence',
    'personremove', 'personreply', 'personstop', 'personaccept', 'persondecline', 'personend', 'personunmuteself',
    'personmessagefrom', 'personfollowsyou', 'personstopfollowing', 'personmutedyou', 'personunmutedyou',
    'personbrought', 'persongather', 'personinvited', 'persontalking', 'persondeclined', 'persontalkended',
    'personreportsent', 'personreportfailed', 'personfollowing', 'personhint', 'personhinttouch',
    'personxrfollow', 'personxrunfollow', 'personxrinvite', 'personxrendtalk', 'personxrclear', 'personxrnormal',
    'personxrmute', 'personxrunmute', 'personxrreport', 'personxrsilence', 'personxrunsilence', 'personxrremove',
    'liveremoved', 'orbjoinask', 'orbleaveask', 'orbjoin', 'orbleave', 'orbcancel', 'orbjoined', 'orbleft',
    'orbwalkedaway', 'orbnotlive', 'orbsteacher', 'orbcount', 'orbsnone', 'grouppanellabel', 'grouppaneltitle', 'groupyou',
    'groupteacher', 'groupspeaking', 'groupjoined', 'groupleft', 'groupnameteacher', 'personxrmessage', 'personxrmessageto',
    'personxrcancel', 'personquickcomehere', 'personquickhelp',
    'personquickthanks', 'personquickfollowme', 'personquickmoment', 'personletthrough', 'personxrletthrough',
    'personletthroughdone', 'personletyouthrough',
];

/** Hovering this long over a person shows their menu (ms). */
const HOVER_MS = 300;
/** @var {string[]} The bubbles a hover menu never covers: a room character's speech (characters.js), a poke's (poke.js). */
const BUBBLES = ['vrroom-npc-bubble', 'vrroom-poke-bubble'];

/** The hovered menu goes this long after the pointer left the person and the menu (ms). */
const HOVER_LEAVE_MS = 1000;

/** How often the pointer's person is looked for while it moves (ms). */
const HOVER_EVERY = 80;

/** A press this long on an avatar opens the menu (ms). */
const LONG_PRESS_MS = 500;

/** A press that moves further than this is a drag, not a long press (px). */
const PRESS_SLOP = 10;

/** Actions that need the page (a new tab): not offered on the in-world bar. */
const PAGE_ONLY = ['moodlemessage'];

/** A headset has no keyboard: a message is one of these (MAVR, 2026-12-05). */
const QUICK = ['personquickcomehere', 'personquickhelp', 'personquickthanks', 'personquickfollowme',
    'personquickmoment'];

/** A toast's bar in a headset stays this long (ms). */
const XR_TOAST_MS = 12000;

/** The in-world bar's labels: shorter than the page's, with the name in the bar's title. */
const LABELS_XR = Object.freeze({message: 'personxrmessage', follow: 'personxrfollow', unfollow: 'personxrunfollow',
    invite: 'personxrinvite',
    endtalk: 'personxrendtalk', clear: 'personxrclear', normal: 'personxrnormal', mute: 'personxrmute',
    unmute: 'personxrunmute', report: 'personxrreport', silence: 'personxrsilence', unsilence: 'personxrunsilence',
    remove: 'personxrremove', letthrough: 'personxrletthrough'});

/** How often the group talk is looked at (walk-away, the panel's names and speaking dots), ms. */
const GROUP_EVERY = 300;

/** In a headset the group panel hangs this far below the eye (m), under the toasts' bar. */
const XR_GROUP_DOWN = 0.55;

/** Keys that move the visitor: pressing one stops following. */
const MOVE_KEYS = ['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'];

/** How far from the teacher a brought visitor arrives (m). */
const BRING_NEAR = 1.6;

/** How far apart (m, centre to centre) people brought to the same person arrive: a body each, with room between. */
const BRING_APART = 0.7;

/** The rings a brought visitor may arrive on: [radius (m), spots round it]; the first ring is BRING_NEAR. */
const BRING_RINGS = [[BRING_NEAR, 8], [BRING_NEAR + 0.8, 12], [BRING_NEAR + 1.6, 16]];

/**
 * Where a visitor brought to someone (a teacher's "Bring everyone here", or catching up with a leader) arrives: round
 * them on a ring (BRING_RINGS, nearest first, from a random angle), the first spot a person can stand on that is
 * BRING_APART from everyone already there, so people brought together spread round instead of landing on one another.
 * With no such spot, the first one a person can stand on; with none at all, where they are.
 * With a slot (bringSlot(): everyone brought at once, each browser acting without seeing the others' new places), the
 * slot-th spot a person can stand on, in ring order: every browser lists the same spots from the same start, so two
 * slots are two spots, BRING_APART or more apart. A slot past the last spot falls back to the search above.
 *
 * @param {number[]} at [x, y, z] the person they are brought to
 * @param {Function} canStand (spot) → whether a person can stand there
 * @param {Function} [random] () → [0, 1): where on the rings to start
 * @param {number[][]} [others] [[x, y, z], ...] the feet of the people already in the room
 * @param {number} [slot] This person's place among everyone brought (bringSlot()); none: the search above
 * @returns {number[]} [x, y, z]
 */
export const bringSpot = (at, canStand, random = Math.random, others = [], slot = -1) => {
    const start = random() * Math.PI * 2;
    if (Number.isInteger(slot) && slot >= 0) {
        let left = slot;
        for (const [radius, count] of BRING_RINGS) {
            for (let i = 0; i < count; i++) {
                const angle = start + i * Math.PI * 2 / count;
                const candidate = [at[0] + Math.cos(angle) * radius, at[1], at[2] + Math.sin(angle) * radius];
                if (canStand(candidate) && left-- === 0) {
                    return candidate;
                }
            }
        }
    }
    const clear = (spot) => others.every((q) => !Array.isArray(q)
        || Math.hypot(Number(q[0]) - spot[0], Number(q[2]) - spot[2]) >= BRING_APART);
    let fallback = null;
    for (const [radius, count] of BRING_RINGS) {
        for (let i = 0; i < count; i++) {
            const angle = start + i * Math.PI * 2 / count;
            const candidate = [at[0] + Math.cos(angle) * radius, at[1], at[2] + Math.sin(angle) * radius];
            if (!canStand(candidate)) {
                continue;
            }
            if (clear(candidate)) {
                return candidate;
            }
            fallback = fallback || candidate;
        }
    }
    return fallback || at.slice();
};

/**
 * This browser's place among everyone a teacher's "Bring everyone here" brings: the peer ids of the room's people who
 * are not teachers (a teacher is not brought), this one's own among them, sorted. Every browser that sees the same
 * people works out the same order, so each takes its own ring slot (bringSpot()) without telling the others.
 *
 * @param {string} self This browser's own peer id.
 * @param {Object[]} peers The others in the room: [{peerid, moderate}]
 * @returns {number} 0.. (-1 without an id of its own)
 */
export const bringSlot = (self, peers) => {
    if (!self) {
        return -1;
    }
    const ids = (peers || []).filter((peer) => peer && peer.peerid && !peer.moderate && peer.peerid !== self)
        .map((peer) => String(peer.peerid));
    ids.push(String(self));
    return Array.from(new Set(ids)).sort().indexOf(String(self));
};

/**
 * Where on the rings everyone brought to the same place starts (bringSpot()'s random): taken from the place itself, so
 * every browser starts at the same angle and the slots line up.
 *
 * @param {number[]} at [x, y, z]
 * @returns {Function} () → [0, 1)
 */
const sharedStart = (at) => () => {
    const value = Math.abs(Math.sin(Number(at[0]) * 12.9898 + Number(at[2]) * 78.233) * 43758.5453);
    return value - Math.floor(value);
};

/**
 * The person menu of one room view.
 *
 * @param {Object} THREE three.js.
 * @param {Object} options {stage, canvas, camera, viewCamera() (optional: the camera the room is drawn from now, the
 *     follow view's when it is on; else camera), live (the live controller), config, avatars: () => the avatar layer or
 *     null, controls, sceneid: () => string, peerFeet: (peerid) => [x, y, z] or null, goTo(scene, spawn, after),
 *     travel(fn) (move with the fade), orbColour: (orbid) => '#rrggbb' or null, xr: {active: () => boolean, scene, rays:
 *     () => THREE.Ray[]} (a headset: the in-world bar, xrbar.js), letThrough: {rules(peerid) → the house rule ids this
 *     student may let that person through (standing at one of their role-play places), received(from, ruleids) →
 *     boolean (cleared: checked and recorded by the viewer)}}
 * @returns {Object} {openFor(peerid, opener), roomAction(action), contextMenu(event), tick(now), selfMutedMark(),
 *     selfTalkMark(), selfGroupMark(), dispose()}
 */
export const createPersonView = (THREE, options) => {
    const live = options.live;
    const persons = live.persons;
    const people = persons.people;
    const config = options.config || {};
    let strings = {};
    const str = (key, a) => {
        const text = strings[key] || key;
        if (a === undefined) {
            return text;
        }
        return typeof a === 'object' ? text.replace(/\{\$a->(\w+)\}/g, (m, k) => String(a[k] ?? ''))
            : text.replace(/\{\$a\}/g, String(a));
    };
    getStrings(KEYS.map((key) => ({key: key, component: 'vrroomruntime_builtin'}))).then((texts) => {
        KEYS.forEach((key, i) => {
            strings[key] = texts[i];
        });
        return undefined;
    }).catch((e) => Log.debug(e));

    const follower = createFollower();
    const raycaster = new THREE.Raycaster();
    const head = new THREE.Vector3();
    let hinted = false;

    const layer = () => (typeof options.avatars === 'function' ? options.avatars() : null);
    // A student at a house rule's role-play place may let others through it ("rule1").
    const letRules = (peerid) => (options.letThrough && typeof persons.canLetThrough === 'function'
        && persons.canLetThrough() ? options.letThrough.rules(peerid) : []);
    const actionsFor = (peerid) => {
        const actions = people.actionsFor(peerid);
        return letRules(peerid).length ? actions.concat(['letthrough']) : actions;
    };
    const name = (peerid) => people.nameOf(peerid) || live.getPeerName(peerid);

    /**
     * Where a person's head shows on the stage (px), or null.
     *
     * @param {string} peerid Peer id.
     * @returns {Object|null} {x, y}
     */
    const headOnStage = (peerid) => {
        const avatars = layer();
        const avatar = avatars && typeof avatars.avatarOf === 'function' ? avatars.avatarOf(peerid) : null;
        if (!avatar || typeof avatar.headWorldPosition !== 'function') {
            return null;
        }
        avatar.headWorldPosition(head);
        // Over the head as drawn: from the camera the room is drawn from (the follow view's when it is on).
        head.project((typeof options.viewCamera === 'function' && options.viewCamera()) || options.camera);
        if (head.z > 1) {
            return null;
        }
        const box = options.canvas.getBoundingClientRect();
        const stagebox = options.stage.getBoundingClientRect();
        return {x: (head.x + 1) / 2 * box.width + box.left - stagebox.left,
            y: (1 - head.y) / 2 * box.height + box.top - stagebox.top};
    };

    const report = (peerid, reason) => Promise.resolve(Ajax.call([{methodname: 'mod_vrroom_report_person',
        args: {cmid: Number(config.cmid), peerid: peerid, reason: reason || ''}}])[0])
        .then(() => menu.toast(str('personreportsent', name(peerid))))
        .catch(() => menu.toast(str('personreportfailed')));

    const onAction = (action, peerid, text) => {
        switch (action) {
            case 'follow':
                follower.reset();
                persons.follow(peerid);
                menu.announce(str('personfollowing', name(peerid)));
                return undefined;
            case 'unfollow':
                persons.follow(null);
                return undefined;
            case 'message':
                persons.message(peerid, text);
                return undefined;
            case 'report':
                return report(peerid, text);
            case 'clear':
            case 'normal':
                persons.clear(peerid, action === 'clear');
                return undefined;
            case 'mute':
            case 'unmute':
                persons.mute(peerid, action === 'mute');
                return undefined;
            case 'invite':
                persons.invite(peerid);
                return undefined;
            case 'endtalk':
                persons.endTalk();
                return undefined;
            case 'silence':
                return persons.moderate('mute', peerid);
            case 'unsilence':
                return persons.moderate('unmute', peerid);
            case 'remove':
                return persons.moderate('remove', peerid);
            case 'letthrough':
                persons.letThrough(peerid, letRules(peerid));
                menu.announce(str('personletthroughdone', name(peerid)));
                return undefined;
            default:
                return undefined;
        }
    };

    const domenu = createPersonMenu(options.stage, {
        str: str,
        actionsFor: actionsFor,
        nameOf: name,
        messageUrlOf: (peerid) => (people.peer(peerid) || {}).messageurl || '',
        onAction: onAction,
    });

    // A headset (immersive session): the page cannot be seen, so the menu and the toasts' questions are in-world bars.
    const xr = options.xr || null;
    const inXr = () => !!xr && xr.active();
    let xrbar = null;
    let xredge = null;
    let edgetimer = null;
    const bars = () => {
        if (!xrbar && xr) {
            xrbar = createXrBar(THREE, {scene: xr.scene, camera: options.camera});
            xredge = createXrBar(THREE, {scene: xr.scene, camera: options.camera});
        }
        return xrbar;
    };
    // In a headset there is one at a time: one that matters less does not take its place.
    let edgerank = TOAST.follower;
    const xrToast = (text, actions, rank = TOAST.plain) => {
        bars();
        if (xredge.isOpen() && rank < edgerank) {
            return;
        }
        edgerank = rank;
        window.clearTimeout(edgetimer);
        xredge.show({title: text, anchor: null, items: actions.map((action, i) => ({id: i, label: action.label})),
            onPress: (i) => {
                xredge.hide();
                actions[i].run();
            }});
        edgetimer = window.setTimeout(() => xredge.hide(), XR_TOAST_MS);
    };
    const menu = Object.assign({}, domenu, {
        toast: (text, actions = [], kind = {}) => {
            const el = domenu.toast(text, actions, kind);
            if (el && inXr()) {
                xrToast(text, actions, kind.rank);
            }
            return el;
        },
    });

    /**
     * Arrive near a point (a teacher's Bring everyone here, or a jump while following someone): a free spot about
     * BRING_NEAR m from it.
     *
     * @param {number[]} at [x, y, z]
     * @param {boolean} [own] The visitor's own move (following someone they chose), not the teacher's: options.ownMoved()
     *     is told, so a house rule's zone it lands in counts as walked into (houserules.js moved()).
     * @param {number} [slot] Everyone brought at once: this person's ring slot (bringSlot()), from a start every
     *     browser shares.
     */
    const arriveNear = (at, own = false, slot = -1) => {
        const controls = options.controls;
        // The others already here, by their feet (a peer's pose gives the head, about an eye's height above them).
        const avatars = layer();
        const others = avatars && typeof avatars.getPeerPositions3D === 'function'
            ? avatars.getPeerPositions3D().map((h) => [h[0], h[1] - 1.6, h[2]]) : [];
        const spot = bringSpot(at, (candidate) => typeof controls.canStand !== 'function' || controls.canStand(candidate),
            slot >= 0 ? sharedStart(at) : Math.random, others, slot);
        const yaw = Math.atan2(-(at[0] - spot[0]), -(at[2] - spot[2])) * 180 / Math.PI;
        options.travel(() => {
            controls.teleport(spot, yaw);
            if (own && typeof options.ownMoved === 'function') {
                options.ownMoved();
            }
        });
    };

    const onModerate = (action) => {
        const from = name(action.from);
        if (action.do === 'bring' && Array.isArray(action.at)) {
            persons.follow(null);
            // Everyone acts on it at once: each takes its own ring slot, the same order in every browser.
            const slot = bringSlot(live.selfId(), live.getPeers().map((peer) => ({peerid: peer.peerid,
                moderate: !!(people.peer(peer.peerid) || {}).moderate})));
            if (action.sc && action.sc !== options.sceneid()) {
                options.goTo(action.sc, null, () => arriveNear(action.at, false, slot));
            } else {
                arriveNear(action.at, false, slot);
            }
            menu.toast(str('personbrought', from), [], {rank: TOAST.teacher});
        } else if (action.do === 'follow') {
            follower.reset();
            menu.toast(str('persongather', from), [{label: str('personstop'), run: () => persons.follow(null)}],
                {rank: TOAST.teacher});
        } else if (action.self && action.do === 'mute') {
            const actions = config.canmoderate === true ? [{label: str('personunmuteself'), run: () => persons.unmuteSelf()}]
                : [];
            menu.toast(str('personmutedyou', from), actions, {rank: TOAST.teacher});
        } else if (action.self && action.do === 'unmute') {
            menu.toast(str('personunmutedyou', from), [], {rank: TOAST.teacher});
        }
    };

    const onTalk = ({what, from}) => {
        const who = name(from);
        if (what === 'invited') {
            menu.toast(str('personinvited', who), [
                {label: str('personaccept'), run: () => persons.answer(from, true)},
                {label: str('persondecline'), run: () => persons.answer(from, false)},
            ], {rank: TOAST.invitation, key: 'invited ' + from});
        } else if (what === 'accepted') {
            menu.toast(str('persontalking', who), [{label: str('personend'), run: () => persons.endTalk()}]);
        } else if (what === 'declined') {
            menu.toast(str('persondeclined', who));
        } else if (what === 'ended') {
            menu.toast(str('persontalkended', who));
        }
    };

    const onFollow = ({what, from}) => {
        if (what === 'followed') {
            menu.toast(str('personfollowsyou', name(from)), [{label: str('personstop'), run: () => persons.stopFollower(from)}],
                {rank: TOAST.follower, key: 'follows ' + from});
        } else if (what === 'stop') {
            follower.reset();
            menu.toast(str('personstopfollowing', name(from)));
        }
    };

    /**
     * Draw the marks over every avatar again.
     */
    const marks = () => {
        const avatars = layer();
        if (!avatars) {
            return;
        }
        live.getPeers().forEach((peer) => {
            const peerid = peer.peerid;
            if (typeof avatars.setMutedMark === 'function') {
                avatars.setMutedMark(peerid, people.mutedMarkFor(peerid));
            }
            if (typeof avatars.setTalkMark === 'function') {
                avatars.setTalkMark(peerid, people.talkMarkFor(peerid));
            }
            if (typeof avatars.setGroupMark === 'function') {
                const group = people.groupOf(peerid);
                avatars.setGroupMark(peerid, group ? options.orbColour(group.split('/').slice(1).join('/')) : null);
            }
        });
    };

    // Group talks at orbs (orbtalk.js), and their panel (grouppanel.js; in a headset an in-world bar).
    const selfId = () => (typeof live.selfId === 'function' ? live.selfId() : null);
    const grouppanel = createGroupPanel(options.stage, {str: str, onLeave: () => orbtalk.leave()});
    let xrgroup = null;
    let xrgrouptext = '';
    const panel = {
        show: (state) => {
            grouppanel.show(state);
            if (inXr() && xr) {
                xrgroup = xrgroup || createXrBar(THREE, {scene: xr.scene, camera: options.camera, down: XR_GROUP_DOWN});
                const text = str('grouppaneltitle', state.label) + ': ' + state.members.map((m) => m.name
                    + (m.teacher ? ' (' + str('groupteacher') + ')' : '') + (m.speaking ? ' ●' : '')).join(', ');
                if (text !== xrgrouptext) {
                    xrgrouptext = text;
                    xrgroup.show({title: text, anchor: null, items: [{id: 'leave', label: str('orbleave')}],
                        onPress: () => orbtalk.leave()});
                }
            } else if (xrgroup && xrgroup.isOpen()) {
                xrgroup.hide();
                xrgrouptext = '';
            }
        },
        hide: () => {
            grouppanel.hide();
            if (xrgroup) {
                xrgroup.hide();
                xrgrouptext = '';
            }
        },
        isOpen: () => grouppanel.isOpen(),
        highlight: (text) => grouppanel.highlight(text),
    };
    const orbtalk = createOrbTalk({
        persons: persons, str: str, toast: (text, actions) => menu.toast(text, actions), panel: panel,
        sceneid: options.sceneid, orbs: () => (typeof options.orbs === 'function' ? options.orbs() : []),
        position: () => options.controls.getPosition(), teacher: () => config.canmoderate === true,
        joined: () => !!live.joined, selfId: selfId,
        selfName: () => live.getPeerName(selfId()) || String((live.liveconfig || {}).selfname || ''),
        name: name, isTeacher: (peerid) => !!(people.peer(peerid) || {}).moderate,
        speaking: (peerid) => {
            const voice = live.getVoice();
            if (!voice) {
                return false;
            }
            return peerid === selfId() ? voice.isLocalSpeaking() : voice.isSpeaking(peerid);
        },
        colourOf: (orb) => (orb && options.orbColour(orb.id)) || '#3d8bfd',
    });
    let grouplooked = 0;

    const offs = [
        live.on('persongroup', (event) => orbtalk.news(event)),
        live.on('personmessage', ({from, text}) => menu.toast(str('personmessagefrom', {name: name(from), text: text}),
            [{label: str('personreply'), run: () => (inXr() ? showQuick(from)
                : menu.open(from, headOnStage(from), null, 'message'))}])),
        live.on('personmoderate', onModerate),
        // Let through a house rule by a student at its role-play place: the viewer checks where they stand.
        live.on('personrule', ({from, rules}) => {
            if (options.letThrough && options.letThrough.received(from, rules)) {
                menu.toast(str('personletyouthrough', name(from)));
            }
        }),
        // Removed by a teacher: said in the room too (the live panel is not in view in full screen or a headset).
        live.on('state', ({state, reason}) => (state === 'left' && reason === 'removed'
            ? menu.toast(str('liveremoved'), [], {rank: TOAST.teacher}) : undefined)),
        live.on('persontalk', onTalk),
        live.on('personfollow', onFollow),
        live.on('personmarks', marks),
        live.on('personmenuopen', ({peerid}) => menu.open(peerid, headOnStage(peerid), document.activeElement)),
        live.on('personroom', ({action}) => api.roomAction(action)),
        live.on('peerjoined', () => {
            if (!hinted) {
                hinted = true;
                const touch = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
                menu.toast(str(touch ? 'personhinttouch' : 'personhint'));
            }
        }),
        live.on('state', ({state}) => {
            if (state === 'left') {
                menu.close();
            }
        }),
    ];

    // Moving oneself stops following.
    const onKeyDown = (e) => {
        if (people.getFollowing() && MOVE_KEYS.indexOf(String(e.key).toLowerCase()) !== -1
                && !(e.target && e.target.closest && e.target.closest('input, textarea, select'))) {
            persons.follow(null);
        }
    };
    document.addEventListener('keydown', onKeyDown);

    /**
     * The person whose avatar is under a point of the canvas, or null.
     *
     * @param {number} clientx
     * @param {number} clienty
     * @returns {string|null}
     */
    const personAt = (clientx, clienty) => {
        const avatars = layer();
        if (!avatars || typeof avatars.peerAt !== 'function') {
            return null;
        }
        const box = options.canvas.getBoundingClientRect();
        const ndc = new THREE.Vector2((clientx - box.left) / box.width * 2 - 1, -((clienty - box.top) / box.height) * 2 + 1);
        options.camera.updateMatrixWorld(true);
        raycaster.setFromCamera(ndc, options.camera);
        // The layer answers {peerid, avatar, point} or null (VR Avatar's peerAt, the shape of its pokeTarget).
        const hit = avatars.peerAt(raycaster.ray);
        const peerid = hit && typeof hit === 'object' ? hit.peerid : hit;
        if (!peerid || !people.peer(peerid)) {
            return null;
        }
        // Only the nearest under the pointer: a person standing behind a room character is not picked (recheck 1149).
        const point = hit && typeof hit === 'object' ? hit.point : null;
        const origin = raycaster.ray && raycaster.ray.origin;
        if (point && origin && typeof origin.distanceTo === 'function' && typeof options.nearer === 'function'
                && options.nearer(raycaster.ray, origin.distanceTo(point))) {
            return null;
        }
        return peerid;
    };

    const openAt = (peerid, clientx, clienty) => {
        const stagebox = options.stage.getBoundingClientRect();
        return menu.open(peerid, headOnStage(peerid) || {x: clientx - stagebox.left, y: clienty - stagebox.top},
            options.canvas);
    };

    const onContextMenu = (e) => {
        const peerid = personAt(e.clientX, e.clientY);
        if (peerid && openAt(peerid, e.clientX, e.clientY)) {
            e.preventDefault();
        }
    };
    options.canvas.addEventListener('contextmenu', onContextMenu);

    // Hovering (owner: "mousing over that user creates a couple of buttons on the top"): HOVER_MS over a person shows
    // the bar; it stays while the pointer is on them or the bar and goes HOVER_LEAVE_MS after leaving both. A left click
    // on the avatar still pokes (poke.js); a click on the bar is on the bar, never on the canvas.
    // While a character's speech bubble or a poke bubble is open, hovering opens no menu, and one shown gives way: the
    // pointer rests on the person just clicked, and the menu covered the bubble (recheck 1117, 1149, 2026-12-22).
    const hover = {peerid: null, since: 0, shown: null, leftat: 0, lookedat: 0, timer: null};
    const bubbleOpen = () => BUBBLES.some((name) => Array.from(options.stage.querySelectorAll('.' + name))
        .some((el) => !String(el.className).split(' ').includes('d-none')));
    const onHoverMove = (e) => {
        if (e.pointerType !== 'mouse' || e.buttons) {
            return;
        }
        const now = Date.now();
        if (now - hover.lookedat < HOVER_EVERY) {
            return;
        }
        hover.lookedat = now;
        const peerid = personAt(e.clientX, e.clientY);
        if (peerid !== hover.peerid) {
            hover.peerid = peerid;
            hover.since = now;
            window.clearTimeout(hover.timer);
            if (peerid) {
                const x = e.clientX;
                const y = e.clientY;
                hover.timer = window.setTimeout(() => {
                    if (hover.peerid === peerid && !(menu.isOpen() && menu.openFor() === peerid) && !bubbleOpen()) {
                        const stagebox = options.stage.getBoundingClientRect();
                        if (menu.open(peerid, headOnStage(peerid) || {x: x - stagebox.left, y: y - stagebox.top},
                                options.canvas, null, false)) {
                            hover.shown = peerid;
                        }
                    }
                }, HOVER_MS);
            }
        }
        if (peerid && peerid === hover.shown) {
            hover.leftat = 0;
        } else if (hover.shown && !hover.leftat) {
            hover.leftat = now;
        }
    };
    const onHoverLeave = () => {
        hover.peerid = null;
        window.clearTimeout(hover.timer);
        if (hover.shown && !hover.leftat) {
            hover.leftat = Date.now();
        }
    };
    // The pointer on the bar keeps it.
    const onStagePointer = (e) => {
        if (hover.shown && menu.holds(e.target)) {
            hover.leftat = 0;
        }
    };
    options.canvas.addEventListener('pointermove', onHoverMove);
    options.canvas.addEventListener('pointerleave', onHoverLeave);
    options.stage.addEventListener('pointerover', onStagePointer);
    options.stage.addEventListener('pointermove', onStagePointer);
    const hoverTimer = window.setInterval(() => {
        if (!hover.shown) {
            return;
        }
        if (bubbleOpen() && menu.isOpen() && menu.openFor() === hover.shown) {
            menu.close();
        }
        if (!menu.isOpen() || menu.openFor() !== hover.shown) {
            hover.shown = null;
            hover.leftat = 0;
        } else if (hover.leftat && Date.now() - hover.leftat > HOVER_LEAVE_MS && !menu.holds(document.activeElement)) {
            hover.shown = null;
            hover.leftat = 0;
            menu.close();
        }
    }, 200);

    // A long press on a touch screen.
    let press = null;
    const onPointerDown = (e) => {
        if (e.pointerType !== 'touch') {
            return;
        }
        const x = e.clientX;
        const y = e.clientY;
        press = {x: x, y: y, timer: window.setTimeout(() => {
            press = null;
            const peerid = personAt(x, y);
            if (peerid) {
                openAt(peerid, x, y);
            }
        }, LONG_PRESS_MS)};
    };
    const endPress = (e) => {
        if (press && (e.type !== 'pointermove' || Math.hypot(e.clientX - press.x, e.clientY - press.y) > PRESS_SLOP)) {
            window.clearTimeout(press.timer);
            press = null;
        }
    };
    options.canvas.addEventListener('pointerdown', onPointerDown);
    ['pointermove', 'pointerup', 'pointercancel'].forEach((type) => options.canvas.addEventListener(type, endPress));

    // Pointing at a person in a headset: HOVER_MS shows the bar over their head; it goes HOVER_LEAVE_MS after no ray is on
    // them or on the bar.
    const xrhover = {peerid: null, since: 0, shown: null, lastseen: 0, lookedat: 0};
    const xrHit = new THREE.Raycaster();
    const headAbove = (peerid) => {
        const avatars = layer();
        const avatar = avatars && typeof avatars.avatarOf === 'function' ? avatars.avatarOf(peerid) : null;
        if (!avatar || typeof avatar.headWorldPosition !== 'function') {
            return null;
        }
        const point = new THREE.Vector3();
        avatar.headWorldPosition(point);
        point.y += 0.45;
        return point;
    };
    const showXrBar = (peerid) => {
        const items = actionsFor(peerid).filter((action) => PAGE_ONLY.indexOf(action) === -1)
            .map((action) => ({id: action, label: str(LABELS_XR[action] || 'person' + action, name(peerid)),
                pressed: ['unfollow', 'endtalk', 'normal', 'unmute', 'unsilence'].indexOf(action) !== -1}));
        if (!items.length) {
            return;
        }
        bars().show({title: name(peerid), items: items, anchor: () => headAbove(peerid),
            onPress: (action) => {
                if (action === 'message') {
                    showQuick(peerid);
                    return;
                }
                bars().hide();
                xrhover.shown = null;
                Promise.resolve(onAction(action, peerid, '')).catch(() => undefined);
            }});
        xrhover.shown = peerid;
    };
    /**
     * A message in a headset: a choice of short ones, over the person (or at the view's edge when not in view).
     *
     * @param {string} peerid Peer id.
     */
    function showQuick(peerid) {
        const items = QUICK.map((key) => ({id: key, label: str(key)})).concat([{id: '', label: str('personxrcancel')}]);
        bars().show({title: str('personxrmessageto', name(peerid)), items: items, anchor: () => headAbove(peerid),
            onPress: (key) => {
                bars().hide();
                xrhover.shown = null;
                if (key) {
                    persons.message(peerid, str(key));
                }
            }});
        xrhover.shown = peerid;
        xrhover.lastseen = Date.now();
    }
    const xrTick = (now) => {
        if (xrbar) {
            xrbar.update();
            xredge.update();
        }
        if (now - xrhover.lookedat < HOVER_EVERY) {
            return;
        }
        xrhover.lookedat = now;
        const avatars = layer();
        const rays = xr.rays();
        let pointed = null;
        let onbar = false;
        rays.forEach((ray) => {
            const hit = avatars && typeof avatars.peerAt === 'function' ? avatars.peerAt(ray) : null;
            const peerid = hit && typeof hit === 'object' ? hit.peerid : hit;
            if (peerid && people.peer(peerid)) {
                pointed = pointed || peerid;
            }
            if (xrbar && xrbar.isOpen()) {
                xrHit.ray.copy(ray);
                onbar = onbar || xrHit.intersectObjects(xrbar.getTargets(), false).length > 0;
            }
        });
        if (pointed !== xrhover.peerid) {
            xrhover.peerid = pointed;
            xrhover.since = now;
        }
        if (pointed && pointed !== xrhover.shown && now - xrhover.since >= HOVER_MS) {
            showXrBar(pointed);
        }
        if ((pointed && pointed === xrhover.shown) || onbar) {
            xrhover.lastseen = now;
        } else if (xrhover.shown && now - xrhover.lastseen > HOVER_LEAVE_MS) {
            xrhover.shown = null;
            bars().hide();
        }
    };

    const api = {
        /**
         * The in-world bars' buttons, for the XR input's ray.
         *
         * @returns {Object[]}
         */
        xrTargets() {
            return xrbar ? xrbar.getTargets().concat(xredge.getTargets()) : [];
        },

        /**
         * A select in a headset: a bar's button.
         *
         * @param {Object|null} object What the ray hit.
         * @returns {boolean} Whether it was used.
         */
        selectXr(object) {
            return !!xrbar && (xrbar.select(object) || xredge.select(object));
        },

        /**
         * Open the menu over a person (the live panel's Actions button, a headset's grip).
         *
         * @param {string} peerid Peer id.
         * @param {HTMLElement} [opener] What gets the focus back.
         * @returns {boolean}
         */
        openFor(peerid, opener) {
            return menu.open(peerid, headOnStage(peerid), opener || null);
        },

        /**
         * A teacher's action on the whole room: 'bring' (everyone here), 'gather' (everyone follows me), 'release'.
         *
         * @param {string} action The action.
         */
        roomAction(action) {
            const position = options.controls.getPosition();
            if (action === 'groups') {
                orbtalk.list();
            } else if (action === 'bring') {
                persons.moderate('bring', null, {sc: options.sceneid(),
                    at: [position[0], position[1], position[2]].map((n) => Math.round(n * 100) / 100)});
            } else if (action === 'gather') {
                persons.moderate('follow', null, {sc: options.sceneid()});
            } else if (action === 'release') {
                persons.moderate('unfollow', null);
            }
        },

        /**
         * One frame: walk after the person followed.
         *
         * @param {number} now Milliseconds.
         */
        tick(now) {
            if (now - grouplooked >= GROUP_EVERY) {
                grouplooked = now;
                orbtalk.tick();
            }
            if (inXr()) {
                xrTick(now);
            } else if (xrbar && (xrbar.isOpen() || xredge.isOpen())) {
                xrbar.hide();
                xredge.hide();
            }
            const leader = people.getFollowing();
            if (!leader) {
                return;
            }
            const state = live.getPeerState(leader) || {};
            if (state.sc && state.sc !== options.sceneid()) {
                // They went to another room: follow them there.
                follower.reset();
                options.goTo(state.sc, null, () => undefined);
                return;
            }
            const feet = options.peerFeet(leader);
            const controls = options.controls;
            const step = follower.step(feet, controls.getPosition(), now, controls.isWalking());
            if (!step) {
                return;
            }
            if (step.do === 'walk') {
                controls.walkToGoal(step.goal, {});
            } else if (step.do === 'face') {
                const here = controls.getPosition();
                controls.setLook(Math.atan2(-(step.at[0] - here[0]), -(step.at[2] - here[2])) * 180 / Math.PI);
            } else if (step.do === 'jump') {
                arriveNear(step.near, true);
            }
        },

        /**
         * The marks over oneself (selfview): the muted mark ('everyone' or null), the talk mark, the group's colour.
         *
         * @returns {string|null}
         */
        selfMutedMark() {
            return people.mutedMarkFor(live.selfId());
        },

        /**
         * Whether I am in a one-to-one talk (selfview's mark).
         *
         * @returns {boolean}
         */
        selfTalkMark() {
            return !!people.partner();
        },

        /**
         * My group talk's colour (selfview's mark), or null.
         *
         * @returns {string|null}
         */
        selfGroupMark() {
            const group = people.ownGroup();
            return group ? options.orbColour(group.go) : null;
        },

        /**
         * Draw the marks again (the avatar layer arrived).
         */
        marks: marks,

        /**
         * A touch on a group talk orb (the viewer's activate()).
         *
         * @param {Object} orb The orb item.
         */
        touchOrb(orb) {
            orbtalk.touch(orb);
        },

        /**
         * The state, for the browser tests (root.vrroomTest.people()).
         *
         * @returns {Object}
         */
        testState() {
            const voice = live.voice;
            return {
                self: live.selfId(),
                following: people.getFollowing(),
                followers: people.getFollowers(),
                partner: people.partner(),
                group: orbtalk.state(),
                grouplines: grouppanel.lines(),
                selfmark: people.mutedMarkFor(live.selfId()),
                menu: domenu.isOpen() ? domenu.openFor() : null,
                toasts: Array.from(options.stage.querySelectorAll('.vrroom-person-toast')).map((el) => el.textContent),
                peers: live.getPeers().map((peer) => ({
                    peerid: peer.peerid,
                    name: name(peer.peerid),
                    moderate: !!(people.peer(peer.peerid) || {}).moderate,
                    actions: actionsFor(peer.peerid),
                    mark: people.mutedMarkFor(peer.peerid),
                    talk: people.talkMarkFor(peer.peerid),
                    heard: people.hearsPeer(peer.peerid),
                    group: people.groupOf(peer.peerid),
                    clear: people.isClear(peer.peerid),
                    voicesilenced: voice.isPeerSilenced(peer.peerid),
                    voicemuted: voice.isPeerMuted(peer.peerid),
                    voiceclear: voice.isPeerClear(peer.peerid),
                })),
            };
        },

        /**
         * Do a menu action as its button would (browser tests): a person's action, a room action ('bring', 'gather',
         * 'release'), or 'accept'/'decline' of an invitation.
         *
         * @param {string} action The action.
         * @param {string} peerid The person, or ''.
         * @param {string} text A message's or report's text.
         * @returns {Promise}
         */
        testAct(action, peerid, text) {
            if (['bring', 'gather', 'release'].indexOf(action) !== -1) {
                api.roomAction(action);
                return Promise.resolve();
            }
            if (action === 'accept' || action === 'decline') {
                persons.answer(peerid, action === 'accept');
                return Promise.resolve();
            }
            return Promise.resolve(onAction(action, peerid, text || ''));
        },

        /**
         * Where a person's head is in the page (client px), or null (browser tests hover there).
         *
         * @param {string} peerid Peer id.
         * @returns {Object|null} {x, y}
         */
        testHeadAt(peerid) {
            const at = headOnStage(peerid);
            if (!at) {
                return null;
            }
            const box = options.stage.getBoundingClientRect();
            return {x: at.x + box.left, y: at.y + box.top};
        },

        /**
         * Stop.
         */
        dispose() {
            offs.forEach((off) => (typeof off === 'function' ? off() : null));
            document.removeEventListener('keydown', onKeyDown);
            options.canvas.removeEventListener('contextmenu', onContextMenu);
            options.canvas.removeEventListener('pointermove', onHoverMove);
            options.canvas.removeEventListener('pointerleave', onHoverLeave);
            options.stage.removeEventListener('pointerover', onStagePointer);
            options.stage.removeEventListener('pointermove', onStagePointer);
            window.clearInterval(hoverTimer);
            window.clearTimeout(hover.timer);
            options.canvas.removeEventListener('pointerdown', onPointerDown);
            ['pointermove', 'pointerup', 'pointercancel'].forEach((type) => options.canvas.removeEventListener(type, endPress));
            if (press) {
                window.clearTimeout(press.timer);
            }
            domenu.dispose();
            grouppanel.dispose();
            if (xrgroup) {
                xrgroup.dispose();
            }
            window.clearTimeout(edgetimer);
            if (xrbar) {
                xrbar.dispose();
                xredge.dispose();
            }
        },
    };
    return api;
};
