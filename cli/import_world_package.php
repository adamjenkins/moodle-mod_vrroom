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
 * Import a world package (.vrpack of kind 'world') into an activity: one scene per room, a portal at each link, the
 * rooms' scene documents and the task graph when the world carries them (questions are not carried).
 *
 * Usage: php mod/vrroom/cli/import_world_package.php --cmid=12 --file=/tmp/world.vrpack [--add] [--user=2]
 *
 * By default the activity's rooms and tasks become the world's (refused once students have attempts); with --add the
 * world's rooms and tasks are added after the activity's.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

define('CLI_SCRIPT', true);

require(__DIR__ . '/../../../config.php');
require_once($CFG->libdir . '/clilib.php');

[$options, $unrecognised] = cli_get_params(
    ['cmid' => 0, 'file' => '', 'add' => false, 'user' => 0, 'help' => false],
    ['h' => 'help']
);
if ($options['help'] || (int)$options['cmid'] <= 0 || $options['file'] === '' || !is_readable($options['file'])) {
    echo "Import a world package (.vrpack) into an activity.\n\n"
        . "  --cmid=N     the activity's course module id\n"
        . "  --file=FILE  the world package\n"
        . "  --add        add the world's rooms and tasks after the activity's (default: replace them)\n"
        . "  --user=N     the user recorded as the rooms' uploader (default: the main administrator)\n";
    exit($options['help'] ? 0 : 1);
}
$cm = get_coursemodule_from_id('vrroom', (int)$options['cmid'], 0, false, MUST_EXIST);
$vrroom = $DB->get_record('vrroom', ['id' => $cm->instance], '*', MUST_EXIST);
$context = context_module::instance($cm->id);
$userid = (int)$options['user'] ?: (int)get_admin()->id;
$result = \mod_vrroom\local\packages\world_importer::import(
    $options['file'],
    $vrroom,
    $context,
    $userid,
    empty($options['add'])
);
foreach ($result['errors'] as $error) {
    cli_writeln('Refused: ' . ($error['file'] !== '' ? $error['file'] : 'the package')
        . ($error['key'] !== '' ? " [{$error['key']}]" : '') . ': ' . $error['message']);
}
foreach ($result['warnings'] as $warning) {
    cli_writeln('Note: ' . ($warning['file'] !== '' ? $warning['file'] : 'the package')
        . ($warning['key'] !== '' ? " [{$warning['key']}]" : '') . ': ' . $warning['message']);
}
if (!$result['ok']) {
    exit(1);
}
if (empty($options['add'])) {
    // The rooms the world replaced: only what the activity uses is kept (and backed up).
    \mod_vrroom\local\packages\package_store::remove_unused((int)$vrroom->id);
}
cli_writeln('Imported ' . count($result['scenes']) . ' rooms: ' . implode(', ', array_keys($result['scenes'])));
exit(0);
