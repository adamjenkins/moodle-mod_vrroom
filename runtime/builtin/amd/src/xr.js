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
 * WebXR support of the built-in viewer: device detection, immersive VR and AR sessions (AR with
 * a hit-test source, told apart from mixed reality on a headset), and the wrist panel shown in
 * VR and mixed reality.
 *
 * The isSessionSupported() detection and the AR session with hit-test follow mod_gear's viewer.
 *
 * @module     vrroomruntime_builtin/xr
 * @copyright  2026 Boban Blagojevic
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import Log from 'core/log';

/** Cached detection result (a promise), reset when the XR device changes. */
let support = null;

/** Whether the devicechange listener is installed. */
let listening = false;

/**
 * Ask the browser whether a session mode is supported, never rejecting.
 *
 * @param {Object} xr navigator.xr
 * @param {string} mode Session mode.
 * @returns {Promise<boolean>}
 */
const supported = (xr, mode) => Promise.resolve()
    .then(() => xr.isSessionSupported(mode))
    .then((result) => !!result)
    .catch(() => false);

/**
 * What the device can do.
 *
 * navigator.xr exists only in secure contexts, so a plain-HTTP site reports secure false and
 * nothing available. headset is the heuristic "supports VR as well as AR".
 *
 * @returns {Promise<Object>} {secure, available, vr, ar, headset}
 */
export const detect = () => {
    if (support) {
        return support;
    }
    const secure = !!window.isSecureContext;
    const xr = secure && navigator.xr && typeof navigator.xr.isSessionSupported === 'function' ? navigator.xr : null;
    if (!xr) {
        support = Promise.resolve({secure: secure, available: false, vr: false, ar: false, headset: false});
        return support;
    }
    if (!listening && typeof xr.addEventListener === 'function') {
        listening = true;
        xr.addEventListener('devicechange', () => {
            support = null;
        });
    }
    support = Promise.all([supported(xr, 'immersive-vr'), supported(xr, 'immersive-ar')]).then(([vr, ar]) => ({
        secure: secure,
        available: vr || ar,
        vr: vr,
        ar: ar,
        headset: vr && ar,
    }));
    return support;
};

/**
 * End an XR session, ignoring a failure (it may already be ending).
 *
 * @param {XRSession} xrsession The session.
 */
const endQuietly = (xrsession) => {
    Promise.resolve().then(() => xrsession.end()).catch(() => null);
};

/**
 * One eye's numbers, for a teacher who asks for them in the address (headseteye=1): how high its picture is, how much its
 * lens sees up and down together, and the projection's own number (its fifth). How large people look goes by them
 * (live/avatarplain-lazy dotsAMetre()).
 *
 * @param {Object} xrcamera renderer.xr.getCamera(): it keeps its eyes when the headset is off again.
 * @param {string} search The address's search part.
 * @returns {string} Numbers only; '' when nobody asked, or no headset was on.
 */
export const eyeNumbers = (xrcamera, search) => {
    const eye = new URLSearchParams(search).get('headseteye') === '1' ? xrcamera.cameras[0] : null;
    if (!eye || !eye.viewport) {
        return '';
    }
    const e = eye.projectionMatrix.elements;
    const sees = (Math.atan((1 + e[9]) / e[5]) + Math.atan((1 - e[9]) / e[5])) * 180 / Math.PI;
    return `${eye.viewport.w} px, ${Math.round(sees)}°, ${e[5].toFixed(2)}`;
};

/**
 * Create the controller of immersive sessions for a renderer.
 *
 * Options: stage (HTMLElement used as the AR DOM overlay root), onStart(mode), onEnd(mode).
 * enter('vr') starts immersive-vr; enter('ar') starts immersive-ar and resolves to 'ar' on a
 * handheld device or 'mr' on a headset (XRSession.interactionMode, else the headset heuristic).
 *
 * @param {Object} renderer THREE.WebGLRenderer with xr.enabled.
 * @param {Object} options Options.
 * @returns {Object} XrController {enter(mode), exit(), mode, domOverlay, session, getHitPose(frame)}
 */
export const createXr = (renderer, options = {}) => {
    let session = null;
    let mode = null;
    let domoverlay = false;
    let hitsource = null;
    let starting = null;

    const cancelHitSource = () => {
        if (hitsource) {
            try {
                hitsource.cancel();
            } catch (e) {
                // The source ends with its session.
            }
        }
        hitsource = null;
    };

    const onSessionEnd = () => {
        const ended = mode;
        cancelHitSource();
        if (session) {
            session.removeEventListener('end', onSessionEnd);
        }
        session = null;
        mode = null;
        domoverlay = false;
        if (ended && options.onEnd) {
            options.onEnd(ended);
        }
    };

    const requestHitSource = (xrsession) => xrsession.requestReferenceSpace('viewer')
        .then((space) => xrsession.requestHitTestSource({space: space}))
        .then((source) => {
            if (session === xrsession) {
                hitsource = source;
            } else {
                source.cancel();
            }
            return undefined;
        })
        .catch((error) => Log.debug(error));

    const controller = {
        /** @returns {string|null} 'vr', 'ar', 'mr' or null when no session runs. */
        get mode() {
            return mode;
        },

        /** @returns {boolean} Whether the AR session shows the stage as a DOM overlay. */
        get domOverlay() {
            return domoverlay;
        },

        /** @returns {Object|null} The running XRSession. */
        get session() {
            return session;
        },

        /**
         * Start an immersive session.
         *
         * @param {string} requested 'vr' or 'ar'.
         * @returns {Promise<string>} The mode that runs ('vr', 'ar' or 'mr').
         */
        enter(requested) {
            if (session) {
                return Promise.resolve(mode);
            }
            if (starting) {
                return starting;
            }
            const vr = requested === 'vr';
            const sessiontype = vr ? 'immersive-vr' : 'immersive-ar';
            let xrsession = null;
            let info = null;
            starting = detect().then((result) => {
                info = result;
                if (!(vr ? info.vr : info.ar)) {
                    throw new Error(`WebXR ${sessiontype} is not supported`);
                }
                const init = vr ? {
                    requiredFeatures: ['local-floor'],
                    optionalFeatures: ['bounded-floor', 'hand-tracking'],
                } : {
                    requiredFeatures: ['hit-test'],
                    optionalFeatures: ['dom-overlay', 'local-floor', 'hand-tracking'],
                    domOverlay: {root: options.stage},
                };
                if (!vr && !options.stage) {
                    init.optionalFeatures = ['local-floor', 'hand-tracking'];
                    delete init.domOverlay;
                }
                return navigator.xr.requestSession(sessiontype, init);
            }).then((created) => {
                xrsession = created;
                renderer.xr.setReferenceSpaceType(vr ? 'local-floor' : 'local');
                return renderer.xr.setSession(xrsession);
            }).then(() => {
                session = xrsession;
                if (vr) {
                    mode = 'vr';
                } else {
                    const interaction = xrsession.interactionMode;
                    if (interaction === 'world-space') {
                        mode = 'mr';
                    } else if (interaction === 'screen-space') {
                        mode = 'ar';
                    } else {
                        mode = info.headset ? 'mr' : 'ar';
                    }
                    domoverlay = !!xrsession.domOverlayState;
                    requestHitSource(xrsession);
                }
                xrsession.addEventListener('end', onSessionEnd);
                if (options.onStart) {
                    options.onStart(mode);
                }
                return mode;
            }).catch((error) => {
                if (xrsession && session !== xrsession) {
                    endQuietly(xrsession);
                }
                throw error;
            }).then((result) => {
                starting = null;
                return result;
            }, (error) => {
                starting = null;
                throw error;
            });
            return starting;
        },

        /**
         * End the running session (onEnd follows when the browser has ended it).
         *
         * @returns {Promise}
         */
        exit() {
            if (!session) {
                return Promise.resolve();
            }
            const running = session;
            return Promise.resolve().then(() => running.end()).catch((error) => Log.debug(error));
        },

        /**
         * The surface the middle of the view points at (AR and mixed reality).
         *
         * @param {Object} frame XRFrame of the current animation frame.
         * @returns {Object|null} XRPose in the renderer's reference space.
         */
        getHitPose(frame) {
            if (!frame || !hitsource) {
                return null;
            }
            const results = frame.getHitTestResults(hitsource);
            if (!results || !results.length) {
                return null;
            }
            const space = renderer.xr.getReferenceSpace();
            return space ? (results[0].getPose(space) || null) : null;
        },
    };
    return controller;
};

/**
 * Keep the headset's eyes where three.js puts them for each picture. They are in no group: whatever is drawn and asks them for
 * their place (getWorldPosition(), lookAt()) would take the visitor's own place in the room off them, and the rest of the
 * picture would be drawn as from the middle of the room, without the visitor's hands and the boards on them.
 *
 * @param {Object} xrcamera renderer.xr.getCamera(), with its eyes once the session draws.
 */
export const holdEyes = (xrcamera) => [xrcamera, ...(xrcamera.cameras || [])].forEach((camera) => {
    camera.matrixWorldAutoUpdate = false;
});

/** The board on the wrist (px): its width, a line's height, the most lines, its edge, the gap beside a bar, a bar's height. */
const BOARD = {width: 512, row: 58, rows: 7, edge: 18, gap: 18, bar: 20};

/**
 * A button on the wrist.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} look {action, width (m), x (0), y, fill}
 * @returns {Object} {mesh, write(label)}
 */
const wristButton = (THREE, look) => {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(256 * look.width / 0.07);
    canvas.height = 96;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(look.width, 0.026),
        // Among the transparent things, or whatever is glass or a label behind it would be drawn over it.
        new THREE.MeshBasicMaterial({map: texture, transparent: true, depthTest: false})
    );
    mesh.position.set(look.x || 0, look.y, 0.001);
    mesh.renderOrder = 11;
    mesh.userData.vrroomWristAction = look.action;
    let written = null;
    return {
        mesh: mesh,
        write(label) {
            if (label === written) {
                return;
            }
            written = label;
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = look.fill;
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.fillStyle = '#ffffff';
            ctx.font = 'bold 44px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(label, canvas.width / 2, 50, canvas.width - 20);
            texture.needsUpdate = true;
        },
    };
};

/**
 * The wrist panel: a small canvas board with progress, time left and the room's meters, and an Exit button.
 *
 * Where it hangs is xrwrist.js's (the left wrist, or before a visitor with one hand); a button's plane carries
 * userData.vrroomWristAction = 'exit', 'menu' or 'bag'. While the menu (xrmenu.js) is open in its place it is put away.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} options {exitlabel, menulabel (none: no menu), bag (whether the student can carry things: a button opens them)}
 * @returns {Object} {object, getTargets(), isExit(object3d), isMenu(object3d), isBag(object3d), putAway(away),
 *     setBag(label), setLines(lines), dispose()}
 */
export const createWristPanel = (THREE, options = {}) => {
    const group = new THREE.Group();
    group.name = 'vrroom-wrist';
    // Above the back of the left hand, tilted towards the eyes.
    group.position.set(0, 0.06, 0.06);
    group.rotation.set(-Math.PI / 3, 0, 0);

    const boardcanvas = document.createElement('canvas');
    boardcanvas.width = BOARD.width;
    boardcanvas.height = BOARD.rows * BOARD.row + 2 * BOARD.edge;
    const boardtexture = new THREE.CanvasTexture(boardcanvas);
    boardtexture.colorSpace = THREE.SRGBColorSpace;
    const tall = 0.16 * boardcanvas.height / BOARD.width;
    const board = new THREE.Mesh(
        new THREE.PlaneGeometry(0.16, tall),
        new THREE.MeshBasicMaterial({map: boardtexture, transparent: true, depthTest: false})
    );
    // Its foot stays above the button; it grows upwards with its lines.
    board.position.y = tall / 2 - 0.03;
    board.renderOrder = 10;
    group.add(board);

    const menu = options.menulabel
        ? wristButton(THREE, {action: 'menu', width: 0.074, x: -0.041, y: -0.048, fill: '#0f6cbf'}) : null;
    if (menu) {
        menu.write(String(options.menulabel));
        group.add(menu.mesh);
    }
    const exit = wristButton(THREE, {action: 'exit', width: 0.07, x: menu ? 0.041 : 0, y: -0.048, fill: '#ca3120'});
    exit.write(String(options.exitlabel || ''));
    group.add(exit.mesh);
    // The student's notes, a finger's breadth from Exit.
    const bag = options.bag ? wristButton(THREE, {action: 'bag', width: 0.12, y: -0.084, fill: '#0f6cbf'}) : null;
    if (bag) {
        group.add(bag.mesh);
    }
    const buttons = [menu, exit, bag].filter((one) => one).map((one) => one.mesh);

    let current = '';
    const draw = (lines) => {
        const ctx = boardcanvas.getContext('2d');
        ctx.clearRect(0, 0, boardcanvas.width, boardcanvas.height);
        const shown = lines.slice(0, BOARD.rows);
        // Never lower than two lines, so that it is a board without any, too.
        const top = boardcanvas.height - Math.max(2, shown.length) * BOARD.row - 2 * BOARD.edge;
        ctx.fillStyle = 'rgba(20, 24, 30, 0.85)';
        ctx.fillRect(0, top, boardcanvas.width, boardcanvas.height - top);
        ctx.font = 'bold 34px sans-serif';
        ctx.textBaseline = 'middle';
        const meters = shown.filter((line) => typeof line !== 'string');
        const widest = (what) => Math.max(0, ...meters.map((meter) => ctx.measureText(meter[what]).width));
        // The bars stand under one another: after the longest name (half of the board at most), before the longest value.
        const names = Math.min(widest('name'), BOARD.width / 2);
        const from = BOARD.edge + names + BOARD.gap;
        const values = widest('value');
        const long = BOARD.width - BOARD.edge - (values ? values + BOARD.gap : 0) - from;
        shown.forEach((line, i) => {
            const y = top + BOARD.edge + (i + 0.5) * BOARD.row;
            ctx.fillStyle = '#ffffff';
            if (typeof line === 'string') {
                ctx.textAlign = 'center';
                ctx.fillText(line, BOARD.width / 2, y, BOARD.width - 2 * BOARD.edge);
                return;
            }
            ctx.textAlign = 'left';
            ctx.fillText(line.name, BOARD.edge, y, names);
            if (line.value) {
                ctx.textAlign = 'right';
                ctx.fillText(line.value, BOARD.width - BOARD.edge, y);
            }
            // As the bars on the screen (styles.css .vrroom-meter-track, -fill, -low).
            ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
            ctx.fillRect(from, y - BOARD.bar / 2, long, BOARD.bar);
            if (line.share > 0) {
                ctx.fillStyle = line.low ? '#ff6b6b' : '#ffb347';
                ctx.fillRect(from, y - BOARD.bar / 2, long * line.share, BOARD.bar);
            }
        });
        boardtexture.needsUpdate = true;
    };
    draw([]);

    return {
        object: group,

        /**
         * Objects a controller ray can select.
         *
         * @returns {Object[]}
         */
        getTargets: () => (group.parent && board.visible ? buttons.slice() : []),

        /**
         * Make room for the menu, or come back.
         *
         * @param {boolean} away
         */
        putAway: (away) => [board, ...buttons].forEach((mesh) => {
            mesh.visible = !away;
        }),

        /**
         * Whether a hit object is the Menu button.
         *
         * @param {Object} object3d Hit object.
         * @returns {boolean}
         */
        isMenu: (object3d) => !!object3d && object3d.userData.vrroomWristAction === 'menu',

        /**
         * Whether a hit object is the Exit button.
         *
         * @param {Object} object3d Hit object.
         * @returns {boolean}
         */
        isExit: (object3d) => !!object3d && object3d.userData.vrroomWristAction === 'exit',

        /**
         * Whether a hit object is the button of the things the student carries.
         *
         * @param {Object} object3d Hit object.
         * @returns {boolean}
         */
        isBag: (object3d) => !!object3d && object3d.userData.vrroomWristAction === 'bag',

        /**
         * What that button says (drawn again only when it changes).
         *
         * @param {string} label "Things you carry (2)".
         */
        setBag: (label) => (bag ? bag.write(String(label)) : undefined),

        /**
         * Show lines of plain text and meters (redrawn only when they change).
         *
         * @param {Array} lines Up to BOARD.rows: texts, or meters {name, share, value, low} (meterview.js meterBar()).
         */
        setLines: (lines) => {
            const list = (Array.isArray(lines) ? lines : []).map((l) => (l && typeof l === 'object' ? l : String(l)));
            const key = JSON.stringify(list);
            if (key !== current) {
                current = key;
                draw(list);
            }
        },

        /** Remove the panel and release its resources. */
        dispose: () => {
            if (group.parent) {
                group.parent.remove(group);
            }
            [board, ...buttons].forEach((mesh) => {
                mesh.geometry.dispose();
                mesh.material.map.dispose();
                mesh.material.dispose();
            });
        },
    };
};
