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
 * Guidance on the floor: the path of a click-to-walk, the way to the next station, and "take me there".
 *
 * - While the walker follows a click-to-walk route (controls.getRoute()), a soft dotted amber ribbon
 *   lies just above the floor along it, fading out behind the walker, with a ring at the goal.
 * - When the student has stood still for IDLE seconds (or on demand: showNext()), a short ribbon of
 *   chevrons (GUIDE_LENGTH metres, starting GUIDE_AHEAD in front of the student) points along the
 *   walking path towards the next station: the one the station markers show as next (the same source
 *   as the off-screen arrow). It hides on arrival, or after SHOW seconds, and then waits for the next
 *   idle spell after some activity.
 * - placeOf(doc, handle, objective, here) is where a task can be walked to, and takeMeThere(place)
 *   walks there along the path round the furniture, turning to the station at the end.
 * - A station is walked to its viewing spot (stationView, controls.walkToView): 1.7 m in front of its
 *   content (the picture, model or screen it is about, by the anchor's facing), on the floor, facing it,
 *   never nearer than 1.5 m. The path's dots and the ring end there; viewNear() turns a click on the
 *   floor right at a station into the same walk.
 *
 * Nothing moves under prefers-reduced-motion (no flowing dots or chevrons, no pulsing ring, no fades).
 *
 * @module     vrroomruntime_builtin/guide3d
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {gesturePlace, thingOf} from 'vrroomruntime_builtin/guide';

/** @var {number} The amber of the shared chrome (#ffc107). */
const AMBER = 0xffc107;
/** @var {number} Opacity of the path's dots. */
const PATH_OPACITY = 0.7;
/** @var {number} Opacity of the chevrons. */
const GUIDE_OPACITY = 0.8;
/** @var {number} Height of the ribbons above the floor (m). */
const LIFT = 0.03;
/** @var {number} Half the width of the path's ribbon (m). */
const PATH_HALF = 0.07;
/** @var {number} Half the width of the chevron ribbon (m). */
const GUIDE_HALF = 0.22;
/** @var {number} Spacing of the ribbon's samples along its line (m). */
const SAMPLE = 0.1;
/** @var {number} Seconds of standing still before the way to the next station shows. */
const IDLE = 6;
/** @var {number} Seconds the way to the next station shows. */
const SHOW = 8;
/** @var {number} Length of the chevron ribbon (m). */
const GUIDE_LENGTH = 1.5;
/** @var {number} Where the chevron ribbon starts along the path, in front of the student (m). */
const GUIDE_AHEAD = 0.6;
/** @var {number} The student has arrived when this close to the next station's content (m, on the floor plane). */
const ARRIVE = 2.5;
/** @var {number} Seconds of the ribbons' fade in and out. */
const FADE = 0.2;
/** @var {number} The chevron ribbon follows the student when they have moved this far (m). */
const REBUILD_MOVE = 0.4;
/** @var {number} How far in front of a station the walker is taken (m), as controls.js VIEW_IDEAL. */
const STOP = 1.7;
/** @var {number} How far below a station's marker its floor is looked for (m). */
const MARKER_HEIGHT = 1.3;
/** @var {string[]} Kinds of item a station can be about (its content). */
const CONTENT_KINDS = ['image', 'model', 'media', 'text', 'grabbable'];
/** @var {string[]} Flat content, seen from the front only. */
const FLAT_KINDS = ['image', 'media', 'text'];
/** @var {number} A click on the floor this near a station's content is a walk to the station (m). */
const NEAR_CONTENT = 1.4;
/** @var {number} A click on the floor this near a station's marker is a walk to the station (m). */
const NEAR_MARKER = 0.9;

/** Vertex shader of the ribbons: distance along the line and side across it go to the fragments. */
const VERTEX = `
attribute float along;
attribute float side;
varying float vAlong;
varying float vSide;
void main() {
    vAlong = along;
    vSide = side;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

/** Fragment shader: soft round dots (mode 0) or chevrons (mode 1), flowing forwards with the time. */
const FRAGMENT = `
uniform vec3 uColor;
uniform float uOpacity;
uniform float uMode;
uniform float uTime;
uniform float uWalked;
uniform float uLength;
uniform float uHalf;
varying float vAlong;
varying float vSide;
void main() {
    float a;
    if (uMode < 0.5) {
        float spacing = 0.3;
        float u = (fract((vAlong - uTime * 0.3) / spacing) - 0.5) * spacing;
        float d = length(vec2(u, vSide * uHalf));
        a = 1.0 - smoothstep(0.035, 0.065, d);
        a *= smoothstep(uWalked - 0.05, uWalked + 0.7, vAlong);
    } else {
        float cell = 0.34;
        float f = fract(vAlong / cell - uTime * 0.9);
        float arm = 0.22 + 0.42 * (1.0 - abs(vSide));
        a = 1.0 - smoothstep(0.09, 0.15, abs(f - arm));
        a *= 1.0 - smoothstep(0.8, 1.0, abs(vSide));
        a *= smoothstep(0.0, 0.35, vAlong) * (1.0 - smoothstep(uLength - 0.45, uLength, vAlong));
    }
    if (a <= 0.003) {
        discard;
    }
    gl_FragColor = vec4(uColor, a * uOpacity);
    #include <colorspace_fragment>
}
`;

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

/**
 * A three-number list, or null.
 *
 * @param {*} value Value.
 * @returns {number[]|null}
 */
const triple = (value) => {
    if (!Array.isArray(value) || value.length < 3) {
        return null;
    }
    const out = value.slice(0, 3).map(Number);
    return out.every(Number.isFinite) ? out : null;
};

/**
 * The question slot a station asks, or null.
 *
 * @param {Object} item The station.
 * @returns {number|null}
 */
const slotOf = (item) => {
    const content = item.content || {};
    return content.question === null || content.question === undefined ? null : Number(content.question);
};

/**
 * Whether an object and all its parents are visible.
 *
 * @param {Object} object THREE.Object3D.
 * @returns {boolean}
 */
const isShown = (object) => {
    for (let o = object; o; o = o.parent) {
        if (o.visible === false) {
            return false;
        }
    }
    return true;
};

/**
 * The way an object faces on the floor plane: its local +z in the world (an object at yaw θ faces
 * (sin θ, 0, cos θ), vrroom-scene/1), or null when it faces up or down.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} object THREE.Object3D.
 * @returns {number[]|null} unit [dx, dz]
 */
const frontOf = (THREE, object) => {
    object.updateWorldMatrix(true, false);
    const v = new THREE.Vector3(0, 0, 1).transformDirection(object.matrixWorld);
    const length = Math.hypot(v.x, v.z);
    return length > 0.2 ? [v.x / length, v.z / length] : null;
};

/**
 * The shown records of what a station is about: the items that open it, else the content items of its
 * zone (a picture, a model, a screen, a board).
 *
 * @param {Object} doc The room's document.
 * @param {Object} handle The room's handle (buildScene).
 * @param {Object} station The station (a hotspot item).
 * @returns {Object[]} records {item, group, …}
 */
const contentOf = (doc, handle, station) => {
    const items = Array.isArray(doc.interactables) ? doc.interactables : [];
    const shown = (item) => {
        const record = handle.items ? handle.items.get(item.id) : null;
        return record && record.group && isShown(record.group) ? record : null;
    };
    let list = items.filter((i) => i && i.kind !== 'hotspot' && i.opens === station.id).map(shown).filter(Boolean);
    if (!list.length && station.zone) {
        list = items.filter((i) => i && i.zone === station.zone && CONTENT_KINDS.includes(i.kind)).map(shown).filter(Boolean);
    }
    return list;
};

/**
 * How a station is looked at: the point looked at (the middle of its content: the picture, the model
 * or the screen; without content, its marker), the way the content faces (the anchor's yaw, as the
 * templates place it: the gallery's painting faces into the room, its marker 0.6 m and its zone in
 * front of it), and where the floor of its level is (under the marker). This is the view
 * controls.walkToView walks to and the dwell (stations.js) measures from.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} doc The room's document.
 * @param {Object} handle The room's handle.
 * @param {Object} station The station (a hotspot item).
 * @returns {Object|null} {look: [x, y, z], floor, ground: [x, y, z], front: [dx, dz]|null, strict, exclude}, or
 *     null (not shown)
 */
// eslint-disable-next-line complexity
export const stationView = (THREE, doc, handle, station) => {
    if (!doc || !handle || !station || !handle.items) {
        return null;
    }
    const record = handle.items.get(station.id);
    if (!record || !record.group || !isShown(record.group)) {
        return null;
    }
    const marker = (record.sphere || record.group).getWorldPosition(new THREE.Vector3());
    const exclude = [record.group];
    const contents = contentOf(doc, handle, station);
    const zones = Array.isArray(doc.zones) ? doc.zones : [];
    const zone = station.zone ? zones.find((z) => z.id === station.zone) || null : null;
    let look = null;
    let front = null;
    let strict = false;
    if (contents.length) {
        const box = new THREE.Box3();
        contents.forEach((r) => {
            box.expandByObject(r.group);
            exclude.push(r.group);
        });
        if (!box.isEmpty()) {
            look = box.getCenter(new THREE.Vector3());
            front = frontOf(THREE, contents[0].group);
            strict = FLAT_KINDS.includes(contents[0].item.kind);
            // The marker stands in front of the content: a front pointing away from it is the back.
            const mx = marker.x - look.x;
            const mz = marker.z - look.z;
            const ml = Math.hypot(mx, mz);
            if (ml > 0.3) {
                const toward = [mx / ml, mz / ml];
                if (!front) {
                    front = toward;
                } else if (front[0] * toward[0] + front[1] * toward[1] < 0) {
                    front = strict ? [-front[0], -front[1]] : toward;
                }
            }
        }
    }
    if (!look) {
        // Only the marker: seen from its zone's side, else from the way the station was turned.
        look = marker.clone();
        const c = zone ? triple(zone.center) : null;
        if (c && Math.hypot(c[0] - marker.x, c[2] - marker.z) > 0.3) {
            const l = Math.hypot(c[0] - marker.x, c[2] - marker.z);
            front = [(c[0] - marker.x) / l, (c[2] - marker.z) / l];
        } else {
            const r = triple(station.rotation);
            if (r && Math.abs(r[1]) > 1e-3) {
                front = [Math.sin(r[1] * Math.PI / 180), Math.cos(r[1] * Math.PI / 180)];
            }
        }
    }
    const floor = marker.y - MARKER_HEIGHT;
    return {look: [look.x, look.y, look.z], floor: floor, ground: [marker.x, floor, marker.z], front: front,
        strict: strict, exclude: exclude};
};

/**
 * The station whose view a clicked floor point is right at (NEAR_CONTENT of its content, or
 * NEAR_MARKER of its marker, on that floor), as stationView, or null: the walk then ends at the
 * station's viewing spot rather than with the nose against it.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} doc The room's document.
 * @param {Object} handle The room's handle.
 * @param {number[]} point The clicked floor point [x, y, z].
 * @returns {Object|null}
 */
export const viewNear = (THREE, doc, handle, point) => {
    const items = doc && Array.isArray(doc.interactables) ? doc.interactables : [];
    let best = null;
    let bestd = Infinity;
    items.forEach((item) => {
        if (!item || item.kind !== 'hotspot') {
            return;
        }
        const view = stationView(THREE, doc, handle, item);
        if (!view || Math.abs(view.floor - point[1]) > 1) {
            return;
        }
        const dc = Math.hypot(view.look[0] - point[0], view.look[2] - point[2]);
        const dm = Math.hypot(view.ground[0] - point[0], view.ground[2] - point[2]);
        const d = Math.min(dc / NEAR_CONTENT, dm / NEAR_MARKER);
        if (d <= 1 && d < bestd) {
            best = view;
            bestd = d;
        }
    });
    return best;
};

/**
 * Where a task can be walked to in the current room, or null (it has no place here: another room,
 * a hidden station, or nothing in the room stands for it).
 *
 * The station is found as the station markers find it (viewer.js stationStateFn): a station in the
 * task's zone (visit a zone), asking its question (answer a question) or being its target. A station
 * (or another target) is walked to its viewing spot: 1.7 m in front of its content, facing it
 * (place.view, controls.walkToView); the visit then counts by the dwell from there (stations.js), not by
 * stepping into the zone at the marker. A plain zone with nothing in it is walked into (its floor centre).
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} doc The current room's document.
 * @param {Object} handle The current room's handle (buildScene): items, props.
 * @param {Object} objective The task, as session.getState().objectives holds it ({type, zone, slot, target}).
 * @param {number[]} here The walker's feet [x, y, z].
 * @returns {Object|null} {position: [x, y, z], face: [x, y, z]|null, box: {minx, maxx, minz, maxz}|null,
 *     view: (see stationView)|null}
 */
// eslint-disable-next-line complexity
export const placeOf = (THREE, doc, handle, objective, here) => {
    if (!objective || !doc || !handle) {
        return null;
    }
    const zones = Array.isArray(doc.zones) ? doc.zones : [];
    const items = Array.isArray(doc.interactables) ? doc.interactables : [];
    const slot = objective.slot === null || objective.slot === undefined || objective.slot === '' ? null : Number(objective.slot);
    const station = items.find((item) => item.kind === 'hotspot' && (
        (objective.type === 'visit_zone' && item.zone && objective.zone === item.zone) ||
        (objective.type === 'answer_question' && slot !== null && slotOf(item) === slot) ||
        (objective.target && objective.target === item.id))) || null;
    const target = station || (objective.target ? thingOf(objective.target, items) : null);
    let view = null;
    if (station) {
        const record = handle.items ? handle.items.get(station.id) : null;
        if (record && record.group && !isShown(record.group)) {
            return null;
        }
        view = stationView(THREE, doc, handle, station);
    }
    if (!view && target && !station) {
        // A target that is no station: looked at from its walker's side; a machine whose goal it is, from its front (its
        // handles are there), if one can stand there.
        const worked = target.kind === 'exhibit' && target.id !== objective.target;
        let object = null;
        const record = handle.items ? handle.items.get(target.id) : null;
        if (record && record.group) {
            object = record.group;
        }
        if (object && !isShown(object)) {
            return null;
        }
        if (object) {
            const box = new THREE.Box3().setFromObject(object);
            const c = box.isEmpty() ? object.getWorldPosition(new THREE.Vector3()) : box.getCenter(new THREE.Vector3());
            const floor = box.isEmpty() ? c.y - MARKER_HEIGHT : box.min.y;
            view = {look: [c.x, c.y, c.z], floor: floor, ground: [c.x, floor, c.z],
                front: worked ? frontOf(THREE, object) : null, strict: false, exclude: [object]};
        }
    }
    if (!view && objective.target && handle.props && handle.props.get(objective.target)) {
        const prop = handle.props.get(objective.target);
        if (prop.mesh && prop.mesh.visible) {
            const box = new THREE.Box3().setFromObject(prop.mesh);
            if (!box.isEmpty()) {
                const c = box.getCenter(new THREE.Vector3());
                view = {look: [c.x, c.y, c.z], floor: box.min.y, ground: [c.x, box.min.y, c.z], front: null, strict: false,
                    exclude: [prop.mesh]};
            }
        }
    }
    if (view) {
        // The spot straight in front (or on the walker's side): what a caller without the controls shows.
        let way = view.front;
        if (!way) {
            const from = triple(here) || [view.look[0], 0, view.look[2] + 1];
            const dx = from[0] - view.look[0];
            const dz = from[2] - view.look[2];
            const length = Math.hypot(dx, dz);
            way = length < 1e-3 ? [0, 1] : [dx / length, dz / length];
        }
        return {position: [view.look[0] + way[0] * STOP, view.floor, view.look[2] + way[1] * STOP], face: view.look.slice(),
            box: null, view: view};
    }
    const zoneid = objective.type === 'visit_zone' && objective.zone ? objective.zone : null;
    const zone = zoneid ? zones.find((z) => z.id === zoneid) || null : (gesturePlace(objective.target, doc) || {}).zone || null;
    if (zone) {
        const c = triple(zone.center);
        const s = triple(zone.size);
        if (c && s) {
            const inset = (size) => Math.max(0, Math.min(0.15, size / 4));
            return {
                position: [c[0], c[1] - s[1] / 2, c[2]],
                face: null,
                box: {
                    minx: c[0] - s[0] / 2 + inset(s[0]), maxx: c[0] + s[0] / 2 - inset(s[0]),
                    minz: c[2] - s[2] / 2 + inset(s[2]), maxz: c[2] + s[2] / 2 - inset(s[2]),
                },
                view: null,
            };
        }
    }
    return null;
};

/**
 * Make the floor guidance.
 *
 * Options: parent (THREE.Object3D in world space: the scene), controls (controls.attach's API), element
 * (HTMLElement whose pointer and key input counts as activity), active() → whether guidance may show
 * (no headset, no photo room, no panel open), nextTarget(vector) → the next station's marker position
 * (THREE.Vector3 filled) or null, room() → {doc, handle} of the room shown (the chevrons then lead to the
 * next station's viewing spot, not to its marker).
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} options Options.
 * @returns {Object} {update(dt), showNext(), takeMeThere(place) → boolean, isShowing(), hide(), dispose()}
 */
export const createGuide = (THREE, options) => {
    const controls = options.controls;
    const active = typeof options.active === 'function' ? options.active : () => true;
    const nextTarget = typeof options.nextTarget === 'function' ? options.nextTarget : () => null;
    const room = typeof options.room === 'function' ? options.room : () => null;

    /**
     * The view of the next station (stationView), or null.
     *
     * @returns {Object|null}
     */
    const nextView = () => {
        const shown = room();
        if (!shown || !shown.doc || !shown.handle || !shown.handle.items) {
            return null;
        }
        for (const record of shown.handle.items.values()) {
            if (record.badgecanvas && record.state === 'next' && record.group && isShown(record.group)) {
                return stationView(THREE, shown.doc, shown.handle, record.item);
            }
        }
        return null;
    };
    const group = new THREE.Group();
    group.name = 'vrroom-guide';
    options.parent.add(group);

    /**
     * A ribbon material.
     *
     * @param {number} mode 0 dots, 1 chevrons.
     * @param {number} half Half the ribbon's width (m).
     * @returns {Object} THREE.ShaderMaterial
     */
    const ribbonMaterial = (mode, half) => new THREE.ShaderMaterial({
        uniforms: {
            uColor: {value: new THREE.Color(AMBER)},
            uOpacity: {value: 0},
            uMode: {value: mode},
            uTime: {value: 0},
            uWalked: {value: 0},
            uLength: {value: 0},
            uHalf: {value: half},
        },
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
    });

    const pathmesh = new THREE.Mesh(new THREE.BufferGeometry(), ribbonMaterial(0, PATH_HALF));
    pathmesh.name = 'vrroom-guide-path';
    pathmesh.frustumCulled = false;
    pathmesh.renderOrder = 5;
    pathmesh.visible = false;
    const guidemesh = new THREE.Mesh(new THREE.BufferGeometry(), ribbonMaterial(1, GUIDE_HALF));
    guidemesh.name = 'vrroom-guide-next';
    guidemesh.frustumCulled = false;
    guidemesh.renderOrder = 5;
    guidemesh.visible = false;
    const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.2, 0.28, 48).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({color: AMBER, transparent: true, opacity: 0, depthWrite: false, toneMapped: false,
            polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2})
    );
    ring.name = 'vrroom-guide-goal';
    ring.renderOrder = 5;
    ring.visible = false;
    group.add(pathmesh, guidemesh, ring);

    let time = 0;
    let shownroute = null;
    // The chevrons: {until (s), from: [x, z] where it was built, rebuilt (s)} while shown.
    let guide = null;
    let idle = 0;
    let waitactivity = false;
    let lastpose = null;
    const marker = new THREE.Vector3();

    /**
     * Make a ribbon's geometry along a line of points, on the floor.
     *
     * @param {Object} mesh The ribbon.
     * @param {number[][]} points [[x, y, z]]: y is the floor height (or near it).
     * @param {number} half Half its width (m).
     * @returns {number} its length (m)
     */
    const shape = (mesh, points, half) => {
        // Samples every SAMPLE metres along the line, each on the floor.
        const samples = [];
        let along = 0;
        for (let i = 0; i < points.length; i++) {
            const p = points[i];
            if (i === 0) {
                samples.push([p[0], p[1], p[2], 0]);
                continue;
            }
            const q = points[i - 1];
            const length = Math.hypot(p[0] - q[0], p[2] - q[2]);
            const count = Math.max(1, Math.ceil(length / SAMPLE));
            for (let k = 1; k <= count; k++) {
                const f = k / count;
                const x = q[0] + (p[0] - q[0]) * f;
                const z = q[2] + (p[2] - q[2]) * f;
                const near = q[1] + (p[1] - q[1]) * f;
                const floor = controls.floorAt(x, z, near);
                samples.push([x, floor === null ? near : floor, z, along + length * f]);
            }
            along += length;
        }
        const positions = new Float32Array(samples.length * 6);
        const alongs = new Float32Array(samples.length * 2);
        const sides = new Float32Array(samples.length * 2);
        samples.forEach((s, i) => {
            const before = samples[Math.max(0, i - 1)];
            const after = samples[Math.min(samples.length - 1, i + 1)];
            let dx = after[0] - before[0];
            let dz = after[2] - before[2];
            const length = Math.hypot(dx, dz) || 1;
            dx /= length;
            dz /= length;
            // Left of the way ahead is (dz, −dx) on the floor plane.
            positions.set([s[0] + dz * half, s[1] + LIFT, s[2] - dx * half,
                s[0] - dz * half, s[1] + LIFT, s[2] + dx * half], i * 6);
            alongs[i * 2] = s[3];
            alongs[i * 2 + 1] = s[3];
            sides[i * 2] = -1;
            sides[i * 2 + 1] = 1;
        });
        const index = [];
        for (let i = 0; i + 1 < samples.length; i++) {
            const a = i * 2;
            index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geometry.setAttribute('along', new THREE.BufferAttribute(alongs, 1));
        geometry.setAttribute('side', new THREE.BufferAttribute(sides, 1));
        geometry.setIndex(index);
        mesh.geometry.dispose();
        mesh.geometry = geometry;
        mesh.material.uniforms.uLength.value = along;
        return along;
    };

    /**
     * Ease a value towards a target (at once under prefers-reduced-motion).
     *
     * @param {number} value Now.
     * @param {number} goal Target.
     * @param {number} dt Seconds.
     * @param {number} top Full value.
     * @returns {number}
     */
    const fade = (value, goal, dt, top) => {
        if (reducedMotion()) {
            return goal;
        }
        const stepsize = top * dt / FADE;
        return goal > value ? Math.min(goal, value + stepsize) : Math.max(goal, value - stepsize);
    };

    /**
     * The point a distance along one segment of a path.
     *
     * @param {number[]} a Segment start.
     * @param {number[]} b Segment end.
     * @param {number} length Segment length on the floor (m).
     * @param {number} d Distance from a (m).
     * @returns {number[]}
     */
    const pointOn = (a, b, length, d) => {
        const f = length > 0 ? d / length : 0;
        return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
    };

    /**
     * The part of a line from `from` to `to` metres along it.
     *
     * @param {number[][]} points [[x, y, z]]
     * @param {number} from Start (m).
     * @param {number} to End (m).
     * @returns {number[][]}
     */
    const cut = (points, from, to) => {
        const out = [];
        let along = 0;
        for (let i = 1; i < points.length; i++) {
            const a = points[i - 1];
            const b = points[i];
            const length = Math.hypot(b[0] - a[0], b[2] - a[2]);
            if (along + length >= from && along <= to) {
                if (!out.length) {
                    out.push(pointOn(a, b, length, Math.max(from, along) - along));
                }
                out.push(pointOn(a, b, length, Math.min(to, along + length) - along));
            }
            along += length;
            if (along >= to) {
                break;
            }
        }
        return out;
    };

    /**
     * Lay the chevrons from the walker towards the next station's marker.
     *
     * @param {Object} target THREE.Vector3 of the marker.
     * @returns {boolean} whether there is a way to show
     */
    const layGuide = (target) => {
        const here = controls.getPosition();
        // The goal: in front of the station on the walker's side.
        let dx = here[0] - target.x;
        let dz = here[2] - target.z;
        const length = Math.hypot(dx, dz) || 1;
        dx /= length;
        dz /= length;
        const goal = [target.x + dx * STOP, target.y - MARKER_HEIGHT, target.z + dz * STOP];
        // To the station's viewing spot when it is known (the same spot "take me there" walks to).
        const view = nextView();
        const viewpath = view && typeof controls.findViewPath === 'function' ? controls.findViewPath(view) : null;
        const path = viewpath ? null : controls.findPath(goal);
        let line = path ? path.points : [here, goal];
        if (viewpath) {
            line = viewpath.points;
        }
        const part = cut(line, GUIDE_AHEAD, GUIDE_AHEAD + GUIDE_LENGTH);
        if (part.length < 2) {
            return false;
        }
        shape(guidemesh, part, GUIDE_HALF);
        return true;
    };

    /**
     * Whether the walker stands at the next station.
     *
     * @param {Object} target THREE.Vector3 of its marker.
     * @returns {boolean}
     */
    const arrived = (target) => {
        const here = controls.getPosition();
        return Math.hypot(here[0] - target.x, here[2] - target.z) <= ARRIVE && Math.abs(here[1] + MARKER_HEIGHT - target.y) < 1.5;
    };

    /**
     * Show the chevrons now, for SHOW seconds.
     *
     * @returns {boolean} whether they show
     */
    const showGuide = () => {
        const target = active() && !controls.getRoute() && controls.getMovement() === 'walk' ? nextTarget(marker) : null;
        if (!target || arrived(target) || !layGuide(target)) {
            return false;
        }
        const here = controls.getPosition();
        guide = {until: time + SHOW, from: [here[0], here[2]], rebuilt: time};
        guidemesh.visible = true;
        return true;
    };

    /** Hide the chevrons; they wait for some activity before showing on their own again. */
    const hideGuide = () => {
        if (guide) {
            waitactivity = true;
        }
        guide = null;
    };

    /** Activity: the idle time starts again. */
    const onActivity = () => {
        idle = 0;
        waitactivity = false;
    };
    const element = options.element || null;
    if (element) {
        ['pointerdown', 'keydown', 'wheel'].forEach((type) => element.addEventListener(type, onActivity, {passive: true}));
    }

    /**
     * The path of the walk on its way.
     *
     * @param {number} dt Seconds.
     * @param {boolean} on Whether guidance may show.
     */
    const updatePath = (dt, on) => {
        const route = on ? controls.getRoute() : null;
        const material = pathmesh.material;
        if (route && (!shownroute || shownroute.id !== route.id)) {
            shape(pathmesh, route.points, PATH_HALF);
            const goal = route.goal;
            const floor = controls.floorAt(goal[0], goal[2], goal[1]);
            ring.position.set(goal[0], (floor === null ? goal[1] : floor) + LIFT, goal[2]);
            shownroute = {id: route.id};
        }
        if (route) {
            material.uniforms.uWalked.value = route.walked;
        }
        material.uniforms.uOpacity.value = fade(material.uniforms.uOpacity.value, route ? PATH_OPACITY : 0, dt, PATH_OPACITY);
        ring.material.opacity = fade(ring.material.opacity, route ? 0.85 : 0, dt, 0.85);
        pathmesh.visible = material.uniforms.uOpacity.value > 0.001;
        ring.visible = ring.material.opacity > 0.001;
        if (!pathmesh.visible) {
            shownroute = route ? shownroute : null;
        }
        const pulse = reducedMotion() ? 1 : 1 + 0.08 * Math.sin(time * 4);
        ring.scale.set(pulse, 1, pulse);
    };

    /**
     * The chevrons towards the next station.
     *
     * @param {number} dt Seconds.
     * @param {boolean} on Whether guidance may show.
     */
    const updateGuide = (dt, on) => {
        const here = controls.getPosition();
        const pose = [here[0], here[1], here[2], controls.getYaw(), controls.getPitch ? controls.getPitch() : 0];
        const moved = !lastpose || pose.some((v, i) => Math.abs(v - lastpose[i]) > 1e-3);
        lastpose = pose;
        if (moved || controls.getRoute()) {
            onActivity();
        } else {
            idle += dt;
        }
        if (!on || controls.getRoute() || controls.getMovement() !== 'walk') {
            guide = null;
            if (!on) {
                // Reading a panel (or in a headset) is no standing about in the room.
                idle = 0;
            }
        } else if (guide) {
            const target = nextTarget(marker);
            if (!target || time >= guide.until || arrived(target)) {
                hideGuide();
            } else if (Math.hypot(here[0] - guide.from[0], here[2] - guide.from[2]) > REBUILD_MOVE && time - guide.rebuilt > 0.5) {
                if (layGuide(target)) {
                    guide.from = [here[0], here[2]];
                    guide.rebuilt = time;
                } else {
                    hideGuide();
                }
            }
        } else if (!waitactivity && idle >= IDLE) {
            if (!showGuide()) {
                // Nothing to show now: try again after the next idle spell.
                idle = 0;
            }
        }
        const material = guidemesh.material;
        material.uniforms.uOpacity.value = fade(material.uniforms.uOpacity.value, guide ? GUIDE_OPACITY : 0, dt, GUIDE_OPACITY);
        guidemesh.visible = material.uniforms.uOpacity.value > 0.001;
    };

    return {
        /**
         * Advance the guidance by dt seconds (every frame).
         *
         * @param {number} dt Seconds.
         */
        update(dt) {
            const step = Math.min(0.1, Math.max(0, Number(dt) || 0));
            time += step;
            const still = reducedMotion();
            pathmesh.material.uniforms.uTime.value = still ? 0 : time;
            guidemesh.material.uniforms.uTime.value = still ? 0 : time;
            const on = !!active();
            group.visible = on;
            updatePath(step, on);
            updateGuide(step, on);
        },

        /**
         * Show the way to the next station now (on demand).
         *
         * @returns {boolean} whether it shows
         */
        showNext() {
            return showGuide();
        },

        /**
         * Walk to a place (placeOf()) along the path round the furniture, turning to its station at the end.
         *
         * @param {Object|null} place {position, face, box}
         * @returns {boolean} whether the walk started
         */
        takeMeThere(place) {
            if (!place || !Array.isArray(place.position) || !active()) {
                return false;
            }
            guide = null;
            if (place.view && typeof controls.walkToView === 'function') {
                // A station: to its viewing spot in front of the content, facing it (up the stairs when the
                // walk mesh joins the floors; otherwise the controls jump and the viewer fades).
                return controls.walkToView(place.view, {land: true});
            }
            return controls.walkToGoal(place.position, {face: place.face || null, box: place.box || null, land: true});
        },

        /**
         * Whether the walk's path and ring or the chevrons are on the floor now (as of the last update).
         *
         * @returns {boolean}
         */
        isShowing() {
            return group.visible && (pathmesh.visible || ring.visible || guidemesh.visible);
        },

        /** Hide the chevrons. */
        hide() {
            hideGuide();
        },

        /** Remove everything. */
        dispose() {
            if (element) {
                ['pointerdown', 'keydown', 'wheel'].forEach((type) => element.removeEventListener(type, onActivity));
            }
            group.removeFromParent();
            [pathmesh, guidemesh, ring].forEach((mesh) => {
                mesh.geometry.dispose();
                mesh.material.dispose();
            });
        },
    };
};
