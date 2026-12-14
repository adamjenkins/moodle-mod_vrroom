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

namespace vrroomruntime_builtin\external;

use mod_vrroom\local\attempt\attempt_manager;
use mod_vrroom\local\live\presence;

/**
 * Tests of the room_state service (DESIGN-shared-state, "Reload"): a reload into an empty live room gets the server's
 * replay of the room, the room of the caller's own witnessed presence, and only for the caller's own attempt.
 *
 * @package    vrroomruntime_builtin
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(room_state::class)]
final class room_state_test extends \advanced_testcase {
    /**
     * An activity whose fire is one for the whole room (start 50, down 0.2 a second), in a new course.
     *
     * @return \stdClass course, vrroom row
     */
    private function activity(): \stdClass {
        global $DB;
        $graph = [
            'schema' => 'vrroom-graph/1',
            'meters' => [['id' => 'fire', 'name' => 'The fire', 'start' => 50, 'min' => 0, 'max' => 100, 'decay' => 0.2,
                'shown' => 'bar', 'scope' => 'room', 'thresholds' => [['id' => 'out', 'at' => 0, 'direction' => 'down']]]],
            'objectives' => [['id' => 'touch', 'type' => 'interact', 'title' => 'Touch the wood', 'target' => 'wood',
                'points' => 1]],
            'rules' => [],
        ];
        $generator = $this->getDataGenerator();
        $course = $generator->create_course(['summary' => '']);
        $module = $generator->create_module('vrroom', ['course' => $course->id]);
        $vrroom = $DB->get_record('vrroom', ['id' => $module->id], '*', MUST_EXIST);
        $DB->set_field('vrroom_graphs', 'graphjson', json_encode($graph), ['vrroomid' => $vrroom->id,
            'version' => $vrroom->graphversion]);
        return (object)['course' => $course, 'vrroom' => $vrroom];
    }

    /**
     * A new student's attempt, started at a given time.
     *
     * @param \stdClass $activity from activity()
     * @param int $timestart unix time
     * @return array [the attempt row, the student]
     */
    private function attempt(\stdClass $activity, int $timestart): array {
        global $DB;
        $student = $this->getDataGenerator()->create_and_enrol($activity->course, 'student');
        /** @var \mod_vrroom_generator $generator */
        $generator = $this->getDataGenerator()->get_plugin_generator('mod_vrroom');
        $attempt = $generator->create_attempt((int)$activity->vrroom->id, (int)$student->id);
        $DB->set_field('vrroom_attempts', 'timestart', $timestart, ['id' => $attempt->id]);
        return [attempt_manager::get_attempt((int)$attempt->id), $student];
    }

    /**
     * The service's answer, as a web service client gets it.
     *
     * @param int $attemptid
     * @return array
     */
    private static function call(int $attemptid): array {
        return \core_external\external_api::clean_returnvalue(room_state::execute_returns(), room_state::execute($attemptid));
    }

    /**
     * The reload (the stage-2 walk's finding): the student was in the room, the page reloaded and the room was empty, and
     * the new presence came within GAP. The server's session went on all the while, so the room the browser starts from
     * is the server's (50 less 0.2 a second since the session opened), not a new fire at 50.
     */
    public function test_reload_gets_the_room_the_server_grades(): void {
        $this->resetAfterTest();
        $now = time();
        $activity = $this->activity();
        [$attempt, $student] = $this->attempt($activity, $now - 200);
        $key = presence::room_key(0, 0);
        // Before the reload every 30 s; the new page's first row 65 s after the old page's last (within GAP 75), then on.
        foreach ([$now - 200, $now - 170, $now - 140, $now - 75, $now - 45, $now - 15] as $time) {
            presence::record($attempt, $key, $time, 'mesh');
        }
        $this->setUser($student);
        $answer = self::call((int)$attempt->id);
        $this->assertTrue($answer['ready']);
        $this->assertCount(1, $answer['meters']);
        $this->assertSame('fire', $answer['meters'][0]['id']);
        $expected = 50 - 0.2 * ($answer['time'] - ($now - 200));
        $this->assertEqualsWithDelta($expected, $answer['meters'][0]['value'], 0.01);
        $this->assertEqualsWithDelta(0.2, $answer['meters'][0]['rate'], 1e-9);
        // The same value the grading replay has for the attempt now.
        $graph = \mod_vrroom\local\instance_manager::get_graph((int)$attempt->vrroomid, (int)$attempt->graphversion);
        $result = (new \mod_vrroom\local\graph\evaluator($graph, attempt_manager::evaluator_options($attempt, $graph)))
            ->evaluate(\mod_vrroom\local\attempt\event_store::get_events((int)$attempt->id));
        $this->assertEqualsWithDelta($result->shared['room']['fire'], $answer['meters'][0]['value'], 0.21);
    }

    /**
     * Not witnessed recently (the new page's presence not in yet, or never in a room): not ready, so the browser asks
     * again rather than guess.
     */
    public function test_not_ready_without_recent_presence(): void {
        $this->resetAfterTest();
        $now = time();
        $activity = $this->activity();
        [$attempt, $student] = $this->attempt($activity, $now - 300);
        $this->setUser($student);
        $this->assertFalse(self::call((int)$attempt->id)['ready'], 'never in a room');
        presence::record($attempt, presence::room_key(0, 0), $now - room_state::READY - 5, 'mesh');
        $answer = self::call((int)$attempt->id);
        $this->assertFalse($answer['ready']);
        $this->assertSame([], $answer['meters']);
    }

    /**
     * Another student's attempt is refused, in the same course or another one; and a student who lost access to the
     * activity is refused for their own.
     */
    public function test_only_the_callers_own_attempt(): void {
        $this->resetAfterTest();
        $now = time();
        $activity = $this->activity();
        [$attempt] = $this->attempt($activity, $now - 100);
        presence::record($attempt, presence::room_key(0, 0), $now - 10, 'mesh');
        [, $classmate] = $this->attempt($activity, $now - 100);
        $this->setUser($classmate);
        try {
            self::call((int)$attempt->id);
            $this->fail('another student\'s attempt');
        } catch (\moodle_exception $e) {
            $this->assertSame('errornotyourattempt', $e->errorcode);
        }
        $elsewhere = $this->activity();
        [, $stranger] = $this->attempt($elsewhere, $now - 100);
        $this->setUser($stranger);
        try {
            self::call((int)$attempt->id);
            $this->fail('an attempt in another course');
        } catch (\moodle_exception $e) {
            $this->assertInstanceOf(\moodle_exception::class, $e);
        }
        [$own, $student] = $this->attempt($activity, $now - 100);
        presence::record($own, presence::room_key(0, 0), $now - 10, 'mesh');
        $this->getDataGenerator()->enrol_user(
            (int)$student->id,
            (int)$activity->course->id,
            'student',
            'manual',
            0,
            0,
            ENROL_USER_SUSPENDED
        );
        $this->setUser($student);
        $this->expectException(\moodle_exception::class);
        self::call((int)$own->id);
    }
}
