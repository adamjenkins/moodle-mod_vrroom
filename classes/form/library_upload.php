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

use mod_vrroom\local\packages\package_limits;

/**
 * Upload a room package (.vrpack) to the site library.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class library_upload extends \moodleform {
    /**
     * The form: one file.
     */
    protected function definition(): void {
        $mform = $this->_form;
        $mform->addElement(
            'filepicker',
            'package',
            get_string('packagefile', 'mod_vrroom'),
            null,
            ['accepted_types' => '*', 'maxbytes' => package_limits::get('zip')]
        );
        $mform->addHelpButton('package', 'packagefile', 'mod_vrroom');
        // No "required" rule: its legend reads oddly on a one-field page; an empty upload is answered in validation().
        \mod_vrroom\local\packages\licences::add_field($mform, 'licence');
        $this->add_action_buttons(false, get_string('libraryadd', 'mod_vrroom'));
    }

    /**
     * A room file must be chosen.
     *
     * @param array $data The form's data.
     * @param array $files Unused.
     * @return array
     */
    public function validation($data, $files): array {
        global $USER;
        $errors = parent::validation($data, $files);
        $draft = (int)($data['package'] ?? 0);
        if ($draft <= 0 || get_file_storage()->is_area_empty(\context_user::instance($USER->id)->id, 'user', 'draft', $draft)) {
            $errors['package'] = get_string('packagemissing', 'mod_vrroom');
        }
        return $errors;
    }
}
