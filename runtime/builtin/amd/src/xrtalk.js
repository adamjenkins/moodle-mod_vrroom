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
 * Talking with a room's people in a headset, where the page cannot be seen.
 *
 * The talk itself stays in the speech bubble (characters.js), hidden as the page is: this shows what the bubble says on a panel
 * beside the speaker's head, and a reply chosen there presses the bubble's own button. So nothing about a talk is worked out
 * twice, and it goes on where it was when the headset is taken off or put on.
 *
 * The panel stays where it was put until the visitor or the speaker goes somewhere else; one that kept to the view would be hard
 * to read. A line somebody says in passing (aside.js) is a strip low in the view.
 *
 * @module     vrroomruntime_builtin/xrtalk
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {MOST, readingMs} from 'vrroomruntime_builtin/notices';
import {XrCard, STYLES, fontOf, wrapLines} from 'vrroomruntime_builtin/xrcard';
import {pointsOf} from 'vrroomruntime_builtin/inway';

/**
 * The panel: its width in metres (at FAR; nearer it is drawn smaller, so that it looks the same size) and in pixels, and canvas
 * pixels to each of these. Its letters are 1.25 degrees high in the view: advice for reading at ease in a headset starts at about
 * 1.2 degrees, and a panel with larger ones fills too much of the view beside whoever speaks.
 */
export const PANEL = {metres: 0.98, width: 640, density: 2, bodylines: 18, choicelines: 4};

/** The strip for a line in passing, its letters as high in the view as the panel's. */
const STRIP = {metres: 1.26, width: 760, density: 2, bodylines: 10};

/** How far off the strip hangs, how far under the eyes it ends at the top, and how far under them its middle is at least (m). */
const STRIP_AWAY = 2.3;
const UNDER = 0.74;
const LOW = 1;

/** Lines of a text shown at a time; the rest is on the next page. */
const PAGE_LINES = 8;

/** More replies than this stand in two columns. */
const ONE_COLUMN = 4;

/** How near and how far from the eyes the panel stands (m): out of one's face, no further than letters can be read. */
export const NEAR = 1.8;
export const FAR = 2.4;

/** Where something of the room is in the way it comes nearer, step by step (m). */
const NEARER = [1.4, 0.8];

/** Half of what is kept free for the speaker's head (m). */
const HEAD_ROOM = 0.22;

/** Between the head and the panel (radians). */
const BESIDE = 0.04;

/** The panel's middle below the eyes (m). */
const BELOW = 0.12;

/** The lowest the panel's foot goes above the floor (m). */
const FOOT = 0.35;

/** Moved further than this (m), visitor or speaker, the panel is placed anew. */
export const MOVED = 0.5;

/** Somebody further aside than this from where the visitor looks (radians) speaks from outside the view. */
const OUTSIDE = 0.75;

/** Seconds between two looks at the bubble. */
export const LOOK = 0.1;

/** The most of what the room says that waits to be read. */
const WAITING = 3;

/** The least time something the room says stays (s). */
const LEAST = 4;

/** Seconds of the one pulse a line makes that comes through wrong. */
const PULSE = 0.5;

/**
 * Whether a part of the bubble is shown (the page itself is hidden in a headset, so by its classes).
 *
 * @param {HTMLElement|null} element The part.
 * @param {HTMLElement} bubble The bubble.
 * @returns {boolean}
 */
const isShown = (element, bubble) => {
    for (let node = element; node; node = node.parentElement) {
        if (node.classList.contains('d-none') || node.hidden) {
            return false;
        }
        if (node === bubble) {
            return true;
        }
    }
    return false;
};

/**
 * What the speech bubble says now.
 *
 * @param {HTMLElement|null} bubble The bubble.
 * @returns {Object|null} {name, text, goals ("2 of 5 goals", or ''), status, heard (what was understood, not sent
 *     yet), waits, glitch, stays (it cannot be closed), replies: [{label, press}]},
 *     or null while it is closed
 */
export const readBubble = (bubble) => {
    if (!bubble || !isShown(bubble, bubble)) {
        return null;
    }
    const part = (name) => {
        const element = bubble.querySelector('.vrroom-npc-' + name);
        return isShown(element, bubble) ? element : null;
    };
    const words = (name) => {
        const element = part(name);
        return element ? element.textContent.trim() : '';
    };
    const box = part('saybox');
    const cross = bubble.querySelector('.vrroom-npc-close');
    const heard = box ? String(box.value || '').trim() : '';
    const buttons = Array.from(bubble.querySelectorAll('.vrroom-npc-reply'));
    // Send without anything to send is of no use: there is no typing here.
    buttons.push(heard ? part('send') : null, part('mic'), part('continue'));
    return {
        name: words('name'),
        text: [words('note'), words('text')].filter((said) => said).join('\n'),
        goals: words('goalcount'), status: words('status'), heard: heard,
        stays: !!cross && !isShown(cross, bubble), waits: !!part('waitsign'),
        glitch: bubble.classList.contains('vrroom-npc-glitching'),
        replies: buttons.filter((button) => button && !button.disabled && isShown(button, bubble)).map((button) => ({
            // Its number is its key on a keyboard.
            label: button.textContent.trim().replace(/^\d+\. /, ''),
            press: () => (bubble.contains(button) && !button.disabled ? button.click() : undefined),
        })),
    };
};

/**
 * A text's pages, as many lines each as a card shows at a time.
 *
 * @param {XrCard} card The card.
 * @param {string} text The text.
 * @returns {string[]}
 */
export const pagesOf = (card, text) => {
    card.measure.font = fontOf(STYLES.line);
    const lines = wrapLines(card.measure, text, card.width - 80);
    const pages = [];
    for (let first = 0; first < lines.length; first += PAGE_LINES) {
        pages.push(lines.slice(first, first + PAGE_LINES).join('\n'));
    }
    return pages.length ? pages : [''];
};

/**
 * How far to the side of the speaker's head the middle of a card stands (radians, seen from the visitor).
 *
 * @param {number} apart How far off the speaker is (m).
 * @param {number} width The card's (m) at FAR.
 * @returns {number}
 */
export const besideHead = (apart, width) => Math.atan2(HEAD_ROOM, Math.max(0.3, apart)) + BESIDE + Math.atan2(width / 2, FAR);

/**
 * How high the middle of a card stands: a little under the eyes, clear of the floor.
 *
 * @param {Object} from {eye: [x, y, z], floor}
 * @param {number} height The card's (m) at FAR.
 * @param {number} away How far off it stands (m).
 * @returns {number}
 */
export const cardHeight = (from, height, away) => Math.max(from.eye[1] - BELOW, from.floor + FOOT + height * away / FAR / 2);

/**
 * How far off a card stands: as far as it should, or nearer, before what is in the way.
 *
 * @param {number} away How far off it should stand (m).
 * @param {Function} clear (distance) → whether nothing of the room is before it there.
 * @returns {number}
 */
export const roomFor = (away, clear) => [away, ...NEARER].find((distance) => clear(distance)) || NEARER[NEARER.length - 1];

/**
 * Where a talk's panel stands: beside the speaker's head, to the side with room, turned to the visitor. For a speaker outside the
 * view whom the visitor did not turn to, at the edge of the view on their side.
 *
 * @param {Object} from {eye: [x, y, z], yaw (radians: the way the visitor looks, 0 along -z, to the left positive),
 *     head: [x, y, z] the speaker's, floor (y under the visitor), unasked}
 * @param {Object} size {width, height} of the panel (m) at FAR.
 * @param {Function} [clear] (from, to, points) → whether nothing of the room is between; points: the panel's (inway.js).
 * @param {number} [side] The side it stood on: 1 right, -1 left (0: none yet).
 * @returns {Object} {at: [x, y, z], side, scale (of the panel, for its distance)}
 */
export const placeTalk = (from, size, clear = () => true, side = 0) => {
    const {eye, head} = from;
    const [dx, dz] = [head[0] - eye[0], head[2] - eye[2]];
    const apart = Math.max(0.3, Math.hypot(dx, dz));
    const away = Math.max(NEAR, Math.min(FAR, apart));
    const toward = Math.atan2(-dx, -dz);
    const aside = Math.atan2(Math.sin(toward - from.yaw), Math.cos(toward - from.yaw));
    // As wide in the view at every distance.
    const half = Math.atan2(size.width / 2, FAR);
    const spot = (angle, d = away) => [eye[0] - Math.sin(angle) * d, cardHeight(from, size.height, d),
        eye[2] - Math.cos(angle) * d];
    if (from.unasked && Math.abs(aside) > OUTSIDE) {
        return {at: spot(from.yaw + Math.sign(aside) * (half + 0.1)), side: 0, scale: away / FAR};
    }
    const beside = besideHead(apart, size.width);
    const sides = side ? [side, -side] : [1, -1];
    const freeAt = (d) => sides.find((one) => {
        const at = spot(toward - one * beside, d);
        return clear(eye, at, pointsOf(at, eye, {width: size.width * d / FAR, height: size.height * d / FAR}));
    });
    // No room on either side: nearer to the visitor, before what is in the way.
    const distance = roomFor(away, freeAt);
    const free = freeAt(distance) || sides[0];
    return {at: spot(toward - free * beside, distance), side: free, scale: distance / FAR};
};

/**
 * The colours of the bubble as the page shows it, for a card.
 *
 * @param {HTMLElement} bubble The bubble.
 * @returns {Object} XrCard colours
 */
const coloursOf = (bubble) => {
    const style = window.getComputedStyle(bubble);
    const reply = bubble.querySelector('.vrroom-npc-reply, .vrroom-npc-continue');
    const button = reply ? window.getComputedStyle(reply) : null;
    const fill = button ? button.backgroundColor : '';
    const looks = fill ? {primary: {fill: fill, stroke: button.borderTopColor || fill, text: button.color}} : {};
    return {back: style.backgroundColor || '#ffffff', border: style.borderTopColor || '#495057', text: style.color || '#1d2125',
        looks: looks};
};

/**
 * Create the talks of an XR session.
 *
 * @param {Object} THREE The three.js module.
 * @param {Object} env {parent: Object3D the panels are added to, camera: the XR camera, floor() (y under the visitor),
 *     talk() → {bubble, head: [x, y, z] (the speaker's, in the world), unasked, hint (the room's, for this talk)}
 *     or null, passing() → the element of a line
 *     in passing or null, clear(from, to), reducedMotion()}
 * @returns {Object} {update(dt), getTargets(), select(object), isOpen(), where(), say(text, seconds), state(), dispose()}
 */
export const createXrTalk = (THREE, env) => {
    const panel = new XrCard(THREE, PANEL);
    const strip = new XrCard(THREE, STRIP);
    panel.group.name = 'vrroom-xr-talk';
    strip.group.name = 'vrroom-xr-passing';
    [panel, strip].forEach((card) => {
        card.group.visible = false;
        env.parent.add(card.group);
    });
    let said = null;
    let bubble = null;
    let drawn = '';
    let page = 0;
    let place = null;
    let stripped = '';
    // What the room itself says there, one after another: {text, left (seconds)}.
    let notices = [];
    let stripyaw = null;
    let wait = 0;
    let pulse = 0;
    const eye = new THREE.Vector3();
    const gaze = new THREE.Vector3();

    /** @returns {number} The way the visitor looks (radians, 0 along -z). */
    const look = () => {
        env.camera.getWorldPosition(eye);
        env.camera.getWorldDirection(gaze);
        return Math.atan2(-gaze.x, -gaze.z);
    };

    /**
     * Put a card somewhere in the world, turned to the visitor.
     *
     * @param {XrCard} card The card.
     * @param {number[]} at [x, y, z]
     */
    const put = (card, at) => {
        env.parent.updateWorldMatrix(true, false);
        card.group.position.copy(env.parent.worldToLocal(new THREE.Vector3(...at)));
        card.group.updateWorldMatrix(true, false);
        card.group.lookAt(eye.x, at[1], eye.z);
    };

    const hide = () => {
        panel.clearMeshes();
        panel.group.visible = false;
        said = null;
        bubble = null;
        drawn = '';
        place = null;
    };

    const draw = () => {
        const pages = pagesOf(panel, said.text);
        page = Math.min(page, pages.length - 1);
        const last = page === pages.length - 1;
        const heard = said.heard ? '“' + said.heard + '”' : '';
        panel.clearMeshes();
        panel.colours = coloursOf(bubble);
        panel.build({
            title: said.name + (said.waits ? ' ⏳' : ''),
            corner: said.stays ? null : {action: 'close', label: '×', look: 'secondary'},
            // The hint last, away from what the speaker says.
            paragraphs: [{text: pages[page], style: 'line'}, {text: said.goals, style: 'line'},
                {text: said.status, style: 'note'}, {text: heard, style: 'note'}, {text: said.hint, style: 'aside'}],
            // The replies come with the end of the line.
            choices: last ? said.replies.map((reply, i) => ({action: 'choice:' + i, label: reply.label, look: 'primary'})) : [],
            columns: said.replies.length > ONE_COLUMN ? 2 : 1,
            buttons: last ? [] : [{action: 'next', label: (page + 1) + ' / ' + pages.length + '  ›', look: 'secondary'}],
        });
        panel.group.visible = true;
    };

    /**
     * Stand the panel by the speaker, when it is new or one of the two has gone somewhere else.
     *
     * @param {Object} talk env.talk()'s.
     * @param {boolean} fresh Whether its size may have changed.
     */
    const stand = (talk, fresh) => {
        const yaw = look();
        const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > MOVED;
        const moved = !place || far(place.eye, eye.toArray()) || far(place.head, talk.head);
        if (!moved && !fresh) {
            return;
        }
        const between = moved ? {eye: eye.toArray(), yaw: yaw, head: talk.head.slice()} : place;
        const from = {eye: between.eye, yaw: between.yaw, head: between.head, floor: env.floor(), unasked: talk.unasked};
        const size = {width: panel.metres, height: panel.panelheight * panel.px};
        const {at, side, scale} = placeTalk(from, size, env.clear, place ? place.side : 0);
        place = Object.assign(from, {side: side, scale: scale, at: at});
        panel.group.scale.setScalar(scale);
        put(panel, at);
    };

    const showTalk = () => {
        const talk = env.talk();
        const now = talk ? readBubble(talk.bubble) : null;
        if (!now) {
            if (said) {
                hide();
            }
            return;
        }
        now.hint = talk.hint || '';
        const key = JSON.stringify(now);
        const fresh = key !== drawn;
        if (fresh) {
            if (!said || said.text !== now.text || said.name !== now.name) {
                page = 0;
            }
            if (said && said.name !== now.name) {
                place = null;
            }
            if (now.glitch && !(said && said.glitch && said.text === now.text) && !env.reducedMotion()) {
                pulse = PULSE;
            }
            drawn = key;
            bubble = talk.bubble;
        }
        said = now;
        if (fresh) {
            draw();
        }
        stand(talk, fresh);
    };

    const showPassing = () => {
        const said = notices.slice(0, MOST).map((notice) => notice.text);
        const element = said.length ? null : env.passing();
        const parts = element && isShown(element, element) ? Array.from(element.children).map((one) => one.textContent.trim()) : [];
        const texts = said.length ? said : [parts.filter((part) => part).join(': ')];
        const text = texts.join('\n');
        if (text !== stripped) {
            stripped = text;
            strip.clearMeshes();
            strip.group.visible = !!text;
            stripyaw = null;
            if (text) {
                strip.colours = element ? coloursOf(element) : panel.colours;
                strip.build({paragraphs: texts.map((one) => ({text: one, style: 'line'}))});
            }
        }
        if (!text) {
            return;
        }
        const yaw = look();
        const turned = stripyaw ? Math.abs(Math.atan2(Math.sin(yaw - stripyaw.yaw), Math.cos(yaw - stripyaw.yaw))) : Infinity;
        if (turned > 0.5 || stripyaw.eye.distanceTo(eye) > MOVED) {
            // Low in the view, under a talk that is open.
            stripyaw = {yaw: yaw, eye: eye.clone()};
            const under = Math.max(LOW, UNDER + strip.panelheight * strip.px / 2);
            const spot = (d) => [eye.x - Math.sin(yaw) * d, Math.max(eye.y - under * d / STRIP_AWAY, env.floor() + FOOT),
                eye.z - Math.cos(yaw) * d];
            const away = roomFor(STRIP_AWAY, (d) => env.clear(eye.toArray(), spot(d)));
            strip.group.scale.setScalar(away / STRIP_AWAY);
            put(strip, spot(away));
        }
    };

    return {
        isOpen: () => !!said,

        /** @returns {Object|null} Where the panel of an open talk stands, for a card beside it (xrbag.js placeBag()). */
        where: () => (said && place ? {head: place.head, at: place.at, side: place.side, half: Math.atan2(PANEL.metres / 2, FAR)}
            : null),

        getTargets: () => (said ? panel.targets.slice() : []),

        /** @param {Object[]} objects What the rays point at: the reply among them is lit up. */
        point: (objects) => panel.point(objects),

        /**
         * A controller's select.
         *
         * @param {Object} object What the ray hit.
         * @returns {boolean} Whether it was the panel.
         */
        select(object) {
            const action = said ? panel.actionOf(object) : null;
            if (action === null) {
                return false;
            }
            if (action === 'next') {
                page++;
                draw();
            } else if (action === 'close') {
                const cross = bubble.querySelector('.vrroom-npc-close');
                if (cross) {
                    cross.click();
                }
            } else if (action.startsWith('choice:')) {
                said.replies[Number(action.slice(7))].press();
            }
            // What came of it shows at once.
            wait = 0;
            return true;
        },

        /**
         * Each frame.
         *
         * @param {number} dt Seconds.
         */
        update(dt) {
            const seconds = Number(dt) || 0;
            wait -= seconds;
            if (notices.length) {
                notices.slice(0, MOST).forEach((notice) => {
                    notice.left -= seconds;
                });
                notices = notices.filter((notice) => notice.left > 0 || (notice.holds && notice.holds()));
            }
            if (wait <= 0) {
                wait = LOOK;
                showTalk();
                showPassing();
            }
            if (pulse > 0) {
                pulse = Math.max(0, pulse - seconds);
                panel.group.scale.setScalar((place ? place.scale : 1) * (1 + 0.05 * Math.sin(Math.PI * pulse / PULSE)));
            }
        },

        /**
         * Something the room says, low in the view for as long as it takes to read: two at a time, the older above; a third waits.
         *
         * @param {string} text The words.
         * @param {number} [seconds] How long.
         * @param {Object} [how] {story (a rule says it: it may wait; else it answers the visitor, at once), holds() → whether a
         *     voice still says it}
         */
        say(text, seconds = Math.max(LEAST, readingMs(text) / 1000), how = {}) {
            if (!notices.some((notice) => notice.text === text)) {
                const notice = {text: text, left: seconds, holds: how.holds};
                const first = notices.slice(0, how.story ? MOST : MOST - 1);
                const rest = notices.slice(first.length);
                // A student who falls behind hears the latest ones.
                notices = how.story ? first.concat(rest.slice(-(WAITING - 1)), notice) : first.concat(notice, rest.slice(-WAITING));
            }
            wait = 0;
        },

        /** @returns {boolean} Whether the strip shows what the room says, so a line in passing cannot be seen. */
        hidesPassing: () => notices.length > 0,

        /** @returns {Object} {said, buttons: [{action, at: [x, y, z] in the world}], passing (the strip's text)}, for tests. */
        state: () => ({said: said, passing: stripped, buttons: panel.targets.map((mesh) => ({
            action: mesh.userData.vrroomPanelAction,
            at: mesh.getWorldPosition(new THREE.Vector3()).toArray()}))}),

        dispose() {
            hide();
            strip.clearMeshes();
            [panel, strip].forEach((card) => env.parent.remove(card.group));
        },
    };
};
