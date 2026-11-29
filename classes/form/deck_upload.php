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

use mod_vrroom\local\decks\deck_manager;

/**
 * Upload a slide deck for one of a room's screens (the room editor's picture slot list, a screen slot).
 *
 * Shown by core_form/modalform from mod_vrroom/editor_slots. Takes one document (PDF, or a PowerPoint or
 * OpenDocument presentation when the site has a document converter) or one or more pictures (a page each);
 * deck_manager::store() keeps it and queues its rendering, so the dialogue closes at once.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class deck_upload extends \core_form\dynamic_form {
    /**
     * The form fields.
     */
    public function definition() {
        $mform = $this->_form;
        $mform->addElement('hidden', 'cmid');
        $mform->setType('cmid', PARAM_INT);
        $mform->addElement('hidden', 'screen');
        $mform->setType('screen', PARAM_ALPHANUMEXT);
        $converter = new \core_files\converter();
        $key = $converter->can_convert_format_to('pptx', 'pdf') ? 'deckuploadhelp' : 'deckuploadhelppdf';
        $mform->addElement('static', 'deckhelp', '', get_string($key, 'mod_vrroom', deck_manager::max_pages()));
        $mform->addElement('filemanager', 'deckfiles', get_string('deckfiles', 'mod_vrroom'), null, self::file_options());
        $mform->addRule('deckfiles', null, 'required', null, 'client');
    }

    /**
     * One document, or pictures only.
     *
     * @param array $data
     * @param array $files
     * @return array
     */
    public function validation($data, $files) {
        global $CFG;
        require_once($CFG->libdir . '/filelib.php');
        $errors = parent::validation($data, $files);
        $draft = file_get_drafarea_files((int)($data['deckfiles'] ?? 0));
        $names = array_map(fn($f) => strtolower((string)$f->filename), $draft->list ?? []);
        $documents = array_filter($names, fn($n) => in_array(pathinfo($n, PATHINFO_EXTENSION), deck_manager::DOCUMENT_TYPES, true));
        if (!$names) {
            $errors['deckfiles'] = get_string('required');
        } else if ($documents && count($names) > 1) {
            $errors['deckfiles'] = get_string('deckonedocument', 'mod_vrroom');
        } else if (count($names) > deck_manager::max_pages()) {
            $errors['deckfiles'] = get_string('decktoomanypages', 'mod_vrroom');
        } else if (array_sum(array_map(fn($f) => (int)($f->size ?? 0), $draft->list)) > deck_manager::max_bytes()) {
            $errors['deckfiles'] = get_string('decktoolarge', 'mod_vrroom', display_size(deck_manager::max_bytes()));
        }
        if (!deck_manager::is_screen_name((string)($data['screen'] ?? ''))) {
            $errors['deckfiles'] = get_string('deckbadupload', 'mod_vrroom');
        }
        return $errors;
    }

    /**
     * The module context of the activity named by cmid.
     *
     * @return \context
     */
    protected function get_context_for_dynamic_submission(): \context {
        $cmid = (int)$this->optional_param('cmid', 0, PARAM_INT);
        // The id comes from the browser: it must be a VR room course module.
        $cm = get_coursemodule_from_id('vrroom', $cmid, 0, false, MUST_EXIST);
        return \context_module::instance($cm->id);
    }

    /**
     * Only teachers who manage the activity may upload.
     */
    protected function check_access_for_dynamic_submission(): void {
        require_capability('mod/vrroom:manage', $this->get_context_for_dynamic_submission());
    }

    /**
     * Fill the hidden fields.
     */
    public function set_data_for_dynamic_submission(): void {
        $this->set_data([
            'cmid' => (int)$this->optional_param('cmid', 0, PARAM_INT),
            'screen' => (string)$this->optional_param('screen', '', PARAM_ALPHANUMEXT),
        ]);
    }

    /**
     * The room editor of the activity.
     *
     * @return \moodle_url
     */
    protected function get_page_url_for_dynamic_submission(): \moodle_url {
        return new \moodle_url('/mod/vrroom/edit.php', ['id' => (int)$this->optional_param('cmid', 0, PARAM_INT)]);
    }

    /**
     * Keep the deck and queue its rendering.
     *
     * @return array the deck as deck_manager::describe() gives it
     */
    public function process_dynamic_submission() {
        global $CFG, $DB, $USER;
        require_once($CFG->libdir . '/filelib.php');
        $data = $this->get_data();
        $context = $this->get_context_for_dynamic_submission();
        $cm = get_coursemodule_from_id('vrroom', $context->instanceid, 0, false, MUST_EXIST);
        $vrroom = $DB->get_record('vrroom', ['id' => $cm->instance], '*', MUST_EXIST);
        $usercontext = \context_user::instance($USER->id);
        $files = get_file_storage()->get_area_files($usercontext->id, 'user', 'draft', (int)$data->deckfiles, 'filename', false);
        foreach ($files as $file) {
            $extension = strtolower(pathinfo($file->get_filename(), PATHINFO_EXTENSION));
            if (!in_array($extension, array_merge(deck_manager::DOCUMENT_TYPES, deck_manager::PICTURE_TYPES), true)) {
                throw new \moodle_exception('deckbadupload', 'mod_vrroom');
            }
        }
        $deck = deck_manager::store($vrroom, $context, (string)$data->screen, array_values($files), (int)$USER->id);
        return deck_manager::describe($deck, $context);
    }

    /**
     * File manager options: documents and pictures, up to the deck limits.
     *
     * @return array
     */
    private static function file_options(): array {
        $types = [];
        foreach (array_merge(deck_manager::DOCUMENT_TYPES, deck_manager::PICTURE_TYPES) as $extension) {
            $types[] = '.' . $extension;
        }
        return [
            'subdirs' => 0,
            'maxfiles' => deck_manager::max_pages(),
            'maxbytes' => deck_manager::max_bytes(),
            'accepted_types' => $types,
        ];
    }
}
