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

/**
 * Export an installed room (a built-in one, or a room pack's) as a room package (.vrpack).
 *
 * Usage: php mod/vrroom/cli/export_room_package.php --room=vrroom/cafe-bar --out=/tmp/cafe-bar.vrpack [--version=1.0.0]
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

define('CLI_SCRIPT', true);

require(__DIR__ . '/../../../config.php');
require_once($CFG->libdir . '/clilib.php');

[$options, $unrecognised] = cli_get_params(
    ['room' => '', 'out' => '', 'version' => '1.0.0', 'help' => false],
    ['h' => 'help']
);
if ($options['help'] || !str_contains($options['room'], '/') || $options['out'] === '') {
    echo "Export an installed room as a room package (.vrpack).\n\n"
        . "  --room=PACK/ROOM   the room, such as vrroom/cafe-bar\n"
        . "  --out=FILE         the .vrpack file to write\n"
        . "  --version=X.Y.Z    the package's version (default 1.0.0)\n";
    exit($options['help'] ? 0 : 1);
}
[$pack, $room] = explode('/', $options['room'], 2);
$result = \mod_vrroom\local\packages\room_exporter::export($pack, $room, $options['out'], $options['version']);
cli_writeln($result['message']);
exit($result['ok'] ? 0 : 1);
