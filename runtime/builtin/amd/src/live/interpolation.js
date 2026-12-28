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
 * Jitter buffer and interpolation for the poses of the other people in a live room.
 *
 * Poses arrive about 12 times a second over a lossy channel. The receiver shows them a little in
 * the past (the delay) and interpolates between the two samples around that time: positions
 * linearly, rotations with a spherical interpolation on the shortest path.
 *
 * A pose is an array of 7 numbers: position x, y, z and quaternion x, y, z, w.
 *
 * Hands: a hand missing from a sample is held at its last pose for HAND_HOLD ms, fading out
 * (visibility lv/rv 1 → 0), and a gap of up to HAND_HOLD ms between two samples that have it is
 * bridged; a hand that comes back after a longer gap fades in. Gestures g [lg, la, rg, ra]
 * ("hands1"): the amounts are interpolated linearly, the codes switch at the middle of the interval.
 * A head that would move faster than snapspeed (default 8 m/s: teleports, a move between floors)
 * jumps to the newer sample instead of gliding there (snap true in the result).
 *
 * This module is pure: it has no imports, so node's test runner can load it.
 *
 * @module     vrroomruntime_builtin/live/interpolation
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** How many clock offsets the minimum is taken over. */
const OFFSET_SAMPLES = 20;

/** A sequence number this far below the newest one means the sender started counting again. */
const SEQ_RESTART = 1000;

/** Above this dot product two quaternions are interpolated linearly (then normalised). */
const SLERP_LINEAR = 0.9995;

/**
 * Element-wise linear interpolation.
 *
 * @param {number[]} a From.
 * @param {number[]} b To (same length as a).
 * @param {number} t 0..1 (not clamped).
 * @returns {number[]} A new array.
 */
export const lerp = (a, b, t) => a.map((value, i) => value + (b[i] - value) * t);

/**
 * Normalise a quaternion; the identity when its length is 0 or not finite.
 *
 * @param {number[]} q [x, y, z, w]
 * @returns {number[]} A new array.
 */
const normalise = (q) => {
    const length = Math.sqrt(q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3]);
    if (!(length > 0) || !Number.isFinite(length)) {
        return [0, 0, 0, 1];
    }
    return [q[0] / length, q[1] / length, q[2] / length, q[3] / length];
};

/**
 * Spherical linear interpolation between two quaternions on the shortest path.
 *
 * @param {number[]} qa From [x, y, z, w].
 * @param {number[]} qb To [x, y, z, w].
 * @param {number} t 0..1 (clamped).
 * @returns {number[]} A new, normalised quaternion.
 */
export const slerp = (qa, qb, t) => {
    const s = Math.min(1, Math.max(0, Number(t) || 0));
    const a = normalise(qa);
    let b = normalise(qb);
    let dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
    if (dot < 0) {
        // The same rotation the short way round.
        b = [-b[0], -b[1], -b[2], -b[3]];
        dot = -dot;
    }
    if (dot > SLERP_LINEAR) {
        return normalise(lerp(a, b, s));
    }
    const theta = Math.acos(Math.min(1, dot));
    const sin = Math.sin(theta);
    const wa = Math.sin((1 - s) * theta) / sin;
    const wb = Math.sin(s * theta) / sin;
    return normalise([
        a[0] * wa + b[0] * wb,
        a[1] * wa + b[1] * wb,
        a[2] * wa + b[2] * wb,
        a[3] * wa + b[3] * wb,
    ]);
};

/**
 * Whether a value is a pose: 7 finite numbers.
 *
 * @param {*} value
 * @returns {boolean}
 */
const isPose = (value) => Array.isArray(value) && value.length === 7
    && value.every((v) => typeof v === 'number' && Number.isFinite(v));

/** How long a hand is held, fading out, through samples that lack it (ms). */
export const HAND_HOLD = 300;

/** Default head speed above which the avatar jumps instead of gliding (m/s). */
const SNAP_SPEED = 8;

/**
 * The gestures of a sample: [lg, la, rg, ra] with codes 0..3 and amounts 0..1, zeros when absent.
 *
 * @param {*} value g of the sample.
 * @returns {number[]}
 */
const cleanGestures = (value) => {
    if (!Array.isArray(value) || value.length !== 4) {
        return [0, 0, 0, 0];
    }
    const code = (v) => (Number.isInteger(v) && v >= 0 && v <= 3 ? v : 0);
    const amount = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);
    return [code(value[0]), amount(value[1]), code(value[2]), amount(value[3])];
};

/**
 * Interpolate one hand's gesture pair.
 *
 * @param {number[]} a [code, amount] from.
 * @param {number[]} b [code, amount] to.
 * @param {number} t 0..1.
 * @returns {number[]} [code (a's before the middle, b's from it), amount (linear)]
 */
export const mixGesture = (a, b, t) => [t < 0.5 ? a[0] : b[0], a[1] + (b[1] - a[1]) * t];

/**
 * Interpolate between two poses.
 *
 * @param {number[]} a From.
 * @param {number[]} b To.
 * @param {number} t 0..1.
 * @returns {number[]} A new pose.
 */
const mixPose = (a, b, t) => lerp(a.slice(0, 3), b.slice(0, 3), t).concat(slerp(a.slice(3, 7), b.slice(3, 7), t));

/**
 * A copy of a stored sample's poses.
 *
 * @param {Object} s Stored sample.
 * @returns {Object} {h, l, r}
 */
const copyOf = (s) => ({h: s.h.slice(), l: s.l ? s.l.slice() : null, r: s.r ? s.r.slice() : null,
    g: s.g.slice(), lv: s.l ? 1 : 0, rv: s.r ? 1 : 0, snap: false});

/**
 * The gesture pair of one hand of a stored sample.
 *
 * @param {Object} s Stored sample.
 * @param {string} key 'l' or 'r'.
 * @returns {number[]} [code, amount]
 */
const pairOf = (s, key) => (key === 'l' ? [s.g[0], s.g[1]] : [s.g[2], s.g[3]]);

/** Two samples closer together than this are never a jump: the speed would be noise (ms). */
const SNAP_MIN_SPAN = 30;

/**
 * Head speed between the two bracketing samples, from the full 3D head displacement over their
 * sender timestamps (m/s); 0 when they are less than SNAP_MIN_SPAN ms apart, so one sample sent
 * close to another (or sorted in late) never makes a jump. Flying at 7 m/s stays smooth.
 *
 * @param {Object} a Stored sample.
 * @param {Object} b Stored sample (newer).
 * @returns {number}
 */
const headSpeed = (a, b) => {
    const span = b.ts - a.ts;
    if (!(span >= SNAP_MIN_SPAN)) {
        return 0;
    }
    return Math.hypot(b.h[0] - a.h[0], b.h[1] - a.h[1], b.h[2] - a.h[2]) / (span / 1000);
};

/**
 * Create the jitter buffer of one remote peer.
 *
 * Options: delay (ms behind the newest sample time, default 120), maxsamples (buffer length,
 * default 20), holdafter (ms: samples older than this before the render time are dropped from
 * the buffer once a newer pair brackets the render time, default 1000), snapspeed (m/s, or a function that says it: a
 * faster head jumps instead of gliding, default 8; 0 never jumps).
 *
 * The sender's clock is not the receiver's. For each sample the receiver notes (now - ts); the
 * smallest of the last 20 is the clock offset (the sample that travelled fastest), so the render
 * time on the sender's clock is now - offset - delay.
 *
 * @param {Object} options Options.
 * @returns {Object} Interpolator {push(sample, now), sample(now), lastReceived(), reset()}
 */
export const createInterpolator = (options = {}) => {
    const delay = Number.isFinite(Number(options.delay)) ? Math.max(0, Number(options.delay)) : 120;
    const maxsamples = Number.isFinite(Number(options.maxsamples)) ? Math.max(2, Math.floor(Number(options.maxsamples))) : 20;
    const holdafter = Number.isFinite(Number(options.holdafter)) ? Math.max(0, Number(options.holdafter)) : 1000;
    const snapSpeed = () => {
        const wanted = Number(typeof options.snapspeed === 'function' ? options.snapspeed() : options.snapspeed);
        return Number.isFinite(wanted) ? Math.max(0, wanted) : SNAP_SPEED;
    };

    let samples = [];
    let offsets = [];
    let lastseq = null;
    let received = 0;

    const offset = () => Math.min.apply(null, offsets);

    // Drop samples that can no longer be used: keep the newest one at or before the render time.
    const prune = (rendertime) => {
        while (samples.length > 2 && samples[1].ts <= rendertime && samples[0].ts < rendertime - holdafter) {
            samples.shift();
        }
    };

    /**
     * The newest sample at or before index ia that has the hand, not older than HAND_HOLD.
     *
     * @param {string} key 'l' or 'r'.
     * @param {number} ia Index of the newest sample at or before the render time.
     * @param {number} rendertime Render time on the sender's clock.
     * @returns {Object|null}
     */
    const handBefore = (key, ia, rendertime) => {
        for (let i = ia; i >= 0; i--) {
            if (samples[i][key]) {
                return samples[i];
            }
            if (samples[i].ts < rendertime - HAND_HOLD) {
                return null;
            }
        }
        return null;
    };

    /**
     * The first sample after index ia that has the hand.
     *
     * @param {string} key 'l' or 'r'.
     * @param {number} ia Index of the newest sample at or before the render time.
     * @returns {Object|null}
     */
    const handAfter = (key, ia) => {
        for (let i = ia + 1; i < samples.length; i++) {
            if (samples[i][key]) {
                return samples[i];
            }
        }
        return null;
    };

    /**
     * In both samples around the render time, or a short gap: the hand bridged between them.
     *
     * @param {string} key 'l' or 'r'.
     * @param {number} ia Index of the newest sample at or before the render time.
     * @param {Object} prev Sample before.
     * @param {Object} next Sample after.
     * @param {number} rendertime Render time on the sender's clock.
     * @param {boolean} snap The head jumped: a bridged hand jumps with it.
     * @returns {Object|null} {pose, v, gesture}, or null when the gap is too long
     */
    const bridgeHand = (key, ia, prev, next, rendertime, snap) => {
        const bracketing = prev === samples[ia] && next === samples[ia + 1];
        if (!bracketing && next.ts - prev.ts > HAND_HOLD) {
            return null;
        }
        const span = next.ts - prev.ts;
        const t = span > 0 && !snap ? Math.min(1, Math.max(0, (rendertime - prev.ts) / span)) : 1;
        return {pose: mixPose(prev[key], next[key], t), v: 1, gesture: mixGesture(pairOf(prev, key), pairOf(next, key), t)};
    };

    /**
     * The hand held from an earlier sample: still (the newest sample has it), or fading out.
     *
     * @param {string} key 'l' or 'r'.
     * @param {Object} prev Sample before.
     * @param {number} rendertime Render time on the sender's clock.
     * @returns {Object|null} {pose, v, gesture}, or null when held too long
     */
    const holdHand = (key, prev, rendertime) => {
        if (prev === samples[samples.length - 1]) {
            // The newest sample has it: held, as the head is.
            return {pose: prev[key].slice(), v: 1, gesture: pairOf(prev, key)};
        }
        if (rendertime - prev.ts < HAND_HOLD) {
            // A newer sample lacks it: held, fading out.
            return {pose: prev[key].slice(), v: 1 - Math.max(0, rendertime - prev.ts) / HAND_HOLD, gesture: pairOf(prev, key)};
        }
        return null;
    };

    /**
     * One hand at the render time: bridged, held and fading, fading in, or gone.
     *
     * @param {string} key 'l' or 'r'.
     * @param {number} ia Index of the newest sample at or before the render time.
     * @param {number} rendertime Render time on the sender's clock.
     * @param {boolean} snap The head jumped: a bridged hand jumps with it.
     * @returns {Object} {pose: number[7]|null, v: visibility 0..1, gesture: [code, amount]}
     */
    const handAt = (key, ia, rendertime, snap) => {
        const prev = handBefore(key, ia, rendertime);
        const next = handAfter(key, ia);
        if (prev && next) {
            const bridged = bridgeHand(key, ia, prev, next, rendertime, snap);
            if (bridged) {
                return bridged;
            }
        }
        if (prev) {
            const held = holdHand(key, prev, rendertime);
            if (held) {
                return held;
            }
        }
        if (next && ia + 1 < samples.length && next === samples[ia + 1]) {
            // Back after a longer gap: fade in over the interval before it.
            const a = samples[ia];
            const span = next.ts - a.ts;
            const t = span > 0 ? Math.min(1, Math.max(0, (rendertime - a.ts) / span)) : 1;
            return {pose: next[key].slice(), v: t, gesture: pairOf(next, key)};
        }
        return {pose: null, v: 0, gesture: [0, 0]};
    };

    /**
     * The result for the render time from the hands and a head pose.
     *
     * @param {number[]} head Head pose.
     * @param {number} ia Index of the newest sample at or before the render time.
     * @param {number} rendertime Render time on the sender's clock.
     * @param {boolean} snap Whether the head jumped.
     * @returns {Object} {h, l, r, g, lv, rv, snap}
     */
    const resultAt = (head, ia, rendertime, snap) => {
        const left = handAt('l', ia, rendertime, snap);
        const right = handAt('r', ia, rendertime, snap);
        return {
            h: head,
            l: left.pose,
            r: right.pose,
            g: [left.gesture[0], left.gesture[1], right.gesture[0], right.gesture[1]],
            lv: left.v,
            rv: right.v,
            snap: snap,
        };
    };

    const api = {
        /**
         * Add a received sample.
         *
         * @param {Object} sample {seq, ts, h: number[7], l: number[7]|null, r: number[7]|null,
         *     g: [lg, la, rg, ra] (optional)}
         * @param {number} now Local time (ms).
         * @returns {boolean} Whether the sample was kept (false: out of order or invalid).
         */
        push(sample, now) {
            if (!sample || !isPose(sample.h) || !Number.isFinite(Number(sample.seq)) || !Number.isFinite(Number(sample.ts)) ||
                    !Number.isFinite(Number(now))) {
                return false;
            }
            const seq = Number(sample.seq);
            if (lastseq !== null && seq <= lastseq) {
                if (lastseq - seq < SEQ_RESTART) {
                    return false;
                }
                // The sender started again (a new page with the same peer): start again too.
                api.reset();
            }
            lastseq = seq;
            const ts = Number(sample.ts);
            const stored = {
                seq: seq,
                ts: ts,
                h: sample.h.slice(),
                l: isPose(sample.l) ? sample.l.slice() : null,
                r: isPose(sample.r) ? sample.r.slice() : null,
                g: cleanGestures(sample.g),
            };
            // Usually appended; a sender clock that stepped back is sorted in.
            let index = samples.length;
            while (index > 0 && samples[index - 1].ts > ts) {
                index--;
            }
            samples.splice(index, 0, stored);
            while (samples.length > maxsamples) {
                samples.shift();
            }
            offsets.push(Number(now) - ts);
            while (offsets.length > OFFSET_SAMPLES) {
                offsets.shift();
            }
            received = Number(now);
            return true;
        },

        /**
         * The pose to show now.
         *
         * Before the first pair: the first sample. After the last sample: the last one, held.
         * A hand missing from a sample is held for HAND_HOLD ms, fading (lv, rv); a head that moves
         * faster than snapspeed between the two samples jumps to the newer one (snap true).
         *
         * @param {number} now Local time (ms).
         * @returns {Object|null} {h, l, r, g: [lg, la, rg, ra], lv, rv (hand visibility 0..1), snap},
         *     or null before any sample.
         */
        sample(now) {
            if (!samples.length) {
                return null;
            }
            const rendertime = Number(now) - offset() - delay;
            const first = samples[0];
            const last = samples[samples.length - 1];
            if (!(rendertime > first.ts)) {
                return copyOf(first);
            }
            if (rendertime >= last.ts) {
                prune(rendertime);
                const index = samples.length - 1;
                return resultAt(samples[index].h.slice(), index, rendertime, false);
            }
            let i = 0;
            while (i < samples.length - 2 && samples[i + 1].ts <= rendertime) {
                i++;
            }
            const a = samples[i];
            const b = samples[i + 1];
            const span = b.ts - a.ts;
            const t = span > 0 ? Math.min(1, Math.max(0, (rendertime - a.ts) / span)) : 1;
            const snapspeed = snapSpeed();
            const snap = snapspeed > 0 && headSpeed(a, b) > snapspeed;
            const result = resultAt(snap ? b.h.slice() : mixPose(a.h, b.h, t), i, rendertime, snap);
            prune(rendertime);
            return result;
        },

        /**
         * The local time of the newest kept sample.
         *
         * @returns {number} ms, or 0 before any sample.
         */
        lastReceived() {
            return received;
        },

        /** Forget every sample and the clock offset. */
        reset() {
            samples = [];
            offsets = [];
            lastseq = null;
            received = 0;
        },
    };
    return api;
};
