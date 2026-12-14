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
 * A story of the story library: its picture, or its package (.vrpack) as a download.
 *
 * URL: /mod/vrroom/storyfile.php?course=<id>&story=<story id>&what=preview|package. For those who may see the course's
 * story library (stories.php: moodle/course:manageactivities and mod/vrroom:addinstance in the course). The story must
 * be one of the library's; the picture is sent only when it really is a PNG or a JPEG.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

define('NO_DEBUG_DISPLAY', true);

require_once(__DIR__ . '/../../config.php');
require_once($CFG->libdir . '/filelib.php');

use mod_vrroom\local\stories\story_library;

$courseid = required_param('course', PARAM_INT);
$storyid = required_param('story', PARAM_TEXT);
$what = required_param('what', PARAM_ALPHA);
$course = get_course($courseid);
require_login($course, false);
story_library::require_access(context_course::instance($course->id));

$story = story_library::get($storyid);
if ($story === null || !in_array($what, ['preview', 'package'], true)) {
    send_file_not_found();
}
header('X-Content-Type-Options: nosniff');
if ($what === 'preview') {
    $preview = story_library::preview($storyid);
    if ($preview === null) {
        send_file_not_found();
    }
    [$bytes, $mimetype, $filename] = $preview;
    send_file($bytes, $filename, 0, 0, true, false, $mimetype, false, ['cacheability' => 'private']);
}
$stored = story_library::stored_file($storyid);
if ($stored) {
    send_stored_file($stored, 0, 0, true, ['cacheability' => 'private', 'filename' => story_library::download_name($story)]);
}
$file = story_library::file($storyid);
if ($file === null || !is_file($file)) {
    send_file_not_found();
}
send_file(
    $file,
    story_library::download_name($story),
    0,
    0,
    false,
    true,
    'application/zip',
    false,
    ['cacheability' => 'private']
);
