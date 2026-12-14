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
 * Export an installed room (a built-in one, or a room pack's) as a room package (.vrpack), or, with --world, an
 * activity's rooms, scenes, task graph and portals as one world package (questions are not carried).
 *
 * Usage: php mod/vrroom/cli/export_room_package.php --room=vrroom/cafe-bar --out=/tmp/cafe-bar.vrpack [--version=1.0.0]
 *        php mod/vrroom/cli/export_room_package.php --world --cmid=12 --out=/tmp/world.vrpack [--version=1.0.0]
 *            [--builtinref]
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

define('CLI_SCRIPT', true);

require(__DIR__ . '/../../../config.php');
require_once($CFG->libdir . '/clilib.php');

[$options, $unrecognised] = cli_get_params(
    ['room' => '', 'world' => false, 'cmid' => 0, 'out' => '', 'version' => '1.0.0', 'builtinref' => false, 'help' => false],
    ['h' => 'help']
);
$world = !empty($options['world']);
$usable = $world ? (int)$options['cmid'] > 0 : str_contains($options['room'], '/');
if ($options['help'] || !$usable || $options['out'] === '') {
    echo "Export an installed room as a room package (.vrpack), or an activity as a world package.\n\n"
        . "  --room=PACK/ROOM   the room, such as vrroom/cafe-bar\n"
        . "  --world            export an activity's rooms, scenes, tasks and portals as one world file\n"
        . "  --cmid=N           with --world: the activity's course module id\n"
        . "  --builtinref       with --world: name the plugin's built-in rooms only, without their files (the\n"
        . "                     importing site uses its own copy)\n"
        . "  --out=FILE         the .vrpack file to write\n"
        . "  --version=X.Y.Z    the package's version (default 1.0.0)\n";
    exit($options['help'] ? 0 : 1);
}
if ($world) {
    $result = \mod_vrroom\local\packages\world_cli::export(
        (int)$options['cmid'],
        $options['out'],
        $options['version'],
        !empty($options['builtinref'])
    );
    foreach ($result['lines'] as $line) {
        cli_writeln($line);
    }
    exit($result['code']);
}
[$pack, $room] = explode('/', $options['room'], 2);
$result = \mod_vrroom\local\packages\room_exporter::export($pack, $room, $options['out'], $options['version']);
cli_writeln($result['message']);
exit($result['ok'] ? 0 : 1);
