// This file is part of Moodle - https://moodle.org/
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
 * The pictures on the buttons of a canvas: lines in a square of 24, for a page (svg) and for the palette in a headset (Path2D).
 *
 * @module     vrroomruntime_builtin/canvasicons-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

export const ICONS = {
    round: 'M20 4l-8.5 8.5M12.5 9.5l2 2M11 11c-3 0-4 2-4.5 4.5S5 19 3.5 20.5c4 .5 7.5-.5 9-2.5s2-3.5.5-5z',
    flat: 'M20 4l-7 7M10.5 8.5l5 5M10.5 8.5L3.5 15.5l5 5 7-7M6 18l3-3M8 20l3-3',
    fan: 'M21 3l-8 8M13 11L3 12M13 11L4 16M13 11L7 20M13 11l-1 10M3 12c0 5 4 9 9 9',
    dry: 'M20 4l-7 7M10 8l6 6M10 8l-6 7M12 10l-6 7M14 12l-6 7M16 14l-6 7',
    knife: 'M21 3l-6 6M15 9l-2 0C8 11 4 15 3 21c6-1 10-5 12-10z',
    wash: 'M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11zM9 15a3 3 0 0 0 3 3',
    pencil: 'M4 20l1-5L16 4l4 4L9 19zM14 6l4 4M5 15l4 4',
    charcoal: 'M15 3l6 6L10 20l-6-6zM4 21h5M15 9l-5 5M12 7l-4 4',
    chalk: 'M8 3h8v15H8zM8 7h8M4 21h2M9 21h2M14 21h2M19 21h1',
    marker: 'M14 3l7 7-7 7-7-7zM7 10l-2 6 3 3 6-2M3 21h6',
    spray: 'M8 9h8v12H8zM10 9V6h4v3M8 13h8M17 5h.01M20 3h.01M20 6h.01M20 9h.01',
    eraser: 'M9 20H5l-2-2a2 2 0 0 1 0-3L14 4l7 7-9 9zM8 10l7 7M9 20h12',
    pick: 'M4 20l1-4 8-8 3 3-8 8zM12 7l5 5M15 6l2-2a2 2 0 0 1 3 3l-2 2',
    undo: 'M9 5L4 10l5 5M4 10h10a6 6 0 0 1 0 12h-3',
    redo: 'M15 5l5 5-5 5M20 10H10a6 6 0 0 0 0 12h3',
    clear: 'M5 3h10l4 4v14H5zM15 3v4h4M9 12l6 6M15 12l-6 6',
    finish: 'M4 13l5 5L20 6',
    save: 'M12 3v12M7 10l5 5 5-5M4 20h16',
    picture: 'M3 4h18v16H3zM3 16l5-5 4 4 3-3 6 5M16 8h.01',
    close: 'M5 5l14 14M19 5L5 19',
    size: 'M5 12h.01M11 12a1 1 0 1 0 2 0a1 1 0 1 0-2 0M16 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0',
    thick: 'M4 8h16M4 13h16M4 18h16M4 18.8h16M4 17.2h16',
};
