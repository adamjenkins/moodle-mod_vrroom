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
 * The story library of a course: whole VR room activities (world packages) to start from.
 *
 * URL: /mod/vrroom/stories.php?course=<id>. For those who may add a VR room to the course
 * (moodle/course:manageactivities and mod/vrroom:addinstance in it). "Use in this course" (POST, sesskey: story, section)
 * makes a VR room from the story in the chosen section and opens the room editor on it.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

require_once(__DIR__ . '/../../config.php');
require_once($CFG->dirroot . '/course/lib.php');

use mod_vrroom\local\stories\gallery;
use mod_vrroom\local\stories\story_library;

$courseid = required_param('course', PARAM_INT);
$course = get_course($courseid);
require_login($course, false);
$context = context_course::instance($course->id);
story_library::require_access($context);

$url = story_library::url((int)$course->id);
$PAGE->set_url($url);
$PAGE->set_pagelayout('incourse');
$title = get_string('storylibrary', 'mod_vrroom');
$PAGE->set_title(format_string($course->shortname, true, ['context' => $context]) . ': ' . $title);
$PAGE->set_heading(format_string($course->fullname, true, ['context' => $context]));
$PAGE->navbar->add(get_string('modulenameplural', 'vrroom'), new moodle_url('/mod/vrroom/index.php', ['id' => $course->id]));
$PAGE->navbar->add($title);

$refused = null;
$refusedtitle = '';
// A section's "Add content" menu opens the library with its section (menu.php); only a section of this course is
// chosen (gallery::context() matches it against sections()), and the POST below checks it again.
$selected = optional_param('sectionid', 0, PARAM_INT);
$storyid = optional_param('story', '', PARAM_TEXT);
if ($storyid !== '' && data_submitted()) {
    require_sesskey();
    // Both ids are bound inside: the story to the list offered, the section to this course's sections.
    $selected = required_param('section', PARAM_INT);
    $result = story_library::use_in_course($storyid, $course, $selected, (int)$USER->id);
    $story = story_library::get($storyid);
    if ($result['ok']) {
        $message = get_string('storyused', 'mod_vrroom', s($story['title']));
        if ($result['warnings']) {
            $message .= html_writer::alist(array_map('s', story_library::problem_lines($result['warnings'])));
        }
        redirect(
            new moodle_url('/mod/vrroom/edit.php', ['id' => $result['cmid']]),
            $message,
            null,
            $result['warnings'] ? \core\output\notification::NOTIFY_WARNING : \core\output\notification::NOTIFY_SUCCESS
        );
    }
    $refused = $result['errors'];
    $refusedtitle = $story['title'];
}

echo $OUTPUT->header();
echo $OUTPUT->heading($title);
echo html_writer::tag('p', get_string('storylibrary_desc', 'mod_vrroom'), ['class' => 'text-body-secondary']);
if ($refused !== null) {
    echo $OUTPUT->notification(
        get_string('storyrefused', 'mod_vrroom', s($refusedtitle))
            . html_writer::alist(array_map('s', story_library::problem_lines($refused))),
        \core\output\notification::NOTIFY_ERROR,
        false
    );
}
echo $OUTPUT->render_from_template(
    'mod_vrroom/stories',
    gallery::context($course, story_library::list(), story_library::sections($course), $selected)
);
echo $OUTPUT->footer();
