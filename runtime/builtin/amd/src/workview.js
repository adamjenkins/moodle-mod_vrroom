// This file is part of Moodle - https://moodle.org/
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
// along with Moodle.  If not, see <https://www.gnu.org/licenses/>.

/**
 * Room to work at a machine (an exhibit with handles): nothing of the interface lies over what one turns, reads or looks at.
 *
 * Every tenth of a second it is found out whether the visitor works at a machine: near it, before its front, with it in the middle
 * of the picture. On a small screen (hudlayout.js PHONE) the stage then carries the class vrroom-working, under which styles.css
 * folds the meters away and the button bar to its "..." button, as the task list is folded there always; the notices, an
 * announcement and a role's badge go where nothing else is. A speech bubble goes beside the machine, or into the strip over or
 * under it where there is no room beside. On a wide screen only a bubble that would lie over the machine moves.
 *
 * What a machine has for its hands and eyes is found in the machine itself: its handles, its figures and all it shows but what
 * stands on the floor (its cabinet).
 *
 * @module     vrroomruntime_builtin/workview
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {PHONE} from 'vrroomruntime_builtin/hudlayout';

/** @var {number} The gap (px) kept from the machine, from the interface and from the stage's edges. */
const GAP = 8;

/** @var {number} The narrowest (px) a bubble is still read well. */
const NARROWEST = 200;

/** @var {number} The lowest (px) a place for a bubble may be: a name and two lines, the rest scrolled to. */
const LOWEST = 96;

/** @var {number} A line of a bubble (px): what a narrower one may need more than its area says. */
const LINE = 26;

/** @var {number} A piece that begins lower than this over the machine's foot (m) is what it stands on. */
const STANDS = 0.3;

/** @var {number} How often (ms) it is looked for the machine worked at. */
const EVERY = 100;

/** @var {number} How often (ms) the pieces of a machine are measured again: its handles move, pieces come and go. */
const MEASURE = 500;

/** @var {number} For how long (ms) one must have come to a machine, or have left it, before anything moves. */
const COMES = 250;
const LEAVES = 600;

/** @var {string} What a bubble or notice put somewhere keeps clear of. */
const KEEP = '.vrroom-hud-buttons, [data-action="vrroom-toggle-progress"], .vrroom-hud-timer, .vrroom-voiceoff, .vrroom-meter, ' +
    '.vrroom-progress, .vrroom-rolebadge, .vrroom-rolecard, .vrroom-preview-docked, .vrroom-stick, .vrroom-fly-pad, ' +
    '.vrroom-standup, .vrroom-lecternbar, .vrroom-tourbar, .vrroom-carrybar, .vrroom-coach, [data-region="vrroom-keycapture"]';

/** @var {string[]} What makes way on a small screen, in this order: each keeps clear of those before it. */
const FOLLOW = ['.vrroom-roleplay', '.vrroom-announcement', '.vrroom-notices'];

/** @var {string[]} Regions that open from the bar: while one is open, the bar stays as it is. */
const PANELS = ['vrroom-progress', 'vrroom-guide', 'vrroom-moremenu', 'vrroom-settings', 'vrroom-exitmenu', 'vrroom-peoplepop',
    'vrroom-dancemenu', 'vrroom-finishcard', 'vrroom-intro'];

/**
 * Whether two boxes overlap.
 *
 * @param {Object} a {left, top, right, bottom}
 * @param {Object} b {left, top, right, bottom}
 * @returns {boolean}
 */
const meets = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/**
 * What of a machine a hand takes or an eye reads: a box for each piece, in the machine's own frame.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} machine {parent (Object3D: its frame, the foot at 0), handles ([{object}]), size ([w, h, d], m)}
 * @returns {Object[]} THREE.Box3 each
 */
export const piecesOf = (THREE, machine) => {
    const {parent, handles, size} = machine;
    const grips = new Set(handles.map((handle) => handle.object));
    parent.updateWorldMatrix(true, true);
    const home = parent.matrixWorld.clone().invert();
    const matrix = new THREE.Matrix4();
    const one = new THREE.Box3();
    const ball = new THREE.Sphere();
    const round = new THREE.Box3();
    const middle = new THREE.Vector3();
    const pieces = [];
    const measure = (mesh) => {
        const {geometry} = mesh;
        if (!geometry.boundingBox) {
            geometry.computeBoundingBox();
        }
        if (!geometry.boundingSphere) {
            geometry.computeBoundingSphere();
        }
        const box = new THREE.Box3();
        for (let i = 0; i < (mesh.isInstancedMesh ? mesh.count : 1); i++) {
            matrix.identity();
            if (mesh.isInstancedMesh) {
                mesh.getMatrixAt(i, matrix);
            }
            matrix.premultiply(mesh.matrixWorld).premultiply(home);
            // A turned box is too big for a ring, and a ball too big for a rod: what lies in both.
            one.copy(geometry.boundingBox).applyMatrix4(matrix);
            ball.copy(geometry.boundingSphere).applyMatrix4(matrix).getBoundingBox(round);
            box.union(one.intersect(round));
        }
        return box;
    };
    const look = (object, reads) => {
        if (!object.visible) {
            return;
        }
        const read = reads || grips.has(object) || object.userData.figure !== undefined;
        if (object.isMesh) {
            const box = measure(object);
            box.getCenter(middle);
            // (What a machine has put away lies under the floor.)
            const isHere = !box.isEmpty() && middle.y > 0 && middle.y < size[1] + STANDS && Math.abs(middle.x) < size[0];
            if (isHere && (read || box.min.y >= STANDS)) {
                pieces.push(box);
            }
        }
        object.children.forEach((child) => look(child, read));
    };
    look(parent, false);
    return pieces;
};

/**
 * The box round the pieces of a machine as they are seen.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object[]} pieces As piecesOf().
 * @param {Object} frame The machine's matrixWorld.
 * @param {Object} camera
 * @param {Object} canvas {left, top, width, height}: the picture, in the coordinates wanted.
 * @returns {Object|null} {left, top, right, bottom}, or null when nothing of it is before the camera
 */
export const seenAs = (THREE, pieces, frame, camera, canvas) => {
    const box = {left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity};
    const point = new THREE.Vector3();
    pieces.forEach(({min, max}) => {
        [min.x, max.x].forEach((px) => [min.y, max.y].forEach((py) => [min.z, max.z].forEach((pz) => {
            point.set(px, py, pz).applyMatrix4(frame).project(camera);
            if (point.z <= 1) {
                const x = canvas.left + (point.x + 1) / 2 * canvas.width;
                const y = canvas.top + (1 - point.y) / 2 * canvas.height;
                box.left = Math.min(box.left, x);
                box.right = Math.max(box.right, x);
                box.top = Math.min(box.top, y);
                box.bottom = Math.max(box.bottom, y);
            }
        })));
    });
    return box.right > box.left ? box : null;
};

/**
 * Whether somebody works at a machine: near it, before its front, and it is in the middle of the picture. Whoever does already may
 * go a little further before they no longer do.
 *
 * @param {Object} at {x, z (where they are in its frame, its front to +z; m), front (how far off its ring is, m), box (as seen, or
 *     null), stage {width, height}}
 * @param {boolean} before Whether they do already.
 * @returns {boolean}
 */
export const isWorkedAt = (at, before) => {
    const {x, z, front, box, stage} = at;
    const more = before ? 1 : 0;
    if (!box || z < 0.2 || Math.abs(x) > z * (1.2 + 0.4 * more) || Math.hypot(x, z) > front + 0.4 + 0.5 * more) {
        return false;
    }
    const [dx, dy] = [stage.width * 0.08 * more, stage.height * (0.05 + 0.1 * more)];
    return box.left - dx < stage.width / 2 && box.right + dx > stage.width / 2
        && box.top - dy < stage.height / 2 && box.bottom + dy > stage.height / 2;
};

/**
 * The free places on a stage: as high as they can be, for each width between two edges.
 *
 * @param {Object} stage {width, height}
 * @param {Object[]} keep Boxes to keep clear of.
 * @param {number} width The least width.
 * @param {number} height The least height.
 * @returns {Object[]} [{left, top, right, bottom}]
 */
export const freePlaces = (stage, keep, width, height) => {
    const lefts = [GAP].concat(keep.map((r) => r.right + GAP)).filter((x) => x >= GAP);
    const rights = [stage.width - GAP].concat(keep.map((r) => r.left - GAP)).filter((x) => x <= stage.width - GAP);
    const places = [];
    new Set(lefts).forEach((left) => new Set(rights).forEach((right) => {
        if (right - left < width) {
            return;
        }
        const add = (top, bottom) => {
            if (bottom - top >= height) {
                places.push({left: left, top: top, right: right, bottom: bottom});
            }
        };
        let from = GAP;
        // (Half a pixel less than the gap: the edges are reckoned from it.)
        keep.filter((r) => r.left < right + GAP - 0.5 && r.right > left - GAP + 0.5).sort((a, b) => a.top - b.top).forEach((r) => {
            add(from, Math.min(r.top, stage.height) - GAP);
            from = Math.max(from, r.bottom + GAP);
        });
        add(from, stage.height - GAP);
    }));
    return places;
};

/**
 * Where something to be read goes while a machine is worked at: where all of it is seen, beside the machine rather than over or
 * under it, as wide as it is wont to be, near the one who says it, and where it was before.
 *
 * @param {Object} o {size {width, height} (as it is wont to be), stage {width, height}, keep (boxes to keep clear of), machine (its
 *     box), to {x, y} (where it would like to be: its middle), before (its last place, or null)}
 * @returns {Object|null} {left, top, width, room (how high it may be)}, or null: there is no such place
 */
export const placeBeside = (o) => {
    const {size, stage, keep, machine, to, before} = o;
    const least = Math.min(size.width, NARROWEST);
    let best = null;
    freePlaces(stage, keep.concat(machine), least, Math.min(size.height, LOWEST)).forEach((free) => {
        const width = Math.floor(Math.min(size.width, free.right - free.left));
        const room = Math.floor(free.bottom - free.top);
        const needs = width < size.width ? size.width * size.height / width + LINE : size.height;
        const left = Math.max(free.left, Math.min(free.right - width, to.x - width / 2));
        const isBeside = free.right <= machine.left || free.left >= machine.right;
        const wasHere = before && Math.abs(before.left - left) < 40 && Math.abs(before.top - free.top) < 40;
        const cost = Math.max(0, needs - room) * 10 + (isBeside ? 0 : 60) + (size.width - width) * 0.3 - (wasHere ? 30 : 0)
            + Math.hypot(left + width / 2 - to.x, free.top + Math.min(room, needs) / 2 - to.y) * 0.05;
        if (!best || cost < best.cost) {
            best = {cost: cost, left: left, top: free.top, width: width, room: room};
        }
    });
    return best;
};

/**
 * Watch the machines of a room, and keep the one that is worked at free.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} env {stage, canvas, camera() (the one the room is drawn from), eyes() ([x, y, z] of the visitor: where they
 *     stand), machines() → [{id, parent, handles, size, front}] (exhibit.js; none while nobody can work at one)}
 * @returns {Object} {update(now): once a frame, working() → {id, box} or null, size(element) → {width, height},
 *     clear(element, at, size, around) → {left, top}, dispose()}
 */
export const createWorkview = (THREE, env) => {
    const {stage, canvas} = env;
    const find = (selector) => stage.querySelector(selector);
    const measured = new Map();
    // How big a moved thing is when it is not moved, for the words it had then, and where it is now: element
    // → {key, size, full, place}.
    const moved = new Map();
    const spot = new THREE.Vector3();
    let worked = null;
    let small = false;
    let wanted = null;
    let since = 0;
    let looked = -Infinity;
    let held = false;
    let wasopen = false;

    const stick = find('.vrroom-stick');
    const onHold = () => {
        held = true;
    };
    const onRelease = () => {
        held = false;
    };
    const listeners = [['pointerdown', onHold], ['pointerup', onRelease], ['pointercancel', onRelease],
        ['lostpointercapture', onRelease]];
    if (stick) {
        listeners.forEach(([type, heard]) => stick.addEventListener(type, heard));
    }

    const stageBox = () => stage.getBoundingClientRect();
    const isPanelOpen = () => PANELS.some((name) => {
        const panel = find(`[data-region="${name}"]`);
        return !!panel && !panel.classList.contains('d-none');
    });

    /**
     * A machine as it is seen now, in the stage's coordinates.
     *
     * @param {Object} machine
     * @param {number} now ms
     * @returns {Object|null} {left, top, right, bottom}
     */
    const boxOf = (machine, now) => {
        let known = measured.get(machine.id);
        if (!known || known.parent !== machine.parent || now - known.at >= MEASURE) {
            known = {at: now, parent: machine.parent, pieces: piecesOf(THREE, machine)};
            measured.set(machine.id, known);
        }
        const [round, picture] = [stageBox(), canvas.getBoundingClientRect()];
        return seenAs(THREE, known.pieces, machine.parent.matrixWorld, env.camera(), {left: picture.left - round.left,
            top: picture.top - round.top, width: picture.width, height: picture.height});
    };

    /**
     * The machine worked at now, of all there are.
     *
     * @param {number} now ms
     * @returns {Object|null}
     */
    const nearest = (now) => {
        let found = null;
        const round = stageBox();
        env.machines().forEach((machine) => {
            machine.parent.worldToLocal(spot.set(...env.eyes()));
            const [x, z] = [spot.x, spot.z];
            const far = Math.hypot(x, z);
            // (Looked at only from near: the others need not be measured.)
            if (far <= machine.front + 1 && (!found || far < found.far)
                    && isWorkedAt({x: x, z: z, front: machine.front, box: boxOf(machine, now), stage: round},
                        !!worked && worked.id === machine.id)) {
                found = {far: far, machine: machine};
            }
        });
        return found ? found.machine : null;
    };

    /**
     * An element goes back to its own place.
     *
     * @param {HTMLElement} element
     */
    const release = (element) => {
        if (moved.has(element)) {
            moved.delete(element);
            element.classList.remove('vrroom-npc-besidework', 'vrroom-besidework');
        }
    };

    /** Fold the interface for the machine worked at, or open it out again; the keyboard's place is never lost. */
    const fold = () => {
        const on = !!worked && small;
        if (on === stage.classList.contains('vrroom-working')) {
            return;
        }
        const active = document.activeElement;
        stage.classList.toggle('vrroom-working', on);
        const more = find('[data-action="vrroom-more-toggle"]');
        if (active && active !== stage && stage.contains(active) && active.offsetParent === null && more) {
            more.focus({preventScroll: true});
        }
        if (!on) {
            FOLLOW.map(find).filter((element) => element).forEach(release);
        }
    };

    /**
     * What stands on the stage already, but not in an element itself.
     *
     * @param {HTMLElement} element
     * @param {string} [more] Selectors of more to keep clear of.
     * @returns {Object[]} [{left, top, right, bottom}] in the stage's coordinates
     */
    const kept = (element, more = '') => {
        const round = stageBox();
        const room = (typeof stage.closest === 'function' && stage.closest('.vrroom-viewport')) || stage;
        return Array.from(room.querySelectorAll(KEEP + more)).filter((one) => one !== element && !element.contains(one))
            .map((one) => one.getBoundingClientRect())
            // (What only a screen reader has is a pixel big.)
            .filter((r) => r.width > 1 && r.height > 1)
            .map((r) => ({left: r.left - round.left, top: r.top - round.top, right: r.right - round.left,
                bottom: r.bottom - round.top}));
    };

    const keyOf = (element) => [stage.offsetWidth, stage.offsetHeight, element.querySelectorAll('.d-none').length,
        element.textContent].join('|');

    /**
     * How big an element is where it is not moved for a machine.
     *
     * @param {HTMLElement} element
     * @param {string} name The class it is moved by.
     * @returns {Object} {width, height}
     */
    const sizeOf = (element, name) => {
        const known = moved.get(element);
        if (known && known.key === keyOf(element)) {
            return known.size;
        }
        element.classList.remove(name);
        return {width: element.offsetWidth, height: element.offsetHeight};
    };

    /**
     * Put an element into its place beside the machine.
     *
     * @param {HTMLElement} element
     * @param {string} name The class it is moved by.
     * @param {Object} size sizeOf()'s.
     * @param {Object} to {x, y}
     * @param {Object[][]} keeps What to keep clear of; the first list with which there is a place counts.
     * @returns {Object|null} As placeBeside()
     */
    const putBeside = (element, name, size, to, keeps) => {
        const known = moved.get(element);
        const key = keyOf(element);
        const isSame = !!known && known.key === key;
        const edges = (element.offsetHeight || 0) - (element.clientHeight || element.offsetHeight || 0);
        const full = isSame ? known.full : {width: size.width, height: Math.max(size.height, (element.scrollHeight || 0) + edges)};
        const place = keeps.reduce((found, keep) => found || placeBeside({size: full, stage: {width: stageBox().width,
            height: stageBox().height}, keep: keep, machine: worked.box, to: to, before: known ? known.place : null}), null);
        if (!place) {
            release(element);
            return null;
        }
        const was = isSame ? known.place : {};
        moved.set(element, {key: key, size: size, full: full, place: place});
        element.classList.add(name);
        [['left', place.left], ['top', place.top], ['width', place.width], ['height', place.room]].forEach(([what, px]) => {
            if (was[what === 'height' ? 'room' : what] !== px) {
                element.style.setProperty('--vrroom-work-' + what, Math.round(px) + 'px');
            }
        });
        return place;
    };

    /** On a small screen: a role's badge, an announcement and the notices, each into a place of its own. */
    const follow = () => {
        FOLLOW.forEach((selector, i) => {
            const element = find(selector);
            const size = element ? sizeOf(element, 'vrroom-besidework') : null;
            if (!size || !size.width || !size.height) {
                if (element) {
                    release(element);
                }
                return;
            }
            // A bubble keeps clear of the badge, so the badge does not of the bubble: they would chase each other.
            const before = i ? [''].concat('.vrroom-npc-bubble', FOLLOW.slice(1, i)).join(', ') : '';
            // What hudlayout.js moved off the joystick.
            Object.assign(element.style, {left: '', maxWidth: '', transform: ''});
            putBeside(element, 'vrroom-besidework', size, {x: stageBox().width / 2, y: 0}, [kept(element, before)]);
        });
    };

    return {
        /**
         * Once a frame.
         *
         * @param {number} now ms
         */
        update(now) { // eslint-disable-line complexity
            if (now - looked >= EVERY) {
                looked = now;
                const machine = nearest(now);
                const id = machine ? machine.id : null;
                if (id !== wanted) {
                    wanted = id;
                    since = now;
                }
                const isOpen = isPanelOpen();
                // Nothing moves under a thumb on the joystick, nor under a menu that is open.
                if (id !== (worked ? worked.id : null) && now - since >= (id ? COMES : LEAVES) && !held && !isOpen) {
                    worked = machine ? {id: id, machine: machine, box: null} : null;
                } else if (worked && worked.id === id) {
                    // The room may have been built again meanwhile.
                    worked.machine = machine;
                }
                small = typeof window.matchMedia === 'function' && window.matchMedia(PHONE).matches;
                const isNowhere = !document.activeElement || document.activeElement === document.body;
                if (wasopen && !isOpen && worked && small && isNowhere) {
                    // A panel closed whose button is folded away.
                    const more = find('[data-action="vrroom-more-toggle"]');
                    if (more) {
                        more.focus({preventScroll: true});
                    }
                }
                wasopen = isOpen;
            }
            if (worked) {
                worked.box = boxOf(worked.machine, now);
            }
            fold();
            if (worked && worked.box && small) {
                follow();
            }
        },

        working: () => (worked && worked.box ? {id: worked.id, box: worked.box} : null),

        /**
         * How big a bubble is where it is not moved for a machine: what its place is reckoned with.
         *
         * @param {HTMLElement} element
         * @returns {Object} {width, height}
         */
        size: (element) => sizeOf(element, 'vrroom-npc-besidework'),

        /**
         * Keep a bubble off the machine that is worked at.
         *
         * @param {HTMLElement} element The bubble.
         * @param {Object} at {left, top}: its middle and its foot, where it would go.
         * @param {Object} size size()'s.
         * @param {Object} [around] {face (the head of the one who speaks, as seen, or null), boxes (more to keep clear of)}
         * @returns {Object} {left, top}: its middle and its foot
         */
        clear(element, at, size, around = {}) {
            const box = {left: at.left - size.width / 2, right: at.left + size.width / 2, top: at.top - size.height,
                bottom: at.top};
            if (!worked || !worked.box || (!small && !meets(box, worked.box))) {
                release(element);
                return at;
            }
            const face = around.face ? [around.face] : [];
            // On a small screen the notices make way for the bubble; on a wide one they stay where they are.
            const keep = kept(element, small ? '' : ', .vrroom-notice').concat(around.boxes || []);
            const to = around.face ? {x: (around.face.left + around.face.right) / 2, y: (around.face.top + around.face.bottom) / 2}
                : {x: at.left, y: at.top - size.height / 2};
            const place = putBeside(element, 'vrroom-npc-besidework', size, to, [keep.concat(face), keep]);
            if (!place) {
                return at;
            }
            const height = element.offsetHeight;
            const top = small ? place.top : Math.max(place.top, Math.min(place.top + place.room - height, to.y - height / 2));
            return {left: place.left + place.width / 2, top: top + height};
        },

        /** The room stops: everything back in its place. */
        dispose() {
            worked = null;
            fold();
            Array.from(moved.keys()).forEach(release);
            measured.clear();
            if (stick) {
                listeners.forEach(([type, heard]) => stick.removeEventListener(type, heard));
            }
        },
    };
};
