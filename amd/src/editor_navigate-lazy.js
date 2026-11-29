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
 * Moving round the room in the room editor: three views, switched by a labelled control over the preview.
 *
 * - Walk: the visitor's own walker (vrroomruntime_builtin/controls, with the room's walk mesh, stairs and paths
 *   round the furniture): W/S or the arrows walk, A/D turn, drag to look, a click on the floor walks there, a
 *   click on a staircase goes up or down it; Fly floats above things. A click on a thing is the editor's (it
 *   chooses or places it) before it is a walk.
 * - Overview: the orbit camera round the room (OrbitControls).
 * - Plan: one floor from straight above, cut at head height over that floor so its ceiling and the floors above
 *   are out of the way; a floor list chooses the floor in a room with several.
 * A short hint over the preview says what the current view does; "?" opens the full list. Photo rooms keep their
 * own look-around (the switch is hidden there).
 *
 * @module     mod_vrroom/editor_navigate-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {attach} from 'vrroomruntime_builtin/controls';
import Log from 'core/log';
import {getString, getStrings} from 'core/str';

/** @var {string[]} The views, in the switch's order. */
export const VIEWS = ['walk', 'overview', 'plan'];

/** @var {number} Eye height of the walker (m), as in the viewer. */
const EYE = 1.6;

/** @var {number} Where the plan cuts the room above its floor (m): over a person's head, under a ceiling. */
const PLANCUT = 2.3;

/** @var {Object} The pointer over a staircase: which way a click goes. */
const STAIRCURSORS = {up: 'n-resize', down: 's-resize'};

/** @var {number[]} The heights below and above a floor that count as that floor's walkable area (m). */
const FLOORBAND = [0.4, 0.6];

/** @var {number} Margin round a floor's walkable area when the Overview and the Plan frame it (m). */
const FRAMEMARGIN = 1;

/** @var {number} How far in front of a thing the Walk view stands to show it (m). */
const SHOWDISTANCE = 2.2;

/**
 * Start moving round the room.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} env {stage, canvas, camera, orbit, renderer, handle() → the drawn room's handle or null,
 *     room() → the room's walk data {bounds, walkclear, stairs, levels} or null, onClick(ndc) → true when the
 *     editor used a click (chose or placed a thing; no walk then), onView(view) (the view changed)}.
 * @returns {Object} {update(dt), getView(), setView(view), setRoom(movecamera, scene), setPhoto(on),
 *     setSuspended(on), goStart(scene), showPoint(point, opts), getFeet(), setPlacing(name), isWalking(), destroy()}
 */
export const createNavigator = (THREE, env) => {
    const {stage, canvas, camera, orbit, renderer} = env;
    const nav = stage.querySelector('[data-region="vrroom-editor-nav"]');
    const hint = stage.querySelector('[data-region="vrroom-editor-viewhint"]');
    const helpbutton = stage.querySelector('[data-action="vrroom-editor-viewhelp"]');
    const helppanel = stage.querySelector('[data-region="vrroom-editor-viewhelp"]');
    const levelselect = stage.querySelector('[data-region="vrroom-editor-level"]');
    const flybutton = stage.querySelector('[data-action="vrroom-editor-fly"]');
    const putbutton = stage.querySelector('[data-action="vrroom-editor-puthere"]');
    let view = 'walk';
    let photo = false;
    let suspended = false;
    let level = 0;
    let placing = null;
    let destroyed = false;
    const strings = {};
    const cut = new THREE.Plane(new THREE.Vector3(0, -1, 0), PLANCUT);
    // The orbit camera's own settings, given back when the plan (which changes them) is left.
    const orbitdefaults = {
        enableRotate: orbit.enableRotate,
        screenSpacePanning: orbit.screenSpacePanning,
        minPolarAngle: orbit.minPolarAngle,
        maxPolarAngle: orbit.maxPolarAngle,
        mouseButtons: Object.assign({}, orbit.mouseButtons),
        touches: Object.assign({}, orbit.touches),
    };

    // What the walker may not pass through: the room's own model, its blocks and 3D models (as in the viewer);
    // made again when the drawn room changes.
    let obstaclecache = null;
    const obstacles = () => {
        const handle = env.handle();
        if (!handle) {
            return [];
        }
        if (obstaclecache && obstaclecache.handle === handle) {
            return obstaclecache.list;
        }
        const list = [];
        const add = (object) => {
            if (object) {
                object.traverseVisible((node) => {
                    if (node.isMesh) {
                        list.push(node);
                    }
                });
            }
        };
        if (handle.environment && !handle.environment.panorama) {
            add(handle.environment.group);
        }
        handle.props.forEach((record) => add(record.mesh));
        handle.items.forEach((record) => {
            if (record.kind === 'model') {
                add(record.group);
            }
        });
        obstaclecache = {handle: handle, list: list, room: new Set()};
        if (handle.environment && handle.environment.group) {
            handle.environment.group.traverse((node) => {
                if (node.isMesh) {
                    obstaclecache.room.add(node);
                }
            });
        }
        return list;
    };
    const walkmesh = () => {
        const handle = env.handle();
        const e = handle ? handle.environment : null;
        return e && !e.panorama && e.walk ? e.walk : null;
    };
    const roomdata = () => env.room() || {};

    const controls = attach(camera, canvas, {
        obstacles: obstacles,
        walkclear: () => Number(roomdata().walkclear) || 0,
        isRoom: (mesh) => {
            obstacles();
            return !!obstaclecache && obstaclecache.room.has(mesh);
        },
        bounds: null,
        eyeHeight: EYE,
        walkmesh: walkmesh,
        stairs: () => (Array.isArray(roomdata().stairs) && roomdata().stairs.length ? roomdata().stairs : null),
        onClick: (ndc) => (typeof env.onClick === 'function' ? !!env.onClick(ndc) : false),
        // Over a staircase the pointer says which way a click goes.
        onStairHover: (dir) => {
            canvas.style.cursor = STAIRCURSORS[dir] || '';
        },
        onHome: () => goStart(env.scene ? env.scene() : null),
        onMovement: () => showButtons(),
    });
    controls.setEnabled(false);

    /**
     * The floors of the room: [{name, y}], one at least.
     *
     * @returns {Object[]}
     */
    const levels = () => {
        const list = Array.isArray(roomdata().levels) ? roomdata().levels.filter((l) => l && Number.isFinite(Number(l.y))) : [];
        return list.length ? list.map((l) => ({name: String(l.name || l.key || ''), y: Number(l.y), start: l.start || null}))
            : [{name: '', y: 0, start: null}];
    };

    /**
     * The floor nearest under a height.
     *
     * @param {number} y Height.
     * @returns {number} Its index.
     */
    const levelAt = (y) => {
        let best = 0;
        levels().forEach((l, i) => {
            if (l.y <= y + 0.5 && l.y >= levels()[best].y) {
                best = i;
            }
        });
        return best;
    };

    /** The camera's facing on the floor (unit vector) and its yaw in degrees. */
    const facing = () => {
        const d = new THREE.Vector3();
        camera.getWorldDirection(d);
        d.y = 0;
        if (d.lengthSq() < 1e-6) {
            d.set(0, 0, -1);
        }
        d.normalize();
        return {direction: d, yaw: Math.atan2(-d.x, -d.z) * 180 / Math.PI};
    };

    /**
     * Stand the walker at a floor point (the nearest free spot), facing a yaw.
     *
     * @param {number[]} p [x, y, z] (y: the floor height looked for).
     * @param {number} yaw Degrees.
     */
    const standAt = (p, yaw) => {
        const found = controls.findStart(p, yaw, {});
        controls.teleport(found && found.position ? found.position : p, yaw);
    };

    /**
     * The hint over the preview for the current view (or for placing a thing).
     *
     * @param {Object[]} floors The room's floors.
     * @param {boolean} flying Whether the walker flies.
     */
    const showHint = (floors, flying) => {
        if (!hint) {
            return;
        }
        hint.classList.toggle('d-none', photo);
        let key = `editorviewhint_${view}`;
        let a;
        if (placing) {
            key = 'editorviewhint_placing';
            a = placing;
        } else if (view === 'walk' && flying) {
            key = 'editorviewhint_fly';
        } else if (view === 'plan') {
            a = floors[level] && floors[level].name ? floors[level].name : (strings.floor || '');
        }
        const show = (text) => {
            if (!destroyed) {
                hint.textContent = text;
            }
        };
        if (a === undefined && strings[key]) {
            show(strings[key]);
        } else {
            getString(key, 'mod_vrroom', a).then(show).catch((e) => Log.debug(e));
        }
    };

    /** Bring the hint, the buttons and the floor list up to date. */
    const showButtons = () => {
        if (!nav) {
            return;
        }
        nav.classList.toggle('d-none', photo);
        nav.querySelectorAll('[data-action="vrroom-editor-view"]').forEach((button) => {
            const on = button.dataset.view === view;
            button.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        const floors = levels();
        if (levelselect) {
            levelselect.classList.toggle('d-none', floors.length < 2);
            const options = floors.map((l, i) => `${i}:${l.name}`).join('|');
            if (levelselect.dataset.options !== options) {
                levelselect.dataset.options = options;
                levelselect.replaceChildren(...floors.map((l, i) => {
                    const option = document.createElement('option');
                    option.value = String(i);
                    option.textContent = l.name || String(i + 1);
                    return option;
                }));
            }
            levelselect.value = String(level);
        }
        const flying = controls.getMovement() !== 'walk';
        if (flybutton) {
            flybutton.classList.toggle('d-none', view !== 'walk');
            flybutton.setAttribute('aria-pressed', flying ? 'true' : 'false');
        }
        if (putbutton) {
            putbutton.classList.toggle('d-none', view !== 'walk' || !putbutton.dataset.available);
        }
        canvas.classList.toggle('vrroom-editor-walking', view === 'walk' && !photo);
        canvas.classList.toggle('vrroom-editor-placing', !!placing);
        if (helpbutton) {
            helpbutton.classList.toggle('d-none', photo);
        }
        if (helppanel && photo) {
            helppanel.classList.add('d-none');
        }
        showHint(floors, flying);
    };

    /** Set the orbit camera up for the plan (from straight above, panning) or give it its own settings back. */
    const setOrbitFor = () => {
        const plan = view === 'plan';
        orbit.enableRotate = plan ? false : orbitdefaults.enableRotate;
        orbit.screenSpacePanning = plan ? true : orbitdefaults.screenSpacePanning;
        orbit.minPolarAngle = plan ? 0 : orbitdefaults.minPolarAngle;
        orbit.maxPolarAngle = plan ? 0.001 : orbitdefaults.maxPolarAngle;
        orbit.mouseButtons = plan ? {LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN}
            : Object.assign({}, orbitdefaults.mouseButtons);
        orbit.touches = plan ? {ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN} : Object.assign({}, orbitdefaults.touches);
        orbit.enabled = view !== 'walk' && !suspended;
        // The overview and the plan cut the room at head height over the chosen floor (a doll's house): its
        // ceiling and the floors above are out of the way. Walk shows the whole room.
        renderer.clippingPlanes = view === 'walk' ? [] : [cut];
        cut.constant = levels()[level].y + PLANCUT;
    };

    /**
     * The chosen floor's walkable area on the ground (its walk mesh's triangles at that floor's height), with a margin;
     * without a walk mesh, the room's bounds. Not the model's whole ground (a road, a car park, lawns).
     *
     * @returns {Object|null} {min: [x, z], max: [x, z]}
     */
    const floorBox = () => {
        const handle = env.handle();
        const wm = walkmesh();
        const y = levels()[level].y;
        let box = wm && typeof wm.extent === 'function' ? wm.extent(y - FLOORBAND[0], y + FLOORBAND[1]) : null;
        if (!box) {
            const b = handle && handle.environment ? handle.environment.bounds : null;
            if (!b || !Array.isArray(b.min) || !Array.isArray(b.max)) {
                return null;
            }
            box = {min: [b.min[0], b.min[2]], max: [b.max[0], b.max[2]]};
        }
        return {min: [box.min[0] - FRAMEMARGIN, box.min[1] - FRAMEMARGIN],
            max: [box.max[0] + FRAMEMARGIN, box.max[1] + FRAMEMARGIN]};
    };

    /**
     * How far the camera stands from the floor to see all of its walkable area in the preview (x across, z up the
     * view).
     *
     * @returns {number} Metres.
     */
    const planHeight = () => {
        const box = floorBox();
        if (!box) {
            return 14;
        }
        const tanv = Math.tan(camera.fov * Math.PI / 360);
        const tanh = tanv * Math.max(0.1, camera.aspect || 1);
        const fit = Math.max((box.max[1] - box.min[1]) / 2 / tanv, (box.max[0] - box.min[0]) / 2 / tanh);
        return Math.max(4, Math.min(120, fit));
    };

    /**
     * The middle of the chosen floor's walkable area.
     *
     * @returns {Object} {x, z}
     */
    const floorMiddle = () => {
        const box = floorBox();
        return box ? {x: (box.min[0] + box.max[0]) / 2, z: (box.min[1] + box.max[1]) / 2} : {x: 0, z: 0};
    };

    /**
     * Look at the plan of the chosen floor over a point (x, z).
     *
     * @param {number} x X.
     * @param {number} z Z.
     */
    const planOver = (x, z) => {
        const y = levels()[level].y;
        orbit.target.set(x, y, z);
        camera.position.set(x, y + planHeight(), z + 0.001);
        orbit.update();
    };

    /**
     * Look at a point of the chosen floor from above at an angle (over the cut), from behind a facing.
     *
     * @param {Object} at {x, z}
     * @param {Object|null} f THREE.Vector3 facing on the floor, or null (from the south).
     */
    const overviewOver = (at, f) => {
        const y = levels()[level].y;
        const back = Math.max(5, planHeight() * 0.75);
        const dx = f ? -f.x : 0;
        const dz = f ? -f.z : 1;
        orbit.target.set(at.x, y, at.z);
        camera.position.set(at.x + back * dx, y + PLANCUT + back * 0.9, at.z + back * dz);
        orbit.update();
    };

    /**
     * Switch to a view.
     *
     * @param {string} next walk, overview or plan.
     */
    const setView = (next) => {
        if (!VIEWS.includes(next) || photo) {
            return;
        }
        const before = view;
        const at = before === 'walk' ? (() => {
            const f = facing();
            const p = controls.getPosition();
            return {x: p[0] + 2 * f.direction.x, y: p[1], z: p[2] + 2 * f.direction.z, yaw: f.yaw};
        })() : {x: orbit.target.x, y: orbit.target.y, z: orbit.target.z, yaw: facing().yaw};
        view = next;
        if (next === 'walk') {
            controls.stopWalk();
            if (before !== 'walk') {
                // Where the overview or the plan was looking: on the floor there (the plan's floor), facing the
                // way the camera faced.
                const y = before === 'plan' ? levels()[level].y : at.y;
                standAt([at.x, y, at.z], at.yaw);
            }
        } else if (before === 'walk' || before === next) {
            level = levelAt(at.y);
        }
        controls.setEnabled(next === 'walk' && !suspended);
        if (next !== 'walk' && controls.getMovement() !== 'walk') {
            controls.setMovement('walk', false);
        }
        setOrbitFor();
        if (next === 'plan') {
            // The whole of the chosen floor.
            const middle = floorMiddle();
            planOver(middle.x, middle.z);
        } else if (next === 'overview' && before !== 'overview') {
            overviewOver(floorMiddle(), before === 'plan' ? null : facing().direction);
        }
        showButtons();
        if (typeof env.onView === 'function') {
            env.onView(view);
        }
    };

    /**
     * Go to the room's first start point (every view): stand on it, look at it from above and behind, or the plan
     * of its floor.
     *
     * @param {Object|null} scene Scene document.
     */
    const goStart = (scene) => {
        const spawn = scene && Array.isArray(scene.spawn) && scene.spawn.length ? scene.spawn[0] : null;
        const p = spawn && Array.isArray(spawn.position) ? spawn.position.map(Number) : [0, 0, 0];
        const yaw = spawn ? Number(spawn.yaw) || 0 : 0;
        level = levelAt(p[1]);
        if (view === 'walk') {
            // Where a visitor starts: the nearest spot to the start point a person fits (as the viewer does).
            controls.setMovement('walk', false);
            standAt(p, yaw);
            controls.setLook(yaw, 0);
        } else if (view === 'plan') {
            setOrbitFor();
            planOver(p[0], p[2]);
        } else {
            const r = yaw * Math.PI / 180;
            setOrbitFor();
            overviewOver({x: p[0], z: p[2]}, new THREE.Vector3(-Math.sin(r), 0, -Math.cos(r)));
        }
        showButtons();
    };

    /**
     * Show a point of the room: in Walk stand SHOWDISTANCE in front of it, facing it; in the plan centre its floor
     * on it. (The overview frames things itself.)
     *
     * @param {Object} point THREE.Vector3 in the room.
     * @param {Object} [opts] {facing: degrees the thing faces (stand in front of that face)}
     * @returns {boolean} Whether this view showed it.
     */
    const showPoint = (point, opts = {}) => {
        if (view === 'plan') {
            level = levelAt(point.y);
            setOrbitFor();
            planOver(point.x, point.z);
            showButtons();
            return true;
        }
        if (view !== 'walk') {
            return false;
        }
        let dx;
        let dz;
        if (Number.isFinite(opts.facing)) {
            const r = opts.facing * Math.PI / 180;
            // A thing faces its +z turned by its yaw: stand out there.
            dx = Math.sin(r);
            dz = Math.cos(r);
        } else {
            const p = controls.getPosition();
            dx = p[0] - point.x;
            dz = p[2] - point.z;
            const length = Math.hypot(dx, dz);
            if (length < 1e-3) {
                dx = 0;
                dz = 1;
            } else {
                dx /= length;
                dz /= length;
            }
        }
        const from = [point.x + SHOWDISTANCE * dx, point.y - 0.8, point.z + SHOWDISTANCE * dz];
        const yaw = Math.atan2(dx, dz) * 180 / Math.PI;
        controls.setMovement('walk', false);
        standAt(from, yaw);
        // Look at its height.
        const feet = controls.getPosition();
        const distance = Math.max(0.5, Math.hypot(feet[0] - point.x, feet[2] - point.z));
        const look = Math.atan2(point.y - (feet[1] + EYE), distance) * 180 / Math.PI;
        controls.setLook(Math.atan2(feet[0] - point.x, feet[2] - point.z) * 180 / Math.PI, Math.max(-60, Math.min(60, look)));
        return true;
    };

    // The switch, the floor list, flying and the help.
    const onNavClick = (e) => {
        const button = e.target.closest('[data-action]');
        if (!button || button.disabled) {
            return;
        }
        switch (button.dataset.action) {
            case 'vrroom-editor-view':
                setView(button.dataset.view);
                canvas.focus({preventScroll: true});
                break;
            case 'vrroom-editor-fly':
                controls.setMovement(controls.getMovement() === 'walk' ? 'fly' : 'walk');
                showButtons();
                canvas.focus({preventScroll: true});
                break;
            case 'vrroom-editor-viewhelp': {
                const open = helppanel.classList.contains('d-none');
                helppanel.classList.toggle('d-none', !open);
                button.setAttribute('aria-expanded', open ? 'true' : 'false');
                break;
            }
        }
    };
    stage.addEventListener('click', onNavClick);
    const onLevel = () => {
        const chosen = Number(levelselect.value);
        const floor = levels()[chosen];
        if (!floor) {
            return;
        }
        level = chosen;
        if (view === 'plan') {
            setOrbitFor();
            const middle = floorMiddle();
            planOver(middle.x, middle.z);
        } else if (view === 'overview') {
            setOrbitFor();
            overviewOver(floorMiddle(), facing().direction);
        } else if (view === 'walk') {
            // The floor's own start when it has one, else straight up or down from here.
            const p = controls.getPosition();
            if (floor.start && Array.isArray(floor.start.position)) {
                controls.teleport(floor.start.position.map(Number), Number(floor.start.yaw) || 0);
            } else {
                standAt([p[0], floor.y, p[2]], controls.getYaw());
            }
        }
        showButtons();
    };
    if (levelselect) {
        levelselect.addEventListener('change', onLevel);
    }
    const onHelpKey = (e) => {
        if (e.key === 'Escape' && helppanel && !helppanel.classList.contains('d-none')) {
            helppanel.classList.add('d-none');
            helpbutton.setAttribute('aria-expanded', 'false');
            helpbutton.focus();
        }
    };
    stage.addEventListener('keydown', onHelpKey);

    getStrings(['editorviewhint_walk', 'editorviewhint_overview', 'editorviewhint_fly', 'editorviewfloor']
        .map((key) => ({key: key, component: 'mod_vrroom'}))).then((list) => {
        ['editorviewhint_walk', 'editorviewhint_overview', 'editorviewhint_fly', 'floor'].forEach((key, i) => {
            strings[key] = list[i];
        });
        showButtons();
        return null;
    }).catch((e) => Log.debug(e));

    return {
        VIEWS: VIEWS,
        controls: controls,

        /**
         * Move on by dt seconds: the walker in Walk, the orbit camera otherwise.
         *
         * @param {number} dt Seconds.
         */
        update(dt) {
            if (view === 'walk' && !photo) {
                controls.update(dt);
            } else {
                orbit.update();
            }
        },

        getView: () => (photo ? 'photo' : view),
        setView: setView,

        /**
         * A room was drawn: its bounds for the walker, its floors for the list; with movecamera, go to its start.
         *
         * @param {boolean} movecamera Whether to go to the start point.
         * @param {Object|null} scene Scene document.
         */
        setRoom(movecamera, scene) {
            obstaclecache = null;
            const handle = env.handle();
            controls.setBounds(handle && handle.environment ? handle.environment.bounds : null);
            if (level >= levels().length) {
                level = 0;
            }
            controls.setEnabled(view === 'walk' && !photo && !suspended);
            setOrbitFor();
            if (movecamera) {
                goStart(scene);
            }
            showButtons();
        },

        /** The room's things changed (new blocks or models): the walker's paths are made again. */
        refresh() {
            obstaclecache = null;
        },

        /**
         * A photo room has its own look-around: no walking, no plan.
         *
         * @param {boolean} on Photo room.
         */
        setPhoto(on) {
            photo = on;
            controls.setEnabled(!on && view === 'walk' && !suspended);
            if (on) {
                renderer.clippingPlanes = [];
                orbit.enabled = !suspended;
            } else {
                setOrbitFor();
            }
            showButtons();
        },

        /**
         * Hold the camera still (while a thing is dragged).
         *
         * @param {boolean} on Hold.
         */
        setSuspended(on) {
            suspended = on;
            controls.setEnabled(!on && view === 'walk' && !photo);
            orbit.enabled = !on && (view !== 'walk' || photo);
        },

        goStart: goStart,
        showPoint: showPoint,

        /**
         * Where the walker stands and faces (Walk only).
         *
         * @returns {Object|null} {position: [x, y, z], yaw}
         */
        getFeet: () => (view === 'walk' && !photo ? {position: controls.getPosition(), yaw: controls.getYaw()} : null),

        /**
         * Say that the next click places a thing (its name), or stop saying it (null).
         *
         * @param {string|null} name The thing's name.
         */
        setPlacing(name) {
            placing = name || null;
            showButtons();
        },

        /**
         * Offer "Put it where I am standing" (for a station or a start point).
         *
         * @param {boolean} on Offer it.
         */
        setPutAvailable(on) {
            if (putbutton) {
                if (on) {
                    putbutton.dataset.available = '1';
                } else {
                    delete putbutton.dataset.available;
                }
            }
            showButtons();
        },

        /** Release the walker and the listeners. */
        destroy() {
            destroyed = true;
            stage.removeEventListener('click', onNavClick);
            stage.removeEventListener('keydown', onHelpKey);
            if (levelselect) {
                levelselect.removeEventListener('change', onLevel);
            }
            renderer.clippingPlanes = [];
            controls.detach();
        },
    };
};
