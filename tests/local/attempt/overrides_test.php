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

namespace mod_vrroom\local\attempt;

/**
 * Tests of a teacher's user overrides (overrides.php's operations): only the activity's own students, only the
 * teacher's groups in separate groups mode, and each change logged.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(overrides::class)]
final class overrides_test extends \advanced_testcase {
    /**
     * A course with an activity (in a group mode) and an editing teacher.
     *
     * @param int $groupmode NOGROUPS, SEPARATEGROUPS or VISIBLEGROUPS
     * @return \stdClass course, cm, context, teacher
     */
    private function setup_activity(int $groupmode = NOGROUPS): \stdClass {
        $this->resetAfterTest();
        $generator = $this->getDataGenerator();
        $course = $generator->create_course(['summary' => '']);
        $module = $generator->create_module('vrroom', ['course' => $course->id, 'groupmode' => $groupmode]);
        $cm = get_coursemodule_from_id('vrroom', $module->cmid, 0, false, MUST_EXIST);
        return (object)[
            'course' => $course,
            'cm' => $cm,
            'context' => \context_module::instance($cm->id),
            'teacher' => $generator->create_and_enrol($course, 'editingteacher'),
        ];
    }

    /**
     * An id the form never listed is refused: a user enrolled only in another course, a user enrolled nowhere, a
     * teacher (who makes no attempts). Nothing is stored for them.
     */
    public function test_save_refuses_who_is_not_a_student_here(): void {
        global $DB;
        $fx = $this->setup_activity();
        $other = $this->getDataGenerator()->create_course(['summary' => '']);
        $elsewhere = $this->getDataGenerator()->create_and_enrol($other, 'student');
        $nobody = $this->getDataGenerator()->create_user();
        $student = $this->getDataGenerator()->create_and_enrol($fx->course, 'student');
        $this->setUser($fx->teacher);

        $this->assertSame([(int)$student->id], array_keys(overrides::students($fx->cm, $fx->context)));
        foreach ([$elsewhere, $nobody, $fx->teacher] as $user) {
            try {
                overrides::save($fx->cm, $fx->context, (int)$user->id, 0);
                $this->fail('Saved an override for user ' . $user->id);
            } catch (\moodle_exception $e) {
                $this->assertSame('overridenotstudent', $e->errorcode);
            }
        }
        $this->assertSame(0, $DB->count_records('vrroom_overrides'));
        overrides::save($fx->cm, $fx->context, (int)$student->id, 0);
        $this->assertSame(0, (int)overrides::get((int)$fx->cm->instance, (int)$student->id)->timepressure);
    }

    /**
     * "Can do group tasks alone" (stage 4): saved with the time pressure, kept when only the pressure is set again, and
     * handed to the evaluator for the student's attempts (mechanics::evaluator_options()); no for anyone without it.
     */
    public function test_group_tasks_alone(): void {
        global $DB;
        $fx = $this->setup_activity();
        $student = $this->getDataGenerator()->create_and_enrol($fx->course, 'student');
        $other = $this->getDataGenerator()->create_and_enrol($fx->course, 'student');
        $this->setUser($fx->teacher);
        $vrroom = $DB->get_record('vrroom', ['id' => $fx->cm->instance]);

        overrides::save($fx->cm, $fx->context, (int)$student->id, 50, true);
        $this->assertTrue(overrides::effective_groupalone($vrroom, (int)$student->id));
        overrides::set((int)$vrroom->id, (int)$student->id, 0);
        $this->assertTrue(overrides::effective_groupalone($vrroom, (int)$student->id), 'kept');
        $this->assertFalse(overrides::effective_groupalone($vrroom, (int)$other->id));
        $attempt = (object)['userid' => $student->id, 'timestart' => 100, 'timefinish' => 160];
        $this->assertTrue(\mod_vrroom\local\attempt\mechanics::evaluator_options($vrroom, $attempt)['groupalone']);
        overrides::save($fx->cm, $fx->context, (int)$student->id, 50, false);
        $this->assertFalse(\mod_vrroom\local\attempt\mechanics::evaluator_options($vrroom, $attempt)['groupalone']);
    }

    /**
     * Separate groups: a teacher without moodle/site:accessallgroups lists, saves, edits and deletes only their own
     * groups' students' overrides; with the capability, everyone's. Visible groups restrict nothing.
     */
    public function test_separate_groups(): void {
        global $DB;
        $fx = $this->setup_activity(SEPARATEGROUPS);
        $generator = $this->getDataGenerator();
        $mine = $generator->create_group(['courseid' => $fx->course->id]);
        $theirs = $generator->create_group(['courseid' => $fx->course->id]);
        $s1 = $generator->create_and_enrol($fx->course, 'student');
        $s2 = $generator->create_and_enrol($fx->course, 'student');
        $generator->create_group_member(['groupid' => $mine->id, 'userid' => $fx->teacher->id]);
        $generator->create_group_member(['groupid' => $mine->id, 'userid' => $s1->id]);
        $generator->create_group_member(['groupid' => $theirs->id, 'userid' => $s2->id]);
        $vrroomid = (int)$fx->cm->instance;
        overrides::set($vrroomid, (int)$s2->id, 50);
        $roleid = (int)$DB->get_field('role', 'id', ['shortname' => 'editingteacher']);
        assign_capability('moodle/site:accessallgroups', CAP_PROHIBIT, $roleid, $fx->context->id, true);
        $this->setUser($fx->teacher);

        $this->assertTrue(overrides::groups_restricted($fx->cm, $fx->context));
        $this->assertSame([(int)$s1->id], array_keys(overrides::students($fx->cm, $fx->context)));
        $this->assertTrue(overrides::may_manage($fx->cm, $fx->context, (int)$s1->id));
        $this->assertFalse(overrides::may_manage($fx->cm, $fx->context, (int)$s2->id));
        overrides::save($fx->cm, $fx->context, (int)$s1->id, 0);
        foreach (['save', 'remove'] as $operation) {
            try {
                $operation === 'save'
                    ? overrides::save($fx->cm, $fx->context, (int)$s2->id, 0)
                    : overrides::remove($fx->cm, $fx->context, (int)$s2->id);
                $this->fail("{$operation} reached another group's student");
            } catch (\moodle_exception $e) {
                $this->assertContains($e->errorcode, ['overridenotstudent', 'overridenotfound']);
            }
        }
        $this->assertSame(50, (int)overrides::get($vrroomid, (int)$s2->id)->timepressure);

        // With the capability back, every group's students.
        unassign_capability('moodle/site:accessallgroups', $roleid, $fx->context->id);
        accesslib_clear_all_caches_for_unit_testing();
        $this->assertFalse(overrides::groups_restricted($fx->cm, $fx->context));
        $this->assertEqualsCanonicalizing([(int)$s1->id, (int)$s2->id], array_keys(overrides::students($fx->cm, $fx->context)));
        overrides::remove($fx->cm, $fx->context, (int)$s2->id);
        $this->assertNull(overrides::get($vrroomid, (int)$s2->id));

        // Visible groups restrict nothing.
        $DB->set_field('course_modules', 'groupmode', VISIBLEGROUPS, ['id' => $fx->cm->id]);
        $fx->cm->groupmode = VISIBLEGROUPS;
        assign_capability('moodle/site:accessallgroups', CAP_PROHIBIT, $roleid, $fx->context->id, true);
        accesslib_clear_all_caches_for_unit_testing();
        $this->assertFalse(overrides::groups_restricted($fx->cm, $fx->context));
    }

    /**
     * Adding, changing and deleting an override are logged, about the student, with the time pressure after it.
     */
    public function test_events(): void {
        $fx = $this->setup_activity();
        $student = $this->getDataGenerator()->create_and_enrol($fx->course, 'student');
        $this->setUser($fx->teacher);
        $sink = $this->redirectEvents();

        overrides::save($fx->cm, $fx->context, (int)$student->id, 50);
        overrides::save($fx->cm, $fx->context, (int)$student->id, 0);
        $id = (int)overrides::get((int)$fx->cm->instance, (int)$student->id)->id;
        overrides::remove($fx->cm, $fx->context, (int)$student->id);

        $events = array_values(array_filter($sink->get_events(), fn($e) => str_contains(get_class($e), 'user_override')));
        $sink->close();
        $this->assertSame([
            \mod_vrroom\event\user_override_created::class,
            \mod_vrroom\event\user_override_updated::class,
            \mod_vrroom\event\user_override_deleted::class,
        ], array_map('get_class', $events));
        foreach ($events as $event) {
            $this->assertSame($id, (int)$event->objectid);
            $this->assertSame((int)$student->id, (int)$event->relateduserid);
            $this->assertSame((int)$fx->teacher->id, (int)$event->userid);
            $this->assertSame((int)$fx->context->id, (int)$event->contextid);
            $this->assertEquals(new \moodle_url('/mod/vrroom/overrides.php', ['id' => $fx->cm->id]), $event->get_url());
            $this->assertEventContextNotUsed($event);
        }
        $this->assertSame([50, 0, 0], array_map(fn($e) => $e->other['timepressure'], $events));
        $this->assertSame(get_string('eventoverridecreated', 'mod_vrroom'), $events[0]->get_name());
    }

    /**
     * Preflight 2026-12-15 (2a): the row's icons name the student escaped once; the name went through s() and then the
     * icon's template escaped it again ("O&amp;#039;Brien" in the page).
     */
    public function test_action_icons_name_escaped_once(): void {
        $this->resetAfterTest();
        $html = overrides::action_icons(new \moodle_url('/mod/vrroom/overrides.php', ['id' => 1]), 5, "Tia O'Brien & co");
        $once = s(get_string('overrideeditfor', 'mod_vrroom', "Tia O'Brien & co"));
        $this->assertStringContainsString('title="' . $once . '"', $html);
        $this->assertStringNotContainsString('&amp;#039;', $html);
        $this->assertStringNotContainsString('&amp;amp;', $html);
    }

    /**
     * Preflight 2026-12-15 (2a): a failed attempt's reason reaches the attempts table as text, for the template's own
     * escape; format_string() escaped it first, so "&" showed as "&amp;".
     */
    public function test_fail_reason_escaped_once_in_the_attempts_table(): void {
        global $DB;
        $this->resetAfterTest();
        $course = $this->getDataGenerator()->create_course(['summary' => '']);
        $module = $this->getDataGenerator()->create_module('vrroom', ['course' => $course->id]);
        $student = $this->getDataGenerator()->create_and_enrol($course, 'student');
        $DB->insert_record('vrroom_attempts', (object)['vrroomid' => $module->id, 'userid' => $student->id, 'attempt' => 1,
            'state' => 'failed', 'failreason' => 'Out of time & money', 'timestart' => time(), 'timemodified' => time()]);
        $vrroom = $DB->get_record('vrroom', ['id' => $module->id]);
        $context = \context_module::instance($module->cmid);
        $summary = \mod_vrroom\output\attempts_summary::for_user($vrroom, $context, (int)$student->id);
        $this->assertSame(get_string('state_failedreason', 'vrroom', 'Out of time & money'), $summary['attempts'][0]['state']);
    }
}
