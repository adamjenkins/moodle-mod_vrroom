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
 * The person menu's side of the live controller (0.2.6): keeps the people state (live/people) in step with the
 * transport's roster and messages, sends what the menu does (messages, teachers' actions, one-to-one talks, follow
 * and group talks in the own state), and sets who is heard and how (voice, and the transport's talk circle where it
 * has one). It tells the viewer what happened with the controller's events:
 *
 * - 'personmarks' {}: the muted, talk or group marks, or a follower, may have changed: redraw them.
 * - 'personmessage' {from, text}: a message to me.
 * - 'personmoderate' {do, from, to, self, sc, at}: a teacher's action that concerns me.
 * - 'persontalk' {what: 'invited'|'accepted'|'declined'|'ended', from}: a one-to-one talk's news.
 * - 'personfollow' {what: 'followed'|'unfollowed'|'stop', from}: someone started or stopped following me, or told me to
 *   stop following them.
 * - 'persongroup' {what: 'joined'|'left', peerid}: someone joined or left my group talk.
 *
 * @module     vrroomruntime_builtin/live/personlive
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {createPeople} from 'vrroomruntime_builtin/live/people';

/** Most peer ids in one own state's nf (codec MAX_UNFOLLOW). */
const MAX_UNFOLLOW = 8;

/** How long a "stop following me" stays in the own state (ms). */
const UNFOLLOW_MS = 10000;

/**
 * The person menu's live side of one controller.
 *
 * @param {Object} controller The live controller (live/controller).
 * @returns {Object}
 */
export const createPersonLive = (controller) => {
    const config = controller.config || {};
    const people = createPeople({
        selfId: () => controller.selfId() || null,
        isModerator: () => config.canmoderate === true,
        carries: (feature) => controller.carries(feature),
        teacherMute: () => Number(config.teachermute) === 1,
        oneToOne: () => Number(config.onetoone) !== 0,
    });
    let counter = 0;
    // Peer ids told to stop following me, with when ({peerid: at}).
    const unfollow = new Map();
    // Details only the server knows about each person (the companion's getPeerDetails()), merged into the roster.
    const details = new Map();
    let lastcircle = '';
    let lastmembers = [];

    const next = () => {
        counter = (counter + 1) % 2147483647;
        return counter;
    };

    const send = (peerid, message) => {
        const transport = controller.transport;
        if (controller.joined && transport && typeof transport.send === 'function') {
            transport.send(peerid, 'state', message);
        }
    };

    const broadcast = (message) => {
        const transport = controller.transport;
        if (controller.joined && transport) {
            transport.broadcast('state', message);
        }
    };

    const emit = (type, detail) => controller.emit(type, detail || {});

    /**
     * Who is heard, and how: one-to-one talks, group talks and teachers' mutes silence people (voice), the partner and
     * the group are heard clearly, and the transport limits who may hear me (its talk circle) where it can.
     */
    const applyVoice = () => {
        const voice = controller.voice;
        const me = controller.selfId();
        const peerids = controller.getPeers().map((peer) => peer.peerid);
        const silenced = new Set(peerids.filter((peerid) => people.isSilenced(peerid)));
        peerids.forEach((peerid) => {
            const heard = people.hearsPeer(peerid) || people.isMuted(peerid);
            voice.setPeerSilenced(peerid, silenced.has(peerid) || !heard);
            voice.setPeerClear(peerid, people.isClear(peerid));
        });
        const partner = people.partner();
        let members = null;
        if (partner) {
            members = [partner];
        } else if (people.ownGroup()) {
            members = people.groupMembers();
        }
        const circle = members ? members.slice().sort().join(',') : '';
        const transport = controller.transport;
        if (me && transport && circle !== lastcircle) {
            lastcircle = circle;
            if (typeof transport.setTalkCircle === 'function') {
                transport.setTalkCircle(members);
            } else if (typeof transport.setOneToOnePartner === 'function' && (!members || partner)) {
                transport.setOneToOnePartner(partner);
            }
        }
        // A teacher muted me: my microphone goes off (the voice server stops it too on the companion).
        if (people.isSilenced(me) && voice.getMicState() === 'on') {
            voice.disableMic();
        }
        const group = people.groupMembers();
        group.filter((peerid) => lastmembers.indexOf(peerid) === -1)
            .forEach((peerid) => emit('persongroup', {what: 'joined', peerid: peerid}));
        lastmembers.filter((peerid) => group.indexOf(peerid) === -1)
            .forEach((peerid) => emit('persongroup', {what: 'left', peerid: peerid}));
        lastmembers = group;
        emit('personmarks');
    };

    const api = {
        people: people,

        /**
         * The roster changed (joined, someone joined or left, a connection came back): take it again, with the server's
         * details where the transport has them.
         */
        roster() {
            const transport = controller.transport;
            if (!transport) {
                return;
            }
            const peers = transport.getPeers().map((peer) => Object.assign({}, peer, details.get(peer.peerid) || {}));
            people.setRoster(peers);
            const missing = peers.filter((peer) => !details.has(peer.peerid) && peer.moderate === undefined)
                .map((peer) => peer.peerid);
            if (missing.length && typeof transport.getPeerDetails === 'function') {
                Promise.resolve(transport.getPeerDetails(missing)).then((found) => {
                    Object.keys(found || {}).forEach((peerid) => details.set(peerid, found[peerid]));
                    if (controller.transport === transport) {
                        people.setRoster(transport.getPeers().map((peer) =>
                            Object.assign({}, peer, details.get(peer.peerid) || {})));
                        applyVoice();
                    }
                    return undefined;
                }).catch(() => undefined);
            }
            applyVoice();
        },

        /**
         * Someone left.
         *
         * @param {string} peerid Peer id.
         */
        left(peerid) {
            const wastalk = people.partner() === peerid;
            people.forget(peerid);
            details.delete(peerid);
            unfollow.delete(peerid);
            if (wastalk) {
                emit('persontalk', {what: 'ended', from: peerid});
                controller.sendState();
            }
            applyVoice();
        },

        /**
         * Out of the live room: forget everything (mutes last the visit only).
         */
        reset() {
            people.setRoster([]);
            people.endTalk();
            people.setGroup(null);
            people.setFollowing(null);
            people.unsilenceSelf();
            details.clear();
            unfollow.clear();
            lastcircle = '';
            lastmembers = [];
            emit('personmarks');
        },

        /**
         * A person's own state arrived.
         *
         * @param {string} peerid Sender.
         * @param {Object} state Their state.
         */
        onState(peerid, state) {
            const change = people.onState(peerid, state, Date.now());
            ['followed', 'unfollowed', 'stop'].filter((what) => change[what])
                .forEach((what) => emit('personfollow', {what: what, from: peerid}));
            applyVoice();
        },

        /**
         * A message on the state channel that is not a state: a message (m), a teacher's action (x) or a one-to-one
         * talk's (o).
         *
         * @param {string} peerid Sender.
         * @param {Object} message The message.
         * @returns {boolean} Whether it was one of these.
         */
        onMessage(peerid, message) {
            const now = Date.now();
            if (message.t === 'm') {
                if (people.acceptMessage(peerid, message, now)) {
                    emit('personmessage', {from: peerid, text: String(message.x)});
                }
                return true;
            }
            if (message.t === 'x') {
                const action = people.acceptModerate(peerid, message);
                if (action) {
                    if (action.do === 'bring' || action.do === 'follow') {
                        controller.sendState();
                    }
                    if (action.do === 'follow') {
                        api.follow(peerid);
                    }
                    if (action.do === 'unfollow' && people.getFollowing() === peerid) {
                        api.follow(null);
                    }
                    emit('personmoderate', action);
                }
                applyVoice();
                return true;
            }
            if (message.t === 'r') {
                // A let-through: the viewer checks that the sender stands at a role-play place of each rule.
                if (message.to === controller.selfId()) {
                    emit('personrule', {from: peerid, rules: message.r.slice()});
                }
                return true;
            }
            if (message.t === 'o') {
                const what = people.acceptTalk(peerid, message, now);
                if (what) {
                    if (what === 'accepted' || what === 'ended') {
                        controller.sendState();
                    }
                    emit('persontalk', {what: what, from: peerid});
                    applyVoice();
                }
                return true;
            }
            return false;
        },

        /**
         * Add the own person-menu keys to the own state: whom I follow (fl), whom I told to stop (nf), my talk partner
         * (ot) and the orb whose group talk I am in (go).
         *
         * @param {Object} state The own state being built (changed).
         */
        addState(state) {
            const now = Date.now();
            if (controller.carries('follow1')) {
                if (people.getFollowing()) {
                    state.fl = people.getFollowing();
                }
                Array.from(unfollow.entries()).filter(([, at]) => now - at > UNFOLLOW_MS)
                    .forEach(([peerid]) => unfollow.delete(peerid));
                if (unfollow.size) {
                    state.nf = Array.from(unfollow.keys()).slice(-MAX_UNFOLLOW);
                }
            }
            if (people.ownTalk() && controller.carries('onetoone1')) {
                state.ot = people.ownTalk();
            }
            const group = people.ownGroup();
            if (group && group.sc === state.sc && controller.carries('group1')) {
                state.go = group.go;
            }
        },

        /**
         * Whether a let-through can be sent here (the transport carries "rule1").
         *
         * @returns {boolean}
         */
        canLetThrough() {
            return !!controller.joined && controller.carries('rule1');
        },

        /**
         * Let a person through house rules (a student at a rule's role-play place).
         *
         * @param {string} peerid Peer id.
         * @param {string[]} ruleids The rules.
         */
        letThrough(peerid, ruleids) {
            if (api.canLetThrough() && ruleids.length) {
                send(peerid, {t: 'r', 'do': 'clear', to: peerid, r: ruleids.slice(0, 8), n: next()});
            }
        },

        /**
         * Follow a person, or stop (null).
         *
         * @param {string|null} peerid Peer id.
         */
        follow(peerid) {
            if (people.setFollowing(peerid)) {
                controller.sendState();
                emit('personmarks');
            }
        },

        /**
         * Tell a follower to stop following me (nf in the own state for a while).
         *
         * @param {string} peerid Peer id.
         */
        stopFollower(peerid) {
            unfollow.delete(peerid);
            unfollow.set(peerid, Date.now());
            controller.sendState();
        },

        /**
         * Send a message to one person ("message1").
         *
         * @param {string} peerid Peer id.
         * @param {string} text Text.
         */
        message(peerid, text) {
            send(peerid, {t: 'm', to: peerid, x: String(text), n: next()});
        },

        /**
         * Mute or unmute a person for me only.
         *
         * @param {string} peerid Peer id.
         * @param {boolean} on Muted.
         */
        mute(peerid, on) {
            people.setMuted(peerid, on);
            controller.voice.setPeerMuted(peerid, on);
            controller.scheduleRefresh();
            applyVoice();
        },

        /**
         * Hear a person clearly, or as usual.
         *
         * @param {string} peerid Peer id.
         * @param {boolean} on Clear.
         */
        clear(peerid, on) {
            people.setClear(peerid, on);
            applyVoice();
        },

        /**
         * A teacher's action ("moderate1"): on one person (mute, unmute, remove) or the whole room (bring, follow,
         * unfollow). Remove goes through the server on the mesh (and the relay on the companion).
         *
         * @param {string} what The action.
         * @param {string|null} peerid The person, for mute, unmute and remove.
         * @param {Object} [where] {sc, at} for bring and follow.
         * @returns {Promise}
         */
        moderate(what, peerid, where = {}) {
            if (config.canmoderate !== true) {
                return Promise.resolve();
            }
            const message = {t: 'x', 'do': what, n: next()};
            if (peerid) {
                message.to = peerid;
            }
            if (what === 'bring' || what === 'follow') {
                message.sc = where.sc;
            }
            if (what === 'bring') {
                message.at = where.at;
                // Bring everyone here ends my own talks too.
                api.endTalk();
                people.setGroup(null);
            }
            if (what === 'mute' || what === 'unmute') {
                // My own view of it at once (my own messages do not come back to me).
                people.acceptModerate(controller.selfId(), message);
            }
            broadcast(message);
            applyVoice();
            const transport = controller.transport;
            if (what === 'remove' && transport && typeof transport.removeFromRoom === 'function') {
                return Promise.resolve(transport.removeFromRoom(peerid));
            }
            controller.sendState();
            return Promise.resolve();
        },

        /**
         * I was muted for everyone by a teacher and am one myself: unmute myself.
         */
        unmuteSelf() {
            if (config.canmoderate !== true) {
                return;
            }
            const me = controller.selfId();
            people.unsilenceSelf();
            broadcast({t: 'x', 'do': 'unmute', to: me, n: next()});
            applyVoice();
        },

        /**
         * Invite a person to a one-to-one talk.
         *
         * @param {string} peerid Peer id.
         */
        invite(peerid) {
            if (people.invite(peerid, Date.now())) {
                send(peerid, {t: 'o', 'do': 'invite', to: peerid, n: next()});
            }
        },

        /**
         * Answer an invitation.
         *
         * @param {string} peerid Who invited me.
         * @param {boolean} yes Accept.
         */
        answer(peerid, yes) {
            const group = people.ownGroup();
            if (people.answer(peerid, yes, Date.now())) {
                send(peerid, {t: 'o', 'do': yes ? 'accept' : 'decline', to: peerid, n: next()});
                if (yes) {
                    if (group) {
                        emit('persongroup', {what: 'left', peerid: controller.selfId()});
                    }
                    controller.sendState();
                    applyVoice();
                }
            }
        },

        /**
         * End my one-to-one talk.
         */
        endTalk() {
            const was = people.endTalk();
            if (was) {
                send(was, {t: 'o', 'do': 'end', to: was, n: next()});
                controller.sendState();
                applyVoice();
            }
        },

        /**
         * Join the group talk at an orb ({sc, go}), or leave (null). Joining another orb leaves this one in the same step,
         * and a one-to-one talk ends.
         *
         * @param {Object|null} where {sc, go}
         */
        setGroup(where) {
            const was = people.setGroup(where);
            if (was) {
                send(was, {t: 'o', 'do': 'end', to: was, n: next()});
            }
            controller.sendState();
            applyVoice();
        },

        /**
         * Apply who is heard again (after the voice gained a person, or the room changed).
         */
        refresh() {
            applyVoice();
        },
    };
    return api;
};
