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
 * Stations in the built-in viewer: the deliberate visit, the done card, the outline on anything
 * usable, and the strong glow on the next station for the coached start.
 *
 * Deliberate visit: walking into a station's zone no longer counts at once. It counts after a dwell
 * (DWELL_TIME within DWELL_RANGE of the station's content, looking within DWELL_ANGLE of it, an amber
 * arc filling round the marker), or a click, tap, trigger or Enter (the viewer calls onComplete for
 * those). The range is measured from the content (the picture, model or screen the station is about),
 * not the zone box: the dwell counts from the viewing spot a walk to the station ends at (1.7 m in front),
 * and stepping into the marker is not what does it. In a headset the dwell follows the head.
 *
 * Outline: what the pointer is over (desktop), what Enter would take (keyboard), or what the middle of the view rests on (touch, a
 * headset, pointer lock), gets an amber outline: a copy of each of its meshes drawn back faces only,
 * 3% bigger, just behind it (the "inverted hull"; three.js has no outline pass here). A station
 * marker grows and glows instead. The canvas shows a pointer cursor over anything usable.
 *
 * @module     vrroomruntime_builtin/stations
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import Log from 'core/log';
import {getString} from 'core/str';
import {middleOf} from 'vrroomruntime_builtin/exhibitsheet';
import {plainText} from 'vrroomruntime_builtin/util';

/** How long a look at a station from inside its zone takes to count (s). */
const DWELL_TIME = 1.5;

/** How far off the middle of the view a station may be and still be looked at (degrees). */
const DWELL_ANGLE = 35;

/** How near a station's content (on the floor plane) the walker's eyes must be for the dwell to count (m). */
const DWELL_RANGE = 2.5;

/** Faster than this on the floor (m/s) is walking: the look only counts while the student stands (nearly) still. */
const DWELL_STILL_SPEED = 0.35;

/** How far above or below the eyes the content may be for the dwell (m): no dwell from another floor. */
const DWELL_HEIGHT = 2.2;

/** How often a station's looked-at point is found again (s). */
const LOOK_REFRESH = 1;

/** How often the open station zones are asked for (s). */
const OPEN_REFRESH = 0.25;

/** How long the done card stays (ms). */
const CARD_TIME = 2500;

/** How often the pointer or the gaze is checked for something usable (s). */
const HOVER_INTERVAL = 0.1;

/** The outline: amber, 3% bigger than the object, but nowhere further from it than OUTLINE_MOST (m). */
const OUTLINE_COLOUR = 0xffc107;
const OUTLINE_SCALE = 1.03;
const OUTLINE_MOST = 0.03;

/** Most meshes outlined at once (a big model is outlined in its first meshes only). */
const OUTLINE_MAX = 200;

/** The sub-plugin's component, for strings. */
const COMPONENT = 'vrroomruntime_builtin';

/**
 * All materials of a mesh.
 *
 * @param {Object} mesh THREE.Mesh
 * @returns {Object[]}
 */
const materialsOf = (mesh) => {
    if (!mesh.material) {
        return [];
    }
    return Array.isArray(mesh.material) ? mesh.material : [mesh.material];
};

/**
 * Whether an object and all its parents are visible.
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

/**
 * Make the stations helper of a running viewer.
 *
 * Env: stage (HTMLElement), canvas, scene3 (THREE.Scene), camera, getHandle() → the current room's
 * SceneHandle, pick(ndc, far) → the interactable item there or null, reach() → how far the gaze picks
 * (m), isXr() → whether a headset or AR session is running, onComplete(zoneid) → a dwell is over
 * (the viewer records the visit), announce(text) → says a text in the live region; optional:
 * viewOf(record) → {look: [x, y, z]} (guide3d stationView: the content's middle) or null, rangeDwell() →
 * whether dwells count by range from the content (screen and VR), openZones() → ids of the station zones
 * whose visit is still open, inHand(item) → whether the item shows by itself where to take hold of it (a machine
 * whose grips are within reach of a mouse or finger): it has no outline then; idle(item) → whether it does nothing: no outline
 * and no hand of the mouse; opened(item) → whether one works it already, and
 * sees the part one points at by itself: none either, by keyboard too. keyed() → the item Enter would take, or null, asked
 * while the room is worked by the keyboard; unkeyed(): it is not, now.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} env Env.
 * @returns {Object} {isStationZone(zoneid), update(dt, awaiting), done(items), highlightNext(on), dispose()}
 */
export const createStations = (THREE, env) => {
    const {stage, canvas, scene3, camera} = env;
    const mincos = Math.cos(DWELL_ANGLE * Math.PI / 180);
    // Dwells under way by zone: {time, id (the station looked at), handle}.
    const dwells = new Map();
    let highlighted = false;
    let disposed = false;

    // The pointer over the canvas (mouse or pen), as normalised device coordinates, or null.
    let ndc = null;
    // Whether the room is worked by the keyboard now: a key was the last thing used, not the mouse.
    let bykey = false;
    let hoverclock = 0;
    // What is outlined now: {handle, id} of the item (bare: it has no outline of its own), and its hulls.
    let hovered = {handle: null, id: null, bare: false};
    let hulls = [];
    let cursorset = false;
    const outline = new THREE.Group();
    outline.name = 'vrroom-outline';
    outline.matrixAutoUpdate = false;
    scene3.add(outline);
    const hullmaterial = new THREE.MeshBasicMaterial({
        color: OUTLINE_COLOUR, side: THREE.BackSide, transparent: true, opacity: 0.95, depthWrite: false,
        polygonOffset: true, polygonOffsetFactor: 4, polygonOffsetUnits: 4, toneMapped: false,
    });

    const onPointerMove = (e) => {
        bykey = false;
        if (e.pointerType === 'touch') {
            return;
        }
        const rect = canvas.getBoundingClientRect();
        if (!(rect.width > 0 && rect.height > 0)) {
            return;
        }
        ndc = {x: (e.clientX - rect.left) / rect.width * 2 - 1, y: -((e.clientY - rect.top) / rect.height) * 2 + 1};
    };
    const onPointerLeave = () => {
        ndc = null;
    };
    const onKeyDown = () => {
        bykey = true;
    };
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerdown', onPointerMove);
    canvas.addEventListener('pointerleave', onPointerLeave);
    canvas.addEventListener('keydown', onKeyDown);

    // The done card: a small glass card in the middle of the view for CARD_TIME.
    let card = null;
    let cardtimer = null;
    const showCard = (title, next) => {
        if (disposed || !stage) {
            return;
        }
        if (!card) {
            card = document.createElement('div');
            card.className = 'vrroom-glass vrroom-donecard';
            // Said through the live region instead (announce), so it is not read twice.
            card.setAttribute('aria-hidden', 'true');
            const head = document.createElement('div');
            head.className = 'vrroom-donecard-title';
            const svgns = 'http://www.w3.org/2000/svg';
            const svg = document.createElementNS(svgns, 'svg');
            svg.setAttribute('viewBox', '0 0 24 24');
            svg.setAttribute('width', '18');
            svg.setAttribute('height', '18');
            svg.setAttribute('fill', 'none');
            svg.setAttribute('stroke', 'currentColor');
            svg.setAttribute('stroke-width', '2.5');
            svg.setAttribute('stroke-linecap', 'round');
            svg.setAttribute('stroke-linejoin', 'round');
            svg.setAttribute('focusable', 'false');
            svg.setAttribute('class', 'vrroom-donecard-tick');
            const path = document.createElementNS(svgns, 'path');
            path.setAttribute('d', 'M20 6L9 17l-5-5');
            svg.appendChild(path);
            head.appendChild(svg);
            const text = document.createElement('span');
            head.appendChild(text);
            const sub = document.createElement('div');
            sub.className = 'vrroom-donecard-next';
            card.appendChild(head);
            card.appendChild(sub);
            stage.appendChild(card);
        }
        card.querySelector('.vrroom-donecard-title span').textContent = title;
        const sub = card.querySelector('.vrroom-donecard-next');
        sub.textContent = next;
        sub.classList.toggle('d-none', !next);
        // Restart the fade-in when a second station is done while the card is up.
        card.classList.remove('vrroom-donecard-shown');
        window.requestAnimationFrame(() => {
            if (card) {
                card.classList.add('vrroom-donecard-shown');
            }
        });
        if (cardtimer) {
            window.clearTimeout(cardtimer);
        }
        cardtimer = window.setTimeout(() => {
            cardtimer = null;
            if (card) {
                card.classList.remove('vrroom-donecard-shown');
            }
        }, CARD_TIME);
        if (env.announce) {
            env.announce(next ? `${title} ${next}` : title);
        }
    };

    // Remove the outline.
    const clearOutline = () => {
        hulls.forEach((h) => outline.remove(h.hull));
        hulls = [];
    };

    // Outline every solid mesh of an item (not its labels, markers or see-through parts).
    const buildOutline = (record) => {
        const centre = new THREE.Vector3();
        const local = new THREE.Matrix4();
        const scale = new THREE.Matrix4();
        const size = new THREE.Vector3();
        const worn = new THREE.Vector3();
        // (Of a wide thing 3% is a hand's breadth or more at its ends.)
        const grown = (long) => (long > 0 ? Math.min(OUTLINE_SCALE, 1 + 2 * OUTLINE_MOST / long) : OUTLINE_SCALE);
        record.group.traverse((node) => {
            if (hulls.length >= OUTLINE_MAX || !node.isMesh || node.isSkinnedMesh || node.isInstancedMesh ||
                    !node.geometry || !node.geometry.attributes || !node.geometry.attributes.position) {
                return;
            }
            const materials = materialsOf(node);
            if (!materials.length || materials.some((m) => m.visible === false) ||
                    materials.every((m) => m.transparent && (m.opacity < 0.6 || m.depthWrite === false))) {
                return;
            }
            if (!node.geometry.boundingBox) {
                node.geometry.computeBoundingBox();
            }
            // Grown about the middle of the mesh, so the outline sits evenly round it.
            node.geometry.boundingBox.getCenter(centre);
            node.updateWorldMatrix(true, false);
            node.geometry.boundingBox.getSize(size).multiply(worn.setFromMatrixScale(node.matrixWorld));
            scale.makeScale(grown(Math.abs(size.x)), grown(Math.abs(size.y)), grown(Math.abs(size.z)));
            local.makeTranslation(centre.x, centre.y, centre.z).multiply(scale)
                .multiply(new THREE.Matrix4().makeTranslation(-centre.x, -centre.y, -centre.z));
            const hull = new THREE.Mesh(node.geometry, hullmaterial);
            hull.matrixAutoUpdate = false;
            hull.raycast = () => null;
            hull.name = 'vrroom-outline-hull';
            outline.add(hull);
            hulls.push({hull: hull, mesh: node, local: local.clone()});
        });
    };

    // Whether a mesh is in the room still, and not opened: an exhibit's part that is cut or see-through would show its rim's
    // inside, over all that is in it.
    const isWhole = (mesh) => {
        let top = mesh;
        while (top.parent) {
            top = top.parent;
        }
        return top === scene3 && !mesh.userData.vrroomXray && !materialsOf(mesh).some((m) => (m.clippingPlanes || []).length);
    };

    // Follow the outlined meshes (a carried object moves).
    const followOutline = () => {
        hulls.forEach((h) => {
            h.mesh.updateWorldMatrix(true, false);
            h.hull.matrix.multiplyMatrices(h.mesh.matrixWorld, h.local);
            h.hull.matrixWorldNeedsUpdate = true;
            h.hull.visible = isShown(h.mesh) && isWhole(h.mesh);
        });
    };

    /**
     * Whether an item has no outline while one points at it: it does nothing (idle()), one works it already (opened()), or
     * stands at its grips.
     *
     * @param {Object|null} item
     * @param {boolean} bykey Whether it is pointed at by keyboard.
     * @returns {boolean}
     */
    const isBare = (item, bykey) => {
        const says = (what) => typeof env[what] === 'function' && !!env[what](item);
        return !!item && (says('idle') || says('opened') || (!bykey && says('inHand')));
    };

    // Point at an item (or nothing): outline it, or grow its marker, and show the pointer cursor.
    const setHover = (handle, item, mouse) => {
        const id = item ? item.id : null;
        if (mouse !== cursorset) {
            canvas.style.cursor = mouse ? 'pointer' : '';
            cursorset = mouse;
        }
        // Whoever steps up to a machine, or back from it, points at the same item still. By keyboard nothing else shows which
        // one Enter opens, so there it always has its outline.
        const bare = isBare(item, bykey);
        if (hovered.handle === handle && hovered.id === id && hovered.bare === bare) {
            return;
        }
        clearOutline();
        hovered = {handle: handle, id: id, bare: bare};
        let marker = null;
        if (item && item.kind === 'hotspot') {
            marker = item.id;
        } else if (item && item.opens) {
            // A station's content glows its station's marker too.
            marker = item.opens;
        }
        if (typeof handle.setHover === 'function') {
            handle.setHover(marker);
        }
        const record = item && item.kind !== 'hotspot' ? handle.items.get(item.id) : null;
        if (record && !bare) {
            buildOutline(record);
        }
    };

    // Each HOVER_INTERVAL: what the pointer (or the gaze) is on.
    const updateHover = (dt, handle) => {
        if (hovered.handle && hovered.handle !== handle) {
            // Another room: the old meshes are gone.
            clearOutline();
            hovered = {handle: null, id: null, bare: false};
        }
        hoverclock -= dt;
        if (hoverclock > 0) {
            return;
        }
        hoverclock = HOVER_INTERVAL;
        const gaze = env.isXr() || stage.classList.contains('vrroom-touch') ||
            (document.pointerLockElement && document.pointerLockElement === canvas);
        let item = null;
        try {
            if (bykey && !gaze) {
                item = env.keyed();
            } else if (gaze) {
                item = env.pick(middleOf(camera), env.reach());
            } else if (ndc) {
                item = env.pick(ndc, Infinity);
            }
        } catch (error) {
            item = null;
        }
        if (!bykey || gaze) {
            env.unkeyed();
        }
        const idle = !!item && typeof env.idle === 'function' && env.idle(item);
        setHover(handle, item, !!item && !idle && !gaze && !bykey);
    };

    // Each frame: the dwell of every open station zone. With range dwells (on the screen and in VR) a
    // station counts when the walker is within DWELL_RANGE of its content and looks at it, wherever the
    // zone box is: from the viewing spot a walk to it ends at, not at the marker. Otherwise (AR, MR) only
    // the zones the walker stands in dwell, as before.
    const eye = new THREE.Vector3();
    // Where the eyes were the frame before, for the walking speed.
    let lasteye = null;
    const forward = new THREE.Vector3();
    const target = new THREE.Vector3();
    // Looked-at points by station record: {look: THREE.Vector3, time}, kept LOOK_REFRESH seconds.
    const looks = new Map();
    let lookclock = 0;
    // The open station zones (env.openZones), refreshed every OPEN_REFRESH seconds; zones done meanwhile.
    let open = [];
    let openclock = 0;
    const finished = new Set();

    /**
     * The point a station is looked at by: the middle of its content, else its marker.
     *
     * @param {Object} record The station's record.
     * @returns {Object} THREE.Vector3 (shared: use at once)
     */
    const lookPoint = (record) => {
        let cached = looks.get(record);
        if (!cached || lookclock - cached.time > LOOK_REFRESH) {
            let point = null;
            try {
                const view = typeof env.viewOf === 'function' ? env.viewOf(record) : null;
                point = view && Array.isArray(view.look) ? new THREE.Vector3(view.look[0], view.look[1], view.look[2]) : null;
            } catch (error) {
                point = null;
            }
            cached = {look: point || record.sphere.getWorldPosition(new THREE.Vector3()), time: lookclock};
            looks.set(record, cached);
        }
        return target.copy(cached.look);
    };

    /**
     * Stop a zone's dwell and clear its arc.
     *
     * @param {string} zoneid Zone id.
     * @param {Object} handle The room's handle.
     */
    const dropDwell = (zoneid, handle) => {
        const dwell = dwells.get(zoneid);
        if (dwell && dwell.handle === handle && dwell.id) {
            handle.setProgress(dwell.id, null);
        }
        dwells.delete(zoneid);
    };

    const updateDwell = (dt, handle, awaiting) => {
        lookclock += dt;
        openclock -= dt;
        const ranged = typeof env.rangeDwell === 'function' && !!env.rangeDwell() && typeof env.openZones === 'function';
        if (ranged && openclock <= 0) {
            openclock = OPEN_REFRESH;
            try {
                open = (env.openZones() || []).slice();
            } catch (error) {
                open = [];
            }
            finished.clear();
        }
        const zones = new Set(awaiting);
        if (ranged) {
            open.forEach((zoneid) => (finished.has(zoneid) ? null : zones.add(zoneid)));
        }
        dwells.forEach((dwell, zoneid) => {
            if (!zones.has(zoneid) || dwell.handle !== handle) {
                dropDwell(zoneid, handle);
            }
        });
        if (!zones.size || typeof handle.stationsInZone !== 'function') {
            return;
        }
        camera.getWorldPosition(eye);
        camera.getWorldDirection(forward);
        // Walking past a station (or to another one with "Take me there") never completes it.
        const moving = !!lasteye && dt > 0 && Math.hypot(eye.x - lasteye.x, eye.z - lasteye.z) / dt > DWELL_STILL_SPEED;
        lasteye = lasteye || new THREE.Vector3();
        lasteye.copy(eye);
        Array.from(zones).forEach((zoneid) => {
            const records = handle.stationsInZone(zoneid);
            if (!records.length) {
                if (awaiting.has(zoneid)) {
                    // Nothing shown to look at: the visit counts as it did before (on entering).
                    env.onComplete(zoneid);
                }
                return;
            }
            let best = null;
            let bestcos = -2;
            let bestnear = false;
            records.forEach((record) => {
                const point = lookPoint(record);
                const near = !ranged || (Math.hypot(point.x - eye.x, point.z - eye.z) <= DWELL_RANGE &&
                    Math.abs(point.y - eye.y) <= DWELL_HEIGHT);
                point.sub(eye);
                const length = point.length();
                const cos = length > 1e-3 ? point.dot(forward) / length : 1;
                if ((near && !bestnear) || (near === bestnear && cos > bestcos)) {
                    bestcos = cos;
                    best = record;
                    bestnear = near;
                }
            });
            let dwell = dwells.get(zoneid) || null;
            if (!bestnear) {
                // Too far away: the arc runs back down, and goes when it is empty.
                if (dwell) {
                    dwell.time = Math.max(0, dwell.time - 2 * dt);
                    if (dwell.time <= 0) {
                        dropDwell(zoneid, handle);
                    } else {
                        handle.setProgress(dwell.id, dwell.time / DWELL_TIME);
                    }
                }
                return;
            }
            dwell = dwell || {time: 0, id: null, handle: handle};
            if (bestcos >= mincos && !moving) {
                dwell.time += dt;
            } else {
                // Looking away lets the arc run back down (twice as fast as it fills).
                dwell.time = Math.max(0, dwell.time - 2 * dt);
            }
            if (dwell.id && dwell.id !== best.item.id) {
                handle.setProgress(dwell.id, null);
            }
            dwell.id = best.item.id;
            dwells.set(zoneid, dwell);
            if (dwell.time >= DWELL_TIME) {
                handle.setProgress(dwell.id, null);
                dwells.delete(zoneid);
                finished.add(zoneid);
                env.onComplete(zoneid);
                return;
            }
            handle.setProgress(dwell.id, dwell.time > 0 ? dwell.time / DWELL_TIME : null);
        });
    };

    return {
        /**
         * Whether a zone is a station's: a shown station marker belongs to it (its visit then needs a
         * deliberate act).
         *
         * @param {string} zoneid Zone id.
         * @returns {boolean}
         */
        isStationZone(zoneid) {
            const handle = env.getHandle();
            return !!handle && typeof handle.stationsInZone === 'function' && handle.stationsInZone(zoneid).length > 0;
        },

        /**
         * Each frame, when all that moves has moved: the outline goes with it. (Before that it would stand where its thing was
         * a frame ago.)
         */
        follow() {
            if (!disposed) {
                followOutline();
            }
        },

        /**
         * Each frame: dwells, what the pointer is on, and the next station's glow.
         *
         * @param {number} dt Seconds since the last frame.
         * @param {Set} awaiting Zones the walker is in whose visit waits for a deliberate act (with range
         *     dwells, the open station zones dwell too, wherever the walker is).
         */
        update(dt, awaiting) {
            const handle = env.getHandle();
            if (disposed || !handle) {
                return;
            }
            const step = Math.min(0.1, Math.max(0, Number(dt) || 0));
            if (typeof handle.setHighlight === 'function') {
                handle.setHighlight(highlighted);
            }
            // The dwell counts real time, so a slow device does not make the student look for longer.
            updateDwell(Math.min(0.5, Math.max(0, Number(dt) || 0)), handle, awaiting);
            updateHover(step, handle);
        },

        /**
         * The done moment of stations just done: the card "Done: <station>" with "Next: <station>"
         * when there is one. (The chime plays on every completed task, the sparks fly in scenebuilder.)
         *
         * @param {Object[]} items Stations (items) just done.
         */
        done(items) {
            if (disposed || !Array.isArray(items) || !items.length) {
                return;
            }
            const item = items[items.length - 1];
            const name = plainText((item.content && item.content.title) || item.name || '');
            const handle = env.getHandle();
            const next = handle && typeof handle.stationTitle === 'function' ? handle.stationTitle('next') : '';
            Promise.all([
                getString('stationdone', COMPONENT, name),
                next ? getString('stationnext', COMPONENT, next) : Promise.resolve(''),
            ]).then(([title, nexttext]) => {
                showCard(title, nexttext);
                return undefined;
            }).catch((error) => Log.debug(error));
        },

        /**
         * Make the next station's marker glow strongly (a bigger pulse and an amber halo), or stop.
         * The coached start calls it while its tip says to walk to the glowing station.
         *
         * @param {boolean} on Whether it glows.
         */
        highlightNext(on) {
            highlighted = !!on;
            const handle = env.getHandle();
            if (handle && typeof handle.setHighlight === 'function') {
                handle.setHighlight(highlighted);
            }
        },

        /** Stop: listeners, the card and the outline go. */
        dispose() {
            if (disposed) {
                return;
            }
            disposed = true;
            canvas.removeEventListener('pointermove', onPointerMove);
            canvas.removeEventListener('pointerleave', onPointerLeave);
            canvas.removeEventListener('pointerdown', onPointerMove);
            canvas.removeEventListener('keydown', onKeyDown);
            if (cursorset) {
                canvas.style.cursor = '';
            }
            if (cardtimer) {
                window.clearTimeout(cardtimer);
            }
            if (card && card.parentNode) {
                card.parentNode.removeChild(card);
            }
            card = null;
            clearOutline();
            scene3.remove(outline);
            hullmaterial.dispose();
        },
    };
};
