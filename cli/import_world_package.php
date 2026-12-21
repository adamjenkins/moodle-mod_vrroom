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
 * rooms' scene documents, editor files and exhibits, and the task graph when the world carries them (questions are not
 * carried).
 *
 * Usage: php mod/vrroom/cli/import_world_package.php --cmid=12 --file=/tmp/world.vrpack [--replace] [--user=2]
 *
 * By default the world's rooms and tasks are added after the activity's. With --replace the activity's rooms, tasks
 * and question links are discarded and become the world's (refused once students have attempts), and the world's
 * settings (settings.json: description, live rooms, clock, completion by tasks...) become the activity's.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

define('CLI_SCRIPT', true);

require(__DIR__ . '/../../../config.php');
require_once($CFG->libdir . '/clilib.php');

[$options, $unrecognised] = cli_get_params(
    // The option --add is the default now, still taken so that older commands keep working.
    ['cmid' => 0, 'file' => '', 'replace' => false, 'add' => false, 'user' => 0, 'help' => false],
    ['h' => 'help']
);
if ($unrecognised) {
    cli_error('Unknown option: ' . implode(', ', $unrecognised) . ' (the world is added by default; --replace replaces)');
}
if (!empty($options['add']) && !empty($options['replace'])) {
    cli_error('--add and --replace cannot both be given');
}
// Moodle's set-up moves to this script's directory (lib/setup.php); a relative --file is read from where the command was
// run (the shell's PWD).
$startdir = getenv('PWD');
$relative = $options['file'] !== '' && !preg_match('~^(/|[A-Za-z]:[\\\\/])~', $options['file']);
if ($relative && $startdir !== false && $startdir !== '') {
    $options['file'] = $startdir . DIRECTORY_SEPARATOR . $options['file'];
}
if ($options['help'] || (int)$options['cmid'] <= 0 || $options['file'] === '' || !is_readable($options['file'])) {
    echo "Import a world package (.vrpack) into an activity.\n\n"
        . "  --cmid=N     the activity's course module id\n"
        . "  --file=FILE  the world package\n"
        . "  --replace    discard the activity's rooms, tasks and question links and use the world's, with its\n"
        . "               settings (default: add the world's rooms and tasks after the activity's, settings kept)\n"
        . "  --user=N     the user recorded as the rooms' uploader (default: the main administrator)\n";
    exit($options['help'] ? 0 : 1);
}
if ((int)$options['user'] !== 0 && !$DB->record_exists('user', ['id' => (int)$options['user'], 'deleted' => 0])) {
    cli_error('--user=' . (int)$options['user'] . ' is not a user of this site');
}
$result = \mod_vrroom\local\packages\world_cli::import(
    (int)$options['cmid'],
    $options['file'],
    !empty($options['replace']),
    (int)$options['user'] ?: (int)get_admin()->id
);
foreach ($result['lines'] as $line) {
    cli_writeln($line);
}
exit($result['code']);
