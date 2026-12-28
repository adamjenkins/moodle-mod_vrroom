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
 * What characters with a brain need before a headset goes on. In it they are talked to by voice, and the page cannot be seen:
 * the site's AI policy, the notice about the microphone and the browser's own question for it are asked on the page first. A
 * brain's module does that in prepare(configs) → Promise<bool> (true: this visitor can be heard). Asked once a visit; whose
 * module has no prepare(), or gets no microphone, talks from the script in a headset.
 *
 * @module     vrroomruntime_builtin/speakready
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/**
 * The brains of an activity's characters, by their module.
 *
 * @param {Object[]} scenes The rooms.
 * @returns {Map<string, Object[]>} Module name → the launch configs of its characters
 */
export const brainsOf = (scenes) => {
    const brains = new Map();
    scenes.flatMap((scene) => (Array.isArray(scene.characters) ? scene.characters : [])).forEach(({brain}) => {
        if (brain && typeof brain.module === 'string') {
            brains.set(brain.module, (brains.get(brain.module) || []).concat(brain.config || {}));
        }
    });
    return brains;
};

/**
 * Create the asking.
 *
 * @param {Object} options {scenes, load(module name) → Promise of the module, failed(error) (optional)}
 * @returns {Object} {needed() → whether there is something to ask still, prepare() → Promise, never rejected,
 *     heard(module name) → whether its characters can be talked to by voice}
 */
export const createSpeakReady = (options) => {
    const {scenes, load, failed = () => undefined} = options;
    const brains = brainsOf(scenes);
    const ready = new Set();
    let asked = null;
    return {
        needed: () => brains.size > 0 && !asked,
        prepare() {
            // One after another: each may open a dialogue.
            asked = asked || Array.from(brains).reduce((before, [name, configs]) => before.then(() => load(name))
                .then((module) => (typeof module.prepare === 'function' ? module.prepare(configs) : false))
                .then((can) => (can === true ? ready.add(name) : null))
                .catch(failed), Promise.resolve());
            return asked;
        },
        heard: (name) => ready.has(name),
    };
};
