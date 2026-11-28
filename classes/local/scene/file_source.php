<?php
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

namespace mod_vrroom\local\scene;

/**
 * Where a room pack's files are, for the manifest checks (environment_registry::check_room()): a directory on disk
 * (a room pack sub-plugin, the bundled rooms) or an uploaded room package (package_file_source).
 *
 * Paths are the manifest's: relative, with forward slashes ("rooms/<id>/walk.glb").
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
interface file_source {
    /**
     * Whether a manifest path is an existing file of this source, and its handle (opaque: give it to size()).
     *
     * @param string $relative The manifest path.
     * @return string|null A handle, or null when there is no such file (or the path leaves the source).
     */
    public function path(string $relative): ?string;

    /**
     * The size of a file in bytes.
     *
     * @param string $handle A handle from path().
     * @return int
     */
    public function size(string $handle): int;
}
