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
 * First-person controls for desktop and touch: keyboard walking, drag to look, click or tap to
 * walk to a floor point, a virtual stick on touch screens, and Enter to activate.
 *
 * In a 360° photo room walking is off (setWalk(false)): no WASD moves, no stick and no tap to walk;
 * the turning keys turn, the up and down keys tilt, the wheel, a pinch and + - 0 zoom (onZoom; also while seated), and on a
 * phone the view can follow the device's orientation (setMotionLook).
 *
 * With a rig (a group holding the camera) the controls move and turn the rig and only pitch the
 * camera inside it, so an immersive WebXR session can take over the camera's pose while teleport
 * and snap turn keep moving the rig.
 *
 * A room with a walk mesh (options.walkmesh() returns its walk API, see environment.createWalk) is
 * walked on that mesh: the walker's y is the walk height under them (eased over FLOORSMOOTH), a move
 * that would step more than WALK_STEP up or down or leave the mesh is refused (no walking off a
 * balcony), the obstacle rays rise with the floor, and a click on the floor walks there on the same
 * path along the walk mesh (up and down stairs too) or, only when there is none, jumps there
 * (options.onJump, a short fade). Without one, the floor is y = 0 as it always was.
 *
 * Movement states (any 3D room, not a 360° photo): 'walk'; 'fly' (W/S along the view, pitch included,
 * Q/E sideways, Space up, C down; walls, ceilings and floors stop the flier); 'noclip' (flying with no
 * collisions, inside the room's bounds grown on x and z, between two heights: flight.js). G cycles
 * the states the activity allows (setAllowedMovement), Home asks for the start point (onHome).
 * Leaving flight settles the walker onto the walkable surface below (the walk mesh, else y = 0) at
 * a spot a person fits, else onHome. The position is always the feet (eye height below the eye).
 *
 * The pace (0.2.6) is what a visitor chooses: 'walk' (WALK m/s, Shift doubles it), 'run' (always RUN times as fast,
 * Shift adds RUNBOOST; click-to-walk routes go twice as fast), 'fly' (walls stop the flier) or 'noclip' (flying through
 * walls). The activity allows walk always and the others as its settings say (setAllowedPaces); a pace it does not
 * allow becomes the nearest one it does (nearestPace). R toggles running (landing first when flying), F goes round the
 * flights allowed and then lands (back to the pace on foot it left), and the HUD button goes round every pace allowed
 * (cyclePace). onMovement(state, pace)
 * is told of every change; onPaceChosen(pace) only of the visitor's own choices (keys, the HUD button), so the viewer
 * remembers those as the user's preference and not a landing at a start point.
 *
 * Click-to-walk follows a route: the navigation grid (nav.js) finds a path round the furniture, up
 * and down the stairs a walk mesh covers, and the walker follows its turning points at a speed that
 * grows gently with the path's length (ROUTE_SPEED to ROUTE_FAST over ROUTE_LONG metres; Shift doubles
 * it, as it doubles walking by the keys). Without a grid yet, or without a way there, the walk is
 * straight as before. Any key but a modifier, the stick or another click ends or replaces the walk;
 * getRoute() tells the path view (guide3d.js) where the walker is going. A walk to a station (its
 * marker, its content, the floor right at it, "take me there") ends at a viewing spot 1.5 to 2.2 m in
 * front of its content, facing it (walkToView).
 *
 * Walking or flying into a wall or the room's edge gives a soft bump: the view gives back BUMP_DEPTH
 * over BUMP_TIME (not under prefers-reduced-motion) and a quiet thud plays (sound.js, muted with the
 * room's other sounds), at most once every BUMP_GAP ms and once per push.
 *
 * @module     vrroomruntime_builtin/controls
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import * as THREE from 'vrroomruntime_builtin/three-lazy';
import {findSpot, insideBounds} from 'vrroomruntime_builtin/spawn';
import {WALK_STEP} from 'vrroomruntime_builtin/environment';
import {isOnStand} from 'vrroomruntime_builtin/exhibitstand';
import {FLIGHT, SPEEDUP, USUAL, createThrottle, flightHeights, topSpeed} from 'vrroomruntime_builtin/flight';
import {createNav} from 'vrroomruntime_builtin/nav';
import {oneTap} from 'vrroomruntime_builtin/onetap';
import {playThud} from 'vrroomruntime_builtin/sound';
import {isSlope, roomStairs, stairAt, stairTarget} from 'vrroomruntime_builtin/stairs';
import {isDecal} from 'vrroomruntime_builtin/util';

/** Walking speed in metres per second. */
const WALK = 2.5;

/** Turning speed for Q and E in radians per second. */
const TURN = 1.8;

/** Radians per pixel when dragging to look. */
const LOOK = 0.005;

/** Pitch limit (±80°). */
const PITCH = 80 * Math.PI / 180;

/** Tilting speed of the up and down keys when walking is off, in radians per second. */
const TILT = 1.2;

/** An orbiting carry's nearest and furthest distance from what is ridden (m). */
const ORBIT_NEAR = 0.8;
const ORBIT_FAR = 12;

/** An orbiting carry's distance change per wheel pixel (multiplied by exp(deltaY · ORBIT_WHEEL)). */
const ORBIT_WHEEL = 0.0015;

/** An orbiting carry's distance change per second while a forward key is held (multiplied by exp(−rate · s)). */
const ORBIT_RATE = 0.9;

/** Zoom factor per wheel pixel (the field of view is multiplied by exp(deltaY · WHEEL)). */
const WHEEL = 0.0015;

/** Pointer travel under which a press counts as a click (px). */
const CLICK = 5;

/** Bounds are shrunk by this margin (m). */
const MARGIN = 0.3;
/** @var {number} How close (metres) the walker's centre gets to a wall or piece of furniture. */
const RADIUS = 0.3;
/**
 * @var {number} How close (metres, centre to centre) the walker comes to another person (options.people()): two
 *      people's bodies side by side, not overlapping. Flying through walls ('noclip') passes through people too.
 */
export const PERSON_APART = 0.5;

/**
 * @var {number} How far ahead (s) a live peer is predicted from their velocity: the others are drawn about an
 *     interpolation delay (live/avatars-lazy.js DELAY, 120 ms) and the network's transit behind where they really are,
 *     so a walker kept apart from where they are drawn stops short when both walk at each other.
 */
export const PEER_LEAD = 0.15;

/** @var {number} A person this near (m) to one of the last positions is taken to be the same person moved. */
const LEAD_MATCH = 0.6;

/** @var {number} No one is predicted faster than this (m/s): a jump (a teleport, a seat) is not a speed. */
const LEAD_TOP = 3;

/** @var {number} The velocity follows a change over about this long (s). */
const LEAD_SMOOTH = 0.1;

/**
 * Where the other people will be: each person of a list ([x, y, z, ...rest]) is matched to the nearest of the last
 * call's (none near: someone new, standing still), their level velocity is smoothed over LEAD_SMOOTH and capped at
 * LEAD_TOP, and they are given back moved lead seconds along it. The list gives no ids; people are apart, so the
 * nearest is the same person.
 *
 * @param {number} [lead] Seconds ahead (PEER_LEAD).
 * @returns {Function} (points, t: seconds) → predicted points (new arrays; the rest of each kept)
 */
export const createPeerLead = (lead = PEER_LEAD) => {
    let tracks = [];
    return (points, t) => {
        const used = new Set();
        const next = (points || []).map((p) => {
            let best = null;
            let near = LEAD_MATCH;
            tracks.forEach((track, i) => {
                const d = Math.hypot(track.p[0] - p[0], track.p[2] - p[2]);
                if (!used.has(i) && d < near) {
                    near = d;
                    best = i;
                }
            });
            let v = [0, 0];
            let since = t;
            if (best !== null) {
                used.add(best);
                const track = tracks[best];
                v = track.v;
                since = track.t;
                const dt = t - track.t;
                if (dt > 0) {
                    const k = Math.min(1, dt / LEAD_SMOOTH);
                    v = [v[0] + ((p[0] - track.p[0]) / dt - v[0]) * k, v[1] + ((p[2] - track.p[2]) / dt - v[1]) * k];
                    const speed = Math.hypot(v[0], v[1]);
                    if (speed > LEAD_TOP) {
                        v = [v[0] / speed * LEAD_TOP, v[1] / speed * LEAD_TOP];
                    }
                    since = t;
                } else {
                    // Asked again in the same moment: the same answer.
                    return {p: p.slice(), v: v, t: since, keep: track};
                }
            }
            return {p: p.slice(), v: v, t: since};
        });
        tracks = next.map((one) => (one.keep ? one.keep : {p: one.p, v: one.v, t: one.t}));
        return next.map((one) => {
            const out = one.p.slice();
            out[0] += one.v[0] * lead;
            out[2] += one.v[1] * lead;
            return out;
        });
    };
};

/** @var {number} Free space a known position (saved or last walked to) needs around it (m). */
const STANDCLEARANCE = 0.1;
/** @var {number[]} Heights (metres above the floor) of the rays that look for obstacles: knee and chest. */
const STEPHEIGHTS = [0.4, 1.1];
/** @var {number} Free space a start spot needs around the body (m): a little more than RADIUS, so the walker can move. */
const CLEARANCE = 0.35;
/** @var {number} A start spot whose chest-height rays all hit something this close is enclosed (m). */
const ENCLOSED = 1;
/** @var {number} Highest floor under a start spot (m): anything higher is furniture. */
const FLOORTOP = 0.35;
/** @var {number} Lowest thing allowed above a start spot (m): lower is a table top or a shelf. */
const HEADROOM = 1.8;
/** @var {number} A start spot faces somewhere else when a wall is closer than this ahead (m). */
const FACEFREE = 1;
/** @var {number} How far the facing rays look (m). */
const FACEREACH = 20;
/** A material that covers less than this is not seen. */
const UNSEEN = 0.05;

/**
 * Whether a material cannot be seen.
 *
 * @param {Object} material THREE.Material
 * @returns {boolean}
 */
const isUnseen = (material) => !!material && (material.visible === false || material.colorWrite === false
    || (material.transparent === true && material.opacity < UNSEEN));

/** @var {number} How close a start spot may be to another person in a live room (m). */
const PERSONAL = 0.7;
/** @var {number} Most candidate spots tested in one search pass. */
const BUDGET = 500;

/** @var {number[]} Heights of the obstacle rays above a walk-mesh floor: above one stair riser, and the chest. */
const WALKHEIGHTS = [0.5, 1.1];
/**
 * @var {Object} A flier in a headset (flyFrom()), in metres: how far the eyes stay from a roof; a head that is further off than
 *     jump from one frame to the next has been put there; how far one's own steps go before they are looked back on; how far
 *     round the legs the inside of a table is looked for, and round the head, for somebody who takes off within something.
 */
const HEADED = Object.freeze({clear: 0.2, jump: 0.5, step: 0.05, legs: 2.5, thick: 1});
/** @var {number} Half a walker's width (m) before what is met with the whole body (options.wide). */
const SHOULDER = 0.2;
/** @var {number} How far ahead (m) along a route the view looks while walking it. */
const PATH_AHEAD = 1.2;

/** @var {number} Time constant (s) of the view turning to follow a route (about 0.4 s for most of a turn). */
const FACE_EASE = 0.15;

/** @var {number} A walk to an exhibit shorter than this (m) keeps it in view, instead of looking where it goes. */
const STEP_ASIDE = 2;

/** @var {number} Seconds of the move into a seat or out of it. */
const SIT_TIME = 0.6;

/** @var {number} Time constant (s) of the eye following the floor of a walk mesh, so stairs do not bob. */
const FLOORSMOOTH = 0.12;
/** @var {number} Most the eased eye floor may lag behind the walk-mesh floor, up or down (m). */
const FLOORLAG = 0.1;
/** @var {number} On a walk mesh, a start spot is on the start point's level when its floor is this close (m). */
const SAMELEVEL = 1;
/**
 * @var {number[]} Angles (degrees) a blocked step is turned by to slide along a walk-mesh edge at any angle (a straight
 * edge, a corner, the curve cut round a post), smallest first; the step is shortened to its share along the wanted way
 * (cos of the turn), so 75° when pushing 15° off head-on gives the slide a wall would.
 */
const SLIDE_TURNS = [20, -20, 40, -40, 60, -60, 75, -75, 85, -85];
/** @var {number} The wanted way may turn this much (radians) before a slide may change sides (see slideside). */
const SLIDE_KEEP = 20 * Math.PI / 180;
/** @var {number} Held movement keys moving the walker less than this (m) ... */
const HELD_PROGRESS = 0.05;
/** @var {number} ... for this many seconds, off the walk mesh, step it back onto the mesh (the unstick rule). */
const HELD_FOR = 0.5;
/** @var {number} A teleport lands on walk-mesh floor this close (m) in height to the level asked for. */
const LAND_WITHIN = 1;
/** @var {number} How far round a point (m) a teleport or the unstick rule looks for walk-mesh floor. */
const NEAR_MESH = 1;
/** @var {string[]} Movement states, in G's cycle order. */
const MOVEMENTS = ['walk', 'fly', 'noclip'];
/** @var {number} Running: walking speed times this (5 m/s), with or without Shift. */
const RUN = 2;
/** @var {number} How long (s) bending down or leaning over takes, its least way (m), and how far (m) from a wall the eyes stay. */
const BEND_TIME = 0.3;
const BEND_LEAST = 0.05;
const BEND_CLEAR = 0.15;
/** @var {number} Shift while running: a further factor (7.5 m/s, under the live snap speed of 8 m/s). */
const RUNBOOST = 1.5;
/** @var {string[]} The paces a visitor chooses from, in the HUD button's order. */
const PACES = ['walk', 'run', 'fly', 'noclip'];
/** @var {Object} For each pace, the paces to try when the activity does not allow it, nearest first. */
const NEAREST = {walk: ['walk'], run: ['run', 'walk'], fly: ['fly', 'noclip', 'run', 'walk'],
    noclip: ['noclip', 'fly', 'run', 'walk']};
/** @var {number} Height of the flier's body from the feet, kept clear of ceilings (m). */
const BODY = 1.7;
/** @var {number} Seconds of the settling move when flight ends. */
const SETTLE_TIME = 0.4;
/** Keys that fly up (+1) or down (−1) while flying. */
const RISES = {Space: 1, KeyC: -1};
/** @var {number} How much nearer than a clicked floor point a wall may be hit before it hides that point (m). */
const CLICKSLACK = 0.5;
/** @var {number} Spacing of the floor samples along a straight walk to a clicked point (m). */
const PATHSTEP = 0.25;

/** @var {number} Click-to-walk speed of a short route (m/s). */
const ROUTE_SPEED = 1.4;
/** @var {number} Click-to-walk speed of a long route (m/s). */
const ROUTE_FAST = 3;
/** @var {number} Length from which a route is walked at ROUTE_FAST (m). */
const ROUTE_LONG = 15;
/** @var {number} Seconds a route takes to come up to speed. */
const ROUTE_RAMP = 0.4;
/** @var {number} Distance over which the walker slows down before the end of a route (m). */
const ROUTE_SLOW = 0.8;
/** @var {number} How close the walker comes to a turning point before heading for the next one (m). */
const ROUTE_CORNER = 0.2;
/** @var {number} How many times a route stopped short of a waypoint is planned again from where the walker stands. */
const ROUTE_REPLANS = 2;
/** @var {number} Seconds a blocked route waits (someone on the stairs moves on) before it is planned again. */
const ROUTE_WAIT = 0.6;
/** @var {number} Milliseconds between two looks at what is under the pointer (the stairs hint). */
const HOVER_EVERY = 120;
/** @var {number} Seconds of the turn towards what the walker was taken to. */
const FACE_TIME = 0.5;

/**
 * @var {Object} Looking up to somebody much taller (lookUp()): a view tilted by less than this counts as level (radians); a
 * face is above the picture from this share of its upper half on, and then comes to this one, with room for their words.
 */
const UPWARD = Object.freeze({level: 0.05, out: 0.85, to: 0.4});
/** @var {number} How far the view gives back on a bump (m). */
const BUMP_DEPTH = 0.03;
/** @var {number} Seconds of the bump. */
const BUMP_TIME = 0.12;
/** @var {number} Least time between two bumps (ms). */
const BUMP_GAP = 400;
/** @var {number} A move that makes less than this part of its way is blocked. */
const BUMP_SHARE = 0.35;
/** @var {number} Seconds between two checks that the navigation grid is the current room's. */
const NAV_CHECK = 1;
/** @var {number} Distance a walk to a station stops at, in front of its content (m, on the floor plane). */
const VIEW_IDEAL = 1.7;
/** @var {number} Half the height a level view shows with a margin (radians): for seeing a thing whole without tilting. */
const LEVEL_HALF = 0.49;
/** @var {number} Nearest a walk to a station may stop (m). */
const VIEW_MIN = 1.5;

/** @var {number} How far (m) the floor before a thing may be from where it was thought to be: another storey is further. */
const STOREY = 1.6;
/** @var {number} Farthest a walk to a station may stop when the ideal spot is taken (m). */
const VIEW_MAX = 2.2;
/** @var {number} A walker this near a station's content (and not nearer than VIEW_NEAR) already sees it (m). */
const VIEW_RANGE = 2.5;
/** @var {number} A walker nearer than this to the content is moved back to a viewing spot (m). */
const VIEW_NEAR = 1.2;
/** @var {number} Most viewing spots tested for a clear line of sight. */
const VIEW_SIGHTS = 12;
/** @var {number} Most viewing spots a path is searched to. */
const VIEW_TRIES = 4;
/** @var {number} A hit this close in front of the looked-at point does not hide it (m). */
const VIEW_SLACK = 0.35;
/**
 * @var {Object} The zoom keys and the factor each multiplies the field of view by (Infinity: the widest view again).
 * Seated in a room (to see rods on a table) and in a 360° photo.
 */
const ZOOM_KEYS = Object.freeze({Equal: 1 / 1.15, NumpadAdd: 1 / 1.15, Minus: 1.15, NumpadSubtract: 1.15,
    Digit0: Infinity, Numpad0: Infinity});

/** @var {string[]} Keys that never end a walk. */
const QUIET_KEYS = ['ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'MetaLeft',
    'MetaRight', 'CapsLock', 'Tab'];

/**
 * Whether the person asked for less motion.
 *
 * @returns {boolean}
 */
const reducedMotion = () => {
    try {
        return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (e) {
        return false;
    }
};

/** Radius of the virtual stick's travel (px). */
const STICK = 60;

/** Keys and the movement they request: [forward, right]. */
const MOVES = {
    KeyW: [1, 0], ArrowUp: [1, 0],
    KeyS: [-1, 0], ArrowDown: [-1, 0],
    KeyQ: [0, -1],
    KeyE: [0, 1],
};

/** Keys that turn: +1 turns left, -1 turns right (A/D and the left/right arrows; Q/E step sideways). */
const TURNS = {
    KeyA: 1, ArrowLeft: 1,
    KeyD: -1, ArrowRight: -1,
};

/** Page Up and Page Down: look up and down, walking too. */
const LOOKS = {PageUp: 1, PageDown: -1};

/** How near something straight ahead of the end of a staircase leaves nothing to look at (m). */
const BLIND = 2;

/** How much further a way to the side must lead before one turns away from an open view (m). */
const CLEARLY = 2;

/**
 * Whether the view can follow the device's orientation: the browser has orientation events and the
 * device is a touch device (desktop browsers have the event type but never fire it).
 *
 * @returns {boolean}
 */
export const motionLookAvailable = () => {
    try {
        if (typeof window === 'undefined' || typeof window.DeviceOrientationEvent === 'undefined') {
            return false;
        }
        const coarse = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
        return coarse || 'ontouchstart' in window;
    } catch (e) {
        return false;
    }
};

/** Height of a flier's middle above their feet, the point kept out of keep-out spheres. */
export const KEEPOUT_BODY = 0.9;

/** @var {number[][]} Points of the view (normalised device coordinates) where a floor to click on is looked for. */
const FLOOR_LOOKS = [[0, -0.3], [0, -0.7], [-0.5, -0.7], [0.5, -0.7]];

/**
 * Push a point out of keep-out spheres (a room's keepout: the Sun of the Space room): a point inside one goes to its
 * surface along the line from its centre (straight up from the centre itself).
 *
 * @param {number[]} point [x, y, z]
 * @param {Object[]} spheres [{position: [x, y, z], radius}]
 * @returns {{point: number[], pushed: boolean, away: number[]}} away: the direction pushed (unit), [0, 0, 0] if not
 */
export const pushOutOfSpheres = (point, spheres) => {
    let p = point.slice(0, 3);
    let pushed = false;
    let away = [0, 0, 0];
    (Array.isArray(spheres) ? spheres : []).forEach((sphere) => {
        const c = sphere && Array.isArray(sphere.position) ? sphere.position : null;
        const r = sphere ? Number(sphere.radius) : 0;
        if (!c || !(r > 0)) {
            return;
        }
        const d = [p[0] - c[0], p[1] - c[1], p[2] - c[2]];
        const length = Math.hypot(d[0], d[1], d[2]);
        if (length >= r) {
            return;
        }
        away = length < 1e-9 ? [0, 1, 0] : d.map((v) => v / length);
        p = [c[0] + away[0] * r, c[1] + away[1] * r, c[2] + away[2] * r];
        pushed = true;
    });
    return {point: p, pushed: pushed, away: away};
};

/**
 * The ways an activity lets visitors move (0.2.6): config.movement {run, fly, noclip} (the settings Running, Flying and
 * Flying through walls, capped on the server by the graph's limit), else, from a config before them, allowfly (0:
 * walking and running only, else both flights) or an escape room walking only; then the graph's own limit ('movement':
 * 'walk' | 'fly' | 'noclip') caps the flights. Walking is always allowed.
 *
 * @param {Object} config The launch config.
 * @returns {string[]} Some of 'walk', 'run', 'fly', 'noclip', in that order
 */
export const movementAllowed = (config) => {
    const c = config || {};
    const graph = c.graph && typeof c.graph === 'object' ? c.graph : {};
    const states = ['walk', 'fly', 'noclip'];
    let modes;
    if (c.movement && typeof c.movement === 'object') {
        modes = ['walk'].concat(['run', 'fly', 'noclip'].filter((mode) => !!c.movement[mode]));
    } else {
        let most = c.template === 'escape' ? 'walk' : 'noclip';
        if (c.allowfly !== undefined) {
            most = Number(c.allowfly) === 0 ? 'walk' : 'noclip';
        }
        if (states.includes(c.movement)) {
            most = c.movement;
        }
        modes = ['walk', 'run'].concat(states.slice(1, states.indexOf(most) + 1));
    }
    const cap = states.includes(graph.movement) ? states.indexOf(graph.movement) : 2;
    return modes.filter((mode) => !states.includes(mode) || states.indexOf(mode) <= cap);
};

/** @var {number} How far (m) over and under the walk surface a stair's treads are looked for. */
const TREAD = 0.6;

/**
 * Attach controls to a camera and canvas.
 *
 * Options: bounds {min, max}; eyeHeight (default 1.6); stick (HTMLElement of the virtual stick);
 * rig (THREE.Object3D that holds the camera; optional); onClick(ndc {x, y}) → true when the click
 * hit something (no walking then); onActivate(back) (Enter; Shift: back); pageKeys() → whether something else uses Page
 * Up and Page Down now (the slides at a lectern): they don't tilt the view then; onKey(KeyboardEvent) → true when it used a key the
 * walker does not (carrying); holding() → whether something is carried in front of the view (a right-button or
 * Shift drag then calls onDragTurn(dx, dy) instead of looking); onWheel(WheelEvent) → true when it used the wheel
 * (carrying); canSlide(ndc) → whether a drag from there slides a thing (carrying: a rod lying on a table), and then
 * onSlideStart(ndc of the press) → true when it began (no look round then), onSlide(ndc) as the pointer moves and
 * onSlideEnd() when the button or finger comes up or the drag is cancelled (a press without moving stays a click);
 * onTouch() (first touch input seen); onTeleport() (at each teleport: the viewer ends an opening sweep);
 * invertX, invertY (reverse the drag-to-look direction on that axis); lockY (dragging never tilts);
 * obstacles() → THREE.Mesh[] the walker may not pass through (walls, furniture), or none;
 * posts() → [{x, z, r, y0, y1}] upright round posts the walker stops at (station markers: the walker
 * stops RADIUS beyond r from the centre, so in front of the station), or none;
 * onPaceChosen(pace) (the visitor chose a pace: R, F, G or cyclePace());
 * onZoom(factor) (wheel or pinch while walking is off: multiply the field of view by factor);
 * walkmesh() → the current room's walk API or null (flat floor at y = 0); onJump([x, y, z], yaw|null)
 * (a click on a walk-mesh floor that cannot be walked to: the caller fades and calls teleport, facing
 * yaw degrees when given; without it the walker is moved at once); onHome(landing) (Home, or, true, nowhere to land
 * after flight: back to the start); onMovement(state, pace) (the movement state or the pace changed); flyUp, flyDown
 * (HTMLElements: touch buttons that fly up and down while flying); retarget([x, y, z]) → a view (see
 * walkToView) when a clicked floor point is at a station, so the walk ends at its viewing spot, or null;
 * covered(mesh) → whether the walk mesh keeps a walker clear of this large piece of the room (walkFrom());
 * walkclear() → metres the room's walk mesh is already cut back from its own geometry (paths then keep only the
 * rest of their clearance from it) and isRoom(mesh) → whether an obstacle mesh is the room's own;
 * people() → [[x, y, z, r?], ...] the feet of the other people in the room (live peers): the walker's own moves keep
 * r (default PERSON_APART; less for someone seated, round their seat) from each and slide round them (keepApart());
 * nobody else is ever moved.
 *
 * @param {Object} camera THREE.PerspectiveCamera.
 * @param {HTMLCanvasElement} canvas The canvas.
 * @param {Object} options Options.
 * @returns {Object} {update(dt), teleport(position, yaw), findStart(position, yaw, opts), canStand(position),
 *     getPosition(), getYaw(), setBounds(bounds), setInvert(x, y), setLockY(locked), setEnabled(enabled),
 *     setWalk(on), setPitchLimit(degrees), setMotionLook(on) → Promise<boolean>, isMotionLook(),
 *     walkToGoal(position, opts), walkToView(view, opts), inView(view), findViewPath(view), findPath(position, opts),
 *     treadAt(x, z, y), floorAt(x, z, nearY), getRoute(), stopWalk(), setStance(low, aside, atonce), getPace(), setPace(pace),
 *     cyclePace(), nextPace(), click(ndc) (tests), detach()}
 */
export const attach = (camera, canvas, options = {}) => {
    const eye = Number.isFinite(options.eyeHeight) ? options.eyeHeight : 1.6;
    const rig = options.rig || null;
    let bounds = options.bounds || null;
    let enabled = true;
    const position = new THREE.Vector3(0, 0, 0);
    let yaw = 0;
    let pitch = 0;
    // Which way (LOOKS) Page Up or Page Down brought the view level: held on, the key does no more.
    let levelled = 0;
    let invertx = !!options.invertX;
    let inverty = !!options.invertY;
    let locky = !!options.lockY;
    // The click-to-walk route: {points: THREE.Vector3[], after: number[] (length left after each point),
    // index, length, speed, time, face: THREE.Vector3|null, id}, or null. A walk asked for while flying waits
    // for the landing in queued.
    let route = null;
    let stairscache = null;
    let hoverat = 0;
    // A ride along a fixed path (a slide down a pole): {points, lengths, total, time, duration, done}.
    let ride = null;
    // Sitting on a seat ({onLeave(reason)}): the walker stays put, looking about; a move asks to stand up.
    let seated = null;
    // Riding a thing (ride.js: {drive(input, dt), onLeave(reason)}): the move and turn keys and the stick drive it, the
    // eyes go where it says.
    let mounted = null;
    let routeid = 0;
    let queued = null;
    // The turn towards a point at the end of a route: {from, to, time} (radians), or null.
    let turning = null;
    // A point to look at (up or down too: tilt) once a jump lands, else null (a jump's landing levels the view).
    let landface = null;
    // The tilt the view was given to see a tall face, and the one it had (lookUp()).
    let upward = null;
    // The bump: {x, z, time} (unit direction the view gives back in), whether the walker is pushing
    // against something, and when the last bump was.
    let nudge = null;
    let pushing = false;
    let lastbump = -Infinity;
    // Bending down and leaning over: how far the eyes are from where one stands ([x, down, z], in the world), where they go, how
    // far that is, and whether at once.
    const stance = {now: [0, 0, 0], goal: [0, 0, 0], way: [0, 0, 0], atonce: false};
    // The unstick rule: the last position on the walk mesh, and since when held keys have got nowhere.
    let lastgood = null;
    let held = null;
    // The side (1 or -1) a blocked step slid to along a walk-mesh edge, and the way wanted then: kept until a full step
    // succeeds or the wanted way turns by more than SLIDE_KEEP, so that in a nook the walker stops instead of
    // zig-zagging between its two faces. It may change once (slideflipped) where the edge turns a corner and only the
    // other side goes on.
    let slideside = 0;
    let slideway = 0;
    let slideflipped = false;
    let navclock = NAV_CHECK;
    const keys = new Set();
    let shift = false;
    const stickinput = {x: 0, y: 0};
    // Set down before a place closed to them (stepOff()): what they hold moves them only once it was let go.
    let deaf = false;
    let drag = null;
    let stickpointer = null;
    const raycaster = new THREE.Raycaster();
    const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    // What the walker cannot pass through, less the decals (util isDecal: the room kit's shadow strips and pools of
    // light are pictures, not things). A skirting strip drawn across a doorway hid every floor point beyond it from a
    // click (the linked-rooms street's post office, 2026-12-22). Filtered once per list the caller gives: the viewer
    // keeps one list until the room or its things change, and the path grid rebuilds only when the list does.
    const given = typeof options.obstacles === 'function' ? options.obstacles : () => [];
    let solidcache = {from: null, list: []};
    const obstacles = () => {
        const list = given();
        if (!Array.isArray(list)) {
            return list;
        }
        if (solidcache.from !== list) {
            solidcache = {from: list, list: list.filter((mesh) => !isDecal(mesh))};
        }
        return solidcache.list;
    };
    // Of those, what one sees: the place round an exhibit hides no floor behind it from a click.
    const seen = () => (obstacles() || []).filter((mesh) => !mesh.userData.vrroomStand);
    // And what stops the walker: whoever stands within that place already, where it has just appeared, always walks out.
    // In a headset (walkFrom()) a large piece of the room whose walk mesh keeps clear of it is left out (options.covered): testing
    // all its triangles in each frame would drop frames there.
    let inheadset = false;
    const isCovered = (mesh) => inheadset && typeof options.covered === 'function' && options.covered(mesh);
    // How high the head of a flier in a headset is above their floor (flyFrom()); null for everybody else.
    let headheight = null;
    const around = () => (obstacles() || []).filter((mesh) => (!mesh.userData.vrroomStand || !isOnStand(THREE, mesh, position))
        && !isCovered(mesh));
    // Those of them that a walker meets with the whole body, not with a line: what stands round a ride.
    const wide = typeof options.wide === 'function' ? options.wide : () => [];
    const posts = typeof options.posts === 'function' ? options.posts : () => [];
    const ray = new THREE.Raycaster();
    const origin = new THREE.Vector3();
    const direction = new THREE.Vector3();
    // The look back along a move, to tell a walker inside something from one outside it (exitAhead()).
    const backray = new THREE.Raycaster();
    const backdir = new THREE.Vector3();
    const listeners = [];
    // Walking (off in a 360° photo room), the pitch limit, touch pointers for a pinch.
    let walk = true;
    let pitchlimit = PITCH;
    const touches = new Map();
    let pinch = null;
    // Looking by moving the device: {listening, on, sample: {alpha, beta, gamma, orient}|null, offset|null}.
    const motion = {listening: false, on: false, sample: null, offset: null};
    const zee = new THREE.Vector3(0, 0, 1);
    const devicequaternion = new THREE.Quaternion();
    const screenturn = new THREE.Quaternion();
    // The camera looks out of the back of the device, not out of its top: −90° about x.
    const backturn = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5));
    const deviceeuler = new THREE.Euler();
    const lookdir = new THREE.Vector3();
    // The walk mesh of the current room (null: the flat floor at y = 0), and the eased eye floor height.
    const walkmesh = () => (typeof options.walkmesh === 'function' ? options.walkmesh() || null : null);
    let showny = 0;
    // Movement state, the states allowed, the touch up/down input and a running settle after flight.
    let movement = 'walk';
    // Carried by an exhibit's follow view (contract C3): placed each frame, no collision, floor or keep-out meanwhile;
    // carriedTurn: the whole turn of the view while carried with an up of its own (screens only), else null.
    let carried = false;
    let carriedTurn = null;
    // The orbit: while carried round a moving thing on a screen, {anchor: [x, y, z], distance}: the visitor's drag and
    // turn keys aim the view, the eyes stay at distance from the anchor on the far side of the look (else null).
    let orbit = null;
    // Held on a turning body (the orrery's pin): while carried on a screen with opts.body, {eyes: the eyes in the body's
    // own frame, lock: 0 (the view held to the room's sky) or 1 (held to the body), look: the view in the held frame
    // before the visitor's turn, frame: the held frame now}; the drag and the turn keys turn the view (yaw, pitch).
    let body = null;

    /**
     * Put the eyes on the orbit: distance back from the anchor along the view (yaw and pitch).
     */
    const placeOrbit = () => {
        const cp = Math.cos(pitch);
        const ahead = [-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp];
        const a = orbit.anchor;
        position.set(a[0] - ahead[0] * orbit.distance, a[1] - ahead[1] * orbit.distance - eye,
            a[2] - ahead[2] * orbit.distance);
        showny = position.y;
    };

    /**
     * Nearer or further on the orbit (the wheel, a pinch, the forward keys).
     *
     * @param {number} factor The distance is multiplied by it.
     * @returns {boolean} Whether an orbit took it.
     */
    const orbitZoom = (factor) => {
        if (!carried || !orbit || !(factor > 0)) {
            return false;
        }
        orbit.distance = Math.max(ORBIT_NEAR, Math.min(ORBIT_FAR, orbit.distance * factor));
        placeOrbit();
        return true;
    };
    let allowed = MOVEMENTS.slice();
    // Whether the activity allows running (setAllowedPaces).
    let runallowed = true;
    // Running (the pace on foot): kept while flying, so landing goes back to it.
    let run = false;
    let flyrise = 0;
    let settle = null;
    // A fly-only room (the room's movement "fly": the Space room): flying is the only pace, no landing, no floor.
    let flyonly = false;
    // The room's keep-out spheres (keepout): a flier is pushed softly out of them.
    let keepout = [];
    // How one flies in this room (flight.js roomFlight(): its speed, whether at all, how high), and how fast one does now.
    let flight = USUAL;
    const throttle = createThrottle(SPEEDUP.screen);
    // Paths round the furniture (made lazily, in idle time, per room).
    const nav = createNav(THREE, {
        obstacles: obstacles,
        posts: posts,
        walkmesh: walkmesh,
        bounds: () => bounds,
        step: WALK_STEP,
        // Paths go where the walker itself can: blocked only by what its rays meet.
        rays: () => (walkmesh() ? WALKHEIGHTS : STEPHEIGHTS),
        walkclear: () => (typeof options.walkclear === 'function' ? Number(options.walkclear()) || 0 : 0),
        isRoom: (mesh) => (typeof options.isRoom === 'function' ? !!options.isRoom(mesh) : false),
    });
    // The same for somebody wider or taller than a visitor, a grid for each size: "half|height" → nav. The people in the way are
    // the asker's to know.
    const widenavs = new Map();
    const wideNav = ({half, height}) => {
        const key = half.toFixed(1) + '|' + height.toFixed(1);
        if (!widenavs.has(key)) {
            widenavs.set(key, createNav(THREE, {
                obstacles: obstacles,
                walkmesh: walkmesh,
                bounds: () => bounds,
                step: WALK_STEP,
                clear: Math.max(STANDCLEARANCE, half),
                high: Math.max(HEADROOM, height),
                edges: true,
                walkclear: () => (typeof options.walkclear === 'function' ? Number(options.walkclear()) || 0 : 0),
                isRoom: (mesh) => (typeof options.isRoom === 'function' ? !!options.isRoom(mesh) : false),
            }));
        }
        return widenavs.get(key);
    };

    camera.rotation.order = 'YXZ';

    const listen = (element, type, handler, opts) => {
        element.addEventListener(type, handler, opts);
        listeners.push(() => element.removeEventListener(type, handler, opts));
    };

    /**
     * Keep a flier inside the flight box: no-clip, the bounds grown on x and z; plain flight, the bounds less the margin;
     * in y between flightHeights().
     *
     * @param {Object} p THREE.Vector3 (changed).
     * @returns {Object} p
     */
    const clampFly = (p) => {
        const noclip = movement === 'noclip';
        if (bounds) {
            const grow = noclip ? FLIGHT.walls : -MARGIN;
            [0, 2].forEach((axis) => {
                const key = axis === 0 ? 'x' : 'z';
                const min = bounds.min[axis] - grow;
                const max = bounds.max[axis] + grow;
                p[key] = min <= max ? Math.min(max, Math.max(min, p[key])) : (bounds.min[axis] + bounds.max[axis]) / 2;
            });
        }
        const [low, high] = flightHeights(noclip, bounds, flight);
        p.y = Math.min(high, Math.max(low, p.y));
        return p;
    };

    const clamp = (p) => {
        if (movement !== 'walk') {
            return clampFly(p);
        }
        if (!bounds) {
            return p;
        }
        const minx = bounds.min[0] + MARGIN;
        const maxx = bounds.max[0] - MARGIN;
        const minz = bounds.min[2] + MARGIN;
        const maxz = bounds.max[2] - MARGIN;
        p.x = minx <= maxx ? Math.min(maxx, Math.max(minx, p.x)) : (bounds.min[0] + bounds.max[0]) / 2;
        p.z = minz <= maxz ? Math.min(maxz, Math.max(minz, p.z)) : (bounds.min[2] + bounds.max[2]) / 2;
        if (!walkmesh()) {
            p.y = 0;
        }
        return p;
    };

    /**
     * Run fn with every material of the meshes double-sided, then give each material its own side back.
     *
     * Sides are saved per material, not per mesh: meshes often share a material, and saving per mesh
     * would save the already-changed side of a shared material and leave it double-sided for good.
     *
     * @param {Object[]} meshes THREE.Mesh list.
     * @param {Function} fn Called with a Map material → original side; its result is returned.
     * @returns {*}
     */
    const withDoubleSided = (meshes, fn) => {
        const originals = new Map();
        meshes.forEach((mesh) => {
            const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            materials.forEach((material) => {
                if (material && !originals.has(material)) {
                    originals.set(material, material.side);
                    material.side = THREE.DoubleSide;
                }
            });
        });
        try {
            return fn(originals);
        } finally {
            originals.forEach((side, material) => {
                material.side = side;
            });
        }
    };

    /**
     * Whether a ray's first hit is the far side of a solid the walker is standing inside (a railing post
     * or a bar it got into), so that going this way is the way out: the solid is hit from inside both
     * ahead and behind, and the exit ahead is the nearer one. Such a hit never blocks the walker: a walker
     * caught inside something always gets out by the nearer side, never through to the far one.
     *
     * @param {Object[]} hits The ray's intersections, nearest first (origin and direction set on `ray`).
     * @param {Object[]} meshes Obstacles (double-sided meanwhile).
     * @param {number} dirx Unit direction x.
     * @param {number} dirz Unit direction z.
     * @returns {number|null} the index of the exit hit to skip, or null
     */
    const exitAhead = (hits, meshes, dirx, dirz) => {
        const first = hits[0];
        if (!first || !first.face || first.distance >= RADIUS || !facesAlong(first, dirx, dirz)) {
            return null;
        }
        backray.set(ray.ray.origin, backdir.set(-dirx, 0, -dirz));
        backray.far = RADIUS;
        const behind = backray.intersectObjects(meshes, false)[0];
        if (!behind || behind.object !== first.object || !facesAlong(behind, -dirx, -dirz)
                || behind.distance < first.distance) {
            return null;
        }
        return 0;
    };

    /**
     * What a ray from a flier's legs meets, without what the legs are in (a table): their head is free, so they fly out of it.
     *
     * @param {Object[]} hits The ray's intersections, nearest first (origin and direction set on `ray`).
     * @param {Object[]} meshes Obstacles (double-sided meanwhile).
     * @param {number} dirx Unit direction x.
     * @param {number} dirz Unit direction z.
     * @returns {Object[]}
     */
    const pastOwn = (hits, meshes, dirx, dirz) => {
        const first = hits[0];
        if (!first || !first.face || !facesAlong(first, dirx, dirz)) {
            return hits;
        }
        backray.set(ray.ray.origin, backdir.set(-dirx, 0, -dirz));
        backray.far = HEADED.legs;
        const behind = backray.intersectObjects(meshes, false)[0];
        return behind && behind.face && behind.object === first.object && facesAlong(behind, -dirx, -dirz)
            ? hits.filter((hit) => hit.object !== first.object) : hits;
    };

    /**
     * Whether a hit face points along a horizontal direction (the ray met it from behind).
     *
     * @param {Object} hit three.js intersection.
     * @param {number} dirx Direction x.
     * @param {number} dirz Direction z.
     * @returns {boolean}
     */
    const facesAlong = (hit, dirx, dirz) => {
        const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
        return normal.x * dirx + normal.z * dirz > 1e-6;
    };

    /**
     * The way a face that a ray met looks, along the floor and towards where the ray came from.
     *
     * @param {Object} hit three.js intersection.
     * @param {number} dirx Direction x.
     * @param {number} dirz Direction z.
     * @returns {Object} A unit THREE.Vector3.
     */
    const facing = (hit, dirx, dirz) => {
        const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
        normal.y = 0;
        if (normal.lengthSq() < 1e-6) {
            normal.set(-dirx, 0, -dirz);
        }
        normal.normalize();
        return normal.x * dirx + normal.z * dirz > 0 ? normal.negate() : normal;
    };

    /**
     * The nearest obstacle within reach along a horizontal direction, at knee or chest height.
     *
     * Faces count from both sides, so single-sided walls stop the walker from either side.
     *
     * @param {number} dirx Unit direction x.
     * @param {number} dirz Unit direction z.
     * @param {number} reach How far to look, in metres.
     * @returns {Object|null} {distance, normal (horizontal unit THREE.Vector3 facing the walker)}
     */
    const nearestWall = (dirx, dirz, reach) => {
        const meshes = around();
        if (!meshes.length) {
            return null;
        }
        direction.set(dirx, 0, dirz);
        ray.far = reach;
        // On a walk mesh the rays rise with the floor, the lower one above a stair riser.
        const onwalk = !!walkmesh() || movement !== 'walk';
        const upright = onwalk ? WALKHEIGHTS : STEPHEIGHTS;
        const heights = headheight === null ? upright : upright.filter((height) => height < headheight - 0.1).concat(headheight);
        const base = onwalk ? position.y : 0;
        const best = withDoubleSided(meshes, () => {
            let nearest = null;
            heights.forEach((height) => {
                origin.set(position.x, base + height, position.z);
                ray.set(origin, direction);
                const hits = height === headheight || headheight === null ? ray.intersectObjects(meshes, false)
                    : pastOwn(ray.intersectObjects(meshes, false), meshes, dirx, dirz);
                // A walker inside something (a post) is not stopped by the far side of it when that side is the way out.
                const hit = exitAhead(hits, meshes, dirx, dirz) === null ? hits[0] : hits[1];
                if (hit && hit.face && (!nearest || hit.distance < nearest.distance)) {
                    nearest = hit;
                }
            });
            return nearest;
        });
        if (!best) {
            return null;
        }
        return {distance: best.distance, normal: facing(best, dirx, dirz)};
    };

    /**
     * What a shoulder meets, SHOULDER to each side, of what is met with the whole body (options.wide). A shoulder that is
     * in something already stops nobody from going along it or away from it: whoever stands in a narrow place walks out.
     *
     * @param {number} dirx Unit direction x.
     * @param {number} dirz Unit direction z.
     * @param {number} reach How far to look, in metres.
     * @returns {Object|null} {distance, normal (horizontal unit THREE.Vector3 facing the walker)}
     */
    const nearestShoulder = (dirx, dirz, reach) => {
        const meshes = movement === 'walk' ? wide() : [];
        if (!meshes.length) {
            return null;
        }
        const heights = walkmesh() ? WALKHEIGHTS : STEPHEIGHTS;
        const base = walkmesh() ? position.y : 0;
        const look = (x, y, z, wayx, wayz, far) => {
            ray.set(origin.set(x, y, z), direction.set(wayx, 0, wayz));
            ray.far = far;
            const hit = ray.intersectObjects(meshes, false)[0];
            return hit && hit.face ? hit : null;
        };
        const meets = (side, height) => {
            const [sidex, sidez] = [-dirz * side, dirx * side];
            const touching = look(position.x, base + height, position.z, sidex, sidez, SHOULDER);
            if (touching) {
                const normal = facing(touching, sidex, sidez);
                // The walker's middle is in it (its far side is met from within), or the way does not lead further in.
                return facesAlong(touching, sidex, sidez) || normal.x * dirx + normal.z * dirz > -1e-3 ? null
                    : {distance: 0, normal: normal};
            }
            const hit = look(position.x + sidex * SHOULDER, base + height, position.z + sidez * SHOULDER, dirx, dirz, reach);
            return hit ? {distance: hit.distance, normal: facing(hit, dirx, dirz)} : null;
        };
        return withDoubleSided(meshes, () => [-1, 1].flatMap((side) => heights.map((height) => meets(side, height)))
            .reduce((best, met) => (met && (!best || met.distance < best.distance) ? met : best), null));
    };

    /**
     * The nearest post (a station marker) along a horizontal direction, for a body from the feet to
     * BODY above them. A post the walker stands in does not count, so nobody gets stuck in one.
     *
     * @param {number} dirx Unit direction x.
     * @param {number} dirz Unit direction z.
     * @param {number} reach How far to look, in metres.
     * @returns {Object|null} {distance, normal (horizontal unit THREE.Vector3 facing the walker)}
     */
    const nearestPost = (dirx, dirz, reach) => {
        const list = posts() || [];
        let best = null;
        list.forEach((post) => {
            if (post.y1 < position.y || post.y0 > position.y + BODY) {
                return;
            }
            const ox = position.x - post.x;
            const oz = position.z - post.z;
            const c = ox * ox + oz * oz - post.r * post.r;
            const b = ox * dirx + oz * dirz;
            // Inside the post, or moving away from it.
            if (c <= 0 || b >= 0 || b * b - c < 0) {
                return;
            }
            const t = -b - Math.sqrt(b * b - c);
            if (t > reach || (best && t >= best.distance)) {
                return;
            }
            best = {distance: t, normal: new THREE.Vector3((ox + dirx * t) / post.r, 0, (oz + dirz * t) / post.r)};
        });
        return best;
    };

    /**
     * The nearest obstacle within reach along a horizontal direction: a wall or piece of furniture
     * (at knee or chest height), what a shoulder meets, or a post.
     *
     * @param {number} dirx Unit direction x.
     * @param {number} dirz Unit direction z.
     * @param {number} reach How far to look, in metres.
     * @returns {Object|null} {distance, normal (horizontal unit THREE.Vector3 facing the walker)}
     */
    const nearestObstacle = (dirx, dirz, reach) => {
        return [nearestShoulder(dirx, dirz, reach), nearestPost(dirx, dirz, reach)].reduce((best, met) =>
            (met && (!best || met.distance < best.distance) ? met : best), nearestWall(dirx, dirz, reach));
    };

    /**
     * Stand on the walk mesh at (x, z) when its floor there is within WALK_STEP of the current one
     * (any floor there when the walker is not on the walk mesh now).
     *
     * @param {Object} wm Walk API.
     * @param {number} x Wanted x.
     * @param {number} z Wanted z.
     * @returns {boolean} Whether the walker moved there.
     */
    const standOn = (wm, x, z) => {
        if (Math.abs(x - position.x) + Math.abs(z - position.z) < 1e-9 || !insideBounds(bounds, x, z, MARGIN)) {
            return false;
        }
        // A walker who is not on the walk mesh (an authored point beside it) may step onto it from any height.
        const onmesh = wm.heightAt(position.x, position.z, position.y, WALK_STEP) !== null;
        const y = wm.heightAt(x, z, position.y, onmesh ? WALK_STEP : Infinity);
        if (y === null) {
            return false;
        }
        position.set(x, y, z);
        return true;
    };

    /**
     * Stand on the walk mesh at (x, z) after checking the straight way there for obstacles: stop a body
     * radius short of the first one, as every other move does.
     *
     * @param {Object} wm Walk API.
     * @param {number} x Wanted x.
     * @param {number} z Wanted z.
     * @returns {boolean} Whether the walker moved.
     */
    const guardedStand = (wm, x, z) => {
        const dx = x - position.x;
        const dz = z - position.z;
        const length = Math.hypot(dx, dz);
        if (length < 1e-9) {
            return false;
        }
        const hit = nearestObstacle(dx / length, dz / length, length + RADIUS);
        if (!hit) {
            return standOn(wm, x, z);
        }
        const allowed = Math.min(length, hit.distance - RADIUS);
        if (allowed < 1e-4) {
            return false;
        }
        return standOn(wm, position.x + dx / length * allowed, position.z + dz / length * allowed);
    };

    /**
     * Move to a floor point: at once on the flat floor; on a walk mesh only onto walk-mesh floor within a
     * step of the current one, else along x or z alone (sliding along an edge), else not at all.
     *
     * @param {number} x Wanted x.
     * @param {number} z Wanted z.
     * @returns {boolean} Whether the walker may count the move as made.
     */
    const stepTo = (x, z) => {
        const wm = walkmesh();
        if (!wm || movement !== 'walk') {
            position.x = x;
            position.z = z;
            return true;
        }
        // Blocked by the walk mesh's edge: the step turned toward the edge (any angle, so a corner or an arc cut
        // round a post does not stop the walker dead), then along x or z alone. Those moves are checked for
        // obstacles too, so sliding along an edge never takes the walker into a railing post beside it.
        if (standOn(wm, x, z)) {
            slideside = 0;
            return true;
        }
        return slideAlong(wm, x - position.x, z - position.z) || guardedStand(wm, x, position.z)
            || guardedStand(wm, position.x, z);
    };

    /**
     * Slide along a walk-mesh edge the walker's step would cross: the step turned by SLIDE_TURNS, shortened to its
     * share along the wanted way (cos of the turn), the smallest turn that stays on the mesh; while the wanted way stays
     * about the same, only on the side it first slid to (slideside), or once on the other side when that one is blocked
     * (the corner of a cut, where the edge turns), else not at all.
     *
     * @param {Object} wm Walk API.
     * @param {number} dx Wanted move in x.
     * @param {number} dz Wanted move in z.
     * @returns {boolean} Whether the walker moved.
     */
    const slideAlong = (wm, dx, dz) => {
        // Still wanting about the same way: only the side it is sliding to.
        const way = Math.atan2(dz, dx);
        const turned = Math.abs(Math.atan2(Math.sin(way - slideway), Math.cos(way - slideway)));
        if (slideside && turned > SLIDE_KEEP) {
            slideside = 0;
        }
        const along = (side) => {
            for (const degrees of SLIDE_TURNS.filter((t) => !side || Math.sign(t) === side)) {
                const a = degrees * Math.PI / 180;
                const c = Math.cos(a);
                const sx = (dx * c - dz * Math.sin(a)) * c;
                const sz = (dx * Math.sin(a) + dz * c) * c;
                if (Math.hypot(sx, sz) > 1e-4 && guardedStand(wm, position.x + sx, position.z + sz)) {
                    return Math.sign(degrees);
                }
            }
            return 0;
        };
        if (!slideside) {
            slideflipped = false;
            slideside = along(0);
            slideway = way;
            return slideside !== 0;
        }
        if (along(slideside)) {
            return true;
        }
        if (!slideflipped && along(-slideside)) {
            slideside = -slideside;
            slideflipped = true;
            return true;
        }
        return false;
    };

    /**
     * Walk-mesh floor near a point: the point itself when it has floor within `within` of y, else the nearest of
     * rings round it out to NEAR_MESH.
     *
     * @param {Object} wm Walk API.
     * @param {number} x X.
     * @param {number} z Z.
     * @param {number} y Height to be near.
     * @param {number} within How far (m) in height.
     * @returns {number[]|null} [x, y, z]
     */
    const meshNear = (wm, x, z, y, within) => {
        for (let r = 0; r <= NEAR_MESH + 1e-9; r += 0.15) {
            const count = r === 0 ? 1 : 12;
            for (let k = 0; k < count; k++) {
                const px = x + r * Math.cos(k * Math.PI / 6);
                const pz = z + r * Math.sin(k * Math.PI / 6);
                const h = insideBounds(bounds, px, pz, MARGIN) ? wm.heightAt(px, pz, y, within) : null;
                if (h !== null) {
                    return [px, h, pz];
                }
            }
        }
        return null;
    };

    /**
     * The unstick rule (keyboard and stick): remember the last position on the walk mesh; when held keys have
     * moved the walker less than HELD_PROGRESS for HELD_FOR seconds while it stands off the walk mesh (an authored
     * point beside it, or squeezed off it), put it back there (or on the nearest walk-mesh floor), with the bump.
     * Walking into a wall on the mesh is not being stuck: nothing happens then.
     *
     * @param {number} step Seconds of this frame.
     * @param {boolean} pressing Whether movement keys or the stick are held.
     */
    const unstick = (step, pressing) => {
        const wm = walkmesh();
        if (!wm || movement !== 'walk') {
            held = null;
            return;
        }
        if (wm.heightAt(position.x, position.z, position.y, WALK_STEP) !== null) {
            lastgood = position.clone();
            held = null;
            return;
        }
        if (!pressing) {
            held = null;
            return;
        }
        if (!held || Math.hypot(position.x - held.x, position.z - held.z) >= HELD_PROGRESS) {
            held = {x: position.x, z: position.z, time: 0};
            return;
        }
        held.time += step;
        if (held.time < HELD_FOR) {
            return;
        }
        held = null;
        const back = lastgood && Math.abs(lastgood.y - position.y) <= LAND_WITHIN ? [lastgood.x, lastgood.y, lastgood.z]
            : meshNear(wm, position.x, position.z, position.y, LAND_WITHIN);
        if (back) {
            bump(back[0] - position.x, back[2] - position.z);
            position.set(back[0], back[1], back[2]);
            showny = position.y;
            apply();
        }
    };

    /**
     * A wanted move (dx, dz) kept out of other people (options.people()), as a wall would: the part that takes the
     * walker nearer to someone within PERSON_APART is taken out, so the rest slides round them, and the move stops on the
     * edge of their space. A move that does not bring the walker nearer is always kept, so someone who stands up or
     * arrives inside another person's space can walk out of it. Flying through walls, and people a body's height above
     * or below (another floor, a flier overhead), are passed.
     *
     * @param {number} dx Wanted move in x.
     * @param {number} dz Wanted move in z.
     * @returns {number[]} [dx, dz] the move to make
     */
    const keepApart = (dx, dz) => {
        if (movement === 'noclip' || typeof options.people !== 'function') {
            return [dx, dz];
        }
        const people = options.people() || [];
        for (let pass = 0; pass < 2; pass++) {
            for (const q of people) {
                if (!Array.isArray(q) || !Number.isFinite(q[0]) || !Number.isFinite(q[2])
                        || (Number.isFinite(q[1]) && Math.abs(q[1] - position.y) >= BODY)) {
                    continue;
                }
                const space = spaceOf(q);
                const rx = position.x - q[0];
                const rz = position.z - q[2];
                const now = Math.hypot(rx, rz);
                const after = Math.hypot(rx + dx, rz + dz);
                // Not nearer, or from their very centre (any way out is as good): the move stays as it is.
                if (after >= space || after >= now || now < 1e-6) {
                    continue;
                }
                const ux = rx / now;
                const uz = rz / now;
                const toward = dx * ux + dz * uz;
                if (toward < 0) {
                    dx -= ux * toward;
                    dz -= uz * toward;
                }
                // From outside their space, end on its edge at most.
                const ex = rx + dx;
                const ez = rz + dz;
                const end = Math.hypot(ex, ez);
                if (now >= space && end < space && end > 1e-9) {
                    dx = ex / end * space - rx;
                    dz = ez / end * space - rz;
                }
            }
        }
        return [dx, dz];
    };

    /**
     * How far (m) the walker keeps from a person of options.people(): their own r, else PERSON_APART.
     *
     * @param {number[]} q [x, y, z, r?]
     * @returns {number}
     */
    const spaceOf = (q) => (Number.isFinite(q[3]) && q[3] > 0 ? q[3] : PERSON_APART);

    /**
     * Whether the walker stands at the edge of the personal space of someone who stands on point (within PERSON_APART
     * of it): as near to that point as they can come.
     *
     * @param {Object} point {x, z}
     * @returns {boolean}
     */
    const besideSomeoneAt = (point) => {
        if (movement === 'noclip' || typeof options.people !== 'function') {
            return false;
        }
        return (options.people() || []).some((q) => Array.isArray(q) && Number.isFinite(q[0]) && Number.isFinite(q[2])
            && !(Number.isFinite(q[1]) && Math.abs(q[1] - position.y) >= BODY)
            && Math.hypot(q[0] - point.x, q[2] - point.z) < spaceOf(q)
            && Math.hypot(q[0] - position.x, q[2] - position.z) <= spaceOf(q) + 0.05);
    };

    /**
     * Move by (wantx, wantz), kept out of other people (keepApart()), stopping a body radius short of obstacles and
     * sliding along them.
     *
     * @param {number} wantx Wanted move in x.
     * @param {number} wantz Wanted move in z.
     * @returns {boolean} Whether the walker moved at all.
     */
    const moveBy = (wantx, wantz) => {
        wanted = [wantx, wantz];
        const [dx, dz] = keepApart(wantx, wantz);
        const length = Math.hypot(dx, dz);
        if (length < 1e-6) {
            return false;
        }
        const ux = dx / length;
        const uz = dz / length;
        const hit = nearestObstacle(ux, uz, length + RADIUS);
        if (!hit) {
            return stepTo(position.x + dx, position.z + dz);
        }
        const allowed = Math.max(0, Math.min(length, hit.distance - RADIUS));
        const moved = stepTo(position.x + ux * allowed, position.z + uz * allowed) && allowed > 1e-4;
        // Slide: the rest of the move without its component into the obstacle.
        const restx = dx - ux * allowed;
        const restz = dz - uz * allowed;
        const into = restx * hit.normal.x + restz * hit.normal.z;
        const slidex = restx - hit.normal.x * into;
        const slidez = restz - hit.normal.z * into;
        const slide = Math.hypot(slidex, slidez);
        if (slide > 1e-4) {
            const blocked = nearestObstacle(slidex / slide, slidez / slide, slide + RADIUS);
            const free = blocked ? Math.max(0, Math.min(slide, blocked.distance - RADIUS)) : slide;
            const slid = stepTo(position.x + slidex / slide * free, position.z + slidez / slide * free) && free > 1e-4;
            return moved || slid;
        }
        return moved;
    };

    // The keys down when the controls were last stopped (setEnabled()).
    let heldkeys = new Set();
    // The step last asked for, before what is in the way (takeWanted()).
    let wanted = null;

    // Start spots: probes of their own, so a search never disturbs the walking rays.
    const probe = new THREE.Raycaster();
    const probeorigin = new THREE.Vector3();
    const probedir = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    const down = new THREE.Vector3(0, -1, 0);
    // Height of the floor the probes stand on (a walk-mesh floor; 0 on the flat floor).
    let probebase = 0;

    /**
     * The nearest hit of one ray against the obstacles (made double-sided by the caller).
     *
     * @param {Object[]} meshes Obstacles.
     * @param {number} x Origin x.
     * @param {number} y Origin height.
     * @param {number} z Origin z.
     * @param {Object} dir Unit THREE.Vector3.
     * @param {number} far How far to look (m).
     * @returns {Object|null} three.js intersection
     */
    const firstHit = (meshes, x, y, z, dir, far) => {
        probeorigin.set(x, y + probebase, z);
        probe.set(probeorigin, dir);
        probe.near = 0;
        probe.far = far;
        return probe.intersectObjects(meshes, false)[0] || null;
    };

    /**
     * Whether a ray hit the back of a single-sided face: it started inside a solid, or outside a room's shell.
     *
     * @param {Object} hit three.js intersection.
     * @param {Object} dir The ray's direction.
     * @param {Map} originals material → its own side (from withDoubleSided).
     * @returns {boolean}
     */
    const isBackHit = (hit, dir, originals) => {
        if (!hit.face) {
            return false;
        }
        const material = Array.isArray(hit.object.material) ? hit.object.material[hit.face.materialIndex] : hit.object.material;
        if (!material || originals.get(material) !== THREE.FrontSide) {
            return false;
        }
        return hit.face.normal.clone().transformDirection(hit.object.matrixWorld).dot(dir) > 0;
    };

    /**
     * Whether a person fits on a floor spot: a floor under it (not a table top or a bed of rock),
     * nothing low overhead, free space around the body, not boxed in and not behind single-sided
     * faces (inside a solid or outside the room's walls).
     *
     * @param {Object[]} meshes Obstacles, double-sided meanwhile.
     * @param {Map} originals material → its own side.
     * @param {number} x Spot x.
     * @param {number} z Spot z.
     * @param {boolean} needfloor Whether a floor must be found under the spot.
     * @param {number} clearance Free space needed around the body (m).
     * @param {boolean} [checkback] Whether to refuse spots that see the back of single-sided faces.
     *     Only for spots nobody chose: some rooms are built of single-sided faces seen from behind
     *     everywhere (a pack room's own start point does), so a walked-to or authored spot skips it.
     * @param {number} [headroom] How high they are (m).
     * @returns {boolean}
     */
    const roomToStand = (meshes, originals, x, z, needfloor, clearance, checkback = true, headroom = HEADROOM) => {
        const below = firstHit(meshes, x, eye, z, down, eye + 1);
        if (below) {
            if (eye - below.distance > FLOORTOP) {
                return false;
            }
        } else if (needfloor) {
            return false;
        }
        const knee = STEPHEIGHTS[0];
        const chest = STEPHEIGHTS[STEPHEIGHTS.length - 1];
        if (firstHit(meshes, x, knee, z, up, headroom - knee)) {
            return false;
        }
        let enclosed = 0;
        let back = 0;
        for (let i = 0; i < 8; i++) {
            const angle = i * Math.PI / 4;
            probedir.set(Math.sin(angle), 0, Math.cos(angle));
            if (firstHit(meshes, x, knee, z, probedir, clearance)) {
                return false;
            }
            const hit = firstHit(meshes, x, chest, z, probedir, FACEREACH);
            if (!hit) {
                continue;
            }
            if (hit.distance < clearance) {
                return false;
            }
            if (hit.distance < ENCLOSED) {
                enclosed++;
            }
            if (isBackHit(hit, probedir, originals)) {
                back++;
            }
        }
        return enclosed < 8 && (!checkback || back < 2);
    };

    /**
     * A view direction from a spot that does not stare at a nearby wall: the given yaw when it is open,
     * otherwise the most open of the eight directions around it (into the room).
     *
     * @param {Object[]} meshes Obstacles, double-sided meanwhile.
     * @param {number} x Spot x.
     * @param {number} z Spot z.
     * @param {number} yawdeg Wanted yaw in degrees.
     * @returns {number} Yaw in degrees.
     */
    const openYaw = (meshes, x, z, yawdeg) => {
        // What cannot be seen (a panel to touch, laid over a window) is nothing to turn away from.
        const standing = meshes.filter((mesh) => ![mesh.material].flat().every(isUnseen));
        const chest = STEPHEIGHTS[STEPHEIGHTS.length - 1];
        const openness = (deg) => {
            const rad = deg * Math.PI / 180;
            // Yaw θ looks toward (−sin θ, 0, −cos θ).
            probedir.set(-Math.sin(rad), 0, -Math.cos(rad));
            const hit = firstHit(standing, x, chest, z, probedir, FACEREACH);
            return hit ? hit.distance : FACEREACH;
        };
        if (openness(yawdeg) >= FACEFREE) {
            return yawdeg;
        }
        let best = yawdeg;
        let bestdistance = -1;
        for (let i = 1; i < 8; i++) {
            const distance = openness(yawdeg + i * 45);
            if (distance > bestdistance + 1e-6) {
                best = yawdeg + i * 45;
                bestdistance = distance;
            }
        }
        return ((best % 360) + 360) % 360;
    };

    /**
     * The nearest spot to a start point where a person fits, inside the bounds, facing into the room.
     *
     * Options: avoid [[x, z]] (other people: keep PERSONAL metres away), from [x, z] (the spot must be
     * in sight of this point at chest height, so a spread never lands behind a wall), maxradius (m).
     * Passes: floor found and clear of others; then without the floor test; then ignoring the others.
     *
     * @param {number[]} pos Start [x, y, z].
     * @param {number} yawdeg Start yaw in degrees.
     * @param {Object} [opts] Options.
     * @returns {Object} {position: [x, y, z], yaw, free (false: nothing fits, the clamped start is returned)}
     */
    const findStart = (pos, yawdeg, opts = {}) => {
        const wm = walkmesh();
        if (wm) {
            return findStartOnWalk(wm, pos, yawdeg, opts);
        }
        const start = clamp(new THREE.Vector3(Number(pos && pos[0]) || 0, 0, Number(pos && pos[2]) || 0));
        const yawin = Number.isFinite(Number(yawdeg)) ? Number(yawdeg) : 0;
        const avoid = Array.isArray(opts.avoid) ? opts.avoid.filter((a) => Array.isArray(a) && a.length >= 2) : [];
        const from = Array.isArray(opts.from) && opts.from.length >= 2 ? opts.from : null;
        const search = {maxradius: opts.maxradius, budget: BUDGET};
        const inside = (x, z) => insideBounds(bounds, x, z, MARGIN);
        const clearOf = (x, z) => avoid.every((a) => Math.hypot(Number(a[0]) - x, Number(a[1]) - z) >= PERSONAL);
        const meshes = obstacles() || [];
        if (!meshes.length) {
            const spot = findSpot(start.x, start.z, (x, z) => inside(x, z) && clearOf(x, z), search);
            const chosen = spot || [start.x, start.z];
            return {position: [chosen[0], 0, chosen[1]], yaw: yawin, free: !!spot};
        }
        return withDoubleSided(meshes, (originals) => {
            const inSight = (x, z) => {
                if (!from) {
                    return true;
                }
                const dx = x - from[0];
                const dz = z - from[1];
                const distance = Math.hypot(dx, dz);
                if (distance < 1e-6) {
                    return true;
                }
                probedir.set(dx / distance, 0, dz / distance);
                return !firstHit(meshes, from[0], STEPHEIGHTS[STEPHEIGHTS.length - 1], from[1], probedir, distance + CLEARANCE);
            };
            // The start point as authored, when a person fits there and nobody else stands on it.
            if (inside(start.x, start.z) && clearOf(start.x, start.z) && inSight(start.x, start.z)
                    && roomToStand(meshes, originals, start.x, start.z, true, CLEARANCE, false)) {
                return {position: [start.x, 0, start.z], yaw: openYaw(meshes, start.x, start.z, yawin), free: true};
            }
            const passes = [{floor: true, others: true}, {floor: false, others: true}];
            if (avoid.length) {
                passes.push({floor: true, others: false});
            }
            for (const pass of passes) {
                const spot = findSpot(start.x, start.z, (x, z) => inside(x, z) && (!pass.others || clearOf(x, z)) &&
                    inSight(x, z) && roomToStand(meshes, originals, x, z, pass.floor, CLEARANCE), search);
                if (spot) {
                    return {position: [spot[0], 0, spot[1]], yaw: openYaw(meshes, spot[0], spot[1], yawin), free: true};
                }
            }
            return {position: [start.x, 0, start.z], yaw: yawin, free: false};
        });
    };

    /**
     * The findStart() rule on a walk mesh: spots on the walk mesh within SAMELEVEL of the start point's height
     * (pos[1]; 0 when missing), their floor heights the probes' base.
     *
     * @param {Object} wm Walk API.
     * @param {number[]} pos Start [x, y, z].
     * @param {number} yawdeg Start yaw in degrees.
     * @param {Object} opts See findStart().
     * @returns {Object} {position: [x, y, z], yaw, free}
     */
    const findStartOnWalk = (wm, pos, yawdeg, opts) => {
        const wanted = Number(pos && pos[1]);
        const level = Number.isFinite(wanted) ? wanted : 0;
        const start = clamp(new THREE.Vector3(Number(pos && pos[0]) || 0, level, Number(pos && pos[2]) || 0));
        const yawin = Number.isFinite(Number(yawdeg)) ? Number(yawdeg) : 0;
        const avoid = Array.isArray(opts.avoid) ? opts.avoid.filter((a) => Array.isArray(a) && a.length >= 2) : [];
        const from = Array.isArray(opts.from) && opts.from.length >= 2 ? opts.from : null;
        const search = {maxradius: opts.maxradius, budget: BUDGET};
        const clearOf = (x, z) => avoid.every((a) => Math.hypot(Number(a[0]) - x, Number(a[1]) - z) >= PERSONAL);
        const floorAt = (x, z) => (insideBounds(bounds, x, z, MARGIN) ? wm.heightAt(x, z, level, SAMELEVEL) : null);
        const under = wm.heightAt(start.x, start.z, level);
        const fallback = {position: [start.x, under === null ? level : under, start.z], yaw: yawin, free: false};
        const meshes = obstacles() || [];
        if (!meshes.length) {
            let found = null;
            const spot = findSpot(start.x, start.z, (x, z) => {
                found = clearOf(x, z) ? floorAt(x, z) : null;
                return found !== null;
            }, search);
            return spot ? {position: [spot[0], found, spot[1]], yaw: yawin, free: true} : fallback;
        }
        return withDoubleSided(meshes, (originals) => {
            const chest = STEPHEIGHTS[STEPHEIGHTS.length - 1];
            const fromy = from ? wm.heightAt(Number(from[0]), Number(from[1]), level) : null;
            const inSight = (x, z, y) => {
                if (!from) {
                    return true;
                }
                const dx = x - from[0];
                const dz = z - from[1];
                const distance = Math.hypot(dx, dz);
                if (distance < 1e-6) {
                    return true;
                }
                probedir.set(dx / distance, 0, dz / distance);
                return !firstHit(meshes, from[0], (fromy === null ? y : fromy) + chest, from[1], probedir, distance + CLEARANCE);
            };
            // The floor height of a spot where a person fits, or null.
            const accept = (x, z, others, checkback) => {
                if (others && !clearOf(x, z)) {
                    return null;
                }
                const y = floorAt(x, z);
                if (y === null || !inSight(x, z, y)) {
                    return null;
                }
                probebase = y;
                try {
                    // The walk mesh is the floor: no floor test against the room's model.
                    return roomToStand(meshes, originals, x, z, false, CLEARANCE, checkback) ? y : null;
                } finally {
                    probebase = 0;
                }
            };
            const facing = (x, z, y) => {
                probebase = y;
                try {
                    return openYaw(meshes, x, z, yawin);
                } finally {
                    probebase = 0;
                }
            };
            const here = accept(start.x, start.z, true, false);
            if (here !== null) {
                return {position: [start.x, here, start.z], yaw: facing(start.x, start.z, here), free: true};
            }
            const passes = avoid.length ? [true, false] : [true];
            for (const others of passes) {
                let found = null;
                const spot = findSpot(start.x, start.z, (x, z) => {
                    found = accept(x, z, others, true);
                    return found !== null;
                }, search);
                if (spot) {
                    return {position: [spot[0], found, spot[1]], yaw: facing(spot[0], spot[1], found), free: true};
                }
            }
            return fallback;
        });
    };

    /**
     * How far a flier may move up (dy > 0) or down before a ceiling or a floor of the room stops them.
     *
     * @param {number} dy Wanted move (m).
     * @returns {number} The allowed move, same sign.
     */
    const verticalFree = (dy) => {
        const meshes = around();
        if (!meshes.length || Math.abs(dy) < 1e-6) {
            return dy;
        }
        return withDoubleSided(meshes, () => {
            if (headheight !== null) {
                // From the head, wherever the visitor holds it.
                const met = firstHit(meshes, position.x, position.y + headheight, position.z, dy > 0 ? up : down,
                    Math.abs(dy) + (dy > 0 ? HEADED.clear : headheight));
                const left = met ? met.distance - (dy > 0 ? HEADED.clear : headheight) : Infinity;
                return Math.sign(dy) * Math.min(Math.abs(dy), Math.max(0, left));
            }
            // Rays from inside the body: up from the waist to above the head, down from the knee to the feet.
            const fromabove = 1.0;
            const fromknee = 0.5;
            const hit = dy > 0
                ? firstHit(meshes, position.x, position.y + fromabove, position.z, up, BODY - fromabove + dy + 0.1)
                : firstHit(meshes, position.x, position.y + fromknee, position.z, down, fromknee - dy);
            if (!hit) {
                return dy;
            }
            const room = dy > 0 ? hit.distance - (BODY - fromabove) - 0.1 : hit.distance - fromknee;
            return Math.sign(dy) * Math.min(Math.abs(dy), Math.max(0, room));
        });
    };

    /**
     * One frame of flight: along the view (pitch included), sideways and up or down.
     *
     * @param {number} step Seconds.
     * @param {number} forward Forward input (−1 to 1).
     * @param {number} right Sideways input (−1 to 1).
     * @param {number} rise Up input (−1 to 1).
     */
    const fly = (step, forward, right, rise) => {
        const length = Math.max(1, Math.hypot(forward, right, rise));
        const speed = throttle.now() * step / length;
        const sin = Math.sin(yaw);
        const cos = Math.cos(yaw);
        const cp = Math.cos(pitch);
        const sp = Math.sin(pitch);
        // The view looks toward (−sin θ·cos φ, sin φ, −cos θ·cos φ); right is (cos θ, 0, −sin θ).
        const dx = (-sin * cp * forward + cos * right) * speed;
        const dy = (sp * forward + rise) * speed;
        const dz = (-cos * cp * forward - sin * right) * speed;
        flyBy(dx, dy, dz);
        clamp(position);
        keepOut();
    };

    /**
     * A flier's step: through everything, or stopped by walls, floors and roofs and along them.
     *
     * @param {number} dx Wanted move in x.
     * @param {number} dy Wanted move in y.
     * @param {number} dz Wanted move in z.
     */
    const flyBy = (dx, dy, dz) => {
        if (movement === 'noclip') {
            position.x += dx;
            position.y += dy;
            position.z += dz;
        } else {
            moveBy(dx, dz);
            position.y += verticalFree(dy);
        }
    };

    // The head of a flier in a headset, which goes where the visitor carries it, through a wall too: where it is (head), where it
    // was last out of everything (good: the way back), whether something is between those two (lost), whether it began within
    // something (within), and how they came to fly.
    const newAir = (was) => ({was: was, head: null, good: null, seen: null, lost: false, within: false});
    let air = newAir('walk');

    /**
     * Whether a head is within something: its far side is met every way. One who comes from flying through walls may be deep in
     * it; anybody else takes off within reach of its sides, or it is a room whose walls are seen from behind.
     *
     * @param {Object} head THREE.Vector3
     * @returns {boolean}
     */
    const isInside = (head) => {
        const meshes = around();
        const most = air.was === 'noclip' ? Infinity : HEADED.thick;
        return !!meshes.length && withDoubleSided(meshes, () => {
            const met = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0]].map((way) => {
                const dir = new THREE.Vector3(...way);
                const hit = firstHit(meshes, head.x, head.y, head.z, dir, Infinity);
                return hit && hit.face && hit.face.normal.clone().transformDirection(hit.object.matrixWorld).dot(dir) > 1e-6
                    ? hit.distance : null;
            });
            return !met.includes(null) && Math.min(met[0] + met[1], met[2] + met[3]) <= 2 * most;
        });
    };

    /**
     * Whether something is between two places of a head.
     *
     * @param {Object} from THREE.Vector3
     * @param {Object} to THREE.Vector3
     * @returns {boolean}
     */
    const isCut = (from, to) => {
        const way = to.clone().sub(from);
        const far = way.length();
        const meshes = around();
        return far > 1e-6 && !!meshes.length
            && withDoubleSided(meshes, () => !!firstHit(meshes, from.x, from.y, from.z, way.normalize(), far));
    };

    /**
     * Follow the head of a flier in a headset, who also moves it by themselves.
     *
     * @param {Object} head THREE.Vector3
     */
    const followHead = (head) => {
        if (!air.head || air.head.distanceTo(head) > HEADED.jump) {
            // They have just taken off, or have been put here.
            air = Object.assign(newAir(air.was), {good: head.clone(), seen: head.clone(), within: !air.head && isInside(head)});
        }
        air.head = head.clone();
        if (!air.within && air.seen.distanceTo(head) > HEADED.step) {
            air.seen = head.clone();
            air.lost = isCut(air.good, head);
            air.good = air.lost ? air.good : head.clone();
        }
    };

    /**
     * Keep the flier's middle out of the room's keep-out spheres, with the soft bump walls give.
     */
    const keepOut = () => {
        if (!keepout.length) {
            return;
        }
        const out = pushOutOfSpheres([position.x, position.y + KEEPOUT_BODY, position.z], keepout);
        if (out.pushed) {
            position.set(out.point[0], out.point[1] - KEEPOUT_BODY, out.point[2]);
            bump(-out.away[0], -out.away[2]);
        }
    };

    /**
     * End flight: settle onto the walkable surface below (the walk mesh, else y = 0 inside the bounds)
     * at the nearest spot a person fits; when there is none, the start point (onHome).
     */
    const land = () => {
        if (flyonly) {
            return;
        }
        const wm = walkmesh();
        let level = 0;
        if (wm) {
            const below = wm.heightBelow(position.x, position.z, position.y);
            level = below === null ? position.y : below;
        }
        const yawdeg = yaw * 180 / Math.PI;
        const spot = findStart([position.x, level, position.z], yawdeg, {maxradius: 3});
        if (!spot.free && typeof options.onHome === 'function') {
            options.onHome(true);
            return;
        }
        settle = {from: position.clone(), to: new THREE.Vector3(spot.position[0], spot.position[1], spot.position[2]), time: 0};
    };

    /**
     * Change the movement state (a state the activity does not allow becomes 'walk').
     *
     * @param {string} mode 'walk', 'fly' or 'noclip'.
     * @param {boolean} [landing] Whether leaving flight settles onto the floor (false: the caller places the walker).
     * @returns {string} the state now
     */
    const setMovement = (mode, landing = true) => {
        let next = allowed.includes(mode) && walk && (mode === 'walk' || flight.allowed) ? mode : 'walk';
        if (flyonly) {
            next = 'fly';
        }
        if (next === movement) {
            return movement;
        }
        const was = movement;
        movement = next;
        air = newAir(was);
        route = null;
        turning = null;
        if (next !== 'walk') {
            queued = null;
        }
        flyrise = 0;
        settle = null;
        keys.forEach((code) => {
            if (RISES[code]) {
                keys.delete(code);
            }
        });
        if (next === 'walk' && was !== 'walk' && landing && enabled) {
            land();
        }
        tell();
        return movement;
    };

    /** Tell options.onMovement the state and the pace. */
    const tell = () => {
        if (typeof options.onMovement === 'function') {
            options.onMovement(movement, getPace());
        }
    };

    /**
     * The pace: the flight while flying ('fly' or 'noclip'), else 'run' or 'walk'.
     *
     * @returns {string}
     */
    const groundPace = () => (run ? 'run' : 'walk');
    const getPace = () => (movement === 'walk' ? groundPace() : movement);

    /**
     * Whether the activity allows a pace here: walk always; run when allowed; a flight when allowed, in this room too, and
     * walking is on (not a 360° photo).
     *
     * @param {string} pace
     * @returns {boolean}
     */
    const paceAllowed = (pace) => (flyonly ? pace === 'fly' : pace === 'walk' || (pace === 'run' && runallowed)
        || ((pace === 'fly' || pace === 'noclip') && allowed.includes(pace) && flight.allowed && walk));

    /**
     * The nearest pace the activity allows: the pace itself, else the other flight, else running, else walking.
     *
     * @param {string} pace 'walk', 'run', 'fly' or 'noclip' (anything else: walk).
     * @returns {string}
     */
    const nearestPace = (pace) => (flyonly ? 'fly' : (NEAREST[pace] || NEAREST.walk).find(paceAllowed) || 'walk');

    /**
     * Take a pace, or the nearest one the activity allows (a flight from walking or the other flight; on foot, landing
     * first when flying).
     *
     * @param {string} pace 'walk', 'run', 'fly' or 'noclip'.
     * @returns {string} the pace now
     */
    const setPace = (pace) => {
        if (!PACES.includes(pace)) {
            return getPace();
        }
        const next = nearestPace(pace);
        if (next === 'fly' || next === 'noclip') {
            setMovement(next);
            return getPace();
        }
        const changed = run !== (next === 'run');
        run = next === 'run';
        if (movement !== 'walk') {
            setMovement('walk');
        } else if (changed) {
            tell();
        }
        return getPace();
    };

    /**
     * The visitor chooses a pace (a key, the HUD button): options.onPaceChosen(pace) is told first, so a landing that
     * finds no floor and goes back to the start point already knows the new choice. A pace the activity does not allow
     * changes nothing and is not told.
     *
     * @param {string} pace 'walk', 'run', 'fly' or 'noclip'.
     * @returns {string} the pace now
     */
    const choosePace = (pace) => {
        if (!paceAllowed(pace)) {
            return getPace();
        }
        if (typeof options.onPaceChosen === 'function') {
            options.onPaceChosen(pace);
        }
        return setPace(pace);
    };

    /**
     * The pace after this one in the HUD button's round: walk, run, fly, noclip, the ones allowed only.
     *
     * @returns {string}
     */
    const nextPace = () => {
        const list = PACES.filter(paceAllowed);
        return list[(list.indexOf(getPace()) + 1) % list.length] || 'walk';
    };

    /**
     * Where F (and a headset's B or Y) goes next: from the ground the first flight allowed, from a flight the next one
     * allowed, after the last back on foot ('walk' stands for landing; the pace on foot is kept).
     *
     * @returns {string} 'fly', 'noclip' or 'walk'
     */
    const nextFlight = () => {
        if (flyonly) {
            return 'fly';
        }
        const flights = ['fly', 'noclip'].filter(paceAllowed);
        return flights[flights.indexOf(movement) + 1] || 'walk';
    };

    /**
     * The next allowed state in G's cycle.
     *
     * @returns {string}
     */
    const nextMovement = () => {
        if (flyonly) {
            return 'fly';
        }
        const list = MOVEMENTS.filter((m) => allowed.includes(m) && (m === 'walk' || flight.allowed));
        const at = list.indexOf(movement);
        return list[(at + 1) % list.length] || 'walk';
    };

    /**
     * Ease the eye's floor height toward the walker's floor (the flat floor: always 0).
     *
     * @param {number} step Seconds.
     */
    const followFloor = (step) => {
        if (movement !== 'walk' || settle) {
            // A flier's eye follows at once.
            showny = position.y;
            return;
        }
        if (!walkmesh()) {
            showny = 0;
            return;
        }
        showny += (position.y - showny) * (1 - Math.exp(-step / FLOORSMOOTH));
        // Smooth on stairs both ways, but never more than FLOORLAG behind the floor: the eye stays
        // between floor + 1.5 and floor + 1.7 while climbing or going down.
        showny = Math.min(position.y + FLOORLAG, Math.max(position.y - FLOORLAG, showny));
        if (Math.abs(position.y - showny) < 1e-3) {
            showny = position.y;
        }
    };

    /**
     * The turn, forward and sideways input of the keys held down.
     *
     * @returns {Object} {turn, forward, right}
     */
    const readKeys = () => {
        const input = {turn: 0, forward: 0, right: 0};
        keys.forEach((code) => {
            if (TURNS[code]) {
                input.turn += TURNS[code];
            } else if (MOVES[code]) {
                input.forward += MOVES[code][0];
                input.right += MOVES[code][1];
            }
        });
        return input;
    };

    /**
     * Turn by the turn keys (while looking by moving the device, the keys shift its offset).
     *
     * @param {number} turn Turn input.
     * @param {number} step Seconds of this frame.
     */
    const turnBy = (turn, step) => {
        if (motion.on && motion.offset !== null) {
            motion.offset += Math.sign(turn) * TURN * step;
        } else {
            yaw += Math.sign(turn) * TURN * step;
        }
    };

    /**
     * Look where the device points while "look by moving your phone" is on.
     */
    const followDevice = () => {
        if (!motion.on || !motion.sample) {
            return;
        }
        const look = deviceLook();
        if (motion.offset === null) {
            // Carry on from where the view is now.
            motion.offset = yaw - look.yaw;
        }
        yaw = look.yaw + motion.offset;
        pitch = locky ? 0 : Math.max(-pitchlimit, Math.min(pitchlimit, look.pitch));
    };

    /**
     * No walking (a 360° photo): the forward and back keys tilt the view instead.
     *
     * @param {number} forward Forward input.
     * @param {number} step Seconds of this frame.
     */
    const tiltByKeys = (forward, step) => {
        if (!locky && !motion.on && forward !== 0) {
            pitch = Math.max(-pitchlimit, Math.min(pitchlimit, pitch + Math.sign(forward) * TILT * step));
        }
    };

    /**
     * Page Up and Page Down tilt the view wherever one is. It stays as it was put, for a view that moves by itself is bad for
     * the stomach; on its way back it stops level, until the key is pressed anew.
     *
     * @param {number} step Seconds of this frame.
     */
    const tiltByPage = (step) => {
        const way = (keys.has('PageUp') ? 1 : 0) - (keys.has('PageDown') ? 1 : 0);
        if (way === 0 || levelled === way) {
            return;
        }
        const before = pitch;
        tiltByKeys(way, step);
        if (before * way < 0 && pitch * way >= 0) {
            pitch = 0;
            levelled = way;
        }
    };

    /**
     * Settling after flight: no input until the walker stands.
     *
     * @param {number} step Seconds of this frame.
     */
    const settleStep = (step) => {
        settle.time += step;
        const f = Math.min(1, settle.time / SETTLE_TIME);
        position.lerpVectors(settle.from, settle.to, f * f * (3 - 2 * f));
        if (f >= 1) {
            position.copy(settle.to);
            settle = null;
        }
        showny = position.y;
    };

    /**
     * Flying: move where the view looks, and up or down with the rise keys and buttons.
     *
     * @param {number} step Seconds of this frame.
     * @param {number} forward Forward input.
     * @param {number} right Sideways input.
     */
    const flyStep = (step, forward, right) => {
        let rise = flyrise;
        keys.forEach((code) => {
            if (RISES[code]) {
                rise += RISES[code];
            }
        });
        const moving = forward !== 0 || right !== 0 || rise !== 0;
        throttle.step(step, moving, topSpeed(flight, shift));
        if (moving) {
            fly(step, forward, right, Math.max(-1, Math.min(1, rise)));
        }
    };

    /**
     * A bump: the view gives back a little against the way the walker pushed, and a soft thud plays.
     *
     * @param {number} dirx Unit direction of the blocked move, x.
     * @param {number} dirz Unit direction of the blocked move, z.
     */
    const bump = (dirx, dirz) => {
        const time = typeof performance !== 'undefined' ? performance.now() : Date.now();
        if (time - lastbump < BUMP_GAP) {
            return;
        }
        lastbump = time;
        if (!reducedMotion()) {
            nudge = {x: -dirx, z: -dirz, time: 0};
        }
        playThud();
    };

    /**
     * After a move: bump when it made little of its way (a wall, the room's edge, the end of the walk
     * mesh), once per push.
     *
     * @param {number} fromx Position x before the move.
     * @param {number} fromz Position z before the move.
     * @param {number} wantx Wanted move x.
     * @param {number} wantz Wanted move z.
     * @returns {boolean} whether the move was blocked
     */
    const checkBump = (fromx, fromz, wantx, wantz) => {
        const want = Math.hypot(wantx, wantz);
        if (want < 1e-5) {
            return false;
        }
        const made = Math.hypot(position.x - fromx, position.z - fromz);
        const blocked = made < want * BUMP_SHARE;
        if (blocked && !pushing) {
            bump(wantx / want, wantz / want);
        }
        pushing = blocked;
        return blocked;
    };

    /**
     * Follow a route of points: [x, y, z] arrays or THREE.Vector3s, the first one the walker's own spot.
     *
     * @param {Array} points The route (at least one point after the start, or one point: the goal).
     * @param {Object|null} face THREE.Vector3 to turn towards at the end, or null.
     */
    const followRoute = (points, face) => {
        const list = points.map((p) => (Array.isArray(p) ? new THREE.Vector3(p[0], p[1], p[2]) : p.clone()));
        if (list.length > 1 && Math.hypot(list[0].x - position.x, list[0].z - position.z) < 0.05) {
            list.shift();
        }
        if (!list.length) {
            return;
        }
        // The length left after each point, and the whole route's length from where the walker stands.
        const after = new Array(list.length).fill(0);
        for (let i = list.length - 2; i >= 0; i--) {
            after[i] = after[i + 1] + Math.hypot(list[i + 1].x - list[i].x, list[i + 1].z - list[i].z);
        }
        const length = after[0] + Math.hypot(list[0].x - position.x, list[0].z - position.z);
        routeid++;
        route = {
            points: list,
            after: after,
            index: 0,
            length: length,
            speed: ROUTE_SPEED + (ROUTE_FAST - ROUTE_SPEED) * Math.min(1, length / ROUTE_LONG),
            time: 0,
            face: face || null,
            id: routeid,
            start: position.clone(),
        };
        turning = null;
        landface = null;
        pushing = false;
    };

    /**
     * Where to look to have a point in the middle.
     *
     * @param {Object} point THREE.Vector3 (tilt: also looked at up or down, so all of an exhibit is in view).
     * @returns {Object|null} {delta: the turn there, tilt: the pitch, or null to keep it}; null when standing at it
     */
    const lookTo = (point) => {
        const dx = point.x - position.x;
        const dz = point.z - position.z;
        if (Math.hypot(dx, dz) < 0.05) {
            return null;
        }
        // Yaw θ looks toward (−sin θ, 0, −cos θ).
        const delta = Math.atan2(-dx, -dz) - yaw;
        return {delta: Math.atan2(Math.sin(delta), Math.cos(delta)), tilt: point.tilt && !locky
            ? Math.max(-pitchlimit, Math.min(pitchlimit, Math.atan2(point.y - (position.y + eye), Math.hypot(dx, dz)))) : null};
    };

    /**
     * Start the turn towards a point (at once under prefers-reduced-motion).
     *
     * @param {Object} point THREE.Vector3.
     */
    const faceTowards = (point) => {
        const look = lookTo(point);
        if (!look) {
            return;
        }
        const {delta, tilt} = look;
        if (reducedMotion()) {
            yaw += delta;
            pitch = tilt === null ? pitch : tilt;
            return;
        }
        turning = {from: yaw, to: yaw + delta, time: 0, pfrom: pitch, pto: tilt};
    };

    /**
     * The end of a route: face what the walker was taken to.
     */
    const endRoute = () => {
        const face = route ? route.face : null;
        route = null;
        if (face) {
            faceTowards(face);
        }
    };

    /**
     * Plan the route again from where the walker stands (a route stopped by a corner), at most ROUTE_REPLANS times.
     *
     * @returns {boolean} whether a new route goes on
     */
    const replanRoute = () => {
        const tries = (route.replans || 0) + 1;
        if (tries > ROUTE_REPLANS) {
            return false;
        }
        const goal = route.points[route.points.length - 1];
        const face = route.face;
        const path = nav.findPath([position.x, position.y, position.z], [goal.x, goal.y, goal.z]);
        if (!path || path.points.length < 2) {
            return false;
        }
        followRoute(path.points, face);
        route.replans = tries;
        return true;
    };

    /**
     * Walking along the route; a walk that an obstacle stops (no progress) ends there with a bump.
     *
     * @param {number} step Seconds of this frame.
     */
    const walkRoute = (step) => {
        route.time += step;
        let last = route.index === route.points.length - 1;
        let point = route.points[route.index];
        let distance = Math.hypot(point.x - position.x, point.z - position.z);
        while (!last && distance <= ROUTE_CORNER) {
            route.index++;
            last = route.index === route.points.length - 1;
            point = route.points[route.index];
            distance = Math.hypot(point.x - position.x, point.z - position.z);
        }
        // The end of the walk is someone's place (two following one leader, a spot taken since): as near as their space
        // allows is there. Otherwise the walker would slide round them on the edge of it for ever.
        if (last && besideSomeoneAt(point)) {
            if (!route.face) {
                route.face = point;
            }
            endRoute();
            return;
        }
        const remaining = distance + route.after[route.index];
        const ease = Math.min(1, 0.35 + route.time / ROUTE_RAMP) * Math.min(1, 0.3 + remaining / ROUTE_SLOW);
        const move = route.speed * (shift || run ? 2 : 1) * ease * step;
        const reach = Math.min(distance, move);
        if (distance <= 0) {
            endRoute();
            return;
        }
        const fromx = position.x;
        const fromz = position.z;
        const wantx = (point.x - position.x) / distance * reach;
        const wantz = (point.z - position.z) / distance * reach;
        const moved = moveBy(wantx, wantz);
        clamp(position);
        if (!moved) {
            // Blocked short of a waypoint: wait a moment (someone in the way on the stairs moves on), then plan
            // again from here (a corner the path passes too closely), twice at most, before giving up with a bump.
            route.stuck = (route.stuck || 0) + step;
            if (route.stuck < ROUTE_WAIT) {
                return;
            }
            route.stuck = 0;
            if (replanRoute()) {
                return;
            }
            checkBump(fromx, fromz, wantx, wantz);
            // It cannot get there: it ends facing where it was going.
            if (!route.face) {
                route.face = route.points[route.points.length - 1];
            }
            endRoute();
            return;
        }
        route.stuck = 0;
        if (last && distance <= Math.max(0.05, move)) {
            endRoute();
            return;
        }
        faceAlong(step);
    };

    /**
     * During a route walk, turn the view to face along the path (a little ahead, so bends are smooth) and level
     * it, eased; not once the visitor has looked round themselves, and not under prefers-reduced-motion (one
     * quick step instead of a sweep).
     *
     * @param {number} step Seconds of this frame.
     */
    const faceAlong = (step) => {
        if (!route || route.userlook || motion.on) {
            return;
        }
        const k = reducedMotion() ? 1 : 1 - Math.exp(-step / FACE_EASE);
        // A step or two to stand better before an exhibit: it is looked at all the way.
        if (route.face && route.face.tilt && route.length < STEP_ASIDE) {
            const look = lookTo(route.face);
            if (look) {
                turning = null;
                yaw += look.delta * k;
                pitch += look.tilt === null ? 0 : (look.tilt - pitch) * k;
            }
            return;
        }
        // The point PATH_AHEAD metres further along the path from here.
        let left = PATH_AHEAD;
        let from = {x: position.x, z: position.z};
        let target = null;
        for (let i = route.index; i < route.points.length; i++) {
            const p = route.points[i];
            const d = Math.hypot(p.x - from.x, p.z - from.z);
            if (d >= left || i === route.points.length - 1) {
                const f = d > 1e-6 ? Math.min(1, left / d) : 0;
                target = {x: from.x + (p.x - from.x) * f, z: from.z + (p.z - from.z) * f};
                break;
            }
            left -= d;
            from = p;
        }
        if (!target || Math.hypot(target.x - position.x, target.z - position.z) < 0.05) {
            return;
        }
        // Yaw θ looks toward (−sin θ, 0, −cos θ).
        const want = Math.atan2(-(target.x - position.x), -(target.z - position.z));
        let delta = want - yaw;
        delta = Math.atan2(Math.sin(delta), Math.cos(delta));
        turning = null;
        yaw += delta * k;
        pitch += (0 - pitch) * k;
    };

    /**
     * Move the walker for one frame: settling, flying, walking by the keys or the stick, or
     * walking a route.
     *
     * @param {number} step Seconds of this frame.
     * @param {number} forward Forward input (keys and stick).
     * @param {number} right Sideways input (keys and stick).
     */
    const moveWalker = (step, forward, right) => {
        if (settle) {
            settleStep(step);
            if (!settle && queued) {
                // Landed: now walk where the walker was asked to go.
                const wanted = queued;
                queued = null;
                startWalk(wanted.goal, wanted.opts);
            }
            return;
        }
        if (movement !== 'walk') {
            const fromx = position.x;
            const fromz = position.z;
            flyStep(step, forward, right);
            if (movement === 'fly' && (forward !== 0 || right !== 0)) {
                const speed = throttle.now() * step;
                const sin = Math.sin(yaw);
                const cos = Math.cos(yaw);
                const length = Math.max(1, Math.hypot(forward, right));
                checkBump(fromx, fromz, (-sin * Math.cos(pitch) * forward + cos * right) * speed / length,
                    (-cos * Math.cos(pitch) * forward - sin * right) * speed / length);
            } else {
                pushing = false;
            }
            return;
        }
        if (forward !== 0 || right !== 0) {
            const boost = run ? RUNBOOST : 2;
            const speed = WALK * (run ? RUN : 1) * (shift ? boost : 1);
            const sin = Math.sin(yaw);
            const cos = Math.cos(yaw);
            const length = Math.max(1, Math.hypot(forward, right));
            const f = forward / length;
            const r = right / length;
            const fromx = position.x;
            const fromz = position.z;
            // Yaw θ looks toward (−sin θ, 0, −cos θ); right is (cos θ, 0, −sin θ).
            const wantx = (-sin * f + cos * r) * speed * step;
            const wantz = (-cos * f - sin * r) * speed * step;
            moveBy(wantx, wantz);
            clamp(position);
            checkBump(fromx, fromz, wantx, wantz);
            unstick(step, true);
        } else if (route) {
            walkRoute(step);
            unstick(step, false);
        } else {
            pushing = false;
            unstick(step, false);
        }
    };

    /**
     * The walkable floor under a point nearest to a height: the walk mesh's, else y = 0 (null: none there).
     *
     * @param {number} x X.
     * @param {number} z Z.
     * @param {number} nearY Height to be nearest to.
     * @returns {number|null}
     */
    const floorUnder = (x, z, nearY) => {
        const wm = walkmesh();
        if (!wm) {
            return 0;
        }
        return wm.heightAt(x, z, Number.isFinite(nearY) ? nearY : position.y);
    };

    /**
     * Walk to a floor point: along a path round the furniture when the navigation grid finds one,
     * else straight (when the walk mesh joins the two along the straight line, or on the flat floor),
     * else, as the last resort, jump there (onJump fades first).
     *
     * Options: face (THREE.Vector3 to turn towards on arrival), box ({minx, maxx, minz, maxz}: a zone to
     * end inside when the goal itself is blocked), nojump (no jump: report false instead).
     *
     * @param {Object} goal THREE.Vector3 on the floor (on the walk mesh when there is one).
     * @param {Object} [opts] Options.
     * @returns {boolean} whether a walk (or a jump) started
     */
    const startWalk = (goal, opts = {}) => {
        turning = null;
        const path = nav.findPath([position.x, position.y, position.z], [goal.x, goal.y, goal.z], {box: opts.box || null});
        if (path && path.points.length >= 2) {
            followRoute(path.points, opts.face || null);
            return true;
        }
        const wm = walkmesh();
        if (!wm) {
            followRoute([clamp(goal.clone())], opts.face || null);
            return true;
        }
        if (straightWalk(wm, goal)) {
            followRoute([goal], opts.face || null);
            return true;
        }
        if (opts.nojump) {
            return false;
        }
        route = null;
        landface = opts.face && opts.face.tilt ? opts.face : null;
        if (typeof options.onJump === 'function') {
            // A jump to a station lands facing it (yaw θ looks toward (−sin θ, 0, −cos θ)).
            let facing = null;
            if (opts.face && Math.hypot(opts.face.x - goal.x, opts.face.z - goal.z) > 0.05) {
                facing = Math.atan2(-(opts.face.x - goal.x), -(opts.face.z - goal.z)) * 180 / Math.PI;
            }
            options.onJump([goal.x, goal.y, goal.z], facing);
        } else {
            position.copy(goal);
            showny = goal.y;
            apply();
        }
        return true;
    };

    /**
     * Walk to a floor point as a click on the floor there would (also what a station approach and
     * "take me there" use).
     *
     * @param {number} x X.
     * @param {number} z Z.
     * @param {Object} [opts] {y (the floor height to look for, default: the walker's), face, box, nojump}
     * @returns {boolean} whether a walk (or a jump) started
     */
    const walkToPoint = (x, z, opts = {}) => {
        if (!walk || !enabled || !insideBounds(bounds, x, z, MARGIN)) {
            return false;
        }
        const wm = walkmesh();
        const near = Number.isFinite(opts.y) ? opts.y : position.y;
        const y = wm ? wm.heightAt(x, z, near) : 0;
        if (y === null) {
            return false;
        }
        const goal = new THREE.Vector3(x, y, z);
        if (movement !== 'walk') {
            if (opts.land) {
                // Land first (a short settle), then walk.
                queued = {goal: goal, opts: opts};
                setMovement('walk', true);
                if (settle) {
                    return true;
                }
                queued = null;
            } else {
                setMovement('walk', false);
            }
        }
        return startWalk(goal, opts);
    };

    // Line of sight from a viewing spot to what it looks at.
    const sightorigin = new THREE.Vector3();
    const sightdir = new THREE.Vector3();
    const sightray = new THREE.Raycaster();

    /**
     * Whether an object is one of the given ones or inside one of them.
     *
     * @param {Object} object THREE.Object3D.
     * @param {Object[]} roots THREE.Object3D list.
     * @returns {boolean}
     */
    const isWithin = (object, roots) => {
        for (let o = object; o; o = o.parent) {
            if (roots.includes(o)) {
                return true;
            }
        }
        return false;
    };

    /**
     * Whether nothing stands between an eye point and a point looked at: no obstacle (made
     * double-sided by the caller) other than the looked-at thing itself.
     *
     * @param {Object[]} meshes Obstacles.
     * @param {number[]} from Eye point [x, y, z].
     * @param {Object} to THREE.Vector3 looked at.
     * @param {Object[]} exclude What is looked at (its meshes never hide it).
     * @returns {boolean}
     */
    const seesPoint = (meshes, from, to, exclude) => {
        sightorigin.set(from[0], from[1], from[2]);
        sightdir.subVectors(to, sightorigin);
        const distance = sightdir.length();
        if (distance < 1e-3) {
            return true;
        }
        sightdir.divideScalar(distance);
        sightray.set(sightorigin, sightdir);
        sightray.near = 0;
        sightray.far = Math.max(0, distance - VIEW_SLACK);
        const hits = sightray.intersectObjects(meshes, false);
        return !hits.some((hit) => hit.object.visible !== false && !isWithin(hit.object, exclude));
    };

    /**
     * The floor one stands on before something that hangs where no floor is under it (a marker on a wall, over a rack): the
     * nearest round it, of the height that fits best to where its floor was thought to be.
     *
     * @param {number[]} ground [x, y, z] under it.
     * @param {number} near The height its floor was thought to have: a guess from its own.
     * @param {number[]|null} front The way it faces, [x, z].
     * @returns {number|null} null: none of its storey round it
     */
    const floorBefore = (ground, near, front) => {
        const ways = (front ? [front] : []).concat(Array.from({length: 8},
            (none, i) => [Math.sin(i * Math.PI / 4), Math.cos(i * Math.PI / 4)]));
        for (const far of [0.5, 1, VIEW_MIN]) {
            const heights = ways.map((way) => floorUnder(Number(ground[0]) + way[0] * far, Number(ground[2]) + way[1] * far, near))
                .filter((height) => height !== null && Math.abs(height - near) < STOREY)
                .sort((a, b) => Math.abs(a - near) - Math.abs(b - near));
            if (heights.length) {
                return heights[0];
            }
        }
        return null;
    };

    /**
     * A view's front direction [x, z], or null.
     *
     * @param {Object} view The view.
     * @returns {number[]|null}
     */
    const viewFront = (view) => (Array.isArray(view.front) && view.front.length >= 2
        && Number.isFinite(Number(view.front[0])) && Number.isFinite(Number(view.front[1]))
        ? [Number(view.front[0]), Number(view.front[1])] : null);

    /**
     * The best distance to see a view from: a thing to be seen whole (span: its lowest and highest point, its half
     * depth) by a walker whose view stays level (up and down locked) needs to be far enough back that all of it fits.
     *
     * @param {Object} view The view.
     * @param {number} floory The level's height.
     * @param {number} ideal The distance asked for.
     * @returns {number}
     */
    const viewIdeal = (view, floory, ideal) => {
        const span = Array.isArray(view.span) && view.span.length >= 3 ? view.span.map(Number) : null;
        if (!view.tilt || !locky || !span || !span.every(Number.isFinite)) {
            return ideal;
        }
        const eyey = floory + eye;
        return Math.max(ideal, Math.max(eyey - span[0], span[1] - eyey) / Math.tan(LEVEL_HALF) + span[2]);
    };

    /**
     * Read a view (see walkToView) into the numbers the planning works with, or null.
     *
     * @param {Object} view The view.
     * @returns {Object|null} {look: THREE.Vector3, floor (the level's height), front, strict, exclude}
     */
    const readView = (view) => {
        if (!view || !Array.isArray(view.look) || view.look.length < 3) {
            return null;
        }
        const look = new THREE.Vector3(Number(view.look[0]), Number(view.look[1]), Number(view.look[2]));
        if (![look.x, look.y, look.z].every(Number.isFinite)) {
            return null;
        }
        const near = Number.isFinite(Number(view.floor)) ? Number(view.floor) : look.y - 1.3;
        const ground = Array.isArray(view.ground) && view.ground.length >= 3 ? view.ground : [look.x, near, look.z];
        const front = viewFront(view);
        let floory = floorUnder(Number(ground[0]), Number(ground[2]), near);
        if (floory === null || Math.abs(floory - near) >= STOREY) {
            // None under it, or another storey's (a hole in its own, over furniture): the floor round it, where there is one.
            const before = floorBefore(ground, near, front);
            floory = [before, floory, near].find((height) => height !== null);
        }
        // How far away it is seen well (an exhibit asks for more, to see all of it): VIEW_IDEAL, VIEW_MIN, VIEW_MAX.
        const far = (value, fallback) => (Number(value) > 0 ? Number(value) : fallback);
        const ideal = viewIdeal(view, floory, far(view.ideal, VIEW_IDEAL));
        const min = Math.min(far(view.min, VIEW_MIN), ideal);
        const max = Math.max(far(view.max, VIEW_MAX), ideal);
        // An exhibit is looked at up or down at the end, not only turned to.
        look.tilt = !!view.tilt;
        return {look: look, floor: floory, front: front, strict: !!view.strict && !!front,
            exclude: Array.isArray(view.exclude) ? view.exclude : [], ideal: ideal, min: min, max: max};
    };

    /**
     * Viewing spots found without the navigation grid: round the thing at the viewing distances, the
     * front first, where a person fits on the thing's level.
     *
     * @param {Object} v readView().
     * @param {number[]|null} prefer Unit [dx, dz] towards the walker.
     * @returns {number[][]} [[x, y, z]]
     */
    const ringSpots = (v, prefer) => {
        const wm = walkmesh();
        const meshes = obstacles() || [];
        const base = v.front || prefer || [0, 1];
        const start = Math.atan2(base[0], base[1]);
        const turns = [0];
        const widest = v.strict ? 60 : 180;
        for (let a = 15; a <= widest; a += 15) {
            turns.push(a, -a);
        }
        const spots = [];
        const fits = (x, y, z) => {
            if (!meshes.length) {
                return true;
            }
            return withDoubleSided(meshes, (originals) => {
                probebase = y;
                try {
                    return roomToStand(meshes, originals, x, z, false, STANDCLEARANCE, false);
                } finally {
                    probebase = 0;
                }
            });
        };
        turns.forEach((turn) => {
            const angle = start + turn * Math.PI / 180;
            [v.ideal, v.min, (v.min + v.max) / 2, v.max].forEach((r) => {
                if (spots.length >= VIEW_SIGHTS * 2) {
                    return;
                }
                const x = v.look.x + Math.sin(angle) * r;
                const z = v.look.z + Math.cos(angle) * r;
                if (!insideBounds(bounds, x, z, MARGIN)) {
                    return;
                }
                const y = wm ? wm.heightAt(x, z, v.floor, SAMELEVEL) : 0;
                if (y === null || !fits(x, y, z)) {
                    return;
                }
                spots.push([x, y, z]);
            });
        });
        return spots;
    };

    /**
     * Where to stand to look at something: VIEW_IDEAL metres in front of it on its level, else the
     * best free spot VIEW_MIN to VIEW_MAX metres away with a clear line of sight, reached along a path
     * round the furniture when the grid finds one (up and down stairs).
     *
     * @param {Object} v readView().
     * @returns {Object} {goal: THREE.Vector3, path: {points, length}|null}
     */
    // eslint-disable-next-line complexity
    const planView = (v) => {
        const dx = position.x - v.look.x;
        const dz = position.z - v.look.z;
        const length = Math.hypot(dx, dz);
        const prefer = length > 1e-3 ? [dx / length, dz / length] : null;
        let spots = nav.viewSpots([v.look.x, v.floor, v.look.z], {front: v.front, strict: v.strict, prefer: prefer,
            min: v.min, max: v.max, ideal: v.ideal});
        const gridded = Array.isArray(spots);
        if (!gridded || !spots.length) {
            spots = ringSpots(v, prefer);
        }
        const meshes = obstacles() || [];
        const seen = [];
        if (meshes.length) {
            withDoubleSided(meshes, () => {
                for (let i = 0; i < spots.length && seen.length < VIEW_SIGHTS; i++) {
                    const s = spots[i];
                    // From the eyes, and no higher than the thing itself when it stands low.
                    const eyey = s[1] + Math.max(0.8, Math.min(eye, v.look.y - s[1] + 0.3));
                    if (seesPoint(meshes, [s[0], eyey, s[2]], v.look, v.exclude)) {
                        seen.push(s);
                    }
                }
            });
        } else {
            seen.push(...spots.slice(0, VIEW_SIGHTS));
        }
        if (!seen.length && spots.length) {
            // Nothing in clear sight: the best spot all the same, still at a viewing distance.
            seen.push(spots[0]);
        }
        if (!seen.length) {
            // Nowhere found: straight in front (or on the walker's side) at the ideal distance.
            const way = v.front || prefer || [0, 1];
            const goal = clamp(new THREE.Vector3(v.look.x + way[0] * v.ideal, v.floor, v.look.z + way[1] * v.ideal));
            const wm = walkmesh();
            const y = wm ? wm.heightAt(goal.x, goal.z, v.floor) : 0;
            goal.y = y === null ? v.floor : y;
            return {goal: goal, path: null};
        }
        if (movement === 'walk') {
            for (let i = 0; i < seen.length && i < VIEW_TRIES; i++) {
                const s = seen[i];
                const path = nav.findPath([position.x, position.y, position.z], s, {});
                if (path && path.points.length >= 2) {
                    const end = path.points[path.points.length - 1];
                    if (Math.hypot(end[0] - s[0], end[2] - s[2]) <= 0.3 && Math.abs(end[1] - s[1]) < 0.5) {
                        return {goal: new THREE.Vector3(s[0], s[1], s[2]), path: path};
                    }
                }
                if (!gridded) {
                    break;
                }
            }
        }
        return {goal: new THREE.Vector3(seen[0][0], seen[0][1], seen[0][2]), path: null};
    };

    /**
     * Whether the walker already looks at something from a viewing distance: on its level, VIEW_NEAR to
     * VIEW_RANGE metres from it on the floor plane.
     *
     * @param {Object} v readView().
     * @returns {boolean}
     */
    const inViewOf = (v) => {
        const d = Math.hypot(position.x - v.look.x, position.z - v.look.z);
        return d >= VIEW_NEAR && d <= Math.max(VIEW_RANGE, v.max + VIEW_RANGE - VIEW_MAX) && Math.abs(position.y - v.floor) < 0.6;
    };

    /**
     * Walk to a viewing spot of something (see walkToView).
     *
     * @param {Object} view The view.
     * @param {Object} [opts] {land, nojump}
     * @returns {boolean} whether a walk (or a jump, or a turn on the spot) started
     */
    const walkToViewOf = (view, opts = {}) => {
        const v = readView(view);
        if (!v || !walk || !enabled) {
            return false;
        }
        if (movement === 'walk' && inViewOf(v)) {
            // Already there: only turn to it.
            route = null;
            faceTowards(v.look);
            return true;
        }
        const plan = planView(v);
        const goal = plan.goal;
        if (!insideBounds(bounds, goal.x, goal.z, MARGIN)) {
            clamp(goal);
        }
        const walkopts = {face: v.look, land: !!opts.land, nojump: !!opts.nojump, y: goal.y};
        if (movement !== 'walk') {
            return walkToPoint(goal.x, goal.z, walkopts);
        }
        turning = null;
        if (plan.path) {
            followRoute(plan.path.points, v.look);
            return true;
        }
        return startWalk(goal, walkopts);
    };

    /**
     * Advance a ride: along the path by arc length, eased in and out (slow, fast, slow), the facing kept.
     * At the end the walker stands on the floor at the last point.
     *
     * @param {number} step Seconds.
     */
    /**
     * Stop sitting (if seated) and tell the seat's owner why.
     *
     * @param {string} reason 'move' (wants to walk), 'teleport' or 'ride'.
     */
    const leaveSeat = (reason) => {
        if (!seated) {
            return;
        }
        const leave = seated.onLeave;
        if (reason !== 'move') {
            seated = null;
        }
        if (typeof leave === 'function') {
            leave(reason);
        }
    };

    const stepRide = (step) => {
        ride.time += step;
        const f = Math.min(1, ride.time / ride.duration);
        // A ride through an exhibit's inside goes at one speed (linear); a slide eases in and out.
        const eased = ride.linear ? f : f * f * f * (f * (f * 6 - 15) + 10);
        let along = eased * ride.total;
        let i = 0;
        while (i < ride.lengths.length - 1 && along > ride.lengths[i]) {
            along -= ride.lengths[i];
            i++;
        }
        const a = ride.points[i];
        const b = ride.points[i + 1];
        const t = ride.lengths[i] > 0 ? Math.min(1, along / ride.lengths[i]) : 1;
        position.set(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t);
        showny = position.y;
        if (f >= 1) {
            const done = ride.done;
            const last = ride.points[ride.points.length - 1];
            const land = ride.land;
            ride = null;
            // Stand on the floor there (the walk mesh under the end point), free to walk at once; a ride into
            // a seat ends where it was asked to.
            const wm = land ? walkmesh() : null;
            const y = wm ? wm.heightAt(last[0], last[2], last[1], WALK_STEP) : null;
            position.set(last[0], y === null ? last[1] : y, last[2]);
            showny = position.y;
            if (typeof done === 'function') {
                done();
            }
        }
    };

    /**
     * Whether a carry's opts.body is one to hold on: {centre: [x, y, z], turn: [x, y, z, w], lock}.
     *
     * @param {*} held The opts.body.
     * @returns {boolean}
     */
    const heldBody = (held) => !!held && Array.isArray(held.centre) && held.centre.length === 3
        && Array.isArray(held.turn) && held.turn.length === 4 && held.turn.every((c) => Number.isFinite(Number(c)));

    /**
     * A held body's turn now (a unit quaternion).
     *
     * @param {Object} held The opts.body.
     * @returns {THREE.Quaternion}
     */
    const bodyTurn = (held) => new THREE.Quaternion(...held.turn.map(Number)).normalize();

    /**
     * A held body's centre now.
     *
     * @param {Object} held The opts.body.
     * @returns {THREE.Vector3}
     */
    const bodyCentre = (held) => new THREE.Vector3(...held.centre.map((c) => Number(c) || 0));

    /**
     * The held view now: the held frame, the view in it, then the visitor's own turn (yaw round the view's up, then
     * pitch).
     */
    const bodyView = () => {
        carriedTurn = body.frame.clone().multiply(body.look)
            .multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ')));
    };

    /**
     * Carry to a place (carry() without a hold on a body): see carry().
     *
     * @param {number[]|null} at The eyes' place, or null to hand back.
     * @param {number[]|null} look A point to look at, or null.
     * @param {number[]|null} up The view's up, or null.
     * @param {Object|null} opts {orbit} or null.
     */
    const carryTo = (at, look, up, opts) => {
        const anchor = opts && Array.isArray(opts.orbit) ? opts.orbit.map((c) => Number(c) || 0) : null;
        if (!at) {
            orbit = null;
            if (carried) {
                carried = false;
                carriedTurn = null;
                if (setMovement('fly') === 'walk') {
                    land();
                }
            }
            return;
        }
        if (anchor && orbit && carried) {
            orbit.anchor = anchor;
            carriedTurn = null;
            placeOrbit();
            apply();
            return;
        }
        orbit = null;
        carried = true;
        route = null;
        turning = null;
        ride = null;
        position.set(Number(at[0]) || 0, (Number(at[1]) || 0) - eye, Number(at[2]) || 0);
        showny = position.y;
        if (look) {
            const dx = look[0] - at[0];
            const dy = look[1] - at[1];
            const dz = look[2] - at[2];
            const flat = Math.hypot(dx, dz);
            if (flat > 1e-6 || Math.abs(dy) > 1e-6) {
                yaw = flat > 1e-6 ? Math.atan2(-dx, -dz) : yaw;
                pitch = locky ? 0 : Math.max(-pitchlimit, Math.min(pitchlimit, Math.atan2(dy, flat)));
            }
        }
        carriedTurn = null;
        if (look && up) {
            const m = new THREE.Matrix4().lookAt(new THREE.Vector3(at[0], at[1], at[2]),
                new THREE.Vector3(look[0], look[1], look[2]), new THREE.Vector3(up[0], up[1], up[2]).normalize());
            carriedTurn = new THREE.Quaternion().setFromRotationMatrix(m);
        }
        if (anchor) {
            // Start riding round the anchor from here, facing as asked.
            const d = Math.hypot(at[0] - anchor[0], at[1] - anchor[1], at[2] - anchor[2]);
            orbit = {anchor: anchor, distance: Math.max(ORBIT_NEAR, Math.min(ORBIT_FAR, d))};
            carriedTurn = null;
        }
        apply();
    };

    /**
     * Stop holding on a body (if held): facing where the held view faces, upright again.
     */
    const letGo = () => {
        if (body && carriedTurn) {
            const ahead = new THREE.Vector3(0, 0, -1).applyQuaternion(carriedTurn);
            yaw = Math.atan2(-ahead.x, -ahead.z);
            const rise = Math.asin(Math.max(-1, Math.min(1, ahead.y)));
            pitch = locky ? 0 : Math.max(-pitchlimit, Math.min(pitchlimit, rise));
        }
        body = null;
    };

    /**
     * Start holding on a body: the eyes where they are on it, the view as it is now; the visitor turns it from here.
     *
     * @param {Object} held The opts.body.
     * @param {number[]} at The eyes' place now.
     */
    const startHold = (held, at) => {
        const turn = bodyTurn(held);
        const view = carriedTurn ? carriedTurn.clone()
            : new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'));
        const frame = held.lock === 1 ? turn : new THREE.Quaternion();
        const onBody = new THREE.Vector3(at[0], at[1], at[2]).sub(bodyCentre(held)).applyQuaternion(turn.clone().invert());
        body = {eyes: onBody, lock: held.lock === 1 ? 1 : 0, look: frame.clone().invert().multiply(view), frame: frame};
        yaw = 0;
        pitch = 0;
        carriedTurn = view;
    };

    /**
     * Hold on a body this frame: the eyes go with it; the view stays held to the room's sky or to the body. A change of
     * lock keeps what is in the middle of the view: the view now starts again in the new frame.
     *
     * @param {Object} held The opts.body.
     */
    const holdOnBody = (held) => {
        const turn = bodyTurn(held);
        const lock = held.lock === 1 ? 1 : 0;
        const frame = lock === 1 ? turn : new THREE.Quaternion();
        if (lock !== body.lock) {
            bodyView();
            body.look = frame.clone().invert().multiply(carriedTurn);
            body.lock = lock;
            yaw = 0;
            pitch = 0;
        }
        body.frame = frame;
        const eyes = body.eyes.clone().applyQuaternion(turn).add(bodyCentre(held));
        position.set(eyes.x, eyes.y - eye, eyes.z);
        showny = position.y;
        bodyView();
    };

    /**
     * Take the eyes further to where one bends or leans.
     *
     * @param {number} dt Seconds.
     */
    const bend = (dt) => {
        const {now, goal} = stance;
        const left = goal.map((v, i) => v - now[i]);
        const far = Math.hypot(...left);
        if (far > 0) {
            const share = stance.atonce ? 1 : Math.min(1, dt / BEND_TIME * Math.max(BEND_LEAST, Math.hypot(...stance.way)) / far);
            stance.now = now.map((v, i) => v + left[i] * share);
        }
    };

    const apply = () => {
        // The bump: a short give-back, out and in again.
        let ox = 0;
        let oz = 0;
        if (nudge) {
            const f = Math.sin(Math.PI * Math.min(1, nudge.time / BUMP_TIME)) * BUMP_DEPTH;
            ox = nudge.x * f;
            oz = nudge.z * f;
        }
        if (rig) {
            rig.position.set(position.x + ox, showny, position.z + oz);
            rig.rotation.set(0, carriedTurn ? 0 : yaw, 0);
            const [x, low, z] = stance.now;
            const [cos, sin] = [Math.cos(rig.rotation.y), Math.sin(rig.rotation.y)];
            camera.position.set(x * cos - z * sin, eye - low, x * sin + z * cos);
            camera.rotation.set(pitch, 0, 0, 'YXZ');
            if (carriedTurn) {
                camera.quaternion.copy(carriedTurn);
            }
            rig.updateMatrixWorld(true);
        } else {
            camera.position.set(position.x + ox + stance.now[0], showny + eye - stance.now[1], position.z + oz + stance.now[2]);
            camera.rotation.set(pitch, yaw, 0, 'YXZ');
            if (carriedTurn) {
                camera.quaternion.copy(carriedTurn);
            }
            camera.updateMatrixWorld(true);
        }
    };

    const ndc = (clientx, clienty) => {
        const rect = canvas.getBoundingClientRect();
        return {
            x: ((clientx - rect.left) / Math.max(1, rect.width)) * 2 - 1,
            y: -((clienty - rect.top) / Math.max(1, rect.height)) * 2 + 1,
        };
    };

    /**
     * Whether the walker can walk straight to a floor point along the walk mesh: no step on the way
     * higher than WALK_STEP and no gap, up and down stairs and ramps included. Walls and furniture are
     * left to the walk itself, which stops at them as on the flat floor. It may end under or over the
     * point, where that is on another storey: a jump there could lead past a closed door.
     *
     * @param {Object} wm Walk API.
     * @param {Object} goal THREE.Vector3 on the walk mesh.
     * @returns {boolean}
     */
    const straightWalk = (wm, goal) => {
        const dx = goal.x - position.x;
        const dz = goal.z - position.z;
        const distance = Math.hypot(dx, dz);
        if (distance < 1e-3) {
            return true;
        }
        let y = position.y;
        const steps = Math.ceil(distance / PATHSTEP);
        for (let i = 1; i <= steps; i++) {
            const f = i / steps;
            y = wm.heightAt(position.x + dx * f, position.z + dz * f, y, WALK_STEP);
            if (y === null) {
                return false;
            }
        }
        return true;
    };

    /**
     * A click or tap on the walk mesh: walk there (on any level) along a path round the furniture, or
     * straight when the walk mesh joins the two along the straight line, else, as the last resort, jump
     * there (onJump fades first).
     *
     * @param {Object} wm Walk API.
     */
    const walkToWalkMesh = (wm) => {
        const goal = walkMeshPoint(wm);
        if (goal) {
            walkToClicked(goal);
        }
    };

    /**
     * The walk-mesh point the raycaster's ray reaches, if a click there would walk to it: not behind a wall or a piece
     * of furniture, within the room's bounds.
     *
     * @param {Object} wm The walk mesh.
     * @returns {Object|null} THREE.Vector3, or null
     */
    const walkMeshPoint = (wm) => {
        const hit = wm.raycast(raycaster.ray, 60);
        if (!hit) {
            return null;
        }
        // A wall or a piece of furniture in front of the floor point hides it: nothing to walk to.
        const meshes = seen();
        if (meshes.length) {
            const blocker = withDoubleSided(meshes, () => {
                probe.set(raycaster.ray.origin, raycaster.ray.direction);
                probe.near = 0;
                probe.far = hit.distance;
                return probe.intersectObjects(meshes, false)[0] || null;
            });
            if (blocker && blocker.distance < hit.distance - CLICKSLACK) {
                return null;
            }
        }
        const goal = hit.point;
        return insideBounds(bounds, goal.x, goal.z, MARGIN) ? goal.clone() : null;
    };

    /**
     * Whether a click could walk now: walking is on, the visitor walks (not flying, not carried by an exhibit's follow
     * view) and a floor or a staircase a click would walk to is in the lower half of the view.
     *
     * @returns {boolean}
     */
    const floorInView = () => {
        if (!walk || movement !== 'walk' || carried || ride) {
            return false;
        }
        camera.updateMatrixWorld(true);
        const wm = walkmesh();
        const eyes = camera.getWorldPosition(new THREE.Vector3());
        const hit = new THREE.Vector3();
        return FLOOR_LOOKS.some(([x, y]) => {
            raycaster.setFromCamera(new THREE.Vector2(x, y), camera);
            if (stairUnderRay()) {
                return true;
            }
            if (wm) {
                return walkMeshPoint(wm) !== null;
            }
            return !!raycaster.ray.intersectPlane(floor, hit) && hit.distanceTo(eyes) < 60;
        });
    };

    /**
     * Walk to a clicked floor point; one right at a station (options.retarget gives its view) goes to
     * the station's viewing spot instead, so nobody ends with the nose against it.
     *
     * @param {Object} goal THREE.Vector3 on the floor.
     */
    const walkToClicked = (goal) => {
        const view = typeof options.retarget === 'function' ? options.retarget([goal.x, goal.y, goal.z]) : null;
        if (view && walkToViewOf(view, {})) {
            return;
        }
        startWalk(goal);
    };

    /**
     * The room's staircases (stairs.js): declared by the room, else found in its walk mesh; made once per walk mesh.
     *
     * @returns {Object[]}
     */
    const stairsNow = () => {
        const wm = walkmesh();
        const declared = typeof options.stairs === 'function' ? options.stairs() : null;
        if (!stairscache || stairscache.wm !== wm || stairscache.declared !== declared) {
            stairscache = {wm: wm, declared: declared,
                list: roomStairs(declared, wm && typeof wm.corners === 'function' ? wm.corners() : null), slopes: new Map()};
        }
        return stairscache.list;
    };

    /**
     * The first thing drawn that a ray meets, from either side.
     *
     * @param {Object[]} meshes
     * @param {Object} from THREE.Vector3
     * @param {Object} way THREE.Vector3 of length 1
     * @param {number} far Metres
     * @returns {Object|null} three.js's hit
     */
    const nearestHit = (meshes, from, way, far) => (meshes.length ? withDoubleSided(meshes, () => {
        probe.set(from, way);
        probe.near = 0;
        probe.far = far;
        return probe.intersectObjects(meshes, false)[0] || null;
    }) : null);

    /**
     * How far from level what is drawn at a place of the floor lies.
     *
     * @param {number} x
     * @param {number} y
     * @param {number} z
     * @returns {number|null} Degrees; null: nothing is drawn there.
     */
    const tiltAt = (x, y, z) => {
        const hit = nearestHit(seen(), new THREE.Vector3(x, y + 1, z), down, 2);
        if (!hit || !hit.face) {
            return null;
        }
        const placed = hit.object.matrixWorld.clone();
        if (hit.object.isInstancedMesh) {
            const own = new THREE.Matrix4();
            hit.object.getMatrixAt(hit.instanceId, own);
            placed.multiply(own);
        }
        const normal = hit.face.normal.clone().applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(placed));
        return THREE.MathUtils.radToDeg(Math.acos(Math.min(1, Math.abs(normal.y))));
    };

    /**
     * How high what is drawn as the floor lies near a height: a stair's tread, over the slope one walks on.
     *
     * @param {number} x
     * @param {number} z
     * @param {number} y
     * @returns {number|null} null: nothing is drawn there
     */
    const treadAt = (x, z, y) => {
        const hit = nearestHit(seen(), new THREE.Vector3(x, y + TREAD, z), down, 2 * TREAD);
        return hit ? hit.point.y : null;
    };

    /**
     * The staircase at a point, or null: also on a plain slope that only the walk mesh takes for one (asked once for each).
     *
     * @param {number[]} point [x, y, z]
     * @param {string[]} [names] Names of the node hit and its ancestors.
     * @returns {Object|null}
     */
    const stairHere = (point, names = []) => {
        const stair = stairAt(stairsNow(), point, names);
        const {declared, slopes} = stairscache;
        if (!stair || (Array.isArray(declared) && declared.length)) {
            return stair;
        }
        if (!slopes.has(stair)) {
            slopes.set(stair, isSlope(stair, tiltAt));
        }
        return slopes.get(stair) ? null : stair;
    };

    /**
     * What the ray under the pointer meets first: the room's geometry or the walk mesh; and the staircase it is on.
     *
     * @returns {Object|null} {stair, point: [x, y, z]} or null
     */
    const stairUnderRay = () => {
        const stairs = stairsNow();
        if (!stairs.length) {
            return null;
        }
        let best = null;
        const hit = nearestHit(seen(), raycaster.ray.origin, raycaster.ray.direction, 60);
        if (hit) {
            const names = [];
            for (let o = hit.object; o; o = o.parent) {
                if (o.name) {
                    names.push(o.name);
                }
            }
            best = {distance: hit.distance, point: hit.point, names: names};
        }
        const wm = walkmesh();
        const floorhit = wm ? wm.raycast(raycaster.ray, 60) : null;
        if (floorhit && (!best || floorhit.distance < best.distance)) {
            best = {distance: floorhit.distance, point: floorhit.point, names: []};
        }
        if (!best) {
            return null;
        }
        const point = [best.point.x, best.point.y, best.point.z];
        const stair = stairHere(point, best.names);
        return stair ? {stair: stair, point: point} : null;
    };

    /**
     * The way a landing leads from a point: of 16 headings, the one with the longest run of walkable floor at its
     * level (up to 4 m), straight on (the stairs' own direction) when it is as good as the best. Further round than to the
     * side, so back to the stairs, only where something stands close ahead: on a short deck there is the view to look at,
     * and a step of floor beside one is no way.
     *
     * @param {Object} at THREE.Vector3 on the landing.
     * @param {number[]} onward [dx, dz] the stairs' direction there.
     * @returns {number[]} [dx, dz] unit
     */
    const openWay = (at, onward) => {
        const wm = walkmesh();
        const run = (dx, dz) => {
            if (!wm) {
                return 4;
            }
            let d = 0;
            while (d < 4 && wm.heightAt(at.x + dx * (d + 0.25), at.z + dz * (d + 0.25), at.y, 0.3) !== null) {
                d += 0.25;
            }
            return d;
        };
        const length = Math.hypot(onward[0], onward[1]) || 1;
        let best = [onward[0] / length, onward[1] / length];
        let bestrun = run(best[0], best[1]);
        const [aheadx, aheadz] = best;
        const blind = !!nearestHit(seen().filter((one) => !isDecal(one)), new THREE.Vector3(at.x, at.y + eye, at.z),
            new THREE.Vector3(aheadx, 0, aheadz), BLIND);
        for (let h = 0; h < 16; h++) {
            const a = h * Math.PI / 8;
            if (!blind && Math.sin(a) * aheadx + Math.cos(a) * aheadz < -0.01) {
                continue;
            }
            const d = run(Math.sin(a), Math.cos(a));
            if (d > bestrun + (blind ? 0.5 : CLEARLY)) {
                best = [Math.sin(a), Math.cos(a)];
                bestrun = d;
            }
        }
        return best;
    };

    /**
     * Walk all the way up or down a staircase clicked at a point (owner, 2026-11-28).
     *
     * @param {Object} stair The staircase.
     * @param {number[]} point Where it was clicked.
     * @returns {string} 'up' or 'down'
     */
    const walkStairs = (stair, point) => {
        const target = stairTarget(stair, [position.x, position.y, position.z], point);
        const goal = new THREE.Vector3(target.goal[0], target.goal[1], target.goal[2]);
        const onward = [target.face[0] - target.goal[0], target.face[2] - target.goal[2]];
        const face = openWay(goal, onward);
        startWalk(goal, {face: new THREE.Vector3(goal.x + face[0], goal.y, goal.z + face[1]), nojump: true});
        if (typeof options.onStairHover === 'function') {
            options.onStairHover(null);
        }
        if (typeof options.onStairs === 'function') {
            options.onStairs(target.dir);
        }
        return target.dir;
    };

    /**
     * Over a staircase the pointer says where a click would go (options.onStairHover(dir or null, x, y)), at most
     * every HOVER_EVERY ms.
     *
     * @param {PointerEvent} e The move.
     */
    const hoverStairs = (e) => {
        if (typeof options.onStairHover !== 'function' || !walk || movement !== 'walk' || Date.now() - hoverat < HOVER_EVERY) {
            return;
        }
        hoverat = Date.now();
        const p = ndc(e.clientX, e.clientY);
        camera.updateMatrixWorld(true);
        raycaster.setFromCamera(new THREE.Vector2(p.x, p.y), camera);
        const onstairs = stairUnderRay();
        options.onStairHover(onstairs ? stairTarget(onstairs.stair, [position.x, position.y, position.z],
            onstairs.point).dir : null, e.clientX, e.clientY);
    };

    /**
     * A click on the canvas at a point (normalised device coordinates): what it is on acts (options.onClick), else the
     * walker walks there (a floor, a staircase).
     *
     * @param {Object} point {x, y} in -1..1.
     */
    const clickAt = (point) => {
        route = null;
        queued = null;
        turning = null;
        const handled = options.onClick ? options.onClick(point) : false;
        if (!handled && mounted && typeof mounted.onFloor === 'function' && mounted.onFloor()) {
            mounted = null;
        }
        if (!handled && walk && movement === 'walk' && !mounted) {
            walkToFloor(point);
        }
    };

    const walkToFloor = (point) => {
        camera.updateMatrixWorld(true);
        raycaster.setFromCamera(new THREE.Vector2(point.x, point.y), camera);
        // A click anywhere on a staircase takes the walker all the way up or down it.
        const onstairs = stairUnderRay();
        if (onstairs) {
            walkStairs(onstairs.stair, onstairs.point);
            return;
        }
        const wm = walkmesh();
        if (wm) {
            walkToWalkMesh(wm);
            return;
        }
        const hit = new THREE.Vector3();
        if (raycaster.ray.intersectPlane(floor, hit)) {
            if (hit.distanceTo(camera.getWorldPosition(new THREE.Vector3())) < 60) {
                walkToClicked(clamp(hit));
            }
        }
    };

    /**
     * The pace keys: G goes round the movement states, R runs (or lands and runs), F flies (or lands).
     *
     * @param {KeyboardEvent} e
     * @returns {boolean} whether the key was one of them
     */
    const paceKey = (e) => {
        if (!walk) {
            return false;
        }
        if (e.repeat) {
            // Held down: one change per press (each is remembered as a preference, a call to the server).
            if (e.code === 'KeyG') {
                e.preventDefault();
                return true;
            }
            return false;
        }
        if (e.code === 'KeyG') {
            const next = nextMovement();
            if (typeof options.onPaceChosen === 'function') {
                options.onPaceChosen(next === 'walk' ? groundPace() : next);
            }
            setMovement(next);
        } else if (e.code === 'KeyR') {
            choosePace(getPace() === 'run' ? 'walk' : 'run');
        } else if (e.code === 'KeyF') {
            const next = nextFlight();
            // On the ground with no flight allowed, F does nothing.
            if (next !== 'walk' || movement !== 'walk') {
                choosePace(next === 'walk' ? groundPace() : next);
            }
        } else {
            return false;
        }
        e.preventDefault();
        return true;
    };

    /**
     * The zoom keys, while seated or without walking: + (or =) zooms in, - zooms out, 0 goes back to the widest view.
     *
     * @param {KeyboardEvent} e
     * @returns {boolean} whether the key was one of them
     */
    const zoomKey = (e) => {
        const factor = ZOOM_KEYS[e.code];
        if (factor === undefined || !options.onZoom || (walk && !seated)) {
            return false;
        }
        e.preventDefault();
        options.onZoom(factor);
        return true;
    };

    // Keyboard (only while the canvas has focus).
    // Whether a key is down since before the controls were last stopped: only pressed anew it counts.
    const stillHeld = (e) => {
        if (!e.repeat) {
            heldkeys.delete(e.code);
        }
        return heldkeys.has(e.code);
    };
    listen(canvas, 'keydown', (e) => { // eslint-disable-line complexity
        if (!enabled || e.altKey || e.ctrlKey || e.metaKey) {
            return;
        }
        shift = e.shiftKey;
        if (!QUIET_KEYS.includes(e.code) && !e.repeat) {
            // Any key but a modifier ends a click-to-walk (and the turn at its end).
            route = null;
            queued = null;
            turning = null;
        }
        if (stillHeld(e)) {
            e.preventDefault();
        } else if (MOVES[e.code] || TURNS[e.code] || (RISES[e.code] && movement !== 'walk')) {
            keys.add(e.code);
            e.preventDefault();
        } else if (LOOKS[e.code] && !(typeof options.pageKeys === 'function' && options.pageKeys())) {
            if (!e.repeat) {
                levelled = 0;
            }
            keys.add(e.code);
            e.preventDefault();
        } else if (paceKey(e) || (typeof options.onKey === 'function' && options.onKey(e)) || zoomKey(e)) {
            return;
        } else if (e.code === 'Home') {
            e.preventDefault();
            if (typeof options.onHome === 'function') {
                options.onHome();
            }
        } else if (e.key === 'Enter') {
            e.preventDefault();
            if (options.onActivate) {
                options.onActivate(e.shiftKey);
            }
        }
    });
    listen(window, 'keyup', (e) => {
        shift = e.shiftKey;
        keys.delete(e.code);
        heldkeys.delete(e.code);
    });
    listen(canvas, 'blur', () => {
        keys.clear();
        shift = false;
    });

    /**
     * Put the walker (or a flier, in a fly-only room) at a floor position (see teleport()).
     *
     * @param {number[]} pos [x, y, z]
     */
    const landAt = (pos) => {
        const wm = walkmesh();
        if (wm) {
            const wanted = Number(pos[1]);
            const level = pos[1] !== null && Number.isFinite(wanted) ? wanted : 0;
            position.set(Number(pos[0]) || 0, level, Number(pos[2]) || 0);
            clamp(position);
            // Walk-mesh floor near the level asked for (not a gallery 2.8 m above an off-mesh ground point),
            // else close by on that level, else (an authored point well off the mesh) the floor there.
            const near = meshNear(wm, position.x, position.z, level, LAND_WITHIN);
            if (near) {
                position.set(near[0], near[1], near[2]);
            } else {
                const y = wm.heightAt(position.x, position.z, level);
                position.y = y === null ? level : y;
            }
            lastgood = null;
            held = null;
        } else {
            // A fly-only room has no floor: the point is where the flier hangs.
            position.set(Number(pos[0]) || 0, flyonly ? Number(pos[1]) || 0 : 0, Number(pos[2]) || 0);
            clamp(position);
            keepOut();
        }
        showny = position.y;
    };

    /**
     * A finger touches the canvas: it is counted, and the second one starts a pinch.
     *
     * @param {PointerEvent} e
     * @returns {boolean} whether a pinch started
     */
    const touchDown = (e) => {
        if (options.onTouch) {
            options.onTouch();
        }
        touches.set(e.pointerId, {x: e.clientX, y: e.clientY});
        if (walk || touches.size !== 2) {
            return false;
        }
        // Two fingers: a pinch zooms; it is no drag and no tap (a slide by the first finger ends).
        const [a, b] = Array.from(touches.values());
        pinch = {distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y))};
        endSlide();
        drag = null;
        return true;
    };

    // What a tap opens under the finger is not pressed by the same tap.
    oneTap(canvas, listen);

    // Pointer on the canvas: drag to look, click or tap to act or walk.
    listen(canvas, 'pointerdown', (e) => {
        if (!enabled) {
            return;
        }
        if (e.pointerType === 'touch' && touchDown(e)) {
            return;
        }
        // While something is carried, a right-button or Shift drag turns it (options.holding, options.onDragTurn).
        const holding = typeof options.holding === 'function' && options.holding();
        const spin = holding && e.pointerType === 'mouse' && (e.button === 2 || (e.button === 0 && e.shiftKey));
        if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse' && !spin) {
            return;
        }
        if (drag || pinch) {
            return;
        }
        // A press on a thing a drag would slide (options.canSlide): once it moves further than a click, it slides.
        const slide = !spin && typeof options.canSlide === 'function' && options.canSlide(ndc(e.clientX, e.clientY))
            ? 'maybe' : null;
        drag = {id: e.pointerId, x: e.clientX, y: e.clientY, lastx: e.clientX, lasty: e.clientY, moved: 0, spin: spin,
            slide: slide};
        try {
            canvas.setPointerCapture(e.pointerId);
        } catch (err) {
            // Capture is optional.
        }
        canvas.focus({preventScroll: true});
    });
    /**
     * One move of a two-finger pinch: fingers apart (a longer distance) zoom in, a narrower view, or nearer on an orbit.
     */
    const pinchMove = () => {
        if (touches.size < 2 || !enabled) {
            return;
        }
        const [a, b] = Array.from(touches.values());
        const distance = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
        if (!orbitZoom(pinch.distance / distance) && options.onZoom) {
            options.onZoom(pinch.distance / distance);
        }
        pinch.distance = distance;
    };
    /**
     * A move of a drag that began on a thing to slide.
     *
     * @param {PointerEvent} e
     * @returns {boolean} whether the drag slides, or may yet (it is no look then)
     */
    const slideMove = (e) => {
        if (drag.slide === 'maybe' && drag.moved >= CLICK) {
            // The press was on a thing to slide: it slides from here (taken by the point pressed), the view stays.
            const began = typeof options.onSlideStart === 'function' && options.onSlideStart(ndc(drag.x, drag.y));
            drag.slide = began ? 'on' : null;
            if (began) {
                turning = null;
                if (canvas.classList) {
                    canvas.classList.add('vrroom-sliding');
                }
            }
        }
        if (drag.slide === 'on') {
            if (typeof options.onSlide === 'function') {
                options.onSlide(ndc(e.clientX, e.clientY));
            }
            return true;
        }
        // Not yet a drag: neither a slide nor a look.
        return drag.slide === 'maybe';
    };
    /**
     * A move of a drag that looks round.
     *
     * @param {number} dx Pixels since the last move.
     * @param {number} dy
     */
    const lookMove = (dx, dy) => {
        turning = null;
        if (route) {
            // The visitor looks round during a walk: their look wins until the walk ends.
            route.userlook = true;
        }
        const turn = (invertx ? -dx : dx) * LOOK;
        if (motion.on && motion.offset !== null) {
            // The device sets the view; dragging turns it on top of that.
            motion.offset -= turn;
        } else {
            yaw -= turn;
        }
        if (!locky && !motion.on) {
            pitch = Math.max(-pitchlimit, Math.min(pitchlimit, pitch - (inverty ? -dy : dy) * LOOK));
        }
    };
    // Told at each teleport (options.onTeleport), or nothing.
    const tellTeleport = typeof options.onTeleport === 'function' ? options.onTeleport : () => null;
    listen(canvas, 'pointermove', (e) => {
        if (touches.has(e.pointerId)) {
            touches.set(e.pointerId, {x: e.clientX, y: e.clientY});
        }
        if (pinch) {
            pinchMove();
            return;
        }
        if (!drag && e.pointerType !== 'touch') {
            hoverStairs(e);
        }
        if (!drag || e.pointerId !== drag.id) {
            return;
        }
        const dx = e.clientX - drag.lastx;
        const dy = e.clientY - drag.lasty;
        drag.lastx = e.clientX;
        drag.lasty = e.clientY;
        drag.moved = Math.max(drag.moved, Math.hypot(e.clientX - drag.x, e.clientY - drag.y));
        if (drag.spin) {
            // Turning what is carried, not the view.
            if (typeof options.onDragTurn === 'function') {
                options.onDragTurn(dx, dy);
            }
            return;
        }
        if (slideMove(e)) {
            return;
        }
        if (drag.moved >= CLICK) {
            lookMove(dx, dy);
        }
    });
    /**
     * A slide by the drag (if any) ends: what was slid is let go of (options.onSlideEnd).
     */
    const endSlide = () => {
        if (drag && drag.slide === 'on') {
            drag.slide = null;
            if (canvas.classList) {
                canvas.classList.remove('vrroom-sliding');
            }
            if (typeof options.onSlideEnd === 'function') {
                options.onSlideEnd();
            }
        }
    };
    const endDrag = (e, cancelled) => {
        touches.delete(e.pointerId);
        if (pinch && touches.size < 2) {
            pinch = null;
        }
        if (!drag || e.pointerId !== drag.id) {
            return;
        }
        const click = !cancelled && drag.moved < CLICK && !drag.spin && drag.slide !== 'on';
        endSlide();
        drag = null;
        if (!click) {
            return;
        }
        if (ride) {
            // Mid-slide: clicks wait until the walker is down.
            return;
        }
        // A new click ends the walk on its way; a walk it asks for replaces it (Shift-click runs).
        if (e.shiftKey) {
            shift = true;
        }
        // With Alt the point says so (carrying puts a thing down exactly there, not against what is near).
        // Shift says so too (carrying takes a second thing clicked with Shift).
        clickAt(Object.assign(ndc(e.clientX, e.clientY), e.altKey ? {alt: true} : {}, e.shiftKey ? {shift: true} : {}));
    };
    listen(canvas, 'pointerup', (e) => endDrag(e, false));
    listen(canvas, 'pointerleave', () => {
        if (typeof options.onStairHover === 'function') {
            options.onStairHover(null);
        }
    });
    listen(canvas, 'pointercancel', (e) => endDrag(e, true));

    // While something is carried, no menu on a right-button drag (it turns the thing).
    listen(canvas, 'contextmenu', (e) => {
        if (enabled && typeof options.holding === 'function' && options.holding()) {
            e.preventDefault();
        }
    });

    // The wheel holds a carried thing nearer or further (options.onWheel); it zooms while walking is off (it scrolls
    // the page otherwise).
    listen(canvas, 'wheel', (e) => {
        if (enabled && orbitZoom(Math.exp(Math.max(-200, Math.min(200, Number(e.deltaY) || 0)) * ORBIT_WHEEL))) {
            e.preventDefault();
            return;
        }
        if (enabled && typeof options.onWheel === 'function' && options.onWheel(e)) {
            e.preventDefault();
            return;
        }
        if (!enabled || (walk && !seated) || !options.onZoom) {
            return;
        }
        e.preventDefault();
        options.onZoom(Math.exp(Math.max(-200, Math.min(200, Number(e.deltaY) || 0)) * WHEEL));
    }, {passive: false});

    // The device's orientation (looking by moving the phone).
    const onOrientation = (e) => {
        if (e.alpha === null && e.beta === null && e.gamma === null) {
            return;
        }
        const scr = window.screen && window.screen.orientation ? window.screen.orientation.angle : window.orientation;
        motion.sample = {
            alpha: (Number(e.alpha) || 0) * Math.PI / 180,
            beta: (Number(e.beta) || 0) * Math.PI / 180,
            gamma: (Number(e.gamma) || 0) * Math.PI / 180,
            orient: (Number(scr) || 0) * Math.PI / 180,
        };
    };
    // Yaw and pitch of the device's view from the last orientation sample.
    const deviceLook = () => {
        const sample = motion.sample;
        deviceeuler.set(sample.beta, sample.alpha, -sample.gamma, 'YXZ');
        devicequaternion.setFromEuler(deviceeuler);
        devicequaternion.multiply(backturn);
        devicequaternion.multiply(screenturn.setFromAxisAngle(zee, -sample.orient));
        lookdir.set(0, 0, -1).applyQuaternion(devicequaternion);
        return {yaw: Math.atan2(-lookdir.x, -lookdir.z), pitch: Math.asin(Math.max(-1, Math.min(1, lookdir.y)))};
    };

    // Virtual stick (touch).
    const stick = options.stick || null;
    const knob = stick ? stick.querySelector('[data-region="vrroom-stick-knob"]') : null;
    const setKnob = (x, y) => {
        if (knob) {
            knob.style.transform = `translate(${x * STICK}px, ${y * STICK}px)`;
        }
    };
    const stickMove = (e) => {
        const rect = stick.getBoundingClientRect();
        let x = (e.clientX - (rect.left + rect.width / 2)) / STICK;
        let y = (e.clientY - (rect.top + rect.height / 2)) / STICK;
        const length = Math.hypot(x, y);
        if (length > 1) {
            x /= length;
            y /= length;
        }
        stickinput.x = x;
        stickinput.y = y;
        setKnob(x, y);
    };
    if (stick) {
        listen(stick, 'pointerdown', (e) => {
            if (!enabled || !walk) {
                return;
            }
            if (options.onTouch && e.pointerType === 'touch') {
                options.onTouch();
            }
            stickpointer = e.pointerId;
            route = null;
            queued = null;
            try {
                stick.setPointerCapture(e.pointerId);
            } catch (err) {
                // Capture is optional.
            }
            stickMove(e);
            e.preventDefault();
        });
        listen(stick, 'pointermove', (e) => {
            if (e.pointerId === stickpointer) {
                stickMove(e);
                e.preventDefault();
            }
        });
        const release = (e) => {
            if (e.pointerId === stickpointer) {
                stickpointer = null;
                stickinput.x = 0;
                stickinput.y = 0;
                setKnob(0, 0);
            }
        };
        listen(stick, 'pointerup', release);
        listen(stick, 'pointercancel', release);
    }

    // Touch up and down buttons beside the stick while flying (options.flyUp, options.flyDown).
    [[options.flyUp, 1], [options.flyDown, -1]].forEach(([button, dir]) => {
        if (!button) {
            return;
        }
        listen(button, 'pointerdown', (e) => {
            if (!enabled || movement === 'walk') {
                return;
            }
            flyrise = dir;
            try {
                button.setPointerCapture(e.pointerId);
            } catch (err) {
                // Capture is optional.
            }
            e.preventDefault();
        });
        const stop = () => {
            if (flyrise === dir) {
                flyrise = 0;
            }
        };
        listen(button, 'pointerup', stop);
        listen(button, 'pointercancel', stop);
        listen(button, 'lostpointercapture', stop);
    });

    apply();


    /**
     * The clocks of a frame: the navigation grid's idle rebuild, a bump's nudge and an eased turn.
     *
     * @param {number} step Seconds.
     */
    const tick = (step) => {
        navclock += step;
        if (navclock >= NAV_CHECK && walk) {
            // Start (re)building the navigation grid in idle time when the room or its obstacles changed.
            navclock = 0;
            nav.ensure();
        }
        if (nudge) {
            nudge.time += step;
            if (nudge.time >= BUMP_TIME) {
                nudge = null;
            }
        }
        if (turning) {
            turning.time += step;
            const f = Math.min(1, turning.time / FACE_TIME);
            yaw = turning.from + (turning.to - turning.from) * f * f * (3 - 2 * f);
            if (turning.pto !== null && turning.pto !== undefined) {
                pitch = turning.pfrom + (turning.pto - turning.pfrom) * f * f * (3 - 2 * f);
            }
            if (f >= 1) {
                turning = null;
            }
        }
    };

    /**
     * A frame while seated: looking about is free (A/D and the arrow keys turn and tilt, as the mouse does); a step
     * (W, S, Q, E), the stick or a walk asked for stands up first.
     *
     * @param {number} step Seconds.
     */
    const stepSeated = (step) => {
        const stepping = ['KeyW', 'KeyS', 'KeyQ', 'KeyE'].some((code) => keys.has(code));
        const stick = Math.abs(stickinput.y) > 0.1 || Math.abs(stickinput.x) > 0.1;
        if (stepping || stick || route) {
            leaveSeat('move');
        } else {
            tiltByKeys((keys.has('ArrowUp') ? 1 : 0) - (keys.has('ArrowDown') ? 1 : 0), step);
        }
    };

    return {
        /**
         * Advance movement by dt seconds.
         *
         * @param {number} dt Seconds since the last frame.
         */
        update(dt) {
            if (!enabled) {
                return;
            }
            const step = Math.min(0.1, Math.max(0, dt));
            tick(step);
            tiltByPage(step);
            bend(step);
            if (carried) {
                if (orbit) {
                    // Riding along: the turn keys turn the view round, the forward keys come nearer or go further.
                    const input = readKeys();
                    turnBy(input.turn, step);
                    orbitZoom(Math.exp(-ORBIT_RATE * input.forward * step));
                    placeOrbit();
                }
                if (body) {
                    // Held on a body: the turn keys turn the view, the forward keys tilt it.
                    const input = readKeys();
                    turnBy(input.turn, step);
                    tiltByKeys(input.forward, step);
                    bodyView();
                }
                apply();
                return;
            }
            if (ride) {
                stepRide(step);
                apply();
                return;
            }
            if (mounted) {
                // Riding: forward and back go and brake, the turn keys and the stick steer (the mouse still looks about).
                const keysnow = readKeys();
                const {passenger} = mounted;
                if (passenger) {
                    turnBy(keysnow.turn, step);
                    followDevice();
                }
                const out = mounted.drive(passenger ? {forward: keysnow.forward - stickinput.y,
                    right: keysnow.right + stickinput.x}
                    : {forward: keysnow.forward - stickinput.y, turn: keysnow.turn - stickinput.x}, step);
                if (out) {
                    position.set(out.eye.x, out.eye.y - eye, out.eye.z);
                    // The eyes ride with it, up a kerb too: no floor lag.
                    showny = position.y;
                    yaw += out.turned;
                } else {
                    mounted = null;
                }
                apply();
                return;
            }
            const input = readKeys();
            if (input.turn !== 0 && route) {
                // A turn key during a walk: the visitor's look wins until the walk ends.
                route.userlook = true;
            }
            turnBy(input.turn, step);
            followDevice();
            if (seated) {
                stepSeated(step);
                apply();
                return;
            }
            if (!walk) {
                tiltByKeys(input.forward, step);
            } else {
                const forward = input.forward - stickinput.y;
                const right = input.right + stickinput.x;
                deaf = deaf && (forward !== 0 || right !== 0);
                moveWalker(step, deaf ? 0 : forward, deaf ? 0 : right);
            }
            followFloor(step);
            apply();
        },

        /**
         * Move to a floor position and face a yaw.
         *
         * On a walk mesh the walker stands on the walk floor under (x, z) nearest to y (a missing y
         * counts as 0, the ground: an old saved position); on the flat floor y is 0; in a fly-only room the flier
         * hangs at y and keeps flying.
         *
         * @param {number[]} pos [x, y, z]
         * @param {number|null} yawdeg Yaw in degrees (null keeps the current one).
         */
        teleport(pos, yawdeg) {
            // The view shows the new place on the next frame (the viewer ends an opening sweep or an eased move).
            tellTeleport();
            // A start point, a saved place or a jump is a floor position: flight ends there.
            settle = null;
            ride = null;
            leaveSeat('teleport');
            if (mounted) {
                const was = mounted;
                mounted = null;
                if (typeof was.onLeave === 'function') {
                    was.onLeave('teleport');
                }
            }
            if (movement !== 'walk' && !flyonly) {
                setMovement('walk', false);
            }
            if (Array.isArray(pos) && pos.length === 3) {
                landAt(pos);
            }
            if (yawdeg !== null && yawdeg !== undefined && Number.isFinite(Number(yawdeg))) {
                yaw = Number(yawdeg) * Math.PI / 180;
                pitch = 0;
                // Looking by moving the device carries on from the new facing.
                motion.offset = null;
            }
            // A jump to something to be seen whole lands looking at it, up or down as well.
            if (landface) {
                const face = landface;
                landface = null;
                faceTowards(face);
            }
            route = null;
            queued = null;
            apply();
        },

        /**
         * A step on foot from where a headset has the visitor: stopped by what stops the walker of the screen, and along it.
         *
         * @param {number[]} feet [x, y, z] where they stand.
         * @param {number} dx Wanted move in x.
         * @param {number} dz Wanted move in z.
         * @returns {number[]} [x, y, z] where they stand then.
         */
        walkFrom(feet, dx, dz) {
            position.set(feet[0], feet[1], feet[2]);
            inheadset = true;
            moveBy(dx, dz);
            inheadset = false;
            clamp(position);
            return [position.x, position.y, position.z];
        },

        /**
         * One frame of a flier in a headset: the step of the screen's flier, from where the visitor has their head. Nobody is moved
         * who does not ask for it. Whoever has carried their head into or through something comes back the way they went.
         *
         * @param {number[]} head [x, y, z] of their head.
         * @param {number} floor The y they stand on.
         * @param {number[]} move [x, y, z] wanted; asked with [0, 0, 0] too, to know where the head goes.
         * @returns {number[]} [x, y, z] the move to make
         */
        flyFrom(head, floor, move) {
            if (movement === 'noclip') {
                return move.slice();
            }
            const at = new THREE.Vector3(...head);
            const wants = new THREE.Vector3(...move);
            position.set(at.x, floor, at.z);
            followHead(at);
            if (wants.lengthSq() < 1e-12) {
                return [0, 0, 0];
            }
            if (air.within) {
                air.within = isInside(at);
                air.good = at.clone();
            }
            if (air.within) {
                air.head.add(wants);
                return move.slice();
            }
            if (air.lost) {
                const back = air.good.clone().sub(at);
                const far = back.length();
                back.normalize();
                back.multiplyScalar(Math.min(far, Math.max(0, wants.dot(back))));
                air.head.add(back);
                air.seen = air.head.clone();
                air.lost = isCut(air.good, air.head);
                return back.toArray();
            }
            headheight = Math.max(0.1, at.y - floor);
            flyBy(wants.x, wants.y, wants.z);
            headheight = null;
            const made = [position.x - at.x, position.y - floor, position.z - at.z];
            air.head.add(new THREE.Vector3(...made));
            air.good = air.head.clone();
            air.seen = air.head.clone();
            return made;
        },

        /**
         * How fast one goes on foot, at the pace chosen (walking or running).
         *
         * @param {boolean} fast As with Shift.
         * @returns {number} m/s
         */
        footSpeed: (fast) => WALK * (run ? RUN : 1) * (fast ? (run && RUNBOOST) || 2 : 1),

        /**
         * Back to where the feet were a moment ago, at the same pace and height: a flier goes on flying, a rider stays on.
         *
         * @param {number[]} pos [x, y, z] of the feet, a place the visitor has just been.
         * @returns {boolean} Whether they were moved: a rider goes where the thing ridden is.
         */
        stepBack(pos) {
            if (mounted) {
                return false;
            }
            position.set(pos[0], pos[1], pos[2]);
            route = null;
            queued = null;
            apply();
            return true;
        },

        /**
         * Find where a person fits nearest to a start point (see findStart), without moving there.
         *
         * @param {number[]} pos Start [x, y, z].
         * @param {number} yawdeg Start yaw in degrees.
         * @param {Object} [opts] {avoid: [[x, z]], from: [x, z], maxradius}
         * @returns {Object} {position: [x, y, z], yaw, free} (y is 0 without a walk mesh)
         */
        findStart(pos, yawdeg, opts) {
            return findStart(pos, yawdeg, opts || {});
        },

        /**
         * Where somebody wider or taller than a visitor can stand and walk: a grid of its own, made in idle time the first time
         * it is asked for, so that a place costs a look into a table.
         *
         * @param {Object} body {half, height} (m)
         * @returns {Object} {isReady(), freeAt([x, y, z]), findPath(from, to) → {points} or null}
         */
        gridFor: (body) => wideNav(body),

        /**
         * Whether a person fits at a floor position: inside the bounds, and not in or right against
         * a wall, a piece of furniture or a model (a saved position is checked with this).
         *
         * @param {number[]} pos [x, y, z]
         * @param {Object} [body] {half, height}: of somebody wider or taller than a visitor (m).
         * @returns {boolean}
         */
        canStand(pos, body) {
            const clearance = Math.max(STANDCLEARANCE, body ? body.half : 0);
            const headroom = Math.max(HEADROOM, body ? body.height : 0);
            if (!Array.isArray(pos) || pos.length !== 3) {
                return false;
            }
            const x = Number(pos[0]);
            const z = Number(pos[2]);
            if (!Number.isFinite(x) || !Number.isFinite(z) || !insideBounds(bounds, x, z, 0)) {
                return false;
            }
            const wm = walkmesh();
            if (wm) {
                // On the walk mesh, on the level of y (0 when missing: an old saved position).
                const wanted = Number(pos[1]);
                const floory = wm.heightAt(x, z, pos[1] !== null && Number.isFinite(wanted) ? wanted : 0, SAMELEVEL);
                if (floory === null) {
                    return false;
                }
                if (body && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) =>
                    wm.heightAt(x + dx * body.half, z + dz * body.half, floory, SAMELEVEL) === null)) {
                    // Over the edge, or into what the mesh leaves out.
                    return false;
                }
                const solids = obstacles() || [];
                if (!solids.length) {
                    return true;
                }
                return withDoubleSided(solids, (originals) => {
                    probebase = floory;
                    try {
                        return roomToStand(solids, originals, x, z, false, clearance, false, headroom);
                    } finally {
                        probebase = 0;
                    }
                });
            }
            const meshes = obstacles() || [];
            if (!meshes.length) {
                return true;
            }
            // Walking keeps the body radius only along the direction of travel, so a walked-to spot
            // can be closer than that to the side: only a spot in or right against geometry is refused.
            return withDoubleSided(meshes, (originals) => roomToStand(meshes, originals, x, z, false, clearance, false, headroom));
        },

        /**
         * A click on the canvas at a point, by the same way a mouse click or tap there goes (tests).
         *
         * @param {Object} point {x, y} normalised device coordinates (-1..1).
         */
        click(point) {
            if (point && Number.isFinite(Number(point.x)) && Number.isFinite(Number(point.y))) {
                clickAt({x: Number(point.x), y: Number(point.y)});
            }
        },

        /**
         * Walk all the way up or down the staircase at a point, as a click there would (tests).
         *
         * @param {number[]} pos A point on, beside or under a flight.
         * @param {string[]} [names] Names of the node hit and its ancestors.
         * @returns {string|null} 'up', 'down', or null (no staircase there)
         */
        walkToStairsAt(pos, names = []) {
            const stair = stairHere(pos, names);
            return stair ? walkStairs(stair, pos) : null;
        },

        /**
         * The room's staircases (stairs.js), for tests and the headset's pointer.
         *
         * @returns {Object[]}
         */
        stairs: () => stairsNow(),

        /**
         * The staircase at a point; null on a plain slope.
         *
         * @param {number[]} point [x, y, z]
         * @returns {Object|null}
         */
        stairAt: (point) => stairHere(point),

        /**
         * Walk to a floor point along a path round the furniture (a station approach, "take me there").
         *
         * Options: y (the floor height to look for: picks the level, default the walker's), face
         * ([x, y, z] to turn towards on arrival), box ({minx, maxx, minz, maxz}: end inside it when the goal
         * itself is blocked, as a zone), land (when flying: land first, then walk), nojump (never jump), tilt (on
         * arrival look up or down at face too, not only turn to it: an exhibit seen whole).
         *
         * @param {number[]} pos [x, y, z] (y: as opts.y when opts.y is missing)
         * @param {Object} [opts] Options.
         * @returns {boolean} whether a walk (or a jump) started
         */
        walkToGoal(pos, opts = {}) {
            if (!Array.isArray(pos) || pos.length < 3) {
                return false;
            }
            const face = Array.isArray(opts.face) ? new THREE.Vector3(Number(opts.face[0]), Number(opts.face[1]),
                Number(opts.face[2])) : null;
            if (face && opts.tilt) {
                face.tilt = true;
            }
            const y = Number.isFinite(Number(opts.y)) ? Number(opts.y) : Number(pos[1]);
            return walkToPoint(Number(pos[0]), Number(pos[2]), {y: Number.isFinite(y) ? y : undefined, face: face,
                box: opts.box || null, land: !!opts.land, nojump: !!opts.nojump});
        },

        /**
         * Walk to where something is seen well: VIEW_IDEAL (1.7) metres in front of it on its level,
         * facing it, else the nearest free spot 1.5 to 2.2 m away with a clear line of sight (the
         * navigation grid's, else a ring of spots round it), never nearer. The walk goes along the path
         * round the furniture, up and down stairs the walk mesh joins; with no way there it ends in a
         * jump (onJump: the viewer fades). A walker already 1.2 to 2.5 m from it only turns to it.
         *
         * The view: look [x, y, z] (the point looked at: the content's middle), floor (a height near the
         * floor of its level), ground [x, y, z] (where that floor is looked for: under the marker), front
         * [dx, dz] (unit, the way the content faces) or null, strict (a flat thing: only spots in front),
         * exclude (THREE.Object3D[] that never hide it: the content itself).
         *
         * @param {Object} view The view.
         * @param {Object} [opts] {land (when flying: land first), nojump}
         * @returns {boolean} whether a walk (or a jump, or a turn) started
         */
        walkToView(view, opts = {}) {
            return walkToViewOf(view, opts || {});
        },

        /**
         * Whether the walker stands 1.2 to 2.5 m from what a view looks at, on its level.
         *
         * @param {Object} view The view (see walkToView).
         * @returns {boolean}
         */
        inView(view) {
            const v = readView(view);
            return !!v && inViewOf(v);
        },

        /**
         * The way to a view's viewing spot, without walking it (the guide's chevrons).
         *
         * @param {Object} view The view (see walkToView).
         * @returns {Object|null} {points: [[x, y, z]] from the walker, goal: [x, y, z]}, or null
         */
        findViewPath(view) {
            const v = readView(view);
            if (!v || movement !== 'walk' || !walk) {
                return null;
            }
            const plan = planView(v);
            const goal = [plan.goal.x, plan.goal.y, plan.goal.z];
            return {points: plan.path ? plan.path.points : [[position.x, position.y, position.z], goal], goal: goal};
        },

        /**
         * A path round the furniture from the walker to a floor point, without walking it.
         *
         * @param {number[]} pos [x, y, z]: y is the goal's floor (or a height near it).
         * @param {Object} [opts] {box}
         * @returns {Object|null} {points: [[x, y, z]], length}, or null (no grid yet, or no way there)
         */
        findPath(pos, opts = {}) {
            if (!Array.isArray(pos) || pos.length < 3 || movement !== 'walk' || !walk) {
                return null;
            }
            const y = floorUnder(Number(pos[0]), Number(pos[2]), Number(pos[1]));
            return nav.findPath([position.x, position.y, position.z], [Number(pos[0]), y === null ? Number(pos[1]) : y,
                Number(pos[2])], {box: opts.box || null});
        },

        /**
         * A path round the furniture between two floor points (a character's way; the walker's own grid). The character is a post
         * in that grid, and not in its own way.
         *
         * @param {number[]} from [x, y, z]
         * @param {number[]} to [x, y, z]
         * @returns {Object|null} {points: [[x, y, z]], length}, or null (no grid yet, or no way there)
         */
        findPathBetween(from, to) {
            if (!walk || !Array.isArray(from) || !Array.isArray(to)) {
                return null;
            }
            const y = floorUnder(Number(to[0]), Number(to[2]), Number(to[1]));
            return nav.findPath(from.map(Number), [Number(to[0]), y === null ? Number(to[1]) : y, Number(to[2])], {own: true});
        },

        /**
         * The walkable floor height under a point nearest to a height (0 on a flat floor; null: none).
         *
         * @param {number} x X.
         * @param {number} z Z.
         * @param {number} nearY Height to be nearest to.
         * @returns {number|null}
         */
        floorAt(x, z, nearY) {
            return floorUnder(Number(x), Number(z), Number(nearY));
        },

        /** What is drawn as the floor under a point near a height: (x, z, y) → m, or null. */
        treadAt: treadAt,

        /**
         * The click-to-walk route on its way, for the path view.
         *
         * @returns {Object|null} {id (new for each route), points: [[x, y, z]] (from where it started),
         *     goal [x, y, z], walked (m along it), length (m)}, or null
         */
        getRoute() {
            if (!route) {
                return null;
            }
            const points = [route.start].concat(route.points).map((p) => [p.x, p.y, p.z]);
            const left = Math.hypot(route.points[route.index].x - position.x, route.points[route.index].z - position.z) +
                route.after[route.index];
            return {id: route.id, points: points, goal: points[points.length - 1], walked: Math.max(0, route.length - left),
                length: route.length};
        },

        /**
         * Ride along a path of floor points, ignoring obstacles (a slide down a pole), in walk mode. Keys,
         * the stick and clicks do nothing meanwhile; at the end the walker stands at the last point.
         *
         * @param {number[][]} points [[x, y, z], ...], at least two, feet heights.
         * @param {number} seconds How long the whole ride takes.
         * @param {Function} [done] Called at the end.
         * @param {Object} [opts] {seat: true (a move into or out of a seat: a seated walker stays seated),
         *     land: false (end exactly at the last point, not on the floor under it), linear: true (one speed all
         *     the way, not eased in and out: an exhibit's ride)}
         * @returns {boolean} whether the ride started
         */
        rideAlong(points, seconds, done, opts = {}) {
            if (!Array.isArray(points) || points.length < 2 || ride) {
                return false;
            }
            const clean = points.map((p) => [Number(p[0]), Number(p[1]), Number(p[2])]);
            if (clean.some((p) => p.some((v) => !Number.isFinite(v)))) {
                return false;
            }
            const lengths = [];
            for (let k = 1; k < clean.length; k++) {
                const [a, b] = [clean[k - 1], clean[k]];
                lengths.push(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
            }
            const total = lengths.reduce((sum, l) => sum + l, 0);
            if (total < 1e-3) {
                return false;
            }
            if (movement !== 'walk') {
                setMovement('walk', false);
            }
            if (!opts.seat) {
                // Any other ride (a slide) stands a seated walker up.
                leaveSeat('ride');
            }
            route = null;
            queued = null;
            settle = null;
            turning = null;
            ride = {points: clean, lengths: lengths, total: total, time: 0, duration: Math.max(0.2, Number(seconds) || 1.2),
                done: done, land: opts.land !== false, linear: !!opts.linear};
            return true;
        },

        /**
         * Stop a ride where it is (the rider's way out at any moment): on the floor below, when the walk mesh has one
         * there; its done() is not called.
         *
         * @returns {boolean} whether the rider now stands on a floor (false: no ride, or nothing below)
         */
        stopRide() {
            if (!ride) {
                return false;
            }
            ride = null;
            const wm = walkmesh();
            const y = wm ? wm.heightAt(position.x, position.z, position.y, WALK_STEP * 20) : null;
            if (y === null) {
                return false;
            }
            position.y = y;
            showny = y;
            apply();
            return true;
        },

        /**
         * Sit on a seat: a short ride to the seated place (feet below the seat so the eye is at seated
         * height), turning to face the seat's way. Looking about stays free; a step, the stick or a walk
         * asked for calls onLeave('move'), and the caller stands the walker up (standUp()). A teleport or
         * another ride ends the sitting at once (onLeave('teleport') or onLeave('ride')).
         *
         * @param {number[]} point Where the walker's position goes, [x, y, z] (seat surface y + 0.8 - eye height).
         * @param {number} seatyaw The way the seated person faces, in degrees (as an item's rotation y).
         * @param {Function} onLeave Called with the reason when the walker wants to or has to stop sitting.
         * @param {Array} [via] A floor point the ride passes first (the seat's standing point), or several in turn.
         * @param {number} [lookpitch] The seat's look on sitting down, in degrees (negative: down at a table); 0, level.
         * @returns {boolean} Whether the sitting began.
         */
        sit(point, seatyaw, onLeave, via, lookpitch = 0) {
            if (mounted) {
                return false;
            }
            const from = [position.x, position.y, position.z];
            const to = point.map(Number);
            const path = [from];
            // One floor point, or several in turn (round a chair from behind: seats.js).
            let points = [];
            if (Array.isArray(via)) {
                points = Array.isArray(via[0]) ? via : [via];
            }
            points.forEach((p) => {
                const last = path[path.length - 1];
                if (Math.hypot(p[0] - last[0], p[2] - last[2]) > 0.05) {
                    path.push(p.map(Number));
                }
            });
            path.push(to);
            const begun = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]) < 1e-3
                ? true : this.rideAlong(path, SIT_TIME + (path.length > 2 ? 0.4 : 0), null, {seat: true, land: false});
            if (!begun) {
                return false;
            }
            leaveSeat('ride');
            seated = {onLeave: onLeave};
            // Sitting down, one looks ahead (at the front, the screen), not at the floor one looked at to choose; a seat
            // at a table may look down at it (its pitch).
            const seatpitch = Number(lookpitch) * Math.PI / 180;
            pitch = Number.isFinite(seatpitch) ? Math.max(-pitchlimit, Math.min(pitchlimit, seatpitch)) : 0;
            // Yaw θ looks toward (−sin θ, 0, −cos θ); a seat faces (sin ψ, 0, cos ψ): θ = ψ + π.
            let delta = Number(seatyaw) * Math.PI / 180 + Math.PI - yaw;
            delta = Math.atan2(Math.sin(delta), Math.cos(delta));
            if (reducedMotion()) {
                yaw += delta;
            } else {
                turning = {from: yaw, to: yaw + delta, time: 0};
            }
            return true;
        },

        /**
         * Stand up from a seat to a floor point (found free by the caller), with a short ride.
         *
         * @param {number[]} point [x, y, z] on the floor.
         * @returns {boolean}
         */
        standUp(point) {
            seated = null;
            return this.rideAlong([[position.x, position.y, position.z], point.map(Number)], SIT_TIME, null, {seat: true});
        },

        /**
         * The look in radians: yaw (looking toward (−sin, −cos)) and pitch (up is positive).
         *
         * @returns {Object} {yaw, pitch}
         */
        getLook() {
            return {yaw: yaw, pitch: pitch};
        },

        /**
         * Get on a thing that is ridden (ride.js): the eyes go to its seat, facing its front, and from now on update()
         * hands the move and turn input to handler.drive(input, dt), which returns where the eyes are and how far it
         * turned ({eye: world THREE.Vector3, turned: radians}) or null (got off).
         *
         * @param {Object} handler {eye: THREE.Vector3, yaw: its front's yaw (radians, atan2(x, z)), drive, onLeave(reason)}; a
         *     passenger ({passenger: true, drive, onLeave, onFloor()}) steers nothing: the turn keys, the mouse and a turned
         *     phone keep turning the view, drive() gets {forward, right}, and onFloor() says whether a click on the floor
         *     may walk there
         * @returns {boolean}
         */
        mount(handler) {
            if (!handler || typeof handler.drive !== 'function') {
                return false;
            }
            if (mounted && mounted !== handler && typeof mounted.onLeave === 'function') {
                const was = mounted;
                mounted = null;
                was.onLeave('ride');
            }
            leaveSeat('ride');
            seated = null;
            route = null;
            queued = null;
            turning = null;
            ride = null;
            settle = null;
            mounted = handler;
            if (handler.passenger) {
                // Carried from where one stands, looking the way one does.
                if (movement !== 'walk' && !flyonly) {
                    setMovement('walk', false);
                }
                apply();
                return true;
            }
            position.set(handler.eye.x, handler.eye.y - eye, handler.eye.z);
            showny = position.y;
            // Yaw θ looks toward (−sin θ, 0, −cos θ); its front is (sin ψ, 0, cos ψ): θ = ψ + π.
            yaw = Number(handler.yaw) + Math.PI;
            pitch = 0;
            apply();
            return true;
        },

        /**
         * Get off (ride.js): a short ride to a floor point beside it, or stay where one is (null).
         *
         * @param {number[]|null} point [x, y, z] floor.
         * @returns {boolean}
         */
        unmount(point) {
            if (!mounted) {
                return false;
            }
            mounted = null;
            if (!Array.isArray(point)) {
                return true;
            }
            return this.rideAlong([[position.x, position.y, position.z], point.map(Number)], SIT_TIME, null, {seat: true});
        },

        /**
         * A passenger who steps off: on their own feet at a place they have just been carried through.
         *
         * @param {number[]} feet [x, y, z]
         * @param {boolean} [stands] They stand until the keys and the stick have been let go once: they were set down before a
         *     place they may not enter, and may be holding a key that did nothing while they were carried.
         */
        stepOff(feet, stands = false) {
            mounted = null;
            deaf = stands;
            position.set(feet[0], feet[1], feet[2]);
            showny = position.y;
            apply();
        },

        /**
         * Whether the walker rides a thing.
         *
         * @returns {boolean}
         */
        isMounted() {
            return mounted !== null;
        },

        /**
         * Whether the walker sits on a seat.
         *
         * @returns {boolean}
         */
        isSeated() {
            return seated !== null;
        },

        /**
         * Whether a ride (rideAlong) is under way.
         *
         * @returns {boolean}
         */
        isRiding() {
            return ride !== null;
        },

        /**
         * Bend down, or lean to one side, where one stands: only the eyes go there. A wall stops them.
         *
         * @param {number} low So far (m) lower; 0: upright.
         * @param {number} aside So far (m) to the right as one looks now (negative: to the left).
         * @param {boolean} [atonce] Without a way there (less movement asked for).
         */
        setStance(low, aside, atonce = false) {
            const side = [Math.sign(aside) * Math.cos(yaw), -Math.sign(aside) * Math.sin(yaw)];
            let far = Math.abs(aside);
            if (far > 0) {
                const wall = nearestWall(side[0], side[1], far + BEND_CLEAR);
                far = wall ? Math.max(0, Math.min(far, wall.distance - BEND_CLEAR)) : far;
            }
            stance.goal = [side[0] * far, low, side[1] * far];
            stance.way = stance.goal.map((v, i) => v - stance.now[i]);
            stance.atonce = atonce;
        },

        /** End a click-to-walk on its way. */
        stopWalk() {
            route = null;
            queued = null;
            turning = null;
        },

        /**
         * Whether a click-to-walk is still on its way.
         *
         * @returns {boolean}
         */
        isWalking() {
            return route !== null || settle !== null || queued !== null;
        },

        /**
         * Whether the view still turns to what the walker was taken to: a walk is over, and one does not face it yet.
         *
         * @returns {boolean}
         */
        isTurning() {
            return turning !== null;
        },

        /**
         * Whether a point is floor this walker can stand on (the navigation grid's free cells; false before it exists).
         *
         * @param {number[]} point [x, y, z]
         * @returns {boolean}
         */
        freeAt(point) {
            return nav.freeAt(point);
        },

        /**
         * Look in a direction (the coach's shown look round, coach.js).
         *
         * @param {number} yawdeg Yaw in degrees.
         * @param {number} pitchdeg Pitch in degrees (up is positive), kept within the tilt limit.
         */
        setLook(yawdeg, pitchdeg) {
            if (Number.isFinite(Number(yawdeg))) {
                yaw = Number(yawdeg) * Math.PI / 180;
                motion.offset = null;
            }
            if (Number.isFinite(Number(pitchdeg))) {
                pitch = locky ? 0 : Math.max(-pitchlimit, Math.min(pitchlimit, Number(pitchdeg) * Math.PI / 180));
            }
            apply();
        },

        /**
         * Look up to a face above the picture, no further than it needs, in a view nobody has tilted. For somebody who asks for
         * less movement the view is there at once, without a turn.
         *
         * @param {number[]} face [x, y, z]
         * @returns {boolean} Whether the view turns (isTurning()).
         */
        lookUp(face) {
            if (locky || motion.on || Math.abs(pitch) > UPWARD.level) {
                return false;
            }
            const high = Math.atan2(face[1] - (position.y + eye), Math.hypot(face[0] - position.x, face[2] - position.z));
            const half = Math.tan(camera.fov * Math.PI / 360);
            if (high - pitch <= Math.atan(half * UPWARD.out)) {
                return false;
            }
            const to = Math.min(pitchlimit, high - Math.atan(half * UPWARD.to));
            upward = {from: pitch, to: to};
            if (reducedMotion()) {
                pitch = to;
                apply();
                return false;
            }
            turning = {from: yaw, to: yaw, time: 0, pfrom: pitch, pto: to};
            return true;
        },

        /** After lookUp(): level again, unless the visitor has looked elsewhere or walks. */
        lookBack() {
            if (upward && !turning && !route && Math.abs(pitch - upward.to) < 0.001 && !motion.on) {
                if (reducedMotion()) {
                    pitch = upward.from;
                    apply();
                    upward = null;
                    return;
                }
                turning = {from: yaw, to: yaw, time: 0, pfrom: pitch, pto: upward.from};
            }
            upward = null;
        },

        /**
         * Current pitch in degrees (up is positive).
         *
         * @returns {number}
         */
        getPitch() {
            return pitch * 180 / Math.PI;
        },

        /**
         * Be carried by an exhibit's follow view (build sheet contract C3), or handed back.
         *
         * While carried the eyes are put at position each frame with no collision, floor or keep-out, and on a screen
         * turned to look at look (in a headset look is null: the visitor's own head turns the view); with up as well
         * (screens only), the view's up is that direction (a horizon kept level on a globe). carry(null) hands back
         * where the carry left off, the view upright again: flying where flight is allowed (always in a fly-only room),
         * else settled onto the floor below; keep-out applies again from the next frame.
         * With opts.orbit (an anchor [x, y, z], screens only) the visitor rides round it: the first such call starts
         * from at, facing look; after that the drag and turn keys aim the view, the wheel, a pinch and W/S set the
         * distance (ORBIT_NEAR to ORBIT_FAR), and the eyes stay that far back from the anchor along the view, at and
         * look ignored.
         * With opts.body ({centre: [x, y, z], turn: [x, y, z, w] (the body's turn in the world), lock: 0 or 1}, screens
         * only) the visitor is held on a turning body: the first such call starts from at, facing look (up as above);
         * after that the eyes stay where they were on the body, and the view stays held to the room (lock 0: the sky
         * stands still) or turns with the body (lock 1), turned by the drag and the turn keys (the forward keys tilt
         * it); at and look are ignored. A change of lock keeps the middle of the view where it is.
         * With opts.worn (a headset) only the state changes, taken or handed back: xrcarry.js moves the visitor.
         *
         * @param {number[]|null} at The eyes' place [x, y, z] in the world, or null to hand back.
         * @param {number[]|null} look A point to look at, or null to keep the look.
         * @param {number[]|null} up The view's up (a direction in the world), or null for the room's.
         * @param {Object|null} opts {orbit: [x, y, z]}, {body: {centre, turn, lock}}, {worn: true} or null.
         */
        carry(at, look, up, opts) {
            if (opts && opts.worn) {
                if (!at && carried) {
                    setMovement('fly', false);
                }
                orbit = null;
                body = null;
                carriedTurn = null;
                carried = !!at;
                route = null;
                turning = null;
                ride = null;
                return;
            }
            const held = at && opts && !opts.orbit && heldBody(opts.body) ? opts.body : null;
            if (held && body && carried) {
                holdOnBody(held);
                apply();
                return;
            }
            letGo();
            carryTo(at, look, up, opts);
            if (held) {
                startHold(held, at);
                apply();
            }
        },

        /**
         * Whether an exhibit's follow view is carrying the visitor.
         *
         * @returns {boolean}
         */
        isCarried: () => carried,

        /**
         * The level step the visitor asked for since this was last read, whatever stopped it (a wall pushed against).
         *
         * @returns {number[]|null} [x, z] in metres, or null for none
         */
        takeWanted() {
            const step = wanted;
            wanted = null;
            return step;
        },

        /**
         * Whether a click could walk now (the coach's "Click the floor to walk there" shows only then).
         *
         * @returns {boolean}
         */
        floorInView: floorInView,

        /**
         * Current floor position.
         *
         * @returns {number[]} [x, y, z]: y is the walk-mesh floor height (0 without a walk mesh)
         */
        getPosition() {
            return [position.x, position.y, position.z];
        },

        /**
         * Whether up and down are locked (the view stays level).
         *
         * @returns {boolean}
         */
        isLockedY: () => locky,

        /**
         * Current yaw in degrees, normalised to (−180, 180].
         *
         * @returns {number}
         */
        getYaw() {
            let deg = yaw * 180 / Math.PI;
            deg = ((deg % 360) + 360) % 360;
            return deg > 180 ? deg - 360 : deg;
        },

        /**
         * Replace the walking bounds (another room) and keep the position inside them.
         *
         * @param {Object|null} newbounds {min, max} or null for none.
         */
        setBounds(newbounds) {
            bounds = newbounds || null;
            clamp(position);
            if (!walkmesh()) {
                showny = 0;
            }
            route = null;
            queued = null;
            apply();
        },

        /**
         * Reverse (or restore) the drag-to-look direction of each axis.
         *
         * @param {boolean} x Reverse left/right.
         * @param {boolean} y Reverse up/down.
         */
        setInvert(x, y) {
            invertx = !!x;
            inverty = !!y;
        },

        /**
         * Lock (or unlock) up/down dragging; locking also levels the view.
         *
         * @param {boolean} locked Whether dragging may tilt the view.
         */
        setLockY(locked) {
            locky = !!locked;
            if (locky) {
                pitch = 0;
                apply();
            }
        },

        /**
         * Suspend or resume the controls (an immersive session drives the camera meanwhile).
         *
         * Resuming puts the camera back at eye height above the current position.
         *
         * @param {boolean} on Whether the controls react to input.
         */
        setEnabled(on) {
            enabled = !!on;
            if (!enabled) {
                heldkeys = new Set(keys);
            }
            keys.clear();
            route = null;
            queued = null;
            drag = null;
            stickinput.x = 0;
            stickinput.y = 0;
            setKnob(0, 0);
            if (enabled) {
                apply();
            }
        },

        /**
         * Allow or stop walking (a 360° photo room stands still at its centre). Turning, looking and
         * clicking stay; without walking the stick is hidden and the wheel and a pinch zoom.
         *
         * @param {boolean} on Whether the walker may move.
         */
        setWalk(on) {
            walk = !!on;
            if (!walk) {
                setMovement('walk', false);
            }
            route = null;
            queued = null;
            stickinput.x = 0;
            stickinput.y = 0;
            stickpointer = null;
            setKnob(0, 0);
            pinch = null;
            if (stick) {
                stick.classList.toggle('d-none', !walk);
            }
        },

        /**
         * Set how far up and down the view may tilt.
         *
         * @param {number} degrees Limit in degrees (1 to 89).
         */
        setPitchLimit(degrees) {
            const value = Number(degrees);
            pitchlimit = Number.isFinite(value) ? Math.max(1, Math.min(89, value)) * Math.PI / 180 : PITCH;
            pitch = Math.max(-pitchlimit, Math.min(pitchlimit, pitch));
            if (enabled) {
                // Not while an immersive session moves the rig.
                apply();
            }
        },

        /**
         * Look around by moving the device, or stop. On iOS this asks for permission, so call it
         * straight from the user's click or change event.
         *
         * @param {boolean} on Whether the view follows the device.
         * @returns {Promise<boolean>} whether it is on now
         */
        setMotionLook(on) {
            if (!on) {
                motion.on = false;
                motion.offset = null;
                return Promise.resolve(false);
            }
            if (!motionLookAvailable()) {
                return Promise.resolve(false);
            }
            const start = () => {
                if (!motion.listening) {
                    motion.listening = true;
                    listen(window, 'deviceorientation', onOrientation);
                }
                motion.on = true;
                motion.offset = null;
                motion.sample = null;
                return true;
            };
            const Orientation = window.DeviceOrientationEvent;
            if (Orientation && typeof Orientation.requestPermission === 'function') {
                // Called synchronously from the gesture; the answer comes later.
                return Promise.resolve(Orientation.requestPermission())
                    .then((answer) => (answer === 'granted' ? start() : false))
                    .catch(() => false);
            }
            return Promise.resolve(start());
        },

        /**
         * Whether the view follows the device's orientation.
         *
         * @returns {boolean}
         */
        isMotionLook() {
            return motion.on;
        },

        /**
         * The movement state.
         *
         * @returns {string} 'walk', 'fly' or 'noclip'
         */
        getMovement() {
            return movement;
        },

        /**
         * Change the movement state (see setMovement); leaving flight settles onto the floor below.
         *
         * @param {string} mode 'walk', 'fly' or 'noclip'.
         * @param {boolean} [landing] false: do not settle (the caller places the walker, as in VR).
         * @returns {string} the state now
         */
        setMovement(mode, landing = true) {
            return setMovement(mode, landing);
        },

        /**
         * Go to the next allowed state (what G does).
         *
         * @returns {string} the state now
         */
        cycleMovement() {
            return setMovement(nextMovement());
        },

        /**
         * The pace: 'walk', 'run' or 'fly'.
         *
         * @returns {string}
         */
        getPace() {
            return getPace();
        },

        /**
         * Take a pace (see setPace), or the nearest the activity allows: 'fly' and 'noclip' take off (or switch flight),
         * 'walk' and 'run' land first when flying.
         *
         * @param {string} pace 'walk', 'run', 'fly' or 'noclip'.
         * @returns {string} the pace now
         */
        setPace(pace) {
            return setPace(pace);
        },

        /**
         * Go to the next pace (what the HUD button does): walk, run, fly, fly through walls, the allowed ones; the
         * visitor's choice
         * (options.onPaceChosen).
         *
         * @returns {string} the pace now
         */
        cyclePace() {
            return choosePace(nextPace());
        },

        /**
         * The pace the next cyclePace() goes to.
         *
         * @returns {string}
         */
        nextPace() {
            return nextPace();
        },

        /**
         * The state the next cycleMovement() goes to.
         *
         * @returns {string}
         */
        nextMovement() {
            return nextMovement();
        },

        /**
         * Which states the activity allows: 'walk' (walking only), 'fly' (walk and fly) or 'noclip' (all). Running is
         * left as it was (setAllowedPaces sets it too).
         *
         * @param {string} most The most allowed state; anything else counts as 'noclip'.
         */
        setAllowedMovement(most) {
            const at = MOVEMENTS.indexOf(most);
            allowed = MOVEMENTS.slice(0, at < 0 ? MOVEMENTS.length : at + 1);
            if (!allowed.includes(movement)) {
                setPace(movement);
            }
        },

        /**
         * A fly-only room (the room's movement "fly", the Space room): flying is the only pace, the walk and land keys
         * do nothing and the flier never settles onto a floor; off again in any other room (back on foot, where the
         * caller places the walker).
         *
         * @param {boolean} on Whether the room is fly-only.
         */
        setFlyOnly(on) {
            if (!!on === flyonly) {
                return;
            }
            flyonly = !!on;
            if (flyonly) {
                run = false;
                setMovement('fly');
            } else {
                setMovement('walk', false);
            }
        },

        /**
         * How one flies in this room (flight.js roomFlight()). A flier in a room that does not allow it is on foot again,
         * where the caller places them.
         *
         * @param {Object} next {speed, allowed, bounded}
         */
        setFlight(next) {
            const was = flight.allowed;
            flight = next || USUAL;
            if (movement !== 'walk' && !paceAllowed(movement)) {
                setMovement('walk', false);
            } else if (was !== flight.allowed) {
                tell();
            }
        },

        /**
         * Begin in the air (flight.js airPlace()): flying, with the feet at a place, looking a way.
         *
         * @param {Object|null} place {position, yaw, pitch (degrees)}
         * @returns {boolean} Whether they fly there: not where the activity or the room allows no flying
         */
        startInAir(place) {
            const pace = nearestPace('fly');
            if (!place || (pace !== 'fly' && pace !== 'noclip')) {
                return false;
            }
            // As any other start point: whatever carried or seated them, and their walk, ends.
            this.teleport(place.position, place.yaw);
            if (setMovement(pace) === 'walk') {
                return false;
            }
            position.set(place.position[0], place.position[1], place.position[2]);
            clamp(position);
            keepOut();
            showny = position.y;
            pitch = Math.max(-pitchlimit, Math.min(pitchlimit, place.pitch * Math.PI / 180));
            apply();
            return true;
        },

        /**
         * The room's keep-out spheres (keepout: [{position, radius}]): a flier is pushed softly out of them.
         *
         * @param {Object[]} spheres The spheres, or none.
         */
        setKeepout(spheres) {
            keepout = Array.isArray(spheres) ? spheres.slice() : [];
        },

        /**
         * Which paces the activity allows (0.2.6, movementAllowed() of the launch config): walk always, and any of 'run', 'fly'
         * (walls stop the flier) and 'noclip' (through walls). A pace now taken that is no longer allowed becomes the
         * nearest one that is.
         *
         * @param {string[]} paces The paces allowed.
         */
        setAllowedPaces(paces) {
            const list = Array.isArray(paces) ? paces : [];
            runallowed = list.includes('run');
            allowed = MOVEMENTS.filter((state) => state === 'walk' || list.includes(state));
            if (!paceAllowed(getPace())) {
                setPace(getPace());
            } else if (run && !runallowed) {
                // Flying, with running kept for landing: land walking.
                run = false;
                tell();
            }
        },

        /**
         * The nearest pace the activity allows (the remembered pace at the start).
         *
         * @param {string} pace 'walk', 'run', 'fly' or 'noclip'.
         * @returns {string}
         */
        nearestPace(pace) {
            return nearestPace(pace);
        },

        /**
         * Where F, or a headset's B or Y, goes next: 'fly', 'noclip', or 'walk' to land.
         *
         * @returns {string}
         */
        nextFlight() {
            return nextFlight();
        },

        /**
         * The states the activity allows.
         *
         * @returns {string[]}
         */
        getAllowedMovement() {
            return allowed.filter((state) => state === 'walk' || flight.allowed);
        },

        /** Remove every listener. */
        detach() {
            nav.dispose();
            widenavs.forEach((one) => one.dispose());
            listeners.forEach((remove) => remove());
            listeners.length = 0;
            motion.listening = false;
            motion.on = false;
            touches.clear();
            keys.clear();
        },
    };
};
