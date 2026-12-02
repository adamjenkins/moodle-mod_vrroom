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
 * One browser per room is the authority: the driver (live/driver.js, as for the cat). It simulates and sends the
 * bodies that moved every SEND_MS, a full snapshot every FULL_MS (in parts when large), and an empty heartbeat at
 * least every BEAT_MS so the others know it still drives. The others show what it sends and send it intents: grab,
 * hold (while holding, every HOLD_MS), drop, put, pour, talk, set and reset. The first grab the authority receives
 * wins; the grabber shows the thing in hand at once and gives it back with a notice if someone else has it. A
 * holder silent for HOLD_TIMEOUT ms drops what it holds where it is.
 *
 * Everything received comes from other people's browsers: the codec has already rebuilt it from known keys within
 * bounds; here, a message counts only for the room it names, the authority's messages only from the browser that is
 * the authority by the shared rule, an intent about a body only from its holder (or a grab of a free body), and a
 * reset only from someone previewing (a teacher). Intents are limited to MAX_INTENTS a second per sender.
 *
 * A browser that has just come into a room follows for JOIN_WAIT ms (or until a full snapshot arrives), so that it
 * never sends its fresh room over everyone's. A driver that is hidden, has its headset off or draws too slowly says
 * so (aw) and stops at once; the others pass it over at once.
 *
 * Without a live room, or on a transport without "world1" (an older companion), this browser is its own authority.
 *
 * Dependency-free ES module (no imports) so that both grunt (AMD build) and node --test load it.
 *
 * @module     vrroomruntime_builtin/live/worldsync
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number} How often (ms) the authority sends what moved. */
export const SEND_MS = 100;
/** @var {number} How often (ms) the authority sends everything. */
export const FULL_MS = 2000;
/** @var {number} Longest (ms) the authority stays silent. */
export const BEAT_MS = 400;
/** @var {number} How often (ms) a holder sends where it holds a thing. */
export const HOLD_MS = 66;
/** @var {number} A holder silent this long (ms) drops what it holds. */
export const HOLD_TIMEOUT = 2000;
/** @var {number} How long (ms) a browser new to a room follows before it may drive. */
export const JOIN_WAIT = 2500;
/** @var {number} Most intents a second taken from one sender. */
export const MAX_INTENTS = 60;
/** @var {number} Bodies in one message (well under the codec's list limit and its 1800 bytes). */
export const BODIES_PER_MESSAGE = 18;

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
 * The physics state from world message keys.
 *
 * @param {Object} s
 * @returns {Object} {plates, fills}
 */
export const stateFromKeys = (s) => {
    const out = {plates: {}, fills: {}};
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
 * setTalker(id, who, on)); live() → the live controller or null (isJoined(), sharesWorld(), worldDriver(sceneid),
 * selfId(), peerKind(peerid), sendWorld(message), peersIn(sceneid)); sceneid() → the room; now() → ms (default
 * Date.now); onLost(key, holder) (a thing this visitor took is someone else's); onReset() (reload the room's things).
 *
 * @param {Object} o
 * @returns {Object}
 */
export const createWorldSync = (o) => {
    const now = typeof o.now === 'function' ? o.now : () => Date.now();
    let counter = 0;
    let version = 0;
    let lastsent = 0;
    let lastfull = 0;
    let lastbeat = 0;
    let lastholdsent = 0;
    let lastholds = '';
    let laststate = '';
    let lastchars = '';
    let enteredat = now();
    let snapshotseen = false;
    let away = false;
    let wasauthority = true;
    // Holder's last word (ms) per held body, for bodies others hold (the authority's bookkeeping).
    const heardhold = new Map();
    // Intents per sender in the current second.
    const intentcount = new Map();
    let intentsecond = 0;
    // Gestures played by characters here, numbered so a repeat is a new one.
    let gesturecount = 0;
    const gestures = new Map();

    const live = () => (typeof o.live === 'function' ? o.live() : null);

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
     * Whether this browser is the room's authority now.
     *
     * @returns {boolean}
     */
    const isAuthority = () => {
        if (!sharing()) {
            return true;
        }
        const l = live();
        const sc = o.sceneid();
        if (away) {
            return false;
        }
        const others = l.peersIn(sc);
        // New in a room with others: follow until their state has arrived.
        if (others > 0 && !snapshotseen && now() - enteredat < JOIN_WAIT) {
            return false;
        }
        return l.worldDriver(sc) === l.selfId();
    };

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
     * The holds list with this visitor's own as its peer id.
     *
     * @returns {Array[]}
     */
    const holdsOut = () => {
        const self = live() ? live().selfId() : '';
        return o.physics ? o.physics.holds().map(([k, h]) => [k, h === 'me' ? self : h]).filter((h) => h[1]) : [];
    };

    /**
     * The characters' shared state, with their gestures.
     *
     * @returns {Array[]}
     */
    const charactersOut = () => {
        if (!o.characters || typeof o.characters.sharedState !== 'function') {
            return [];
        }
        const self = live() ? live().selfId() : '';
        return o.characters.sharedState().map(([k, yaw, face]) => [k, yaw, face === 'me' ? self : face,
            gestures.get(k) || '']);
    };

    /**
     * Send everything (in parts).
     */
    const sendFull = () => {
        const bodies = o.physics ? o.physics.changes(true) : [];
        const parts = chunks(bodies, BODIES_PER_MESSAGE);
        if (!parts.length) {
            parts.push([]);
        }
        const st = o.physics ? stateKeys(o.physics.state(), version) : {'room:v': version};
        parts.forEach((b, i) => {
            const m = {f: 1, pt: [i, parts.length]};
            if (b.length) {
                m.b = b;
            }
            if (i === 0) {
                m.s = st;
                m.h = holdsOut();
                const c = charactersOut();
                if (c.length) {
                    m.c = c;
                }
            }
            send(m);
        });
        lastholds = JSON.stringify(holdsOut());
        laststate = JSON.stringify(st);
        lastchars = JSON.stringify(charactersOut());
    };

    /**
     * The authority's turn: send what changed.
     *
     * @param {number} t ms
     */
    const authorityTurn = (t) => {
        // Holders gone quiet drop what they hold.
        heardhold.forEach((at, key) => {
            const body = o.physics ? o.physics.get(key) : null;
            if (!body || !body.holder || body.holder === 'me') {
                heardhold.delete(key);
            } else if (t - at > HOLD_TIMEOUT) {
                heardhold.delete(key);
                o.physics.release(key, {});
            }
        });
        if (t - lastfull >= FULL_MS) {
            lastfull = t;
            lastsent = t;
            lastbeat = t;
            sendFull();
            return;
        }
        if (t - lastsent < SEND_MS) {
            return;
        }
        lastsent = t;
        const m = {};
        const holds = holdsOut();
        const h = JSON.stringify(holds);
        if (h !== lastholds) {
            m.h = holds;
            lastholds = h;
        }
        if (o.physics) {
            const st = stateKeys(o.physics.state(), version);
            const s = JSON.stringify(st);
            if (s !== laststate) {
                m.s = st;
                laststate = s;
            }
        }
        const chars = charactersOut();
        const c = JSON.stringify(chars);
        if (c !== lastchars && chars.length) {
            m.c = chars;
            lastchars = c;
        }
        const bodies = o.physics ? o.physics.changes(false) : [];
        const parts = chunks(bodies, BODIES_PER_MESSAGE);
        if (parts.length) {
            m.b = parts.shift();
        }
        if (Object.keys(m).length || t - lastbeat >= BEAT_MS) {
            send(m);
            lastbeat = t;
        }
        parts.forEach((b) => send({b: b}));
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
        if (verb === 'set') {
            const [, key, value] = intent;
            if (key.indexOf('gesture:') === 0 && typeof value === 'string') {
                gestures.set(key.slice(8), value);
            }
            return;
        }
        const key = intent[1];
        if (verb === 'talk') {
            if (o.characters && typeof o.characters.setTalker === 'function') {
                o.characters.setTalker(key, peerid, intent[2] === 1);
            }
            return;
        }
        if (!o.physics) {
            return;
        }
        const body = o.physics.get(key);
        if (!body) {
            return;
        }
        if (verb === 'grab') {
            if (o.physics.take(key, peerid)) {
                heardhold.set(key, now());
            }
            return;
        }
        // Everything else only from the holder.
        if (body.holder !== peerid) {
            return;
        }
        heardhold.set(key, now());
        if (verb === 'hold') {
            o.physics.hold(key, intent.slice(2, 5), intent.slice(5, 9));
        } else if (verb === 'drop') {
            heardhold.delete(key);
            o.physics.release(key, {velocity: intent.slice(2, 5)});
        } else if (verb === 'put') {
            heardhold.delete(key);
            o.physics.hold(key, intent.slice(2, 5), intent.slice(5, 9));
            o.physics.release(key, {});
        } else if (verb === 'pour') {
            o.physics.pour(key);
        } else if (verb === 'fill' && body.container) {
            o.physics.setFills(key, body.container.capacity);
        }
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
            if (Array.isArray(m.h)) {
                o.physics.setHolds(m.h, self).forEach((key) => {
                    const holder = (m.h.find((h) => h[0] === key) || [])[1] || '';
                    if (typeof o.onLost === 'function') {
                        o.onLost(key, holder);
                    }
                });
            }
            if (m.s) {
                if (Number.isInteger(m.s['room:v']) && m.s['room:v'] !== version) {
                    // The room was reset by the authority.
                    version = m.s['room:v'];
                    if (typeof o.onReset === 'function') {
                        o.onReset();
                    }
                }
                o.physics.setState(stateFromKeys(m.s));
            }
        }
        if (m.c && o.characters && typeof o.characters.applyShared === 'function') {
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
            heardhold.clear();
            gestures.clear();
            lastfull = 0;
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
                // Just took over: tell everyone everything at once.
                lastfull = 0;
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
                const v = Array.isArray(how.velocity) ? how.velocity.map((c) => Math.max(-50, Math.min(50, c))) : [0, 0, 0];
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
                if (o.characters && typeof o.characters.setTalker === 'function') {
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
         * Put the room's things back as they started, for everyone (a teacher's "Reset this room's puzzle").
         */
        reset() {
            if (!isAuthority()) {
                send({i: [['reset']]});
                return;
            }
            version = (version + 1) % 1000000;
            heardhold.clear();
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
            away = !!on;
            if (away && !was && sharing()) {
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
