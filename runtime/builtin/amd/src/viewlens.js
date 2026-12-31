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
 * The lens of the views that are not through the visitor's own eyes: from behind, seated, a dance, a cut scene.
 *
 * @module     vrroomruntime_builtin/viewlens
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/**
 * Give a view the lens the visitor's own camera has now. How far that one sees changes with the room (environment.js
 * viewDistance()), its angle with the page and the zoom: so again whenever the view is placed, not only when it is made.
 *
 * @param {Object} view THREE.PerspectiveCamera, changed.
 * @param {Object} camera The visitor's own.
 */
export const takeLens = (view, camera) => {
    ['fov', 'aspect', 'near', 'far'].forEach((key) => {
        view[key] = camera[key];
    });
    view.updateProjectionMatrix();
};
