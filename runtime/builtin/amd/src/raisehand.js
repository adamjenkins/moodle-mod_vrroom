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
 * Raised hands in a live room, and the floor: an audience member raises a hand, the presenter sees the hands in the
 * order they went up and gives one person the floor, whose voice everyone then hears as the presenter's (the stage
 * voice of live/stage, for that person wherever they sit), until the floor is taken back.
 *
 * Who may raise a hand: in a live room, in a room with a stage or a lectern those seated (the audience), in any other
 * room anyone. While the presenter has closed questions ("questions at the end"), the button stays but is greyed out
 * with the reason, and any hand up comes down.
 *
 * What travels (live state, "floor1"; live/codec.js):
 * - each person's own state carries hd while their hand is up;
 * - a presenter's state carries qa {f: who has the floor ('' nobody), q: 1 while questions are closed, n: a change
 *   counter, lo?: a hand the presenter lowered}. Everyone takes qa only from a person the server lets present
 *   (live.canPresent(): the join's present flag, mod/vrroom:present), the highest n winning (then the higher peer id),
 *   so nobody gives themselves the floor or closes questions by forging their state.
 *
 * The floor is computed the same way by every browser, so it ends everywhere at once: a person has the floor while the
 * presenter's qa names them, questions are open, their own hand is still up and the presenter who gave it is still in
 * the room. So it ends when the presenter takes it back or lowers that hand, closes questions or leaves; or when the
 * person lowers their hand, stands up from their seat (which lowers it) or leaves. Nobody is left heard by everyone,
 * and the presenter's own record then forgets them: raising the hand again does not give the floor back unasked.
 * Their microphone is never switched on for them: told they have the floor, they are told to turn it on if it is off.
 *
 * The avatar's arm goes up (live/avatars-lazy.js setHandRaised(), VR Avatar's), and a ✋ marker floats beside
 * the head top of a raised hand (a 🎤 for the person with the floor), clear of the name tag, for
 * everyone. A presenter clicks a marker, or uses the list on their own controls, to give or take back the floor.
 * The list view has none of this (it is 3D-only). In a headset there is no button yet (untested in a headset: the
 * marker and the voice work there as anywhere).
 *
 * @module     vrroomruntime_builtin/raisehand
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import Log from 'core/log';
import {getString, getStrings} from 'core/str';

/** @var {number} How far above the top of a head (m) its hand marker floats. */
const MARKER_LIFT = 0.1;

/**
 * @var {number} How far beside the head (m, to the viewer's right) the marker stands: clear of the name tag at any
 * distance (the tag is centred over the head; live/avatars-lazy.js).
 */
const MARKER_SIDE = 0.35;

/** @var {number} A marker's size close up (m). */
const MARKER_SIZE = 0.32;

/** @var {number} Least size (px across on the screen) of a marker for a presenter. */
const MARKER_MIN_PX = 30;

/** @var {number} How often (ms) the floor is worked out again without an event. */
const RECHECK = 1000;

/** @var {number} How near (px) a click must land to a marker to choose it. */
const MARKER_REACH = 28;

/** @var {string[]} The module's strings. */
const KEYS = ['questionsclosedshort', 'handraise', 'handlower', 'handraised', 'handlowered', 'handsclosed', 'handspanel',
    'handsnone',
    'handsgive', 'handstake', 'handslowerother', 'handsquestions', 'floorme', 'floormicoff', 'floorover', 'handsseat',
    'handsstanding', 'questionsopened', 'questionsclosed', 'handslist', 'floorpeer'];

/**
 * Which of two presenters' records wins: the higher counter, then the higher peer id.
 *
 * @param {Object} a {n, from}
 * @param {Object|null} b {n, from}
 * @returns {boolean} whether a wins over b
 */
export const newerQa = (a, b) => !b || a.n > b.n || (a.n === b.n && String(a.from) > String(b.from));

/**
 * Who has the floor, by the rule every browser applies.
 *
 * @param {Object|null} qa The winning presenter's record {f, q, from}.
 * @param {Function} hasHand peerid → whether that person's hand is up now.
 * @param {Function} isHere peerid → whether that person is in the room now.
 * @returns {string|null} the peer id, or null
 */
export const floorOf = (qa, hasHand, isHere) => {
    if (!qa || qa.q === 1 || !qa.f || !isHere(qa.from) || !isHere(qa.f) || !hasHand(qa.f)) {
        return null;
    }
    return qa.f;
};

/**
 * Create the raised hands of a live room.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} env {live, root (the viewer), stage (its 3D stage element), camera, viewCamera() (optional: the camera
 *     the room is drawn from now, the follow view's when it is on; else camera), canvas, avatars() (the layer
 *     or null), seat() (own seat number, 0 standing), hasStage() (the room has a stage or a lectern), isXr(),
 *     canPresent() (this person may present), announce(text), scene() (the 3D scene, for the markers)}
 * @returns {Object} {update(), click(ndc), setSeated(seated), state(), act(action, peerid), dispose()}
 */
export const createHands = (THREE, env) => {
    const live = env.live;
    const str = {};
    getStrings(KEYS.map((key) => ({key: key, component: 'vrroomruntime_builtin'}))).then((list) => {
        KEYS.forEach((key, i) => {
            str[key] = list[i];
        });
        draw();
        return null;
    }).catch((e) => Log.debug(e));
    const say = (key, a) => getString(key, 'vrroomruntime_builtin', a).then(env.announce).catch((e) => Log.debug(e));

    let mine = false;
    // The others' hands: peerid → the order they went up in (seen by this browser).
    const hands = new Map();
    let order = 0;
    // The winning presenter's record, and this person's own as a presenter.
    let qa = null;
    let myqa = {f: '', q: 0, n: 0};
    // Seats the others sit on (pose s), for the presenter's list.
    const seats = new Map();
    let floor = null;
    let checkedat = 0;
    const selfId = () => (live && typeof live.selfId === 'function' ? live.selfId() : '');
    const isHere = (peerid) => !!peerid && (peerid === selfId()
        || (live.getPeers() || []).some((p) => p.peerid === peerid && p.connected !== false));
    const hasHand = (peerid) => (peerid === selfId() ? mine : hands.has(peerid));
    const nameOf = (peerid) => {
        const peer = (live.getPeers() || []).find((p) => p.peerid === peerid);
        return peer && peer.name ? peer.name : '';
    };
    const presenting = () => !!(env.canPresent && env.canPresent());
    // Markers are sized and clicked as drawn: from the camera the room is drawn from (the follow view's when it is on).
    const view = () => (typeof env.viewCamera === 'function' && env.viewCamera()) || env.camera;
    const joined = () => !!(live && live.isJoined && live.isJoined() && live.carriesFloor && live.carriesFloor());
    const closed = () => !!(qa && qa.q === 1);

    // The audience's button, beside Stand up and Point.
    const bar = env.root.querySelector('.vrroom-standup');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn btn-light shadow d-none';
    button.dataset.action = 'vrroom-raise-hand';
    button.setAttribute('aria-pressed', 'false');
    const reason = document.createElement('span');
    reason.className = 'visually-hidden';
    reason.id = `vrroom-hand-reason-${Math.random().toString(36).slice(2, 8)}`;
    button.setAttribute('aria-describedby', reason.id);
    if (bar) {
        bar.append(button, reason);
    }
    // The presenter's list, on their own controls (top left, clear of the bigger slide view at the top right).
    const panel = document.createElement('section');
    panel.className = 'vrroom-handspanel vrroom-glass d-none';
    panel.setAttribute('role', 'region');
    const title = document.createElement('h3');
    title.className = 'h6 mb-1';
    const list = document.createElement('ol');
    list.className = 'vrroom-handslist';
    const questions = document.createElement('label');
    questions.className = 'vrroom-handsquestions';
    const questionsbox = document.createElement('input');
    questionsbox.type = 'checkbox';
    questionsbox.checked = true;
    const questionstext = document.createElement('span');
    questions.append(questionsbox, questionstext);
    panel.append(title, list, questions);
    // Who has the floor, for everyone (top middle).
    const chip = document.createElement('div');
    chip.className = 'vrroom-floorchip vrroom-glass d-none';
    chip.setAttribute('role', 'status');
    panel.id = `vrroom-handspanel-${Math.random().toString(36).slice(2, 8)}`;
    // With no hand up the list folds to a small chip (top left); clicking or focusing it opens the list and its
    // questions switch, which folds again when the focus leaves it while still no hand is up.
    const fold = document.createElement('button');
    fold.type = 'button';
    fold.className = 'vrroom-handschip vrroom-glass d-none';
    fold.dataset.action = 'vrroom-hands-open';
    fold.setAttribute('aria-expanded', 'false');
    fold.setAttribute('aria-controls', panel.id);
    let unfolded = false;
    if (env.stage) {
        env.stage.append(panel, fold, chip);
    }

    /**
     * Whether this person may raise a hand here now (closed questions aside).
     *
     * @returns {boolean}
     */
    const mayRaise = () => joined() && !presenting() && !env.isXr() && (!env.hasStage() || env.seat() > 0);

    /**
     * Raise or lower the own hand.
     *
     * @param {boolean} on Raised.
     * @param {string} [why] A string key said with it (else hand raised or lowered).
     */
    const setMine = (on, why) => {
        if (mine === on) {
            return;
        }
        mine = on;
        live.setHand(on);
        const layer = env.avatars();
        if (layer && typeof layer.setHandRaised === 'function') {
            layer.setHandRaised('self', on);
        }
        say(why || (on ? 'handraised' : 'handlowered'));
        recompute();
    };

    /**
     * As a presenter: send the own record with a change, its counter above every record seen.
     *
     * @param {Object} change Fields of {f, q, lo}.
     */
    const sendMine = (change) => {
        myqa = Object.assign({}, myqa, change, {n: Math.max(myqa.n, qa ? qa.n : 0) + 1});
        live.setFloor(myqa);
        take(selfId(), myqa);
    };

    /**
     * Take a presenter's record when it wins; a hand the presenter lowered (lo) that is one's own comes down.
     *
     * @param {string} from The sender.
     * @param {Object} record {f, q, n, lo?}
     */
    const take = (from, record) => {
        const entry = Object.assign({}, record, {from: from});
        if (!newerQa(entry, qa)) {
            return;
        }
        const wasclosed = closed();
        qa = entry;
        if (closed() !== wasclosed) {
            say(closed() ? 'questionsclosed' : 'questionsopened');
        }
        if (mine && (closed() || entry.lo === selfId())) {
            setMine(false, closed() ? 'handsclosed' : 'handlowered');
        }
        recompute();
    };

    /** Who has the floor now; the voice, the arms and the words follow. */
    const recompute = () => {
        // A presenter's record naming someone whose hand came down (or who left) is cleared at once, so raising the
        // hand again never gives the floor back without the presenter choosing to.
        if (staleFloor()) {
            sendMine({f: '', lo: ''});
            return;
        }
        const now = floorOf(qa, hasHand, isHere);
        if (now !== floor) {
            const was = floor;
            floor = now;
            const voice = live.getVoice ? live.getVoice() : null;
            if (voice && typeof voice.setFloor === 'function') {
                // The own voice is routed by the others' browsers; here only the others' voices are.
                voice.setFloor(now && now !== selfId() ? now : null);
            }
            announce(now, was, voice);
        }
        draw();
    };

    /** Whether this presenter's own record gives the floor to someone whose hand came down or who left. */
    const staleFloor = () => presenting() && joined() && qa && qa.from === selfId() && qa.f
        && (!hasHand(qa.f) || !isHere(qa.f));

    /**
     * Say who has the floor now.
     *
     * @param {string} now Who has it ('' for nobody).
     * @param {string} was Who had it.
     * @param {Object|null} voice The voice.
     */
    const announce = (now, was, voice) => {
        if (now === selfId()) {
            say(voice && voice.getMicState && voice.getMicState() !== 'on' ? 'floormicoff' : 'floorme');
        } else if (was && !now) {
            say('floorover');
        } else if (now) {
            say('floorpeer', nameOf(now));
        }
    };

    /** The button, the presenter's list and the chip as things stand. */
    const draw = () => {
        drawButton();
        drawPanel();
        // Who has the floor.
        chip.classList.toggle('d-none', !floor);
        if (floor) {
            chip.textContent = floor === selfId() ? `🎤 ${str.floorme || ''}` : `🎤 ${nameOf(floor)}`;
        }
    };

    /** The raise or lower button and why it is off. */
    const drawButton = () => {
        const show = mayRaise() || (mine && joined());
        button.classList.toggle('d-none', !show);
        button.textContent = mine ? (str.handlower || 'Lower hand') : `✋ ${str.handraise || 'Raise hand'}`;
        button.setAttribute('aria-pressed', mine ? 'true' : 'false');
        const off = closed() && !mine;
        button.classList.toggle('disabled', off);
        button.setAttribute('aria-disabled', off ? 'true' : 'false');
        button.title = off ? (str.handsclosed || '') : '';
        reason.textContent = off ? (str.handsclosed || '') : '';
    };

    /** The presenter's list and its folded chip. */
    const drawPanel = () => {
        // The presenter's list: hands in the order they went up. Open by itself while a hand is up; else folded to its
        // chip (none at all in a room with no stage or lectern), or open while the presenter has opened it.
        const up = presenting() ? Array.from(hands.entries()).filter(([peerid]) => isHere(peerid))
            .sort((a, b) => a[1] - b[1]) : [];
        const present = joined() && presenting();
        const listed = present && (up.length > 0 || unfolded);
        panel.classList.toggle('d-none', !listed);
        fold.classList.toggle('d-none', !present || listed || !env.hasStage());
        fold.setAttribute('aria-expanded', listed ? 'true' : 'false');
        fold.textContent = `✋ ${up.length}${closed() ? ` · ${str.questionsclosedshort || ''}` : ''}`;
        fold.setAttribute('aria-label', (str.handspanel || '').replace('{$a}', String(up.length)));
        if (presenting()) {
            title.textContent = (str.handspanel || '').replace('{$a}', String(up.length));
            panel.setAttribute('aria-label', str.handslist || '');
            list.replaceChildren(...(up.length ? up.map(([peerid]) => row(peerid)) : [empty()]));
            questionsbox.checked = !closed();
            questionstext.textContent = str.handsquestions || '';
        }
    };
    const empty = () => {
        const li = document.createElement('li');
        li.className = 'vrroom-muted';
        li.textContent = str.handsnone || '';
        return li;
    };
    const row = (peerid) => {
        const li = document.createElement('li');
        const seat = seats.get(peerid) || 0;
        const where = seat > 0 ? (str.handsseat || '').replace('{$a}', String(seat)) : (str.handsstanding || '');
        const name = document.createElement('span');
        name.textContent = `${nameOf(peerid)} (${where})`;
        const give = document.createElement('button');
        give.type = 'button';
        give.className = 'vrroom-gbtn';
        give.dataset.action = 'vrroom-hand-floor';
        give.dataset.peer = peerid;
        give.textContent = floor === peerid ? (str.handstake || '') : (str.handsgive || '');
        give.setAttribute('aria-pressed', floor === peerid ? 'true' : 'false');
        const lower = document.createElement('button');
        lower.type = 'button';
        lower.className = 'vrroom-gbtn';
        lower.dataset.action = 'vrroom-hand-lower';
        lower.dataset.peer = peerid;
        lower.textContent = str.handslowerother || '';
        li.append(name, give, lower);
        return li;
    };

    /**
     * A presenter's action on a raised hand: floor (give it, or take it back when they have it) or lower.
     *
     * @param {string} action floor or lower
     * @param {string} peerid The person.
     */
    const act = (action, peerid) => {
        if (!presenting() || !joined()) {
            return;
        }
        if (action === 'floor') {
            sendMine({f: floor === peerid ? '' : peerid, lo: ''});
        } else if (action === 'lower') {
            const kept = qa ? qa.f : '';
            sendMine({f: floor === peerid ? '' : kept, lo: peerid});
        } else if (action === 'questions') {
            const close = !closed();
            const kept = qa ? qa.f : '';
            sendMine({q: close ? 1 : 0, f: close ? '' : kept, lo: ''});
        }
    };

    button.addEventListener('click', () => {
        if (!joined()) {
            return;
        }
        if (closed() && !mine) {
            say('handsclosed');
            return;
        }
        setMine(!mine);
    });
    panel.addEventListener('click', (e) => {
        const b = e.target.closest('[data-action^="vrroom-hand-"]');
        if (b) {
            act(b.dataset.action === 'vrroom-hand-floor' ? 'floor' : 'lower', b.dataset.peer);
        }
    });
    questionsbox.addEventListener('change', () => act('questions', ''));
    const unfold = () => {
        unfolded = true;
        draw();
        questionsbox.focus();
    };
    fold.addEventListener('click', unfold);
    fold.addEventListener('focus', unfold);
    panel.addEventListener('focusout', (e) => {
        if (unfolded && !panel.contains(e.relatedTarget)) {
            unfolded = false;
            draw();
        }
    });

    const unsubscribe = live ? [
        live.on('peerstate', ({peerid, state}) => {
            if (!state) {
                return;
            }
            if (state.hd && !hands.has(peerid)) {
                hands.set(peerid, ++order);
                if (presenting()) {
                    say('handraised');
                }
            } else if (!state.hd && hands.has(peerid)) {
                hands.delete(peerid);
            }
            if (state.qa && live.canPresent && live.canPresent(peerid)) {
                take(peerid, state.qa);
            }
            raiseArm(peerid, !!state.hd);
            recompute();
        }),
        live.on('pose', ({peerid, pose}) => {
            if (pose && Number.isInteger(pose.s)) {
                seats.set(peerid, pose.s);
            }
        }),
        live.on('peerleft', ({peerid}) => {
            hands.delete(peerid);
            seats.delete(peerid);
            if (qa && qa.from === peerid) {
                // The presenter who gave the floor left: their record goes with them.
                qa = null;
            }
            recompute();
        }),
    ] : [];

    // Arms raised on the avatars that have them (live/avatars-lazy.js setHandRaised, when VR Avatar's layer has it).
    const armed = new Set();
    const raiseArm = (peerid, on) => {
        const layer = env.avatars();
        if (!layer || typeof layer.setHandRaised !== 'function' || armed.has(peerid) === on) {
            return;
        }
        if (on) {
            armed.add(peerid);
        } else {
            armed.delete(peerid);
        }
        layer.setHandRaised(peerid, on);
    };

    // Markers over raised hands (and the floor), for everyone; a presenter clicks one to give or take back the floor.
    const markers = new Map();
    const markerTexture = (glyph) => {
        const canvas = document.createElement('canvas');
        canvas.width = 128;
        canvas.height = 128;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = 'rgba(18, 22, 28, 0.85)';
        ctx.beginPath();
        ctx.arc(64, 64, 58, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffc107';
        ctx.lineWidth = 8;
        ctx.stroke();
        ctx.font = '72px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(glyph, 64, 70);
        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        return texture;
    };
    const textures = {};
    /**
     * A marker's size (m): MARKER_SIZE close up; for a presenter, never under MARKER_MIN_PX across on the screen, so a
     * hand half-way up a large hall can be found and clicked.
     *
     * @param {Object} at THREE.Vector3 where it is.
     * @returns {number}
     */
    const markerSize = (at) => {
        if (!presenting()) {
            return MARKER_SIZE;
        }
        const height = env.canvas.clientHeight || 1;
        const up = new THREE.Vector3().setFromMatrixColumn(view().matrixWorld, 1);
        const a = at.clone().project(view());
        const b = at.clone().add(up).project(view());
        const perMetre = Math.abs(b.y - a.y) * height / 2;
        return perMetre > 0 ? Math.min(MARKER_SIZE * 6, Math.max(MARKER_SIZE, MARKER_MIN_PX / perMetre)) : MARKER_SIZE;
    };
    const markerFor = (peerid, glyph) => {
        let marker = markers.get(peerid);
        if (!marker) {
            marker = new THREE.Sprite(new THREE.SpriteMaterial({transparent: true, depthTest: false}));
            marker.scale.set(MARKER_SIZE, MARKER_SIZE, 1);
            marker.renderOrder = 3;
            marker.name = `vrroom-hand-${peerid}`;
            markers.set(peerid, marker);
            env.scene().add(marker);
        }
        textures[glyph] = textures[glyph] || markerTexture(glyph);
        if (marker.material.map !== textures[glyph]) {
            marker.material.map = textures[glyph];
            marker.material.needsUpdate = true;
        }
        return marker;
    };

    return {
        /**
         * Once a frame: markers over the raised hands and the floor, and the button's place (seated or not); once a
         * second the floor is worked out again, so someone gone without a word (a closed tab) ends it within seconds.
         */
        update() {
            const now = Date.now();
            if (now - checkedat > RECHECK) {
                checkedat = now;
                hands.forEach((n, peerid) => {
                    if (!isHere(peerid)) {
                        hands.delete(peerid);
                    }
                });
                recompute();
            }
            const layer = env.avatars();
            const heads = layer && typeof layer.getPeerHeads === 'function' ? layer.getPeerHeads() : new Map();
            const shown = new Set();
            const right = new THREE.Vector3().setFromMatrixColumn(view().matrixWorld, 0).setY(0).normalize();
            hands.forEach((n, peerid) => {
                const head = heads.get(peerid);
                if (head) {
                    const marker = markerFor(peerid, floor === peerid ? '🎤' : '✋');
                    marker.position.set(head[0], head[1] + MARKER_LIFT, head[2]).addScaledVector(right, MARKER_SIDE);
                    marker.scale.setScalar(markerSize(marker.position));
                    marker.visible = true;
                    shown.add(peerid);
                }
            });
            markers.forEach((marker, peerid) => {
                if (!shown.has(peerid)) {
                    marker.visible = false;
                }
            });
            const show = mayRaise() || (mine && joined());
            if (button.classList.contains('d-none') === show) {
                draw();
            }
        },

        /**
         * A click on the room: a presenter's click on a hand marker gives that person the floor (or takes it back).
         *
         * @param {Object} ndc {x, y}
         * @returns {boolean} Whether it took the click.
         */
        click(ndc) {
            if (!presenting() || !joined() || !ndc) {
                return false;
            }
            const rect = env.canvas.getBoundingClientRect();
            const at = {x: (ndc.x + 1) / 2 * rect.width, y: (1 - ndc.y) / 2 * rect.height};
            let best = null;
            markers.forEach((marker, peerid) => {
                if (!marker.visible || !hands.has(peerid)) {
                    return;
                }
                const p = marker.position.clone().project(view());
                const d = Math.hypot((p.x + 1) / 2 * rect.width - at.x, (1 - p.y) / 2 * rect.height - at.y);
                if (p.z < 1 && d < MARKER_REACH && (!best || d < best.d)) {
                    best = {peerid: peerid, d: d};
                }
            });
            if (!best) {
                return false;
            }
            act('floor', best.peerid);
            return true;
        },

        /**
         * The own seat changed: standing up lowers a raised hand (in a room with a stage or a lectern).
         *
         * @param {boolean} seated Seated now.
         */
        setSeated(seated) {
            if (!seated && mine && env.hasStage()) {
                setMine(false);
            }
            draw();
        },

        /**
         * Where things stand (for tests).
         *
         * @returns {Object} {mine, hands: [peerid in order], floor, closed, qa}
         */
        state: () => ({mine: mine, hands: Array.from(hands.entries()).sort((a, b) => a[1] - b[1]).map(([p]) => p),
            floor: floor, closed: closed(), qa: qa ? {f: qa.f, q: qa.q, n: qa.n, from: qa.from} : null,
            button: !button.classList.contains('d-none'), disabled: button.getAttribute('aria-disabled') === 'true'}),

        /**
         * Do what the controls do (for tests): raise or lower the own hand, or a presenter's floor, lower, questions.
         *
         * @param {string} action hand, floor, lower or questions
         * @param {string} [peerid] The person.
         */
        act(action, peerid) {
            if (action === 'hand') {
                button.click();
            } else {
                act(action, peerid);
            }
        },

        /** Release everything; a raised hand and a given floor end with it. */
        dispose() {
            unsubscribe.forEach((u) => (typeof u === 'function' ? u() : null));
            if (mine && live) {
                live.setHand(false);
            }
            markers.forEach((marker) => {
                if (marker.parent) {
                    marker.parent.remove(marker);
                }
                marker.material.dispose();
            });
            Object.values(textures).forEach((t) => t.dispose());
            button.remove();
            reason.remove();
            panel.remove();
            fold.remove();
            chip.remove();
        },
    };
};
