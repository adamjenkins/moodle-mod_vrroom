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
 * kept for the next turns (newest positions, oldest first). Every FULL_MS, and at once when someone comes into the
 * room, it sends everything; an empty heartbeat at least every BEAT_MS says it still drives. A list too long for one
 * message (holds, shared state) goes in parts and is taken when the last part arrives.
 *
 * The others show what it sends and send it intents: grab, hold (while holding, every HOLD_MS), drop, put, pour,
 * talk, set (a gesture) and reset. The first grab the authority receives wins; the grabber shows the thing in hand at
 * once and gives it back with a notice if someone else has it (a holds list sent before the grab arrived does not
 * count for LOST_GRACE ms). A holder silent for HOLD_TIMEOUT ms, or no longer in the room, drops what it holds.
 *
 * Everything received comes from other people's browsers: the codec has already rebuilt it from known keys within
 * bounds; here, a message counts only for the room it names, the authority's messages only from the browser that is
 * the authority by the shared rule, an intent about a body only from its holder (or a grab of a free body within
 * GRAB_REACH of the grabber, at most MAX_HELD at a time), a held or put thing at most MOVE_REACH from its holder, a
 * conversation only with a character of the room within TALK_REACH, a gesture only from that character's talker, and
 * a reset only from someone previewing (a teacher). Intents are limited to MAX_INTENTS a second per sender.
 *
 * This browser is not ready to drive (live controller setNotReady, so the shared driver rule passes it over and it
 * stops driving the room's creatures too) while it is away (its tab hidden, its headset off, its frames too slow) and,
 * after it comes into a room or joins the live room, for JOIN_WAIT ms or until the authority's full snapshot has
 * arrived: a newcomer never sends its fresh room over everyone's. A driver that goes away says so (aw) and the others
 * pass it over at once.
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
/** @var {number} A holder silent this long (ms) drops what it holds. */
export const HOLD_TIMEOUT = 2000;
/** @var {number} How long (ms) a browser new to a room, or to the live room, follows before it may drive. */
export const JOIN_WAIT = 2500;
/** @var {number} Most intents a second taken from one sender. */
export const MAX_INTENTS = 60;
/** @var {number} Most world messages the authority sends a turn (with SEND_MS: 30 a second, a companion's bucket). */
export const MESSAGES_PER_TURN = 3;
/** @var {number} Most things one visitor holds at once (two hands). */
export const MAX_HELD = 2;
/** @var {number} How far (m) from a visitor's chest a thing they grab may be. */
export const GRAB_REACH = 4;
/** @var {number} How far (m) from a visitor's chest they may hold or put a thing. */
export const MOVE_REACH = 4;
/** @var {number} How far (m) from a character a visitor may be to talk to it. */
export const TALK_REACH = 4;
/** @var {number} How long (ms) a thing just taken here is kept although the authority's holds do not name it yet. */
export const LOST_GRACE = 1500;
/** @var {number} Height (m) of the chest above the feet, where reach is measured from. */
const CHEST = 1.2;
/** @var {number} A sequence number as long as any, to measure a message before it is sent. */
const LONGEST_N = 2147483646;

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
 * The shared state of a room as world message keys: plates down, fills, and a version that is always there (so an
 * empty state is still a state).
 *
 * @param {Object} state physics state() {plates, fills}
 * @param {number} version
 * @returns {Object}
 */
export const stateKeys = (state, version) => {
    const out = {'room:v': version};
    Object.keys(state.plates || {}).forEach((id) => {
        out['plate:' + id] = true;
    });
    Object.keys(state.fills || {}).forEach((key) => {
        out['fill:' + key] = state.fills[key];
    });
    return out;
};

/**
 * The physics state from world message keys (maps without a prototype: a thing may be called "constructor").
 *
 * @param {Object} s
 * @returns {Object} {plates, fills}
 */
export const stateFromKeys = (s) => {
    const out = {plates: Object.create(null), fills: Object.create(null)};
    Object.keys(s || {}).forEach((key) => {
        const colon = key.indexOf(':');
        const kind = key.slice(0, colon);
        const id = key.slice(colon + 1);
        if (kind === 'plate' && s[key] === true) {
            out.plates[id] = 1;
        } else if (kind === 'fill' && Number.isInteger(s[key]) && s[key] > 0) {
            out.fills[id] = s[key];
        }
    });
    return out;
};

/**
 * Create the world sync of a viewer.
 *
 * Options: physics (physics.js API or null); characters (characters.js API: sharedState(), applyShared(list, self),
 * setTalker(id, who, on), knows(id), placeOf(id), talkerOf(id), keepTalkers(present)); live() → the live controller or
 * null (isJoined(), sharesWorld(), worldDriver(sceneid), selfId(), selfKind(), peerKind(peerid), sendWorld(message),
 * peersIn(sceneid), peerIdsIn(sceneid), joinedAt(), setNotReady(on)); sceneid() → the room; whereIs(peerid) → that
 * visitor's feet [x, y, z] in the room's frame, or null; now() → ms (default Date.now); onLost(key, holder) (a thing
 * this visitor took is someone else's, holder '' nobody's); onReset() (the room was reset: reload its things).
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
    let lastholds = '';
    let laststate = '';
    let lastchars = '';
    let lastothers = 0;
    let enteredat = now();
    let snapshotseen = false;
    let away = false;
    let wasauthority = true;
    // Messages waiting to be sent (fields), and moved bodies waiting (key → newest entry, oldest first).
    const outbox = [];
    const pending = new Map();
    // Lists arriving in parts: {count, next, items}.
    const parts = {h: null, s: null};
    // Holder's last word (ms) per held body, for bodies others hold (the authority's bookkeeping).
    const heardhold = new Map();
    // When this visitor took each thing it holds (ms).
    const taken = new Map();
    // Intents per sender in the current second.
    const intentcount = new Map();
    let intentsecond = 0;
    // Gestures played by characters here, numbered so a repeat is a new one.
    let gesturecount = 0;
    const gestures = new Map();

    const live = () => (typeof o.live === 'function' ? o.live() : null);
    const chars = (method) => (o.characters && typeof o.characters[method] === 'function' ? o.characters : null);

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
        const joined = l && typeof l.joinedAt === 'function' ? Number(l.joinedAt()) || 0 : 0;
        return !snapshotseen && now() - Math.max(enteredat, joined) < JOIN_WAIT;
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
    const fits = (fields) => encode('state', Object.assign({t: 'w', sc: o.sceneid(), n: LONGEST_N,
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
     * Queue a list field in as many messages as it needs (with pt when more than one).
     *
     * @param {string} field 'h', 's' or 'c'
     * @param {Array} list Entries (for 's', [key, value] pairs).
     * @param {Object} [first] More fields for the first message.
     */
    const queueList = (field, list, first = {}) => {
        const wrap = (entries) => (field === 's' ? Object.fromEntries(entries) : entries);
        const packed = pack((entries) => fits(Object.assign({}, first, {[field]: wrap(entries)})), list);
        if (!packed.length) {
            packed.push([]);
        }
        packed.forEach((entries, i) => {
            const m = Object.assign(i === 0 ? Object.assign({}, first) : {}, {[field]: wrap(entries)});
            if (packed.length > 1) {
                m.pt = [i, packed.length];
            }
            outbox.push(m);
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
     * Queue everything: the state (marked full), the holds, the characters, and every body.
     */
    const queueFull = () => {
        const st = o.physics ? stateKeys(o.physics.state(), version) : {'room:v': version};
        queueList('s', Object.entries(st), {f: 1});
        queueList('h', holdsOut());
        const c = charactersOut(true);
        if (c.length) {
            queueList('c', c);
        }
        (o.physics ? o.physics.changes(true) : []).forEach((b) => pending.set(b[0], b));
        lastholds = JSON.stringify(holdsOut());
        laststate = JSON.stringify(st);
        lastchars = JSON.stringify(charactersOut(false));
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
        if (o.physics) {
            const st = stateKeys(o.physics.state(), version);
            const s = JSON.stringify(st);
            if (s !== laststate) {
                queueList('s', Object.entries(st));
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
     * Send up to MESSAGES_PER_TURN messages: queued lists first, then waiting bodies; a heartbeat when nothing else.
     *
     * @param {number} t ms
     */
    const flush = (t) => {
        let sent = 0;
        while (sent < MESSAGES_PER_TURN) {
            if (outbox.length) {
                send(outbox.shift());
            } else if (pending.size) {
                const first = pack((entries) => fits({b: entries}), Array.from(pending.values()))[0] || [];
                first.forEach((b) => pending.delete(b[0]));
                if (!first.length) {
                    pending.clear();
                    break;
                }
                send({b: first});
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
     * Holders who left the room give back what they held; holders gone quiet for HOLD_TIMEOUT ms drop it; talkers who
     * left are forgotten.
     *
     * @param {number} t ms
     */
    const releaseGone = (t) => {
        const l = live();
        const present = new Set(l && typeof l.peerIdsIn === 'function' ? l.peerIdsIn(o.sceneid()) : []);
        if (chars('keepTalkers')) {
            o.characters.keepTalkers(present);
        }
        if (!o.physics) {
            return;
        }
        o.physics.holds().forEach(([key, holder]) => {
            if (holder === 'me') {
                return;
            }
            if (!present.has(holder)) {
                heardhold.delete(key);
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
        if (t - lastfull >= FULL_MS) {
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
     * A follower's turn: say where it holds what it holds.
     *
     * @param {number} t ms
     */
    const followerTurn = (t) => {
        if (!o.physics || t - lastholdsent < HOLD_MS) {
            return;
        }
        const mine = o.physics.holds().filter(([, h]) => h === 'me');
        if (!mine.length) {
            return;
        }
        lastholdsent = t;
        send({i: mine.map(([k]) => {
            const b = o.physics.get(k);
            const p = b.object.position;
            const q = b.object.quaternion;
            return ['hold', k, p.x, p.y, p.z, q.x, q.y, q.z, q.w];
        })});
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
     * Carry out a talk or gesture intent (the authority only).
     *
     * @param {string} peerid
     * @param {Array} intent
     */
    const applyCharacterIntent = (peerid, intent) => {
        const verb = intent[0];
        if (verb === 'set') {
            const [, key, value] = intent;
            const id = key.indexOf('gesture:') === 0 ? key.slice(8) : '';
            // A gesture word, of a character of this room, from the one talking to it.
            if (id && typeof value === 'string' && GESTURE_WORD.test(value) && /-[0-9]{1,3}$/.test(value)
                    && chars('knows') && o.characters.knows(id) && chars('talkerOf') && o.characters.talkerOf(id) === peerid) {
                gestures.set(id, value);
            }
            return;
        }
        const id = intent[1];
        if (!chars('setTalker') || !chars('knows') || !o.characters.knows(id)) {
            return;
        }
        if (intent[2] === 1) {
            const chest = chestOf(peerid);
            const at = chars('placeOf') ? o.characters.placeOf(id) : null;
            if (!chest || !at || Math.hypot(at[0] - chest[0], at[2] - chest[2]) > TALK_REACH) {
                return;
            }
        }
        o.characters.setTalker(id, peerid, intent[2] === 1);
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
            applyCharacterIntent(peerid, intent);
            return;
        }
        const key = intent[1];
        const body = o.physics ? o.physics.get(key) : null;
        if (!body) {
            return;
        }
        const chest = chestOf(peerid);
        if (verb === 'grab') {
            const p = body.object.position;
            const holding = o.physics.holds().filter(([, h]) => h === peerid).length;
            if (chest && holding < MAX_HELD && Math.hypot(p.x - chest[0], p.y - chest[1], p.z - chest[2]) <= GRAB_REACH
                    && o.physics.take(key, peerid)) {
                heardhold.set(key, now());
            }
            return;
        }
        // Everything else only from the holder, and only near them.
        if (body.holder !== peerid) {
            return;
        }
        heardhold.set(key, now());
        if (verb === 'hold' && chest) {
            o.physics.hold(key, within(chest, intent.slice(2, 5), MOVE_REACH), intent.slice(5, 9));
        } else if (verb === 'drop') {
            heardhold.delete(key);
            o.physics.release(key, {velocity: intent.slice(2, 5).map((v) => Math.max(-20, Math.min(20, v)))});
        } else if (verb === 'put') {
            heardhold.delete(key);
            if (chest) {
                o.physics.hold(key, within(chest, intent.slice(2, 5), MOVE_REACH), intent.slice(5, 9));
            }
            o.physics.release(key, {});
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
     * Holds from the authority: a thing this visitor took a moment ago is still its own when the list does not name
     * it yet (the list was sent before the grab arrived).
     *
     * @param {Array[]} list
     */
    const applyHolds = (list) => {
        const self = live() ? live().selfId() : '';
        const named = new Set(list.map((h) => h[0]));
        const t = now();
        const kept = list.concat(o.physics.holds().filter(([k, h]) => h === 'me' && !named.has(k)
            && t - (taken.get(k) || 0) < LOST_GRACE).map(([k]) => [k, self]));
        o.physics.setHolds(kept, self).forEach((key) => {
            taken.delete(key);
            const holder = (list.find((h) => h[0] === key) || [])[1] || '';
            if (typeof o.onLost === 'function') {
                o.onLost(key, holder);
            }
        });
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
        if (m.f === 1) {
            snapshotseen = true;
        }
        if (o.physics) {
            if (m.b) {
                o.physics.apply(m.b);
            }
            const h = Array.isArray(m.h) ? whole('h', m) : null;
            if (h) {
                applyHolds(h);
            }
            const s = m.s ? whole('s', m) : null;
            if (s) {
                applyState(s);
            }
        }
        if (m.c && chars('applyShared')) {
            o.characters.applyShared(m.c, self);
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
         * Whether the room's world is shared with others now.
         *
         * @returns {boolean}
         */
        isShared: sharing,

        /**
         * A new room: follow for a moment if others are there.
         */
        enterRoom() {
            enteredat = now();
            snapshotseen = false;
            version = 0;
            versionknown = false;
            heardhold.clear();
            taken.clear();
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
         * Every frame.
         */
        update() {
            const authority = isAuthority();
            if (o.physics) {
                o.physics.setAuthority(authority);
            }
            if (authority && !wasauthority) {
                // Just took over: tell everyone everything at once; what the last one was sending is its own.
                lastfull = 0;
                outbox.length = 0;
                pending.clear();
            }
            if (authority && !versionknown) {
                versionknown = true;
            }
            wasauthority = authority;
            if (!sharing()) {
                return;
            }
            const t = now();
            if (authority) {
                authorityTurn(t);
            } else {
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
                return;
            }
            applyAuthority(m);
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
            if (!isAuthority()) {
                send({i: [['grab', key]]});
            }
            return true;
        },

        /**
         * This visitor lets go: it falls (with a velocity) or is put down at a point.
         *
         * @param {string} key
         * @param {Object} how {velocity: [x, y, z]} or {put: [x, y, z]}
         */
        release(key, how = {}) {
            if (!o.physics) {
                return;
            }
            taken.delete(key);
            o.physics.release(key, how);
            if (isAuthority()) {
                return;
            }
            const b = o.physics.get(key);
            if (Array.isArray(how.put) && b) {
                const p = b.object.position;
                const q = b.object.quaternion;
                send({i: [['put', key, p.x, p.y, p.z, q.x, q.y, q.z, q.w]]});
            } else {
                const v = Array.isArray(how.velocity) ? how.velocity.map((c) => Math.max(-20, Math.min(20, c))) : [0, 0, 0];
                send({i: [['drop', key, v[0], v[1], v[2]]]});
            }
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
            if (isAuthority()) {
                if (chars('setTalker')) {
                    o.characters.setTalker(id, 'me', on);
                }
            } else {
                send({i: [['talk', id, on ? 1 : 0]]});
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
                gestures.set(id, word);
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
            outbox.length = 0;
            pending.clear();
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
         * The room's shared version (bumped by each reset).
         *
         * @returns {number}
         */
        version: () => version,
    };
    return api;
};
