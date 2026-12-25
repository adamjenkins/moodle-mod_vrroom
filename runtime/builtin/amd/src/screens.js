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
 * Presentation screens in the built-in viewer: a slide deck on a room's screen, paged at its lectern.
 *
 * A room declares a screen as a picture slot of kind 'screen' and a lectern for it ({name, screen, position,
 * yaw, next?, prev?, monitor?, arrows? (true: its button nodes carry their own arrows)}; environment_registry). The
 * launch config carries the activity's decks by screen name (deck_manager::describe(): pages and a page URL with
 * {n}). A ready deck shows on its screen, fitted with dark bars, and the room's own picture there (the slot's node)
 * is hidden; while a deck is being prepared the room keeps its own picture.
 *
 * Only the current page and its two neighbours are loaded (textures of at most 1600 px; the rest disposed),
 * so a 100-page deck never sits in memory, least of all in a headset.
 *
 * Paging: the lectern's next and previous buttons (its nodes, or two drawn buttons on its top) by click, tap or
 * a headset's select, and Page Down / Page Up (also ] and [) while the walker stands at the lectern (a 1.2 m
 * circle in front of it). Each change is announced ("Slide 4 of 12"). The lectern's monitor (its node, when
 * there is one) shows the same page.
 *
 * In a live room the page is shared (env.share(screen, page) / pageFrom(screen, page)); who may change it is
 * env.mayPresent(atLectern).
 *
 * The lectern's two buttons page by where they are, not by what the room calls them: from the presenter's side the
 * left one goes back and the right one forward, each marked with an arrow (◀ ▶) on its top. Standing at a lectern
 * whose screen shows a deck, a bar at the foot of the view gives the same: ◀ Previous, Bigger view, Next ▶ (always
 * left to right, as the buttons are, in every language).
 *
 * The bigger view is the presenter's own: pointing at the lectern's monitor (or Bigger view, a tap on the monitor,
 * or a headset's select on it) shows the current page large over the top right of the view, clear of the bar and of
 * the panels. It follows the page, goes when the pointer leaves the monitor (or on a second tap, Bigger view again,
 * or Escape), and is a page element of this browser only: nothing of it is drawn in the room or sent to anyone. In a
 * headset it is a picture held in front of the presenter, in their own view only (untested in a headset).
 *
 * @module     vrroomruntime_builtin/screens
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {get_string as getString, get_strings as getStrings} from 'core/str';
import Log from 'core/log';
import {findNode} from 'vrroomruntime_builtin/slides';

/** @var {number} Radius (m) of the presenter's place in front of a lectern, and how far in front its centre is. */
const ZONE = 1.2;

/** @var {number} How many pages either side of the current one stay loaded. */
const KEEP = 1;

/** @var {number} Least time (ms) between two looks at what the pointer is over (the lectern's monitor). */
const HOVER_EVERY = 80;

/** @var {number} Width (px) of the picture a lectern's monitor shows a page on. */
const MONITOR_WIDTH = 1024;

/**
 * The pages to keep loaded around a page.
 *
 * @param {number} page Current page (1-based).
 * @param {number} pages Number of pages.
 * @returns {number[]}
 */
export const keptPages = (page, pages) => {
    const kept = [];
    for (let p = Math.max(1, page - KEEP); p <= Math.min(pages, page + KEEP); p++) {
        kept.push(p);
    }
    return kept;
};

/**
 * Whether a floor point is in a lectern's presenter place: within ZONE of the point ZONE in front of it
 * (front: the lectern's yaw, as an item's rotation y), on its floor.
 *
 * @param {Object} lectern {position, yaw}.
 * @param {number[]} p [x, y, z] feet.
 * @returns {boolean}
 */
export const atLectern = (lectern, p) => {
    const a = Number(lectern.yaw) * Math.PI / 180;
    const cx = lectern.position[0] + Math.sin(a) * ZONE;
    const cz = lectern.position[2] + Math.cos(a) * ZONE;
    return Math.hypot(p[0] - cx, p[2] - cz) <= ZONE && Math.abs(p[1] - lectern.position[1]) < 1.5;
};

/**
 * Create the screens of the current room.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} env {camera, canvas, decks (by screen name), position() (the walker's feet), announce(text),
 *     isXr(), mayPresent(atLectern) (default: yes), share(screen, page) (live rooms), helpLines}
 * @returns {Object} {setRoom(root, ...environments), click(ndc), select(object), page(screen, page, remote),
 *     atLectern(screen, feet), atAnyLectern(feet), current(screen), dispose()}
 */
export const createScreens = (THREE, env) => {
    const raycaster = new THREE.Raycaster();
    const loader = new THREE.TextureLoader();
    // This room's screens: [{slot, deck, page, group, plane, back, textures: Map, node, monitor, buttons: []}].
    let screens = [];
    let lecterns = [];
    let roomroot = null;
    const strings = {};

    // The presenter's bar and bigger view: elements of this page only, never drawn in the room or shared.
    const stage = env.canvas ? env.canvas.parentElement : null;
    const bar = document.createElement('div');
    bar.className = 'vrroom-lecternbar d-none';
    bar.dir = 'ltr';
    bar.setAttribute('role', 'group');
    const barbutton = (action, text) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'vrroom-gbtn';
        b.dataset.action = `vrroom-lectern-${action}`;
        b.textContent = text;
        bar.append(b);
        return b;
    };
    const prevbutton = barbutton('prev', '◀');
    const biggerbutton = barbutton('bigger', '');
    biggerbutton.setAttribute('aria-pressed', 'false');
    const nextbutton = barbutton('next', '▶');
    const zoom = document.createElement('figure');
    zoom.className = 'vrroom-lecternzoom d-none';
    zoom.setAttribute('aria-hidden', 'true');
    const zoomimage = document.createElement('img');
    zoomimage.alt = '';
    const zoomnote = document.createElement('figcaption');
    zoom.append(zoomimage, zoomnote);
    if (stage) {
        stage.append(zoom, bar);
    }
    getStrings(['lecternprev', 'lecternnext', 'lecternbigger', 'lecternbar'].map((key) => ({key: key,
        component: 'vrroomruntime_builtin'}))).then(([prev, next, bigger, label]) => {
        prevbutton.textContent = `◀ ${prev}`;
        nextbutton.textContent = `${next} ▶`;
        biggerbutton.textContent = bigger;
        bar.setAttribute('aria-label', label);
        return null;
    }).catch((e) => Log.debug(e));
    // The bigger view: {screen, mode: 'hover'|'pinned'} while shown, and a headset's picture of it.
    let zoomed = null;
    let xrzoom = null;
    getString('slidesnotallowed', 'vrroomruntime_builtin').then((s) => {
        strings.notallowed = s;
        return s;
    }).catch((e) => Log.debug(e));

    const urlOf = (screen, n) => String(screen.deck.pageurl).replace('{n}', String(n));

    const disposeTexture = (texture) => {
        if (texture && texture.dispose) {
            texture.dispose();
        }
    };

    /**
     * Load the kept pages, show the current one, dispose the others.
     *
     * @param {Object} screen A screen record.
     */
    const show = (screen) => {
        const kept = keptPages(screen.page, screen.deck.pages);
        screen.textures.forEach((entry, n) => {
            if (!kept.includes(n)) {
                entry.dead = true;
                disposeTexture(entry.texture);
                screen.textures.delete(n);
            }
        });
        kept.forEach((n) => {
            if (screen.textures.has(n)) {
                return;
            }
            const entry = {texture: null, dead: false};
            screen.textures.set(n, entry);
            loader.loadAsync(urlOf(screen, n)).then((texture) => {
                if (entry.dead || screen.dead) {
                    texture.dispose();
                    return null;
                }
                texture.colorSpace = THREE.SRGBColorSpace;
                texture.anisotropy = 4;
                entry.texture = texture;
                if (n === screen.page) {
                    apply(screen);
                }
                return null;
            }).catch((e) => Log.debug(e));
        });
        apply(screen);
        if (zoomed && zoomed.screen === screen) {
            showZoom(screen);
        }
    };

    /**
     * Put the current page's texture on the screen (fitted inside the slot) and the monitor.
     *
     * @param {Object} screen A screen record.
     */
    const apply = (screen) => {
        const entry = screen.textures.get(screen.page);
        const texture = entry ? entry.texture : null;
        if (!texture) {
            return;
        }
        const [w, h] = screen.slot.size.map(Number);
        const image = texture.image || {};
        const aspect = image.width > 0 && image.height > 0 ? image.height / image.width : 9 / 16;
        const width = Math.min(w, h / aspect);
        screen.plane.material.map = texture;
        screen.plane.material.needsUpdate = true;
        screen.plane.scale.set(width, width * aspect, 1);
        screen.plane.visible = true;
        if (screen.monitor) {
            showOnMonitor(screen.monitor, image);
        }
    };

    /**
     * Show a page on a lectern's monitor (a laptop's screen face): drawn fitted inside a black picture the shape of
     * the screen (the wall screen's letterboxing), on an unlit material (no glare from the room's lights). Until the
     * first page, the monitor keeps the room's own (dark) screen.
     *
     * @param {Object} monitor {mesh, original, aspect, canvas, texture, material}
     * @param {Object} image The page's image (an ImageBitmap or an image element).
     */
    const showOnMonitor = (monitor, image) => {
        if (!image || !(image.width > 0) || !(image.height > 0)) {
            return;
        }
        if (!monitor.canvas) {
            monitor.canvas = document.createElement('canvas');
            monitor.canvas.width = MONITOR_WIDTH;
            monitor.canvas.height = Math.max(1, Math.round(MONITOR_WIDTH * monitor.aspect));
            monitor.texture = new THREE.CanvasTexture(monitor.canvas);
            monitor.texture.colorSpace = THREE.SRGBColorSpace;
            monitor.material = new THREE.MeshBasicMaterial({map: monitor.texture});
        }
        const canvas = monitor.canvas;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        const scale = Math.min(canvas.width / image.width, canvas.height / image.height);
        const w = image.width * scale;
        const h = image.height * scale;
        ctx.drawImage(image, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
        monitor.texture.needsUpdate = true;
        monitor.mesh.material = monitor.material;
    };

    /**
     * A lectern's monitor: its mesh, its own material (kept until a page is shown) and the shape of its screen
     * (height over width, from the two longest sides of its box).
     *
     * @param {Object} mesh THREE.Mesh
     * @returns {Object}
     */
    const monitorOf = (mesh) => {
        if (!mesh.geometry.boundingBox) {
            mesh.geometry.computeBoundingBox();
        }
        const size = mesh.geometry.boundingBox.getSize(new THREE.Vector3());
        const sides = [size.x, size.y, size.z].sort((a, b) => b - a);
        const aspect = sides[0] > 0 && sides[1] > 0 ? sides[1] / sides[0] : 9 / 16;
        return {mesh: mesh, original: mesh.material, aspect: aspect, canvas: null, texture: null, material: null};
    };

    const lecternOf = (screen) => lecterns.find((l) => l.screen === screen.slot.name) || null;

    /**
     * The screen of the lectern the walker stands at, when it shows a deck (else null).
     *
     * @returns {Object|null}
     */
    const hereScreen = () => {
        const p = env.position();
        const lectern = Array.isArray(p) ? lecterns.find((l) => atLectern(l, p)) : null;
        return lectern ? screens.find((s) => s.slot.name === lectern.screen && s.deck) || null : null;
    };

    /**
     * Fill the bigger view with a screen's current page.
     *
     * @param {Object} screen The screen.
     */
    const showZoom = (screen) => {
        zoomimage.src = urlOf(screen, screen.page);
        getString('lecternbiggernote', 'vrroomruntime_builtin', {page: screen.page, pages: screen.deck.pages})
            .then((text) => {
                zoomnote.textContent = text;
                return null;
            }).catch((e) => Log.debug(e));
        if (xrzoom) {
            const entry = screen.textures.get(screen.page);
            if (entry && entry.texture) {
                xrzoom.material.map = entry.texture;
                xrzoom.material.needsUpdate = true;
            }
        }
    };

    /**
     * Show the bigger view of a screen: over the top right of the view on a screen; in a headset a picture in front of
     * the presenter, in their own scene only.
     *
     * @param {Object} screen The screen.
     * @param {string} mode 'hover' (goes when the pointer leaves) or 'pinned' (until closed).
     */
    const openZoom = (screen, mode) => {
        zoomed = {screen: screen, mode: mode};
        if (env.isXr && env.isXr()) {
            xrzoom = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.675), new THREE.MeshBasicMaterial({color: 0xffffff}));
            const eye = env.camera.getWorldPosition(new THREE.Vector3());
            const ahead = env.camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
            xrzoom.position.copy(roomroot.worldToLocal(eye.clone().addScaledVector(ahead, 1.1)));
            xrzoom.lookAt(roomroot.localToWorld(xrzoom.position.clone()).sub(ahead));
            xrzoom.name = 'vrroom-lectern-bigger';
            roomroot.add(xrzoom);
        } else {
            zoom.classList.remove('d-none');
        }
        biggerbutton.setAttribute('aria-pressed', 'true');
        showZoom(screen);
    };

    /** Hide the bigger view. */
    const closeZoom = () => {
        zoomed = null;
        zoom.classList.add('d-none');
        biggerbutton.setAttribute('aria-pressed', 'false');
        if (xrzoom) {
            if (xrzoom.parent) {
                xrzoom.parent.remove(xrzoom);
            }
            xrzoom.geometry.dispose();
            xrzoom.material.dispose();
            xrzoom = null;
        }
    };

    /**
     * Whether a ray from the view through a point hits the monitor of the lectern the walker stands at.
     *
     * @param {Object} ndc {x, y}
     * @returns {Object|null} the screen
     */
    const monitorAt = (ndc) => {
        const screen = hereScreen();
        if (!screen || !screen.monitor || !ndc) {
            return null;
        }
        raycaster.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), env.camera);
        return raycaster.intersectObject(screen.monitor.mesh, false).length ? screen : null;
    };

    // The pointer over the monitor (a mouse; at most every HOVER_EVERY ms): the bigger view while it stays there.
    let hoverat = 0;
    const onPointerMove = (e) => {
        if (e.pointerType === 'touch' || e.buttons || Date.now() - hoverat < HOVER_EVERY || (zoomed && zoomed.mode === 'pinned')) {
            return;
        }
        hoverat = Date.now();
        const rect = env.canvas.getBoundingClientRect();
        const screen = monitorAt({x: (e.clientX - rect.left) / rect.width * 2 - 1,
            y: -((e.clientY - rect.top) / rect.height) * 2 + 1});
        if (screen && !zoomed) {
            openZoom(screen, 'hover');
        } else if (!screen && zoomed && zoomed.mode === 'hover') {
            closeZoom();
        }
    };
    const onBar = (e) => {
        const button = e.target.closest('[data-action^="vrroom-lectern-"]');
        const screen = hereScreen();
        if (!button || !screen) {
            return;
        }
        const action = button.dataset.action.replace('vrroom-lectern-', '');
        if (action === 'bigger') {
            if (zoomed) {
                closeZoom();
            } else {
                openZoom(screen, 'pinned');
            }
        } else {
            goTo(screen, screen.page + (action === 'next' ? 1 : -1), false);
        }
    };
    const onEscape = (e) => {
        if (e.key === 'Escape' && zoomed) {
            // Used: the keyboard stays in the room (keycapture.js), and the room's fullscreen stays.
            e.preventDefault();
            closeZoom();
        }
    };
    bar.addEventListener('click', onBar);
    document.addEventListener('keydown', onEscape);
    if (env.canvas) {
        env.canvas.addEventListener('pointermove', onPointerMove);
    }

    const say = (screen) => {
        if (env.announce) {
            getString('slidepage', 'vrroomruntime_builtin', {page: screen.page, pages: screen.deck.pages})
                .then(env.announce).catch((e) => Log.debug(e));
        }
    };

    /**
     * Change a screen's page.
     *
     * @param {Object} screen A screen record.
     * @param {number} page The page wanted.
     * @param {boolean} remote Whether it came from the live room (no permission check, no sharing).
     * @returns {boolean} Whether it changed.
     */
    const goTo = (screen, page, remote) => {
        const target = Math.max(1, Math.min(screen.deck.pages, Math.round(page)));
        if (target === screen.page) {
            return false;
        }
        if (!remote) {
            const lectern = lecternOf(screen);
            const here = lectern ? atLectern(lectern, env.position()) : false;
            if (env.mayPresent && !env.mayPresent(here)) {
                if (env.announce && strings.notallowed) {
                    env.announce(strings.notallowed);
                }
                return false;
            }
        }
        screen.page = target;
        show(screen);
        say(screen);
        if (!remote && env.share) {
            env.share(screen.slot.name, target);
        }
        return true;
    };

    const buttonOf = (object) => {
        for (let o = object; o; o = o.parent) {
            if (o.userData && o.userData.lecternButton) {
                return buttonOf(o.userData.lecternButton);
            }
            for (const screen of screens) {
                const b = screen.buttons.find((button) => button.object === o);
                if (b) {
                    return {screen: screen, step: b.step};
                }
            }
        }
        return null;
    };

    /**
     * Two drawn buttons on a lectern's top, for a lectern without button nodes.
     *
     * @param {Object} lectern The lectern.
     * @returns {Object[]} [{object, step}]
     */
    const drawButtons = (lectern) => {
        const a = Number(lectern.yaw) * Math.PI / 180;
        const made = [];
        [[-1, 0xffffff], [1, 0x2fb37a]].forEach(([step, colour]) => {
            const button = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.04, 0.12), new THREE.MeshStandardMaterial({color: colour}));
            // Side by side across the lectern's top, the next button on the presenter's right.
            const side = step * 0.12;
            button.position.set(lectern.position[0] + Math.cos(a) * side, lectern.position[1] + 1.12,
                lectern.position[2] - Math.sin(a) * side);
            button.name = step > 0 ? 'vrroom-lectern-next' : 'vrroom-lectern-prev';
            roomroot.add(button);
            made.push({object: button, step: step, drawn: true});
        });
        return made;
    };

    /**
     * The middle of an object's box in the world.
     *
     * @param {Object} object THREE.Object3D
     * @returns {Object} THREE.Vector3
     */
    const centreOf = (object) => {
        object.updateWorldMatrix(true, true);
        return new THREE.Box3().setFromObject(object).getCenter(new THREE.Vector3());
    };

    /**
     * Two objects ordered from the presenter's left to right (the presenter stands in front of the lectern, facing
     * it: yaw a puts them at (sin a, cos a) from it, so their right is (cos a, −sin a)).
     *
     * @param {Object} lectern The lectern.
     * @param {Object[]} objects Two THREE.Object3D.
     * @returns {Object[]} [left, right]
     */
    const byPresenter = (lectern, objects) => {
        const a = Number(lectern.yaw) * Math.PI / 180;
        // Where each button is: the middle of its box (a room's nodes often sit at the origin, their shape baked in).
        const along = (o) => {
            const p = centreOf(o);
            return p.x * Math.cos(a) - p.z * Math.sin(a);
        };
        return objects.slice().sort((x, y) => along(x) - along(y));
    };

    /**
     * An arrow on top of a lectern button (◀ back, ▶ forward), pointing the way it pages as the presenter sees it.
     *
     * @param {Object} button {object, step}
     * @param {Object} lectern The lectern.
     */
    const arrowOn = (button, lectern) => {
        const canvas = document.createElement('canvas');
        canvas.width = 128;
        canvas.height = 128;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#111111';
        ctx.lineWidth = 8;
        ctx.beginPath();
        // A triangle pointing right (+x of the canvas); a back button's is turned round.
        const d = button.step > 0 ? 1 : -1;
        ctx.moveTo(64 + 40 * d, 64);
        ctx.lineTo(64 - 32 * d, 22);
        ctx.lineTo(64 - 32 * d, 106);
        ctx.closePath();
        ctx.stroke();
        ctx.fill();
        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        button.object.updateWorldMatrix(true, true);
        const box = new THREE.Box3().setFromObject(button.object);
        const size = box.getSize(new THREE.Vector3());
        const width = Math.max(0.04, Math.min(0.09, Math.min(size.x, size.z) * 0.85 || 0.08));
        const plane = new THREE.Mesh(new THREE.PlaneGeometry(width, width),
            new THREE.MeshBasicMaterial({map: texture, transparent: true, depthWrite: false}));
        plane.rotation.x = -Math.PI / 2;
        const holder = new THREE.Group();
        holder.add(plane);
        // The canvas's +x along the presenter's right.
        holder.rotation.y = Number(lectern.yaw) * Math.PI / 180;
        const top = box.getCenter(new THREE.Vector3()).setY(box.max.y + 0.003);
        holder.position.copy(roomroot.worldToLocal(top));
        holder.name = button.step > 0 ? 'vrroom-lectern-arrow-next' : 'vrroom-lectern-arrow-prev';
        // A click on the arrow is a click on its button.
        holder.userData.lecternButton = button.object;
        roomroot.add(holder);
        button.arrow = holder;
    };

    const clear = () => {
        closeZoom();
        screens.forEach((screen) => {
            screen.dead = true;
            screen.textures.forEach((entry) => {
                entry.dead = true;
                disposeTexture(entry.texture);
            });
            if (screen.group.parent) {
                screen.group.parent.remove(screen.group);
            }
            screen.group.traverse((o) => {
                if (o.geometry) {
                    o.geometry.dispose();
                }
                if (o.material) {
                    o.material.dispose();
                }
            });
            screen.buttons.filter((b) => b.arrow).forEach((b) => {
                if (b.arrow.parent) {
                    b.arrow.parent.remove(b.arrow);
                }
                b.arrow.traverse((o) => {
                    if (o.material) {
                        o.material.map.dispose();
                        o.material.dispose();
                    }
                    if (o.geometry) {
                        o.geometry.dispose();
                    }
                });
            });
            screen.buttons.filter((b) => b.drawn).forEach((b) => {
                if (b.object.parent) {
                    b.object.parent.remove(b.object);
                }
                b.object.geometry.dispose();
                b.object.material.dispose();
            });
            if (screen.node) {
                screen.node.visible = true;
            }
            if (screen.monitor) {
                // The room's own screen back, and the page picture away.
                screen.monitor.mesh.material = screen.monitor.original;
                if (screen.monitor.texture) {
                    screen.monitor.texture.dispose();
                    screen.monitor.material.dispose();
                }
                screen.monitor = null;
            }
        });
        screens = [];
        lecterns = [];
    };

    const pick = (ndc) => {
        if (!screens.length || !ndc) {
            return null;
        }
        raycaster.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), env.camera);
        const targets = [];
        screens.forEach((s) => s.buttons.forEach((b) => targets.push(b.object, ...(b.arrow ? [b.arrow] : []))));
        const hit = raycaster.intersectObjects(targets, true)[0];
        return hit ? buttonOf(hit.object) : null;
    };

    // The screen whose slides the keys turn from where the visitor stands, or null.
    const screenHere = () => {
        const p = screens.length ? env.position() : null;
        const lectern = p ? lecterns.find((l) => atLectern(l, p)) : null;
        return (lectern && screens.find((s) => s.slot.name === lectern.screen)) || null;
    };

    const onKey = (e) => {
        if (!screens.length || e.altKey || e.ctrlKey || e.metaKey) {
            return;
        }
        const step = {PageDown: 1, PageUp: -1, BracketRight: 1, BracketLeft: -1}[e.code];
        if (!step) {
            return;
        }
        const screen = screenHere();
        if (screen) {
            e.preventDefault();
            goTo(screen, screen.page + step, false);
        }
    };
    if (env.canvas) {
        env.canvas.addEventListener('keydown', onKey);
    }

    return {
        /** @returns {boolean} Whether Page Up and Page Down turn slides here: one stands at a lectern. */
        usesPageKeys: () => !!screenHere(),

        /**
         * Take this room's screens and lecterns (none in a photo room).
         *
         * @param {Object|null} root The room's root group.
         * @param {...Object} environments Environment objects to look in (doc.environment, handle.environment).
         */
        setRoom(root, ...environments) {
            clear();
            roomroot = root;
            const source = environments.find((e) => e && Array.isArray(e.slots) && e.slots.length) || {};
            const decks = env.decks || {};
            (source.slots || []).forEach((slot) => {
                const deck = decks[slot.name];
                if (!root || slot.kind !== 'screen' || !deck || !(deck.pages > 0) || !deck.pageurl) {
                    return;
                }
                const group = new THREE.Group();
                group.position.set(...slot.position.map(Number));
                group.rotation.y = Number(slot.yaw) * Math.PI / 180;
                const back = new THREE.Mesh(new THREE.PlaneGeometry(Number(slot.size[0]), Number(slot.size[1])),
                    new THREE.MeshBasicMaterial({color: 0x111111}));
                back.position.z = 0.004;
                const plane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
                    color: 0xffffff, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2}));
                plane.position.z = 0.01;
                plane.visible = false;
                group.add(back, plane);
                group.name = 'vrroom-screen-' + slot.name;
                root.add(group);
                const node = slot.node ? findNode(root, String(slot.node)) : null;
                if (node) {
                    node.visible = false;
                }
                screens.push({slot: slot, deck: deck, page: 1, group: group, plane: plane, back: back,
                    textures: new Map(), node: node, monitor: null, buttons: [], dead: false});
            });
            lecterns = ((source.lecterns || environments.map((e) => e && e.lecterns).find(Array.isArray)) || [])
                .filter((l) => l && Array.isArray(l.position) && screens.some((s) => s.slot.name === l.screen));
            lecterns.forEach((lectern) => {
                const screen = screens.find((s) => s.slot.name === lectern.screen);
                const next = lectern.next ? findNode(root, String(lectern.next)) : null;
                const prev = lectern.prev ? findNode(root, String(lectern.prev)) : null;
                if (next && prev) {
                    // By where they are: the presenter's left goes back, the right forward.
                    const [left, right] = byPresenter(lectern, [prev, next]);
                    screen.buttons.push({object: right, step: 1}, {object: left, step: -1});
                } else {
                    screen.buttons.push(...drawButtons(lectern));
                }
                // Arrows on the buttons, unless the room's own model has them (the lectern's "arrows": true).
                if (lectern.arrows !== true) {
                    screen.buttons.forEach((b) => arrowOn(b, lectern));
                }
                screen.lectern = lectern;
                const monitor = lectern.monitor ? findNode(root, String(lectern.monitor)) : null;
                const mesh = monitor && monitor.isMesh ? monitor : null;
                if (mesh) {
                    screen.monitor = monitorOf(mesh);
                }
            });
            screens.forEach(show);
            (env.helpLines || []).forEach((line) => line.classList.toggle('d-none', !lecterns.length));
        },

        /**
         * A click or tap: a lectern button pages its screen.
         *
         * @param {Object} ndc {x, y}.
         * @returns {boolean} Whether a button took the click.
         */
        click(ndc) {
            const button = pick(ndc);
            if (!button) {
                // A click or tap on the monitor at the lectern: the bigger view, or away again.
                const screen = monitorAt(ndc);
                if (!screen) {
                    return false;
                }
                if (zoomed && zoomed.mode === 'pinned') {
                    closeZoom();
                } else {
                    openZoom(screen, 'pinned');
                }
                return true;
            }
            goTo(button.screen, button.screen.page + button.step, false);
            return true;
        },

        /**
         * Once a frame: the presenter's bar while standing at a lectern with a deck (not in a headset); the bigger
         * view goes when they leave it.
         */
        update() {
            const screen = env.isXr && env.isXr() ? null : hereScreen();
            bar.classList.toggle('d-none', !screen);
            if (zoomed && (!screen || zoomed.screen !== screen) && !(env.isXr && env.isXr() && xrzoom)) {
                closeZoom();
            }
        },

        /**
         * Whether the bigger view is showing (for tests).
         *
         * @returns {boolean}
         */
        isZoomed: () => !!zoomed,

        /**
         * The lecterns' buttons (for tests): which node, which way it pages, where it is.
         *
         * @returns {Object[]} [{name, step, position: [x, y, z]}]
         */
        buttonsInfo: () => screens.flatMap((s) => s.buttons.map((b) => {
            const p = centreOf(b.object);
            return {name: b.object.name, step: b.step, position: [p.x, p.y, p.z].map((v) => Math.round(v * 1000) / 1000)};
        })),

        /**
         * A headset's select on an object of the room.
         *
         * @param {Object} object The object.
         * @returns {boolean} Whether it was a lectern button.
         */
        select(object) {
            const button = buttonOf(object);
            if (!button) {
                // A headset's select on the monitor at the lectern: the bigger view in front of the presenter.
                const screen = hereScreen();
                if (!screen || !screen.monitor || object !== screen.monitor.mesh) {
                    if (xrzoom && object === xrzoom) {
                        closeZoom();
                        return true;
                    }
                    return false;
                }
                if (zoomed) {
                    closeZoom();
                } else {
                    openZoom(screen, 'pinned');
                }
                return true;
            }
            goTo(button.screen, button.screen.page + button.step, false);
            return true;
        },

        /**
         * Show a page on a screen (from the live room: no check, not shared again).
         *
         * @param {string} name The screen slot's name.
         * @param {number} page The page.
         * @param {boolean} remote Whether it came from the live room.
         * @returns {boolean}
         */
        page(name, page, remote) {
            const screen = screens.find((s) => s.slot.name === name);
            return screen ? goTo(screen, page, remote) : false;
        },

        /**
         * Whether a floor point is at the lectern of a screen.
         *
         * @param {string} name The screen slot's name.
         * @param {number[]} p [x, y, z] feet.
         * @returns {boolean}
         */
        atLectern(name, p) {
            return lecterns.some((l) => l.screen === name && atLectern(l, p));
        },

        /**
         * Whether a floor point is at a lectern whose screen shows a deck.
         *
         * @param {number[]} p [x, y, z] feet.
         * @returns {boolean}
         */
        atAnyLectern(p) {
            return Array.isArray(p) && lecterns.some((l) => atLectern(l, p));
        },

        /**
         * A screen's current page (0 when the room has no such screen with a deck).
         *
         * @param {string} name The screen slot's name.
         * @returns {number}
         */
        current(name) {
            const screen = screens.find((s) => s.slot.name === name);
            return screen ? screen.page : 0;
        },

        /** Release everything. */
        dispose() {
            closeZoom();
            clear();
            if (env.canvas) {
                env.canvas.removeEventListener('keydown', onKey);
                env.canvas.removeEventListener('pointermove', onPointerMove);
            }
            document.removeEventListener('keydown', onEscape);
            bar.remove();
            zoom.remove();
        },
    };
};
