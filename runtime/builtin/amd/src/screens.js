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
 * yaw, next?, prev?, monitor?}; environment_registry). The launch config carries the activity's decks by
 * screen name (deck_manager::describe(): pages and a page URL with {n}). A ready deck shows on its screen,
 * fitted with dark bars, and the room's own picture there (the slot's node) is hidden; while a deck is being
 * prepared the room keeps its own picture.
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
 * @module     vrroomruntime_builtin/screens
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {get_string as getString} from 'core/str';
import Log from 'core/log';
import {findNode} from 'vrroomruntime_builtin/slides';

/** @var {number} Radius (m) of the presenter's place in front of a lectern, and how far in front its centre is. */
const ZONE = 1.2;

/** @var {number} How many pages either side of the current one stay loaded. */
const KEEP = 1;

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

    const clear = () => {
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
        screens.forEach((s) => s.buttons.forEach((b) => targets.push(b.object)));
        const hit = raycaster.intersectObjects(targets, true)[0];
        return hit ? buttonOf(hit.object) : null;
    };

    const onKey = (e) => {
        if (!screens.length || e.altKey || e.ctrlKey || e.metaKey) {
            return;
        }
        const step = {PageDown: 1, PageUp: -1, BracketRight: 1, BracketLeft: -1}[e.code];
        if (!step) {
            return;
        }
        const p = env.position();
        const lectern = lecterns.find((l) => atLectern(l, p));
        const screen = lectern ? screens.find((s) => s.slot.name === lectern.screen) : null;
        if (screen) {
            e.preventDefault();
            goTo(screen, screen.page + step, false);
        }
    };
    if (env.canvas) {
        env.canvas.addEventListener('keydown', onKey);
    }

    return {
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
                    screen.buttons.push({object: next, step: 1}, {object: prev, step: -1});
                } else {
                    screen.buttons.push(...drawButtons(lectern));
                }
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
                return false;
            }
            goTo(button.screen, button.screen.page + button.step, false);
            return true;
        },

        /**
         * A headset's select on an object of the room.
         *
         * @param {Object} object The object.
         * @returns {boolean} Whether it was a lectern button.
         */
        select(object) {
            const button = buttonOf(object);
            if (!button) {
                return false;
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
            clear();
            if (env.canvas) {
                env.canvas.removeEventListener('keydown', onKey);
            }
        },
    };
};
