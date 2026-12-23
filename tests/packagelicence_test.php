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

namespace mod_vrroom;

defined('MOODLE_INTERNAL') || die();

require_once(__DIR__ . '/fixtures/page_output.php');

/**
 * Tests of who may change the licence of an activity's room package (packagelicence.php).
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(\mod_vrroom\form\package_licence::class)]
final class packagelicence_test extends \advanced_testcase {
    use page_output;

    /**
     * The page asks for the right to edit the activity's rooms as well as to upload packages, as the pages that link to it.
     */
    public function test_needs_manage_as_well_as_upload(): void {
        global $DB;
        $this->resetAfterTest();
        $generator = $this->getDataGenerator();
        $course = $generator->create_course(['summary' => '']);
        $module = $generator->create_module('vrroom', ['course' => $course->id]);
        $id = $DB->insert_record('vrroom_packages', (object)['vrroomid' => $module->id, 'packageid' => 'test-room',
            'version' => '1.0.0', 'kind' => 'room', 'title' => 'Waiting room', 'sha256' => str_repeat('a', 64),
            'manifest' => '{}', 'userid' => 2, 'timecreated' => time()]);
        $teacher = $generator->create_and_enrol($course, 'editingteacher');
        $this->setUser($teacher);
        $this->assertStringContainsString('Waiting room', $this->page_output('packagelicence.php', ['id' => $id]));

        $context = \context_module::instance($module->cmid);
        $role = $DB->get_field('role', 'id', ['shortname' => 'editingteacher'], MUST_EXIST);
        assign_capability('mod/vrroom:manage', CAP_PROHIBIT, $role, $context->id);
        $this->assertTrue(has_capability('mod/vrroom:uploadpackage', $context));
        $this->expectException(\required_capability_exception::class);
        $this->page_output('packagelicence.php', ['id' => $id]);
    }
}
