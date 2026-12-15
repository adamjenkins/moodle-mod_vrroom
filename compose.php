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
 * The room composer: the activity's composed rooms, and the composer itself for a new room or one of them.
 *
 * compose.php?id=<cmid> lists the rooms; &new=1 opens the composer on an empty room and &package=<id> on a composed room
 * of this activity. mod_vrroom/composer_app-lazy draws the composer and saves through mod_vrroom_composer_save. A room
 * is built from the kit of parts or from one of the activity's own uploaded .glb models (stage 3), whose figures
 * (glb_inspector) the page shows against package_limits::ADVICE.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

require('../../config.php');

use mod_vrroom\local\composer\composer_document;
use mod_vrroom\local\composer\composer_library;
use mod_vrroom\local\composer\composer_store;
use mod_vrroom\local\editor\editor_manager;
use mod_vrroom\local\packages\glb_inspector;
use mod_vrroom\local\packages\package_limits;
use mod_vrroom\local\packages\package_store;

$id = required_param('id', PARAM_INT);
$packageid = optional_param('package', 0, PARAM_INT);
$new = optional_param('new', 0, PARAM_BOOL);
$delete = optional_param('delete', 0, PARAM_INT);
$confirm = optional_param('confirm', 0, PARAM_BOOL);
[$course, $cm] = get_course_and_cm_from_cmid($id, 'vrroom');

require_login($course, false, $cm);
$context = context_module::instance($cm->id);
require_capability('mod/vrroom:manage', $context);
require_capability('mod/vrroom:uploadpackage', $context);

$vrroom = $DB->get_record('vrroom', ['id' => $cm->instance], '*', MUST_EXIST);
$name = format_string($vrroom->name, true, ['context' => $context]);
$listurl = new moodle_url('/mod/vrroom/compose.php', ['id' => $cm->id]);

$urlparams = ['id' => $cm->id];
if ($packageid > 0) {
    $urlparams['package'] = $packageid;
} else if ($new) {
    $urlparams['new'] = 1;
}
$PAGE->set_url('/mod/vrroom/compose.php', $urlparams);
$PAGE->set_title(get_string('composerheading', 'vrroom', $name));
$PAGE->set_heading(format_string($course->fullname, true, ['context' => context_course::instance($course->id)]));
$PAGE->add_body_class('vrroom-composer-page');

if ($delete > 0) {
    // Delete a composed room of this activity (none of its rooms may use it): asked first, then done with the sesskey.
    $title = '';
    foreach (composer_store::list((int)$cm->instance) as $room) {
        if ($room->id === $delete) {
            $title = format_string($room->title, true, ['context' => $context]);
        }
    }
    if ($title === '') {
        throw new moodle_exception('composernotfound', 'vrroom', $listurl);
    }
    if ($confirm) {
        require_sesskey();
        composer_store::delete($delete, (int)$cm->instance);
        redirect($listurl, get_string('composerdeleted', 'vrroom', $title), null, \core\output\notification::NOTIFY_SUCCESS);
    }
    echo $OUTPUT->header();
    echo $OUTPUT->confirm(
        get_string('composerdeleteconfirm', 'vrroom', $title),
        new moodle_url('/mod/vrroom/compose.php', ['id' => $cm->id, 'delete' => $delete, 'confirm' => 1, 'sesskey' => sesskey()]),
        $listurl
    );
    echo $OUTPUT->footer();
    die();
}

if ($packageid <= 0 && !$new) {
    // The list of the activity's composed rooms.
    $rooms = [];
    foreach (composer_store::list((int)$cm->instance) as $room) {
        $rooms[] = [
            'title' => format_string($room->title, true, ['context' => $context]),
            'openurl' => (new moodle_url('/mod/vrroom/compose.php', ['id' => $cm->id, 'package' => $room->id]))->out(false),
            'deleteurl' => composer_store::in_use($room->id, (int)$cm->instance) ? null
                : (new moodle_url('/mod/vrroom/compose.php', ['id' => $cm->id, 'delete' => $room->id]))->out(false),
        ];
    }
    echo $OUTPUT->header();
    echo $OUTPUT->heading(get_string('composerheading', 'vrroom', $name), 2);
    echo html_writer::tag('p', get_string('composerintro', 'vrroom'));
    if ($rooms) {
        $items = '';
        foreach ($rooms as $room) {
            $items .= html_writer::tag(
                'li',
                html_writer::link($room['openurl'], get_string('composeropen', 'vrroom', $room['title']))
                    . ($room['deleteurl'] ? ' ' . html_writer::link(
                        $room['deleteurl'],
                        get_string('composerdeleteroom', 'vrroom', $room['title']),
                        ['class' => 'btn btn-sm btn-outline-danger ms-2']
                    ) : ' ' . html_writer::span(get_string('composerinuseshort', 'vrroom'), 'text-muted small ms-2')),
                ['class' => 'mb-1']
            );
        }
        echo html_writer::tag('ul', $items, ['class' => 'vrroom-composer-rooms']);
    } else {
        echo html_writer::tag('p', get_string('composernorooms', 'vrroom'), ['class' => 'text-muted']);
    }
    echo html_writer::div(
        $OUTPUT->render(new \core\output\single_button(
            new moodle_url('/mod/vrroom/compose.php', ['id' => $cm->id, 'new' => 1]),
            get_string('composernew', 'vrroom'),
            'get',
            \core\output\single_button::BUTTON_PRIMARY
        )) . ' ' . html_writer::link(
            new moodle_url('/mod/vrroom/edit.php', ['id' => $cm->id]),
            get_string('composertoeditor', 'vrroom'),
            ['class' => 'btn btn-secondary']
        ),
        'd-flex gap-2 align-items-center mt-3'
    );
    echo $OUTPUT->footer();
    die();
}

$composition = null;
if ($packageid > 0) {
    // Only a composed room of this activity opens here.
    $composition = composer_store::composition($packageid, (int)$cm->instance);
    if ($composition === null) {
        throw new moodle_exception('composernotfound', 'vrroom', $listurl);
    }
}

// The budget's figures of a .glb (glb_inspector::inspect() on a copy of it): its triangles, draw calls, nodes, the
// largest side of its pictures and its size, and the first reason the viewer could not show it ('' for none).
$figures = function (stored_file $file): array {
    $path = make_request_directory() . '/model.glb';
    $file->copy_content_to($path);
    $inspected = glb_inspector::inspect($path);
    $stats = $inspected['stats'];
    $texture = 0;
    foreach ($stats['images'] as $image) {
        $texture = max($texture, (int)($image['width'] ?? 0), (int)($image['height'] ?? 0));
    }
    return [
        'triangles' => (int)$stats['triangles'],
        'drawcalls' => (int)$stats['drawcalls'],
        'nodes' => (int)$stats['nodes'],
        'texture' => $texture,
        'bytes' => (int)$file->get_filesize(),
        'problem' => $inspected['errors'] ? (string)$inspected['errors'][0] : '',
    ];
};

// A room made from an uploaded model (stage 3): the activity's own .glb files in its assets area, the only ones a
// composition may name, each with its figures for the budget (advice only, never a refusal). Only these are copied
// to be inspected.
$fs = get_file_storage();
$models = [];
foreach (editor_manager::list_assets($context) as $asset) {
    if ($asset['kind'] !== 'model' || $asset['area'] !== editor_manager::ASSET_AREA || $asset['filepath'] !== '/') {
        continue;
    }
    $file = $fs->get_file($context->id, 'mod_vrroom', editor_manager::ASSET_AREA, $asset['itemid'], '/', $asset['filename']);
    if (!$file || $file->is_directory()) {
        continue;
    }
    $models[] = [
        'itemid' => (int)$asset['itemid'],
        'filename' => (string)$asset['filename'],
        'url' => (string)$asset['url'],
        'stats' => $figures($file),
    ];
}
// A saved model room reopens from its own package's room.glb: the asset it was made from may have been pruned since.
$saved = null;
$decoded = $composition === null ? null : json_decode((string)$composition, true);
if (is_array($decoded) && composer_document::is_model($decoded)) {
    $url = composer_store::model_url($packageid, (int)$cm->instance);
    $row = $DB->get_record('vrroom_packages', ['id' => $packageid, 'vrroomid' => (int)$cm->instance]);
    $file = $row ? package_store::file($row, 'room.glb') : null;
    if ($url !== null && $file) {
        $saved = [
            'itemid' => (int)($decoded['base']['asset']['itemid'] ?? 0),
            'filename' => (string)($decoded['base']['asset']['filename'] ?? ''),
            'url' => $url,
            'stats' => $figures($file),
        ];
    }
}
$modeldata = [
    'models' => $models,
    'saved' => $saved,
    'advice' => package_limits::ADVICE,
];

// The composition and the catalogue are too large for js_call_amd's arguments (it warns past 1 KB): they go to the
// page as data attributes of the composer's root, which composer_app-lazy reads. So do the models.
$config = [
    'cmid' => (int)$cm->id,
    'packageid' => $packageid > 0 ? $packageid : 0,
    'maxbytes' => editor_manager::get_max_bytes(),
    'backurl' => $listurl->out(false),
    'editurl' => (new moodle_url('/mod/vrroom/edit.php', ['id' => $cm->id]))->out(false),
];
$PAGE->requires->js_call_amd('mod_vrroom/composer_app-lazy', 'init', [$config]);

// Copy to the site library (stage 4a): a small POST form to composelibrary.php, for a saved room only and only for those
// who may manage both the activity and the site library.
$librarycopy = null;
if ($packageid > 0 && $composition !== null && composer_library::can_copy($context)) {
    $librarycopy = [
        'action' => (new moodle_url('/mod/vrroom/composelibrary.php'))->out(false),
        'packageid' => $packageid,
        'sesskey' => sesskey(),
    ];
}

echo $OUTPUT->header();
echo $OUTPUT->heading(get_string('composerheading', 'vrroom', $name), 2);
echo $OUTPUT->render_from_template('mod_vrroom/composer_page', [
    'cmid' => (int)$cm->id,
    'backurl' => $listurl->out(false),
    'composition' => (string)$composition,
    'librarycopy' => $librarycopy,
    'catalogue' => json_encode(composer_document::page_catalogue(), JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE),
    'models' => json_encode($modeldata, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE),
]);
echo $OUTPUT->footer();
