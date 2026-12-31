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
 * WebXR input of the built-in viewer: two controllers with a ray and a reticle, procedural grips,
 * hands drawn as spheres, select (objects, panel buttons, teleport to the floor), walking, flying and turning with
 * the thumbsticks, and squeeze to grab objects that can be picked up.
 *
 * Teleporting aims along a parabolic arc with a ring where it lands: on the room's walk mesh when it
 * has one (any level, with headroom above the landing), else on the floor plane y = 0 inside the
 * bounds. Each frame the ray tests only the pick targets (items, panels) and the arc only the walk
 * mesh or the plane, never the whole room model; the room model (getBlockers) is tested on select
 * and by one upward ray when the landing point moves. On a walk mesh the rig also follows the floor
 * under the head (room-scale walking up a ramp).
 *
 * Controller models are drawn here, not loaded: XRControllerModelFactory would fetch models from
 * a CDN, and the built-in viewer makes no external calls. The controller ray select follows
 * mod_gear's viewer.
 *
 * @module     vrroomruntime_builtin/xrinput
 * @copyright  2026 Boban Blagojevic
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {wallBetween} from 'vrroomruntime_builtin/arcwall';
import {isMet, meant} from 'vrroomruntime_builtin/exhibittools';
import {FLIGHT, SPEEDUP, USUAL, createThrottle, flightHeights, topSpeed} from 'vrroomruntime_builtin/flight';

/** @var {number} How far from the middle of somebody (m) a ray still meets the figure itself, not only the wide body round it. */
const FIGURE = 0.18;

/** Length of a ray that hits nothing (m). */
const RAY = 5;

/** Furthest distance a ray selects (m). */
const REACH = 30;

/** Thumbstick deflection to the side that begins to turn: a thumb that pushes ahead is never quite straight. */
const TURN_DEAD = 0.25;

/** How fast a stick pushed all the way to the side turns (degrees a second). */
const TURN_SPEED = 90;

/** Somebody who asks for less movement turns in steps (degrees): a push past TURN_ON, armed again under TURN_OFF. */
const TURN_ON = 0.6;
const TURN_OFF = 0.3;
const TURN_STEP = 30;

/** On the stick that turns, a push less than this share of the other axis is only the thumb's slant. */
const SLANT = 0.5;

/** Nearer than this (m) the dot of a ray is as small in the view as it is there: on the other hand's card it hid the button. */
const DOT_NEAR = 1.5;

/** Bounds are shrunk by this margin for teleports (m). */
const MARGIN = 0.3;

/** A hit at or below this height counts as the floor (m). */
const FLOOR = 0.05;

/** Segments of the teleport arc. */
const ARC_SEGMENTS = 20;

/** Launch speed of the teleport arc (m/s): about 10 m on the flat from hand height. */
const ARC_SPEED = 7;

/** Time step of one arc segment (s). */
const ARC_STEP = 0.075;

/** Gravity of the teleport arc (m/s²). */
const GRAVITY = 9.8;

/** Free height a landing point on a walk mesh needs above it (m). */
const HEADROOM = 1.8;

/** A landing point that moved less than this keeps its headroom answer (m). */
const HEADROOM_CACHE = 0.1;

/** @var {number} How long (ms) it is taken for true whether a wall stands before a thing the ray has met. */
const WALLED_EVERY = 100;

/**
 * @var {number} The wall before a landing is looked for once the hand has rested on it this long (ms), not while it sweeps: a
 *     look tests the whole room, too much for each frame of a headset. A jump always looks.
 */
const WALL_REST = 120;

/** Highest step the rig follows up or down under the head on a walk mesh (m), as controls' WALK_STEP. */
const STEP = 0.35;

/** The lower face button (A or X) of an xr-standard gamepad: the menu, wherever the hands are; held this long (s), the way out. */
const MENU_BUTTON = 4;
const MENU_HOLD = 2.5;

/** Time constant of the rig following the walk-mesh floor (s). */
const FLOORSMOOTH = 0.12;

/** The xr-standard gamepad button that toggles flight: B on the right controller, Y on the left. */
const FLY_BUTTON = 5;

/** The xr-standard thumbstick press: held while walking or flying, it is faster (Shift on a keyboard; flight.js topSpeed()). */
const STICK_BUTTON = 3;

/** Thumbstick deflection under which a stick does not fly or walk. */
const STICK_DEAD = 0.15;

/** Most the rig may lag behind the floor walked on (m), as controls' FLOORLAG. */
const FLOORLAG = 0.1;

/** @var {number} Index-thumb distance (m) that is a pinch, and the distance that ends it (mod_vrmakerspace's studio). */
export const PINCH_ON = 0.015;
export const PINCH_OFF = 0.025;

/** @var {number} Rays this far (degrees) off a controller's own find a handle too: a crank's knob is small from two metres. */
const ROUND = 1.5;

/** @var {number} How long (ms) and how strongly a controller buzzes at a notch of a handle or at a stop. */
const PULSE = 20;
const PULSE_STRENGTH = 0.3;

/** @var {number} After a pinch lets go of a thing, ms in which the hand's select (the same pinch) is not a click. */
const PINCH_SELECT_GAP = 400;

/**
 * Whether an object and all its ancestors are visible.
 *
 * @param {Object} object THREE.Object3D
 * @returns {boolean}
 */
const isShown = (object) => {
    let o = object;
    while (o) {
        if (o.visible === false) {
            return false;
        }
        o = o.parent;
    }
    return true;
};

/** @var {number} A pane of the room is clear when less than this of what is behind it is covered. */
const CLEAR = 0.6;

/**
 * Whether what a ray has met is a clear pane, a window's or a counter's.
 *
 * @param {Object} hit A hit of THREE.Raycaster.
 * @returns {boolean}
 */
const isPane = (hit) => {
    const {material} = hit.object;
    const met = Array.isArray(material) ? material[hit.face ? hit.face.materialIndex : 0] : material;
    return !!met && (met.transmission > 0 || (met.transparent === true && met.opacity < CLEAR));
};

/**
 * Every word in a value: its own, or in its lists and fields, but for the fields left out.
 *
 * @param {*} value
 * @param {string[]} without
 * @param {Set<string>} into
 * @returns {Set<string>}
 */
const wordsIn = (value, without, into) => {
    if (typeof value === 'string') {
        into.add(value);
    } else if (value && typeof value === 'object') {
        Object.keys(value).filter((key) => !without.includes(key)).forEach((key) => wordsIn(value[key], without, into));
    }
    return into;
};

/**
 * The models of a room that are only there to be seen (the light in a doorway): no task asks for them, no rule waits for them,
 * no talk asks whether they were used, they open and carry nothing, and are no tools and nothing that tools work on. What a
 * rule does to one (shows, hides, lights it) or who points at it or looks at it on their round doesn't count.
 *
 * @param {Object} doc The room.
 * @param {Object} graph Its tasks and rules.
 * @returns {string[]} Ids.
 */
export const sceneryOf = (doc, graph) => {
    const list = (value) => (Array.isArray(value) ? value : []);
    const asked = wordsIn({objectives: (graph || {}).objectives, rules: (graph || {}).rules}, ['actions'], new Set());
    wordsIn(list(doc.characters), ['point', 'look'], asked);
    return list(doc.interactables).filter((item) => item.kind === 'model' && !item.opens && !item.physics && !item.content
        && !['handle', 'held', 'button', 'tool', 'struck'].some((key) => item[key]) && !asked.has(item.id)).map((item) => item.id);
};

/**
 * Create the XR input of a rig.
 *
 * Options: getTargets() → Object3D[]; onSelect(object3d|null, controller) → true when handled
 * (null: the ray hit nothing); onTeleport(point); teleportAllowed() → bool (also allows
 * turning unless turnAllowed is given); turnAllowed() → bool (a 360° photo room allows
 * turning but no teleport); reach() → metres a ray selects (default 30); isFar(object) → one
 * selected from any distance; onGrabStart(itemid,
 * controller) → bool; onGrabEnd(itemid); onCarry(object, controller, point) → true when a physical thing took the squeeze
 * (carry.js); onLetGo(controller) (that squeeze, or a carrying pinch, ended); onPinch(point, anchor) → true when a
 * tracked hand's index-thumb pinch at point (world) took a physical thing, which then follows anchor; bounds
 * ({min, max} or a function returning them); camera (the camera inside the rig); onConnect(handedness, grip,
 * inputsource); onDisconnect(handedness);
 * walk() → the room's walk API or null (environment.createWalk); getBlockers() → Object3D[] that stop
 * a select ray and give headroom (the room model), tested on select only; getWalls() → Object3D[] that end a jump
 * (arcwall.js); usable(object3d) → whether a trigger does something with it, not only scenery; movement() → 'walk', 'fly'
 * or 'noclip'; flyStep(head, floor, move) → the move a flier may make (controls.js flyFrom(); none: all of it);
 * flight() → how one flies in this room (flight.js roomFlight(); none: as usual); reducedMotion() → bool;
 * scenery() → Object3D[] among the targets that are only there to be seen: a ray goes through them;
 * onHandle(holder, ray, beside, hand) → true when the squeeze or a tracked hand's pinch took a handle (handleholds.js take()),
 * onHandleMove(holder, ray, hand), onHandleEnd(holder), onHandlePoint(holder, ray or null) (a controller or hand that holds
 * nothing), inHand() → the Object3D of each handle that is held, isWorked(itemid) → whether a thing has a handle of its own and
 * is never picked up; a holder is xr0 or xr1, one for each hand;
 * onMenu() (the A or X button was pressed), onLeave() (it was held);
 * onFlyToggle() (the B or Y button was pressed). The sticks do the same on foot and in the air: the right one goes forward, back
 * and to either side, the way the head looks; the left one turns, smoothly, and goes up and down in the air (forward and back on
 * foot). A single controller goes forward and back and turns. Pressed in, a stick is faster.
 * walkAllowed() → bool; walkSpeed(fast) → m/s; walkStep(feet, dx, dz) → [x, y, z] where the feet get to
 * (controls.js walkFrom()); onWalk() (a stick begins to walk).
 *
 * @param {Object} THREE three.js namespace (with XRHandModelFactory).
 * @param {Object} renderer THREE.WebGLRenderer.
 * @param {Object} rig The group holding the camera.
 * @param {Object} options Options.
 * @returns {Object} XrInput {update(dt), isFast(), isRunning(), dispose(), releaseAll(), moveHeadTo(position, yawdeg), turn(deg),
 *     getGrip(handedness), getHands(), drawn(), getPose(), getRays(), pulse(holder, strength, ms),
 *     hideGrip(holder, hide)}
 */
export const createXrInput = (THREE, renderer, rig, options = {}) => {
    const raycaster = new THREE.Raycaster();
    const rotation = new THREE.Matrix4();
    const yaxis = new THREE.Vector3(0, 1, 0);
    const camera = options.camera || rig.children.find((c) => c.isCamera) || null;
    const handfactory = typeof THREE.XRHandModelFactory === 'function' ? new THREE.XRHandModelFactory() : null;
    const upray = new THREE.Raycaster();
    const up = new THREE.Vector3(0, 1, 0);
    const arcringgeometry = new THREE.RingGeometry(0.22, 0.28, 32).rotateX(-Math.PI / 2);
    const linegeometry = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -1)]);
    const reticlegeometry = new THREE.RingGeometry(0.012, 0.022, 24);
    const rimgeometry = new THREE.RingGeometry(0.008, 0.027, 24);
    const gripgeometry = new THREE.BoxGeometry(0.035, 0.035, 0.12);
    const entries = [];
    const removers = [];
    let disposed = false;

    const listen = (target, type, handler) => {
        target.addEventListener(type, handler);
        removers.push(() => target.removeEventListener(type, handler));
    };

    const getBounds = () => (typeof options.bounds === 'function' ? options.bounds() : options.bounds) || null;
    const getWalk = () => (typeof options.walk === 'function' ? options.walk() || null : null);
    const getBlockers = () => (typeof options.getBlockers === 'function' ? options.getBlockers() || [] : []);

    const getHead = () => {
        const head = new THREE.Vector3();
        if (camera) {
            camera.getWorldPosition(head);
        } else {
            rig.getWorldPosition(head);
        }
        return head;
    };

    const middle = new THREE.Vector3();
    // Where the headset has the head, in the rig's space: {position, quaternion} as of the last frame, or null before the first.
    let worn = null;
    // The same as three.js has just drawn it: before the first picture, and while the next room is made ready, the camera is where
    // it was on the screen, and nobody's eyes are there.
    let drawnhead = null;

    // Point a raycaster along a controller's ray.
    const aim = (entry, far) => {
        entry.controller.updateMatrixWorld(true);
        rotation.identity().extractRotation(entry.controller.matrixWorld);
        raycaster.ray.origin.setFromMatrixPosition(entry.controller.matrixWorld);
        raycaster.ray.direction.set(0, 0, -1).applyMatrix4(rotation);
        raycaster.near = 0;
        raycaster.far = far;
        // Sprites (the items' labels) are tested against the camera: without one, three's Sprite.raycast throws on
        // every frame, and the frame is never drawn (the headset then flickers) and nothing can be pointed at.
        raycaster.camera = camera || renderer.xr.getCamera();
    };

    // Whether a trigger does something with it (options.usable); the room itself (getBlockers) never.
    const isUsable = (object) => {
        if (typeof object.userData.vrroomPanelAction === 'string') {
            return true;
        }
        const blockers = getBlockers();
        for (let o = object; o; o = o.parent) {
            if (blockers.includes(o)) {
                return false;
            }
        }
        return typeof options.usable === 'function' && options.usable(object);
    };

    // Whether the room itself stands before what the ray has met. The room is large to look through: for the same thing ten times a
    // second at most.
    const isWalledOff = (entry, hit) => {
        const known = entry.walled;
        const now = Date.now();
        if (known && known.object === hit.object && now - known.at < WALLED_EVERY) {
            return known.is;
        }
        const {far} = raycaster;
        raycaster.far = hit.distance;
        const is = raycaster.intersectObjects(getBlockers(), true).some(({object}) => isShown(object) && !object.isSprite
            && !object.isLine && !object.isLineSegments);
        raycaster.far = far;
        entry.walled = {object: hit.object, at: now, is: is};
        return is;
    };

    // Of people the ray meets one behind the other: the first it is really held at, else the one it passes nearest to. Their bodies
    // for the ray are wide (userData.vrroomWide), so that one still hits them from afar; but what the ray really meets
    // behind them goes before somebody it only brushes, when it can be used: a panel's button, a door, a thing; not through a
    // wall, which stops the trigger's ray too.
    const heldAt = (hits, behind, entry) => {
        const {origin, direction} = raycaster.ray;
        const level = Math.hypot(direction.x, direction.z) || 1;
        const beside = (hit) => {
            middle.setFromMatrixPosition(hit.object.matrixWorld).sub(origin);
            return Math.abs(middle.x * direction.z - middle.z * direction.x) / level;
        };
        const held = hits.find((hit) => beside(hit) <= FIGURE);
        const met = !held && behind && isUsable(behind.object) && !isWalledOff(entry, behind) ? behind : null;
        return held || met
            || hits.reduce((best, hit) => (beside(hit) < beside(best) ? hit : best));
    };

    // The first visible thing a controller's ray hits (sprites are see-through); with blockers the room model too.
    const cast = (entry, far, withblockers = false) => {
        aim(entry, options.isFar ? Infinity : far);
        const targets = (options.getTargets ? options.getTargets() : []).concat(withblockers ? getBlockers() : []);
        const scenery = options.scenery ? options.scenery() : [];
        const seen = scenery.length ? targets.filter((target) => !scenery.includes(target)) : targets;
        const isIn = (object, whole) => object === whole || (!!object.parent && isIn(object.parent, whole));
        // One points past the handle in one's hand, never at it.
        const inhand = entry.handling && options.inHand ? options.inHand() : [];
        const hits = raycaster.intersectObjects(seen, true)
            .filter((hit) => isMet(hit) && !hit.object.isSprite && !hit.object.isLine && !hit.object.isLineSegments
                && !inhand.some((handle) => isIn(hit.object, handle)));
        // Past the ray's reach only a thing marked as one reached from afar, and only when it is what comes first there.
        const beyond = hits.findIndex((hit) => hit.distance > far);
        if (beyond >= 0) {
            hits.splice(beyond + (options.isFar(hits[beyond].object) ? 1 : 0));
        }
        if (hits.length && hits[0].object.userData.vrroomXray) {
            // An exhibit's layer made see-through: what is in it is meant.
            const whole = seen.find((target) => isIn(hits[0].object, target));
            return meant(hits.filter((hit) => isIn(hit.object, whole)));
        }
        // One talks through a window, as with a mouse: clear panes of the room before a person do not count.
        const pastglass = withblockers ? hits.findIndex((hit) => !isPane(hit) || !getBlockers().some((room) =>
            isIn(hit.object, room))) : 0;
        if (pastglass > 0 && hits[pastglass].object.userData.vrroomWide) {
            hits.splice(0, pastglass);
        }
        const solid = hits.findIndex((hit) => !hit.object.userData.vrroomWide);
        const people = solid < 0 ? hits : hits.slice(0, solid);
        return people.length ? heldAt(people, hits[solid], entry) : hits[0] || null;
    };

    /**
     * The ray of a controller.
     *
     * @param {Object} entry Controller entry.
     * @returns {Object} THREE.Ray
     */
    const rayOf = (entry) => {
        aim(entry, REACH);
        return raycaster.ray.clone();
    };

    // Rays round it.
    const besideRay = (entry) => {
        const {origin} = rayOf(entry);
        const off = Math.tan(ROUND * Math.PI / 180);
        return Array.from({length: 6}, (_, i) => new THREE.Ray(origin.clone(), new THREE.Vector3(off * Math.cos(i * Math.PI / 3),
            off * Math.sin(i * Math.PI / 3), -1).normalize().applyMatrix4(rotation)));
    };

    // The hand of a controller: where one holds it (its grip), which is not where its ray starts; a tracked hand's pinch.
    const handOf = (entry, most = Infinity) => {
        const pinch = !!entry.source && !!entry.source.hand;
        const held = !!entry.source && !!entry.source.gripSpace;
        const object = pinch ? entry.pinch.anchor : (held && entry.grip) || entry.controller;
        object.updateWorldMatrix(true, false);
        return {place: new THREE.Vector3().setFromMatrixPosition(object.matrixWorld),
            turn: object.getWorldQuaternion(new THREE.Quaternion()), most: most, pinch: pinch};
    };

    // The middle of the palm: a controller's grip is there; of a tracked hand it is the joint before the middle finger.
    const palmJoint = (entry) => (entry.source && entry.source.hand && entry.hand.joints
        ? entry.hand.joints['middle-finger-metacarpal'] || null : null);
    const palmOf = (entry) => {
        const joint = palmJoint(entry);
        return joint ? joint.getWorldPosition(new THREE.Vector3()) : handOf(entry).place;
    };
    // Whether the headset knows where a hand is now.
    const isSeen = (entry) => entry.controller.visible && (!entry.source.hand || (!!palmJoint(entry) && palmJoint(entry).visible));

    /**
     * Take a handle with this hand.
     *
     * @param {Object} entry Controller entry.
     * @param {number} most Something else is met on the ray this far off (m).
     * @returns {boolean} Whether there was one.
     */
    const takeHandle = (entry, most) => {
        if (!options.onHandle) {
            return false;
        }
        // (Beside the ray only where the ray itself meets nothing to take.)
        const beside = most === Infinity ? besideRay(entry) : [];
        entry.handling = !!options.onHandle(entry.holder, rayOf(entry), beside, handOf(entry, most));
        return entry.handling;
    };

    const dropHandle = (entry) => {
        if (entry.handling) {
            entry.handling = false;
            options.onHandleEnd(entry.holder);
        }
    };

    // Once a frame: a held handle follows the hand, a free hand lights up what it could take.
    const leadHandle = (entry) => {
        if (!options.onHandle) {
            return;
        }
        if (entry.handling) {
            options.onHandleMove(entry.holder, rayOf(entry), handOf(entry));
        } else {
            options.onHandlePoint(entry.holder, entry.pointer && !entry.grabbed && !entry.carrying && !entry.pinch.carrying
                && !entry.source.hand ? rayOf(entry) : null);
        }
    };

    const inBounds = (point) => {
        const bounds = getBounds();
        if (!bounds) {
            return true;
        }
        return point.x >= bounds.min[0] + MARGIN && point.x <= bounds.max[0] - MARGIN &&
            point.z >= bounds.min[2] + MARGIN && point.z <= bounds.max[2] - MARGIN;
    };

    const teleportAllowed = () => !!(options.teleportAllowed && options.teleportAllowed());

    /**
     * Whether a walk-mesh landing point has HEADROOM free above it: one upward ray against the room
     * model, asked again only when the point moved HEADROOM_CACHE or more.
     *
     * @param {Object} entry Controller entry.
     * @param {Object} point THREE.Vector3.
     * @returns {boolean}
     */
    const headroomFree = (entry, point) => {
        const cache = entry.headroom;
        if (cache && cache.point.distanceTo(point) < HEADROOM_CACHE) {
            return cache.free;
        }
        const blockers = getBlockers();
        let free = true;
        if (blockers.length) {
            upray.ray.origin.set(point.x, point.y + 0.1, point.z);
            upray.ray.direction.copy(up);
            upray.near = 0;
            upray.far = HEADROOM - 0.1;
            upray.camera = camera || renderer.xr.getCamera();
            free = !upray.intersectObjects(blockers, true).some((hit) => isShown(hit.object) && !hit.object.isSprite);
        }
        entry.headroom = {point: point.clone(), free: free};
        return free;
    };

    /**
     * End a controller's arc at a wall that stands before its landing.
     *
     * @param {Object} entry Controller entry (its arc points are cut).
     * @param {number} count The points the arc has.
     * @param {Object} landing THREE.Vector3
     * @param {boolean} sure Look afresh, however short ago the last time was.
     * @returns {Object|null} {count, point (THREE.Vector3)}, or null when no wall is in the way.
     */
    const cutAtWall = (entry, count, landing, sure) => {
        const known = entry.wall;
        const now = Date.now();
        const moved = !!known && known.landing.distanceTo(landing) >= HEADROOM_CACHE;
        if (moved && !(entry.resting && entry.resting.at.distanceTo(landing) < HEADROOM_CACHE)) {
            entry.resting = {at: landing.clone(), since: now};
        }
        if (sure || !known || (moved && now - entry.resting.since >= WALL_REST)) {
            const head = (camera || renderer.xr.getCamera()).getWorldPosition(new THREE.Vector3());
            const walk = getWalk();
            const under = walk && typeof walk.heightAt === 'function' ? walk.heightAt(head.x, head.z, rig.position.y, STEP) : null;
            const feet = head.clone().setY(Number.isFinite(under) ? under : rig.position.y);
            const far = wallBetween(THREE, options.getWalls ? options.getWalls() : [], feet, landing, camera);
            entry.wall = {landing: landing.clone(), feet: feet, far: far};
            entry.resting = null;
        }
        const {feet, far} = entry.wall;
        if (far === null || entry.wall.landing.distanceTo(landing) >= HEADROOM_CACHE) {
            // (While the hand sweeps, what was found for another landing says nothing about this one.)
            return null;
        }
        const points = entry.arcpoints;
        const along = (p) => Math.hypot(p.x - feet.x, p.z - feet.z);
        for (let i = 1; i < count; i++) {
            const before = along(points[i - 1]);
            const after = along(points[i]);
            if (after >= far) {
                const part = after > before ? Math.max(0, (far - before) / (after - before)) : 0;
                points[i].lerpVectors(points[i - 1], points[i], part);
                return {count: i + 1, point: points[i].clone()};
            }
        }
        return {count: count, point: points[count - 1].clone()};
    };

    /**
     * Where an arc that lands nowhere would come down, were there floor: behind the outside wall of a room there is none.
     *
     * @param {Object[]} points THREE.Vector3
     * @param {number} count How many of them the arc has.
     * @returns {Object|null} THREE.Vector3
     */
    const comesDown = (points, count) => {
        const floor = rig.position.y;
        for (let i = 1; i < count; i++) {
            const above = points[i - 1].y - floor;
            const below = floor - points[i].y;
            if (above >= 0 && below > 0) {
                return points[i - 1].clone().lerp(points[i], above / (above + below));
            }
        }
        return null;
    };

    /**
     * The teleport arc of a controller: ARC_SEGMENTS segments of a throw at ARC_SPEED along the ray,
     * ending where it first lands on the walk mesh (or the y = 0 plane without one).
     *
     * @param {Object} entry Controller entry (its arc points are filled in).
     * @param {boolean} [sure] For the jump itself: the wall is looked for afresh.
     * @returns {Object} {count (points used), landing (THREE.Vector3|null), valid, wall (THREE.Vector3|null: where a wall
     *     ends it)}
     */
    const computeArc = (entry, sure = false) => {
        aim(entry, REACH);
        const origin = raycaster.ray.origin;
        const velocity = raycaster.ray.direction.clone().multiplyScalar(ARC_SPEED);
        const points = entry.arcpoints;
        const walk = getWalk();
        let count = ARC_SEGMENTS + 1;
        let landing = null;
        for (let i = 0; i <= ARC_SEGMENTS; i++) {
            const t = i * ARC_STEP;
            points[i].set(origin.x + velocity.x * t, origin.y + velocity.y * t - GRAVITY * t * t / 2, origin.z + velocity.z * t);
            if (i === 0) {
                continue;
            }
            const a = points[i - 1];
            const b = points[i];
            if (walk) {
                const hit = walk.intersectSegment(a, b);
                if (hit) {
                    landing = hit.point;
                }
            } else if (a.y >= 0 && b.y < 0) {
                landing = a.clone().lerp(b, a.y / (a.y - b.y));
            }
            if (landing) {
                b.copy(landing);
                count = i + 1;
                break;
            }
        }
        // A landing on a staircase offers its far end instead (options.retargetLanding: [x, y, z] → the landing).
        if (landing && typeof options.retargetLanding === 'function') {
            const far = options.retargetLanding([landing.x, landing.y, landing.z]);
            if (Array.isArray(far)) {
                landing = new THREE.Vector3(far[0], far[1], far[2]);
                points[count - 1].copy(landing);
            }
        }
        const goal = landing || comesDown(points, count);
        const wall = goal ? cutAtWall(entry, count, goal, sure) : null;
        const valid = !!landing && !wall && inBounds(landing) && (!walk || headroomFree(entry, landing));
        return {count: wall ? wall.count : count, landing: landing, valid: valid, wall: wall ? wall.point : null};
    };

    /**
     * Draw a controller's teleport arc and landing ring (in the rig's space), or hide them.
     *
     * @param {Object} entry Controller entry.
     * @param {Object|null} arc computeArc() result, or null to hide.
     */
    const drawArc = (entry, arc) => {
        if (!arc) {
            entry.arc.visible = false;
            entry.arcring.visible = false;
            return;
        }
        rig.updateMatrixWorld(true);
        const attribute = entry.arc.geometry.attributes.position;
        const local = new THREE.Vector3();
        for (let i = 0; i < arc.count; i++) {
            local.copy(entry.arcpoints[i]);
            rig.worldToLocal(local);
            attribute.setXYZ(i, local.x, local.y, local.z);
        }
        attribute.needsUpdate = true;
        entry.arc.geometry.setDrawRange(0, arc.count);
        // At a wall it keeps its colour and ends there, with a dot on the wall: so far, and no further.
        entry.arc.material.color.set(arc.valid || arc.wall ? 0x7fd4ff : 0xff6b6b);
        entry.arc.material.opacity = arc.valid || arc.wall ? 0.9 : 0.5;
        if (arc.wall) {
            entry.reticle.position.copy(entry.controller.worldToLocal(arc.wall.clone()));
            entry.reticle.scale.setScalar(1);
            entry.reticle.visible = true;
        }
        entry.arc.visible = true;
        if (arc.valid) {
            local.copy(arc.landing);
            local.y += 0.02;
            rig.worldToLocal(local);
            entry.arcring.position.copy(local);
            entry.arcring.visible = true;
        } else {
            entry.arcring.visible = false;
        }
    };

    // Flight: options.movement() → 'walk' | 'fly' | 'noclip'; the B or Y button calls onFlyToggle().
    const getFlight = () => (typeof options.flight === 'function' && options.flight()) || USUAL;
    const isFlying = () => typeof options.movement === 'function' && options.movement() !== 'walk' && teleportAllowed();

    /**
     * The B / Y face button (xr-standard button 5) toggles flight, on the press.
     *
     * @param {Object} entry Controller entry.
     * @param {Object} gamepad Its Gamepad.
     */
    const flyButton = (entry, gamepad) => {
        const button = gamepad.buttons && gamepad.buttons.length > FLY_BUTTON ? gamepad.buttons[FLY_BUTTON] : null;
        const pressed = !!(button && button.pressed);
        if (pressed && !entry.flypressed && teleportAllowed() && typeof options.onFlyToggle === 'function') {
            options.onFlyToggle();
        }
        entry.flypressed = pressed;
    };

    /**
     * The A / X face button calls the menu when it is let go, and leaves the headset's view when it is held: a way out that needs
     * nothing to be seen.
     *
     * @param {Object} entry Controller entry.
     * @param {Object} gamepad Its Gamepad.
     * @param {number} dt Seconds.
     */
    const menuButton = (entry, gamepad, dt) => {
        const button = gamepad.buttons && gamepad.buttons.length > MENU_BUTTON ? gamepad.buttons[MENU_BUTTON] : null;
        const was = entry.menuheld;
        if (button && button.pressed) {
            entry.menuheld = was + Math.min(0.1, dt);
            if (was < MENU_HOLD && entry.menuheld >= MENU_HOLD && options.onLeave) {
                api.pulse(entry.holder);
                options.onLeave();
            }
            return;
        }
        entry.menuheld = 0;
        if (was > 0 && was < MENU_HOLD && options.onMenu) {
            options.onMenu();
        }
    };

    // The way ahead while a stick is pushed, in the rig's space (radians), or null. It is where the head looked as the stick was
    // pushed and turns with the body only: the head is free to look round on the way.
    let course = null;
    // How fast one flies now, and whether the next push to the side turns a step (turnStick()).
    const throttle = createThrottle(SPEEDUP.headset);
    let turnready = true;

    /**
     * The way ahead, level.
     *
     * @returns {Object} THREE.Vector3, one long
     */
    const wayAhead = () => {
        if (course === null) {
            const looks = camera.getWorldDirection(new THREE.Vector3());
            if (Math.hypot(looks.x, looks.z) < 0.2) {
                // Straight up or down: the top of the head says which way is ahead.
                const down = looks.y < 0 ? 1 : -1;
                looks.setFromMatrixColumn(camera.matrixWorld, 1).multiplyScalar(down);
            }
            course = Math.atan2(-looks.x, -looks.z) - rig.rotation.y;
        }
        const yaw = course + rig.rotation.y;
        return new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
    };

    /**
     * What the sticks ask for, both hands together.
     *
     * @returns {Object} {aside, ahead (-1 to 1, together no longer than 1), rise (up, flying), turn (to the right), turner (the
     *     entry whose stick turns, or null), faster (a stick that moves is pressed in)}
     */
    const readSticks = () => {
        const sticks = entries.filter((entry) => entry.source && entry.pointer && entry.source.gamepad).map((entry) => {
            const {axes = [], buttons = []} = entry.source.gamepad;
            const [x, y] = axes.length >= 4 ? [axes[2], axes[3]] : [axes[0] || 0, axes[1] || 0];
            return {entry: entry, left: entry.source.handedness === 'left', x: x, y: y,
                pressed: !!(buttons[STICK_BUTTON] && buttons[STICK_BUTTON].pressed)};
        });
        const asked = {aside: 0, ahead: 0, rise: 0, turn: 0, turner: null, faster: false};
        const goer = sticks.find((stick) => !stick.left) || sticks[0];
        const turner = sticks.find((stick) => stick !== goer) || goer;
        if (!goer) {
            return asked;
        }
        const alone = goer === turner;
        // Straight, for the thumb's slant, on a stick that turns too.
        const straight = ({x, y}) => (Math.abs(y) > STICK_DEAD && Math.abs(y) > SLANT * Math.abs(x) ? -y : 0);
        const far = Math.hypot(goer.x, goer.y);
        if (alone) {
            asked.ahead = straight(goer);
        } else if (far > STICK_DEAD) {
            asked.aside = goer.x / Math.max(1, far);
            asked.ahead = -goer.y / Math.max(1, far);
        }
        const other = alone ? 0 : straight(turner);
        if (isFlying()) {
            asked.rise = other;
        } else if (!asked.aside && !asked.ahead) {
            asked.ahead = other;
        }
        // Where nobody goes anywhere (a 360° photo), either stick turns.
        const turns = !teleportAllowed() && Math.abs(goer.x) > Math.abs(turner.x) ? goer : turner;
        asked.turner = turns.entry;
        asked.turn = Math.abs(turns.x) > SLANT * Math.abs(turns.y) ? turns.x : 0;
        asked.faster = (goer.pressed && far > STICK_DEAD) || (turner.pressed && !!other);
        return asked;
    };

    /**
     * Turn with the stick: smoothly, faster the further it is pushed; in steps for somebody who asks for less movement.
     *
     * @param {Object} asked readSticks()
     * @param {number} dt Seconds.
     */
    const turnStick = (asked, dt) => {
        const push = Math.abs(asked.turn);
        if (!asked.turner || !turnAllowed()) {
            return;
        }
        if (typeof options.reducedMotion === 'function' && options.reducedMotion()) {
            if (turnready && push > TURN_ON) {
                turnready = false;
                api.turn(-Math.sign(asked.turn) * TURN_STEP);
            } else if (push < TURN_OFF) {
                turnready = true;
            }
            return;
        }
        if (push > TURN_DEAD) {
            const share = Math.min(1, (push - TURN_DEAD) / (1 - TURN_DEAD));
            api.turn(-Math.sign(asked.turn) * share * TURN_SPEED * Math.min(0.1, dt));
        }
    };

    /**
     * Fly with the sticks: level, the way the head looked as the stick was pushed, and to either side; and up and down.
     * Kept inside the flight box; what stops a flier is asked of options.flyStep (controls.js flyFrom()).
     *
     * @param {Object} asked readSticks()
     * @param {number} dt Seconds.
     */
    const flySticks = (asked, dt) => {
        const seconds = Math.min(0.1, Math.max(0, dt));
        const gentle = typeof options.reducedMotion === 'function' && !!options.reducedMotion();
        const level = !!(asked.aside || asked.ahead);
        const step = throttle.step(seconds, isFlying() && (level || !!asked.rise), topSpeed(getFlight(), asked.faster, gentle))
            * seconds;
        if (!camera || !isFlying()) {
            return;
        }
        const ahead = level ? wayAhead() : new THREE.Vector3();
        const wants = [(ahead.x * asked.ahead - ahead.z * asked.aside) * step, asked.rise * step,
            (ahead.z * asked.ahead + ahead.x * asked.aside) * step];
        // Asked in each frame: the visitor carries their head about by themselves too.
        const move = typeof options.flyStep === 'function' ? options.flyStep(getHead().toArray(), rig.position.y, wants) : wants;
        if (!level && !asked.rise) {
            return;
        }
        rig.position.add(new THREE.Vector3(...move));
        clampFlight();
        rig.updateMatrixWorld(true);
    };

    // Whether a stick walks now, and whether faster.
    let walking = false;
    let running = false;

    /**
     * Walk with the sticks, the way the head looked as they were pushed; walls, people and the floor's edge stop it.
     *
     * @param {Object} asked readSticks()
     * @param {number} dt Seconds.
     */
    const walkSticks = (asked, dt) => {
        const may = typeof options.walkStep === 'function' && !isFlying() && teleportAllowed()
            && (typeof options.walkAllowed !== 'function' || !!options.walkAllowed());
        const far = may ? Math.min(1, Math.hypot(asked.aside, asked.ahead)) : 0;
        const was = walking;
        walking = far > STICK_DEAD;
        running = walking && asked.faster;
        if (!walking || !camera) {
            return;
        }
        if (!was && options.onWalk) {
            options.onWalk();
        }
        const ahead = wayAhead();
        const step = (far - STICK_DEAD) / (1 - STICK_DEAD) / far * options.walkSpeed(asked.faster) * Math.min(0.1, Math.max(0, dt));
        const head = getHead();
        const [x, y, z] = options.walkStep([head.x, rig.position.y, head.z],
            (ahead.x * asked.ahead - ahead.z * asked.aside) * step, (ahead.z * asked.ahead + ahead.x * asked.aside) * step);
        rig.position.x += x - head.x;
        rig.position.z += z - head.z;
        // The floor is followed softly (followFloor()), but never far behind: on stairs taken at a run it would be lost.
        rig.position.y = Math.min(y + FLOORLAG, Math.max(y - FLOORLAG, rig.position.y));
        rig.updateMatrixWorld(true);
    };

    /** Keep the rig inside the flight box of the current movement state. */
    const clampFlight = () => {
        const noclip = options.movement() === 'noclip';
        const bounds = getBounds();
        if (bounds) {
            const grow = noclip ? FLIGHT.walls : 0;
            rig.position.x = Math.min(bounds.max[0] + grow, Math.max(bounds.min[0] - grow, rig.position.x));
            rig.position.z = Math.min(bounds.max[2] + grow, Math.max(bounds.min[2] - grow, rig.position.z));
        }
        const [low, high] = flightHeights(noclip, bounds, getFlight());
        rig.position.y = Math.min(high, Math.max(low, rig.position.y));
    };

    /**
     * On a walk mesh, ease the rig's floor to the walk floor under the head (within a step).
     *
     * @param {number} dt Seconds.
     */
    const followFloor = (dt) => {
        const walk = getWalk();
        if (!walk || !teleportAllowed() || isFlying()) {
            return;
        }
        const head = getHead();
        const floor = walk.heightAt(head.x, head.z, rig.position.y, STEP);
        if (floor === null || Math.abs(floor - rig.position.y) < 1e-3) {
            return;
        }
        rig.position.y += (floor - rig.position.y) * (1 - Math.exp(-Math.min(0.1, dt) / FLOORSMOOTH));
        rig.updateMatrixWorld(true);
    };

    const turnAllowed = () => (typeof options.turnAllowed === 'function' ? !!options.turnAllowed() : teleportAllowed());
    const reach = () => {
        const value = typeof options.reach === 'function' ? Number(options.reach()) : NaN;
        return Number.isFinite(value) && value > 0 ? value : REACH;
    };

    /**
     * Draw one controller's ray and reticle on what it points at, or the teleport arc when it
     * points at nothing and teleporting is allowed.
     *
     * @param {Object} entry The controller entry.
     * @returns {Object|null} What it points at.
     */
    const aimEntry = (entry) => {
        const met = cast(entry, reach());
        // (A thing far off lies behind the room more often than not.)
        const hit = met && met.distance > reach() && isWalledOff(entry, met) ? null : met;
        if (hit) {
            const shown = Math.min(hit.distance, reach());
            entry.line.visible = true;
            entry.line.scale.z = shown;
            entry.reticle.position.set(0, 0, -shown + 0.005);
            entry.reticle.scale.setScalar(Math.max(0.1, Math.min(1, shown / DOT_NEAR)));
            entry.reticle.visible = true;
            drawArc(entry, null);
        } else if (entry.handling) {
            // At its handle, and at nothing else: no ray, and nowhere to jump to.
            entry.line.visible = false;
            entry.reticle.visible = false;
            drawArc(entry, null);
        } else if (teleportAllowed()) {
            // Nothing to point at: the teleport arc instead of the ray.
            entry.line.visible = false;
            entry.reticle.visible = false;
            drawArc(entry, computeArc(entry));
        } else {
            entry.line.visible = true;
            entry.line.scale.z = RAY;
            entry.reticle.visible = false;
            drawArc(entry, null);
        }
        return hit ? hit.object : null;
    };

    const api = {
        /**
         * Whether the visitor flies faster now than one does in a usual room: the edge of the view is dimmed then, as on a ride.
         *
         * @returns {boolean}
         */
        isFast() {
            return isFlying() && getFlight().speed > FLIGHT.speed && throttle.now() > FLIGHT.speed;
        },

        /** @returns {boolean} Whether a stick pressed in walks the visitor now: the edge of the view is dimmed then too. */
        isRunning: () => running,

        /**
         * Move the rig so the head is above a floor point, optionally facing a yaw; the rig's floor
         * goes to the point's y (0 when it has none).
         *
         * @param {number[]} position [x, y, z]
         * @param {number|null} yawdeg Yaw in degrees, or null to keep the facing.
         */
        moveHeadTo(position, yawdeg) {
            // A room made ready sets the camera as on a screen (controls.js setBounds()): the head is where it was worn last.
            if (worn) {
                camera.position.copy(worn.position);
                camera.quaternion.copy(worn.quaternion);
                camera.updateMatrix();
            }
            if (yawdeg !== null && yawdeg !== undefined && Number.isFinite(Number(yawdeg)) && camera) {
                const dir = camera.getWorldDirection(new THREE.Vector3());
                const current = Math.atan2(-dir.x, -dir.z);
                api.turn((Number(yawdeg) * Math.PI / 180 - current) * 180 / Math.PI);
            }
            const head = getHead();
            rig.position.x += Number(position[0]) - head.x;
            rig.position.z += Number(position[2]) - head.z;
            const floor = Number(position[1]);
            rig.position.y = Number.isFinite(floor) ? floor : 0;
            rig.updateMatrixWorld(true);
        },

        /**
         * Turn the rig around the head.
         *
         * @param {number} deg Degrees, positive turns left.
         */
        turn(deg) {
            const angle = Number(deg) * Math.PI / 180;
            if (!Number.isFinite(angle) || angle === 0) {
                return;
            }
            const head = getHead();
            head.y = rig.position.y;
            const offset = rig.position.clone().sub(head).applyAxisAngle(yaxis, angle);
            rig.position.copy(head).add(offset);
            rig.rotation.y += angle;
            rig.updateMatrixWorld(true);
        },

        /**
         * The grip of a hand, when that controller is connected.
         *
         * @param {string} handedness 'left' or 'right'.
         * @returns {Object|null}
         */
        getGrip(handedness) {
            const entry = entries.find((e) => e.source && e.source.handedness === handedness);
            return entry ? entry.grip : null;
        },

        /**
         * The controllers and tracked hands that are there now (a tap on a screen or a passing pinch is none).
         *
         * @returns {Object[]} [{handedness, grip (what a board can hang on: the grip, a bare hand's wrist, which has no grip),
         *     bare, seen (whether the headset sees it now)}]
         */
        getHands: () => entries.filter((e) => e.source && e.pointer).map((e) => {
            const wrist = e.source.hand && e.hand.joints ? e.hand.joints.wrist : null;
            const on = wrist || e.grip;
            return {handedness: e.source.handedness, grip: on, bare: !!wrist, seen: on.visible && (!wrist || e.hand.visible)};
        }),

        /** A picture has been drawn from the head: three.js has put the headset's place on the camera for it. */
        drawn() {
            drawnhead = {position: camera.position.clone(), quaternion: camera.quaternion.clone()};
        },

        /**
         * How one stands, in one's own space (the rig's, its floor at 0): for what is seen in how a head and hands move.
         *
         * @returns {Object|null} {eyes: [x, y, z], ahead: [x, z] (where the head looks over the floor, one long), hands: [{at:
         *     [x, y, z], side (left or right, '' when not known), holds: the Object3D that things in this hand go with (carry.js),
         *     busy (it holds a thing or a handle), grip: the Object3D that is where the hand is, joints: of a tracked hand, or
         *     null}]}; null while the head is not known
         */
        getPose() {
            if (!drawnhead) {
                return null;
            }
            const look = new THREE.Vector3(0, 0, -1).applyQuaternion(drawnhead.quaternion);
            if (Math.hypot(look.x, look.z) < 0.3) {
                // Straight down or up: the top of the head says where ahead is.
                look.set(0, look.y < 0 ? 1 : -1, 0).applyQuaternion(drawnhead.quaternion);
            }
            const far = Math.hypot(look.x, look.z) || 1;
            return {eyes: drawnhead.position.toArray(), ahead: [look.x / far, look.z / far],
                hands: entries.filter((entry) => entry.source && isSeen(entry)).map((entry) => ({
                    at: rig.worldToLocal(palmOf(entry)).toArray(),
                    side: ['left', 'right'].includes(entry.source.handedness) ? entry.source.handedness : '',
                    grip: entry.source.gripSpace ? entry.grip : entry.controller,
                    // What it points with: a hand's own space leans up from there, as a stick does in a fist.
                    points: entry.controller,
                    joints: entry.source.hand ? entry.hand.joints || null : null,
                    holds: entry.pinch.carrying ? entry.pinch.anchor : entry.controller,
                    holder: entry.holder,
                    // (A tracked hand without a pad of buttons presses halfway.)
                    trigger: triggerOf(entry),
                    busy: !!(entry.grabbed || entry.carrying || entry.pinch.carrying || entry.handling)}))};
        },

        /**
         * The rays of the connected controllers, in world space (the person menu's pointing).
         *
         * @returns {Object[]} THREE.Ray
         */
        getRays() {
            return entries.filter((e) => e.source).map((e) => {
                e.controller.updateMatrixWorld();
                const origin = new THREE.Vector3().setFromMatrixPosition(e.controller.matrixWorld);
                const direction = new THREE.Vector3(0, 0, -1).transformDirection(e.controller.matrixWorld);
                return new THREE.Ray(origin, direction);
            });
        },

        /**
         * Something else takes the place of the controller that is drawn in the hand, or no longer does.
         *
         * @param {string} holder xr0 or xr1.
         * @param {boolean} hide
         */
        hideGrip(holder, hide) {
            const entry = entries.find((e) => e.holder === holder);
            if (entry) {
                entry.replaced = hide;
                entry.gripmesh.visible = !hide && !!entry.source && entry.pointer && !entry.source.hand;
            }
        },

        /**
         * A short buzz of the controller that holds a handle: a notch, a stop. (A tracked hand has none.)
         *
         * @param {string} holder xr0 or xr1.
         * @param {number} [strength] 0 to 1.
         * @param {number} [ms]
         */
        pulse(holder, strength = PULSE_STRENGTH, ms = PULSE) {
            const entry = entries.find((e) => e.holder === holder);
            const pad = entry && entry.source ? entry.source.gamepad : null;
            const buzzer = pad && Array.isArray(pad.hapticActuators) ? pad.hapticActuators[0] : null;
            if (buzzer && typeof buzzer.pulse === 'function') {
                Promise.resolve(buzzer.pulse(strength, ms)).catch(() => undefined);
            }
        },

        /** Put every held object back into its room, and let go of every handle. */
        releaseAll() {
            drawnhead = null;
            entries.forEach((entry) => {
                entry.menuheld = 0;
                dropHandle(entry);
                release(entry);
            });
        },

        /**
         * Update rays and reticles, and go where the sticks say.
         *
         * @param {number} dt Seconds since the last frame.
         */
        update(dt) {
            if (disposed || !(dt >= 0)) {
                return;
            }
            if (camera) {
                worn = {position: camera.position.clone(), quaternion: camera.quaternion.clone()};
            }
            followFloor(dt);
            const pointed = [];
            entries.forEach((entry) => {
                readPinch(entry);
                if (entry.source) {
                    leadHandle(entry);
                }
                if (!entry.source || !entry.pointer) {
                    entry.menuheld = 0;
                    entry.reticle.visible = false;
                    drawArc(entry, null);
                    return;
                }
                if (entry.source.gamepad) {
                    menuButton(entry, entry.source.gamepad, dt);
                }
                if (entry.handling && entry.source.hand) {
                    // The hand is at its handle: no ray, and nowhere to jump to.
                    entry.line.visible = false;
                    entry.reticle.visible = false;
                    drawArc(entry, null);
                    return;
                }
                const object = aimEntry(entry);
                if (object) {
                    pointed.push(object);
                }
                if (entry.source.gamepad && !entry.handling) {
                    flyButton(entry, entry.source.gamepad);
                }
            });
            const asked = readSticks();
            if (!asked.aside && !asked.ahead) {
                // The next push of a stick goes where the head looks then.
                course = null;
            }
            turnStick(asked, dt);
            flySticks(asked, dt);
            walkSticks(asked, dt);
            if (options.onPoint) {
                options.onPoint(pointed);
            }
        },

        /** Remove the controllers, grips and hands from the rig and release everything. */
        dispose() {
            if (disposed) {
                return;
            }
            api.releaseAll();
            disposed = true;
            removers.forEach((remove) => remove());
            removers.length = 0;
            entries.forEach((entry) => {
                rig.remove(entry.arc);
                rig.remove(entry.arcring);
                rig.remove(entry.pinch.anchor);
                entry.arc.geometry.dispose();
                entry.arc.material.dispose();
                entry.arcring.material.dispose();
                entry.controller.remove(entry.line);
                entry.controller.remove(entry.reticle);
                entry.grip.remove(entry.gripmesh);
                if (entry.handmodel) {
                    entry.hand.remove(entry.handmodel);
                }
                [entry.controller, entry.grip, entry.hand].forEach((o) => {
                    if (o.parent === rig) {
                        rig.remove(o);
                    }
                });
                entry.line.material.dispose();
                entry.reticle.material.dispose();
                entry.reticle.children.forEach((rim) => rim.material.dispose());
                entry.gripmesh.material.dispose();
            });
            linegeometry.dispose();
            reticlegeometry.dispose();
            rimgeometry.dispose();
            gripgeometry.dispose();
            arcringgeometry.dispose();
            entries.length = 0;
        },
    };

    const release = (entry) => {
        const grabbed = entry.grabbed;
        if (!grabbed) {
            return;
        }
        entry.grabbed = null;
        if (grabbed.parent && grabbed.parent.parent) {
            grabbed.parent.attach(grabbed.object);
            // Nothing falls through the floor.
            grabbed.object.position.y = Math.max(grabbed.object.position.y, FLOOR);
        } else if (grabbed.object.parent) {
            grabbed.object.parent.remove(grabbed.object);
        }
        if (options.onGrabEnd) {
            options.onGrabEnd(grabbed.id);
        }
    };

    /**
     * A pinch has opened: what it held is let go.
     *
     * @param {Object} entry
     */
    const openPinch = (entry) => {
        const {pinch} = entry;
        if (entry.handling) {
            pinch.ended = Date.now();
            dropHandle(entry);
        }
        if (pinch.carrying) {
            pinch.carrying = false;
            pinch.ended = Date.now();
            if (options.onLetGo) {
                options.onLetGo(pinch.anchor);
            }
        }
    };

    /**
     * A tracked hand's pinch (index and thumb tips closer than PINCH_ON, open again past PINCH_OFF, as mod_vrmakerspace's
     * studio reads it): closing on a physical thing takes it (options.onPinch), opening lets go (options.onLetGo). The
     * anchor follows the middle of the pinch, turned as the wrist.
     *
     * @param {Object} entry
     */
    const readPinch = (entry) => {
        const pinch = entry.pinch;
        const joints = entry.source && entry.source.hand ? entry.hand.joints : null;
        const index = joints ? joints['index-finger-tip'] : null;
        const thumb = joints ? joints['thumb-tip'] : null;
        const tracked = !!(index && thumb && index.visible && thumb.visible);
        let closed = false;
        if (tracked) {
            const a = index.getWorldPosition(new THREE.Vector3());
            const b = thumb.getWorldPosition(new THREE.Vector3());
            const distance = a.distanceTo(b);
            closed = pinch.closed ? distance < PINCH_OFF : distance < PINCH_ON;
            const middle = a.add(b).multiplyScalar(0.5);
            const wrist = joints.wrist && joints.wrist.visible ? joints.wrist : index;
            rig.updateMatrixWorld(true);
            pinch.anchor.position.copy(rig.worldToLocal(middle.clone()));
            pinch.anchor.quaternion.copy(rig.getWorldQuaternion(new THREE.Quaternion()).invert()
                .multiply(wrist.getWorldQuaternion(new THREE.Quaternion())));
            pinch.anchor.updateMatrixWorld(true);
            if (closed && !pinch.closed && !entry.carrying && !takeHandle(entry, Infinity) && options.onPinch) {
                pinch.carrying = !!options.onPinch(middle, pinch.anchor);
            }
        }
        if (!closed && pinch.closed) {
            openPinch(entry);
        }
        pinch.closed = closed;
    };

    const onSelect = (entry) => {
        if (disposed || !entry.source) {
            return;
        }
        // A pinch that took or put down a thing is not also a click (a hand's pinch is its select too).
        // (A controller's trigger is free while its squeeze holds a handle: a reply can be chosen with both hands full.)
        if (entry.pinch.carrying || (entry.handling && entry.source.hand) || Date.now() - entry.pinch.ended < PINCH_SELECT_GAP) {
            return;
        }
        // The room model stops the select ray here (an item behind a wall is not selected).
        const hit = cast(entry, reach(), true);
        const handled = options.onSelect ? options.onSelect(hit ? hit.object : null, entry.controller) : false;
        if (handled || entry.handling || !teleportAllowed()) {
            return;
        }
        const arc = computeArc(entry, true);
        if (arc.valid && options.onTeleport) {
            options.onTeleport(arc.landing.clone());
        }
    };

    // A thing a squeeze picks up: a physical one, or one to pick up that has no handle.
    const isLoose = (object) => {
        for (let o = object; o; o = o.parent) {
            if (o.userData.vrroomBody !== undefined || o.userData.vrroomKind === 'grabbable') {
                return typeof options.isWorked !== 'function' || !options.isWorked(o.userData.vrroomItem);
            }
        }
        return false;
    };

    // How far a trigger is pressed, 0 to 1. (A tracked hand's pinch is halfway.)
    const triggerOf = (entry) => {
        const pad = entry.source.gamepad;
        const button = pad && !entry.source.hand ? pad.buttons[0] : null;
        const pinch = entry.selecting ? 0.5 : 0;
        return button ? button.value : pinch;
    };

    // Something of the room that a hand can take, or work: a squeeze there is for that.
    const isTaken = (object) => {
        for (let o = object; o; o = o.parent) {
            if (o.userData.vrroomItem !== undefined) {
                return isLoose(object) || (typeof options.isWorked === 'function' && options.isWorked(o.userData.vrroomItem));
            }
        }
        return isLoose(object);
    };

    const onGrab = (entry) => { // eslint-disable-line complexity
        if (disposed || !entry.source || entry.grabbed || entry.handling) {
            return;
        }
        const hit = cast(entry, REACH);
        if (options.onTool && options.onTool({holder: entry.holder, side: entry.source.handedness === 'left' ? 'left' : 'right',
            controller: entry.controller}, hit ? hit.object : null, !hit || !isTaken(hit.object))) {
            return;
        }
        // A handle the hand is at or points at goes before a thing behind it; a thing to pick up before it goes first.
        const loose = hit && isLoose(hit.object);
        if ((!entry.source.hand && takeHandle(entry, loose ? hit.distance : Infinity)) || !hit) {
            return;
        }
        // A physical thing (physics.js marks it vrroomBody) is carried by the room's physics, not attached here.
        if (options.onCarry && options.onCarry(hit.object, entry.controller, hit.point)) {
            entry.carrying = true;
            return;
        }
        let object = hit.object;
        while (object && !(object.userData.vrroomKind === 'grabbable' && object.userData.vrroomItem !== undefined)) {
            object = object.parent;
        }
        if (!object) {
            return;
        }
        const id = object.userData.vrroomItem;
        // Taking it from the other hand.
        entries.forEach((other) => {
            if (other !== entry && other.grabbed && other.grabbed.object === object) {
                other.grabbed = null;
            }
        });
        if (options.onGrabStart && !options.onGrabStart(id, entry.controller)) {
            return;
        }
        const parent = object.userData.vrroomHome || object.parent;
        object.userData.vrroomHome = parent;
        entry.grabbed = {object: object, parent: parent, id: id};
        entry.controller.attach(object);
    };

    for (let i = 0; i < 2; i++) {
        const controller = renderer.xr.getController(i);
        const grip = renderer.xr.getControllerGrip(i);
        const hand = renderer.xr.getHand(i);

        const line = new THREE.Line(linegeometry, new THREE.LineBasicMaterial({color: 0xffffff, transparent: true, opacity: 0.6}));
        line.name = 'vrroom-xr-ray';
        line.scale.z = RAY;
        line.visible = false;
        controller.add(line);

        const reticle = new THREE.Mesh(reticlegeometry, new THREE.MeshBasicMaterial({
            color: 0xffffff, side: THREE.DoubleSide, transparent: true, opacity: 0.9, depthTest: false,
        }));
        reticle.name = 'vrroom-xr-reticle';
        // Over the panels and their buttons (xrcard.js: 1000 and 1001): there it shows which reply is meant.
        reticle.renderOrder = 1002;
        // Dark on both sides of the white: on a white panel the dot was not to be seen.
        const rim = new THREE.Mesh(rimgeometry, new THREE.MeshBasicMaterial({
            color: 0x1d2125, side: THREE.DoubleSide, transparent: true, opacity: 0.9, depthTest: false,
        }));
        rim.name = 'vrroom-xr-reticle-rim';
        rim.renderOrder = 1001.5;
        reticle.add(rim);
        reticle.visible = false;
        controller.add(reticle);

        const gripmesh = new THREE.Mesh(gripgeometry, new THREE.MeshStandardMaterial({color: 0x495057, roughness: 0.6}));
        gripmesh.name = 'vrroom-xr-grip';
        gripmesh.visible = false;
        grip.add(gripmesh);

        let handmodel = null;
        if (handfactory) {
            handmodel = handfactory.createHandModel(hand, 'spheres');
            hand.add(handmodel);
        }

        rig.add(controller);
        rig.add(grip);
        rig.add(hand);

        const arcgeometry = new THREE.BufferGeometry();
        arcgeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array((ARC_SEGMENTS + 1) * 3), 3));
        const arc = new THREE.Line(arcgeometry, new THREE.LineBasicMaterial({color: 0x7fd4ff, transparent: true, opacity: 0.9}));
        arc.name = 'vrroom-xr-arc';
        arc.frustumCulled = false;
        arc.visible = false;
        rig.add(arc);
        const arcring = new THREE.Mesh(arcringgeometry, new THREE.MeshBasicMaterial({
            color: 0x7fd4ff, side: THREE.DoubleSide, transparent: true, opacity: 0.85,
        }));
        arcring.name = 'vrroom-xr-landing';
        arcring.visible = false;
        rig.add(arcring);
        const arcpoints = Array.from({length: ARC_SEGMENTS + 1}, () => new THREE.Vector3());

        // A tracked hand's pinch: where it is (anchor, a child of the rig), whether it is closed, whether it took a thing.
        const anchor = new THREE.Object3D();
        anchor.name = 'vrroom-xr-pinch';
        rig.add(anchor);
        const entry = {controller, grip, hand, line, reticle, gripmesh, handmodel, source: null, grabbed: null,
            holder: `xr${i}`, handling: false, menuheld: 0,
            pointer: false, arc, arcring, arcpoints, headroom: null, flypressed: false,
            pinch: {anchor: anchor, closed: false, carrying: false, ended: 0}};
        entries.push(entry);

        listen(controller, 'connected', (e) => {
            const source = e.data || null;
            entry.source = source;
            const pointer = !!source && source.targetRayMode === 'tracked-pointer';
            entry.pointer = pointer;
            line.visible = pointer;
            gripmesh.visible = pointer && !source.hand && !entry.replaced;
            if (source && options.onConnect) {
                options.onConnect(source.handedness, grip, source);
            }
        });
        listen(controller, 'disconnected', () => {
            const handedness = entry.source ? entry.source.handedness : null;
            dropHandle(entry);
            if (options.onHandlePoint) {
                options.onHandlePoint(entry.holder, null);
            }
            release(entry);
            entry.source = null;
            entry.pointer = false;
            line.visible = false;
            reticle.visible = false;
            arc.visible = false;
            arcring.visible = false;
            gripmesh.visible = false;
            if (options.onDisconnect) {
                options.onDisconnect(handedness);
            }
        });
        listen(controller, 'selectstart', () => {
            entry.selecting = true;
        });
        listen(controller, 'selectend', () => {
            entry.selecting = false;
        });
        listen(controller, 'select', () => onSelect(entry));
        listen(controller, 'squeezestart', () => onGrab(entry));
        listen(controller, 'squeezeend', () => {
            // (A tracked hand takes a handle by its pinch, which readPinch() ends.)
            if (entry.handling && !(entry.source && entry.source.hand)) {
                dropHandle(entry);
            }
            if (entry.carrying) {
                entry.carrying = false;
                if (options.onLetGo) {
                    options.onLetGo(entry.controller);
                }
            }
            release(entry);
        });
    }

    return api;
};
