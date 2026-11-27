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
 * Hats and headwear, and glasses and other eyewear, of the avatar.
 *
 * Contract with live/avatarmodel (it imports this module; this module imports nothing):
 * - APPEARANCE: {key: {values, default}} (hat: the whole list in the designer's order, keeping
 *   every old value; eyewear and eyewearcolor are new keys). An old document with glasses: true and
 *   no eyewear wears 'classic' (the first version's glasses, drawn by avatarmodel unless built here).
 * - COVER: {hat: 'crown'|'full'|'band'} how each hat covers the hair (default 'crown').
 * - buildHat(kit, style, shape, {accent, body (materials), fit}) → {group, top (m above the head
 *   centre, before fit)} or null to let avatarmodel draw the style its first way.
 * - buildEyewear(kit, style, shape, {colour '#rrggbb', look}) → THREE.Group (hidden while the
 *   webcam shows), or null.
 *
 * @module     vrroomruntime_builtin/live/avatarheadwear
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** Appearance keys drawn here: key → {values, default}. */
export const APPEARANCE = Object.freeze({});

/** How each hat covers the hair. */
export const COVER = Object.freeze({});

/* eslint-disable no-unused-vars */
export const buildHat = (kit, style, shape, options) => null;
export const buildEyewear = (kit, style, shape, options) => null;
/* eslint-enable no-unused-vars */
