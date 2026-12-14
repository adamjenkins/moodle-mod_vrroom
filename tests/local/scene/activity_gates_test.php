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

namespace mod_vrroom\local\scene;

/**
 * Tests for activity_gates: a house rule that waits on a course activity counts only this course and only the student's
 * own completion.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(activity_gates::class)]
final class activity_gates_test extends \advanced_testcase {
    /**
     * A course with completion on, a room, a tracked page, an untracked page and an enrolled student.
     *
     * @return array [course, room cm_info, tracked page cm_info, untracked page cm_info]
     */
    private function course_with_room(): array {
        $generator = $this->getDataGenerator();
        $course = $generator->create_course(['enablecompletion' => 1, 'summary' => '']);
        $room = $generator->create_module('vrroom', ['course' => $course->id]);
        $tracked = $generator->create_module('page', ['course' => $course->id, 'completion' => COMPLETION_TRACKING_MANUAL]);
        $untracked = $generator->create_module('page', ['course' => $course->id, 'completion' => COMPLETION_TRACKING_NONE]);
        $modinfo = get_fast_modinfo($course);
        return [$course, $modinfo->get_cm($room->cmid), $modinfo->get_cm($tracked->cmid), $modinfo->get_cm($untracked->cmid)];
    }

    /**
     * A room whose one rule waits on some activities.
     *
     * @param int[] $cmids The activities.
     * @return array[] Scene documents.
     */
    private function scenes_waiting_on(array $cmids): array {
        return [['id' => 'scene1', 'houserules' => [['id' => 'hr1', 'zone' => 'z1',
            'until' => array_map(fn($id) => ['activity' => (int)$id], $cmids)]]]];
    }

    public function test_only_this_course_and_only_the_students_own_completion_count(): void {
        global $CFG;
        require_once($CFG->libdir . '/completionlib.php');
        $this->resetAfterTest();
        $CFG->enablecompletion = 1;
        [$course, $room, $tracked] = $this->course_with_room();
        [$othercourse, , $elsewhere] = $this->course_with_room();
        $generator = $this->getDataGenerator();
        $student = $generator->create_and_enrol($course, 'student');
        $classmate = $generator->create_and_enrol($course, 'student');
        $generator->enrol_user($student->id, $othercourse->id, 'student');
        // The student completes the page here and a page in another course.
        (new \completion_info($course))->update_state($tracked, COMPLETION_COMPLETE, $student->id);
        (new \completion_info($othercourse))->update_state($elsewhere, COMPLETION_COMPLETE, $student->id);
        $scenes = $this->scenes_waiting_on([$tracked->id, $elsewhere->id]);
        $this->assertSame(
            [(int)$tracked->id],
            activity_gates::completed($room, $scenes, (int)$student->id),
            'this course only: the page completed in another course does not count'
        );
        $this->assertSame(
            [],
            activity_gates::completed($room, $scenes, (int)$classmate->id),
            'the student\'s own completion only: a classmate who did nothing is not let through'
        );
        $this->assertSame([], activity_gates::completed($room, $this->scenes_waiting_on([999999]), (int)$student->id));
    }

    /**
     * The teacher preview's panel names the activities a rule waits on: this course's own, never another course's.
     *
     * @covers \mod_vrroom\local\scene\activity_gates::names
     */
    public function test_the_preview_names_this_courses_activities_only(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        [, $room, $tracked] = $this->course_with_room();
        [, , $elsewhere] = $this->course_with_room();
        $names = activity_gates::names($room, $this->scenes_waiting_on([$tracked->id, $elsewhere->id, 999999]));
        $this->assertSame(
            [(int)$tracked->id => $tracked->get_formatted_name()],
            $names,
            'another course\'s activity and an id that is none are left out'
        );
        $this->assertSame([], activity_gates::names($room, $this->scenes_waiting_on([])));
    }

    public function test_the_editor_lists_this_courses_tracked_activities(): void {
        global $CFG;
        $this->resetAfterTest();
        $CFG->enablecompletion = 1;
        [, $room, $tracked] = $this->course_with_room();
        $this->assertSame(
            [(int)$tracked->id],
            array_column(activity_gates::choices($room), 'cmid'),
            'tracked activities only, the room itself left out'
        );
    }
}
