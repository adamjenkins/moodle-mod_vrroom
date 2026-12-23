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
 * Change the site licence a stored room package is held under: one in the site library (Site administration > Plugins >
 * VR room > Room library) or one uploaded to an activity (its settings list its packages). Re-uploading was the only way.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

require_once(__DIR__ . '/../../config.php');
require_once($CFG->libdir . '/adminlib.php');

use mod_vrroom\local\packages\package_store;

$id = required_param('id', PARAM_INT);
$row = package_store::get($id);
if (!$row) {
    throw new moodle_exception('invalidrecord', 'error', '', 'vrroom_packages');
}

if ((int)$row->vrroomid === 0) {
    // A library package: for those who manage the library.
    admin_externalpage_setup('mod_vrroom_library', '', null, new moodle_url('/mod/vrroom/packagelicence.php', ['id' => $id]));
    require_capability('mod/vrroom:managelibrary', context_system::instance());
    $back = new moodle_url('/mod/vrroom/library.php');
} else {
    // An activity's package: for those who edit its rooms and may upload packages to it.
    $cm = get_coursemodule_from_instance('vrroom', (int)$row->vrroomid, 0, false, MUST_EXIST);
    require_login($cm->course, false, $cm);
    $context = context_module::instance($cm->id);
    require_capability('mod/vrroom:manage', $context);
    require_capability('mod/vrroom:uploadpackage', $context);
    $PAGE->set_url(new moodle_url('/mod/vrroom/packagelicence.php', ['id' => $id]));
    $PAGE->set_title(get_string('packagelicencechange', 'mod_vrroom'));
    $PAGE->set_heading(format_string($PAGE->course->fullname));
    $back = new moodle_url('/course/modedit.php', ['update' => $cm->id]);
}

$form = new \mod_vrroom\form\package_licence($PAGE->url, ['title' => format_string($row->title)]);
if ($form->is_cancelled()) {
    redirect($back);
}
if ($data = $form->get_data()) {
    package_store::set_licence($id, (string)$data->licence);
    redirect(
        $back,
        get_string('packagelicencechanged', 'mod_vrroom', (object)['title' => format_string($row->title),
            'licence' => s(package_store::licence_label(package_store::get($id)))]),
        null,
        \core\output\notification::NOTIFY_SUCCESS
    );
}
$form->set_data(['id' => $id, 'licence' => package_store::site_licence($row)]);

echo $OUTPUT->header();
echo $OUTPUT->heading(get_string('packagelicencechange', 'mod_vrroom'));
$stated = package_store::licence($row);
echo html_writer::tag('p', get_string(
    'packagelicencechange_desc',
    'mod_vrroom',
    $stated === '' ? get_string('packagelicencenone', 'mod_vrroom') : s($stated)
), ['class' => 'text-body-secondary']);
$form->display();
echo $OUTPUT->footer();
