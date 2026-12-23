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
 * What one person may do to another in a live room (the person menu, 0.2.6), and what the room says about them: who is
 * muted for me and who for everyone, who follows whom, which messages and teacher actions are taken.
 *
 * Nothing here is stored: mutes, "hear clearly" and following last for the visit (owner, 2026-12-05). The server
 * decides who is a moderator (roster `moderate`), who the viewer blocked in Moodle messaging (`blocked`) and whom the
 * viewer may message there (`canmessage`, `messageurl`). A moderator may never remove another moderator, and mutes
 * another only where the activity's "Teachers may mute other teachers" is on (owner, 2026-12-05): the menu does not
 * offer it otherwise and every browser ignores it. A muted teacher may unmute themselves; a muted student may not.
 *
 * @module     vrroomruntime_builtin/live/people
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** How long an invitation to a one-to-one talk stands (ms). */
export const INVITE_MS = 60000;

/**
 * Who hears whom in a live room (one-to-one talks, "onetoone1"; group talks at an orb, "group1"; mutes): whether a
 * listener hears a speaker. A one-to-one talk is two people who name each other (ot); its two hear only each other,
 * and nobody else hears them. A group is everyone at the same orb of the same room (groupOf: the same key); its members
 * hear only one another, and nobody else hears them. Everyone else hears everyone else who is in neither. A person a
 * teacher muted for everyone is heard by nobody; a person the listener muted is not heard by the listener.
 *
 * @param {Object} room {talkOf: (peerid) => the partner that person names or null, groupOf: (peerid) => their group's
 *     key ('<room>/<orb>') or null}
 * @param {string} listener Who listens.
 * @param {string} speaker Who speaks.
 * @param {Object} [options] {silenced: Set of peer ids muted for everyone, muted: Set of peer ids the listener muted}
 * @returns {boolean}
 */
export const hears = (room, listener, speaker, options = {}) => {
    if (listener === speaker || (options.silenced && options.silenced.has(speaker))
            || (options.muted && options.muted.has(speaker))) {
        return false;
    }
    const talkOf = room.talkOf || (() => null);
    const groupOf = room.groupOf || (() => null);
    const partner = (who) => {
        const other = talkOf(who);
        return other && talkOf(other) === who ? other : null;
    };
    const mine = partner(listener);
    if (mine) {
        return speaker === mine;
    }
    const group = groupOf(listener);
    if (group) {
        return groupOf(speaker) === group && partner(speaker) === null;
    }
    return partner(speaker) === null && !groupOf(speaker);
};

/** An invitation from the same person is told again only this long after the last one told (ms). */
const INVITE_AGAIN_MS = 10000;

/** That the same person follows me is told once in this time (ms). */
const FOLLOWED_AGAIN_MS = 60000;

/** Messages taken from one person: a burst of this many, then one a second. */
const MESSAGE_BURST = 3;

/** Milliseconds per message once the burst is spent. */
const MESSAGE_EVERY = 1000;

/**
 * The person-menu state of one visitor.
 *
 * @param {Object} options {selfId: () => string|null, isModerator: () => boolean, carries: (feature) => boolean,
 *     teacherMute: () => boolean (the activity's "Teachers may mute other teachers"), oneToOne: () => boolean (its
 *     "One-to-one talks")}
 * @returns {Object}
 */
export const createPeople = (options = {}) => {
    const selfId = typeof options.selfId === 'function' ? options.selfId : () => null;
    const isModerator = typeof options.isModerator === 'function' ? options.isModerator : () => false;
    const carries = typeof options.carries === 'function' ? options.carries : () => true;
    const teacherMute = typeof options.teacherMute === 'function' ? options.teacherMute : () => false;
    const oneToOne = typeof options.oneToOne === 'function' ? options.oneToOne : () => true;
    // One-to-one talks: whom each person names (their state's ot), my own partner, invitations I have from others
    // (peer id => time) and the one I sent ({to, at}).
    const talks = new Map();
    let partner = null;
    const invites = new Map();
    let invited = null;
    // Group talks at orbs ("group1"): where each person is ({sc, go} from their state), and mine.
    const groups = new Map();
    let owngroup = null;
    // Peer id => roster entry ({peerid, name, moderate, blocked, canmessage, messageurl}).
    const roster = new Map();
    // Muted for me only, chosen "hear clearly", muted by a teacher for everyone.
    const muted = new Set();
    const clear = new Set();
    const silenced = new Set();
    let selfsilenced = false;
    // Who muted me for everyone (peer id), shown with the mark.
    let silencedby = null;
    // Whom I follow, and who follows me (their own state's fl names me).
    let following = null;
    const followers = new Set();
    // Message buckets by sender: {tokens, at}.
    const buckets = new Map();
    const lastmoderate = new Map();
    // When a person's invitation, and that they follow me, was last told: peer id => time. One who comes in again has a new
    // peer id, so for them it starts anew, as a mute does.
    const invitetold = new Map();
    const followtold = new Map();

    /**
     * Whether something of a person's is told now, or was told too short a time ago.
     *
     * @param {Map} told When it was last told, by peer id.
     * @param {string} peerid Peer id.
     * @param {number} now Milliseconds.
     * @param {number} again How long it is not told again.
     * @returns {boolean}
     */
    const tells = (told, peerid, now, again) => {
        told.forEach((at, id) => {
            if (now - at >= again) {
                told.delete(id);
            }
        });
        if (told.has(peerid)) {
            return false;
        }
        told.set(peerid, now);
        return true;
    };

    const entry = (peerid) => roster.get(peerid) || null;

    /**
     * The one-to-one talk's button over a person: End with my partner, Invite while I have none.
     *
     * @param {string} peerid Peer id.
     * @returns {string[]}
     */
    const talkActions = (peerid) => {
        if (partner === peerid) {
            return ['endtalk'];
        }
        return oneToOne() && carries('onetoone1') && !partner ? ['invite'] : [];
    };

    /**
     * A teacher's buttons over a person: never removing another teacher, muting one only where the activity allows it.
     *
     * @param {Object} peer Roster entry.
     * @returns {string[]}
     */
    const teacherActions = (peer) => {
        const list = [];
        if (!isModerator()) {
            return list;
        }
        if (carries('moderate1') && (!peer.moderate || teacherMute())) {
            list.push(silenced.has(peer.peerid) ? 'unsilence' : 'silence');
        }
        if (!peer.moderate) {
            list.push('remove');
        }
        return list;
    };

    /**
     * A teacher's mute or unmute naming one person (myself or another), as far as it is allowed; false when refused.
     *
     * @param {string} from The teacher.
     * @param {string} target Peer id named.
     * @param {string} what 'mute', 'unmute', 'remove'.
     * @returns {boolean}
     */
    const applyTargeted = (from, target, what) => {
        const me = selfId();
        const named = target === me ? {moderate: isModerator()} : entry(target);
        const muting = what === 'mute' || what === 'unmute';
        if (!named || (named.moderate && !(muting && teacherMute()))) {
            return false;
        }
        if (!muting) {
            return true;
        }
        if (target === me) {
            selfsilenced = what === 'mute';
            silencedby = selfsilenced ? from : null;
        } else if (what === 'mute') {
            silenced.add(target);
        } else {
            silenced.delete(target);
        }
        return true;
    };

    const api = {
        /**
         * The roster changed: the people in the room with what the server says of each.
         *
         * @param {Object[]} peers Roster entries.
         */
        setRoster(peers) {
            const seen = new Set();
            (Array.isArray(peers) ? peers : []).forEach((peer) => {
                if (peer && typeof peer.peerid === 'string') {
                    seen.add(peer.peerid);
                    roster.set(peer.peerid, Object.assign({}, peer));
                }
            });
            Array.from(roster.keys()).forEach((peerid) => {
                if (!seen.has(peerid)) {
                    api.forget(peerid);
                }
            });
        },

        /**
         * Someone left: forget everything about them (a mute ends with the visit, or theirs).
         *
         * @param {string} peerid Peer id.
         */
        forget(peerid) {
            roster.delete(peerid);
            muted.delete(peerid);
            clear.delete(peerid);
            silenced.delete(peerid);
            followers.delete(peerid);
            talks.delete(peerid);
            groups.delete(peerid);
            invites.delete(peerid);
            if (invited && invited.to === peerid) {
                invited = null;
            }
            if (partner === peerid) {
                partner = null;
            }
            buckets.delete(peerid);
            invitetold.delete(peerid);
            followtold.delete(peerid);
            lastmoderate.delete(peerid);
            if (following === peerid) {
                following = null;
            }
        },

        /**
         * The buttons the menu offers over one person, in order.
         *
         * @param {string} peerid Peer id.
         * @returns {string[]} Of 'follow', 'unfollow', 'message', 'moodlemessage', 'clear', 'normal', 'mute', 'unmute',
         *     'report', 'silence', 'unsilence', 'remove'.
         */
        actionsFor(peerid) {
            const peer = entry(peerid);
            if (!peer || peerid === selfId()) {
                return [];
            }
            const list = [following === peerid ? 'unfollow' : 'follow'];
            if (peer.canmessage && !peer.blocked && carries('message1')) {
                list.push('message');
            }
            if (peer.canmessage && peer.messageurl) {
                list.push('moodlemessage');
            }
            list.push(...talkActions(peerid));
            list.push(clear.has(peerid) ? 'normal' : 'clear');
            list.push(muted.has(peerid) ? 'unmute' : 'mute');
            list.push('report');
            list.push(...teacherActions(peer));
            return list;
        },

        /**
         * The teacher's actions on the whole room ('bring', 'gather': everyone follows me, 'release': stop that).
         *
         * @returns {string[]}
         */
        roomActions() {
            return isModerator() && carries('moderate1') ? ['bring', 'gather', 'release'] : [];
        },

        /**
         * The muted mark over a person: 'everyone' when a teacher muted them (everyone sees it, they too), 'mine' when I
         * muted them (only I see it), else null; a microphone its owner switched off has no mark. For myself (selfId()),
         * 'everyone' when a teacher muted me.
         *
         * @param {string} peerid Peer id, or my own.
         * @returns {string|null}
         */
        mutedMarkFor(peerid) {
            if (peerid === selfId()) {
                return selfsilenced ? 'everyone' : null;
            }
            if (silenced.has(peerid)) {
                return 'everyone';
            }
            return muted.has(peerid) ? 'mine' : null;
        },

        /**
         * Mute or unmute a person for me only.
         *
         * @param {string} peerid Peer id.
         * @param {boolean} on Muted.
         */
        setMuted(peerid, on) {
            if (on) {
                muted.add(peerid);
            } else {
                muted.delete(peerid);
            }
        },

        /**
         * Whether I muted a person.
         *
         * @param {string} peerid Peer id.
         * @returns {boolean}
         */
        isMuted(peerid) {
            return muted.has(peerid);
        },

        /**
         * Hear a person clearly (my choice).
         *
         * @param {string} peerid Peer id.
         * @param {boolean} on Clear.
         */
        setClear(peerid, on) {
            if (on) {
                clear.add(peerid);
            } else {
                clear.delete(peerid);
            }
        },

        /**
         * Whether a person is heard clearly: my choice, while I follow them or they follow me, my one-to-one partner, and
         * the others in my group talk.
         *
         * @param {string} peerid Peer id.
         * @returns {boolean}
         */
        isClear(peerid) {
            const mygroup = api.groupOf(selfId());
            return clear.has(peerid) || following === peerid || followers.has(peerid) || api.partner() === peerid
                || (!!mygroup && api.groupOf(peerid) === mygroup);
        },

        /**
         * Whether I hear a person (one-to-one talks, mutes; hears()).
         *
         * @param {string} peerid Peer id.
         * @returns {boolean}
         */
        hearsPeer(peerid) {
            return hears({talkOf: api.talkOf, groupOf: api.groupOf}, selfId(), peerid, {silenced: silenced, muted: muted});
        },

        /**
         * The group a person is in ('<room>/<orb>', from their state's sc and go; myself: setGroup()), or null.
         *
         * @param {string} peerid Peer id.
         * @returns {string|null}
         */
        groupOf(peerid) {
            const where = peerid === selfId() ? owngroup : groups.get(peerid);
            return where && where.go ? `${where.sc}/${where.go}` : null;
        },

        /**
         * The orb whose group talk I am in ({sc, go}), or null.
         *
         * @returns {Object|null}
         */
        ownGroup() {
            return owngroup ? Object.assign({}, owngroup) : null;
        },

        /**
         * Join the group talk at an orb ({sc: room, go: orb id}) or leave (null). Joining leaves any other group and any
         * one-to-one talk in the same step (the caller sends end to the partner it returns).
         *
         * @param {Object|null} where {sc, go}
         * @returns {string|null} The one-to-one partner left, if any.
         */
        setGroup(where) {
            owngroup = where && where.sc && where.go ? {sc: String(where.sc), go: String(where.go)} : null;
            if (owngroup && partner) {
                const was = partner;
                partner = null;
                return was;
            }
            return null;
        },

        /**
         * The others in my group (peer ids), or [] when I am in none.
         *
         * @returns {string[]}
         */
        groupMembers() {
            const mine = api.groupOf(selfId());
            return mine ? Array.from(roster.keys()).filter((peerid) => api.groupOf(peerid) === mine) : [];
        },

        /**
         * Everyone in each group of the live room: key '<room>/<orb>' => peer ids (myself included), for the teacher's
         * list.
         *
         * @returns {Map<string, string[]>}
         */
        groupsInRoom() {
            const all = new Map();
            [selfId()].concat(Array.from(roster.keys())).forEach((peerid) => {
                const key = peerid ? api.groupOf(peerid) : null;
                if (key) {
                    all.set(key, (all.get(key) || []).concat([peerid]));
                }
            });
            return all;
        },

        /**
         * Whom a person names as their talk partner (myself: my partner), or null.
         *
         * @param {string} peerid Peer id.
         * @returns {string|null}
         */
        talkOf(peerid) {
            if (peerid === selfId()) {
                return partner;
            }
            return talks.get(peerid) || null;
        },

        /**
         * My talk partner while the two of us name each other, or null.
         *
         * @returns {string|null}
         */
        partner() {
            return partner && talks.get(partner) === selfId() ? partner : null;
        },

        /**
         * The talk mark over a person (myself too): they are in a one-to-one talk (with whom is theirs).
         *
         * @param {string} peerid Peer id.
         * @returns {boolean}
         */
        talkMarkFor(peerid) {
            const other = api.talkOf(peerid);
            return !!other && api.talkOf(other) === peerid;
        },

        /**
         * What I name as my partner in my own state (ot), or null.
         *
         * @returns {string|null}
         */
        ownTalk() {
            return partner;
        },

        /**
         * I invite a person to a one-to-one talk: the caller sends {t: 'o', do: 'invite'}.
         *
         * @param {string} peerid Peer id.
         * @param {number} now Milliseconds.
         * @returns {boolean} Whether to send it.
         */
        invite(peerid, now) {
            if (!oneToOne() || partner || !entry(peerid) || peerid === selfId()) {
                return false;
            }
            invited = {to: peerid, at: now};
            return true;
        },

        /**
         * I answer an invitation: true accepts (the caller sends accept and names them in ot), false declines.
         *
         * @param {string} peerid Who invited me.
         * @param {boolean} yes Accept.
         * @param {number} now Milliseconds.
         * @returns {boolean} Whether the invitation still stood.
         */
        answer(peerid, yes, now) {
            const at = invites.get(peerid);
            invites.delete(peerid);
            if (at === undefined || now - at > INVITE_MS || !oneToOne()) {
                return false;
            }
            if (yes) {
                partner = peerid;
                owngroup = null;
                invited = null;
                invites.clear();
            }
            return true;
        },

        /**
         * Whether a person's invitation to talk is still open.
         *
         * @param {string} peerid Peer id.
         * @param {number} now Milliseconds.
         * @returns {boolean}
         */
        isInvitedBy(peerid, now) {
            return invites.has(peerid) && now - invites.get(peerid) <= INVITE_MS && oneToOne();
        },

        /**
         * End my one-to-one talk (or forget the partner I named): the caller sends end and clears ot.
         *
         * @returns {string|null} Whom it was with.
         */
        endTalk() {
            const was = partner;
            partner = null;
            return was;
        },

        /**
         * A one-to-one talk's message to me ("onetoone1").
         *
         * @param {string} peerid Sender.
         * @param {Object} message {t: 'o', do, to, n}
         * @param {number} now Milliseconds.
         * @returns {string|null} What it means: 'invited' (ask me), 'accepted' (we talk now: name them in ot), 'declined',
         *     'ended' (clear ot), or null when ignored, or when an invitation told a moment ago comes again (it is open all
         *     the same).
         */
        acceptTalk(peerid, message, now) {
            const peer = entry(peerid);
            if (!peer || !message || message.to !== selfId() || !oneToOne() || muted.has(peerid)) {
                return null;
            }
            if (message.do === 'invite') {
                if (partner || peer.blocked) {
                    return null;
                }
                invites.set(peerid, now);
                return tells(invitetold, peerid, now, INVITE_AGAIN_MS) ? 'invited' : null;
            }
            if (message.do === 'accept' || message.do === 'decline') {
                if (!invited || invited.to !== peerid || now - invited.at > INVITE_MS) {
                    return null;
                }
                invited = null;
                if (message.do === 'accept') {
                    partner = peerid;
                    owngroup = null;
                    invites.clear();
                    return 'accepted';
                }
                return 'declined';
            }
            if (message.do === 'end' && partner === peerid) {
                partner = null;
                return 'ended';
            }
            return null;
        },

        /**
         * Whether a person is muted for everyone (myself: selfId()).
         *
         * @param {string} peerid Peer id.
         * @returns {boolean}
         */
        isSilenced(peerid) {
            return peerid === selfId() ? selfsilenced : silenced.has(peerid);
        },

        /**
         * Whether what a person shows me (pokes, messages, their speech bubble) is hidden: I muted them.
         *
         * @param {string} peerid Peer id.
         * @returns {boolean}
         */
        isHidden(peerid) {
            return muted.has(peerid);
        },

        /**
         * Start following a person, or stop (null).
         *
         * @param {string|null} peerid Peer id.
         * @returns {boolean} Whether it changed.
         */
        setFollowing(peerid) {
            const next = peerid && entry(peerid) && peerid !== selfId() ? peerid : null;
            if (next === following) {
                return false;
            }
            following = next;
            return true;
        },

        /**
         * Whom I follow, or null.
         *
         * @returns {string|null}
         */
        getFollowing() {
            return following;
        },

        /**
         * Who follows me.
         *
         * @returns {string[]}
         */
        getFollowers() {
            return Array.from(followers);
        },

        /**
         * A person's own state arrived ("follow1"): whom they follow (fl) and whom they told to stop (nf).
         *
         * @param {string} peerid Peer id.
         * @param {Object} state Their state.
         * @param {number} [now] Milliseconds.
         * @returns {{followed: boolean, unfollowed: boolean, stop: boolean}} They started (told once a minute, and not of
         *     somebody I muted or blocked: getFollowers() has them all the same) or stopped following me, and
         *     whether I must stop following them (they listed me in nf, or they left the room I am in is not known here).
         */
        onState(peerid, state, now = Date.now()) {
            const me = selfId();
            const was = followers.has(peerid);
            const follows = !!state && state.fl === me && !!me;
            if (follows) {
                followers.add(peerid);
            } else {
                followers.delete(peerid);
            }
            if (state && state.go) {
                groups.set(peerid, {sc: state.sc, go: state.go});
            } else {
                groups.delete(peerid);
            }
            if (state && state.ot) {
                talks.set(peerid, state.ot);
            } else {
                talks.delete(peerid);
            }
            const stop = following === peerid && !!state && Array.isArray(state.nf) && state.nf.indexOf(me) !== -1;
            if (stop) {
                following = null;
            }
            const told = follows && !was && !muted.has(peerid) && !(entry(peerid) || {}).blocked
                && tells(followtold, peerid, now, FOLLOWED_AGAIN_MS);
            return {followed: told, unfollowed: was && !follows, stop: stop};
        },

        /**
         * Whether a message to me ("message1") is taken: addressed to me, from someone in the room I have not blocked in
         * Moodle messaging and have not muted, a burst of 3 then one a second.
         *
         * @param {string} peerid Sender.
         * @param {Object} message {t: 'm', to, x, n}
         * @param {number} now Milliseconds.
         * @returns {boolean}
         */
        acceptMessage(peerid, message, now) {
            const peer = entry(peerid);
            if (!peer || !message || message.to !== selfId() || peer.blocked || muted.has(peerid)) {
                return false;
            }
            const bucket = buckets.get(peerid) || {tokens: MESSAGE_BURST, at: now};
            bucket.tokens = Math.min(MESSAGE_BURST, bucket.tokens + Math.max(0, now - bucket.at) / MESSAGE_EVERY);
            bucket.at = now;
            buckets.set(peerid, bucket);
            if (bucket.tokens < 1) {
                return false;
            }
            bucket.tokens -= 1;
            return true;
        },

        /**
         * A teacher's action arrived ("moderate1"). Taken only from someone the server lists as a moderator, once per
         * counter, and never against another moderator.
         *
         * @param {string} peerid Sender.
         * @param {Object} action {t: 'x', do, to?, sc?, at?, n}
         * @returns {Object|null} What it means for me: {do, from, to, self (it names me), sc, at}, or null when ignored.
         */
        acceptModerate(peerid, action) {
            // The roster holds only the others: a teacher's own action is recorded with their own id.
            const sender = peerid === selfId() ? {moderate: isModerator()} : entry(peerid);
            if (!sender || !sender.moderate || !action) {
                return null;
            }
            // A muted teacher unmutes themselves (to: their own id): only that.
            if (action.to === peerid) {
                if (action.do !== 'unmute' || lastmoderate.get(peerid) === action.n) {
                    return null;
                }
                lastmoderate.set(peerid, action.n);
                silenced.delete(peerid);
                return {'do': 'unmute', from: peerid, to: peerid, self: false, sc: null, at: null};
            }
            if (lastmoderate.get(peerid) === action.n) {
                return null;
            }
            lastmoderate.set(peerid, action.n);
            const me = selfId();
            const target = action.to || null;
            if (target !== null && !applyTargeted(peerid, target, action.do)) {
                return null;
            }
            if (action.do === 'bring') {
                // Bring everyone here ends every one-to-one talk and group talk.
                partner = null;
                owngroup = null;
                invited = null;
                invites.clear();
            }
            if (isModerator() && (action.do === 'bring' || action.do === 'follow')) {
                // Teachers are not gathered by one another.
                return null;
            }
            return {'do': action.do, from: peerid, to: target, self: target === me, sc: action.sc || null,
                at: action.at || null};
        },

        /**
         * Who muted me for everyone (peer id), or null.
         *
         * @returns {string|null}
         */
        silencedBy() {
            return selfsilenced ? silencedby : null;
        },

        /**
         * I unmuted myself (a teacher, after a teacher muted me: the caller sends the unmute).
         */
        unsilenceSelf() {
            selfsilenced = false;
            silencedby = null;
        },

        /**
         * The name of a person, '' when not in the room.
         *
         * @param {string} peerid Peer id.
         * @returns {string}
         */
        nameOf(peerid) {
            const peer = entry(peerid);
            return peer ? String(peer.name || '') : '';
        },

        /**
         * A person's roster entry (a copy), or null.
         *
         * @param {string} peerid Peer id.
         * @returns {Object|null}
         */
        peer(peerid) {
            const peer = entry(peerid);
            return peer ? Object.assign({}, peer) : null;
        },
    };
    return api;
};
