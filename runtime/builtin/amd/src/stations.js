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
 * (DWELL_TIME inside the zone, looking within DWELL_ANGLE of the station's marker, an amber arc
 * filling round the marker), or a click, tap, trigger or Enter (the viewer calls onComplete for
 * those). In a headset the dwell follows the head.
 *
 * Outline: what the pointer is over (desktop), or what the middle of the view rests on (touch, a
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
import {plainText} from 'vrroomruntime_builtin/util';

/** How long a look at a station from inside its zone takes to count (s). */
const DWELL_TIME = 1.5;

/** How far off the middle of the view a station may be and still be looked at (degrees). */
const DWELL_ANGLE = 35;

/** How long the done card stays (ms). */
const CARD_TIME = 2500;

/** How often the pointer or the gaze is checked for something usable (s). */
const HOVER_INTERVAL = 0.1;

/** The outline: amber, 3% bigger than the object. */
const OUTLINE_COLOUR = 0xffc107;
const OUTLINE_SCALE = 1.03;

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
 * (the viewer records the visit), announce(text) → says a text in the live region.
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
    let hoverclock = 0;
    // What is outlined now: {handle, id} of the item, and its hulls.
    let hovered = {handle: null, id: null};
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
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerleave', onPointerLeave);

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
        const scale = new THREE.Matrix4().makeScale(OUTLINE_SCALE, OUTLINE_SCALE, OUTLINE_SCALE);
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

    // Follow the outlined meshes (a carried object moves).
    const followOutline = () => {
        hulls.forEach((h) => {
            h.hull.matrix.multiplyMatrices(h.mesh.matrixWorld, h.local);
            h.hull.matrixWorldNeedsUpdate = true;
            h.hull.visible = isShown(h.mesh);
        });
    };

    // Point at an item (or nothing): outline it, or grow its marker, and show the pointer cursor.
    const setHover = (handle, item, mouse) => {
        const id = item ? item.id : null;
        if (mouse !== cursorset) {
            canvas.style.cursor = mouse ? 'pointer' : '';
            cursorset = mouse;
        }
        if (hovered.handle === handle && hovered.id === id) {
            return;
        }
        clearOutline();
        hovered = {handle: handle, id: id};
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
        if (record) {
            buildOutline(record);
        }
    };

    // Each HOVER_INTERVAL: what the pointer (or the gaze) is on.
    const updateHover = (dt, handle) => {
        if (hovered.handle && hovered.handle !== handle) {
            // Another room: the old meshes are gone.
            clearOutline();
            hovered = {handle: null, id: null};
        }
        hoverclock -= dt;
        if (hoverclock > 0) {
            followOutline();
            return;
        }
        hoverclock = HOVER_INTERVAL;
        const gaze = env.isXr() || stage.classList.contains('vrroom-touch') ||
            (document.pointerLockElement && document.pointerLockElement === canvas);
        let item = null;
        try {
            if (gaze) {
                item = env.pick({x: 0, y: 0}, env.reach());
            } else if (ndc) {
                item = env.pick(ndc, Infinity);
            }
        } catch (error) {
            item = null;
        }
        setHover(handle, item, !!item && !gaze);
        followOutline();
    };

    // Each frame: the dwell of every zone the walker is in without its visit counted yet.
    const eye = new THREE.Vector3();
    const forward = new THREE.Vector3();
    const target = new THREE.Vector3();
    const updateDwell = (dt, handle, awaiting) => {
        dwells.forEach((dwell, zoneid) => {
            if (!awaiting.has(zoneid) || dwell.handle !== handle) {
                if (dwell.handle === handle && dwell.id) {
                    handle.setProgress(dwell.id, null);
                }
                dwells.delete(zoneid);
            }
        });
        if (!awaiting.size || typeof handle.stationsInZone !== 'function') {
            return;
        }
        camera.getWorldPosition(eye);
        camera.getWorldDirection(forward);
        Array.from(awaiting).forEach((zoneid) => {
            const records = handle.stationsInZone(zoneid);
            if (!records.length) {
                // Nothing shown to look at: the visit counts as it did before (on entering).
                env.onComplete(zoneid);
                return;
            }
            let best = null;
            let bestcos = -2;
            records.forEach((record) => {
                record.sphere.getWorldPosition(target).sub(eye);
                const length = target.length();
                const cos = length > 1e-3 ? target.dot(forward) / length : 1;
                if (cos > bestcos) {
                    bestcos = cos;
                    best = record;
                }
            });
            const dwell = dwells.get(zoneid) || {time: 0, id: null, handle: handle};
            if (bestcos >= mincos) {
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
                env.onComplete(zoneid);
                return;
            }
            handle.setProgress(dwell.id, dwell.time / DWELL_TIME);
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
         * Each frame: dwells, the outline, and the next station's glow.
         *
         * @param {number} dt Seconds since the last frame.
         * @param {Set} awaiting Zones the walker is in whose visit waits for a deliberate act.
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
            updateDwell(step, handle, awaiting);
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
