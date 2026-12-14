<?php
// This file is part of Moodle - https://moodle.org/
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
// along with Moodle.  If not, see <https://www.gnu.org/licenses/>.

/**
 * User overrides: a student's own settings in place of the activity's (the time pressure), as a quiz's user overrides
 * are. Lists them, and adds, edits and deletes one.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

require_once(__DIR__ . '/../../config.php');

use mod_vrroom\form\user_override;
use mod_vrroom\local\attempt\mechanics;
use mod_vrroom\local\attempt\overrides;
use mod_vrroom\local\table_sort;

$id = required_param('id', PARAM_INT);
$action = optional_param('action', '', PARAM_ALPHA);
$userid = optional_param('userid', 0, PARAM_INT);
$cm = get_coursemodule_from_id('vrroom', $id, 0, false, MUST_EXIST);
require_login($cm->course, false, $cm);
$context = context_module::instance($cm->id);
require_capability('mod/vrroom:manageoverrides', $context);
$vrroom = $DB->get_record('vrroom', ['id' => $cm->instance], '*', MUST_EXIST);

$url = new moodle_url('/mod/vrroom/overrides.php', ['id' => $cm->id]);
$PAGE->set_url($url);
$PAGE->set_title(get_string('overrides', 'mod_vrroom'));
$PAGE->set_heading(format_string($PAGE->course->fullname));
$PAGE->activityheader->disable();

// The activity's students this teacher may give an override (their own groups' only, in separate groups mode).
$students = overrides::students($cm, $context);

if ($action === 'delete' && $userid) {
    if (!overrides::get((int)$vrroom->id, $userid) || !overrides::may_manage($cm, $context, $userid)) {
        throw new moodle_exception('overridenotfound', 'mod_vrroom');
    }
    if (optional_param('confirm', 0, PARAM_BOOL) && confirm_sesskey()) {
        overrides::remove($cm, $context, $userid);
        redirect($url, get_string('overridedeleted', 'mod_vrroom'), null, \core\output\notification::NOTIFY_SUCCESS);
    }
    echo $OUTPUT->header();
    $name = $students[$userid] ?? get_string('overridenotenrolled', 'mod_vrroom');
    echo $OUTPUT->confirm(
        get_string('overridedeleteconfirm', 'mod_vrroom', s($name)),
        new moodle_url($url, ['action' => 'delete', 'userid' => $userid, 'confirm' => 1, 'sesskey' => sesskey()]),
        $url
    );
    echo $OUTPUT->footer();
    exit;
}

if ($action === 'edit') {
    // Editing one (edit = its student, in the URL): it must be this activity's override. Adding one (edit = 0): any of its
    // students, chosen in the form (posted as userid, which therefore never says which override is being edited).
    $edit = optional_param('edit', 0, PARAM_INT);
    $override = $edit ? overrides::get((int)$vrroom->id, $edit) : null;
    if ($edit && (!$override || !overrides::may_manage($cm, $context, $edit))) {
        throw new moodle_exception('overridenotfound', 'mod_vrroom');
    }
    $form = new user_override(
        new moodle_url($url, ['action' => 'edit', 'edit' => $edit]),
        ['students' => $students, 'userid' => $edit]
    );
    $form->set_data(['id' => $cm->id, 'userid' => $edit ?: '',
        'timepressure' => $override ? (int)$override->timepressure : mechanics::clean_timepressure($vrroom->timepressure),
        'groupalone' => $override ? (int)$override->groupalone : 0]);
    if ($form->is_cancelled()) {
        redirect($url);
    }
    if ($data = $form->get_data()) {
        // Refused (thrown) unless the student is one of this teacher's here, whatever the form's list held.
        overrides::save($cm, $context, $edit ?: (int)$data->userid, $data->timepressure, !empty($data->groupalone));
        redirect($url, get_string('overridesaved', 'mod_vrroom'), null, \core\output\notification::NOTIFY_SUCCESS);
    }
    echo $OUTPUT->header();
    echo $OUTPUT->heading(get_string($edit ? 'overrideedit' : 'overrideadd', 'mod_vrroom'));
    $form->display();
    echo $OUTPUT->footer();
    exit;
}

// Only the overrides this teacher may manage (in separate groups mode, their own groups' students').
$rows = array_values(array_filter(
    overrides::get_all((int)$vrroom->id),
    fn($row) => overrides::may_manage($cm, $context, (int)$row->userid)
));
$labels = mechanics::timepressure_options();
$name = function (int $userid) use ($students): string {
    return $students[$userid] ?? get_string('overridenotenrolled', 'mod_vrroom');
};

echo $OUTPUT->header();
echo $OUTPUT->heading(get_string('overrides', 'mod_vrroom'));
echo html_writer::tag('p', get_string(
    'overridesintro',
    'mod_vrroom',
    s($labels[mechanics::clean_timepressure($vrroom->timepressure)])
));
echo $OUTPUT->single_button(
    new moodle_url($url, ['action' => 'edit']),
    get_string('overrideadd', 'mod_vrroom'),
    'get',
    ['type' => 'primary']
);
if (!$rows) {
    echo html_writer::tag('p', get_string('overridesnone', 'mod_vrroom'), ['class' => 'mt-3']);
} else {
    require_once($CFG->libdir . '/tablelib.php');
    // Every data column sorts when its header is clicked (by name until then), the sort kept the core way.
    $table = new flexible_table('mod-vrroom-overrides');
    $table->define_columns(['student', 'timepressure', 'groupalone', 'timemodified', 'actions']);
    $table->define_headers([get_string('overrideuser', 'mod_vrroom'), get_string('timepressure', 'mod_vrroom'),
        get_string('overridegroupalone', 'mod_vrroom'), get_string('lastmodified'), get_string('actions')]);
    $table->define_baseurl($url);
    $table->sortable(true, 'student', SORT_ASC);
    $table->no_sorting('actions');
    $table->set_attribute('class', 'generaltable mt-3');
    $table->setup();
    $rows = table_sort::rows($rows, $table->get_sort_columns(), [
        'student' => fn($row) => core_text::strtolower($name((int)$row->userid)),
        'timepressure' => fn($row) => (int)$row->timepressure,
        'groupalone' => fn($row) => (int)$row->groupalone,
        'timemodified' => fn($row) => (int)$row->timemodified,
    ]);
    foreach ($rows as $row) {
        $who = s($name((int)$row->userid));
        $actions = $OUTPUT->action_icon(
            new moodle_url($url, ['action' => 'edit', 'edit' => $row->userid]),
            new pix_icon('t/edit', get_string('overrideeditfor', 'mod_vrroom', $who))
        ) . $OUTPUT->action_icon(
            new moodle_url($url, ['action' => 'delete', 'userid' => $row->userid]),
            new pix_icon('t/delete', get_string('overridedeletefor', 'mod_vrroom', $who))
        );
        $table->add_data([
            $who,
            s($labels[mechanics::clean_timepressure($row->timepressure)]),
            get_string(!empty($row->groupalone) ? 'yes' : 'no'),
            userdate((int)$row->timemodified, get_string('strftimedatetimeshort', 'core_langconfig')),
            $actions,
        ]);
    }
    $table->finish_output();
}
echo $OUTPUT->footer();
