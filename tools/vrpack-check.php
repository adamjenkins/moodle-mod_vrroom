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

// phpcs:disable moodle.Files.MoodleInternal.MoodleInternalGlobalState
// This tool runs outside Moodle on purpose (no config.php): it is the plugin's own package reader with a few of
// Moodle's functions stood in for, so a maker gets exactly the server's refusals and warnings without a site.

/**
 * Check a VR room package (.vrpack) on your own computer, without a Moodle site: the same refusals and warnings as
 * uploading it gives (it runs VR room's own reader, classes/local/packages/package_reader.php).
 *
 * Usage: php tools/vrpack-check.php [--json] <package.vrpack> [more.vrpack ...]
 * Needs PHP 8.2 or later with the zip and mbstring extensions. Exit code 0: every package can be uploaded; 1: one or
 * more would be refused; 2: wrong usage.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

if (PHP_SAPI !== 'cli') {
    // Never through a web server.
    exit(1);
}

define('MOODLE_INTERNAL', true);
define('MOD_VRROOM_CHECKER', true);
require(__DIR__ . '/checker/standin.php');

exit(mod_vrroom_checker_main(array_slice($argv, 1)));
