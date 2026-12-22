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

/** The board on the wrist (px): its width, a line's height, the most lines, its edge, the gap beside a bar, a bar's height. */
const BOARD = {width: 512, row: 58, rows: 7, edge: 18, gap: 18, bar: 20};

/**
 * The wrist panel: a small canvas board with progress, time left and the room's meters, and an Exit button.
 *
 * It is attached to the left controller grip by the viewer; the button plane carries
 * userData.vrroomWristAction = 'exit'.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} options {exitlabel}
 * @returns {Object} {object, getTargets(), isExit(object3d), setLines(lines), dispose()}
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

    const buttoncanvas = document.createElement('canvas');
    buttoncanvas.width = 256;
    buttoncanvas.height = 96;
    const bctx = buttoncanvas.getContext('2d');
    bctx.fillStyle = '#ca3120';
    bctx.fillRect(0, 0, 256, 96);
    bctx.fillStyle = '#ffffff';
    bctx.font = 'bold 44px sans-serif';
    bctx.textAlign = 'center';
    bctx.textBaseline = 'middle';
    bctx.fillText(String(options.exitlabel || ''), 128, 50, 236);
    const buttontexture = new THREE.CanvasTexture(buttoncanvas);
    buttontexture.colorSpace = THREE.SRGBColorSpace;
    const button = new THREE.Mesh(
        new THREE.PlaneGeometry(0.07, 0.026),
        new THREE.MeshBasicMaterial({map: buttontexture, depthTest: false})
    );
    button.position.set(0, -0.048, 0.001);
    button.renderOrder = 11;
    button.userData.vrroomWristAction = 'exit';
    group.add(button);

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
        getTargets: () => (group.parent ? [button] : []),

        /**
         * Whether a hit object is the Exit button.
         *
         * @param {Object} object3d Hit object.
         * @returns {boolean}
         */
        isExit: (object3d) => !!object3d && object3d.userData.vrroomWristAction === 'exit',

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
            [board, button].forEach((mesh) => {
                mesh.geometry.dispose();
                mesh.material.map.dispose();
                mesh.material.dispose();
            });
        },
    };
};
