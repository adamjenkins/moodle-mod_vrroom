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
use mod_vrroom\local\packages\package_limits;
use mod_vrroom\local\packages\package_reader;
use mod_vrroom\local\packages\package_store;

/**
 * "Upload a room file" in the room editor's Surroundings: a room package (.vrpack) kept as the activity's own copy.
 *
 * The form's validation reads the package and lists every reason a refused one has; on success it returns the room's
 * key and its description for the editor (editor_manager::client_room()), which then puts the room in the room list
 * and makes it the current room's surroundings (one undoable step, saved with the room).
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
        $mform->addElement(
            'filepicker',
            'package',
            get_string('packagefile', 'mod_vrroom'),
            null,
            ['accepted_types' => '*', 'maxbytes' => package_limits::get('zip')]
        );
        $mform->addHelpButton('package', 'packagefile', 'mod_vrroom');
        $mform->addRule('package', null, 'required', null, 'client');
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
        $read = package_reader::read($zip, make_request_directory());
        if (!$read['ok']) {
            $errors['package'] = package_form::describe($read['errors']);
        }
        return $errors;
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
        $this->set_data(['cmid' => (int)$this->optional_param('cmid', 0, PARAM_INT)]);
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
     * @return array {key, room: the editor's description of it}
     */
    public function process_dynamic_submission() {
        global $USER;
        $context = $this->get_context_for_dynamic_submission();
        $cm = get_coursemodule_from_id('vrroom', $context->instanceid, 0, false, MUST_EXIST);
        $zip = $this->draft_file((int)$this->get_data()->package);
        $result = package_store::upload($zip, (int)$cm->instance, (int)$USER->id, $context);
        if (!$result['ok']) {
            throw new \moodle_exception('packagerefused', 'mod_vrroom', '', package_form::describe($result['errors']));
        }
        $key = package_form::key(package_store::get($result['id']));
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
