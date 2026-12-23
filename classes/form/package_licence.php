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

defined('MOODLE_INTERNAL') || die();

require_once($CFG->libdir . '/formslib.php');

use mod_vrroom\local\packages\licences;

/**
 * Change the site licence a stored room package is held under.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class package_licence extends \moodleform {
    /**
     * The form: the licence choice, and the package it is for.
     */
    protected function definition(): void {
        $mform = $this->_form;
        $mform->addElement('hidden', 'id');
        $mform->setType('id', PARAM_INT);
        $title = format_string($this->_customdata['title']);
        $mform->addElement('static', 'packagename', get_string('librarytitle', 'mod_vrroom'), $title);
        licences::add_field($mform, 'licence');
        $this->add_action_buttons(true, get_string('packagelicencesave', 'mod_vrroom'));
    }

    /**
     * The choice must be one of the site's licences, or "as the package states".
     *
     * @param array $data The form's data.
     * @param array $files Unused.
     * @return array
     */
    public function validation($data, $files): array {
        $errors = parent::validation($data, $files);
        if (!array_key_exists((string)($data['licence'] ?? ''), licences::choices())) {
            $errors['licence'] = get_string('invaliddata', 'error');
        }
        return $errors;
    }
}
