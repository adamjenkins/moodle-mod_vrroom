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

use mod_vrroom\local\attempt\attempt_manager;
use mod_vrroom\local\attempt\mechanics;

defined('MOODLE_INTERNAL') || die();

require_once(__DIR__ . '/fixtures/page_output.php');

/**
 * Tests of what the activity's page (view.php) says after a failed attempt.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(attempt_manager::class)]
final class view_after_failure_test extends \advanced_testcase {
    use page_output;

    /**
     * While the activity waits for a teacher the page says so and offers no new attempt, which the server would refuse;
     * where another attempt may start, it is offered.
     */
    public function test_page_after_a_failed_attempt(): void {
        global $DB;
        $this->resetAfterTest();
        $generator = $this->getDataGenerator();
        $course = $generator->create_course(['summary' => '']);
        $module = $generator->create_module('vrroom', ['course' => $course->id]);
        $student = $generator->create_and_enrol($course, 'student');
        $DB->insert_record('vrroom_attempts', (object)['vrroomid' => $module->id, 'userid' => $student->id, 'attempt' => 1,
            'state' => attempt_manager::STATE_FAILED, 'uniqueid' => 987601, 'slotmap' => '{}', 'graphversion' => 1,
            'score' => 0, 'timestart' => time() - 60, 'timefinish' => time(), 'timemodified' => time()]);
        $this->setUser($student);
        $waiting = get_string('errorfailedwaitteacher', 'vrroom');
        $offered = get_string('expectenter', 'vrroom');

        $DB->set_field('vrroom', 'failretry', mechanics::FAILRETRY_TEACHER, ['id' => $module->id]);
        $html = $this->page_output('view.php', ['id' => $module->cmid]);
        $this->assertStringContainsString($waiting, $html);
        $this->assertStringNotContainsString($offered, $html);

        $DB->set_field('vrroom', 'failretry', mechanics::FAILRETRY_NOW, ['id' => $module->id]);
        $html = $this->page_output('view.php', ['id' => $module->cmid]);
        $this->assertStringNotContainsString($waiting, $html);
        $this->assertStringContainsString($offered, $html);
    }
}
