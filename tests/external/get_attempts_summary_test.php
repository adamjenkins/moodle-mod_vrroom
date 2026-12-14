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

namespace mod_vrroom\external;

use core_external\external_api;
use mod_vrroom\output\attempts_summary;

/**
 * Tests of mod_vrroom_get_attempts_summary: the attempts table the room draws again when an attempt ends in place.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(get_attempts_summary::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(attempts_summary::class)]
final class get_attempts_summary_test extends \advanced_testcase {
    /**
     * An activity with one station, graded out of 10, and its course.
     *
     * @return array [course, module]
     */
    private function make_activity(): array {
        $generator = $this->getDataGenerator();
        $course = $generator->create_course(['summary' => '']);
        $module = $generator->create_module('vrroom', [
            'course' => $course->id,
            'grade' => 10,
            'stations' => [
                ['title' => 'Vase', 'text' => '<p>Vase</p>', 'questionbankentryid' => 0, 'required' => 1, 'points' => 1,
                    'mediatype' => 'none'],
            ],
        ]);
        return [$course, $module];
    }

    /**
     * Lists the caller's own attempts, the new one included, and never another student's.
     *
     * @return void
     */
    public function test_own_attempts_only(): void {
        $this->resetAfterTest();
        [$course, $module] = $this->make_activity();
        $generator = $this->getDataGenerator();
        $student = $generator->create_and_enrol($course, 'student');
        $other = $generator->create_and_enrol($course, 'student');

        $this->setUser($other);
        start_attempt::execute((int)$module->cmid);
        finish_attempt::execute((int)start_attempt::execute((int)$module->cmid)['attemptid']);

        $this->setUser($student);
        $summary = external_api::clean_returnvalue(
            get_attempts_summary::execute_returns(),
            get_attempts_summary::execute((int)$module->cmid)
        );
        $this->assertFalse($summary['hasattempts']);
        $this->assertSame([], $summary['attempts']);
        $this->assertSame('', $summary['finalgrade']);

        // The attempt started and finished in the room is listed at once, with the final grade.
        $attemptid = (int)start_attempt::execute((int)$module->cmid)['attemptid'];
        finish_attempt::execute($attemptid);
        $summary = external_api::clean_returnvalue(
            get_attempts_summary::execute_returns(),
            get_attempts_summary::execute((int)$module->cmid)
        );
        $this->assertTrue($summary['hasattempts']);
        $this->assertSame([1], array_column($summary['attempts'], 'attempt'));
        $this->assertSame(get_string('state_finished', 'vrroom'), $summary['attempts'][0]['state']);
        $this->assertNotSame('-', $summary['attempts'][0]['timefinish']);
        $this->assertNotSame('', $summary['finalgrade']);
    }

    /**
     * Another course's activity, where the caller is not enrolled, is refused.
     *
     * @return void
     */
    public function test_other_course_refused(): void {
        $this->resetAfterTest();
        [$course] = $this->make_activity();
        [, $elsewhere] = $this->make_activity();
        $student = $this->getDataGenerator()->create_and_enrol($course, 'student');
        $this->setUser($student);
        $this->expectException(\require_login_exception::class);
        get_attempts_summary::execute((int)$elsewhere->cmid);
    }
}
