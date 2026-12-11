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
 * The reports people in an activity's live rooms made about others, for those who may moderate it: who, about whom,
 * when and why, and whether it has been dealt with.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

require_once(__DIR__ . '/../../config.php');

use mod_vrroom\local\reports;
use mod_vrroom\local\table_sort;

$id = required_param('id', PARAM_INT);
$cm = get_coursemodule_from_id('vrroom', $id, 0, false, MUST_EXIST);
require_login($cm->course, false, $cm);
$context = context_module::instance($cm->id);
require_capability('mod/vrroom:moderate', $context);
$vrroom = $DB->get_record('vrroom', ['id' => $cm->instance], '*', MUST_EXIST);

$url = new moodle_url('/mod/vrroom/personreports.php', ['id' => $cm->id]);
$PAGE->set_url($url);
$PAGE->set_title(get_string('personreports', 'mod_vrroom'));
$PAGE->set_heading(format_string($PAGE->course->fullname));
$PAGE->activityheader->disable();

$report = optional_param('report', 0, PARAM_INT);
if ($report && confirm_sesskey()) {
    reports::set_handled((int)$vrroom->id, $report, (bool)optional_param('handled', 1, PARAM_BOOL));
    redirect($url);
}

$rows = reports::get_all((int)$vrroom->id);
$users = $rows ? user_get_users_by_id(array_unique(array_merge(
    array_column($rows, 'reporterid'),
    array_column($rows, 'reportedid')
))) : [];
$name = function (int $userid) use ($users): string {
    return isset($users[$userid]) ? s(fullname($users[$userid])) : get_string('reportgoneuser', 'mod_vrroom');
};

echo $OUTPUT->header();
echo $OUTPUT->heading(get_string('personreports', 'mod_vrroom'));
if (!$rows) {
    echo html_writer::tag('p', get_string('personreportsnone', 'mod_vrroom'));
} else {
    require_once($CFG->libdir . '/tablelib.php');
    // Every column sorts when its header is clicked (newest first until then), the sort kept the core way.
    $table = new flexible_table('mod-vrroom-personreports');
    $table->define_columns(['timecreated', 'reporter', 'reported', 'reason', 'handled']);
    $table->define_headers([get_string('reportwhen', 'mod_vrroom'), get_string('reportreporter', 'mod_vrroom'),
        get_string('reportreported', 'mod_vrroom'), get_string('reportreason', 'mod_vrroom'),
        get_string('reportstatus', 'mod_vrroom')]);
    $table->define_baseurl($url);
    $table->sortable(true, 'timecreated', SORT_DESC);
    $table->set_attribute('class', 'generaltable');
    $table->setup();
    $rows = table_sort::rows($rows, $table->get_sort_columns(), [
        'timecreated' => fn($row) => (int)$row->timecreated,
        'reporter' => fn($row) => $name((int)$row->reporterid),
        'reported' => fn($row) => $name((int)$row->reportedid),
        'reason' => fn($row) => (string)$row->reason,
        'handled' => fn($row) => (int)$row->handled,
    ]);
    foreach ($rows as $row) {
        $handled = (int)$row->handled === 1;
        $toggle = new moodle_url($url, ['report' => $row->id, 'handled' => $handled ? 0 : 1, 'sesskey' => sesskey()]);
        $table->add_data([
            userdate((int)$row->timecreated),
            $name((int)$row->reporterid),
            $name((int)$row->reportedid),
            $row->reason === '' ? html_writer::tag('em', get_string('reportnoreason', 'mod_vrroom')) : s($row->reason),
            html_writer::span(get_string($handled ? 'reporthandled' : 'reportopen', 'mod_vrroom')) . ' '
                . html_writer::link(
                    $toggle,
                    get_string($handled ? 'reportreopen' : 'reportmarkhandled', 'mod_vrroom'),
                    ['class' => 'btn btn-secondary btn-sm ms-2']
                ),
        ]);
    }
    $table->finish_output();
}
echo $OUTPUT->footer();
