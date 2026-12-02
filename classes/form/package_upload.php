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

namespace mod_vrroom\form;

use mod_vrroom\local\editor\editor_manager;
use mod_vrroom\local\packages\package_form;
use mod_vrroom\local\packages\package_reader;
use mod_vrroom\local\packages\package_store;
use mod_vrroom\local\packages\world_importer;
use mod_vrroom\local\packages\world_reader;

/**
 * "Upload a room file" in the room editor's Surroundings, and "Upload an exhibit file" in its Add > Exhibit: a package
 * (.vrpack) kept as the activity's own copy.
 *
 * The form's validation reads the package and lists every reason a refused one has (a room where an exhibit is wanted,
 * or the other way round, too); on success it returns, for a room, its key and its description for the editor
 * (editor_manager::client_room()), which then makes it the current room's surroundings, and for an exhibit its
 * description (editor_manager::client_exhibit()), which the editor then places. A world package (several rooms,
 * world_reader) uploaded as a room file adds its rooms to the activity (world_importer, add mode) and returns
 * {world: {scenes, warnings, reload}}: the editor must then load the activity again.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class package_upload extends \core_form\dynamic_form {
    /**
     * The form: the activity and one file.
     */
    public function definition() {
        $mform = $this->_form;
        $mform->addElement('hidden', 'cmid');
        $mform->setType('cmid', PARAM_INT);
        $mform->addElement('hidden', 'kind');
        $mform->setType('kind', PARAM_ALPHA);
        $mform->addElement(
            'filepicker',
            'package',
            get_string('packagefile', 'mod_vrroom'),
            null,
            ['accepted_types' => '*', 'maxbytes' => 0]
        );
        $mform->addHelpButton('package', 'packagefile', 'mod_vrroom');
        $mform->addRule('package', null, 'required', null, 'client');
        \mod_vrroom\local\packages\licences::add_field($mform, 'licence');
    }

    /**
     * Check the package: every reason a refused one has.
     *
     * @param array $data The form's data.
     * @param array $files Files (unused).
     * @return array errors
     */
    public function validation($data, $files) {
        $errors = parent::validation($data, $files);
        $zip = $this->draft_file((int)($data['package'] ?? 0));
        if ($zip === null) {
            $errors['package'] = get_string('packagemissing', 'mod_vrroom');
            return $errors;
        }
        if (world_reader::is_world($zip)) {
            // A world (several rooms) is added to the activity's rooms; it is not an exhibit.
            if ($this->kind() !== 'room') {
                $errors['package'] = get_string('packageisworld', 'mod_vrroom');
                return $errors;
            }
            $read = world_reader::read($zip, make_request_directory());
            if (!$read['ok']) {
                $errors['package'] = package_form::describe($read['errors']);
            }
            return $errors;
        }
        $read = package_reader::read($zip, make_request_directory());
        if (!$read['ok']) {
            $errors['package'] = package_form::describe($read['errors']);
        } else if (!empty($read['exhibit']) && $this->kind() === 'room') {
            $errors['package'] = get_string('packageisexhibit', 'mod_vrroom');
        } else if (empty($read['exhibit']) && $this->kind() === 'exhibit') {
            $errors['package'] = get_string('packageisroom', 'mod_vrroom');
        }
        return $errors;
    }

    /**
     * What is uploaded: a room or an exhibit.
     *
     * @return string room or exhibit
     */
    private function kind(): string {
        return $this->optional_param('kind', 'room', PARAM_ALPHA) === 'exhibit' ? 'exhibit' : 'room';
    }

    /**
     * The activity.
     *
     * @return \context
     */
    protected function get_context_for_dynamic_submission(): \context {
        $cm = get_coursemodule_from_id('vrroom', (int)$this->optional_param('cmid', 0, PARAM_INT), 0, false, MUST_EXIST);
        return \context_module::instance($cm->id);
    }

    /**
     * Who may: editing the room, and uploading room files.
     */
    protected function check_access_for_dynamic_submission(): void {
        $context = $this->get_context_for_dynamic_submission();
        require_capability('mod/vrroom:manage', $context);
        require_capability('mod/vrroom:uploadpackage', $context);
    }

    /**
     * The form's defaults.
     */
    public function set_data_for_dynamic_submission(): void {
        $this->set_data(['cmid' => (int)$this->optional_param('cmid', 0, PARAM_INT), 'kind' => $this->kind()]);
    }

    /**
     * The page the form belongs to.
     *
     * @return \moodle_url
     */
    protected function get_page_url_for_dynamic_submission(): \moodle_url {
        return new \moodle_url('/mod/vrroom/edit.php', ['id' => (int)$this->optional_param('cmid', 0, PARAM_INT)]);
    }

    /**
     * Keep the package as the activity's own copy.
     *
     * @return array {key, room: the editor's description of it} for a room; {exhibit: its description} for an exhibit;
     *     {world: {scenes: the new scene ids, warnings: what was left out, reload: the editor's address}} for a world
     */
    public function process_dynamic_submission() {
        global $DB, $USER;
        $context = $this->get_context_for_dynamic_submission();
        $cm = get_coursemodule_from_id('vrroom', $context->instanceid, 0, false, MUST_EXIST);
        $zip = $this->draft_file((int)$this->get_data()->package);
        $licence = (string)($this->get_data()->licence ?? '');
        if ($zip !== null && $this->kind() === 'room' && world_reader::is_world($zip)) {
            // A world: its rooms are added after the activity's, as scenes with their portals and tasks. The editor
            // then loads the activity again (its document is out of date: a save from it would be refused).
            $vrroom = $DB->get_record('vrroom', ['id' => $cm->instance], '*', MUST_EXIST);
            $imported = world_importer::import($zip, $vrroom, $context, (int)$USER->id, false, $licence);
            if (!$imported['ok']) {
                throw new \moodle_exception('packagerefused', 'mod_vrroom', '', package_form::describe($imported['errors']));
            }
            return ['world' => [
                'scenes' => array_values($imported['scenes']),
                'warnings' => array_map(
                    fn($w) => ($w['file'] !== '' ? $w['file'] . ': ' : '') . $w['message'],
                    $imported['warnings']
                ),
                'reload' => (new \moodle_url('/mod/vrroom/edit.php', ['id' => $cm->id]))->out(false),
            ]];
        }
        $result = package_store::upload($zip, (int)$cm->instance, (int)$USER->id, $context, $licence);
        if (!$result['ok']) {
            throw new \moodle_exception('packagerefused', 'mod_vrroom', '', package_form::describe($result['errors']));
        }
        $row = package_store::get($result['id']);
        if ($row->kind === 'exhibit') {
            return ['exhibit' => editor_manager::client_exhibit($row)];
        }
        $key = package_form::key($row);
        return ['key' => $key, 'room' => editor_manager::client_room($key)];
    }

    /**
     * The file in a draft area, copied to a temporary file.
     *
     * @param int $draftitemid The draft area.
     * @return string|null
     */
    private function draft_file(int $draftitemid): ?string {
        global $USER;
        $files = get_file_storage()->get_area_files(
            \context_user::instance($USER->id)->id,
            'user',
            'draft',
            $draftitemid,
            'id DESC',
            false
        );
        $file = reset($files);
        if (!$file) {
            return null;
        }
        $path = make_request_directory() . '/upload.vrpack';
        $file->copy_content_to($path);
        return $path;
    }
}
