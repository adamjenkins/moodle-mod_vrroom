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
 * The sun or moon of a room in the room editor: the scene's own disc (environment.disc, sky_disc.php and the runtime's
 * skydisc.js). A room of a package may have one: the scene follows it until somebody changes it here, and false leaves it out.
 *
 * @module     mod_vrroom/editor_skydisc-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {DISC, discOf} from 'vrroomruntime_builtin/skydisc';

/** @var {string[]} The words of the fields. */
export const DISC_STRINGS = ['editordisc', 'editordisc_help', 'editordisccolour', 'editordiscdirection', 'editordischeight',
    'editordiscsize', 'editordiscsoft'];

/**
 * The disc a scene shows: its own, else its room's.
 *
 * @param {Object|null} environment The scene's surroundings.
 * @param {Object|null} room What the editor knows of the room they name.
 * @returns {Object|null} discOf()'s
 */
export const shownDisc = (environment, room) => discOf(environment && environment.disc !== undefined ? environment : room);

/**
 * The fields of a room's surroundings.
 *
 * @param {Object} environment The scene's surroundings.
 * @param {Object|null} room The room they name.
 * @param {Object} str DISC_STRINGS.
 * @param {Function} field The inspector's (id, label, path, type, extra).
 * @returns {Object[]}
 */
export const discFields = (environment, room, str, field) => {
    const disc = shownDisc(environment, room);
    const at = (key, label, extra) => field(`skydisc-${key}`, label, `skydisc.${key}`, 'skydisc', extra);
    const number = (key, label, step) => at(key, label, {isnumber: true, value: String(disc[key]), step: step,
        min: String(DISC[key][0]), max: String(DISC[key][1])});
    const fields = [at('on', str.editordisc, {ischeckbox: true, checked: !!disc, help: str.editordisc_help})];
    return disc ? fields.concat([
        number('yaw', str.editordiscdirection, '1'),
        number('height', str.editordischeight, '1'),
        number('size', str.editordiscsize, '0.5'),
        at('color', str.editordisccolour, {iscolour: true, value: disc.color.toLowerCase()}),
        number('soft', str.editordiscsoft, '0.1'),
    ]) : fields;
};

/**
 * Store one of the fields.
 *
 * @param {Object} environment The scene's surroundings (changed).
 * @param {Object|null} room The room they name.
 * @param {string} key on, yaw, height, size, color or soft.
 * @param {*} raw What was typed or ticked.
 * @returns {boolean} Whether it could be stored
 */
export const applyDisc = (environment, room, key, raw) => {
    if (key === 'on') {
        const own = discOf(room);
        delete environment.disc;
        if (!raw && own) {
            environment.disc = false;
        } else if (raw && !own) {
            environment.disc = discOf({disc: {}});
        }
        return true;
    }
    const disc = shownDisc(environment, room);
    if (!disc) {
        return false;
    }
    if (key === 'color') {
        if (!/^#[0-9a-f]{6}$/i.test(raw)) {
            return false;
        }
        disc.color = String(raw).toLowerCase();
    } else {
        const limits = Object.prototype.hasOwnProperty.call(DISC, key) ? DISC[key] : null;
        const value = Number(raw);
        if (!limits || raw === '' || !Number.isFinite(value) || value < limits[0] || value > limits[1]) {
            return false;
        }
        disc[key] = Math.round(value * 100) / 100;
    }
    environment.disc = disc;
    return true;
};
