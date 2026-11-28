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
 * A room pack's files in a directory on disk: a path is a file only when it resolves inside the directory.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class dir_file_source implements file_source {
    /**
     * Constructor.
     *
     * @param string $dir The pack's directory.
     */
    public function __construct(
        /** @var string The pack's directory. */
        private readonly string $dir
    ) {
    }

    /**
     * The absolute path of a manifest path, only when it is an existing file inside the directory.
     *
     * @param string $relative The manifest path.
     * @return string|null
     */
    public function path(string $relative): ?string {
        if ($relative === '' || str_contains($relative, '..') || str_contains($relative, '\\') || $relative[0] === '/') {
            return null;
        }
        $root = realpath($this->dir);
        $path = realpath($this->dir . '/' . $relative);
        if ($root === false || $path === false || !is_file($path) || !str_starts_with($path, $root . DIRECTORY_SEPARATOR)) {
            return null;
        }
        return $path;
    }

    /**
     * The size of a file in bytes.
     *
     * @param string $handle An absolute path from path().
     * @return int
     */
    public function size(string $handle): int {
        return (int)filesize($handle);
    }
}
