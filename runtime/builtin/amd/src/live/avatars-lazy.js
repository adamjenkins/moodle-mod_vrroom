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
 * The avatar layer of the 3D view in a live room.
 *
 * It sends the own pose about 12 times a second, shows the other people as avatars (interpolated
 * a little in the past), and places their voices at their heads. It talks only to the live
 * controller, never to the transport, so another transport does not change it.
 *
 * Each avatar wears the person's appearance (from the live-room peer list: a "vrroom-avatar/1"
 * JSON text, a picture URL and a JSON object of costume model URLs {outfit, hat}, each '' for none)
 * and can show their webcam on its face screen. A person holding a room role that has a costume wears it over their
 * own design (setRoleCostumes(), from the room's roles; the role they hold is their live state's rl, by the server's
 * word, so a late joiner sees it from the next state): their own clothes come back when they hold none.
 * Their webcam:
 * setVideo(peerid, stream) gives a person's media stream (or null), and the video fades in while the
 * stream has a live, unmuted video track, and fades back to the face when the track ends or is muted.
 * The layer registers itself with the live controller's attachVideoSink() to get these calls.
 *
 * Own camera: no own avatar is drawn (the view is first person), so setLocalVideo(stream) shows a
 * small mirrored self view in the corner of the overlay element given as option (overlay or
 * getOverlay()); without one it only keeps the stream.
 *
 * In a 360° photo room (option isPanorama() true) everyone looks from the centre of the photo, so
 * the others are drawn on a ring of 1.4 m around it (live/ring.js): each at an angle from a hash of
 * their peer id, the same for every viewer, facing where they look; the positions they send are not used.
 *
 * Avatars kept per peer, created, updated and removed as people come and go, follow mod_gear's
 * collaborative viewer.
 *
 * @module     vrroomruntime_builtin/live/avatars-lazy
 * @copyright  2026 Boban Blagojevic
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import Log from 'core/log';
import {snapSpeed} from 'vrroomruntime_builtin/flight';
import {createInterpolator} from 'vrroomruntime_builtin/live/interpolation';
import {createPoseSource} from 'vrroomruntime_builtin/live/posesource';
import {HELD, holdPoints, heldItems, gripInRoom, createAvatar, parseAppearance, parseAssets, cleanPictureUrl, hasLiveVideo,
    FADE_MS, COLOURS, colourHex, hueOf, STANDING_HEAD_HEIGHT, dressedAppearance} from 'vrroomruntime_builtin/live/avatarmodel-lazy';
import {createSpawnFlash, prefersReducedMotion, timeline as flashTimeline} from 'vrroomruntime_builtin/live/spawnflash';
import {ringPose, movedPose} from 'vrroomruntime_builtin/live/ring';
import {MOVES} from 'vrroomruntime_builtin/live/avatarmotion-lazy';
import {createPointerMark, createNameTag, rayStart, TAG} from 'vrroomruntime_builtin/live/pointmarks';

/** Seconds between two own pose messages (12 Hz). */
const SEND_INTERVAL = 1 / 12;

/** A pose is sent at least this often, even when standing still (ms). */
const SEND_IDLE = 1000;

/** Moves smaller than this are not sent (m). */
const MOVE_MIN = 0.01;

/** Turns smaller than this are not sent: cos of half of 1 degree. */
const TURN_MIN_DOT = Math.cos((Math.PI / 180) / 2);

/**
 * An avatar without a pose for this long is hidden (ms). Somebody whose browser says nothing for a while stands where they stood
 * until the server says they are gone (room_manager::KEPT_FOR, and the time until it is asked).
 */
const HIDE_AFTER = 90000;

/** How often the floor under a peer is looked up (ms). */
const FLOOR_MS = 200;

/**
 * Flying peers (no wire change: told from where the head is). A peer whose feet (a standing head's height below the
 * head) are more than gap metres above the floor under them, or who has no floor under them in a room with a walk
 * mesh, is aloft; in a room where no walk floor has been found, aloft is the head above high or below low (a flat
 * floor at y 0). Aloft (or not) must last dwell ms before the avatar takes off (or lands). The floor below a flier is
 * looked for in steps of 2 m down to depth metres under the feet.
 */
/** How close (m) a ray must pass to a seated person's body line to poke them when it misses their meshes. */
export const POKE_REACH = 0.22;

export const FLIGHT = Object.freeze({gap: 0.7, high: 2.3, low: -0.2, dwell: 300, depth: 60});

/**
 * Whether a person is aloft now, and the floor under them.
 *
 * @param {Function|null} floorAt (x, z, nearY) → the walk floor within 1 m of nearY, or null (none, or no walk mesh).
 * @param {number[]} head [x, y, z] (room).
 * @param {boolean} walkfloor A walk floor has been found in this room (it has a walk mesh).
 * @returns {Object} {aloft, near (the floor at the feet, or null), below (the floor under a flier, or null),
 *     found (a walk floor was found)}
 */
export const aloftAt = (floorAt, head, walkfloor) => {
    const feet = head[1] - STANDING_HEAD_HEIGHT;
    const lookup = (y) => {
        const floor = typeof floorAt === 'function' ? floorAt(head[0], head[2], y) : null;
        return Number.isFinite(floor) ? Number(floor) : null;
    };
    const near = lookup(feet);
    if (near !== null) {
        return {aloft: feet - near > FLIGHT.gap, near: near, below: near, found: true};
    }
    // Nothing at the feet: look further down (each look covers 1 m above and below).
    for (let y = feet - 2; y >= feet - FLIGHT.depth; y -= 2) {
        const below = lookup(y);
        if (below !== null && below < feet) {
            return {aloft: true, near: null, below: below, found: true};
        }
    }
    if (walkfloor) {
        // A room with a walk mesh, and none under them: over a gap, outside the walls or in a wall.
        return {aloft: true, near: null, below: null, found: false};
    }
    const aloft = head[1] > FLIGHT.high || head[1] < FLIGHT.low;
    return {aloft: aloft, near: null, below: aloft && head[1] > FLIGHT.high ? 0 : null, found: false};
};

// The hands' choice is the model's (See yourself uses it too); named here as well for the layer's callers.
export {HELD, holdPoints};

/**
 * Take off or land once aloft (or not) has lasted FLIGHT.dwell.
 *
 * @param {Object} state {flying, since (ms when the other state was first seen, 0: none)} (changed).
 * @param {boolean} aloft Aloft now.
 * @param {number} now ms.
 * @returns {boolean} Flying.
 */
export const stepFlight = (state, aloft, now) => {
    if (aloft === state.flying) {
        state.since = 0;
    } else if (!state.since) {
        state.since = now;
    } else if (now - state.since >= FLIGHT.dwell) {
        state.flying = aloft;
        state.since = 0;
    }
    return state.flying;
};

/** Interpolation delay (ms). */
const DELAY = 120;

/** Modes in which a person is not drawn. */
const UNDRAWN = ['ar', 'list'];

/** Local modes. */
const MODES = ['3d', 'vr', 'mr', 'ar'];

/** A gesture amount that changed by more than this is sent. */
const AMOUNT_MIN = 0.05;

/** A head below this is on the ground floor: its spawn light stands at y = 0 (m). */
const FLASH_GROUND_HEAD = 2.2;

/** A snapped head (live/interpolation.js) that jumped further than this beams in again (m). */
const SNAP_FLASH = 1;

/** How often the appearances of the peers are compared with the peer list (ms). */
const LOOK_REFRESH = 2000;

/** How often (ms) each avatar's idle glance is chosen again (setGlance()). */
const GLANCE_REFRESH = 300;

/** Someone talking this loud (the voice level, 0..1) and this near (m) draws idle glances. */
const GLANCE_TALK = Object.freeze({level: 0.12, near: 8});

/** Someone walking this fast (m/s) and this near (m) draws idle glances. */
const GLANCE_WALK = Object.freeze({speed: 0.4, near: 2.5});

/**
 * Something just happening near by draws idle glances for a while (ms) after it began, from this near (m): a hand raised,
 * a thing picked up.
 */
const GLANCE_NEW = Object.freeze({raise: 4000, raisenear: 8, pick: 3000, picknear: 3});

/**
 * Not everyone glances at once: the chance that one person glances at a new talker (close by, falling with distance, at
 * least floor) or walker, the shortest and longest wait before they do (ms), and how long someone who did not look
 * waits before deciding again while it goes on (ms).
 */
const GLANCE_STAGGER = Object.freeze({talk: 0.75, perm: 0.05, floor: 0.35, walk: 0.6, wait: [200, 2200], again: 6000});

/**
 * A repeatable number in [0, 1) for a string (the same string gives the same number).
 *
 * @param {string} text
 * @returns {number}
 */
const hashText = (text) => {
    let h = 7;
    for (let i = 0; i < text.length; i++) {
        h = (h * 31 + text.charCodeAt(i)) % 1000003;
    }
    // Spread over 0..1 (consecutive strings are near each other before this).
    const x = Math.sin(h * 12.9898) * 43758.5453;
    return x - Math.floor(x);
};

/**
 * Whether one person glances at someone who has just started talking or walking near them, and after how long: each
 * person by their own chance and their own wait, so a room does not turn together.
 *
 * @param {string} me Who would glance (peer id).
 * @param {string} other Who they would glance at (peer id; '' for the visitor).
 * @param {number} round How many times this person has decided before (a new chance each time).
 * @param {number} distance Between them (m).
 * @param {boolean} talking The other is talking (else walking).
 * @returns {Object} {go (boolean), wait (ms)}
 */
export const glanceChoice = (me, other, round, distance, talking) => {
    const key = String(me) + '|' + String(other) + '|' + String(round);
    const chance = talking ? Math.max(GLANCE_STAGGER.floor, GLANCE_STAGGER.talk - GLANCE_STAGGER.perm * (Number(distance) || 0)) :
        GLANCE_STAGGER.walk;
    const [lo, hi] = GLANCE_STAGGER.wait;
    return {go: hashText(key + '|go') < chance, wait: lo + (hi - lo) * hashText(key + '|wait')};
};

/** Size of the self view (px). */
const SELF_VIEW_WIDTH = 120;

/**
 * Local time in ms.
 *
 * @returns {number}
 */
const clockNow = () => (window.performance && typeof window.performance.now === 'function' ? window.performance.now() : Date.now());

/**
 * Whether two poses differ by more than the sending thresholds.
 *
 * @param {number[]|null} a Pose of 7 or null.
 * @param {number[]|null} b Pose of 7 or null.
 * @returns {boolean}
 */
const changed = (a, b) => {
    if (!a || !b) {
        return a !== b;
    }
    const dx = a[0] - b[0];
    const dy = a[1] - b[1];
    const dz = a[2] - b[2];
    if (dx * dx + dy * dy + dz * dz > MOVE_MIN * MOVE_MIN) {
        return true;
    }
    const dot = Math.abs(a[3] * b[3] + a[4] * b[4] + a[5] * b[5] + a[6] * b[6]);
    return dot < TURN_MIN_DOT;
};

/**
 * Whether two gesture lists [lg, la, rg, ra] (or null) differ enough to be sent.
 *
 * @param {number[]|null} a
 * @param {number[]|null} b
 * @returns {boolean}
 */
const gesturesChanged = (a, b) => {
    if (!a || !b) {
        return !a !== !b;
    }
    return a[0] !== b[0] || a[2] !== b[2] || Math.abs(a[1] - b[1]) > AMOUNT_MIN || Math.abs(a[3] - b[3]) > AMOUNT_MIN;
};

/**
 * The point a pose shows with the pointer (pt), or null.
 *
 * @param {Object} pose A decoded pose.
 * @returns {number[]|null}
 */
const pointOf = (pose) => (Array.isArray(pose.pt) && pose.pt.length === 3 ? pose.pt.map(Number) : null);

/**
 * Whether two pointer points ([x, y, z] or null) differ enough to be sent: pointing starts or stops, or the point moves
 * more than 5 mm (a rod is 1 cm across).
 *
 * @param {number[]|null} a
 * @param {number[]|null} b
 * @returns {boolean}
 */
export const pointChanged = (a, b) => {
    if (!a || !b) {
        return !a !== !b;
    }
    return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > 0.005;
};

/**
 * Whether the light of a torch has moved so far that the others are to see it.
 *
 * @param {number[]|null} a [x, y, z, way x, y, z, which torch]
 * @param {number[]|null} b
 * @returns {boolean}
 */
export const torchChanged = (a, b) => {
    if (!a || !b) {
        return !a !== !b;
    }
    return a[6] !== b[6] || pointChanged(a, b) || Math.hypot(a[3] - b[3], a[4] - b[4], a[5] - b[5]) > 0.004;
};

/**
 * Create the avatar layer.
 *
 * Options: live (LiveController), camera, getRoomRoot() → Object3D, getSceneId() → string,
 * getGrip(handedness) → Object3D|null, getHand(index) → Object3D|null, overlay (HTMLElement) or
 * getOverlay() → HTMLElement|null for the self view (optional), isPanorama() → bool (the current
 * room is a 360° photo: the others stand on a ring around its centre; optional), getPointing() → [x, y, z]|null (the
 * point the visitor shows with the pointer, sent with the pose as pt; optional), beside(peerid, [x, y, z] of the head) →
 * [dx, 0, dz]|null (how far from there they are shown; optional), flight() → how one flies in the room (flight.js
 * roomFlight(); optional).
 *
 * Hands ("hands1"): the own gestures g go with the pose in an immersive mode (the live controller
 * leaves them out where the transport lacks the feature); the others' hands take the shape of their
 * gestures, held and faded through short gaps, with a pointing ray while they point (avatarmodel.js).
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} options Options.
 * @returns {Object} AvatarLayer {setRoom(roomroot, sceneid), setMode(mode), update(dt, nowms), getPeerPositions(),
 *     getPeerPositions3D(), setVideo(peerid, stream), setLocalVideo(stream), setHeld(peerid, list), dispose()}
 */
export const createAvatarLayer = (THREE, options) => {
    const live = options.live;
    // The floor height at a point (the room's walk mesh) or null: options.floorAt(x, z, nearY).
    const floorAt = typeof options.floorAt === 'function' ? options.floorAt : null;
    let mode = '3d';
    let roomroot = options.getRoomRoot ? options.getRoomRoot() : null;
    let sceneid = options.getSceneId ? options.getSceneId() : '';
    let disposed = false;
    let sendclock = 0;
    let lastsent = null;
    let lastsenttime = 0;
    const ringed = () => {
        try {
            return typeof options.isPanorama === 'function' && !!options.isPanorama();
        } catch (error) {
            return false;
        }
    };

    const posesource = createPoseSource(THREE, {
        camera: options.camera,
        getRoomRoot: () => roomroot,
        getGrip: options.getGrip,
        getHand: options.getHand,
        isXr: () => mode !== '3d',
    });

    // Peer id → {avatar|null, interpolator, scene, mode, mic, lastpos ([x, y, z] of the head last drawn, or null),
    // look {appearance, picture, assets} (texts from the peer list), video (see attachVideo) or null}.
    const peers = new Map();
    const unsubscribers = [];
    let lookclock = 0;
    // Idle glances (VR Avatar's idle life): when they were last chosen, the room's points of attention
    // (setAttention(), from VRRoom), and the own head's last place and speed (others glance at the visitor walking by).
    let glanceclock = 0;
    // A walk floor has been found in the current room (it has a walk mesh): aloftAt().
    let walkfloor = false;
    // Things held (setHeld(), VRRoom): peer id → [{key, object (THREE.Object3D, VRRoom's), half}]. Never kept past
    // setHeld(peerid, []), the peer leaving, setRoom() or dispose().
    const held = new Map();
    const heldat = new THREE.Vector3();
    const heldturn = new THREE.Quaternion();
    const heldfront = new THREE.Vector3();
    const NOTHING = Object.freeze([null, null]);
    // The box of a held thing, for its holder's name tag above it (markHeld()).
    const tagbox = new THREE.Box3();
    let attention = [];
    let ownhead = null;

    // Raised hands asked for (raise-hand feature, VRRoom): peer id → true, kept for avatars built later; and the
    // own one (no avatar of ours is drawn here: only the state).
    const raised = new Map();
    // The marks over each person's head, {muted, talk, group}, kept for an avatar built later.
    const peermarks = new Map();
    let ownraised = false;
    // The room's roles that have a costume (setRoleCostumes()): role id → costume id.
    let rolecostumes = {};
    // When a hand went up and when a thing was picked up (clockNow()), peer id → ms, for idle glances; and the
    // own avatar of See yourself (watchSelf(): {avatar, glancing}) or null.
    const raisedat = new Map();
    const pickedat = new Map();
    let selfentry = null;
    // Moves being played (dance button, VRRoom): peer id → {name, start (local clock)}, for an avatar built while
    // it is still on; and the own one (state only).
    const moving = new Map();
    let ownmove = null;

    // Own camera: {stream, element|null}.
    const local = {stream: null, element: null};

    const voice = () => (live && typeof live.getVoice === 'function' ? live.getVoice() : null);

    const entryOf = (peerid) => {
        let entry = peers.get(peerid);
        if (!entry) {
            entry = {
                peerid: peerid,
                avatar: null,
                shown: false,
                flash: null,
                flashstart: null,
                interpolator: createInterpolator({delay: DELAY, maxsamples: 20, holdafter: 1000,
                    snapspeed: () => snapSpeed(!!entry.flymode, typeof options.flight === 'function' ? options.flight() : null)}),
                scene: '',
                mode: '',
                mic: 'off',
                lastpos: null,
                look: {appearance: '', picture: '', assets: ''},
                // The room role they hold (their live state's rl), '' for none.
                role: '',
                video: null,
            };
            peers.set(peerid, entry);
        }
        return entry;
    };

    const nameOf = (peerid) => {
        const name = live && typeof live.getPeerName === 'function' ? live.getPeerName(peerid) : '';
        return typeof name === 'string' ? name : '';
    };

    /**
     * The appearance texts of a peer, from a peer object or the controller's peer list.
     *
     * @param {string} peerid Peer id.
     * @param {Object|null} peer Peer object if at hand.
     * @returns {Object|null} {appearance, picture, assets}, or null when the peer is not listed.
     */
    const lookOf = (peerid, peer) => {
        let found = peer && peer.peerid === peerid ? peer : null;
        if (!found && live && typeof live.getPeers === 'function') {
            try {
                found = (live.getPeers() || []).find((p) => p && p.peerid === peerid) || null;
            } catch (error) {
                Log.debug(error);
            }
        }
        if (!found) {
            return null;
        }
        return {
            appearance: typeof found.appearance === 'string' ? found.appearance : '',
            picture: typeof found.picture === 'string' ? found.picture : '',
            assets: typeof found.assets === 'string' ? found.assets : '',
        };
    };

    /**
     * The appearance a peer's avatar wears: their own, in the costume of the room role they hold if it has one.
     *
     * @param {Object} entry Peer entry.
     * @returns {Object|null} appearance document (null: today's look)
     */
    const wornOf = (entry) => dressedAppearance(entry.look.appearance,
        Object.hasOwn(rolecostumes, entry.role) ? rolecostumes[entry.role] : '');

    /**
     * Give an avatar a (new) look when it changed.
     *
     * @param {Object} entry Peer entry.
     * @param {Object|null} look {appearance, picture, assets}, or null to keep the last one.
     */
    const applyLook = (entry, look) => {
        if (!look || (look.appearance === entry.look.appearance && look.picture === entry.look.picture &&
                look.assets === entry.look.assets)) {
            return;
        }
        entry.look = look;
        dress(entry);
    };

    /**
     * Draw a peer's avatar in what it wears now (their look and their role's costume); the avatar does nothing when
     * it is the same as before.
     *
     * @param {Object} entry Peer entry.
     */
    const dress = (entry) => {
        if (entry.avatar) {
            entry.avatar.setAppearance(wornOf(entry), cleanPictureUrl(entry.look.picture), parseAssets(entry.look.assets));
        }
    };

    /**
     * A costume that cannot be loaded or worn only leaves the avatar without it.
     *
     * @param {Error} error What went wrong.
     */
    const costumeFailed = (error) => Log.debug(error);

    /**
     * Show or hide a peer's video on their avatar, from the state of the stream.
     *
     * @param {Object} entry Peer entry.
     */
    const refreshVideo = (entry) => {
        const video = entry.video;
        if (!entry.avatar) {
            return;
        }
        if (video && video.element && hasLiveVideo(video.stream)) {
            watchTracks(video);
            entry.avatar.setVideo(video.element);
        } else {
            entry.avatar.setVideo(null);
        }
    };

    /**
     * Listen to the video tracks of a stream (once per track).
     *
     * @param {Object} video Video state {stream, tracks (Set), onchange, listeners}.
     */
    function watchTracks(video) {
        video.stream.getVideoTracks().forEach((track) => {
            if (video.tracks.has(track)) {
                return;
            }
            video.tracks.add(track);
            ['ended', 'mute', 'unmute'].forEach((type) => {
                track.addEventListener(type, video.onchange);
                video.listeners.push([track, type]);
            });
        });
    }

    /**
     * A hidden, muted video element that plays a stream (for a texture or the self view).
     *
     * @param {Object} stream MediaStream.
     * @returns {HTMLVideoElement}
     */
    const videoElement = (stream) => {
        const element = document.createElement('video');
        element.muted = true;
        element.autoplay = true;
        element.playsInline = true;
        element.setAttribute('muted', '');
        element.setAttribute('playsinline', '');
        element.setAttribute('aria-hidden', 'true');
        element.tabIndex = -1;
        element.srcObject = stream;
        return element;
    };

    /**
     * Start playing a video element; a refused play() is logged only.
     *
     * @param {HTMLVideoElement} element Video element.
     */
    const play = (element) => {
        try {
            const promise = element.play();
            if (promise && typeof promise.catch === 'function') {
                promise.catch((error) => Log.debug(error));
            }
        } catch (error) {
            Log.debug(error);
        }
    };

    /**
     * Stop a video element and take it out of the page.
     *
     * @param {HTMLVideoElement|null} element Video element.
     */
    const dropElement = (element) => {
        if (!element) {
            return;
        }
        try {
            element.pause();
        } catch (error) {
            Log.debug(error);
        }
        element.srcObject = null;
        if (element.parentNode) {
            element.parentNode.removeChild(element);
        }
    };

    /**
     * Stop listening to a peer's stream; the element goes once the avatar has faded back.
     *
     * @param {Object} entry Peer entry.
     * @param {boolean} atonce Drop the element at once (the avatar is gone).
     */
    const detachVideo = (entry, atonce) => {
        const video = entry.video;
        if (!video) {
            return;
        }
        entry.video = null;
        video.listeners.forEach(([target, type]) => target.removeEventListener(type, video.onchange));
        video.listeners.length = 0;
        video.tracks.clear();
        if (entry.avatar && !atonce) {
            entry.avatar.setVideo(null);
            window.setTimeout(() => dropElement(video.element), FADE_MS + 100);
        } else {
            dropElement(video.element);
        }
    };

    /**
     * Use a stream as a peer's video.
     *
     * @param {Object} entry Peer entry.
     * @param {Object} stream MediaStream.
     */
    const attachVideo = (entry, stream) => {
        const element = videoElement(stream);
        // Kept in the page (out of sight): some browsers stop decoding a detached video.
        element.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none;';
        if (document.body) {
            document.body.appendChild(element);
        }
        const video = {stream: stream, element: element, tracks: new Set(), listeners: [], onchange: null};
        video.onchange = () => {
            if (!disposed && entry.video === video) {
                refreshVideo(entry);
            }
        };
        ['addtrack', 'removetrack'].forEach((type) => {
            stream.addEventListener(type, video.onchange);
            video.listeners.push([stream, type]);
        });
        ['loadeddata', 'playing'].forEach((type) => {
            element.addEventListener(type, video.onchange);
            video.listeners.push([element, type]);
        });
        watchTracks(video);
        entry.video = video;
        play(element);
        refreshVideo(entry);
    };

    /**
     * The overlay element for the self view, if any.
     *
     * @returns {HTMLElement|null}
     */
    const overlayOf = () => {
        let element = options.overlay || null;
        if (!element && typeof options.getOverlay === 'function') {
            try {
                element = options.getOverlay();
            } catch (error) {
                Log.debug(error);
            }
        }
        return element && typeof element.appendChild === 'function' ? element : null;
    };

    const isDrawn = (entry, now) => entry.scene === sceneid && UNDRAWN.indexOf(entry.mode) < 0 &&
        entry.interpolator.lastReceived() > 0 && now - entry.interpolator.lastReceived() < HIDE_AFTER;

    // The "beam in" light where an avatar appears (spawnflash.js), in the person's accent colour.
    const flashColour = (entry) => {
        const appearance = parseAppearance(entry.look ? entry.look.appearance : '');
        const accent = appearance ? colourHex(COLOURS, appearance.accent) : '';
        if (accent) {
            return accent;
        }
        return `hsl(${hueOf(entry.peerid || '')}, 70%, 65%)`;
    };
    // Where the light stands: on the ground floor for a head at a standing or seated height, else
    // a standing height below the head (someone upstairs or flying), never assuming a floor at 0.
    const flashFloor = (h) => {
        const y = Number(h[1]) || 0;
        return y < FLASH_GROUND_HEAD ? 0 : y - STANDING_HEAD_HEIGHT;
    };
    const startFlash = (entry, pose, now) => {
        stopFlash(entry);
        entry.flashstart = now;
        if (prefersReducedMotion() || !roomroot) {
            return;
        }
        entry.flash = createSpawnFlash(THREE, {colour: flashColour(entry)});
        entry.flash.object.position.set(Number(pose.h[0]) || 0, flashFloor(pose.h), Number(pose.h[2]) || 0);
        roomroot.add(entry.flash.object);
    };
    const stopFlash = (entry) => {
        if (entry.flash) {
            entry.flash.dispose();
            entry.flash = null;
        }
        entry.flashstart = null;
        if (entry.avatar) {
            entry.avatar.object.scale.set(1, 1, 1);
        }
    };
    const stepFlash = (entry, now) => {
        if (entry.flashstart === null || entry.flashstart === undefined) {
            return;
        }
        const elapsed = now - entry.flashstart;
        const state = entry.flash ? entry.flash.update(elapsed) : flashTimeline(elapsed, true);
        entry.avatar.object.scale.set(state.avatar.xz, state.avatar.y, state.avatar.xz);
        if (state.done) {
            stopFlash(entry);
        }
    };

    /**
     * The holder's name over each thing someone holds (a rod), for the others to see who has it: made when they take
     * it, moved over it each frame, gone when they let go (REVIEW-rods-readiness C.11). None over a piece several carry
     * with grips (a log): the holders' own names are just over it (carry7, 2026-12-15: the small tags repeated them).
     *
     * @param {Object} entry The peer's entry.
     * @param {string} peerid
     * @param {Object[]} list What they hold now ({key, object}), [] for nothing.
     */
    const markHeld = (entry, peerid, list) => {
        const tags = entry.tags || (entry.tags = new Map());
        // Not over a piece several carry (one with a grip): each holder's own name is just over it already.
        list = roomroot ? list.filter((item) => !gripInRoom(THREE, item, roomroot)) : list;
        const keys = new Set(list.map((item) => item.key));
        tags.forEach((tag, key) => {
            if (!keys.has(key) || !tag || tag.object.parent !== roomroot) {
                if (tag) {
                    tag.dispose();
                }
                tags.delete(key);
            }
        });
        if (!roomroot) {
            return;
        }
        list.forEach((item) => {
            if (!tags.has(item.key)) {
                const tag = createNameTag(THREE, nameOf(peerid));
                tags.set(item.key, tag);
                if (tag) {
                    roomroot.add(tag.object);
                }
            }
            const tag = tags.get(item.key);
            if (!tag) {
                return;
            }
            tagbox.setFromObject(item.object);
            if (tagbox.isEmpty()) {
                item.object.getWorldPosition(heldat);
            } else {
                tagbox.getCenter(heldat);
                heldat.y = tagbox.max.y;
            }
            heldat.y += TAG.above + TAG.height / 2;
            roomroot.worldToLocal(heldat);
            tag.object.position.copy(heldat);
        });
    };

    /**
     * Show a person's pointer (a ray from about their hand to the point they show) while they point, else hide it.
     *
     * @param {Object} entry The peer's entry.
     * @param {Object} pose Their pose drawn now.
     */
    const showPointer = (entry, pose) => {
        if (!entry.pointat || !roomroot || ringed()) {
            if (entry.pointer) {
                entry.pointer.hide();
            }
            return;
        }
        if (!entry.pointer) {
            entry.pointer = createPointerMark(THREE);
        }
        if (entry.pointer.object.parent !== roomroot) {
            roomroot.add(entry.pointer.object);
        }
        entry.pointer.show(rayStart(pose.h), entry.pointat);
    };

    /**
     * Free a peer's pointer and name tags.
     *
     * @param {Object} entry The peer's entry.
     */
    const dropMarks = (entry) => {
        if (entry.pointer) {
            entry.pointer.dispose();
            entry.pointer = null;
        }
        if (entry.tags) {
            entry.tags.forEach((tag) => {
                if (tag) {
                    tag.dispose();
                }
            });
            entry.tags.clear();
        }
    };

    /**
     * Reach for what a person holds (setHeld()): read where each thing is now (room coordinates), drop one taken out
     * of the room, and hand the points to the avatar.
     *
     * @param {Object} entry The peer's entry.
     * @param {string} peerid
     * @param {Object} pose Their pose drawn now.
     */
    const holdThings = (entry, peerid, pose) => {
        if (typeof entry.avatar.setHolding !== 'function') {
            return;
        }
        let list = held.get(peerid) || [];
        if (list.some((item) => !item.object.parent)) {
            // Taken out of the room (freed, reset): dropped, even if no setHeld(peerid, []) came.
            list = list.filter((item) => item.object.parent);
            if (list.length) {
                held.set(peerid, list);
            } else {
                held.delete(peerid);
            }
        }
        const parent = entry.avatar.object.parent;
        markHeld(entry, peerid, parent ? list : []);
        if (!list.length || !parent) {
            entry.avatar.setHolding(NOTHING);
            return;
        }
        const items = list.map((item) => {
            item.object.getWorldPosition(heldat);
            parent.worldToLocal(heldat);
            return {at: [heldat.x, heldat.y, heldat.z], half: item.half, radius: item.radius, ends: item.ends,
                grip: gripInRoom(THREE, item, parent)};
        });
        const h = pose.h;
        heldturn.set(Number(h[3]) || 0, Number(h[4]) || 0, Number(h[5]) || 0, Number(h[6]) || 1).normalize();
        heldfront.set(0, 0, -1).applyQuaternion(heldturn);
        const yaw = Math.atan2(-heldfront.x, -heldfront.z);
        entry.avatar.setHolding(holdPoints(items, [Number(h[0]) || 0, Number(h[1]) || 0, Number(h[2]) || 0], yaw));
    };

    const removePeer = (peerid) => {
        const entry = peers.get(peerid);
        if (!entry) {
            return;
        }
        stopFlash(entry);
        detachVideo(entry, true);
        dropMarks(entry);
        if (entry.avatar) {
            entry.avatar.dispose();
        }
        peers.delete(peerid);
        held.delete(peerid);
    };

    const removeAll = () => {
        Array.from(peers.keys()).forEach((peerid) => removePeer(peerid));
    };

    /**
     * Seat a peer's avatar on the seat their pose names, or on the one they ride on, or stand it up (only when that changes).
     *
     * @param {Object} entry Peer entry.
     * @param {Object|null} [ride] {position, yaw, ground} of what they ride on now (options.rideSeat).
     */
    const sitOrStand = (entry, ride = null) => {
        const seat = entry.seat || 0;
        if (ride && !seat && typeof entry.avatar.moveSeat === 'function') {
            if (entry.seated !== 'ride') {
                entry.avatar.sit(ride);
                entry.seated = 'ride';
            }
            entry.avatar.moveSeat(ride);
            return;
        }
        if (seat === (entry.seated || 0) || typeof entry.avatar.sit !== 'function') {
            return;
        }
        const place = seat > 0 && typeof options.seatOf === 'function' ? options.seatOf(seat) : null;
        if (place && Array.isArray(place.position) && place.position.length === 3) {
            // The seat's yaw is in degrees, as an item's rotation (0 faces +Z); the avatar's is in
            // radians and 0 looks along -Z: half a turn more.
            // A table in front of the seat ({top, near}, VRRoom's seatOf()): a seated hand may rest on it; a backrest
            // to lean back against, and a wide seat for a hand beside the hips (back, wide); audience seating (a
            // lecture hall's, a theatre's: no phone checking there).
            entry.avatar.sit({position: place.position, yaw: (Number(place.yaw) || 0) * Math.PI / 180 + Math.PI,
                table: place.table && typeof place.table === 'object' ? place.table : undefined, back: place.back === true,
                wide: place.wide === true, audience: place.audience === true});
            entry.seated = seat;
        } else {
            entry.avatar.stand();
            entry.seated = 0;
        }
    };

    const onPose = (detail) => {
        if (disposed || !detail || typeof detail.peerid !== 'string' || !detail.pose) {
            return;
        }
        const pose = detail.pose;
        const entry = entryOf(detail.peerid);
        const kept = entry.interpolator.push({seq: pose.q, ts: pose.ts, h: pose.h, l: pose.l, r: pose.r, g: pose.g || null},
            clockNow());
        if (!kept) {
            return;
        }
        // The seat they sit on (index in the room's seats + 1), not interpolated: the latest.
        entry.seat = Number.isInteger(pose.s) && pose.s > 0 ? pose.s : 0;
        // The point they show with the pointer (a desktop or phone person; codec pt), the latest, or null.
        entry.pointat = pointOf(pose);
        entry.scene = typeof pose.sc === 'string' ? pose.sc : '';
        entry.mode = typeof pose.m === 'string' ? pose.m : '';
        if (!entry.avatar) {
            const look = lookOf(detail.peerid, null);
            if (look) {
                entry.look = look;
            }
            entry.avatar = createAvatar(THREE, wornOf(entry), {
                seed: detail.peerid,
                name: nameOf(detail.peerid),
                pictureurl: cleanPictureUrl(entry.look.picture),
                assets: parseAssets(entry.look.assets),
                onError: costumeFailed,
                // The site's ghost opacity (VRRoom's setting), for flying through walls.
                ghostopacity: options.ghostopacity,
                // Drawn in few pieces.
                joined: true,
            });
            entry.avatar.object.visible = false;
            if (roomroot) {
                roomroot.add(entry.avatar.object);
            }
            // Idle life: the head looks round and glances while the person's real head is still.
            if (typeof entry.avatar.setIdle === 'function') {
                entry.avatar.setIdle(true);
            }
            flyMode(entry);
            applyMarks(entry, detail.peerid);
            if (typeof entry.avatar.setAttention === 'function') {
                entry.avatar.setAttention(attention);
            }
            refreshVideo(entry);
            if (raised.get(detail.peerid) && typeof entry.avatar.raiseHand === 'function') {
                entry.avatar.raiseHand(true);
            }
            const pending = moving.get(detail.peerid);
            if (pending && typeof entry.avatar.move === 'function') {
                // A late arrival: their move joins part way; the seat is taken first, so a seated one waves.
                sitOrStand(entry);
                entry.avatar.move(pending.name, clockNow() - pending.start);
            }
        }
    };

    /**
     * Show a peer's fly mode on their avatar (the cape, the ghost), and whether they walk in their follow view (ft).
     *
     * @param {Object} entry Peer entry.
     */
    const flyMode = (entry) => {
        if (entry.avatar && typeof entry.avatar.setFlyMode === 'function') {
            entry.avatar.setFlyMode(entry.flymode || '');
        }
        if (entry.avatar && typeof entry.avatar.setFaceTravel === 'function') {
            entry.avatar.setFaceTravel(entry.facetravel === true);
        }
    };

    /**
     * Show the marks kept for a peer on their avatar.
     *
     * @param {Object} entry Peer entry.
     * @param {string} peerid Peer id.
     */
    const applyMarks = (entry, peerid) => {
        const m = peermarks.get(peerid);
        const avatar = entry.avatar;
        if (!m || !avatar || typeof avatar.setMutedMark !== 'function') {
            return;
        }
        avatar.setMutedMark(m.muted);
        avatar.setTalkMark(m.talk);
        avatar.setGroupMark(m.group);
    };

    /**
     * Keep one of a peer's marks and show it on their avatar if built.
     *
     * @param {string} peerid Peer id.
     * @param {string} which 'muted', 'talk' or 'group'.
     * @param {*} value Its value.
     */
    const setPeerMark = (peerid, which, value) => {
        if (disposed || typeof peerid !== 'string' || peerid === '') {
            return;
        }
        const m = peermarks.get(peerid) || {muted: null, talk: false, group: null};
        m[which] = value;
        peermarks.set(peerid, m);
        const entry = peers.get(peerid);
        if (entry) {
            applyMarks(entry, peerid);
        }
    };

    /**
     * The person a ray hits first: where it hits them. An avatar's meshes may not take rays (a skinned limb), so a ray
     * that misses them but passes within POKE_REACH of the line from their head down to their seat (seated) or feet
     * counts too, at its nearest point to that line.
     *
     * @param {Object} ray THREE.Ray (the room's frame).
     * @param {boolean} seatedonly Only people sitting down.
     * @returns {Object|null} {peerid, avatar, point: [x, y, z]}
     */
    const personAt = (ray, seatedonly) => {
        if (disposed || !ray) {
            return null;
        }
        const raycaster = new THREE.Raycaster(ray.origin, ray.direction);
        let best = null;
        const head = new THREE.Vector3();
        const closest = new THREE.Vector3();
        const onray = new THREE.Vector3();
        peers.forEach((entry, peerid) => {
            const avatar = entry.avatar;
            const seated = !!entry.seated;
            if (!avatar || (seatedonly && !seated) || !avatar.object || !avatar.object.visible) {
                return;
            }
            const hit = raycaster.intersectObject(avatar.object, true).find((h) => h.object.visible);
            let distance = hit ? hit.distance : Infinity;
            let point = hit ? hit.point.clone() : null;
            if (!hit && typeof avatar.headWorldPosition === 'function' && avatar.headWorldPosition(head)) {
                const foot = head.clone().setY(head.y - (seated ? 0.85 : 1.5));
                ray.distanceSqToSegment(head, foot, onray, closest);
                if (onray.distanceTo(closest) <= POKE_REACH) {
                    distance = onray.distanceTo(ray.origin);
                    point = closest.clone();
                }
            }
            if (point && distance < (best ? best.distance : Infinity)) {
                best = {peerid: peerid, avatar: avatar, point: [point.x, point.y, point.z], distance: distance};
            }
        });
        return best ? {peerid: best.peerid, avatar: best.avatar, point: best.point} : null;
    };

    const onPeerState = (detail) => {
        if (disposed || !detail || typeof detail.peerid !== 'string' || !detail.state) {
            return;
        }
        const state = detail.state;
        const entry = entryOf(detail.peerid);
        entry.mode = typeof state.m === 'string' ? state.m : entry.mode;
        entry.scene = typeof state.sc === 'string' ? state.sc : entry.scene;
        entry.mic = typeof state.mic === 'string' ? state.mic : 'off';
        // Their fly mode (VRRoom's fm: 'fly' or 'noclip', none on the ground): the cape, and through walls the ghost.
        entry.flymode = state.fm === 'fly' || state.fm === 'noclip' ? state.fm : '';
        // Seen in their follow view (ft): their avatar faces the way it walks.
        entry.facetravel = state.ft === true;
        flyMode(entry);
        // The room role they hold (rl, by the server's word): its costume, or their own clothes again.
        const role = typeof state.rl === 'string' ? state.rl : '';
        if (role !== entry.role) {
            entry.role = role;
            dress(entry);
        }
    };

    const onPeerJoined = (detail) => {
        const peer = detail && detail.peer ? detail.peer : null;
        if (disposed || !peer || typeof peer.peerid !== 'string') {
            return;
        }
        const entry = peers.get(peer.peerid);
        if (entry && entry.avatar) {
            entry.avatar.setName(typeof peer.name === 'string' ? peer.name : nameOf(peer.peerid));
        }
        if (entry) {
            applyLook(entry, lookOf(peer.peerid, peer));
        }
    };


    const onPeerLeft = (detail) => {
        if (!disposed && detail && typeof detail.peerid === 'string') {
            removePeer(detail.peerid);
        }
    };

    const onState = (detail) => {
        const state = detail ? detail.state : '';
        if (!disposed && (state === 'left' || state === 'failed' || state === 'idle')) {
            removeAll();
            lastsent = null;
            lastsenttime = 0;
        }
    };

    const listen = (type, handler) => {
        if (!live || typeof live.on !== 'function') {
            return;
        }
        const unsubscribe = live.on(type, handler);
        if (typeof unsubscribe === 'function') {
            unsubscribers.push(unsubscribe);
        }
    };
    listen('pose', onPose);
    listen('peerstate', onPeerState);
    listen('peerjoined', onPeerJoined);
    listen('peerleft', onPeerLeft);
    listen('state', onState);

    /**
     * The point shown with the pointer (pointer.js; desktop and phone only), or null.
     *
     * @returns {number[]|null}
     */
    const ownPoint = () => {
        const point = mode === '3d' && typeof options.getPointing === 'function' ? options.getPointing() : null;
        return Array.isArray(point) && point.length === 3 ? point.map(Number) : null;
    };

    // The own pose: sent at 12 Hz when it changed, and at least once a second.
    // eslint-disable-next-line complexity
    const sendOwn = (own, dt, now) => {
        sendclock += dt;
        if (sendclock < SEND_INTERVAL) {
            return;
        }
        sendclock = Math.min(sendclock - SEND_INTERVAL, SEND_INTERVAL);
        const gestures = mode !== '3d' && (own.l || own.r) && Array.isArray(own.g) ? own.g : null;
        const seat = typeof options.getSeat === 'function' ? Number(options.getSeat()) || 0 : 0;
        own.s = seat > 0 ? seat : 0;
        own.pt = ownPoint();
        const torch = typeof options.getTorch === 'function' ? options.getTorch() : null;
        own.lt = torch ? torch.slice() : null;
        const due = !lastsent || now - lastsenttime >= SEND_IDLE || own.s !== (lastsent.s || 0) || changed(own.h, lastsent.h) ||
            changed(own.l, lastsent.l) || changed(own.r, lastsent.r) || gesturesChanged(gestures, lastsent.g || null) ||
            pointChanged(own.pt, lastsent.pt || null) || torchChanged(own.lt, lastsent.lt || null);
        if (!due || !sceneid) {
            return;
        }
        const message = {sc: sceneid, m: mode, h: own.h, l: own.l, r: own.r};
        if (gestures) {
            message.g = gestures;
        }
        if (own.s > 0) {
            message.s = own.s;
        }
        if (own.pt) {
            message.pt = own.pt;
        }
        if (own.lt) {
            message.lt = own.lt;
        }
        live.broadcastPose(message);
        own.g = gestures;
        lastsent = own;
        lastsenttime = now;
    };

    /**
     * Give each drawn avatar something to glance at while it is idle: someone who is talking near it, else someone
     * walking close by (the visitor too), else nothing (it looks round by itself). Computed here, in every browser,
     * from what each already has: nothing is sent.
     *
     * Not everyone at once: when the one to glance at changes, each person decides by their own chance whether to look
     * and waits their own while first (glanceChoice()); someone who did not look decides again every
     * GLANCE_STAGGER.again while it goes on.
     *
     * @param {Object|null} v The voice (levels), or null.
     * @param {number} elapsed Seconds since the last choice (for walking speeds).
     * @param {number} now Now (ms).
     */
    const chooseGlances = (v, elapsed, now) => {
        const people = [];
        peers.forEach((entry, peerid) => {
            if (!entry.avatar || !entry.lastpos || !entry.avatar.object.visible) {
                entry.glancefrom = null;
                return;
            }
            const before = entry.glancefrom || entry.lastpos;
            const speed = elapsed > 0 ? Math.hypot(entry.lastpos[0] - before[0], entry.lastpos[2] - before[2]) / elapsed : 0;
            entry.glancefrom = entry.lastpos.slice();
            const level = v ? Number(v.getLevel(peerid)) || 0 : 0;
            people.push({id: peerid, entry: entry, at: entry.lastpos, speed: speed, level: level,
                raised: now - (raisedat.has(peerid) ? raisedat.get(peerid) : -Infinity) < GLANCE_NEW.raise,
                picked: now - (pickedat.has(peerid) ? pickedat.get(peerid) : -Infinity) < GLANCE_NEW.pick});
        });
        if (ownhead) {
            people.push({id: null, entry: null, at: ownhead.at, speed: ownhead.speed, level: 0,
                raised: ownraised && now - (raisedat.has('') ? raisedat.get('') : -Infinity) < GLANCE_NEW.raise, picked: false});
            if (selfentry && selfentry.avatar) {
                // See yourself: the own avatar, sitting where the visitor is, glances like everyone else (never at
                // the visitor, who is itself).
                people.push({id: '', entry: selfentry, at: ownhead.at, speed: 0, level: 0, raised: false, picked: false,
                    self: true});
            }
        }
        people.forEach((me) => {
            if (!me.entry || typeof me.entry.avatar.setGlance !== 'function') {
                return;
            }
            let best = null;
            let score = 0;
            let far = 0;
            people.forEach((other) => {
                if (other === me || other.self || (me.self && other.id === null)) {
                    return;
                }
                const d = Math.hypot(other.at[0] - me.at[0], other.at[1] - me.at[1], other.at[2] - me.at[2]);
                let s = 0;
                if (other.level >= GLANCE_TALK.level && d <= GLANCE_TALK.near) {
                    s = 2 + other.level - d / 100;
                } else if (other.raised && d <= GLANCE_NEW.raisenear) {
                    s = 1.5 - d / 100;
                } else if (other.speed >= GLANCE_WALK.speed && d <= GLANCE_WALK.near) {
                    s = 1 - d / 100;
                } else if (other.picked && d <= GLANCE_NEW.picknear) {
                    s = 0.8 - d / 100;
                }
                if (s > score) {
                    score = s;
                    best = other;
                    far = d;
                }
            });
            const id = best ? String(best.id === null ? '' : best.id) : null;
            const was = me.entry.glancing || {id: null, since: 0, go: false, wait: 0, round: 0};
            let state = was;
            if (id !== was.id || (id !== null && !was.go && now - was.since >= GLANCE_STAGGER.again)) {
                const round = was.round + 1;
                const choice = id === null ? {go: false, wait: 0} : glanceChoice(me.id, id, round, far, score >= 2);
                state = {id: id, since: now, go: choice.go, wait: choice.wait, round: round};
                me.entry.glancing = state;
            }
            me.entry.avatar.setGlance(best && state.go && now - state.since >= state.wait ? best.at : null);
        });
    };

    const layer = {
        /**
         * Move every avatar into a (new) room; hide those in another room.
         *
         * @param {Object} root THREE.Object3D, the room root.
         * @param {string} id Scene id of the room.
         */
        setRoom(root, id) {
            if (disposed) {
                return;
            }
            roomroot = root || null;
            sceneid = typeof id === 'string' ? id : '';
            // Whether this room has a walk mesh is learnt again (aloftAt()); the old room's things are VRRoom's to free.
            walkfloor = false;
            held.clear();
            peers.forEach((entry) => {
                dropMarks(entry);
                if (!entry.avatar) {
                    return;
                }
                if (roomroot) {
                    roomroot.add(entry.avatar.object);
                } else if (entry.avatar.object.parent) {
                    entry.avatar.object.parent.remove(entry.avatar.object);
                }
                if (entry.scene !== sceneid) {
                    entry.avatar.object.visible = false;
                }
                // The light belonged to the old room; whoever is in the new one beams in there.
                stopFlash(entry);
                entry.shown = false;
            });
            // Tell the others at once.
            lastsent = null;
        },

        /**
         * The local view mode changed.
         *
         * @param {string} value '3d', 'vr', 'mr' or 'ar'.
         */
        setMode(value) {
            if (disposed) {
                return;
            }
            mode = MODES.indexOf(value) >= 0 ? value : '3d';
            lastsent = null;
            if (live && typeof live.setLocalMode === 'function') {
                live.setLocalMode(mode, sceneid);
            }
            const v = voice();
            if (v) {
                v.setSpatial(mode !== 'ar');
            }
        },

        /**
         * Once per frame, before rendering.
         *
         * @param {number} dt Seconds since the last frame.
         * @param {number} nowms performance.now()
         */
        update(dt, nowms) {
            if (disposed || !live) {
                return;
            }
            const now = Number.isFinite(Number(nowms)) ? Number(nowms) : clockNow();
            const step = Number(dt) >= 0 && Number.isFinite(Number(dt)) ? Number(dt) : 0;
            const joined = typeof live.isJoined === 'function' ? live.isJoined() : false;
            if (!joined) {
                return;
            }
            const v = voice();
            lookclock += step * 1000;
            if (lookclock >= LOOK_REFRESH) {
                lookclock = 0;
                peers.forEach((entry, peerid) => applyLook(entry, lookOf(peerid, null)));
            }
            try {
                const own = posesource.sample();
                if (own) {
                    const at = own.h.slice(0, 3).map(Number);
                    const moved = ownhead && step > 0 ? Math.hypot(at[0] - ownhead.at[0], at[2] - ownhead.at[2]) / step : 0;
                    ownhead = {at: at, speed: moved};
                    sendOwn(own, step, now);
                    if (v) {
                        v.setListenerPose(own.h.slice(0, 3), own.h.slice(3, 7));
                    }
                }
            } catch (error) {
                Log.debug(error);
            }
            // eslint-disable-next-line complexity
            peers.forEach((entry, peerid) => {
                if (!entry.avatar) {
                    return;
                }
                const drawn = isDrawn(entry, now);
                const sampled = drawn ? entry.interpolator.sample(now) : null;
                // In a photo room the received position is replaced by the peer's place on the ring.
                let pose = sampled && ringed() ? ringPose(sampled, peerid) : sampled;
                // Beside where they are, for two in the same ride (options.beside).
                const unmoved = pose ? pose.h.slice(0, 3).map(Number) : null;
                const by = pose && !ringed() && options.beside ? options.beside(peerid, unmoved) : null;
                pose = by ? movedPose(pose, by[0], by[2]) : pose;
                entry.avatar.object.visible = !!pose;
                if (!pose) {
                    dropMarks(entry);
                    entry.lastpos = null;
                    if (entry.shown) {
                        entry.shown = false;
                        stopFlash(entry);
                    }
                    return;
                }
                if (!entry.shown) {
                    // They joined the room, came back from the list view or from another room.
                    entry.shown = true;
                    startFlash(entry, pose, now);
                } else if (pose.snap && entry.lastpos && entry.lastpos.length === 3 && Math.hypot(
                        (Number(pose.h[0]) || 0) - entry.lastpos[0], (Number(pose.h[1]) || 0) - entry.lastpos[1],
                        (Number(pose.h[2]) || 0) - entry.lastpos[2]) > SNAP_FLASH && !ringed()) {
                    // A teleport or a move to another floor: they beam in where they arrive.
                    startFlash(entry, pose, now);
                }
                entry.lastpos = [Number(pose.h[0]) || 0, Number(pose.h[1]) || 0, Number(pose.h[2]) || 0];
                // The floor under them (the room's walk mesh), looked up at most every FLOOR_MS, so their
                // feet stand on it whatever their height; without it the avatar estimates it from the head.
                // A flier (aloft for FLIGHT.dwell, not seated, not in a photo room) flies: the floor given is the one far
                // below, for their shadow.
                if (typeof entry.avatar.setGround === 'function' && !(now - (entry.floorat || -Infinity) < FLOOR_MS)) {
                    entry.floorat = now;
                    const where = aloftAt(floorAt, entry.lastpos, walkfloor);
                    walkfloor = walkfloor || where.found;
                    entry.flight = entry.flight || {flying: false, since: 0};
                    const flies = stepFlight(entry.flight, where.aloft && !(entry.seat > 0) && !ringed(), now);
                    entry.avatar.setGround(flies ? where.below : where.near);
                    if (typeof entry.avatar.setFlying === 'function') {
                        entry.avatar.setFlying(flies);
                    }
                }
                sitOrStand(entry, options.rideSeat && !ringed() ? options.rideSeat(peerid, unmoved) : null);
                entry.avatar.setPose(pose, entry.mode);
                holdThings(entry, peerid, pose);
                showPointer(entry, pose);
                stepFlash(entry, now);
                entry.avatar.setMicState(entry.mic);
                if (v) {
                    v.setPeerPose(peerid, pose.h.slice(0, 3), pose.h.slice(3, 7));
                    entry.avatar.setSpeaking(v.getLevel(peerid));
                } else {
                    entry.avatar.setSpeaking(0);
                }
            });
            glanceclock += step * 1000;
            if (glanceclock >= GLANCE_REFRESH) {
                chooseGlances(v, glanceclock / 1000, now);
                glanceclock = 0;
            }
        },

        /**
         * The room's points of attention (a stage, a lectern, a screen), for idle avatars to look at now and then.
         *
         * @param {Array[]} points [[x, y, z], ...] (room); [] for none.
         */
        setAttention(points) {
            attention = Array.isArray(points) ? points.filter((p) => Array.isArray(p) && p.length === 3 &&
                p.every((value) => Number.isFinite(Number(value)))).map((p) => p.map(Number)) : [];
            peers.forEach((entry) => {
                if (entry.avatar && typeof entry.avatar.setAttention === 'function') {
                    entry.avatar.setAttention(attention);
                }
            });
        },

        /**
         * Where the others shown in the current room stand, so a start spot can keep clear of them.
         *
         * @returns {number[][]} [[x, z], ...] in room coordinates
         */
        getPeerPositions() {
            return layer.getPeerPositions3D().map((p) => [p[0], p[2]]);
        },

        /**
         * The seats the others shown in the current room sit on (seat numbers: index in the room's
         * seats + 1), so a taken seat can be refused.
         *
         * @returns {Set<number>}
         */
        getPeerSeats() {
            const taken = new Set();
            if (disposed) {
                return taken;
            }
            const now = clockNow();
            peers.forEach((entry) => {
                if (entry.seat > 0 && isDrawn(entry, now)) {
                    taken.add(entry.seat);
                }
            });
            return taken;
        },

        /**
         * Where the heads of the others shown in the current room are (with the height, so a caller
         * can tell people on different floors apart).
         *
         * @returns {number[][]} [[x, y, z], ...] in room coordinates, y the head height
         */
        getPeerPositions3D() {
            const list = [];
            if (disposed) {
                return list;
            }
            const now = clockNow();
            peers.forEach((entry) => {
                if (entry.lastpos && isDrawn(entry, now)) {
                    list.push(entry.lastpos.slice());
                }
            });
            return list;
        },

        /**
         * Where the heads of the avatars drawn now are, in world coordinates: the others in the current
         * room. Station labels and markers make way for these faces.
         *
         * @returns {Object[]} THREE.Vector3 list (new vectors)
         */
        headPositions() {
            const list = [];
            if (disposed) {
                return list;
            }
            const now = clockNow();
            const add = (avatar) => {
                if (avatar && typeof avatar.headWorldPosition === 'function' && avatar.object && avatar.object.visible) {
                    const where = avatar.headWorldPosition(new THREE.Vector3());
                    if (where) {
                        list.push(where);
                    }
                }
            };
            peers.forEach((entry) => {
                if (entry.avatar && isDrawn(entry, now)) {
                    add(entry.avatar);
                }
            });
            return list;
        },

        /**
         * Raise or lower a person's hand (raise-hand feature). The wish is kept, so an avatar built later (a
         * late arrival, a costume reload) comes up with the hand raised. null or 'self' is the own one: no
         * avatar of ours is drawn by this layer, so only the state is kept (isHandRaised(null)).
         *
         * @param {string|null} peerid Peer id, or null / 'self'.
         * @param {boolean} on Up or down.
         */
        setHandRaised(peerid, on) {
            if (disposed) {
                return;
            }
            const up = !!on;
            if (peerid === null || peerid === undefined || peerid === 'self') {
                if (up && !ownraised) {
                    raisedat.set('', clockNow());
                }
                ownraised = up;
                return;
            }
            if (typeof peerid !== 'string' || peerid === '') {
                return;
            }
            if (up) {
                if (!raised.has(peerid)) {
                    raisedat.set(peerid, clockNow());
                }
                raised.set(peerid, true);
            } else {
                raised.delete(peerid);
                raisedat.delete(peerid);
            }
            const entry = peers.get(peerid);
            if (entry && entry.avatar && typeof entry.avatar.raiseHand === 'function') {
                entry.avatar.raiseHand(up);
            }
        },

        /**
         * Whether a person's hand is raised as asked (null or 'self' for the own one).
         *
         * @param {string|null} peerid Peer id, or null / 'self'.
         * @returns {boolean}
         */
        isHandRaised(peerid) {
            if (peerid === null || peerid === undefined || peerid === 'self') {
                return ownraised;
            }
            return raised.has(peerid);
        },

        /**
         * The moves an avatar can play, in the menu's order, the wave first.
         *
         * Labels are strings move_<name> of local_vravatar (the avatar designer's menu); a page without that
         * plugin needs its own.
         *
         * @param {boolean} seated Only those that can be played seated (the wave, with the arm alone).
         * @returns {Object[]} [{name, label: {key, component}, seated, hat (needs a hat on), ms (its length)}]
         */
        moveList(seated = false) {
            return Object.keys(MOVES).filter((name) => !seated || MOVES[name].seated).map((name) => ({
                name: name,
                label: {key: 'move_' + name, component: 'local_vravatar'},
                seated: !!MOVES[name].seated,
                hat: !!MOVES[name].hat,
                ms: MOVES[name].duration,
            }));
        },

        /**
         * A person's avatar (poke.js plays others' pokes on it).
         *
         * @param {string} peerid Peer id.
         * @returns {Object|null}
         */
        avatarOf(peerid) {
            const entry = disposed ? null : peers.get(peerid);
            return entry && entry.avatar ? entry.avatar : null;
        },

        /**
         * The seated person a ray hits first, for a poke (poke.js): where it hits them. An avatar's meshes may not take
         * rays (a skinned limb), so a ray that misses them but passes within POKE_REACH of the line from their head
         * down to their seat counts too, at its nearest point to that line.
         *
         * @param {Object} ray THREE.Ray (the room's frame).
         * @returns {Object|null} {peerid, avatar, point: [x, y, z]}
         */
        pokeTarget(ray) {
            return personAt(ray, true);
        },

        /**
         * The person a ray hits first, standing or seated (VRRoom's person menu): as pokeTarget(), down to their feet
         * when standing.
         *
         * @param {Object} ray THREE.Ray (the room's frame).
         * @returns {Object|null} {peerid, avatar, point: [x, y, z]}
         */
        peerAt(ray) {
            return personAt(ray, false);
        },

        /**
         * The muted mark over a person's head (avatarmodel setMutedMark()). Kept for an avatar built later.
         *
         * @param {string} peerid Peer id.
         * @param {string|null} kind 'mine', 'everyone' or null.
         */
        setMutedMark(peerid, kind) {
            setPeerMark(peerid, 'muted', kind === 'mine' || kind === 'everyone' ? kind : null);
        },

        /**
         * The one-to-one talk mark over a person's head (avatarmodel setTalkMark()). Kept for an avatar built later.
         *
         * @param {string} peerid Peer id.
         * @param {boolean} on Shown or not.
         */
        setTalkMark(peerid, on) {
            setPeerMark(peerid, 'talk', !!on);
        },

        /**
         * The group talk mark over a person's head (avatarmodel setGroupMark()). Kept for an avatar built later.
         *
         * @param {string} peerid Peer id.
         * @param {string|null} colour '#rrggbb' or null.
         */
        setGroupMark(peerid, colour) {
            setPeerMark(peerid, 'group', typeof colour === 'string' ? colour : null);
        },

        /**
         * Play a move on a person's avatar as if it had started startedAgoMs ago (a late arrival sees it part
         * way). Kept for an avatar built while it is still on. null or 'self' is the own one: the state only.
         *
         * @param {string|null} peerid Peer id, or null / 'self'.
         * @param {string} name Move name (moveList()).
         * @param {number} startedAgoMs How long ago it started (ms).
         * @returns {number} Its length (ms); 0 for an unknown name, one over already, one not allowed seated while
         *     they sit, without a hat for the hat tip, or with a hand raised.
         */
        playMove(peerid, name, startedAgoMs = 0) {
            if (disposed || typeof name !== 'string' || !Object.prototype.hasOwnProperty.call(MOVES, name)) {
                return 0;
            }
            const ago = Math.max(0, Number(startedAgoMs) || 0);
            if (ago >= MOVES[name].duration) {
                return 0;
            }
            const start = clockNow() - ago;
            if (peerid === null || peerid === undefined || peerid === 'self') {
                if (ownraised) {
                    return 0;
                }
                ownmove = {name: name, start: start};
                return MOVES[name].duration;
            }
            if (typeof peerid !== 'string' || peerid === '' || raised.get(peerid)) {
                return 0;
            }
            const entry = peers.get(peerid);
            if (entry && entry.avatar && typeof entry.avatar.move === 'function') {
                const length = entry.avatar.move(name, ago);
                if (length > 0) {
                    moving.set(peerid, {name: name, start: start});
                }
                return length;
            }
            // No avatar yet: played when it is built (if still on then).
            moving.set(peerid, {name: name, start: start});
            return MOVES[name].duration;
        },

        /**
         * End a person's move at once (it fades out in a quarter of a second). null or 'self': the own state.
         *
         * @param {string|null} peerid Peer id, or null / 'self'.
         */
        stopMove(peerid) {
            if (peerid === null || peerid === undefined || peerid === 'self') {
                ownmove = null;
                return;
            }
            moving.delete(peerid);
            const entry = peers.get(peerid);
            if (entry && entry.avatar && typeof entry.avatar.stopMove === 'function') {
                entry.avatar.stopMove();
            }
        },

        /**
         * The move a person is playing (as asked, while it lasts), or '' (null or 'self': the own one).
         *
         * @param {string|null} peerid Peer id, or null / 'self'.
         * @returns {string}
         */
        playingMove(peerid) {
            const own = peerid === null || peerid === undefined || peerid === 'self';
            const m = own ? ownmove : moving.get(peerid);
            if (!m || clockNow() - m.start >= MOVES[m.name].duration) {
                return '';
            }
            return m.name;
        },

        /**
         * The top of each drawn avatar's head (with a hat) in the current room, in world coordinates, for
         * markers over a person (the raised hand's). Only avatars shown now are listed.
         *
         * @returns {Map<string, number[]>} peer id → [x, y, z]
         */
        getPeerHeads() {
            const heads = new Map();
            if (disposed) {
                return heads;
            }
            const now = clockNow();
            const v = new THREE.Vector3();
            peers.forEach((entry, peerid) => {
                const avatar = entry.avatar;
                if (avatar && isDrawn(entry, now) && avatar.object && avatar.object.visible &&
                        typeof avatar.headTopWorldPosition === 'function' && avatar.headTopWorldPosition(v)) {
                    heads.set(peerid, [v.x, v.y, v.z]);
                }
            });
            return heads;
        },

        /**
         * Show a person's webcam on their avatar, or stop showing it.
         *
         * The stream stays the caller's: its tracks are never stopped here. Without a live video
         * track nothing shows; the video comes and goes with the track.
         *
         * @param {string} peerid Peer id.
         * @param {Object|null} stream MediaStream, or null.
         */
        setVideo(peerid, stream) {
            if (disposed || typeof peerid !== 'string' || peerid === '') {
                return;
            }
            const valid = stream && typeof stream.getVideoTracks === 'function' ? stream : null;
            const entry = valid ? entryOf(peerid) : peers.get(peerid);
            if (!entry) {
                return;
            }
            if (entry.video && entry.video.stream === valid) {
                refreshVideo(entry);
                return;
            }
            detachVideo(entry, false);
            if (valid) {
                attachVideo(entry, valid);
            }
        },

        /**
         * The own camera: a small mirrored self view in the overlay, if there is one.
         *
         * @param {Object|null} stream MediaStream, or null.
         */
        setLocalVideo(stream) {
            if (disposed) {
                return;
            }
            const valid = stream && typeof stream.getVideoTracks === 'function' ? stream : null;
            if (valid === local.stream) {
                return;
            }
            dropElement(local.element);
            local.element = null;
            local.stream = valid;
            const overlay = valid ? overlayOf() : null;
            if (!overlay) {
                return;
            }
            const element = videoElement(valid);
            element.className = 'vrroom-live-selfview';
            // Mirrored, as people expect to see themselves; the others see the camera image as it is.
            element.style.cssText = `position:absolute;right:8px;bottom:8px;width:${SELF_VIEW_WIDTH}px;height:auto;` +
                'border-radius:8px;transform:scaleX(-1);pointer-events:none;z-index:2;opacity:0;' +
                `transition:opacity ${FADE_MS}ms ease;background:#000;`;
            element.addEventListener('playing', () => {
                element.style.opacity = '1';
            });
            overlay.appendChild(element);
            local.element = element;
            play(element);
        },

        /**
         * The room's roles that have a costume: a person holding one of them (their live state's rl) wears it over
         * their own design; the others are dressed again at once (a role whose costume changed, or was removed, in a
         * new version of the room).
         *
         * @param {Object} costumes role id → costume id (a role without a costume is left out)
         */
        setRoleCostumes(costumes) {
            if (disposed) {
                return;
            }
            const next = {};
            Object.entries(costumes && typeof costumes === 'object' ? costumes : {}).forEach(([role, costume]) => {
                if (typeof costume === 'string' && costume !== '') {
                    next[role] = costume;
                }
            });
            if (JSON.stringify(next) === JSON.stringify(rolecostumes)) {
                return;
            }
            rolecostumes = next;
            peers.forEach((entry) => dress(entry));
        },

        /**
         * What a person holds (VRRoom's carrying): their avatar's hands reach for it (avatarmodel setHolding()), in
         * both hands when it is wider than HELD.wide. The objects are read each frame and never kept after
         * setHeld(peerid, []), the peer leaving, setRoom() or dispose(). VRRoom calls it again when a thing's object
         * is replaced.
         *
         * @param {string} peerid
         * @param {Object[]} list Up to HELD.max {key: string, object: THREE.Object3D (in the room), hand: 'left' |
         *     'right' | null (not used yet: the side is chosen from where it is), grip? ({at, along}: a piece several
         *     carry, in its own frame, metres from its origin with its scale in; both hands close on it either side of
         *     the grip, and no name tag over it: the holder's own is just above)}; [] for none.
         */
        setHeld(peerid, list) {
            if (disposed || typeof peerid !== 'string' || !peerid) {
                return;
            }
            const items = heldItems(THREE, list);
            if (items.length) {
                if (!held.has(peerid)) {
                    pickedat.set(peerid, clockNow());
                }
                held.set(peerid, items);
            } else {
                held.delete(peerid);
                pickedat.delete(peerid);
            }
        },

        /**
         * The own avatar of See yourself (selfview.js, VRRoom's), or null when it goes: its idle glances are chosen with
         * everyone else's (someone talking, raising a hand, walking by or picking something up near it), never at the
         * visitor themselves. It is told it is watching itself (setSelfView()): seated, it settles sooner and moves a
         * little within each way of sitting.
         *
         * @param {Object|null} avatar An avatarmodel avatar, or null.
         */
        watchSelf(avatar) {
            if (selfentry && selfentry.avatar && selfentry.avatar !== avatar && typeof selfentry.avatar.setGlance === 'function') {
                selfentry.avatar.setGlance(null);
                if (typeof selfentry.avatar.setSelfView === 'function') {
                    selfentry.avatar.setSelfView(false);
                }
            }
            const fresh = !selfentry || selfentry.avatar !== avatar;
            selfentry = !disposed && avatar && typeof avatar.setGlance === 'function' ? {avatar: avatar, glancing: null} : null;
            if (selfentry && typeof avatar.setAttention === 'function') {
                avatar.setAttention(attention);
            }
            // Watching themselves: they settle sooner and move a little within a way of sitting.
            if (selfentry && fresh && typeof avatar.setSelfView === 'function') {
                avatar.setSelfView(true);
            }
        },

        /**
         * Whether the own avatar is seen in the follow view (VR Companion's selfview.js): told to the others with the
         * own state, so their copy of it faces the way it walks too (owner, 2026-12-15).
         *
         * @param {boolean} on
         */
        setFaceTravel(on) {
            if (live && typeof live.setFaceTravel === 'function') {
                live.setFaceTravel(!!on);
            }
        },

        /** Remove every avatar and stop listening. */
        dispose() {
            if (disposed) {
                return;
            }
            dropElement(local.element);
            local.element = null;
            local.stream = null;
            removeAll();
            raised.clear();
            peermarks.clear();
            moving.clear();
            held.clear();
            raisedat.clear();
            pickedat.clear();
            selfentry = null;
            disposed = true;
            unsubscribers.forEach((unsubscribe) => {
                try {
                    unsubscribe();
                } catch (error) {
                    Log.debug(error);
                }
            });
            unsubscribers.length = 0;
            posesource.dispose();
        },
    };

    // The controller hands over the videos (also those shown already).
    if (live && typeof live.attachVideoSink === 'function') {
        const detach = live.attachVideoSink(layer);
        if (typeof detach === 'function') {
            unsubscribers.push(detach);
        }
    }
    return layer;
};
