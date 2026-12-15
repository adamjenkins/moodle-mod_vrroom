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
 * Copy a room made with the room composer to the site library (POST from compose.php, with the sesskey).
 *
 * For those who may manage the activity and the site library. The package must be a composed room of this very
 * activity. The library gets a copy, not a link: later saves in the activity do not change it. Back to compose.php.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

require('../../config.php');

use mod_vrroom\local\composer\composer_library;
use mod_vrroom\local\packages\package_store;

$id = required_param('id', PARAM_INT);
$packageid = required_param('packageid', PARAM_INT);
[$course, $cm] = get_course_and_cm_from_cmid($id, 'vrroom');

require_login($course, false, $cm);
$context = context_module::instance($cm->id);
require_capability('mod/vrroom:manage', $context);
require_capability('mod/vrroom:managelibrary', context_system::instance());

$PAGE->set_url('/mod/vrroom/composelibrary.php', ['id' => $cm->id, 'packageid' => $packageid]);
$back = new moodle_url('/mod/vrroom/compose.php', ['id' => $cm->id, 'package' => $packageid]);

// A POST only: the form on compose.php.
if (!data_submitted()) {
    throw new moodle_exception('invalidrequest', 'error', $back);
}
require_sesskey();

$libraryid = composer_library::copy($cm, $context, $packageid, (int)$USER->id);
$row = package_store::get($libraryid);
redirect(
    $back,
    get_string('composerlibrarycopied', 'vrroom', (object)[
        'title' => format_string($row->title, true, ['context' => context_system::instance()]),
        'url' => (new moodle_url('/mod/vrroom/library.php'))->out(false),
    ]),
    null,
    \core\output\notification::NOTIFY_SUCCESS
);
