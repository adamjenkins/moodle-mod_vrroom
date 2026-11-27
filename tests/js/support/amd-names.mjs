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
 * Lets the node tests load AMD sources that import each other by their Moodle module names: a name
 * vrroomruntime_builtin/<path> is the file runtime/builtin/amd/src/<path>.js, and mod_vrroom/<path>
 * is amd/src/<path>.js. Run the tests with `node --import ./tests/js/support/amd-names.mjs --test`.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {register} from 'node:module';

register('./amd-resolve.mjs', import.meta.url);
