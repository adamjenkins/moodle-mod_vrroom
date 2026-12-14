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

namespace mod_vrroom\local\live;

use mod_vrroom\local\attempt\attempt_manager;

/**
 * Tests of presence witnessed by a server (DESIGN-shared-state §5).
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(presence::class)]
final class presence_test extends \advanced_testcase {
    /**
     * A student's attempt in progress in a new activity.
     *
     * @return \stdClass the attempt row
     */
    private function attempt(): \stdClass {
        $this->resetAfterTest();
        $generator = $this->getDataGenerator();
        $course = $generator->create_course(['summary' => '']);
        $module = $generator->create_module('vrroom', ['course' => $course->id]);
        $student = $generator->create_and_enrol($course, 'student');
        /** @var \mod_vrroom_generator $vrgenerator */
        $vrgenerator = $generator->get_plugin_generator('mod_vrroom');
        return $vrgenerator->create_attempt((int)$module->id, (int)$student->id);
    }

    /**
     * Presence rows of an attempt.
     *
     * @param int $attemptid
     * @return \stdClass[]
     */
    private static function rows(int $attemptid): array {
        global $DB;
        return array_values($DB->get_records(
            'vrroom_events',
            ['attemptid' => $attemptid, 'verb' => 'present'],
            'timestamp ASC'
        ));
    }

    /**
     * A room's key is its group and number.
     */
    public function test_room_key(): void {
        $this->assertSame('g0r1', presence::room_key(0, 1));
        $this->assertSame('g12r3', presence::room_key(12, 3));
    }

    /**
     * record() writes a server-asserted present row on the activity, with the room key and the witness.
     */
    public function test_record_writes_a_server_row(): void {
        $attempt = $this->attempt();
        $time = time() - 100;
        $this->assertTrue(presence::record($attempt, 'g0r1', $time, 'mesh'));
        $rows = self::rows((int)$attempt->id);
        $this->assertCount(1, $rows);
        $this->assertEquals(0, $rows[0]->clientasserted);
        $this->assertSame('activity', $rows[0]->objecttype);
        $this->assertSame('g0r1', $rows[0]->objectid);
        $this->assertEquals($time, $rows[0]->timestamp);
        $this->assertSame(['source' => 'mesh'], json_decode($rows[0]->resultjson, true));
        $this->assertMatchesRegularExpression('/^[0-9a-f-]{36}$/', $rows[0]->statementid);
    }

    /**
     * At most one row per 30 seconds per attempt and room; another room is counted on its own.
     */
    public function test_record_throttles(): void {
        $attempt = $this->attempt();
        $time = time() - 1000;
        $this->assertTrue(presence::record($attempt, 'g0r1', $time, 'mesh'));
        $this->assertFalse(presence::record($attempt, 'g0r1', $time + 10, 'mesh'));
        $this->assertFalse(presence::record($attempt, 'g0r1', $time + 29, 'companion'));
        $this->assertTrue(presence::record($attempt, 'g0r2', $time + 10, 'mesh'));
        $this->assertTrue(presence::record($attempt, 'g0r1', $time + 30, 'mesh'));
        $this->assertFalse(presence::record($attempt, 'g0r1', $time + 5, 'mesh'), 'a late row inside a stored one\'s window');
        $this->assertSame(
            [$time, $time + 10, $time + 30],
            array_map(fn($row) => (int)$row->timestamp, self::rows((int)$attempt->id))
        );
    }

    /**
     * A statement id (a receipt's) is taken once.
     */
    public function test_statement_id_taken_once(): void {
        $attempt = $this->attempt();
        $sid = 'c0ffee00-0000-4000-8000-000000000001';
        $time = time() - 1000;
        $this->assertTrue(presence::record($attempt, 'g0r1', $time, 'companion', $sid));
        $this->assertFalse(presence::record($attempt, 'g0r1', $time + 300, 'companion', $sid));
        $this->assertCount(1, self::rows((int)$attempt->id));
    }

    /**
     * Nothing is recorded for an attempt that is not in progress.
     */
    public function test_not_in_progress(): void {
        $attempt = $this->attempt();
        $attempt->state = attempt_manager::STATE_FINISHED;
        $this->assertFalse(presence::record($attempt, 'g0r1', time(), 'mesh'));
        $this->assertCount(0, self::rows((int)$attempt->id));
    }

    /**
     * Rows at most 75 seconds apart are one stretch; a longer gap ends it 45 seconds after its last row.
     */
    public function test_intervals_gap_rule(): void {
        $this->assertSame([], presence::intervals([]));
        $this->assertSame([[1000, 1045]], presence::intervals([1000]));
        $this->assertSame([[1000, 1105]], presence::intervals([1060, 1000, 1030]));
        $this->assertSame([[1000, 1120]], presence::intervals([1000, 1075]));
        $this->assertSame([[1000, 1045], [1076, 1121]], presence::intervals([1000, 1076]));
        $this->assertSame(
            [[1000, 1075], [1200, 1245]],
            presence::intervals([(object)['timestamp' => 1200], (object)['timestamp' => 1000], (object)['timestamp' => 1030]])
        );
    }
}
