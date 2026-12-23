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
 * Poking an avatar (owner, 2026-12-05: "if you click on the avatar ... act as if it's been hit ... wherever on the
 * avatar the click has actually hit, that is actually where it gets touched"; "5 times in a row, then the avatar gets a
 * speech bubble ... Hey, quit poking me").
 *
 * A click on another person's seated avatar in a live room pokes it: the avatar flinches away from the spot hit and
 * settles back (live/avatarmodel-lazy poke(), live/avatarmotion-lazy pokeFrame()). A scripted character talks first
 * (owner: "we want the script to come up first"): only a click on the same character within REPEAT_MS of the last,
 * while its talk bubble is open, pokes it (isRepeat(); characters.js asks). POKE.count pokes on one avatar, each within
 * POKE.within ms of the last, bring a small bubble over its head for BUBBLE_MS: one of POKE.messages strings
 * (poke_1 ... poke_10) saying "quit poking me", never the one shown last (pokeCounter()).
 *
 * In a live room everyone sees it: the poke goes with the own state (pk {p: the avatar poked (a peer id, or "c:" and a
 * character's id), at: [x, y, z] the point hit and d: [x, y, z] the way pushed (both in the poked avatar's own frame,
 * from its body's centre: avatarmodel poke()/pokeLocal(); at within ±3 m, d a unit vector, in cm), b: the bubble's
 * index or -1, s: when on this browser's clock, n: counter}; VRRoom's codec drops a malformed one), at most one every
 * SEND_MS; each browser plays it on its own clock (others' pokes faster than that are not played). With the room's
 * "Avatars react to pokes" off (allowpoke 0), nothing pokes, nothing is sent and others' pokes are not played. With
 * reduced motion asked for, others' pokes are not played (one's own still is, and its bubble).
 *
 * @module     vrroomruntime_builtin/poke
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import Log from 'core/log';
import {getString} from 'core/str';

/** A click on a scripted character within this long of the last (ms), its bubble open, is a poke, not talk. */
export const REPEAT_MS = 1000;

/** How long the "quit poking me" bubble shows (ms). */
export const BUBBLE_MS = 3000;

/** At most one poke is sent this often (ms); others' pokes closer together than this are not played. */
export const SEND_MS = 250;

/** The poke's limits and counts; the same as live/avatarmotion-lazy POKE (kept here so this module loads alone). */
export const POKE = Object.freeze({count: 5, within: 3000, messages: 10});

/**
 * Whether a click on a scripted character is a poke: on the same one as the last click, within REPEAT_MS of it, while
 * its talk bubble is open. Otherwise it talks.
 *
 * @param {Object|null} last {id, at} the last click on a character.
 * @param {string} id The character clicked.
 * @param {number} now ms.
 * @param {boolean} open Its talk bubble is open.
 * @returns {boolean}
 */
export const isRepeat = (last, id, now, open) => !!last && open && last.id === id && now - last.at >= 0
    && now - last.at <= REPEAT_MS;

/**
 * A counter of pokes on one avatar: POKE.count of them each within POKE.within ms of the last bring a bubble (one of
 * POKE.messages, never the one shown last); a longer gap, or a bubble, starts the count again.
 *
 * @returns {Object} {hit(now, random) → {count, bubble (index, or -1)}, state()}
 */
export const pokeCounter = () => {
    let count = 0;
    let last = -Infinity;
    let shown = -1;
    return {
        hit(now, random = Math.random()) {
            count = now - last <= POKE.within ? count + 1 : 1;
            last = now;
            if (count < POKE.count) {
                return {count: count, bubble: -1};
            }
            const was = count;
            count = 0;
            // One of the others: the one shown last is never shown again straight away.
            const choices = POKE.messages - (shown >= 0 ? 1 : 0);
            let pick = Math.min(choices - 1, Math.floor((Number(random) || 0) * choices));
            if (shown >= 0 && pick >= shown) {
                pick++;
            }
            shown = pick;
            return {count: was, bubble: shown};
        },
        state() {
            return {count: count, last: last, shown: shown};
        },
    };
};

/**
 * Whether a poke record from a peer should be played: a new one (its counter changed), not too soon after the last
 * played from them, and recent.
 *
 * @param {Object|null} last {n, at} the last played from this peer.
 * @param {Object} pk The record.
 * @param {number} ago How long ago it happened (ms, this browser's clock).
 * @param {number} now ms.
 * @returns {boolean}
 */
export const shouldPlayPoke = (last, pk, ago, now) => {
    if (!pk || !Array.isArray(pk.at) || !Array.isArray(pk.d) || ago >= 1000) {
        return false;
    }
    if (last && last.n === pk.n) {
        return false;
    }
    return !last || now - last.at >= SEND_MS;
};

/**
 * A vector for the wire: three numbers in cm, each within ±most.
 *
 * @param {number[]} v
 * @param {number} most
 * @returns {number[]}
 */
const wire = (v, most) => v.slice(0, 3).map((x) => Math.max(-most, Math.min(most, Math.round((Number(x) || 0) * 100) / 100)));

/**
 * The pokes of a room.
 *
 * @param {Object} env {THREE, camera, stage (the element the bubble goes in), canvas, live (the live controller, or
 *     null), allowed (the room lets avatars be poked), hidden(peerid) (I muted them: their
 *     pokes are not shown to me), reduced() (reduced motion asked for), avatars() (the
 *     live/avatars-lazy layer, or null), character(id) → its avatar (or null), now() (ms), random() (0..1)}
 * @returns {Object} {click(ndc), pokeCharacter(id, avatar, point, direction), update(), state(), dispose()}
 */
export const createPoke = (env) => {
    const THREE = env.THREE;
    const live = env.live || null;
    const now = env.now || (() => performance.now());
    const random = env.random || Math.random;
    const raycaster = new THREE.Raycaster();
    const counters = new Map();
    // Others' pokes: peerid → {n, at} the last played.
    const played = new Map();
    let sentat = -Infinity;
    let sent = 0;
    // The bubble: {target, avatar, until}.
    let showing = null;
    const bubble = document.createElement('div');
    bubble.className = 'vrroom-poke-bubble d-none';
    bubble.setAttribute('role', 'status');
    bubble.setAttribute('aria-live', 'polite');
    bubble.dataset.region = 'vrroom-poke-bubble';
    if (env.stage) {
        env.stage.appendChild(bubble);
    }

    /**
     * Show the bubble over an avatar's head.
     *
     * @param {string} target Who.
     * @param {Object} avatar Its avatar.
     * @param {number} index Which message.
     */
    const showBubble = (target, avatar, index) => {
        showing = {target: target, avatar: avatar, until: now() + BUBBLE_MS};
        getString('poke_' + (index + 1), 'vrroomruntime_builtin').then((text) => {
            bubble.textContent = text;
            bubble.classList.remove('d-none');
            return null;
        }).catch((e) => Log.debug(e));
    };

    /**
     * A poke on an avatar: it flinches, the count goes up, the 5th brings the bubble, and it goes to the room.
     *
     * @param {string} target Who ('c:' and a character's id, or a peer id).
     * @param {Object} avatar Its avatar.
     * @param {number[]} point Where it was hit (the room's frame).
     * @param {number[]} direction The way it was pushed.
     * @returns {boolean} Whether it was poked.
     */
    const poke = (target, avatar, point, direction) => {
        if (!env.allowed || !avatar || typeof avatar.poke !== 'function') {
            return false;
        }
        const t = now();
        if (t - sentat < SEND_MS) {
            // Too fast to count: taken, so the click does nothing else.
            return true;
        }
        const hit = avatar.poke(point, direction);
        if (!hit) {
            return false;
        }
        sentat = t;
        const counter = counters.get(target) || pokeCounter();
        counters.set(target, counter);
        const result = counter.hit(t, random());
        if (result.bubble >= 0) {
            showBubble(target, avatar, result.bubble);
        }
        if (live && typeof live.setPoke === 'function' && (!live.carries || live.carries('poke1'))) {
            sent++;
            live.setPoke({p: target, at: wire(hit.at, 3), d: wire(hit.d, 1), b: result.bubble, s: Math.round(t), n: sent});
        }
        return true;
    };

    /**
     * A poke from someone else in the room.
     *
     * @param {string} peerid Who poked.
     * @param {Object} pk Their record.
     */
    const fromPeer = (peerid, pk) => {
        if (!env.allowed || !pk || env.reduced()) {
            return;
        }
        const t = now();
        const ago = Math.max(0, t - (live.localTime ? live.localTime(peerid, pk.s) : pk.s));
        if (!shouldPlayPoke(played.get(peerid) || null, pk, ago, t)) {
            return;
        }
        played.set(peerid, {n: pk.n, at: t});
        const target = String(pk.p || '');
        let avatar = null;
        if (target.startsWith('c:')) {
            avatar = env.character ? env.character(target.slice(2)) : null;
        } else {
            const layer = env.avatars ? env.avatars() : null;
            avatar = layer && layer.avatarOf ? layer.avatarOf(target) : null;
        }
        if (!avatar || typeof avatar.pokeLocal !== 'function' || !avatar.pokeLocal(pk.at, pk.d, ago)) {
            return;
        }
        if (Number.isInteger(pk.b) && pk.b >= 0 && pk.b < POKE.messages) {
            showBubble(target, avatar, pk.b);
        }
    };

    const unsubscribe = live && live.on ? [
        live.on('peerstate', ({peerid, state}) => (env.hidden && env.hidden(peerid) ? undefined
            : fromPeer(peerid, state ? state.pk || null : null))),
        live.on('peerleft', ({peerid}) => played.delete(peerid)),
    ] : [];

    return {
        /**
         * A click on the room: on another person's seated avatar, a poke.
         *
         * @param {Object} ndc {x, y}
         * @returns {boolean} Whether it took the click.
         */
        click(ndc) {
            const layer = env.avatars ? env.avatars() : null;
            if (!env.allowed || !ndc || !layer || typeof layer.pokeTarget !== 'function') {
                return false;
            }
            raycaster.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), env.camera);
            const hit = layer.pokeTarget(raycaster.ray);
            if (!hit) {
                return false;
            }
            const d = raycaster.ray.direction;
            return poke(hit.peerid, hit.avatar, hit.point, [d.x, d.y, d.z]);
        },

        /**
         * A repeat click on a scripted character (isRepeat()): a poke.
         *
         * @param {string} id The character.
         * @param {Object} avatar Its avatar.
         * @param {number[]} point Where it was hit.
         * @param {number[]} direction The way it was pushed.
         * @returns {boolean} Whether it was poked.
         */
        pokeCharacter(id, avatar, point, direction) {
            return poke('c:' + id, avatar, point, direction);
        },

        /**
         * Keep the bubble over the head, and take it down after BUBBLE_MS.
         */
        update() {
            if (!showing) {
                return;
            }
            if (now() >= showing.until || !showing.avatar.group || !showing.avatar.group.parent) {
                showing = null;
                bubble.classList.add('d-none');
                return;
            }
            const top = new THREE.Vector3();
            if (typeof showing.avatar.headTopWorldPosition === 'function') {
                showing.avatar.headTopWorldPosition(top);
            }
            top.y += 0.12;
            // Over the head as drawn: from the camera the room is drawn from (the follow view's when it is on).
            const p = top.project((typeof env.viewCamera === 'function' && env.viewCamera()) || env.camera);
            const box = (bubble.offsetParent || env.stage || env.canvas).getBoundingClientRect();
            const canvas = env.canvas.getBoundingClientRect();
            const hidden = p.z > 1 || Math.abs(p.x) > 1.1 || Math.abs(p.y) > 1.1;
            bubble.style.visibility = hidden ? 'hidden' : '';
            bubble.style.left = (canvas.left - box.left + (p.x + 1) / 2 * canvas.width) + 'px';
            bubble.style.top = (canvas.top - box.top + (1 - p.y) / 2 * canvas.height) + 'px';
        },

        /**
         * Where things stand (for tests).
         *
         * @returns {Object} {bubble: {target, text} or null, counts: {target: count}}
         */
        state() {
            const counts = {};
            counters.forEach((c, target) => {
                counts[target] = c.state().count;
            });
            return {bubble: showing ? {target: showing.target, text: bubble.textContent} : null, counts: counts};
        },

        /** Take it all down. */
        dispose() {
            unsubscribe.forEach((u) => (typeof u === 'function' ? u() : null));
            bubble.remove();
        },
    };
};
