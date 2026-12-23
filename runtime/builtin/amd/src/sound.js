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
 * The room's own sounds: a soft chime when a task is done and a door opening when an escape room is
 * left, made with WebAudio (no sound files), all through one master gain. The HUD's sound button
 * mutes them; the room's audio and video elements follow it (their volume goes to 0). Whether the
 * sounds are muted is remembered in this browser only (a cookie, as Moodle clears localStorage at
 * login), as a convenience. The room's ambient loop (environment.js) plays through the same master gain.
 *
 * Browsers start audio only after a user gesture: prime() (called on the first click or key in the
 * room) makes the audio context; sounds asked for before that are not played.
 *
 * @module     vrroomruntime_builtin/sound
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {string} localStorage key of the mute switch (read when there is no cookie yet). */
const STORE_KEY = 'vrroomruntime_builtin_muted';

/** @var {string} Cookie of the mute switch: Moodle clears localStorage at every login. */
const COOKIE_KEY = 'vrroom_muted';

/** @var {number} Loudness of the room's sounds (master gain while not muted). */
const LEVEL = 0.8;

/**
 * Read the stored mute switch: the cookie, else the older localStorage copy.
 *
 * @returns {boolean}
 */
const readMuted = () => {
    try {
        const found = document.cookie.split(';').map((part) => part.trim()).find((part) => part.indexOf(COOKIE_KEY + '=') === 0);
        if (found) {
            return found.substring(COOKIE_KEY.length + 1) === '1';
        }
    } catch (e) {
        // No cookies: try the browser storage.
    }
    try {
        return window.localStorage.getItem(STORE_KEY) === '1';
    } catch (e) {
        return false;
    }
};

let muted = readMuted();
let context = null;
let master = null;
const media = new Set();
const listeners = new Set();

/**
 * The audio context with its master gain, made on first use (null without WebAudio).
 *
 * @returns {AudioContext|null}
 */
const audio = () => {
    if (!context) {
        const Ctor = window.AudioContext || window.webkitAudioContext;
        if (!Ctor) {
            return null;
        }
        try {
            context = new Ctor();
            master = context.createGain();
            master.gain.value = muted ? 0 : LEVEL;
            master.connect(context.destination);
        } catch (e) {
            context = null;
            master = null;
            return null;
        }
    }
    if (context.state === 'suspended' && typeof context.resume === 'function') {
        Promise.resolve(context.resume()).catch(() => null);
    }
    return context;
};

/**
 * Make (or wake) the audio context: call it from a user gesture.
 */
export const prime = () => {
    audio();
};

/**
 * Whether the audio context has been made (a user gesture happened in the room).
 *
 * @returns {boolean}
 */
export const isPrimed = () => !!context;

/**
 * The audio context and the master gain a sound connects to, so it follows the mute switch (the
 * room's ambient loop). Null before prime() or without WebAudio.
 *
 * @returns {Object|null} {context, output}
 */
export const audioOutput = () => {
    if (!context) {
        return null;
    }
    const ctx = audio();
    return ctx && master ? {context: ctx, output: master} : null;
};

/**
 * Whether the room's sounds are muted.
 *
 * @returns {boolean}
 */
export const isMuted = () => muted;

/**
 * Give a media element the volume of the switch.
 *
 * @param {HTMLMediaElement} element The element.
 */
const applyTo = (element) => {
    try {
        element.volume = muted ? 0 : 1;
    } catch (e) {
        // A media element that refuses a volume keeps its own.
    }
};

/**
 * Mute or unmute the room's sounds (and its audio and video elements).
 *
 * @param {boolean} on Muted.
 */
export const setMuted = (on) => {
    muted = !!on;
    try {
        document.cookie = `${COOKIE_KEY}=${muted ? '1' : '0'}; path=/; max-age=31536000; SameSite=Lax`;
    } catch (e) {
        // Not remembered: cookies blocked.
    }
    try {
        window.localStorage.setItem(STORE_KEY, muted ? '1' : '0');
    } catch (e) {
        // Not remembered: private window or blocked storage.
    }
    if (context && master) {
        master.gain.setTargetAtTime(muted ? 0 : LEVEL, context.currentTime, 0.02);
    }
    media.forEach(applyTo);
    listeners.forEach((fn) => fn(muted));
};

/**
 * Be told when the sounds are muted or unmuted.
 *
 * @param {Function} fn (muted) => void
 * @returns {Function} Stops following.
 */
export const onMuted = (fn) => {
    listeners.add(fn);
    return () => listeners.delete(fn);
};

/**
 * Let a media element of the room follow the switch.
 *
 * @param {HTMLMediaElement} element The element.
 * @returns {Function} Stops following.
 */
export const followMedia = (element) => {
    if (!element) {
        return () => null;
    }
    media.add(element);
    applyTo(element);
    return () => media.delete(element);
};

/**
 * Show the switch on a HUD button: aria-pressed, and the icon of each state
 * ([data-region="vrroom-sound-on"] and [data-region="vrroom-sound-off"]).
 *
 * @param {HTMLElement|null} button The button.
 * @returns {Function} Stops following.
 */
export const bindSoundButton = (button) => {
    if (!button) {
        return () => null;
    }
    const show = (on) => {
        button.setAttribute('aria-pressed', on ? 'true' : 'false');
        const iconon = button.querySelector('[data-region="vrroom-sound-on"]');
        const iconoff = button.querySelector('[data-region="vrroom-sound-off"]');
        if (iconon) {
            iconon.classList.toggle('d-none', on);
        }
        if (iconoff) {
            iconoff.classList.toggle('d-none', !on);
        }
    };
    show(muted);
    listeners.add(show);
    return () => listeners.delete(show);
};

/**
 * Play one soft note.
 *
 * @param {AudioContext} ctx The context.
 * @param {number} frequency Hz.
 * @param {number} start Context time.
 * @param {number} length Seconds.
 * @param {number} level Peak gain.
 * @param {string} type Oscillator type.
 */
const note = (ctx, frequency, start, length, level, type = 'sine') => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, start);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(level, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    osc.connect(gain);
    gain.connect(master);
    osc.start(start);
    osc.stop(start + length + 0.05);
};

/**
 * A short soft chime: a task is done.
 */
export const playChime = () => {
    if (muted || !context) {
        return;
    }
    const ctx = audio();
    if (!ctx || ctx.state !== 'running') {
        return;
    }
    const t = ctx.currentTime + 0.01;
    note(ctx, 880, t, 0.5, 0.12);
    note(ctx, 1318.5, t + 0.11, 0.7, 0.1);
};

/**
 * A public-address chime before an announcement (announcer.js): two soft notes, a third apart, falling, heard from
 * the place the announcement comes from (panned to its side, quieter the farther it is).
 *
 * @param {Object} from {pan (-1..1, left..right), level (0..1)}
 */
export const playAnnouncement = (from = {pan: 0, level: 1}) => {
    if (muted || !context) {
        return;
    }
    const ctx = audio();
    if (!ctx || ctx.state !== 'running') {
        return;
    }
    const level = Math.max(0, Math.min(1, Number(from.level) || 0));
    // The notes go through a panner when the browser has one (StereoPannerNode), else straight to the master gain.
    let out = master;
    if (typeof ctx.createStereoPanner === 'function') {
        out = ctx.createStereoPanner();
        out.pan.setValueAtTime(Math.max(-1, Math.min(1, Number(from.pan) || 0)), ctx.currentTime);
        out.connect(master);
    }
    const t = ctx.currentTime + 0.01;
    [[659.25, 0], [523.25, 0.42]].forEach(([frequency, after]) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(frequency, t + after);
        gain.gain.setValueAtTime(0.0001, t + after);
        gain.gain.exponentialRampToValueAtTime(0.0001 + 0.14 * level, t + after + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + after + 1.1);
        osc.connect(gain);
        gain.connect(out);
        osc.start(t + after);
        osc.stop(t + after + 1.15);
    });
};

/**
 * A door opening: a low creak sliding down, then a bright chord as the light comes in.
 */
export const playDoor = () => {
    if (muted || !context) {
        return;
    }
    const ctx = audio();
    if (!ctx || ctx.state !== 'running') {
        return;
    }
    const t = ctx.currentTime + 0.01;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(110, t);
    osc.frequency.exponentialRampToValueAtTime(55, t + 0.8);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(700, t);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.08, t + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.85);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    osc.start(t);
    osc.stop(t + 0.9);
    [523.25, 659.25, 783.99].forEach((frequency, i) => note(ctx, frequency, t + 0.7 + i * 0.06, 1.1, 0.07));
};

/**
 * A short, very quiet, soft thud: the walker bumped into a wall or the edge of the room.
 */
export const playThud = () => {
    if (muted || !context) {
        return;
    }
    const ctx = audio();
    if (!ctx || ctx.state !== 'running') {
        return;
    }
    const t = ctx.currentTime + 0.005;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(95, t);
    osc.frequency.exponentialRampToValueAtTime(48, t + 0.12);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(240, t);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.05, t + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    osc.start(t);
    osc.stop(t + 0.2);
};
