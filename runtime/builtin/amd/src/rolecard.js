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
 * Role-play spots: a subtle ring on the floor at each spot of the room's `roleplay` entries, and,
 * while the student stands within 1.2 m of a spot that has a role, a badge at the top of the room
 * ("You are the customer") with a glass card under it holding the role's prompt and a × to close it. The badge is a
 * button: pressing it closes the card or opens it again. While a speech bubble has no room beside the card, the card is
 * folded to the badge (setFolded()); opened by the badge then, it lies over the bubble.
 *
 * The same badge, away from any spot, shows the role the student took among the room's roles (DESIGN-shared-state §6,
 * setOwn()): one place for "who am I here" (stage 4, Overseer 2026-12-15).
 *
 * The room contract (POLISH-ROUND-2026-11-26.md, "Settled by VRRoom"):
 * roleplay: [{name, a: {position, yaw}, b: {position, yaw}, roles?: [{name, prompt}, {name, prompt}]}],
 * roles[0] for a, roles[1] for b, name and prompt already display text. A missing or bad entry is
 * left out; a room without roleplay has no rings and no badge.
 *
 * @module     vrroomruntime_builtin/rolecard
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import * as THREE from 'vrroomruntime_builtin/three-lazy';
import Log from 'core/log';
import {getString} from 'core/str';
import {region} from 'vrroomruntime_builtin/util';

/** @var {number} Distance on the floor, in metres, within which a spot's role shows. */
const NEAR = 1.2;
/** @var {number} Most height difference, in metres, between the standing point and a spot (other floors are further). */
const NEAR_HEIGHT = 2.0;

/** @var {number} A character this near a role-play spot (m, on the floor) stands on it: its role is theirs. */
const TAKEN = 0.75;

/**
 * A finite number or the fallback.
 *
 * @param {*} value Value.
 * @param {number} fallback Fallback.
 * @returns {number}
 */
const num = (value, fallback) => (Number.isFinite(Number(value)) ? Number(value) : fallback);

/**
 * Plain display text of a value (role names and prompts are already resolved to text).
 *
 * @param {*} value Value.
 * @returns {string}
 */
const textOf = (value) => (typeof value === 'string' ? value.trim() : '');

/**
 * The spots of a room's role-play entries.
 *
 * @param {Array} entries The roleplay entries (anything else gives none).
 * @returns {Object[]} [{x, y, z, role: {name, prompt}|null, key, spot ("roleplay:<pair name>:<side>", the id a house rule
 *     names)}]
 */
export const spotsOf = (entries) => {
    const spots = [];
    (Array.isArray(entries) ? entries : []).forEach((entry, index) => {
        if (!entry || typeof entry !== 'object') {
            return;
        }
        const roles = Array.isArray(entry.roles) ? entry.roles : [];
        ['a', 'b'].forEach((side, i) => {
            const spot = entry[side];
            const p = spot && Array.isArray(spot.position) ? spot.position : null;
            if (!p || p.length < 3) {
                return;
            }
            const role = roles[i] && typeof roles[i] === 'object' ? roles[i] : null;
            const name = role ? textOf(role.name) : '';
            spots.push({
                x: num(p[0], 0),
                y: num(p[1], 0),
                z: num(p[2], 0),
                role: name ? {name: name, prompt: role ? textOf(role.prompt) : ''} : null,
                key: `${index}-${side}`,
                spot: `roleplay:${textOf(entry.name)}:${side}`,
            });
        });
    });
    return spots;
};

/**
 * The role-play spots room characters take: named as their place, or stood on (within TAKEN of it on the floor).
 *
 * @param {Object[]} spots spotsOf()
 * @param {string[]} named Spots characters are placed at by name.
 * @param {number[][]} feet Characters' feet [x, y, z], room-local.
 * @returns {string[]} "roleplay:<pair>:<side>"
 */
export const takenSpots = (spots, named, feet) => spots.filter((spot) => (Array.isArray(named) && named.includes(spot.spot))
    || (Array.isArray(feet) && feet.some((p) => Array.isArray(p) && Math.abs(num(p[1], 0) - spot.y) <= NEAR_HEIGHT
        && Math.hypot(num(p[0], 0) - spot.x, num(p[2], 0) - spot.z) <= TAKEN))).map((spot) => spot.spot);

/**
 * The role-play spot a student standing at a point is offered: the nearest within NEAR on the floor that has a role.
 *
 * @param {Object[]} spots spotsOf()
 * @param {number} x Room-local position.
 * @param {number} y
 * @param {number} z
 * @param {string[]} taken Spots ("roleplay:<pair>:<side>") a room character stands on: its role is played already.
 * @returns {Object|null} the spot
 */
export const nearestRole = (spots, x, y, z, taken) => {
    let best = null;
    let bestd = NEAR;
    spots.forEach((spot) => {
        if (!spot.role || Math.abs(y - spot.y) > NEAR_HEIGHT || (Array.isArray(taken) && taken.includes(spot.spot))) {
            return;
        }
        const d = Math.hypot(x - spot.x, z - spot.z);
        if (d <= bestd) {
            best = spot;
            bestd = d;
        }
    });
    return best;
};

/**
 * Create the role-play layer of a 3D stage.
 *
 * @param {HTMLElement} root The viewer root (holding the vrroom-rolebadge and vrroom-rolecard regions).
 * @returns {Object} {setRoom(parent, ...environments), setTaken(spots), update(position), setCompact(on), isOpen(), hide(),
 *     spotHere(), setFolded(on),
 *     spotAt(position), dispose()}
 */
export const createRolePlay = (root) => {
    const badge = region(root, 'vrroom-rolebadge');
    const badgetext = badge ? badge.querySelector('[data-region="vrroom-rolebadge-text"]') : null;
    const card = region(root, 'vrroom-rolecard');
    const cardtext = card ? card.querySelector('[data-region="vrroom-rolecard-text"]') : null;
    let parent = null;
    let group = null;
    let spots = [];
    // The spot whose role is shown now, and the spot whose card was closed (until the student leaves it).
    let shown = null;
    let closedkey = null;
    // Spots a room character stands on: their role is the character's, not offered to the student.
    let taken = [];
    let sequence = 0;
    // Only the role's chip, not its card (the student stands at a lectern with slides: the card would hide them).
    let compact = false;
    // Only the badge while a speech bubble has no room beside the card; and the card opened by the badge all the same.
    let folded = false;
    let opened = false;
    // The role the student took among the room's roles (setOwn()), shown on the badge away from any spot.
    let own = '';
    const local = new THREE.Vector3();

    /** Show the card, or only the badge, as the state says; the badge can be pressed while there is a prompt to open. */
    const drawCard = () => {
        const prompt = shown && shown.role ? shown.role.prompt : '';
        const visible = !!prompt && (opened || !(closedkey === shown.key || compact || folded));
        if (card) {
            card.classList.toggle('d-none', !visible);
            if (card.parentElement) {
                card.parentElement.classList.toggle('vrroom-roleplay-over', visible && folded);
            }
        }
        if (badge) {
            badge.disabled = !prompt;
            if (prompt) {
                badge.setAttribute('aria-expanded', visible ? 'true' : 'false');
            } else {
                badge.removeAttribute('aria-expanded');
            }
        }
    };

    const showOwn = (mine) => {
        if (!own) {
            if (badge) {
                badge.classList.add('d-none');
            }
            return;
        }
        getString('rolebadge', 'vrroomruntime_builtin', own).then((label) => {
            if (mine !== sequence || shown) {
                return undefined;
            }
            if (badge && badgetext) {
                badgetext.textContent = label;
                badge.classList.remove('d-none');
            }
            return undefined;
        }).catch((error) => Log.debug(error));
    };

    const clearRings = () => {
        if (group) {
            if (group.parent) {
                group.parent.remove(group);
            }
            group.traverse((child) => {
                if (child.geometry) {
                    child.geometry.dispose();
                }
                if (child.material) {
                    child.material.dispose();
                }
            });
        }
        group = null;
    };

    const show = (spot) => {
        if (shown === spot) {
            return;
        }
        shown = spot;
        opened = false;
        sequence++;
        const mine = sequence;
        if (!spot) {
            drawCard();
            showOwn(mine);
            return;
        }
        getString('rolebadge', 'vrroomruntime_builtin', spot.role.name).then((label) => {
            if (mine !== sequence) {
                return undefined;
            }
            if (badge && badgetext) {
                badgetext.textContent = label;
                badge.classList.remove('d-none');
            }
            if (cardtext) {
                cardtext.textContent = spot.role.prompt;
            }
            drawCard();
            return undefined;
        }).catch((error) => Log.debug(error));
    };

    const closeCard = () => {
        closedkey = shown ? shown.key : null;
        opened = false;
        drawCard();
        const canvas = region(root, 'vrroom-canvas');
        if (canvas) {
            canvas.focus({preventScroll: true});
        }
    };
    const onCardClick = (e) => {
        if (e.target.closest('[data-action="vrroom-rolecard-close"]')) {
            e.preventDefault();
            closeCard();
        }
    };
    const onCardKey = (e) => {
        if (e.key === 'Escape') {
            e.preventDefault();
            closeCard();
        }
    };
    // The badge: the card closed, or opened again (also while it is folded for a speech bubble).
    const onBadgeClick = (e) => {
        if (!shown || !card) {
            return;
        }
        if (card.classList.contains('d-none')) {
            opened = true;
            closedkey = null;
        } else {
            opened = false;
            if (!folded && !compact) {
                closedkey = shown.key;
            }
        }
        drawCard();
        // The room's keys (walking, a reply's number, Escape) work again after a click. A keyboard stays on the badge while
        // the card is open: the next press closes it.
        const canvas = region(root, 'vrroom-canvas');
        if (canvas && (!opened || (e && e.detail > 0))) {
            canvas.focus({preventScroll: true});
        }
    };
    const onBadgeKey = (e) => {
        if (e.key === 'Escape' && !card.classList.contains('d-none')) {
            onCardKey(e);
        }
    };
    if (card) {
        card.addEventListener('click', onCardClick);
        card.addEventListener('keydown', onCardKey);
    }
    if (badge) {
        badge.addEventListener('click', onBadgeClick);
        badge.addEventListener('keydown', onBadgeKey);
    }

    return {
        /**
         * Draw the rings of a room's role-play spots (the first environment object holding a
         * roleplay list is used).
         *
         * @param {THREE.Object3D} room The room's root (the spots are in its frame).
         * @param {...Object} environments The room's environment objects, in order of preference.
         */
        setRoom(room, ...environments) {
            clearRings();
            show(null);
            closedkey = null;
            parent = room || null;
            const env = environments.find((e) => e && Array.isArray(e.roleplay));
            spots = spotsOf(env ? env.roleplay : null);
            if (!parent || !spots.length) {
                return;
            }
            group = new THREE.Group();
            group.name = 'vrroom-roleplay';
            spots.forEach((spot) => {
                const ring = new THREE.Mesh(
                    new THREE.RingGeometry(0.42, 0.5, 48),
                    new THREE.MeshBasicMaterial({
                        color: spot.role ? 0xffc107 : 0xffffff, transparent: true, opacity: 0.55,
                        side: THREE.DoubleSide, depthWrite: false,
                    })
                );
                ring.rotation.x = -Math.PI / 2;
                ring.position.set(spot.x, spot.y + 0.015, spot.z);
                ring.renderOrder = 1;
                ring.raycast = () => null;
                group.add(ring);
            });
            parent.add(group);
        },

        /**
         * Show or hide the role for where the student stands (call every frame outside a headset).
         *
         * @param {number[]} position The standing position [x, y, z] in world space.
         */
        update(position) {
            if (!spots.length || !parent || !Array.isArray(position)) {
                if (shown) {
                    show(null);
                }
                return;
            }
            local.set(num(position[0], 0), num(position[1], 0), num(position[2], 0));
            parent.worldToLocal(local);
            const best = nearestRole(spots, local.x, local.y, local.z, taken);
            if (!best && closedkey) {
                closedkey = null;
            }
            show(best);
        },

        /**
         * The role-play place the student stands at (its role shows), or ''.
         *
         * @returns {string} "roleplay:<pair name>:<side>"
         */
        spotHere() {
            return shown && shown.spot ? shown.spot : '';
        },

        /**
         * The role-play place someone stands at (within NEAR of it on the floor), or '' (a room position).
         *
         * @param {number[]} position [x, y, z] in world space.
         * @returns {string} "roleplay:<pair name>:<side>"
         */
        spotAt(position) {
            if (!spots.length || !parent || !Array.isArray(position)) {
                return '';
            }
            const at = new THREE.Vector3(num(position[0], 0), num(position[1], 0), num(position[2], 0));
            parent.worldToLocal(at);
            const near = spots.find((spot) => Math.abs(at.y - spot.y) <= NEAR_HEIGHT
                && Math.hypot(at.x - spot.x, at.z - spot.z) <= NEAR);
            return near ? near.spot : '';
        },

        /**
         * Show only the role's chip (on) or its card too (off), as when the student stands at a lectern with slides
         * showing: the card would cover the lectern's monitor.
         *
         * @param {boolean} on Only the chip.
         */
        setCompact(on) {
            if (on === compact) {
                return;
            }
            compact = on;
            opened = false;
            drawCard();
        },

        /**
         * Fold the card to its badge while a speech bubble has no room beside it (characters.js), and back once the
         * bubble closes. A card the student opened with the badge meanwhile stays open, also when a warning or another
         * line takes the bubble's place.
         *
         * @param {boolean} on Folded.
         * @param {boolean} [fresh] A new talk begins: a card opened before it folds like any other.
         */
        setFolded(on, fresh = false) {
            if (on === folded && !fresh) {
                return;
            }
            folded = on;
            opened = opened && !(fresh && !compact);
            drawCard();
        },

        /**
         * Whether a role card is open on screen now (station labels fade while it is).
         *
         * @returns {boolean}
         */
        isOpen() {
            return !!(card && !card.classList.contains('d-none'));
        },

        /**
         * The spots room characters stand on (their roles are not offered).
         *
         * @param {string[]} list "roleplay:<pair>:<side>"
         */
        setTaken(list) {
            taken = Array.isArray(list) ? list.map(String) : [];
        },

        /**
         * The spots room characters take, from their places: by name, or by where they stand (world space).
         *
         * @param {string[]} named Spots characters are placed at by name.
         * @param {number[][]} feet Their feet [x, y, z] in world space.
         */
        setTakenBy(named, feet) {
            const local3 = (p) => {
                const v = new THREE.Vector3(num(p[0], 0), num(p[1], 0), num(p[2], 0));
                if (parent) {
                    parent.worldToLocal(v);
                }
                return [v.x, v.y, v.z];
            };
            taken = takenSpots(spots, named, (Array.isArray(feet) ? feet : []).filter(Array.isArray).map(local3));
        },

        /**
         * The role the student took among the room's roles, or '' for none: shown on the badge away from any spot.
         *
         * @param {string} name the role's display name
         */
        setOwn(name) {
            const next = typeof name === 'string' ? name.trim() : '';
            if (next === own) {
                return;
            }
            own = next;
            if (!shown) {
                sequence++;
                showOwn(sequence);
            }
        },

        /** Hide the badge and the card (entering a headset). */
        hide() {
            show(null);
            sequence++;
            if (badge) {
                badge.classList.add('d-none');
            }
        },

        /** Remove the rings, the badge and the listeners. */
        dispose() {
            clearRings();
            own = '';
            show(null);
            spots = [];
            parent = null;
            if (card) {
                card.removeEventListener('click', onCardClick);
                card.removeEventListener('keydown', onCardKey);
            }
            if (badge) {
                badge.removeEventListener('click', onBadgeClick);
                badge.removeEventListener('keydown', onBadgeKey);
            }
        },
    };
};
