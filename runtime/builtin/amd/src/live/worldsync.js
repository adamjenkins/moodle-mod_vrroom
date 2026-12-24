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
 * One world for everyone in a live room (0.2.6, "world1"): the physical things, who holds what, plates, doors and
 * fills, and whom each character faces and its gestures.
 *
 * One browser per room is the authority: the driver (live/driver.js, as for the cat). It simulates and sends, every
 * SEND_MS, what changed: the shared state, the holds and the characters first, then the bodies that moved, packed by
 * their encoded size (at most LIMITS.world bytes a message) and at most MESSAGES_PER_TURN messages a turn, the rest
 * kept for the next turns (newest positions, oldest first). Every FULL_MS once the last full snapshot has gone, and
 * at once when someone comes into the room, it sends everything, and marks (f) the message that completes it; an
 * empty heartbeat at least every BEAT_MS says it still drives. A list too long for one message (holds, shared state)
 * goes in parts and is taken when the last part arrives; a newer list of the same kind replaces one still waiting, so
 * at most one of each waits. Bodies are not sent in parts, so their number has no bound here (each message carries
 * what fits). It runs whether or not the room has physical things (a room with only characters shares whom they face).
 *
 * The others show what it sends and send it intents: grab, hold (while holding, every HOLD_MS), drop, put, pour,
 * talk, set (a gesture) and reset. The first grab the authority receives wins; the grabber shows the thing in hand at
 * once and gives it back with a notice if someone else has it (a holds list sent before the grab arrived does not
 * count for LOST_GRACE ms). A holder who left the live room or went to another room drops what it holds at once; one
 * whose link is only down for a moment, or who is silent, after HOLD_TIMEOUT ms.
 *
 * Everything received comes from other people's browsers: the codec has already rebuilt it from known keys within
 * bounds; here, a message counts only for the room it names, the authority's messages only from the browser that is
 * the authority by the shared rule, an intent about a body only from its holder (or a grab of a free body within
 * GRAB_REACH of the grabber, at most MAX_HELD at a time), a held or put thing at most MOVE_REACH from its holder (both
 * SEATED_GRAB_REACH from the head for someone seated, o.seatedHead), a
 * conversation only with a character of the room within TALK_REACH, a gesture only from that character's talker, and
 * a reset only from someone previewing (a teacher). Intents are limited to MAX_INTENTS a second per sender. Reach is
 * measured from where the sender's own pose says it stands. A talker farther than TALK_LEAVE from the character, or
 * gone from the room, loses it; a talker sends its talk again when the authority changes (and every FULL_MS), the authority
 * too, and every browser keeps the list of who talks to and waits for each character (characters.js); the authority's order
 * goes with the shared state (turn:<character>#<place>), so a newcomer and a new authority have the same one. A
 * gesture is sent once, then cleared: a later message or a late joiner does
 * not play it again.
 *
 * This browser is not ready to drive (live controller setNotReady, so the shared driver rule passes it over and it
 * stops driving the room's creatures too) while it is away (its tab hidden, its headset off) and,
 * after it comes into a room or joins the live room, for JOIN_WAIT ms or until the authority's full snapshot has
 * arrived: a newcomer never sends its fresh room over everyone's. While the live room's roster lists someone whose
 * link or first state has not arrived (they may be in this room and drive it), it keeps waiting, up to LINK_WAIT ms,
 * unless it has already driven this room. Alone in the roster (nobody else, or everyone known to be in other rooms) it
 * does not wait at all. A driver that goes away, or to another room, says so (aw) and the others pass it over at once.
 * A browser whose frames are too slow (setSlow) says so too when it drives, and lets a faster one drive; when nobody
 * faster is there it drives anyway (live/driver SLOW_GRACE), so a room of slow devices never freezes.
 * Nor is it ready while its room is still loading (its models, and the physics engine for a room with physical things):
 * what the authority sends meanwhile is not taken (there is no world to put it in yet), and the wait starts again once
 * the room has loaded, for the authority's next full snapshot (it sends one every FULL_MS).
 *
 * Without a live room, or on a transport without "world1" (an older companion), this browser is its own authority.
 *
 * @module     vrroomruntime_builtin/live/worldsync
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {encode, GESTURE_WORD, MAX_WORLD_LIST, MAX_WORLD_PARTS} from 'vrroomruntime_builtin/live/codec';

/** @var {number} How often (ms) the authority sends what changed. */
export const SEND_MS = 100;
/** @var {number} How often (ms) the authority sends everything. */
export const FULL_MS = 2000;
/** @var {number} Longest (ms) the authority stays silent. */
export const BEAT_MS = 400;
/** @var {number} How often (ms) a holder sends where it holds a thing. */
export const HOLD_MS = 66;
/**
 * @var {number} A holder silent this long (ms) drops what it holds: longer than a frame stall or a quick tab switch (the
 * holder's keep-alive, KEEPALIVE_MS, goes on through those), short enough that someone who walked away does not block
 * the others (the Overseer, 2026-12-15; a background tab's timers slow to once a minute after five minutes).
 */
export const HOLD_TIMEOUT = 5000;

/** @var {number} How often (ms) a holder's keep-alive says what it holds, frames or not (keepAlive(), the viewer's timer). */
export const KEEPALIVE_MS = 500;
/**
 * @var {number} How long (ms) a browser new to a room, or to the live room, follows before it may drive, when others are
 *     there: two of the authority's full snapshots and a second more, so one late or long snapshot still arrives first.
 */
export const JOIN_WAIT = 2 * FULL_MS + 1000;
/**
 * @var {number} Longest (ms) a newcomer keeps waiting for someone in the roster whose link or state has not arrived
 *     (the built-in mesh re-creates a link that has not connected after this long: its CONNECT_TIMEOUT).
 */
export const LINK_WAIT = 20000;
/** @var {number} Most intents a second taken from one sender. */
export const MAX_INTENTS = 60;
/**
 * @var {number} Most world messages the authority sends a turn: with SEND_MS, 20 a second, under a companion's sustained
 *     30 a second for world messages and the mesh's 45, with room for what is sent outside a turn (aw).
 */
export const MESSAGES_PER_TURN = 2;
/** @var {number} Most things one visitor holds at once (two hands). */
export const MAX_HELD = 2;
/** @var {number} How far (m) from a visitor's chest a thing they grab may be. */
export const GRAB_REACH = 4;
/** @var {number} How far (m) from a visitor's chest they may hold or put a thing. */
export const MOVE_REACH = 4;
/**
 * @var {number} How far (m) from a seated visitor's head they may grab, hold or put a thing: carry.js SEATED_REACH (1.2)
 *     and a margin for the pose's age and rounding.
 */
export const SEATED_GRAB_REACH = 1.5;
/** @var {number} How far (m) from a character a visitor may be to talk to it: as far as the bubble stays open, and a margin. */
export const TALK_REACH = 4.75;
/**
 * @var {number} A talker farther than this (m) from the character loses it (beyond the bubble's own 4.5 m, at which
 *     the talker's browser ends the talk itself, with room for a pose a moment late).
 */
export const TALK_LEAVE = 6;
/** @var {number} How long (ms) a thing just taken here is kept although the authority's holds do not name it yet. */
export const LOST_GRACE = 1500;
/** @var {number} Height (m) of the chest above the feet, where reach is measured from. */
const CHEST = 1.2;
/** @var {number} A sequence number as long as any, to measure a message before it is sent. */
const LONGEST_N = 2147483646;

/**
 * Whether a peer listed in the live room counts as someone whose link or first state has not arrived and who may be in
 * a room (live controller unlinkedPeerIdsIn): not when linked with a state, nor when its last state put it in another
 * room; one never linked at all (no state ever) stops counting once listed for LINK_WAIT ms (a link blocked on a
 * school network would otherwise hold every room entry for LINK_WAIT).
 *
 * @param {Object} peer Transport peer {peerid, connected}.
 * @param {Object|null} state Its last state, or null when none has arrived.
 * @param {number} firstseen When it was first listed (ms, 0 when not known).
 * @param {string} sceneid The room.
 * @param {number} t Now (ms).
 * @returns {boolean}
 */
export const unlinkedIn = (peer, state, firstseen, sceneid, t) => {
    if (peer.connected !== false && state) {
        return false;
    }
    if (state) {
        return state.sc === sceneid;
    }
    return !(firstseen > 0) || t - firstseen < LINK_WAIT;
};

/**
 * Who holds what, per other visitor, for their avatars: the visitors whose list changed since the last call (another
 * thing, or the same key with a new Object3D after a reset or a rebuild), and [] for those who now hold nothing.
 *
 * @param {Map} told Peer id → [{key, object}] as last told; updated in place.
 * @param {Array[]} holds [[key, holder]] (physics.holds(); 'me' and '' are left out).
 * @param {Function} objectOf key → the thing's Object3D, or null.
 * @returns {Array[]} [[peerid, [{key, object, hand}]]], at most MAX_HELD each, by key; hand is null (not sent).
 */
export const heldChanges = (told, holds, objectOf) => {
    const now = new Map();
    holds.slice().sort((a, b) => String(a[0]).localeCompare(String(b[0]))).forEach(([key, holder]) => {
        const object = holder && holder !== 'me' ? objectOf(key) : null;
        if (!object) {
            return;
        }
        const list = now.get(holder) || [];
        if (list.length < MAX_HELD) {
            list.push({key: key, object: object, hand: null});
        }
        now.set(holder, list);
    });
    const out = [];
    now.forEach((list, peer) => {
        const was = told.get(peer) || [];
        if (was.length !== list.length || list.some((h, i) => was[i].key !== h.key || was[i].object !== h.object)) {
            out.push([peer, list]);
        }
    });
    told.forEach((was, peer) => {
        if (!now.has(peer) && was.length) {
            out.push([peer, []]);
        }
    });
    told.clear();
    now.forEach((list, peer) => told.set(peer, list));
    return out;
};

/**
 * Split a list into chunks.
 *
 * @param {Array} list
 * @param {number} size
 * @returns {Array[]}
 */
export const chunks = (list, size) => {
    const out = [];
    for (let i = 0; i < list.length; i += size) {
        out.push(list.slice(i, i + size));
    }
    return out;
};

/**
 * Pack a list into as few parts as fit a world message each (encoded, at most LIMITS.world bytes and MAX_WORLD_LIST
 * entries). An entry that does not fit even alone is left out (the codec bounds every entry, so none is that large).
 *
 * @param {Function} fits (entries) => whether a message with these entries encodes
 * @param {Array} list
 * @returns {Array[]}
 */
export const pack = (fits, list) => {
    const parts = [];
    let current = [];
    list.forEach((entry) => {
        const next = current.concat([entry]);
        if (next.length <= MAX_WORLD_LIST && fits(next)) {
            current = next;
            return;
        }
        if (current.length) {
            parts.push(current);
        }
        current = fits([entry]) ? [entry] : [];
    });
    if (current.length) {
        parts.push(current);
    }
    return parts;
};

/**
 * @var {number} The server second (2026-01-01 00:00 UTC) a room's shared day start is counted from (room:day): the
 * codec takes integers up to 1e9 only.
 */
export const DAY_EPOCH = 1767225600;

/**
 * @var {number} Seconds by which someone's hold on a day must be older than the driver's before the driver takes it from
 * them (room:dayclaim): the two are counted on different machines a message apart.
 */
export const DAY_CLAIM_MARGIN = 2;

/**
 * @var {RegExp} The keys of set intents that carry someone's part in the room's shared values (DESIGN-shared-state §3):
 * madd/mset/mdec a room meter, tadd a room task, tp the sender's time pressure, ev an event of theirs the room's rules
 * share, bolt lightning their story called (strikeroom.js).
 */
export const SHARED_INTENT = /^(madd|mset|mdec|tadd|tp|ev|bolt):/;

/**
 * The shared state of a room as world message keys: plates down, fills, pieces the room's rules used up (used:, so
 * everyone in a live room sees a log put on the fire gone, not only the browser whose rules used it), a version that is
 * always there (so an empty state is still a state) and, in a room whose day cycles, the server second its day counts
 * from (room:day, after DAY_EPOCH), so everyone in a live room sees the same time of day, with how long that day has
 * been held in the live room (room:dayage, seconds: someone there longer keeps theirs, and the driver takes it).
 *
 * @param {Object} state physics state() {plates, fills, used}
 * @param {number} version
 * @param {number|null} [day] The server second the room's day counts from, or null.
 * @param {number|null} [age] Seconds the day has been held in the live room, or null.
 * @returns {Object}
 */
export const stateKeys = (state, version, day = null, age = null) => {
    const out = {'room:v': version};
    const since = Number.isFinite(day) ? Math.round(day) - DAY_EPOCH : -1;
    if (since >= 0 && since <= 1e9) {
        out['room:day'] = since;
        if (Number.isFinite(age) && age >= 0 && age <= 1e9) {
            out['room:dayage'] = Math.round(age);
        }
    }
    Object.keys(state.plates || {}).forEach((id) => {
        out['plate:' + id] = true;
    });
    Object.keys(state.fills || {}).forEach((key) => {
        out['fill:' + key] = state.fills[key];
    });
    Object.keys(state.used || {}).forEach((key) => {
        out['used:' + key] = true;
    });
    return out;
};

/**
 * The server second a room's day counts from, from world message keys, or null.
 *
 * @param {Object} s
 * @returns {number|null}
 */
export const dayFromKeys = (s) => {
    const v = s ? s['room:day'] : null;
    return Number.isInteger(v) && v >= 0 ? DAY_EPOCH + v : null;
};

/**
 * How long the room's day has been held in the live room (seconds), from world message keys, or null.
 *
 * @param {Object} s
 * @returns {number|null}
 */
export const dayAgeFromKeys = (s) => {
    const v = s ? s['room:dayage'] : null;
    return Number.isInteger(v) && v >= 0 ? v : null;
};

/**
 * The physics state from world message keys (maps without a prototype: a thing may be called "constructor").
 *
 * @param {Object} s
 * @returns {Object} {plates, fills, used}
 */
export const stateFromKeys = (s) => {
    const out = {plates: Object.create(null), fills: Object.create(null), used: Object.create(null)};
    Object.keys(s || {}).forEach((key) => {
        const colon = key.indexOf(':');
        const kind = key.slice(0, colon);
        const id = key.slice(colon + 1);
        if (kind === 'plate' && s[key] === true) {
            out.plates[id] = 1;
        } else if (kind === 'fill' && Number.isInteger(s[key]) && s[key] > 0) {
            out.fills[id] = s[key];
        } else if (kind === 'used' && s[key] === true) {
            out.used[id] = 1;
        }
    });
    return out;
};

/**
 * Create the world sync of a viewer.
 *
 * Options: physics (physics.js API or null; a room without physical things has none loaded); characters
 * (characters.js API: sharedState(), applyShared(list, self), setTalker(id, who, on),
 * showGesture(id, word, who), knows(id), talkable(id), placeOf(id),
 * talkerOf(id), keepTalkers(keep), turnKeys(), applyTurns(state, self), lead(id, who, place)); live() → the live controller or null
 * (isJoined(), sharesWorld(),
 * worldDriver(sceneid), selfId(), selfKind(), peerKind(peerid), sendWorld(message), peersIn(sceneid),
 * peerIdsIn(sceneid), unlinkedPeerIdsIn(sceneid), joinedAt(), setNotReady(on)); sceneid() → the room; whereIs(peerid)
 * → that visitor's feet [x, y, z] in the room's frame, or null; seatedHead(peerid) (optional) → that visitor's head
 * [x, y, z] while seated, else null; now() → ms (default Date.now); onLost(key, holder) (a
 * thing this visitor took is someone else's, holder '' nobody's); onHeld(peerid, [{key, object, hand}]) (what another
 * visitor holds changed, [] for nothing: heldChanges); onReset() (the room was reset: reload its things);
 * dayStart() → the server second this browser counts the room's day from, or null (no day cycle), sent when it drives;
 * onDayStart(second) (the room's day start, taken by everyone: the driver's, or an older one someone there held first,
 * which the driver takes from them);
 * onUseUp(piece, seconds) (the authority: someone's rules used a piece up, 0 seconds for never: use it up here, so its
 * state's used says so); sharedKeys() → the room's shared values as state keys (the authority sends them); onShared(peerid,
 * key, value) (the authority: someone's part in them, SHARED_INTENT); onSharedState(s) (everyone: the authority's state);
 * loaded() → whether the room this browser is in has loaded (its models and, with physical things, its physics; absent:
 * always).
 *
 * @param {Object} o
 * @returns {Object}
 */
export const createWorldSync = (o) => {
    const now = typeof o.now === 'function' ? o.now : () => Date.now();
    let counter = 0;
    let version = 0;
    // Whether this room's version is known yet (the first one heard is the room's, not a reset).
    let versionknown = false;
    let lastsent = 0;
    let lastfull = 0;
    let lastbeat = 0;
    let lastholdsent = 0;
    // When the frames last ran (ms): the keep-alive notes a stall.
    let lastframe = 0;
    let lastholds = '';
    // What the avatars were last told each other visitor holds (heldChanges).
    const toldheld = new Map();
    let laststate = '';
    let lastchars = '';
    let lastothers = 0;
    let enteredat = now();
    let snapshotseen = false;
    // Whether a whole shared state list has arrived since this browser came into the room.
    let stateseen = false;
    // When this browser, waiting, last saw someone listed whose link or state had not arrived (ms, 0: never).
    let lastunlinked = 0;
    // Whether this browser has driven the room it is in, and the live room's join time (joinedAt) when it did.
    let drove = false;
    let drovejoin = 0;
    // When this browser began to hold the day it shows (ms, now() clock), and in which join of the live room; and when
    // it last told the driver it holds an older one.
    let heldfrom = 0;
    let heldjoin = -1;
    let claimedat = -Infinity;
    let away = false;
    let wasauthority = true;
    // Whether this browser has seen its room loaded since it came into it (the wait starts again when it has).
    const hasloaded = typeof o.loaded === 'function';
    let loadedseen = !hasloaded;
    // Messages waiting to be sent ({field, m}: at most one list of each field), and moved bodies waiting (key → newest
    // entry, oldest first).
    const outbox = [];
    const pending = new Map();
    // The full snapshot being sent: whether its last message is still to go, and its bodies not yet sent.
    let fullopen = false;
    const fullkeys = new Set();
    // The characters this visitor talks to, and when and to which authority it last said so.
    const mytalks = new Set();
    let talkdriver = '';
    let talksent = 0;
    // Whether the world was shared at the last frame.
    let wasshared = false;
    // Lists arriving in parts: {count, next, items}.
    const parts = {h: null, s: null};
    // Holder's last word (ms) per held body, for bodies others hold (the authority's bookkeeping).
    const heardhold = new Map();
    // When this visitor took each thing it holds (ms).
    const taken = new Map();
    // What this visitor (a follower) let go of that the driver's holds still name it as holding: the put or drop intent,
    // sent again with its holds until they stop naming it (an intent the driver got while it was not the authority, its
    // tab hidden or mid hand-over, was dropped, and its holds took the thing back into this visitor's hands here: VR
    // Companion's b6, cm 1292, the put that never took).
    const released = new Map();
    // What happened to holds here, newest last (for the test hook: why a hold went): [ms, what, key, who].
    const events = [];
    const note = (what, key, who) => {
        events.push([now(), what, key, who || '']);
        if (events.length > 60) {
            events.shift();
        }
    };
    // Intents per sender in the current second.
    const intentcount = new Map();
    let intentsecond = 0;
    // Gestures played by characters here, numbered so a repeat is a new one.
    // From a number of this browser's own: counted from 0 by everyone, two people's first gestures had the same word, and who
    // had just seen the one took the other for it.
    let gesturecount = Math.floor(Math.random() * 1000);
    const gestures = new Map();

    const live = () => (typeof o.live === 'function' ? o.live() : null);
    const loaded = () => !hasloaded || !!o.loaded();
    const chars = (method) => (o.characters && typeof o.characters[method] === 'function' ? o.characters : null);

    /**
     * When this browser joined the live room (ms, 0 when not joined).
     *
     * @returns {number}
     */
    const joinedAt = () => {
        const l = live();
        return l && typeof l.joinedAt === 'function' ? Number(l.joinedAt()) || 0 : 0;
    };

    /**
     * The others listed in the live room whose link or first state has not arrived (they may be in this room).
     *
     * @returns {Set<string>}
     */
    const unlinkedIds = () => {
        const l = live();
        return new Set(l && typeof l.unlinkedPeerIdsIn === 'function' ? l.unlinkedPeerIdsIn(o.sceneid()) : []);
    };

    /**
     * Whether this browser shares a world with others now.
     *
     * @returns {boolean}
     */
    const sharing = () => {
        const l = live();
        return !!(l && l.isJoined() && l.sharesWorld());
    };

    /**
     * Whether this browser is still new to the room or to the live room and has not had the room from its authority.
     *
     * @returns {boolean}
     */
    const waiting = () => {
        const l = live();
        if (!l) {
            return false;
        }
        if (!loaded()) {
            // Still loading: nothing to drive, and nothing taken from the authority yet.
            loadedseen = false;
            return true;
        }
        if (!loadedseen) {
            // Just loaded: the wait for the room starts now (a load may take longer than any wait).
            loadedseen = true;
            enteredat = now();
        }
        const joined = joinedAt();
        if (snapshotseen || (drove && drovejoin === joined)) {
            return false;
        }
        const scene = o.sceneid();
        const others = typeof l.peerIdsIn === 'function' ? l.peerIdsIn(scene).length : 0;
        const unlinked = typeof l.unlinkedPeerIdsIn === 'function' ? l.unlinkedPeerIdsIn(scene).length : 0;
        if (!others && !unlinked) {
            // Alone: nobody's room to take, so no wait (a lone visitor's things fall at once).
            return false;
        }
        const t = now();
        if (unlinked) {
            lastunlinked = t;
        }
        const since = t - Math.max(enteredat, joined);
        if (since < JOIN_WAIT) {
            return true;
        }
        // Someone listed whose link or state has not arrived may be this room's driver: wait for them, and for
        // JOIN_WAIT after the last one arrived (its full snapshot follows); a snapshot begun (its state has come) is
        // waited for to its end however many bodies it has; but never past LINK_WAIT.
        return since < LINK_WAIT && (unlinked > 0 || t - lastunlinked < JOIN_WAIT || stateseen);
    };

    /**
     * Whether this browser may drive now; tells the live controller, so the shared rule passes it over when not.
     *
     * @returns {boolean}
     */
    const ready = () => {
        const on = !away && !waiting();
        const l = live();
        if (l && typeof l.setNotReady === 'function') {
            l.setNotReady(!on);
        }
        return on;
    };

    /**
     * Whether this browser is the room's authority now.
     *
     * @returns {boolean}
     */
    const isAuthority = () => {
        if (!sharing()) {
            return true;
        }
        if (!ready()) {
            return false;
        }
        const l = live();
        return l.worldDriver(o.sceneid()) === l.selfId();
    };

    /**
     * Whether a message with these fields fits the codec.
     *
     * @param {Object} fields
     * @returns {boolean}
     */
    const fits = (fields) => encode('state', Object.assign({t: 'w', sc: o.sceneid(), n: LONGEST_N, f: 1,
        pt: [MAX_WORLD_PARTS - 1, MAX_WORLD_PARTS]}, fields)) !== null;

    /**
     * Send a world message for the current room.
     *
     * @param {Object} fields
     */
    const send = (fields) => {
        const l = live();
        if (!l) {
            return;
        }
        counter = (counter + 1) % 2147483647;
        l.sendWorld(Object.assign({t: 'w', sc: o.sceneid(), n: counter}, fields));
    };

    /**
     * Queue a list field in as many messages as it needs (with pt when more than one), in place of a list of the same
     * field still waiting (each is the whole list, so the newer one is all that counts; a receiver halfway through the
     * older one starts again at the new part 0). A list that would need more than MAX_WORLD_PARTS parts is cut to
     * that many (its last entries are left out: about 64,000 holds or state keys, far beyond any room), so every part
     * sent is valid.
     *
     * @param {string} field 'h', 's' or 'c'
     * @param {Array} list Entries (for 's', [key, value] pairs).
     */
    const queueList = (field, list) => {
        const wrap = (entries) => (field === 's' ? Object.fromEntries(entries) : entries);
        const packed = pack((entries) => fits({[field]: wrap(entries)}), list).slice(0, MAX_WORLD_PARTS);
        if (!packed.length) {
            packed.push([]);
        }
        for (let i = outbox.length - 1; i >= 0; i--) {
            if (outbox[i].field === field) {
                outbox.splice(i, 1);
            }
        }
        packed.forEach((entries, i) => {
            const m = {[field]: wrap(entries)};
            if (packed.length > 1) {
                m.pt = [i, packed.length];
            }
            outbox.push({field: field, m: m});
        });
    };

    /**
     * The holds list with this visitor's own as its peer id.
     *
     * @returns {Array[]}
     */
    const holdsOut = () => {
        const self = live() ? live().selfId() : '';
        return o.physics ? o.physics.holds().map(([k, h]) => [k, h === 'me' ? self : h]).filter((h) => h[1]) : [];
    };

    /**
     * The characters' shared state, with their gestures (none in a full snapshot: a late joiner sees no old one).
     *
     * @param {boolean} full
     * @returns {Array[]}
     */
    const charactersOut = (full) => {
        if (!chars('sharedState')) {
            return [];
        }
        const self = live() ? live().selfId() : '';
        return o.characters.sharedState().map(([k, yaw, face]) => [k, yaw, face === 'me' ? self : face,
            full ? '' : gestures.get(k) || '']);
    };

    /**
     * The room's shared state as message keys: the physical state, the day, and the room's shared values (room meters,
     * room tasks: sharedKeys(), DESIGN-shared-state §3).
     *
     * @param {boolean} withage Whether the day's age goes with it.
     * @returns {Object}
     */
    const roomState = (withage) => {
        const out = stateKeys(o.physics ? o.physics.state() : {}, version, dayOut(), withage ? dayAge() : null);
        const extra = typeof o.sharedKeys === 'function' ? o.sharedKeys() : null;
        Object.keys(extra || {}).forEach((key) => {
            out[key] = extra[key];
        });
        const order = chars('turnKeys') ? o.characters.turnKeys() : {};
        const self = live() ? live().selfId() : '';
        Object.keys(order).forEach((key) => {
            out[key] = order[key] === 'me' ? self : order[key];
        });
        return out;
    };

    /**
     * Queue everything: the state, the holds, the characters, and every body; the message that completes it is marked
     * full (f), so a newcomer counts the room as had only once all of it has arrived.
     */
    const queueFull = () => {
        const st = roomState(true);
        queueList('s', Object.entries(st));
        queueList('h', holdsOut());
        const c = charactersOut(true);
        if (c.length) {
            queueList('c', c);
        }
        fullkeys.clear();
        (o.physics ? o.physics.changes(true) : []).forEach((b) => {
            pending.set(b[0], b);
            fullkeys.add(b[0]);
        });
        fullopen = true;
        lastholds = JSON.stringify(holdsOut());
        laststate = JSON.stringify(st);
        // Gestures not sent yet go in the next change (the full snapshot carries none).
        lastchars = JSON.stringify(c);
    };

    /**
     * Queue what changed since the last turn.
     */
    const queueChanges = () => {
        const holds = holdsOut();
        const h = JSON.stringify(holds);
        if (h !== lastholds) {
            queueList('h', holds);
            lastholds = h;
        }
        if (o.physics || typeof o.sharedKeys === 'function' || chars('turnKeys')) {
            // A change of the state, not the day's age (which grows every second), sends it; the age goes with it.
            const s = JSON.stringify(roomState(false));
            if (s !== laststate) {
                queueList('s', Object.entries(roomState(true)));
                laststate = s;
            }
        }
        const list = charactersOut(false);
        const c = JSON.stringify(list);
        if (c !== lastchars && list.length) {
            queueList('c', list);
            lastchars = c;
        }
        (o.physics ? o.physics.changes(false) : []).forEach((b) => {
            // A body already waiting keeps its place in the queue with its newest position.
            pending.set(b[0], b);
        });
    };

    /**
     * The waiting bodies that fit the next message, oldest first: packing stops at the first that does not fit (or at
     * MAX_WORLD_LIST), so a turn measures a message's worth, not the whole queue.
     *
     * @returns {Array[]}
     */
    const nextBodies = () => {
        const out = [];
        for (const b of pending.values()) {
            if (out.length >= MAX_WORLD_LIST || !fits({b: out.concat([b])})) {
                break;
            }
            out.push(b);
        }
        return out;
    };

    /**
     * Send up to MESSAGES_PER_TURN messages: queued lists first, then waiting bodies; the full snapshot's mark (f) on
     * the message that sends its last body, or alone when it had none; a heartbeat when nothing else.
     *
     * @param {number} t ms
     */
    const flush = (t) => {
        let sent = 0;
        while (sent < MESSAGES_PER_TURN) {
            if (outbox.length) {
                const item = outbox.shift();
                if (item.field === 'c') {
                    // A gesture is sent once: the next change and a late joiner do not play it again.
                    item.m.c.forEach(([k, , , g]) => {
                        if (g && gestures.get(k) === g) {
                            gestures.delete(k);
                        }
                    });
                }
                send(item.m);
            } else if (fullopen && !fullkeys.size) {
                fullopen = false;
                send({f: 1});
            } else if (pending.size) {
                const first = nextBodies();
                if (!first.length) {
                    // One that does not fit even alone (the codec bounds every entry, so none should): left out.
                    const key = pending.keys().next().value;
                    pending.delete(key);
                    fullkeys.delete(key);
                    continue;
                }
                first.forEach((b) => {
                    pending.delete(b[0]);
                    fullkeys.delete(b[0]);
                });
                const m = {b: first};
                if (fullopen && !fullkeys.size) {
                    fullopen = false;
                    m.f = 1;
                }
                send(m);
            } else {
                break;
            }
            sent++;
        }
        if (sent) {
            lastbeat = t;
        } else if (t - lastbeat >= BEAT_MS) {
            send({});
            lastbeat = t;
        }
    };

    /**
     * Where a character stands for those who talk to it, or null (an older characters module has only placeOf()).
     *
     * @param {string} id
     * @returns {number[]|null}
     */
    const talkPlace = (id) => {
        if (chars('talkPlaceOf')) {
            return o.characters.talkPlaceOf(id);
        }
        return chars('placeOf') ? o.characters.placeOf(id) : null;
    };

    /**
     * Forget those who talked to a character, or waited to, and left the room or walked away.
     *
     * @param {Set} present The peers in this room.
     * @param {Set} unlinked Those whose link is down.
     */
    const forgetTalkers = (present, unlinked) => {
        if (!chars('keepTalkers')) {
            return;
        }
        o.characters.keepTalkers((who, id) => {
            if (!present.has(who)) {
                // Gone or in another room; a link down for a moment keeps it (the talker says so again).
                return unlinked.has(who);
            }
            const chest = chestOf(who);
            const at = talkPlace(id);
            return !chest || !at || Math.hypot(at[0] - chest[0], at[2] - chest[2]) <= TALK_LEAVE;
        });
    };

    /**
     * The peers in this room now.
     *
     * @returns {Set}
     */
    const presentIds = () => {
        const l = live();
        return new Set(l && typeof l.peerIdsIn === 'function' ? l.peerIdsIn(o.sceneid()) : []);
    };

    /**
     * Holders who left the live room or went to another room give back what they held at once; holders whose link is
     * down or who are quiet drop it after HOLD_TIMEOUT ms; talkers who left or walked away are forgotten (forgetTalkers()).
     *
     * @param {number} t ms
     */
    const releaseGone = (t) => {
        const present = presentIds();
        const unlinked = unlinkedIds();
        forgetTalkers(present, unlinked);
        if (!o.physics) {
            return;
        }
        o.physics.holds().forEach(([key, holder]) => {
            if (holder === 'me') {
                return;
            }
            if (!present.has(holder) && !unlinked.has(holder)) {
                heardhold.delete(key);
                note('released: holder not here', key, holder);
                o.physics.release(key, {});
            } else if (!heardhold.has(key)) {
                // Held before this browser became the authority: the clock starts now.
                heardhold.set(key, t);
            }
        });
        heardhold.forEach((at, key) => {
            const body = o.physics.get(key);
            if (!body || !body.holder || body.holder === 'me') {
                heardhold.delete(key);
            } else if (t - at > HOLD_TIMEOUT) {
                heardhold.delete(key);
                note('released: holder silent', key, body.holder);
                o.physics.release(key, {});
            }
        });
    };

    /**
     * The authority's turn: send what changed.
     *
     * @param {number} t ms
     */
    const authorityTurn = (t) => {
        releaseGone(t);
        // Someone came in: they get everything now, not at the next full snapshot.
        const l = live();
        const others = l ? l.peersIn(o.sceneid()) : 0;
        if (others > lastothers) {
            lastfull = 0;
        }
        lastothers = others;
        // A full snapshot at once when asked for (lastfull 0), else every FULL_MS once the last one has gone.
        if (lastfull === 0 || (t - lastfull >= FULL_MS && !fullopen)) {
            lastfull = t;
            lastsent = t;
            queueFull();
        } else if (t - lastsent >= SEND_MS) {
            lastsent = t;
            queueChanges();
        } else {
            return;
        }
        flush(t);
    };

    /**
     * A visitor talking to characters says so again when the authority changes, and every FULL_MS (someone who came since
     * does not know who talks to whom), the authority too: whoever drives next has heard of its talk.
     *
     * @param {number} t ms
     */
    const talkTurn = (t) => {
        if (!mytalks.size) {
            return;
        }
        const driver = live().worldDriver(o.sceneid());
        if (driver === talkdriver && t - talksent < FULL_MS) {
            return;
        }
        talkdriver = driver;
        talksent = t;
        send({i: Array.from(mytalks).slice(0, MAX_WORLD_LIST).map((id) => ['talk', id, 1])});
    };

    /**
     * A follower's turn: say where it holds what it holds.
     *
     * @param {number} t ms
     */
    const followerTurn = (t) => {
        if (!o.physics || t - lastholdsent < HOLD_MS) {
            return;
        }
        sendHolds(t);
    };

    /**
     * Say where this visitor holds what it holds (each frame's follower turn, and the keep-alive between frames).
     *
     * @param {number} t ms
     */
    const sendHolds = (t) => {
        const mine = o.physics.holds().filter(([, h]) => h === 'me');
        if (!mine.length && !released.size) {
            return;
        }
        if (mine.length && lastholdsent && t - lastholdsent > 1000) {
            note('holds sent again after ' + Math.round(t - lastholdsent) + ' ms', mine[0][0], '');
        }
        lastholdsent = t;
        // A grab the driver's holds have not named yet goes again with each hold (a grab sent once and lost on the way
        // left the taker holding it alone until LOST_GRACE, then without it: a helper's hands came off with it).
        const unsure = mine.filter(([k]) => taken.has(k)).map(([k]) => ['grab', k]);
        // So does a put or drop their holds still name it for (only the holder's counts: once taken, a repeat is nothing).
        send({i: unsure.concat(Array.from(released.values()), mine.map(([k]) => {
            const b = o.physics.get(k);
            const p = b.object.position;
            const q = b.object.quaternion;
            return ['hold', k, p.x, p.y, p.z, q.x, q.y, q.z, q.w];
        }))});
    };

    /**
     * Whether another intent from a sender may be taken this second.
     *
     * @param {string} peerid
     * @returns {boolean}
     */
    const intentAllowed = (peerid) => {
        const second = Math.floor(now() / 1000);
        if (second !== intentsecond) {
            intentsecond = second;
            intentcount.clear();
        }
        const n = (intentcount.get(peerid) || 0) + 1;
        intentcount.set(peerid, n);
        return n <= MAX_INTENTS;
    };

    /**
     * A visitor's chest, from their feet (the room's frame), or null when not known.
     *
     * @param {string} peerid
     * @returns {number[]|null}
     */
    const chestOf = (peerid) => {
        const feet = typeof o.whereIs === 'function' ? o.whereIs(peerid) : null;
        return Array.isArray(feet) && feet.length === 3 && feet.every(Number.isFinite)
            ? [feet[0], feet[1] + CHEST, feet[2]] : null;
    };

    /**
     * Why a grab was refused (the hold log's words).
     *
     * @param {number[]|null} chest
     * @param {number} holding how many the sender holds
     * @param {string} holder who holds the piece
     * @param {string} peerid the sender
     * @returns {string}
     */
    const refusal = (chest, holding, holder, peerid) => {
        if (!chest) {
            return 'grab refused: no chest';
        }
        if (holding >= MAX_HELD) {
            return 'grab refused: hands full';
        }
        return holder && holder !== peerid ? 'grab refused: held by ' + holder : 'grab refused: out of reach';
    };

    /**
     * Where a sender's reach is measured from and how far: seated, from the head and short (a table, SEATED_GRAB_REACH);
     * standing, from the chest (GRAB_REACH, MOVE_REACH).
     *
     * @param {string} peerid
     * @returns {Array} [point [x, y, z] or null, grab reach, move reach]
     */
    const reachOf = (peerid) => {
        const head = typeof o.seatedHead === 'function' ? o.seatedHead(peerid) : null;
        if (Array.isArray(head) && head.length === 3 && head.every(Number.isFinite)) {
            return [head, SEATED_GRAB_REACH, SEATED_GRAB_REACH];
        }
        return [chestOf(peerid), GRAB_REACH, MOVE_REACH];
    };

    /**
     * A point brought within reach of a chest.
     *
     * @param {number[]} chest
     * @param {number[]} p
     * @param {number} reach
     * @returns {number[]}
     */
    const within = (chest, p, reach) => {
        const d = [p[0] - chest[0], p[1] - chest[1], p[2] - chest[2]];
        const length = Math.hypot(d[0], d[1], d[2]);
        if (length <= reach) {
            return p.slice(0, 3);
        }
        return d.map((c, i) => chest[i] + c * reach / length);
    };

    /**
     * Take a gesture a character made to the visitor talking to it (the authority only): passed on to the others, and played
     * here too, as nobody sends it back to this browser.
     *
     * @param {string} peerid
     * @param {Array} intent ['set', 'gesture:<id>', the numbered word]
     */
    const applyGesture = (peerid, intent) => {
        const [, key, value] = intent;
        const id = key.indexOf('gesture:') === 0 ? key.slice(8) : '';
        const led = chars('ledTo') && id ? o.characters.ledTo(id) : '';
        if (led && led !== peerid) {
            // On its way with someone else.
            return;
        }
        // A gesture word, of a character of this room, from the one talking to it.
        if (id && typeof value === 'string' && GESTURE_WORD.test(value) && /-[0-9]{1,3}$/.test(value)
                && chars('knows') && o.characters.knows(id) && chars('talkerOf') && o.characters.talkerOf(id) === peerid) {
            gestures.set(id, value);
            if (chars('showGesture')) {
                o.characters.showGesture(id, value, peerid);
            }
        }
    };

    /**
     * Show the gestures in a message sent while the driver changes hands, which nobody takes as the driver: the sender does
     * not know it, or another browser, drives. Two slow browsers can differ for seconds (3.7 s in VR Assign's log,
     * 2026-12-22). Only a gesture made to the sender; whoever has seen it already does not see it again.
     *
     * @param {string} peerid The sender.
     * @param {Object} m The message.
     */
    const showStray = (peerid, m) => {
        if (!chars('showGesture') || !chars('knows')) {
            return;
        }
        const said = (m.c || []).filter((c) => c[2] === peerid).map((c) => [c[0], c[3]])
            .concat((m.i || []).filter((i) => i[0] === 'set' && String(i[1]).startsWith('gesture:'))
                .map((i) => [i[1].slice(8), i[2]]));
        said.forEach(([id, word]) => {
            const talker = chars('talkerOf') ? o.characters.talkerOf(id) : '';
            if (typeof word === 'string' && GESTURE_WORD.test(word) && o.characters.knows(id) && (!talker || talker === peerid)) {
                o.characters.showGesture(id, word, peerid);
            }
        });
    };

    /**
     * Carry out a gesture intent (the authority only) or a talk intent (every browser: they all keep the same list).
     *
     * @param {string} peerid
     * @param {Array} intent
     */
    const applyCharacterIntent = (peerid, intent) => {
        const verb = intent[0];
        if (verb === 'set') {
            applyGesture(peerid, intent);
            return;
        }
        const id = intent[1];
        // Any character of the room, a patrolling one too (it stays for its talker); an older characters module says
        // only knows().
        const talkable = chars('talkable') ? o.characters.talkable(id) : chars('knows') && o.characters.knows(id);
        if (!chars('setTalker') || !talkable) {
            return;
        }
        if (intent[2] === 1) {
            const chest = chestOf(peerid);
            const at = talkPlace(id);
            if (!chest || !at || Math.hypot(at[0] - chest[0], at[2] - chest[2]) > TALK_REACH) {
                return;
            }
        }
        o.characters.setTalker(id, peerid, intent[2] === 1);
    };

    /**
     * A piece someone's rules used up (use:<piece>, the seconds until it comes back, 0 never): the authority uses it up
     * for everyone (onUseUp), if it is a carryable thing of the room that is there and not held by someone else.
     *
     * @param {string} peerid
     * @param {string} piece
     * @param {*} seconds
     */
    const takeUseUp = (peerid, piece, seconds) => {
        const body = o.physics ? o.physics.get(piece) : null;
        if (!body || !body.carry || (body.holder && body.holder !== peerid) || typeof o.onUseUp !== 'function') {
            return;
        }
        const back = Number.isInteger(seconds) && seconds > 0 ? Math.min(seconds, 86400) : 0;
        o.onUseUp(piece, back);
    };

    /**
     * Someone asks a character to lead the way (lead:<character>, the place's number in the room: places.js pointable()): the
     * authority walks it, if it is with nobody else and they stand within TALK_REACH.
     *
     * @param {string} peerid
     * @param {string} id
     * @param {*} place
     */
    const takeLead = (peerid, id, place) => {
        const chest = chestOf(peerid);
        const at = talkPlace(id);
        if (chars('lead') && Number.isInteger(place) && chest && at
                && Math.hypot(at[0] - chest[0], at[2] - chest[2]) <= TALK_REACH) {
            o.characters.lead(id, peerid, place);
        }
    };

    /**
     * A set or talk intent: someone's claim on the room's day (room:dayclaim), a piece used up (use:), a character asked to
     * lead the way (lead:), something asked of a guided tour (tour:), a contribution
     * to the room's shared values (onShared: madd:, mset:, mdec:, tadd:, tp:), else a character's.
     *
     * @param {string} peerid
     * @param {Array} intent
     */
    const applySetIntent = (peerid, intent) => {
        if (intent[1] === 'room:dayclaim') {
            takeDayClaim(intent[2]);
        } else if (intent[1].startsWith('use:')) {
            takeUseUp(peerid, intent[1].slice(4), intent[2]);
        } else if (intent[1].startsWith('lead:')) {
            takeLead(peerid, intent[1].slice(5), intent[2]);
        } else if (intent[1].startsWith('tour:')) {
            if (o.characters && o.characters.tour && typeof intent[2] === 'string') {
                // Who may ask what is the group's to say (tourgroup.js), by the room's own list of people.
                o.characters.tour.asked(intent[1].slice(5), peerid, intent[2]);
            }
        } else if (typeof o.onShared === 'function' && SHARED_INTENT.test(intent[1])) {
            o.onShared(peerid, intent[1], intent[2]);
        } else {
            applyCharacterIntent(peerid, intent);
        }
    };

    /**
     * Carry out an intent from another browser (the authority only).
     *
     * @param {string} peerid
     * @param {Array} intent
     */
    const applyIntent = (peerid, intent) => {
        const verb = intent[0];
        const l = live();
        if (verb === 'reset') {
            if (l && l.peerKind(peerid) === 'preview') {
                api.reset();
            }
            return;
        }
        if (verb === 'set' || verb === 'talk') {
            applySetIntent(peerid, intent);
            return;
        }
        const key = intent[1];
        const body = o.physics ? o.physics.get(key) : null;
        if (!body) {
            return;
        }
        const [chest, grabreach, movereach] = reachOf(peerid);
        if (verb === 'grab') {
            const p = body.object.position;
            const holding = o.physics.holds().filter(([, h]) => h === peerid).length;
            if (chest && holding < MAX_HELD && Math.hypot(p.x - chest[0], p.y - chest[1], p.z - chest[2]) <= grabreach
                    && o.physics.take(key, peerid)) {
                heardhold.set(key, now());
                note('grab', key, peerid);
            } else {
                note(refusal(chest, holding, body.holder, peerid), key, peerid);
            }
            return;
        }
        // Everything else only from the holder, and only near them.
        if (body.holder !== peerid) {
            return;
        }
        heardhold.set(key, now());
        if (verb === 'hold' && chest) {
            o.physics.hold(key, within(chest, intent.slice(2, 5), movereach), intent.slice(5, 9));
        } else if (verb === 'drop') {
            heardhold.delete(key);
            note('drop', key, peerid);
            o.physics.release(key, {velocity: intent.slice(2, 5).map((v) => Math.max(-20, Math.min(20, v)))});
        } else if (verb === 'put') {
            heardhold.delete(key);
            note('put', key, peerid);
            if (chest) {
                o.physics.hold(key, within(chest, intent.slice(2, 5), movereach), intent.slice(5, 9));
            }
            // Where the holder worked out it rests (set against a rod at any angle, or slid there turned): kept as it is,
            // not squared to the room again.
            o.physics.release(key, {keep: true});
        } else if (verb === 'pour') {
            o.physics.pour(key);
        }
    };

    /**
     * A list arriving in parts: the whole list when complete, else null.
     *
     * @param {string} field 'h' or 's'
     * @param {Object} m
     * @returns {Array|Object|null}
     */
    const whole = (field, m) => {
        const value = m[field];
        if (!Array.isArray(m.pt)) {
            parts[field] = null;
            return value;
        }
        const [part, count] = m.pt;
        if (part === 0) {
            parts[field] = {count: count, next: 0, items: field === 's' ? {} : []};
        }
        const buffer = parts[field];
        if (!buffer || buffer.count !== count || buffer.next !== part) {
            parts[field] = null;
            return null;
        }
        buffer.items = field === 's' ? Object.assign(buffer.items, value) : buffer.items.concat(value);
        buffer.next++;
        if (buffer.next < count) {
            return null;
        }
        parts[field] = null;
        return buffer.items;
    };

    /**
     * This browser has just given the room up (another took it while its tab was hidden, it was slow, or they had not
     * heard each other yet): what it holds, the new driver may not have heard of (taken as the driver, no grab went).
     * Its grab goes with its holds (and its keep-alive) until the new driver names it, and the grace starts now (stage 5
     * batch 2, campground cm 1292: Leo's log was dropped on his own page the moment Aiko's first holds came).
     */
    const gaveUp = () => {
        if (!o.physics || !sharing()) {
            return;
        }
        const t = now();
        o.physics.holds().filter(([, h]) => h === 'me').forEach(([k]) => taken.set(k, t));
    };

    /**
     * Holds from the authority: a thing this visitor took a moment ago is still its own when the list does not name
     * it yet (the list was sent before the grab arrived); a thing it let go of is not taken back while the list still
     * names it (released).
     *
     * @param {Array[]} given the driver's holds: [key, holder peer id]
     */
    const applyHolds = (given) => {
        if (wasauthority && !isAuthority()) {
            // Holds from the new driver before this browser's next frame (a hidden tab still hears them).
            gaveUp();
            wasauthority = false;
        }
        const self = live() ? live().selfId() : '';
        // A thing this visitor let go of stays let go of here while the driver's holds still name it (its put or drop
        // goes again with the holds); once they do not, the driver has it.
        released.forEach((_, k) => {
            if (!given.some(([key, h]) => key === k && h === self)) {
                released.delete(k);
            }
        });
        const list = given.filter(([k, h]) => !(h === self && released.has(k)));
        const named = new Set(list.map((h) => h[0]));
        // The driver has it: no more grabs for it.
        list.forEach(([k, h]) => {
            if (h === self) {
                taken.delete(k);
            }
        });
        const t = now();
        const kept = list.concat(o.physics.holds().filter(([k, h]) => h === 'me' && !named.has(k)
            && t - (taken.get(k) || 0) < LOST_GRACE).map(([k]) => [k, self]));
        o.physics.setHolds(kept, self).forEach((key) => {
            taken.delete(key);
            const holder = (list.find((h) => h[0] === key) || [])[1] || '';
            note('lost here', key, holder);
            if (typeof o.onLost === 'function') {
                o.onLost(key, holder);
            }
        });
    };

    /**
     * The server second this browser counts the room's day from, or null.
     *
     * @returns {number|null}
     */
    const dayOut = () => {
        const day = typeof o.dayStart === 'function' ? o.dayStart() : null;
        return Number.isFinite(day) ? day : null;
    };

    /**
     * How long this browser has held the day it shows in the live room (seconds): since it took it, or since it joined.
     *
     * @returns {number}
     */
    const dayAge = () => {
        const joined = joinedAt();
        const from = heldjoin === joined && heldfrom ? heldfrom : joined;
        return from ? Math.max(0, Math.round((now() - from) / 1000)) : 0;
    };

    /**
     * Show the room's day, held in the live room for age seconds already.
     *
     * @param {number} day
     * @param {number} age
     */
    const holdDay = (day, age) => {
        o.onDayStart(day);
        heldfrom = now() - age * 1000;
        heldjoin = joinedAt();
    };

    /**
     * A follower holding a day longer than the driver's tells it (at most every FULL_MS): the driver takes the older.
     *
     * @param {number} day
     */
    const claimDay = (day) => {
        const t = now();
        if (t - claimedat >= FULL_MS) {
            claimedat = t;
            send({i: [['set', 'room:dayclaim', `${Math.round(day) - DAY_EPOCH}:${dayAge()}`]]});
        }
    };

    /**
     * The room's day from the driver's state: taken, unless this browser has held another longer (it came first), when
     * the driver is told instead.
     *
     * @param {Object} s the state keys
     */
    const takeDay = (s) => {
        const day = dayFromKeys(s);
        if (day === null || typeof o.onDayStart !== 'function') {
            return;
        }
        const mine = dayOut();
        const age = dayAgeFromKeys(s);
        if (age !== null && mine !== null && mine !== day && dayAge() > age + DAY_CLAIM_MARGIN) {
            claimDay(mine);
        } else {
            holdDay(day, age || 0);
        }
    };

    /**
     * The driver, told of a day held longer than its own: it takes it, and sends it at once.
     *
     * @param {*} value 'since:age' (room:dayclaim)
     */
    const takeDayClaim = (value) => {
        const m = typeof value === 'string' ? /^([0-9]{1,9}):([0-9]{1,9})$/.exec(value) : null;
        if (!m || typeof o.onDayStart !== 'function' || dayOut() === null) {
            return;
        }
        const day = DAY_EPOCH + Number(m[1]);
        const age = Number(m[2]);
        if (day !== dayOut() && age > dayAge()) {
            holdDay(day, age);
            lastfull = 0;
        }
    };

    /**
     * The room's shared state from the authority (a new version, after the first, is a reset).
     *
     * @param {Object} s
     */
    const applyState = (s) => {
        const v = s['room:v'];
        if (Number.isInteger(v) && v !== version) {
            const reset = versionknown;
            version = v;
            if (reset && typeof o.onReset === 'function') {
                o.onReset();
            }
        }
        versionknown = versionknown || Number.isInteger(v);
        o.physics.setState(stateFromKeys(s));
    };

    /**
     * Take what the authority sends.
     *
     * @param {Object} m
     */
    const applyAuthority = (m) => {
        const self = live() ? live().selfId() : '';
        // A room still loading has no world to put it in: the authority's next full snapshot is awaited instead.
        const isloaded = loaded();
        const s = m.s && isloaded ? whole('s', m) : null;
        if (s) {
            stateseen = true;
            takeDay(s);
            if (chars('applyTurns')) {
                o.characters.applyTurns(s, self);
            }
            if (typeof o.onSharedState === 'function') {
                o.onSharedState(s);
            }
        }
        if (o.physics && isloaded) {
            if (m.b) {
                o.physics.apply(m.b);
            }
            const h = Array.isArray(m.h) ? whole('h', m) : null;
            if (h) {
                applyHolds(h);
            }
            if (s) {
                applyState(s);
            }
        }
        if (m.c && chars('applyShared')) {
            o.characters.applyShared(m.c, self);
        }
        // The last message of a full snapshot: the room has arrived whole (a full snapshot starts with the state, so
        // a mark seen without any state is the tail of one that began before this browser could hear it).
        if (m.f === 1 && stateseen && isloaded) {
            snapshotseen = true;
        }
    };

    const api = {
        /**
         * Whether this browser simulates the room now.
         *
         * @returns {boolean}
         */
        isAuthority: isAuthority,

        /**
         * The holder's keep-alive (the viewer calls it every KEEPALIVE_MS from a timer, not a frame): what this visitor
         * holds is said again when the frames have not said it lately (a frame stall, a quick tab switch), so the
         * driver does not take it away (HOLD_TIMEOUT).
         */
        keepAlive() {
            const t = now();
            if (!o.physics || isAuthority() || !sharing() || t - lastholdsent < KEEPALIVE_MS) {
                return;
            }
            if (lastframe && t - lastframe > 1000) {
                note('frames stopped ' + Math.round(t - lastframe) + ' ms', '', '');
            }
            sendHolds(t);
        },

        /**
         * What happened to holds here lately (the test hook's: why a hold went).
         *
         * @returns {Array[]} [ms, what, key, who], newest last
         */
        holdEvents: () => events.slice(),

        /**
         * Whether the room's world is shared with others now.
         *
         * @returns {boolean}
         */
        isShared: sharing,

        /**
         * Leaving the room for another: a browser that drove it says so (aw, for the room it leaves), so the others
         * there pass it over at once, and those in the next room do not wait for it as a driver. Before the room
         * changes (sceneid() still the one left).
         */
        leaveRoom() {
            if (sharing() && wasauthority && isAuthority()) {
                send({aw: 1});
            }
        },

        /**
         * A new room: follow for a moment if others are there (and not before the room has loaded).
         */
        enterRoom() {
            enteredat = now();
            loadedseen = !hasloaded;
            snapshotseen = false;
            stateseen = false;
            drove = false;
            lastunlinked = 0;
            fullopen = false;
            fullkeys.clear();
            mytalks.clear();
            talkdriver = '';
            version = 0;
            versionknown = false;
            heardhold.clear();
            taken.clear();
            released.clear();
            gestures.clear();
            outbox.length = 0;
            pending.clear();
            parts.h = null;
            parts.s = null;
            lastfull = 0;
            lastothers = 0;
            lastholds = '';
            laststate = '';
            lastchars = '';
        },

        /**
         * Tell onHeld everything again at the next update (the avatars were rebuilt or moved to another room).
         */
        resendHeld() {
            toldheld.clear();
        },

        /**
         * Every frame.
         */
        update() {
            const authority = isAuthority();
            if (o.physics) {
                o.physics.setAuthority(authority);
            }
            if (o.physics && typeof o.onHeld === 'function') {
                heldChanges(toldheld, o.physics.holds(), (key) => {
                    const b = o.physics.get(key);
                    return b ? b.object : null;
                }).forEach(([peer, list]) => o.onHeld(peer, list));
            }
            if (authority && !wasauthority) {
                // What it let go of is let go of here: its own world is the room's now.
                released.clear();
                // Just took over: tell everyone everything at once; what the last one was sending is its own. The
                // characters this visitor talks to are its own from now on.
                lastfull = 0;
                outbox.length = 0;
                pending.clear();
                fullopen = false;
                fullkeys.clear();
                if (chars('setTalker')) {
                    mytalks.forEach((id) => o.characters.setTalker(id, 'me', true));
                }
            }
            if (!authority && wasauthority) {
                gaveUp();
            }
            if (authority && !versionknown) {
                versionknown = true;
            }
            wasauthority = authority;
            if (!sharing()) {
                if (wasshared && chars('keepTalkers')) {
                    // Nobody else is here any more.
                    o.characters.keepTalkers(() => false);
                }
                wasshared = false;
                return;
            }
            wasshared = true;
            const t = now();
            lastframe = t;
            talkTurn(t);
            if (authority) {
                // This browser has driven this room (in this live room): it no longer waits for anyone's link.
                drove = true;
                drovejoin = joinedAt();
                authorityTurn(t);
            } else {
                forgetTalkers(presentIds(), unlinkedIds());
                followerTurn(t);
            }
        },

        /**
         * A world message from another browser (already decoded).
         *
         * @param {string} peerid
         * @param {Object} m
         */
        receive(peerid, m) {
            const l = live();
            if (!l || !m || m.sc !== o.sceneid()) {
                return;
            }
            if (Array.isArray(m.i)) {
                if (!isAuthority()) {
                    m.i.filter((intent) => intent[0] === 'talk').forEach((intent) => {
                        if (intentAllowed(peerid)) {
                            applyCharacterIntent(peerid, intent);
                        }
                    });
                    // From the browser this one takes for the driver: it does not drive, or it would not ask.
                    if (l.worldDriver(o.sceneid()) === peerid && intentAllowed(peerid)) {
                        showStray(peerid, m);
                    }
                    return;
                }
                m.i.forEach((intent) => {
                    if (intentAllowed(peerid)) {
                        applyIntent(peerid, intent);
                    }
                });
                return;
            }
            // The authority's messages count only from the room's authority by the shared rule.
            if (m.aw === 1 || l.worldDriver(o.sceneid()) !== peerid || isAuthority()) {
                // From a browser that takes itself for the driver.
                showStray(peerid, m);
                return;
            }
            applyAuthority(m);
        },

        /**
         * This browser's rules used a piece up (remove_object): it is hidden here already; the authority hides it for
         * everyone (its physics state's used), and brings it back after its respawn.
         *
         * @param {string} piece
         * @param {number} seconds Until it comes back (0 or less: never).
         */
        useUp(piece, seconds) {
            if (!sharing() || isAuthority()) {
                return;
            }
            const back = Number.isFinite(seconds) && seconds > 0 ? Math.min(Math.ceil(seconds), 86400) : 0;
            send({i: [['set', 'use:' + piece, back]]});
        },

        /**
         * This browser's part in the room's shared values (a set intent: madd:, mset:, mdec:, tadd:, tp:, ev:). The
         * authority takes its own at once (onShared with its own peer id); others send it to the authority.
         *
         * @param {string} key
         * @param {boolean|number|string} value
         * @returns {boolean} whether it went (or was taken here)
         */
        share(key, value) {
            if (!SHARED_INTENT.test(key)) {
                return false;
            }
            if (!sharing() || isAuthority()) {
                if (typeof o.onShared === 'function') {
                    o.onShared(live() ? live().selfId() : '', key, value);
                }
                return true;
            }
            send({i: [['set', key, value]]});
            return true;
        },

        /**
         * This visitor picks a thing up: at once here; the authority decides.
         *
         * @param {string} key
         * @returns {boolean} whether it was free here
         */
        take(key) {
            if (!o.physics || !o.physics.take(key, 'me')) {
                return false;
            }
            taken.set(key, now());
            released.delete(key);
            if (!isAuthority()) {
                send({i: [['grab', key]]});
            }
            return true;
        },

        /**
         * This visitor lets go: it falls (with a velocity) or is put down at a point.
         *
         * @param {string} key
         * @param {Object} how {velocity: [x, y, z]} or {put: [x, y, z], normal: the surface's direction when it is upright,
         *     free: true for exactly there (Alt)}; a put is worked out here (physics.release snaps it) and sent as where
         *     it rests, so the driver need not redo it
         */
        release(key, how = {}) {
            if (!o.physics) {
                return;
            }
            taken.delete(key);
            o.physics.release(key, how);
            if (isAuthority()) {
                released.delete(key);
                return;
            }
            const b = o.physics.get(key);
            let intent;
            if (Array.isArray(how.put) && b) {
                const p = b.object.position;
                const q = b.object.quaternion;
                intent = ['put', key, p.x, p.y, p.z, q.x, q.y, q.z, q.w];
            } else {
                const v = Array.isArray(how.velocity) ? how.velocity.map((c) => Math.max(-20, Math.min(20, c))) : [0, 0, 0];
                intent = ['drop', key, v[0], v[1], v[2]];
            }
            released.set(key, intent);
            send({i: [intent]});
        },

        /**
         * This visitor pours what it holds.
         *
         * @param {string} key
         * @returns {string|null} as physics.pour()
         */
        pour(key) {
            if (!o.physics) {
                return null;
            }
            const into = o.physics.pour(key);
            if (into !== null && !isAuthority()) {
                send({i: [['pour', key]]});
            }
            return into;
        },

        /**
         * This visitor starts or stops talking to a character.
         *
         * @param {string} id
         * @param {boolean} on
         */
        talk(id, on) {
            if (on) {
                mytalks.add(id);
            } else {
                mytalks.delete(id);
            }
            if (chars('setTalker')) {
                o.characters.setTalker(id, 'me', on);
            }
            if (sharing()) {
                const l = live();
                talkdriver = l ? l.worldDriver(o.sceneid()) : '';
                talksent = now();
                send({i: [['talk', id, on ? 1 : 0]]});
            }
        },

        /**
         * This visitor asks a character to lead the way, when another browser walks it. Asked again until the room's state
         * names them (characters.js): the driver may be changing hands.
         *
         * @param {string} id
         * @param {number} place Its number in the room (places.js pointable()).
         */
        askLead(id, place) {
            if (sharing() && !isAuthority()) {
                send({i: [['set', 'lead:' + id, place]]});
            }
        },

        /**
         * This visitor asks something of the room's guided tour, when another browser walks its guide.
         *
         * @param {string} id The guide.
         * @param {string} word tourgroup.js ask()
         */
        askTour(id, word) {
            if (sharing() && !isAuthority()) {
                send({i: [['set', 'tour:' + id, word]]});
            }
        },

        /**
         * A character made a gesture in this visitor's dialogue: the others see it too.
         *
         * @param {string} id
         * @param {string} gesture
         * @returns {string} the numbered gesture ('wave-3')
         */
        gesture(id, gesture) {
            gesturecount = (gesturecount + 1) % 1000;
            const word = String(gesture).toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 18) + '-' + gesturecount;
            if (!/^[a-z]/.test(word)) {
                return '';
            }
            if (isAuthority()) {
                // Only made for the one who has the character (applyGesture() asks the same of the others).
                if (!chars('talkerOf') || ['', 'me'].includes(o.characters.talkerOf(id))) {
                    gestures.set(id, word);
                }
            } else {
                send({i: [['set', 'gesture:' + id, word]]});
            }
            return word;
        },

        /**
         * Whether this browser's reset is carried out: it is the authority, or it previews (a teacher) so the authority
         * takes its reset.
         *
         * @returns {boolean}
         */
        canReset() {
            const l = live();
            return isAuthority() || !!(l && typeof l.selfKind === 'function' && l.selfKind() === 'preview');
        },

        /**
         * Put the room's things back as they started, for everyone (a teacher's "Reset this room's puzzle").
         */
        reset() {
            if (!isAuthority()) {
                send({i: [['reset']]});
                return;
            }
            version = (version + 1) % 1000000;
            heardhold.clear();
            taken.clear();
            released.clear();
            outbox.length = 0;
            pending.clear();
            fullopen = false;
            fullkeys.clear();
            if (typeof o.onReset === 'function') {
                o.onReset();
            }
            lastfull = 0;
        },

        /**
         * This browser cannot drive now (hidden, headset off, too slow) or can again.
         *
         * @param {boolean} on
         */
        setAway(on) {
            const was = away;
            const drove = sharing() && isAuthority();
            away = !!on;
            ready();
            if (away && !was && drove) {
                send({aw: 1});
            }
        },

        /**
         * This browser's frames are too slow, or fast enough again: the shared rule lets a faster browser drive
         * (live/driver), and a driver that turns slow says so (aw) so one takes over at once.
         *
         * @param {boolean} on
         */
        setSlow(on) {
            const l = live();
            const drove = sharing() && isAuthority();
            if (l && typeof l.setSlow === 'function') {
                l.setSlow(!!on);
            }
            // Said once, when it turns slow, and only with others in the room to take over (not to nobody).
            const others = l && typeof l.peerIdsIn === 'function' ? l.peerIdsIn(o.sceneid()).length : 0;
            if (on && drove && others) {
                send({aw: 1});
            }
        },

        /**
         * The room's shared version (bumped by each reset).
         *
         * @returns {number}
         */
        version: () => version,
    };
    return api;
};
