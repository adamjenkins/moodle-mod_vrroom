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
 * Tests for Report to the teacher (the person menu of a live room).
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(reports::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(\mod_vrroom\external\report_person::class)]
final class reports_test extends \advanced_testcase {
    /**
     * A report is stored and sent to every moderator of the activity but the person reported; the reason is plain
     * text; a teacher marks it handled; nobody reports themselves; ten an hour at most; a reset deletes them.
     */
    public function test_create_notify_limits_and_reset(): void {
        global $DB;
        $this->resetAfterTest();
        $gen = $this->getDataGenerator();
        $course = $gen->create_course(['summary' => '']);
        $record = $gen->create_module('vrroom', ['course' => $course->id]);
        $vrroom = $DB->get_record('vrroom', ['id' => $record->id], '*', MUST_EXIST);
        $cm = get_coursemodule_from_instance('vrroom', $vrroom->id);
        $context = \context_module::instance($cm->id);
        $teacher = $gen->create_and_enrol($course, 'editingteacher');
        $assistant = $gen->create_and_enrol($course, 'teacher');
        $student = $gen->create_and_enrol($course, 'student');
        $other = $gen->create_and_enrol($course, 'student');

        $sink = $this->redirectMessages();
        $id = reports::create($vrroom, $cm, $context, (int)$student->id, (int)$assistant->id, '<b>Rude</b> words');
        $messages = $sink->get_messages();
        $sink->close();
        $this->assertSame(
            [(int)$teacher->id],
            array_map(fn($m) => (int)$m->useridto, $messages),
            'every moderator but the person reported'
        );
        $this->assertSame('mod_vrroom', $messages[0]->component);
        $this->assertSame('report', $messages[0]->eventtype);
        $this->assertStringContainsString(fullname($assistant), $messages[0]->subject);
        $this->assertStringContainsString('/mod/vrroom/personreports.php?id=' . $cm->id, $messages[0]->contexturl);

        $row = $DB->get_record('vrroom_reports', ['id' => $id], '*', MUST_EXIST);
        $this->assertSame('Rude words', $row->reason);
        $this->assertSame(0, (int)$row->handled);
        reports::set_handled((int)$vrroom->id, $id, true);
        $this->assertSame(1, (int)reports::get_all((int)$vrroom->id)[0]->handled);

        try {
            reports::create($vrroom, $cm, $context, (int)$student->id, (int)$student->id, '');
            $this->fail('Reported oneself.');
        } catch (\moodle_exception $e) {
            $this->assertSame('reportself', $e->errorcode);
        }
        $this->redirectMessages();
        for ($i = 1; $i < reports::MAX_PER_HOUR; $i++) {
            reports::create($vrroom, $cm, $context, (int)$student->id, (int)$other->id, '');
        }
        try {
            reports::create($vrroom, $cm, $context, (int)$student->id, (int)$other->id, '');
            $this->fail('An eleventh report in the hour was taken.');
        } catch (\moodle_exception $e) {
            $this->assertSame('reporttoomany', $e->errorcode);
        }
        $this->assertSame(reports::MAX_PER_HOUR, count(reports::get_all((int)$vrroom->id)));

        reset::reset_userdata((object)['courseid' => $course->id, 'reset_vrroom_attempts' => 1]);
        $this->assertSame(0, $DB->count_records('vrroom_reports'));
    }

    /**
     * The web service takes a peer id of the live room (never a user id) and reports the person behind it; an unknown
     * peer id is refused.
     */
    public function test_report_person_service(): void {
        global $DB;
        $this->resetAfterTest();
        $gen = $this->getDataGenerator();
        $course = $gen->create_course(['summary' => '']);
        $record = $gen->create_module('vrroom', ['course' => $course->id]);
        $DB->update_record('vrroom', (object)['id' => $record->id, 'livemode' => 1, 'livemaxusers' => 6, 'liverooms' => 1]);
        $vrroom = $DB->get_record('vrroom', ['id' => $record->id], '*', MUST_EXIST);
        $cm = get_fast_modinfo($course->id)->get_cm($record->cmid);
        $context = \context_module::instance($cm->id);
        $gen->create_and_enrol($course, 'editingteacher');
        $reporter = $gen->create_and_enrol($course, 'student');
        $reported = $gen->create_and_enrol($course, 'student');
        /** @var \mod_vrroom_generator $vrroomgen */
        $vrroomgen = $gen->get_plugin_generator('mod_vrroom');
        $attempt = $vrroomgen->create_attempt((int)$vrroom->id, (int)$reported->id);
        $joined = \vrroomruntime_builtin\local\live\room_manager::join(
            $cm,
            $context,
            $vrroom,
            (int)$reported->id,
            'attempt',
            (int)$attempt->id,
            0,
            1,
            time()
        );

        $this->setUser($reporter);
        $this->redirectMessages();
        $result = \mod_vrroom\external\report_person::execute((int)$cm->id, (string)$joined['peer']->peerid, 'Kept pushing');
        $this->assertTrue($result['reported']);
        $row = $DB->get_record('vrroom_reports', ['vrroomid' => $vrroom->id], '*', MUST_EXIST);
        $this->assertSame((int)$reporter->id, (int)$row->reporterid);
        $this->assertSame((int)$reported->id, (int)$row->reportedid);

        $this->expectException(\moodle_exception::class);
        $this->expectExceptionMessage(get_string('reportunknown', 'mod_vrroom'));
        \mod_vrroom\external\report_person::execute((int)$cm->id, str_repeat('b', 32), '');
    }
}
