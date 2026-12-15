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
 * Serves the model of a room composer prop from an installed room pack.
 *
 * URL: /mod/vrroom/composerprop.php/<pack>/<revision>/<id>.glb. Only the models a pack's composer/props.json names are
 * served (composer_props::file(): never a path built from the request); a URL with the model's current revision
 * (composer_props::revision(): the pack's version and the file's size and time) is cached by the browser as immutable.
 * Room-pack files are not user data: login is the only gate, as for envfile.php.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

// Disable moodle specific debug messages and any errors in output.
define('NO_DEBUG_DISPLAY', true);

require_once(__DIR__ . '/../../config.php');
require_once($CFG->libdir . '/filelib.php');

use mod_vrroom\local\composer\composer_props;

$relativepath = get_file_argument();
require_login(null, false);
if (!\mod_vrroom\local\file_serving::module_enabled()) {
    send_file_not_found();
}

$parts = explode('/', ltrim((string)$relativepath, '/'));
if (count($parts) !== 3 || preg_match('/^([a-z][a-z0-9]{1,29})\.glb$/', $parts[2], $match) !== 1) {
    send_file_not_found();
}
[$pack, $revision] = $parts;
$key = $pack . '/' . $match[1];
$file = composer_props::file($key);
if ($file === null) {
    send_file_not_found();
}
// Current = this model's revision as it is now; any other revision still gets the file, with a short lifetime, so an
// open page keeps working.
$current = composer_props::is_current_revision($key, (string)$revision);
send_file(
    $file['path'],
    $match[1] . '.glb',
    $current ? YEARSECS : 300,
    0,
    false,
    false,
    $file['mimetype'],
    false,
    ['immutable' => $current, 'cacheability' => 'private']
);
