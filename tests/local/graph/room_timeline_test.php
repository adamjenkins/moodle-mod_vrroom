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

namespace mod_vrroom\local\graph;

use mod_vrroom\local\attempt\attempt_manager;
use mod_vrroom\local\attempt\event_store;
use mod_vrroom\local\live\presence;

/**
 * Tests of the room timeline (DESIGN-shared-state §5, "Rebuilding the room"): witnessed presence only, one activity only.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(room_timeline::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(\mod_vrroom\local\attempt\attempt_manager::class)]
final class room_timeline_test extends \advanced_testcase {
    /**
     * The campfire, its fire one for the whole room (or each their own).
     *
     * @param string $scope the meter's scope
     * @return array the graph
     */
    private static function campfire(string $scope = 'room'): array {
        return [
            'schema' => 'vrroom-graph/1',
            'meters' => [[
                'id' => 'fire', 'name' => 'The fire', 'start' => 50, 'min' => 0, 'max' => 100, 'decay' => 1,
                'shown' => 'bar', 'scope' => $scope,
                'thresholds' => [['id' => 'out', 'at' => 0, 'direction' => 'down']],
            ]],
            'objectives' => [
                ['id' => 'touch', 'type' => 'interact', 'title' => 'Touch the wood', 'target' => 'wood', 'points' => 1],
            ],
            'rules' => [
                ['id' => 'wood', 'once' => false,
                    'on' => ['on' => 'event', 'verb' => 'interacted', 'type' => 'object', 'id' => 'wood'],
                    'actions' => [['do' => 'meter_add', 'meter' => 'fire', 'amount' => 20]]],
            ],
        ];
    }

    /**
     * An activity with the campfire graph in a new course.
     *
     * @param string $scope the meter's scope
     * @return \stdClass course, vrroom row
     */
    private function activity(string $scope = 'room'): \stdClass {
        global $DB;
        $generator = $this->getDataGenerator();
        $course = $generator->create_course(['summary' => '']);
        $module = $generator->create_module('vrroom', ['course' => $course->id]);
        $vrroom = $DB->get_record('vrroom', ['id' => $module->id], '*', MUST_EXIST);
        $DB->set_field('vrroom_graphs', 'graphjson', json_encode(self::campfire($scope)), ['vrroomid' => $vrroom->id,
            'version' => $vrroom->graphversion]);
        return (object)['course' => $course, 'vrroom' => $vrroom];
    }

    /**
     * A new student's attempt in an activity, started at a given time.
     *
     * @param \stdClass $activity from activity()
     * @param int $timestart unix time
     * @return \stdClass the attempt row
     */
    private function attempt(\stdClass $activity, int $timestart): \stdClass {
        global $DB;
        $student = $this->getDataGenerator()->create_and_enrol($activity->course, 'student');
        /** @var \mod_vrroom_generator $generator */
        $generator = $this->getDataGenerator()->get_plugin_generator('mod_vrroom');
        $attempt = $generator->create_attempt((int)$activity->vrroom->id, (int)$student->id);
        $DB->set_field('vrroom_attempts', 'timestart', $timestart, ['id' => $attempt->id]);
        return attempt_manager::get_attempt((int)$attempt->id);
    }

    /**
     * Witnessed presence at some seconds.
     *
     * @param \stdClass $attempt the attempt
     * @param string $roomkey the room
     * @param int[] $times unix times
     */
    private static function present(\stdClass $attempt, string $roomkey, array $times): void {
        foreach ($times as $time) {
            presence::record($attempt, $roomkey, $time, 'mesh');
        }
    }

    /**
     * The student's own wood on the fire, stored at a server time.
     *
     * @param \stdClass $attempt the attempt
     * @param int $time unix time
     */
    private static function wood(\stdClass $attempt, int $time): void {
        global $DB;
        $id = event_store::insert((int)$attempt->id, \core\uuid::generate(), ['verb' => 'interacted', 'type' => 'object',
            'id' => 'wood', 'scene' => null], true, null, $time);
        $DB->set_field('vrroom_events', 'timecreated', $time, ['id' => $id]);
    }

    /**
     * A graph without a room meter or room task gets no option: the evaluator runs as before.
     */
    public function test_no_room_scope_no_option(): void {
        $this->resetAfterTest();
        $activity = $this->activity('personal');
        $attempt = $this->attempt($activity, time() - 1000);
        self::present($attempt, 'g0r1', [time() - 900]);
        $this->assertNull(room_timeline::shared_option($attempt, self::campfire('personal')));
        $this->assertSame([], attempt_manager::shared_option($attempt));
        $this->assertArrayNotHasKey('shared', attempt_manager::evaluator_options($attempt));
    }

    /**
     * Stage 3: a graph with only roles (the fire each their own, no room task) still gets the option, since presence
     * decides who holds which role. A, present with B who took the waiter's role there, holds only the role A claims, and
     * the waiter's is full; C, never present, holds every role.
     */
    public function test_role_only_graph_gets_the_option(): void {
        global $DB;
        $this->resetAfterTest();
        $activity = $this->activity('personal');
        $graph = self::campfire('personal');
        $graph['roles'] = [['id' => 'cook', 'name' => 'Cook'], ['id' => 'waiter', 'name' => 'Waiter']];
        $graph['objectives'][0]['roles'] = ['waiter'];
        $DB->set_field('vrroom_graphs', 'graphjson', json_encode($graph), ['vrroomid' => $activity->vrroom->id,
            'version' => $activity->vrroom->graphversion]);
        $t0 = time() - 2000;
        $a = $this->attempt($activity, $t0);
        $b = $this->attempt($activity, $t0);
        $c = $this->attempt($activity, $t0);
        self::present($a, 'g0r1', [$t0, $t0 + 30, $t0 + 60]);
        self::present($b, 'g0r1', [$t0, $t0 + 30, $t0 + 60]);
        $id = event_store::insert((int)$b->id, \core\uuid::generate(), ['verb' => 'took_role', 'type' => 'role',
            'id' => 'waiter', 'scene' => null], true, null, $t0 + 10);
        $DB->set_field('vrroom_events', 'timecreated', $t0 + 10, ['id' => $id]);

        $option = room_timeline::shared_option($a, $graph);
        $this->assertNotNull($option);
        $this->assertSame([], $option['meters']);
        $this->assertSame([[0.0, 105.0]], $option['present']);
        $this->assertCount(1, $option['others']);
        $this->assertSame(['took_role', 'role', 'waiter', 10.0], [$option['others'][0]['verb'], $option['others'][0]['type'],
            $option['others'][0]['id'], $option['others'][0]['t']]);

        $claims = [['verb' => 'took_role', 'type' => 'role', 'id' => 'waiter', 't' => 20],
            ['verb' => 'took_role', 'type' => 'role', 'id' => 'cook', 't' => 21]];
        $result = (new evaluator($graph, ['now' => 40.0, 'shared' => $option]))->evaluate($claims);
        $this->assertSame(['refused', 'applied'], $result->eventstatus);
        $this->assertSame(['held' => ['cook'], 'notyours' => ['touch']], self::heldandnotyours($result->roles));

        // C was never present: alone, every role held.
        $never = room_timeline::shared_option($c, $graph);
        $this->assertNotNull($never);
        $this->assertSame([], $never['present']);
        $alone = (new evaluator($graph, ['now' => 40.0, 'shared' => $never]))->evaluate([]);
        $this->assertSame(['held' => ['cook', 'waiter'], 'notyours' => []], self::heldandnotyours($alone->roles));
    }

    /**
     * Two students present together: A gets B's wood (made while both were present, in A's seconds, by B's key), the
     * session they shared and the room's pressure; B's wood after B's presence ended is left out; the evaluator raises
     * A's fire with it.
     */
    public function test_two_present_together(): void {
        $this->resetAfterTest();
        $activity = $this->activity();
        $t0 = time() - 2000;
        $a = $this->attempt($activity, $t0);
        $b = $this->attempt($activity, $t0 - 100);
        self::present($a, 'g0r1', [$t0, $t0 + 30, $t0 + 60]);
        self::present($b, 'g0r1', [$t0, $t0 + 30, $t0 + 60]);
        self::wood($b, $t0 + 40);
        self::wood($b, $t0 + 200);

        $option = room_timeline::shared_option($a, self::campfire());
        $this->assertSame(['fire'], $option['meters']);
        $this->assertSame([[0.0, 105.0]], $option['present']);
        $this->assertSame([[0.0, 105.0]], $option['sessions']);
        $this->assertSame([[0.0, 1.0]], $option['pressure']);
        $this->assertCount(1, $option['others']);
        $this->assertSame('interacted', $option['others'][0]['verb']);
        $this->assertSame('wood', $option['others'][0]['id']);
        $this->assertSame(40.0, $option['others'][0]['t']);
        $this->assertSame('a' . $b->id, $option['others'][0]['by']);

        // 50 at 0, 10 at 40 + 20 = 30 at second 40.
        $result = (new evaluator(self::campfire(), ['timepressure' => 1.0, 'now' => 40.0, 'shared' => $option]))
            ->evaluate([]);
        $this->assertEqualsWithDelta(30.0, $result->meters['fire'], 1e-6);

        // The option reaches the attempt's own evaluation (attempt_manager::evaluator_options()).
        $this->assertSame($option, attempt_manager::evaluator_options($a)['shared']);
    }

    /**
     * A task for two at once, with a third in the room whose browser says nothing: the third does not count as one of the
     * two, and the other two need not wait for them.
     */
    public function test_together_with_somebody_silent(): void {
        $this->resetAfterTest();
        $activity = $this->activity();
        $graph = self::campfire();
        $graph['objectives'][] = ['id' => 'both', 'type' => 'together', 'title' => 'Two at the wood at once',
            'objects' => ['wood'], 'people' => 2, 'within' => 3, 'points' => 1];
        $t0 = time() - 2000;
        $a = $this->attempt($activity, $t0);
        $b = $this->attempt($activity, $t0);
        $silent = $this->attempt($activity, $t0);
        self::present($a, 'g0r1', [$t0, $t0 + 30, $t0 + 60, $t0 + 90]);
        self::present($b, 'g0r1', [$t0, $t0 + 30, $t0 + 60, $t0 + 90]);
        // The third's last word came at second 30: still in the room at second 50.
        self::present($silent, 'g0r1', [$t0, $t0 + 30]);
        $own = ['verb' => 'interacted', 'type' => 'object', 'id' => 'wood', 'scene' => null, 'fraction' => null, 't' => 50.0];
        $status = fn(): string => (new evaluator($graph, ['now' => 80.0, 'shared' => room_timeline::shared_option($a, $graph)]))
            ->evaluate([$own])->objectives['both']['status'];

        $this->assertSame(evaluator::OBJECTIVE_AVAILABLE, $status(), 'one and somebody silent are not two');
        self::wood($b, $t0 + 51);
        $this->assertSame(evaluator::OBJECTIVE_COMPLETED, $status(), 'two are enough');
    }

    /**
     * An attempt with no witnessed presence is ignored, whatever events it has: its wood, even a present row it sent as
     * a client (clientasserted 1, as no handler would store), adds nothing; and the attempt itself with no presence gets
     * no session.
     */
    public function test_attempt_without_witnessed_presence_is_ignored(): void {
        global $DB;
        $this->resetAfterTest();
        $activity = $this->activity();
        $t0 = time() - 2000;
        $a = $this->attempt($activity, $t0);
        $b = $this->attempt($activity, $t0);
        self::present($a, 'g0r1', [$t0, $t0 + 30, $t0 + 60]);
        self::wood($b, $t0 + 40);
        foreach ([$t0, $t0 + 30, $t0 + 60] as $time) {
            $DB->insert_record('vrroom_events', (object)['attemptid' => $b->id, 'statementid' => \core\uuid::generate(),
                'verb' => 'present', 'objecttype' => 'activity', 'objectid' => 'g0r1', 'clientasserted' => 1,
                'timestamp' => $time, 'timecreated' => $time]);
        }

        $option = room_timeline::shared_option($a, self::campfire());
        $this->assertSame([[0.0, 105.0]], $option['sessions']);
        $this->assertSame([], $option['others']);

        $alone = room_timeline::shared_option($b, self::campfire());
        $this->assertSame([], $alone['present']);
        $this->assertSame([], $alone['sessions']);
        $this->assertSame([], $alone['others']);
    }

    /**
     * Another course's activity with present rows for the same room key string, at the same seconds, never mixes in;
     * nor does an attempt of the same activity in another room.
     */
    public function test_never_mixes_another_activity(): void {
        $this->resetAfterTest();
        $activity = $this->activity();
        $other = $this->activity();
        $t0 = time() - 2000;
        $a = $this->attempt($activity, $t0);
        $c = $this->attempt($other, $t0);
        $d = $this->attempt($activity, $t0);
        self::present($a, 'g0r1', [$t0, $t0 + 30, $t0 + 60]);
        self::present($c, 'g0r1', [$t0 - 60, $t0, $t0 + 30, $t0 + 60, $t0 + 90]);
        self::wood($c, $t0 + 40);
        self::present($d, 'g0r2', [$t0, $t0 + 30, $t0 + 60]);
        self::wood($d, $t0 + 40);

        $option = room_timeline::shared_option($a, self::campfire());
        $this->assertSame([[0.0, 105.0]], $option['sessions']);
        $this->assertSame([], $option['others']);
        $this->assertSame([[0.0, 1.0]], $option['pressure']);
    }

    /**
     * The room's pressure is the gentlest of those present: B, with time pressure off by a teacher's override, is there
     * from 30 to 105 (last row 60, + 45); while B is there the room's fire does not run down.
     */
    public function test_pressure_gentlest_present(): void {
        $this->resetAfterTest();
        $activity = $this->activity();
        $t0 = time() - 2000;
        $a = $this->attempt($activity, $t0);
        $b = $this->attempt($activity, $t0);
        \mod_vrroom\local\attempt\overrides::set((int)$activity->vrroom->id, (int)$b->userid, 0);
        self::present($a, 'g0r1', [$t0, $t0 + 30, $t0 + 60, $t0 + 90, $t0 + 120, $t0 + 150]);
        self::present($b, 'g0r1', [$t0 + 30, $t0 + 60]);

        $option = room_timeline::shared_option($a, self::campfire());
        $this->assertSame([[0.0, 195.0]], $option['sessions']);
        // B is there from 30 to 105 (60 + 45).
        $this->assertSame([[0.0, 1.0], [30.0, 0.0], [105.0, 1.0]], $option['pressure']);
    }

    /**
     * The held and notyours parts of a result's roles (claimed and alone are asserted on their own).
     *
     * @param array|null $roles
     * @return array
     */
    private static function heldandnotyours(?array $roles): array {
        return $roles === null ? [] : ['held' => $roles['held'], 'notyours' => $roles['notyours']];
    }
}
