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

namespace mod_vrroom\local\packages;

use mod_vrroom\local\scene\file_source;

/**
 * A room package's files as a room pack's: the package's root files appear as rooms/<id>/<name>, so VR room's room
 * checks (environment_registry) apply to an uploaded room unchanged.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class package_file_source implements file_source {
    /**
     * Constructor.
     *
     * @param string $id The room's id.
     * @param array $files [path in the package => extracted file, or size in bytes]
     */
    public function __construct(
        /** @var string The room's id. */
        private readonly string $id,
        /** @var array The package's files. */
        private readonly array $files
    ) {
    }

    /**
     * The file at a manifest path (rooms/<id>/<name> for the package's root file <name>).
     *
     * @param string $relative The manifest path.
     * @return string|null The path in the package, or null.
     */
    public function path(string $relative): ?string {
        $prefix = "rooms/{$this->id}/";
        if (!str_starts_with($relative, $prefix)) {
            return null;
        }
        $name = substr($relative, strlen($prefix));
        return isset($this->files[$name]) ? $name : null;
    }

    /**
     * The size of a file.
     *
     * @param string $handle A path in the package.
     * @return int
     */
    public function size(string $handle): int {
        $file = $this->files[$handle];
        return is_int($file) ? $file : (int)filesize($file);
    }
}
