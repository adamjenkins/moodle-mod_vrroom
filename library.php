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
use mod_vrroom\local\unused_files;

admin_externalpage_setup('mod_vrroom_library');
$url = new moodle_url('/mod/vrroom/library.php');
$PAGE->set_url($url);

$delete = optional_param('delete', 0, PARAM_INT);
if ($delete && confirm_sesskey()) {
    $row = package_store::get($delete);
    if ($row && (int)$row->vrroomid === 0) {
        // An activity normally has its own copy; one made before the escape template kept one names the library's room.
        $users = unused_files::package_users($delete);
        if ($users) {
            redirect(
                $url,
                get_string('libraryremoveinuse', 'mod_vrroom', ['title' => format_string($row->title), 'count' => count($users)]),
                null,
                \core\output\notification::NOTIFY_ERROR
            );
        }
        package_store::delete($delete);
        redirect(
            $url,
            get_string($row->kind === 'world' ? 'storyremoved' : 'libraryremoved', 'mod_vrroom', format_string($row->title)),
            null,
            \core\output\notification::NOTIFY_SUCCESS
        );
    }
    redirect($url);
}

// Open a course's story library (stories.php): the gallery its teachers browse. The page checks the course itself.
$galleryform = new \mod_vrroom\form\gallery_open($url);
if ($gallery = $galleryform->get_data()) {
    redirect(\mod_vrroom\local\stories\story_library::url((int)$gallery->gallerycourse));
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
            $added = package_store::get($result['id']);
            redirect(
                $url,
                get_string($added->kind === 'world' ? 'storyadded' : 'libraryadded', 'mod_vrroom', format_string($added->title)),
                null,
                \core\output\notification::NOTIFY_SUCCESS
            );
        }
        $refused = $result['errors'];
    }
}

// A title for an attribute: html_writer escapes it.
$plain = fn(\stdClass $row): string => format_string($row->title, true, ['escape' => false]);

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
// Stories (whole activities, kind 'world') have their own table below.
$stories = array_values(array_filter($rows, fn($row) => $row->kind === 'world'));
$rows = array_values(array_filter($rows, fn($row) => $row->kind !== 'world'));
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
        'licence' => fn($row) => package_store::licence_label($row),
        'timecreated' => fn($row) => (int)$row->timecreated,
    ]);
    foreach ($rows as $row) {
        $remove = new moodle_url($url, ['delete' => $row->id, 'sesskey' => sesskey()]);
        $button = $OUTPUT->action_link(
            $remove,
            get_string('libraryremove', 'mod_vrroom'),
            new confirm_action(get_string('libraryremoveconfirm', 'mod_vrroom', format_string($row->title))),
            ['class' => 'btn btn-sm btn-outline-danger', 'aria-label' => get_string('libraryremove', 'mod_vrroom') . ': '
            . $plain($row)]
        );
        // The package as it was added, unchanged (packagedownload.php).
        $download = html_writer::link(
            package_store::download_url($row),
            get_string('packagedownload', 'mod_vrroom'),
            ['class' => 'btn btn-sm btn-outline-secondary me-2', 'aria-label' => get_string('packagedownload', 'mod_vrroom')
            . ': ' . $plain($row)]
        );
        $changelicence = !$row->readable ? '' : html_writer::link(
            new moodle_url('/mod/vrroom/packagelicence.php', ['id' => $row->id]),
            get_string('packagelicencechange', 'mod_vrroom'),
            ['class' => 'd-block small', 'aria-label' => get_string('packagelicencechange', 'mod_vrroom') . ': '
            . $plain($row)]
        );
        $table->add_data([format_string($row->title) . package_store::unreadable_mark($row), s($row->packageid), s($row->version),
            ($row->readable ? package_store::licence_html($row) : '') . $changelicence,
            userdate($row->timecreated, get_string('strftimedatetimeshort', 'langconfig')),
            $download . $button]);
    }
    $table->finish_output();
}

// The story library: whole activities (world packages) teachers start from in a course (stories.php).
echo $OUTPUT->heading(get_string('storylibrary', 'mod_vrroom'), 3);
echo html_writer::tag('p', get_string('storylibrary_admin', 'mod_vrroom'), ['class' => 'text-body-secondary']);
$galleryform->display();
if (!$stories) {
    echo html_writer::tag('p', get_string('storylibraryempty', 'mod_vrroom'));
} else {
    require_once($CFG->libdir . '/tablelib.php');
    $table = new flexible_table('mod-vrroom-library-stories');
    // Its own request parameters, so sorting one table leaves the other as it was.
    $table->set_control_variables([TABLE_VAR_SORT => 'ssort', TABLE_VAR_HIDE => 'shide', TABLE_VAR_SHOW => 'sshow',
        TABLE_VAR_IFIRST => 'sifirst', TABLE_VAR_ILAST => 'silast', TABLE_VAR_PAGE => 'spage', TABLE_VAR_RESET => 'sreset',
        TABLE_VAR_DIR => 'sdir']);
    $table->define_columns(['storytitle', 'storyrooms', 'storyversion', 'storyadded', 'storyactions']);
    $table->define_headers([get_string('storytitle', 'mod_vrroom'), get_string('storyrooms', 'mod_vrroom'),
        get_string('libraryversion', 'mod_vrroom'), get_string('libraryadded_when', 'mod_vrroom'), '']);
    $table->define_baseurl($url);
    $table->sortable(true, 'storytitle', SORT_ASC);
    $table->no_sorting('storyactions');
    $table->set_attribute('class', 'generaltable');
    $table->set_attribute('id', 'mod-vrroom-library-stories');
    $table->setup();
    // The rooms' titles, as the story library describes the story (its manifest).
    foreach ($stories as $row) {
        $data = package_store::get((int)$row->id)->data ?? [];
        $rooms = is_array($data['story']['rooms'] ?? null) ? array_filter($data['story']['rooms'], 'is_string') : [];
        $row->roomtitles = implode(', ', $rooms);
    }
    $stories = table_sort::rows($stories, $table->get_sort_columns(), [
        'storytitle' => fn($row) => format_string($row->title),
        'storyrooms' => fn($row) => $row->roomtitles,
        'storyversion' => fn($row) => $row->version,
        'storyadded' => fn($row) => (int)$row->timecreated,
    ]);
    foreach ($stories as $row) {
        $name = format_string($row->title);
        $remove = $OUTPUT->action_link(
            new moodle_url($url, ['delete' => $row->id, 'sesskey' => sesskey()]),
            get_string('libraryremove', 'mod_vrroom'),
            new confirm_action(get_string('storyremoveconfirm', 'mod_vrroom', $name)),
            ['class' => 'btn btn-sm btn-outline-danger', 'aria-label' => get_string('libraryremove', 'mod_vrroom') . ': '
            . $plain($row)]
        );
        $download = html_writer::link(
            package_store::download_url($row),
            get_string('packagedownload', 'mod_vrroom'),
            ['class' => 'btn btn-sm btn-outline-secondary me-2', 'aria-label' => get_string('packagedownload', 'mod_vrroom')
            . ': ' . $plain($row)]
        );
        $table->add_data([$name . package_store::unreadable_mark($row), s($row->roomtitles), s($row->version),
            userdate($row->timecreated, get_string('strftimedatetimeshort', 'langconfig')), $download . $remove]);
    }
    $table->finish_output();
}
echo $OUTPUT->footer();
