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
 * Dancing: the Dance button opens the avatar's moves (VR Avatar's list, live/avatars-lazy moveList() or, with no live room,
 * live/avatarmotion-lazy MOVES, in the same order); choosing one plays it.
 *
 * The own avatar is shown dancing from outside (selfview.js: standing, the view turns on for the move's length). In a
 * live room the move goes to everyone with the own state ("dance1": dn {m: name, s: start on this browser's clock, n:
 * counter}); each browser starts it on its own clock (the peer's clock offset, as exhibits do), so everyone sees the
 * same point of it, a late arrival too. A name a browser does not know is ignored (live/avatars-lazy playMove() gives 0).
 *
 * One move at a time: choosing again while dancing stops it (the button reads Stop dancing). A move ends at its end,
 * or when the person walks off, sits down or stands up, raises a hand, or leaves; the next one may start COOLDOWN ms
 * after. Seated, only the moves that can be played seated (the wave). The menu says in a line at its top why it offers
 * fewer moves, or none (seated, a hand raised, too soon after the last, none here: menuNote()), and a refused choice
 * keeps it open with the reason; the line is also said aloud. Others' moves arriving faster than PEER_GAP
 * apart are not played. With the activity's "Dancing" off (livedance 0), a live room has no Dance button and plays no
 * one's moves. With reduced motion asked for, others' moves are not played (one's own, chosen, still is). Not in a
 * headset (no button there yet); the list view has none.
 *
 * @module     vrroomruntime_builtin/dance
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import Log from 'core/log';
import {getString, getStrings} from 'core/str';

/** @var {number} How long (ms) after a move ends before the next may start. */
export const COOLDOWN = 2000;

/** @var {number} Least time (ms) between two of a peer's moves that are played. */
export const PEER_GAP = 1000;

/** @var {number} How far (m) one may drift from where a dance began before it stops (walking off). */
const WALK_OFF = 0.3;

/**
 * A move's name for people when it has no string: "runningman" → "Runningman".
 *
 * @param {string} name Move name.
 * @returns {string}
 */
export const plainLabel = (name) => String(name).charAt(0).toUpperCase() + String(name).slice(1);

/**
 * Whether a peer's dance record should be played now: a new one (its counter changed), not too soon after the last one
 * played, and not already over.
 *
 * @param {Object|null} last The last played {n, at (ms, local)} or null.
 * @param {Object} dn The record {m, s, n}.
 * @param {number} ago How long ago it started on this browser's clock (ms).
 * @param {number} length The move's length (ms; 0 unknown).
 * @param {number} now This browser's clock (ms).
 * @returns {boolean}
 */
export const shouldPlay = (last, dn, ago, length, now) => {
    if (!dn || !length || ago >= length) {
        return false;
    }
    if (last && last.n === dn.n) {
        return false;
    }
    return !(last && now - last.at < PEER_GAP);
};

/**
 * The moves in menu order from VR Avatar's list: the layer's moveList() when there is a layer, else avatarmotion's MOVES
 * in the same shape (labels: local_vravatar's move_<name>).
 *
 * @param {Object|null} layer live/avatars-lazy layer.
 * @param {Object|null} moves avatarmotion MOVES.
 * @param {boolean} seated Only those that can be played seated.
 * @returns {Object[]} [{name, label: {key, component}, seated, hat, ms}]
 */
export const listMoves = (layer, moves, seated) => {
    if (layer && typeof layer.moveList === 'function') {
        return layer.moveList(seated);
    }
    return Object.keys(moves || {}).filter((name) => !seated || moves[name].seated).map((name) => ({
        name: name, label: {key: 'move_' + name, component: 'local_vravatar'}, seated: !!moves[name].seated,
        hat: !!moves[name].hat, ms: moves[name].duration,
    }));
};

/**
 * The dance moves' labels: the avatar designer's string (local_vravatar, when installed), else this plugin's copy,
 * else the name made readable.
 *
 * @param {Object[]} list The moves ({name, label}).
 * @returns {Promise<Map>} Name to label.
 */
const moveLabels = (list) => {
    const missing = (text) => typeof text !== 'string' || text === '' || text.indexOf('[[') === 0;
    const fetch = (keys) => getStrings(keys).catch(() => keys.map(() => ''));
    const pick = (text, own, name) => {
        if (!missing(text)) {
            return text;
        }
        return !missing(own) ? own : plainLabel(name);
    };
    return Promise.all([fetch(list.map((m) => m.label)),
        fetch(list.map((m) => ({key: 'dancemove_' + m.name, component: 'vrroomruntime_builtin'})))])
    .then(([texts, own]) => new Map(list.map((m, k) => [m.name, pick(texts[k], own[k], m.name)])));
};

/** The Dance button's icon: two music notes, in the toolbar's line style. */
const ICON = '<svg class="vrroom-icon" aria-hidden="true" focusable="false" width="18" height="18" viewBox="0 0 24 24" '
    + 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'
    + '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>';

/**
 * The Dance button's name and state: "Dance" opening the moves, or "Stop dancing", pressed, while a move plays.
 *
 * @param {boolean} dancing Whether the own move is playing.
 * @param {Object} strings {dance, stop}.
 * @returns {Object} {label, pressed, haspopup}
 */
export const buttonState = (dancing, strings) => ({
    label: (dancing ? strings.stop : strings.dance) || '',
    pressed: dancing,
    haspopup: !dancing,
});

/**
 * Why the menu offers fewer moves than the whole list, or none: the key of the line it shows at its top (this plugin's
 * strings), or '' when it offers them all.
 *
 * @param {Object} now {seated (sitting), handup (a hand raised), waiting (too soon after the last move), names (the
 *     moves it offers), all (how many there are in all)}.
 * @returns {string}
 */
export const menuNote = (now) => {
    if (now.handup) {
        return 'dancehand';
    }
    if (now.waiting) {
        return 'dancewait';
    }
    if (!now.names.length) {
        return 'dancenone';
    }
    if (now.seated && now.names.length < now.all) {
        return now.names.length === 1 && now.names[0] === 'wave' ? 'dancenoteseated' : 'dancenoteseatedsome';
    }
    return '';
};

/**
 * Create the Dance button and play moves.
 *
 * @param {Object} env {live (or null), root, isXr(), allowed (dancing allowed here: a live room with livedance on, or no
 *     live room), reduced() (reduced motion asked for), announce(text), avatars() (live/avatars-lazy layer or null), selfview
 *     (selfview.js: in a headset the avatar dances before the visitor), seated(), position() → [x, y, z], walking(),
 *     handUp(), loadMotion() → Promise of live/avatarmotion-lazy}
 * @returns {Object} {update(), setSeated(seated), offer(), allowed(), dancing(), stop(), state(), act(name), dispose()}
 */
export const createDance = (env) => {
    const live = env.live || null;
    const say = (key, a) => getString(key, 'vrroomruntime_builtin', a).then(env.announce).catch((e) => Log.debug(e));
    // The own dance: {name, at [x, y, z], ends (ms)} or null; when the next may start; the counter sent.
    let mine = null;
    let readyat = 0;
    let counter = 0;
    let motion = null;
    const labels = new Map();
    // Peers' records: peerid → {dn, n played, at (ms, when played)}.
    const peers = new Map();

    // The button sits in the room's toolbar, just right of the sound button; on a phone the toolbar's More menu
    // carries it, as it does the other .vrroom-hud-extra buttons. The moves open under the toolbar, at the right.
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'vrroom-gbtn vrroom-hud-icon vrroom-hud-extra d-none';
    button.dataset.action = 'vrroom-dance';
    button.setAttribute('aria-haspopup', 'true');
    button.setAttribute('aria-expanded', 'false');
    button.innerHTML = ICON;
    const buttonName = document.createElement('span');
    buttonName.className = 'visually-hidden';
    button.appendChild(buttonName);
    // The menu: a line saying why it offers fewer moves (or none), then the moves.
    const menu = document.createElement('div');
    menu.className = 'vrroom-dancemenu vrroom-glass d-none';
    const uid = Math.random().toString(36).slice(2, 8);
    menu.id = `vrroom-dancemenu-${uid}`;
    const note = document.createElement('p');
    note.className = 'vrroom-dancenote d-none';
    note.id = `vrroom-dancenote-${uid}`;
    note.tabIndex = -1;
    const list = document.createElement('div');
    list.className = 'vrroom-dancemoves';
    list.setAttribute('role', 'menu');
    menu.append(note, list);
    button.setAttribute('aria-controls', menu.id);
    const sound = env.root.querySelector('.vrroom-hud-buttons [data-action="vrroom-sound-toggle"]');
    const toolbar = env.root.querySelector('.vrroom-hud-buttons');
    if (sound) {
        sound.after(button);
    } else if (toolbar) {
        toolbar.appendChild(button);
    }
    const stage = env.root.querySelector('[data-region="vrroom-stage"]') || env.root;
    stage.appendChild(menu);
    const strings = {};
    getStrings([{key: 'dance', component: 'vrroomruntime_builtin'}, {key: 'dancestop', component: 'vrroomruntime_builtin'},
        {key: 'dancemenu', component: 'vrroomruntime_builtin'}]).then(([dance, stop, title]) => {
        strings.dance = dance;
        strings.stop = stop;
        list.setAttribute('aria-label', title);
        draw();
        return null;
    }).catch((e) => Log.debug(e));

    const joined = () => !!(live && live.isJoined && live.isJoined() && live.carriesDance && live.carriesDance());
    const layer = () => (env.avatars ? env.avatars() : null);

    /** Load the moves (avatarmotion) and their labels once. */
    const ready = env.loadMotion().then((module) => {
        motion = module;
        // Labels: the avatar designer's (local_vravatar, when installed), else this plugin's copy, else the name.
        return moveLabels(listMoves(layer(), motion.MOVES, false));
    }).then((found) => {
        found.forEach((label, name) => labels.set(name, label));
        draw();
        return null;
    }).catch((e) => Log.debug(e));

    const labelOf = (name) => labels.get(name) || plainLabel(name);

    /** Show or hide the button and set its words. */
    const draw = () => {
        const shown = !!motion && env.allowed && !env.isXr() && (!live || joined() || !live.isJoined || !live.isJoined());
        button.classList.toggle('d-none', !shown);
        const state = buttonState(!!mine, strings);
        buttonName.textContent = state.label;
        button.title = state.label;
        button.setAttribute('aria-haspopup', state.haspopup ? 'true' : 'false');
        if (state.pressed) {
            button.setAttribute('aria-pressed', 'true');
        } else {
            button.removeAttribute('aria-pressed');
        }
        if (!shown || mine) {
            closeMenu(false);
        }
    };

    const closeMenu = (focus) => {
        if (menu.classList.contains('d-none')) {
            return;
        }
        menu.classList.add('d-none');
        button.setAttribute('aria-expanded', 'false');
        if (focus) {
            button.focus();
        }
    };

    /**
     * Show the menu's line (and say it), or hide it.
     *
     * @param {string} key A string of this plugin, or '' for none.
     */
    const setNote = (key) => {
        note.classList.toggle('d-none', !key);
        if (!key) {
            note.textContent = '';
            list.removeAttribute('aria-describedby');
            return;
        }
        list.setAttribute('aria-describedby', note.id);
        getString(key, 'vrroomruntime_builtin').then((text) => {
            note.textContent = text;
            env.announce(text);
            return null;
        }).catch((e) => Log.debug(e));
    };

    /**
     * Why a move cannot start now: a string key, or '' when it can.
     *
     * @returns {string}
     */
    const refusal = () => {
        if (env.handUp()) {
            return 'dancehand';
        }
        return Date.now() < readyat ? 'dancewait' : '';
    };

    /**
     * The moves that can be played here now, and the key of the line saying why when that is fewer than all.
     *
     * @returns {Promise<Object>} {offered: [{name}], key}
     */
    const offer = () => env.selfview.moves().then((can) => {
        const seated = env.seated();
        const handup = env.handUp();
        const offered = handup ? [] : listMoves(layer(), motion.MOVES, seated).filter((m) => seated || can.indexOf(m.name) >= 0);
        return {offered: offered, key: menuNote({seated: seated, handup: handup, waiting: Date.now() < readyat,
            names: offered.map((m) => m.name), all: listMoves(layer(), motion.MOVES, false).length})};
    });

    /**
     * Open the menu with the moves that can be played here now, and a line saying why when that is fewer than all.
     *
     * @param {string} [why] A reason to show instead (a move just refused).
     */
    const openMenu = (why) => {
        offer().then(({offered, key}) => {
            list.replaceChildren(...offered.map((m) => {
                const item = document.createElement('button');
                item.type = 'button';
                item.className = 'btn btn-light btn-sm';
                item.setAttribute('role', 'menuitem');
                item.dataset.move = m.name;
                item.textContent = labelOf(m.name);
                return item;
            }));
            setNote(why || key);
            menu.classList.remove('d-none');
            button.setAttribute('aria-expanded', 'true');
            const first = list.querySelector('[role="menuitem"]');
            (first || note).focus();
            return null;
        }).catch((e) => Log.debug(e));
    };

    /**
     * Say in the menu why a move was refused; in a headset, where the page is not seen, the hand's menu does (xrmenu.js).
     *
     * @param {string} why A string key.
     */
    const refuse = (why) => {
        if (!env.isXr()) {
            openMenu(why);
        }
    };

    /**
     * End the own dance (and tell the others).
     *
     * @param {boolean} quiet Say nothing.
     */
    const stop = (quiet) => {
        if (!mine) {
            return;
        }
        mine = null;
        readyat = Date.now() + COOLDOWN;
        env.selfview.stopDance();
        const l = layer();
        if (l && l.stopMove) {
            l.stopMove('self');
        }
        if (live && live.setDance) {
            live.setDance(null);
        }
        if (!quiet) {
            say('dancestopped');
        }
        draw();
    };

    /**
     * Dance a move.
     *
     * @param {string} name Move name.
     * @returns {Promise<string>} '' when it is danced, else why not: a string key.
     */
    const start = (name) => {
        if (!motion || !Object.prototype.hasOwnProperty.call(motion.MOVES, name) || !env.allowed) {
            return Promise.resolve('dancecannot');
        }
        const why = refusal();
        if (why) {
            refuse(why);
            return Promise.resolve(why);
        }
        stop(true);
        readyat = 0;
        return env.selfview.dance(name).then((length) => {
            if (!length) {
                refuse('dancecannot');
                return 'dancecannot';
            }
            const now = Date.now();
            mine = {name: name, at: env.position(), ends: now + length};
            const l = layer();
            if (l && l.playMove) {
                l.playMove('self', name, 0);
            }
            if (joined() && live.setDance) {
                counter += 1;
                live.setDance({m: name, s: now, n: counter});
            }
            say('dancing', labelOf(name));
            draw();
            return '';
        }).catch((e) => {
            Log.debug(e);
            return 'dancecannot';
        });
    };

    button.addEventListener('click', () => {
        if (mine) {
            stop(false);
        } else if (menu.classList.contains('d-none')) {
            openMenu();
        } else {
            closeMenu(true);
        }
    });
    menu.addEventListener('click', (e) => {
        const item = e.target.closest('[data-move]');
        if (!item) {
            return;
        }
        const why = refusal();
        if (why) {
            // Refused: the menu stays open and says why.
            setNote(why);
            return;
        }
        closeMenu(true);
        start(item.dataset.move);
    });
    // A press anywhere else closes the moves, as it does the toolbar's other popovers (they share the corner).
    const onOutside = (e) => {
        if (!menu.contains(e.target) && !button.contains(e.target)) {
            closeMenu(false);
        }
    };
    document.addEventListener('pointerdown', onOutside, true);
    menu.addEventListener('keydown', (e) => {
        const items = Array.from(list.querySelectorAll('[role="menuitem"]'));
        const at = items.indexOf(document.activeElement);
        if (e.key === 'Escape') {
            e.preventDefault();
            closeMenu(true);
        } else if (!items.length) {
            return;
        } else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
            e.preventDefault();
            items[(at + 1) % items.length].focus();
        } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
            e.preventDefault();
            items[(at - 1 + items.length) % items.length].focus();
        } else if (e.key === 'Home' || e.key === 'End') {
            e.preventDefault();
            items[e.key === 'Home' ? 0 : items.length - 1].focus();
        }
    });

    /**
     * Play a peer's record if it is new (the layer may come later: tried again each frame until played).
     *
     * @param {string} peerid The peer.
     */
    const playPeer = (peerid) => {
        const entry = peers.get(peerid);
        const l = layer();
        if (!entry || !entry.dn || entry.played === entry.dn.n || !l || !l.playMove || !motion) {
            return;
        }
        const dn = entry.dn;
        const move = motion.MOVES[dn.m];
        const now = Date.now();
        const ago = Math.max(0, now - (live.localTime ? live.localTime(peerid, dn.s) : dn.s));
        entry.played = dn.n;
        if (!shouldPlay(entry.last, dn, ago, move ? move.duration : 0, now)) {
            return;
        }
        if (l.playMove(peerid, dn.m, ago) > 0) {
            entry.last = {n: dn.n, at: now};
        }
    };

    const unsubscribe = live ? [
        live.on('peerstate', ({peerid, state}) => {
            if (!state) {
                return;
            }
            const entry = peers.get(peerid) || {dn: null, played: null, last: null};
            peers.set(peerid, entry);
            const dn = env.allowed && !env.reduced() ? state.dn || null : null;
            if (!dn && entry.dn) {
                const l = layer();
                if (l && l.stopMove) {
                    l.stopMove(peerid);
                }
            }
            entry.dn = dn;
            playPeer(peerid);
        }),
        live.on('peerleft', ({peerid}) => {
            peers.delete(peerid);
        }),
        live.on('joined', () => draw()),
    ] : [];

    return {
        /** Once a frame: the own dance ends at its end, or when one walks off or raises a hand; peers wait for the layer. */
        update() {
            if (mine) {
                const at = env.position();
                const drift = at && mine.at ? Math.hypot(at[0] - mine.at[0], at[2] - mine.at[2]) : 0;
                if (Date.now() >= mine.ends) {
                    stop(true);
                } else if (drift > WALK_OFF || env.walking() || env.handUp()) {
                    stop(false);
                }
            }
            peers.forEach((entry, peerid) => playPeer(peerid));
            draw();
        },

        /**
         * Sitting down or standing up ends a dance.
         */
        setSeated() {
            stop(true);
        },

        /**
         * What the hand's menu offers in a headset.
         *
         * @returns {Promise<Object>} {moves: [{name, label}], note (a string key, or '')}; no moves where dancing is not allowed
         */
        offer: () => ready.then(() => (env.allowed && motion ? offer() : {offered: [], key: 'dancenone'}))
            .then(({offered, key}) => ({moves: offered.map((m) => ({name: m.name, label: labelOf(m.name)})), note: key})),

        /** @returns {boolean} Whether dancing is allowed here. */
        allowed: () => env.allowed,

        /** @returns {boolean} Whether the own move is playing. */
        dancing: () => !!mine,

        /** End the own dance. */
        stop: () => stop(false),

        /**
         * Where things stand (for tests).
         *
         * @returns {Object} {button, mine, peers: {peerid: move playing}, moves: [names], ready (the next may start), menu
         *     (the labels it offers), note (its line, or '')}
         */
        state: () => {
            const l = layer();
            const playing = {};
            peers.forEach((entry, peerid) => {
                playing[peerid] = l && l.playingMove ? l.playingMove(peerid) : '';
            });
            return {button: !button.classList.contains('d-none'), mine: mine ? mine.name : '', peers: playing,
                moves: motion ? listMoves(layer(), motion.MOVES, env.seated()).map((m) => m.name) : [],
                ready: Date.now() >= readyat, menu: Array.from(menu.querySelectorAll('[data-move]')).map((b) => b.textContent),
                note: note.classList.contains('d-none') ? '' : note.textContent};
        },

        /**
         * Do what the controls do (for tests): a move's name dances it, 'stop' stops, 'menu' opens the menu.
         *
         * @param {string} what Move name, stop or menu.
         * @returns {Promise} When the menu or the move is under way; of a move: '' or why not (a string key).
         */
        act(what) {
            if (what === 'stop') {
                stop(false);
                return Promise.resolve();
            }
            if (what === 'menu') {
                return ready.then(() => openMenu());
            }
            return ready.then(() => start(what));
        },

        /** Release everything; a dance ends with it. */
        dispose() {
            stop(true);
            unsubscribe.forEach((u) => (typeof u === 'function' ? u() : null));
            document.removeEventListener('pointerdown', onOutside, true);
            button.remove();
            menu.remove();
        },
    };
};
