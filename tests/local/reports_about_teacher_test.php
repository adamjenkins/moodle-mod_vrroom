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

namespace mod_vrroom\local;

/**
 * Tests of a report about a teacher: it is for the others, and somebody is always told.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(reports::class)]
final class reports_about_teacher_test extends \advanced_testcase {
    /**
     * An activity with one non-editing teacher and one student.
     *
     * @return \stdClass
     */
    private function setup_activity(): \stdClass {
        global $DB;
        $this->resetAfterTest();
        $gen = $this->getDataGenerator();
        $course = $gen->create_course(['summary' => '']);
        $module = $gen->create_module('vrroom', ['course' => $course->id]);
        return (object)[
            'course' => $course,
            'vrroom' => $DB->get_record('vrroom', ['id' => $module->id], '*', MUST_EXIST),
            'cm' => get_coursemodule_from_instance('vrroom', $module->id, 0, false, MUST_EXIST),
            'context' => \context_module::instance($module->cmid),
            'teacher' => $gen->create_and_enrol($course, 'teacher'),
            'student' => $gen->create_and_enrol($course, 'student'),
        ];
    }

    /**
     * The student reports someone.
     *
     * @param \stdClass $fx the activity (setup_activity())
     * @param int $reportedid who is reported
     * @return array the report's id, and the ids of the users told
     */
    private function report(\stdClass $fx, int $reportedid): array {
        $sink = $this->redirectMessages();
        $id = reports::create($fx->vrroom, $fx->cm, $fx->context, (int)$fx->student->id, $reportedid, 'Unfair');
        $told = array_map(fn($message) => (int)$message->useridto, $sink->get_messages());
        $sink->close();
        return [$id, $told];
    }

    /**
     * A reported teacher neither reads nor closes the report about them; another teacher does both.
     */
    public function test_not_for_the_person_reported(): void {
        global $DB;
        $fx = $this->setup_activity();
        $other = $this->getDataGenerator()->create_and_enrol($fx->course, 'teacher');
        [$id] = $this->report($fx, (int)$fx->teacher->id);

        $this->setUser($fx->teacher);
        $this->assertSame([], reports::get_all((int)$fx->vrroom->id));
        $refused = '';
        try {
            reports::set_handled((int)$fx->vrroom->id, $id, true);
        } catch (\moodle_exception $e) {
            $refused = $e->errorcode;
        }
        $this->assertSame('reportnotyours', $refused);
        $this->assertSame(0, (int)$DB->get_field('vrroom_reports', 'handled', ['id' => $id]));

        $this->setUser($other);
        $this->assertCount(1, reports::get_all((int)$fx->vrroom->id));
        reports::set_handled((int)$fx->vrroom->id, $id, true);
        $this->assertSame(1, (int)$DB->get_field('vrroom_reports', 'handled', ['id' => $id]));
    }

    /**
     * The only teacher is reported and the course has no manager: the site administrators are told, and can read it.
     */
    public function test_only_teacher_reported_goes_to_administrators(): void {
        $fx = $this->setup_activity();
        [, $told] = $this->report($fx, (int)$fx->teacher->id);
        $this->assertSame(array_map('intval', array_column(array_values(get_admins()), 'id')), $told);
        $this->setAdminUser();
        $this->assertCount(1, reports::get_all((int)$fx->vrroom->id));
    }

    /**
     * The only teacher is reported and the course's category has a manager: the manager is told, the administrators
     * are not; a report about somebody else stays with the teacher.
     */
    public function test_only_teacher_reported_goes_to_manager(): void {
        global $DB;
        $fx = $this->setup_activity();
        $manager = $this->getDataGenerator()->create_user();
        $roleid = (int)$DB->get_field('role', 'id', ['shortname' => 'manager'], MUST_EXIST);
        role_assign($roleid, $manager->id, \context_coursecat::instance($fx->course->category));
        [, $told] = $this->report($fx, (int)$fx->teacher->id);
        $this->assertSame([(int)$manager->id], $told);

        $classmate = $this->getDataGenerator()->create_and_enrol($fx->course, 'student');
        [, $told] = $this->report($fx, (int)$classmate->id);
        $this->assertSame([(int)$fx->teacher->id], $told);
    }

    /**
     * Nobody but the person reported could read the report: it is refused, not kept unseen as if it had been sent.
     */
    public function test_nobody_to_tell_is_said(): void {
        global $DB;
        $fx = $this->setup_activity();
        $DB->delete_records('user_enrolments', ['userid' => $fx->teacher->id]);
        role_unassign_all(['userid' => $fx->teacher->id]);
        $admins = get_admins();
        $this->assertCount(1, $admins);
        $refused = '';
        try {
            $this->report($fx, (int)reset($admins)->id);
        } catch (\moodle_exception $e) {
            $refused = $e->errorcode;
        }
        $this->assertSame('reportnobody', $refused);
        $this->assertSame(0, $DB->count_records('vrroom_reports'));
    }
}
