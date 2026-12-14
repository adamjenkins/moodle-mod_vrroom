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

namespace mod_vrroom\form;

defined('MOODLE_INTERNAL') || die();

require_once($CFG->libdir . '/formslib.php');

use mod_vrroom\local\attempt\mechanics;

/**
 * One student's settings in place of the activity's (a user override, as a quiz's): who, and their time pressure.
 *
 * Custom data: 'students' (user id => name, the activity's students), 'userid' (editing one: the student is fixed).
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class user_override extends \moodleform {
    /**
     * The form.
     *
     * @return void
     */
    protected function definition(): void {
        $mform = $this->_form;
        $students = $this->_customdata['students'] ?? [];
        $userid = (int)($this->_customdata['userid'] ?? 0);

        $mform->addElement('hidden', 'id');
        $mform->setType('id', PARAM_INT);
        if ($userid) {
            $mform->addElement('hidden', 'userid', $userid);
            $mform->setType('userid', PARAM_INT);
            $mform->addElement('static', 'student', get_string('overrideuser', 'mod_vrroom'), s($students[$userid] ?? ''));
        } else {
            $options = ['' => get_string('choosedots')];
            foreach ($students as $id => $name) {
                $options[$id] = s($name);
            }
            $mform->addElement('autocomplete', 'userid', get_string('overrideuser', 'mod_vrroom'), $options);
            $mform->setType('userid', PARAM_INT);
            $mform->addRule('userid', get_string('required'), 'required', null, 'client');
        }
        $mform->addElement(
            'select',
            'timepressure',
            get_string('timepressure', 'mod_vrroom'),
            mechanics::timepressure_options()
        );
        $mform->addHelpButton('timepressure', 'overridetimepressure', 'mod_vrroom');
        $mform->addElement(
            'advcheckbox',
            'groupalone',
            get_string('overridegroupalone', 'mod_vrroom'),
            get_string('overridegroupalone_label', 'mod_vrroom')
        );
        $mform->addHelpButton('groupalone', 'overridegroupalone', 'mod_vrroom');
        $this->add_action_buttons(true, get_string('save'));
    }

    /**
     * The student must be one of the activity's.
     *
     * @param array $data The submitted data.
     * @param array $files The files.
     * @return array errors
     */
    public function validation($data, $files): array {
        $errors = parent::validation($data, $files);
        if (!isset(($this->_customdata['students'] ?? [])[(int)($data['userid'] ?? 0)])) {
            $errors['userid'] = get_string('overridenotstudent', 'mod_vrroom');
        }
        return $errors;
    }
}
