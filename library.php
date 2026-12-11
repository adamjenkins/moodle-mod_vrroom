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
 * The site's room library: room packages (.vrpack) every teacher can choose for an activity's surroundings.
 *
 * An admin uploads a package (it is checked, and refused with every reason when it fails), sees what is there and
 * removes what is no longer wanted. Activities that use a library room keep their own copy, so removing one here
 * never changes an activity.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

require_once(__DIR__ . '/../../config.php');
require_once($CFG->libdir . '/adminlib.php');

use mod_vrroom\local\packages\package_form;
use mod_vrroom\local\packages\package_store;
use mod_vrroom\local\table_sort;

admin_externalpage_setup('mod_vrroom_library');
$url = new moodle_url('/mod/vrroom/library.php');
$PAGE->set_url($url);

$delete = optional_param('delete', 0, PARAM_INT);
if ($delete && confirm_sesskey()) {
    $row = package_store::get($delete);
    if ($row && (int)$row->vrroomid === 0) {
        package_store::delete($delete);
        redirect(
            $url,
            get_string('libraryremoved', 'mod_vrroom', format_string($row->title)),
            null,
            \core\output\notification::NOTIFY_SUCCESS
        );
    }
    redirect($url);
}

$form = new \mod_vrroom\form\library_upload($url);
$refused = null;
if ($data = $form->get_data()) {
    $files = get_file_storage()->get_area_files(
        context_user::instance($USER->id)->id,
        'user',
        'draft',
        $data->package,
        'id DESC',
        false
    );
    $file = reset($files);
    if ($file) {
        $zip = make_request_directory() . '/upload.vrpack';
        $file->copy_content_to($zip);
        $result = package_store::upload($zip, 0, (int)$USER->id, null, (string)($data->licence ?? ''));
        if ($result['ok']) {
            redirect(
                $url,
                get_string('libraryadded', 'mod_vrroom', format_string(package_store::get($result['id'])->title)),
                null,
                \core\output\notification::NOTIFY_SUCCESS
            );
        }
        $refused = $result['errors'];
    }
}

echo $OUTPUT->header();
echo $OUTPUT->heading(get_string('library', 'mod_vrroom'));
echo html_writer::tag('p', get_string('library_desc', 'mod_vrroom'), ['class' => 'text-body-secondary']);
if ($refused) {
    $items = array_map(fn($e) => html_writer::tag('li', s(($e['file'] === '' ? get_string('packagethepackage', 'mod_vrroom')
        : $e['file']) . ($e['key'] !== '' ? ' [' . $e['key'] . ']' : '') . ': ' . $e['message'])), $refused);
    echo $OUTPUT->notification(
        get_string('packagerefusedintro', 'mod_vrroom') . html_writer::tag('ul', implode('', $items)),
        \core\output\notification::NOTIFY_ERROR,
        false
    );
}
$form->display();

$rows = package_store::list(0);
if (!$rows) {
    echo html_writer::tag('p', get_string('libraryempty', 'mod_vrroom'));
} else {
    require_once($CFG->libdir . '/tablelib.php');
    // Every column but the buttons sorts when its header is clicked, the sort kept the core way.
    $table = new flexible_table('mod-vrroom-library');
    $table->define_columns(['title', 'packageid', 'version', 'licence', 'timecreated', 'actions']);
    $table->define_headers([get_string('librarytitle', 'mod_vrroom'), get_string('libraryid', 'mod_vrroom'),
        get_string('libraryversion', 'mod_vrroom'), get_string('librarylicence', 'mod_vrroom'),
        get_string('libraryadded_when', 'mod_vrroom'), '']);
    $table->define_baseurl($url);
    $table->sortable(true, 'title', SORT_ASC);
    $table->no_sorting('actions');
    $table->set_attribute('class', 'generaltable');
    $table->setup();
    $rows = table_sort::rows($rows, $table->get_sort_columns(), [
        'title' => fn($row) => format_string($row->title),
        'packageid' => fn($row) => $row->packageid,
        'version' => fn($row) => $row->version,
        'licence' => fn($row) => $row->licence,
        'timecreated' => fn($row) => (int)$row->timecreated,
    ]);
    foreach ($rows as $row) {
        $remove = new moodle_url($url, ['delete' => $row->id, 'sesskey' => sesskey()]);
        $button = $OUTPUT->action_link(
            $remove,
            get_string('libraryremove', 'mod_vrroom'),
            new confirm_action(get_string('libraryremoveconfirm', 'mod_vrroom', format_string($row->title))),
            ['class' => 'btn btn-sm btn-outline-danger', 'aria-label' => get_string('libraryremove', 'mod_vrroom') . ': '
            . format_string($row->title)]
        );
        // The package as it was added, unchanged (packagedownload.php).
        $download = html_writer::link(
            package_store::download_url($row),
            get_string('packagedownload', 'mod_vrroom'),
            ['class' => 'btn btn-sm btn-outline-secondary me-2', 'aria-label' => get_string('packagedownload', 'mod_vrroom')
            . ': ' . format_string($row->title)]
        );
        $changelicence = html_writer::link(
            new moodle_url('/mod/vrroom/packagelicence.php', ['id' => $row->id]),
            get_string('packagelicencechange', 'mod_vrroom'),
            ['class' => 'd-block small', 'aria-label' => get_string('packagelicencechange', 'mod_vrroom') . ': '
            . format_string($row->title)]
        );
        $table->add_data([format_string($row->title), s($row->packageid), s($row->version),
            package_store::licence_html($row) . $changelicence,
            userdate($row->timecreated, get_string('strftimedatetimeshort', 'langconfig')),
            $download . $button]);
    }
    $table->finish_output();
}
echo $OUTPUT->footer();
