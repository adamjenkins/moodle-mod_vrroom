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
 * Tests that reports about people keep to the activity's groups: who is told, who reads them, who closes them.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(reports::class)]
final class reports_groups_test extends \advanced_testcase {
    /**
     * An activity with groups A and B, a non-editing teacher and students in each, and an editing teacher in none.
     *
     * @param int $groupmode the activity's group mode
     * @return \stdClass
     */
    private function setup_activity(int $groupmode): \stdClass {
        global $DB;
        $this->resetAfterTest();
        $gen = $this->getDataGenerator();
        $course = $gen->create_course(['summary' => '']);
        $module = $gen->create_module('vrroom', ['course' => $course->id, 'groupmode' => $groupmode]);
        $fx = (object)[
            'vrroom' => $DB->get_record('vrroom', ['id' => $module->id], '*', MUST_EXIST),
            'cm' => get_coursemodule_from_instance('vrroom', $module->id, 0, false, MUST_EXIST),
            'context' => \context_module::instance($module->cmid),
            'editing' => $gen->create_and_enrol($course, 'editingteacher'),
            'nogroup' => $gen->create_and_enrol($course, 'student'),
        ];
        foreach (['a', 'b'] as $name) {
            $group = $gen->create_group(['courseid' => $course->id]);
            foreach (['teacher' => 'teacher', 'one' => 'student', 'two' => 'student'] as $who => $role) {
                $user = $gen->create_and_enrol($course, $role);
                $gen->create_group_member(['groupid' => $group->id, 'userid' => $user->id]);
                $fx->{$who . $name} = $user;
            }
        }
        return $fx;
    }

    /**
     * Make a report.
     *
     * @param \stdClass $fx the activity (setup_activity())
     * @param \stdClass $reporter who reports
     * @param \stdClass $reported who is reported
     * @return array the report's id, and the ids of the users told, in order
     */
    private function report(\stdClass $fx, \stdClass $reporter, \stdClass $reported): array {
        $sink = $this->redirectMessages();
        $id = reports::create($fx->vrroom, $fx->cm, $fx->context, (int)$reporter->id, (int)$reported->id, 'Kept pushing');
        $told = array_map(fn($message) => (int)$message->useridto, $sink->get_messages());
        $sink->close();
        sort($told);
        return [$id, $told];
    }

    /**
     * The ids of some users, in order.
     *
     * @param \stdClass ...$users
     * @return int[]
     */
    private static function ids(\stdClass ...$users): array {
        $ids = array_map(fn($user) => (int)$user->id, $users);
        sort($ids);
        return $ids;
    }

    /**
     * Separate groups: a report is sent to the teachers of the two people's group and to those who access all groups.
     */
    public function test_separate_groups_notification(): void {
        $fx = $this->setup_activity(SEPARATEGROUPS);
        [, $told] = $this->report($fx, $fx->oneb, $fx->twob);
        $this->assertSame(self::ids($fx->editing, $fx->teacherb), $told);
    }

    /**
     * Separate groups: a report by someone with access to all groups, or by someone in no group, does not make the
     * other person visible to teachers of other groups.
     */
    public function test_separate_groups_both_people_count(): void {
        $fx = $this->setup_activity(SEPARATEGROUPS);
        [, $told] = $this->report($fx, $fx->editing, $fx->oneb);
        $this->assertSame(self::ids($fx->editing, $fx->teacherb), $told, 'by a teacher of all groups');
        [, $told] = $this->report($fx, $fx->nogroup, $fx->oneb);
        $this->assertSame(self::ids($fx->editing), $told, 'by someone in no group');
    }

    /**
     * Separate groups: the list holds the reports of the reader's own groups only, or all with access to all groups.
     */
    public function test_separate_groups_list(): void {
        $fx = $this->setup_activity(SEPARATEGROUPS);
        [$ida] = $this->report($fx, $fx->onea, $fx->twoa);
        [$idb] = $this->report($fx, $fx->oneb, $fx->twob);
        $listed = function (\stdClass $user) use ($fx): array {
            $this->setUser($user);
            return array_map(fn($row) => (int)$row->id, reports::get_all((int)$fx->vrroom->id));
        };
        $this->assertSame([$ida], $listed($fx->teachera));
        $this->assertSame([$idb], $listed($fx->teacherb));
        $this->assertSame([$idb, $ida], $listed($fx->editing));
    }

    /**
     * Separate groups: a report of another group cannot be closed; one of the teacher's own group can.
     */
    public function test_separate_groups_closing(): void {
        global $DB;
        $fx = $this->setup_activity(SEPARATEGROUPS);
        [$id] = $this->report($fx, $fx->oneb, $fx->twob);
        $this->setUser($fx->teachera);
        $refused = '';
        try {
            reports::set_handled((int)$fx->vrroom->id, $id, true);
        } catch (\moodle_exception $e) {
            $refused = $e->errorcode;
        }
        $this->assertSame(0, (int)$DB->get_field('vrroom_reports', 'handled', ['id' => $id]));
        $this->assertSame('reportnotyours', $refused);

        $this->setUser($fx->teacherb);
        reports::set_handled((int)$fx->vrroom->id, $id, true);
        $this->assertSame(1, (int)$DB->get_field('vrroom_reports', 'handled', ['id' => $id]));
    }

    /**
     * Visible groups and no groups: every teacher of the activity is told of, reads and closes every report.
     */
    public function test_visible_groups_and_no_groups(): void {
        global $DB;
        foreach ([VISIBLEGROUPS, NOGROUPS] as $groupmode) {
            $fx = $this->setup_activity($groupmode);
            [$id, $told] = $this->report($fx, $fx->oneb, $fx->twob);
            $this->assertSame(self::ids($fx->editing, $fx->teachera, $fx->teacherb), $told, "group mode {$groupmode}");
            $this->setUser($fx->teachera);
            $this->assertCount(1, reports::get_all((int)$fx->vrroom->id));
            reports::set_handled((int)$fx->vrroom->id, $id, true);
            $this->assertSame(1, (int)$DB->get_field('vrroom_reports', 'handled', ['id' => $id]));
        }
    }
}
