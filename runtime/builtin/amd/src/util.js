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
 * Small DOM and text helpers shared by the built-in viewer modules.
 *
 * @module     vrroomruntime_builtin/util
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** Badge classes for objective states (BS5). */
export const BADGES = {
    // Dark text: in the dark colour mode the secondary background stays light.
    locked: 'bg-secondary text-dark',
    available: 'text-bg-info',
    completed: 'bg-success',
};

/**
 * A material of its own that is drawn as the one it is made from: three.js' clone() leaves out what is added to a shader.
 *
 * @param {Object} material THREE.Material
 * @returns {Object}
 */
export const copyMaterial = (material) => {
    const copy = material.clone();
    copy.onBeforeCompile = material.onBeforeCompile;
    copy.customProgramCacheKey = material.customProgramCacheKey;
    return copy;
};

/**
 * Find a region inside the VR room root.
 *
 * @param {HTMLElement} root The VR room root element.
 * @param {string} name The data-region value.
 * @returns {HTMLElement|null}
 */
export const region = (root, name) => root.querySelector(`[data-region="${name}"]`);

/**
 * Turn a server string that may hold entities or tags (format_string output) into plain text.
 *
 * The result must only ever be placed with textContent or an escaping Mustache tag.
 * DOMParser documents are inert: no script runs and no resource loads.
 *
 * @param {*} value The value.
 * @returns {string}
 */
export const plainText = (value) => {
    if (value === null || value === undefined) {
        return '';
    }
    const str = String(value);
    if (!/[<&]/.test(str)) {
        return str;
    }
    const doc = new DOMParser().parseFromString(`<!DOCTYPE html><body>${str}`, 'text/html');
    return (doc.body.textContent || '').trim();
};

/**
 * Announce a message to screen readers through the live region.
 *
 * @param {HTMLElement} root The VR room root element.
 * @param {string} text Plain text.
 */
export const announce = (root, text) => {
    const live = region(root, 'vrroom-live');
    if (!live || !text) {
        return;
    }
    live.textContent = '';
    window.setTimeout(() => {
        live.textContent = text;
    }, 100);
};

/**
 * Show a message in the message region.
 *
 * @param {HTMLElement} root The VR room root element.
 * @param {string} text Plain text.
 * @param {string} level 'warning', 'info' or 'success'.
 */
export const showMessage = (root, text, level = 'warning') => {
    const message = region(root, 'vrroom-message');
    if (!message) {
        return;
    }
    message.classList.remove('alert-warning', 'alert-info', 'alert-success', 'd-none');
    message.classList.add(`alert-${level}`);
    message.textContent = text;
    message.dataset.vrroomMessage = text;
};

/**
 * Show a message with a link after it in the message region (for example back to the activity page).
 *
 * @param {HTMLElement} root The VR room root element.
 * @param {string} text Plain text.
 * @param {string} linktext Plain text of the link.
 * @param {string} url The link's URL.
 * @param {string} level 'warning', 'info' or 'success'.
 */
export const showMessageWithLink = (root, text, linktext, url, level = 'warning') => {
    const message = region(root, 'vrroom-message');
    if (!message) {
        return;
    }
    showMessage(root, text, level);
    if (!url || !linktext) {
        return;
    }
    const link = document.createElement('a');
    link.href = url;
    link.className = 'alert-link ms-1';
    link.textContent = linktext;
    message.append(' ', link);
};

/**
 * Error codes of web service calls that mean the attempt can no longer be worked on in this page:
 * finished (in another tab, or its time ran out), deleted by a teacher, or the activity is hidden,
 * restricted or the session has expired.
 */
export const CLOSED_ERRORS = [
    'errorattemptclosed',
    'errorattemptmissing',
    'errorattempttimeup',
    'invalidrecord',
    'requireloginerror',
    'servicerequireslogin',
];

/** The errorcode of finishing an attempt whose last steps could not be sent (session.js finish()). */
export const NOT_SENT = 'vrroomnotsent';

/**
 * Whether a web service error means the attempt is closed for this page (see CLOSED_ERRORS).
 *
 * @param {*} error The rejection value of a core/ajax call.
 * @returns {boolean}
 */
export const isClosedError = (error) => !!(error && typeof error === 'object' && CLOSED_ERRORS.indexOf(error.errorcode) >= 0);

/**
 * Hide the message region, optionally only when it still shows a given text.
 *
 * @param {HTMLElement} root The VR room root element.
 * @param {string|null} onlyText Clear only when this text is shown.
 */
export const clearMessage = (root, onlyText = null) => {
    const message = region(root, 'vrroom-message');
    if (!message) {
        return;
    }
    if (onlyText !== null && message.dataset.vrroomMessage !== onlyText) {
        return;
    }
    message.classList.add('d-none');
    message.textContent = '';
    delete message.dataset.vrroomMessage;
};

/**
 * Format a number of points for display (at most two decimals).
 *
 * @param {number} value The value.
 * @returns {string}
 */
export const formatPoints = (value) => {
    const n = Number(value) || 0;
    return String(Math.round(n * 100) / 100);
};

/**
 * The scene the client starts in.
 *
 * @param {Object} config Launch config.
 * @returns {Object|null}
 */
export const startScene = (config) => {
    const scenes = Array.isArray(config.scenes) ? config.scenes : [];
    return scenes.find((s) => s.id === config.startscene) || scenes[0] || null;
};

/** @var {string} SVG path of the crossed-out microphone (voice off). */
export const MIC_OFF_PATH = 'M2 2l20 20M9 9v3a3 3 0 0 0 5.12 2.12M15 9.34V5a3 3 0 0 0-5.94-.6M17 16.95A7 7 0 0 1 5 12v-2' +
    'm14 0v2a7 7 0 0 1-.11 1.23M12 19v3';

/**
 * A small line icon for a stage notice.
 *
 * @param {string} path The SVG path data (24 × 24 view box).
 * @returns {SVGElement}
 */
const noticeIcon = (path) => {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('class', 'vrroom-icon');
    svg.setAttribute('width', '18');
    svg.setAttribute('height', '18');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('d', path);
    svg.appendChild(p);
    return svg;
};

/**
 * Make a notice one line, which a press or Enter opens again; or whole.
 *
 * @param {HTMLElement} notice
 * @param {HTMLElement} body Its text.
 * @param {boolean} on
 */
const shortenNotice = (notice, body, on) => {
    const short = on && notice.dataset.opened !== '1';
    notice.classList.toggle('vrroom-notice-short', short);
    if (!short) {
        ['role', 'tabindex', 'aria-expanded'].forEach((name) => body.removeAttribute(name));
        body.onclick = null;
        body.onkeydown = null;
        return;
    }
    const open = () => {
        notice.dataset.opened = '1';
        shortenNotice(notice, body, false);
    };
    body.setAttribute('role', 'button');
    body.setAttribute('tabindex', '0');
    body.setAttribute('aria-expanded', 'false');
    body.onclick = open;
    body.onkeydown = (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            e.stopPropagation();
            open();
        }
    };
};

/**
 * Show a short notice inside the 3D stage (bottom centre; under the buttons on a phone), so it is
 * seen in fullscreen too. Each line is plain text, placed with textContent. A notice with the same
 * key replaces the one shown. Without the stage's notice region the text goes to the message region.
 *
 * @param {HTMLElement} root The VR room root element.
 * @param {string[]|string} lines The line or lines of text.
 * @param {Object} [options] {key, level ('info'|'warning'), timeout (ms, 0 = stays), closelabel, icon (SVG path),
 *     onDismiss() (its close button was pressed)}
 * @returns {Object} {close(), shorten(on) (one line, or whole)}
 */
export const showStageNotice = (root, lines, options = {}) => {
    const list = (Array.isArray(lines) ? lines : [lines]).filter((line) => typeof line === 'string' && line !== '');
    const host = region(root, 'vrroom-notices');
    if (!host) {
        showMessage(root, list.join(' '), options.level === 'info' ? 'info' : 'warning');
        return {close: () => clearMessage(root, list.join(' ')), shorten: () => undefined};
    }
    const key = String(options.key || '');
    if (key) {
        host.querySelectorAll('[data-notice]').forEach((old) => {
            if (old.dataset.notice === key) {
                old.remove();
            }
        });
    }
    const notice = document.createElement('div');
    notice.className = 'vrroom-notice' + (options.level === 'warning' ? ' vrroom-notice-warning' : '');
    notice.dataset.notice = key;
    if (options.icon) {
        notice.appendChild(noticeIcon(options.icon));
    }
    const body = document.createElement('div');
    body.className = 'vrroom-notice-body';
    list.forEach((line) => {
        const span = document.createElement('span');
        span.textContent = line;
        body.appendChild(span);
    });
    notice.appendChild(body);
    let timer = null;
    const close = () => {
        if (timer) {
            window.clearTimeout(timer);
            timer = null;
        }
        notice.remove();
    };
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn-close';
    button.setAttribute('aria-label', String(options.closelabel || ''));
    button.addEventListener('click', (e) => {
        e.preventDefault();
        close();
        if (typeof options.onDismiss === 'function') {
            options.onDismiss();
        }
    });
    notice.appendChild(button);
    host.appendChild(notice);
    const timeout = Number(options.timeout) || 0;
    if (timeout > 0) {
        timer = window.setTimeout(close, timeout);
    }
    return {close: close, shorten: (on) => shortenNotice(notice, body, on)};
};

/**
 * Close the stage notice with this key, if one is shown.
 *
 * @param {HTMLElement} root The VR room root element.
 * @param {string} key The notice's key.
 */
export const closeStageNotice = (root, key) => {
    const host = region(root, 'vrroom-notices');
    if (!host) {
        return;
    }
    host.querySelectorAll('[data-notice]').forEach((notice) => {
        if (notice.dataset.notice === key) {
            notice.remove();
        }
    });
};

/**
 * Whether a mesh is a decal: every material of it named "decal-…" (the room kit's convention: shadow strips, pools of
 * light, marks). A decal is a picture, not a thing: nothing stands, lies or bumps on it.
 *
 * @param {Object} mesh THREE.Mesh.
 * @returns {boolean}
 */
export const isDecal = (mesh) => {
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    return list.length > 0 && list.every((m) => !!m && typeof m.name === 'string' && m.name.startsWith('decal-'));
};

/**
 * A zone's box as numbers: center and size [x, y, z], 0 for anything missing or not a number.
 *
 * @param {*} value The zone's center or size.
 * @returns {number[]}
 */
const triple = (value) => (Array.isArray(value) && value.length === 3
    ? value.map((v) => (Number.isFinite(Number(v)) ? Number(v) : 0)) : [0, 0, 0]);

/**
 * @var {number} How far the feet may be above a zone's top and still be in it (m). A zone stands on
 * its floor, and center - size / 2 lands a rounding error above it (0.6000000000000001), while the feet stand on a
 * walk mesh's float32 heights (2.5999999046325684): without slack a visitor standing in the zone was not in it.
 */
const ZONE_SLACK = 0.01;

/**
 * @var {number} How far the feet may be below a zone's floor and still be in it (m): a zone drawn a little above the floor
 * looks right, and its task could never count. Less than a stair's step, which is outside.
 */
const ZONE_SINK = 0.105;

/**
 * Whether a point (the visitor's feet) is inside a scene zone's box, give or take ZONE_SINK below and ZONE_SLACK above.
 *
 * @param {Object} zone The zone: {center: [x, y, z], size: [x, y, z]}.
 * @param {number[]} p The point [x, y, z].
 * @returns {boolean}
 */
export const zoneContains = (zone, p) => {
    const c = triple(zone.center);
    const s = triple(zone.size);
    return Math.abs(p[0] - c[0]) <= s[0] / 2 && Math.abs(p[2] - c[2]) <= s[2] / 2 &&
        p[1] >= c[1] - s[1] / 2 - ZONE_SINK && p[1] <= c[1] + s[1] / 2 + ZONE_SLACK;
};
