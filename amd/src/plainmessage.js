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
 * A server's message as plain text. The message of a Moodle exception is HTML: what it quotes (a file's name, a name in a
 * file) is escaped there. A page that shows it as text turns it back here, so a name reads as it was written.
 *
 * @module     mod_vrroom/plainmessage
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/**
 * Plain text of an HTML message. The result must only ever be placed as text (textContent or an escaping template tag).
 * A document made by DOMParser is inert: no script in it runs and nothing is loaded.
 *
 * @param {string} html Message.
 * @returns {string}
 */
export const plainMessage = (html) => {
    const parsed = new DOMParser().parseFromString(String(html || ''), 'text/html');
    return (parsed.body.textContent || '').trim();
};
