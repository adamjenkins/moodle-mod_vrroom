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
 * Stages of a live room (the room's manifest 'stages': boxes): someone whose head is inside one is heard by
 * everyone in the room at full level, centred, as through a PA, instead of from where they stand (live/voice).
 *
 * The boxes as the room gives them run from the stage floor to 2 m above it, so a standing head is inside and a
 * head on the floor in front of the stage is not. Pure functions, with node tests.
 *
 * @module     vrroomruntime_builtin/live/stage
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number} Seconds of the cross-fade between the voice in the room and the voice on the PA. */
export const STAGE_FADE = 0.3;

/** @var {number} Milliseconds a new stage state must hold before it counts (no flapping at the stage's edge). */
export const STAGE_HOLD = 300;

/**
 * A stage state that changes only once a new value has held for STAGE_HOLD.
 *
 * @param {string|null} [initial] The state to start from.
 * @returns {Object} {value, see(value, nowms) → whether the state changed now}
 */
export const createStageHold = (initial = null) => {
    let pending;
    let since = 0;
    const hold = {
        value: initial,
        see(value, nowms) {
            if (value === hold.value) {
                pending = undefined;
                return false;
            }
            if (pending !== value) {
                pending = value;
                since = nowms;
                return false;
            }
            if (nowms - since < STAGE_HOLD) {
                return false;
            }
            hold.value = value;
            pending = undefined;
            return true;
        },
        reset() {
            hold.value = null;
            pending = undefined;
        },
    };
    return hold;
};

/** @var {number} Milliseconds without a pose after which a speaker no longer counts as on a stage. */
export const STAGE_STALE = 1500;

/** @var {number} And as many of the listener's own frames without a pose (a slow frame rate is no absence). */
export const STAGE_FRAMES = 30;

/**
 * The valid stages of a list: {name, min, max} with min below max.
 *
 * @param {*} list The room's stages.
 * @returns {Object[]} [{name, min, max}]
 */
export const cleanStages = (list) => (Array.isArray(list) ? list : []).filter((s) => s && typeof s.name === 'string'
    && Array.isArray(s.min) && Array.isArray(s.max) && s.min.length === 3 && s.max.length === 3
    && s.min.every((v, i) => Number.isFinite(Number(v)) && Number(v) < Number(s.max[i])))
    .map((s) => ({name: s.name, min: s.min.map(Number), max: s.max.map(Number)}));

/**
 * The stage a head is on, or null.
 *
 * @param {Object[]} stages cleanStages().
 * @param {number[]} head [x, y, z]
 * @returns {string|null} the stage's name
 */
export const stageAt = (stages, head) => {
    if (!Array.isArray(head) || head.length < 3) {
        return null;
    }
    const found = stages.find((s) => head.every((v, i) => i > 2 || (v >= s.min[i] && v <= s.max[i])));
    return found ? found.name : null;
};

/**
 * The two gains of a voice: in the room (through its panner) and on the PA (centred, full level).
 *
 * @param {boolean} onstage Whether the speaker is on a stage.
 * @returns {{room: number, stage: number}}
 */
export const stageGains = (onstage) => (onstage ? {room: 0, stage: 1} : {room: 1, stage: 0});
