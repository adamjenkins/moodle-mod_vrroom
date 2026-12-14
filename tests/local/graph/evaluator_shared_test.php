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

/**
 * Tests of the evaluator's shared option: room meters in a live room (DESIGN-shared-state §5, "The rules engine's
 * contract").
 *
 * The fire starts at 50, loses 1 a second, and wood (or a log carried into the pit) adds 20. Every expected value is
 * worked out in the test's comment, second by second.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(evaluator::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(evaluation_result::class)]
final class evaluator_shared_test extends \basic_testcase {
    /** @var float Tolerance for meter values. */
    private const DELTA = 1e-6;

    /**
     * The campfire with one fire for the whole room.
     *
     * @param array $build extra fields of the room task "build the fire up" (credit)
     * @return array the graph
     */
    private static function graph(array $build = []): array {
        return [
            'schema' => 'vrroom-graph/1',
            'meters' => [[
                'id' => 'fire', 'name' => 'The fire', 'start' => 50, 'min' => 0, 'max' => 100, 'decay' => 1,
                'shown' => 'bar', 'scope' => 'room',
                'thresholds' => [
                    ['id' => 'built', 'at' => 80, 'direction' => 'up'],
                    ['id' => 'low', 'at' => 20, 'direction' => 'down'],
                    ['id' => 'out', 'at' => 0, 'direction' => 'down'],
                ],
            ]],
            'objectives' => [
                $build + ['id' => 'build', 'type' => 'meter_reached', 'title' => 'Build the fire up', 'meter' => 'fire',
                    'threshold' => 'built', 'points' => 1, 'required' => true, 'scope' => 'room'],
                ['id' => 'touch', 'type' => 'interact', 'title' => 'Touch the wood', 'target' => 'wood', 'points' => 1],
            ],
            'rules' => [
                ['id' => 'wood', 'once' => false,
                    'on' => ['on' => 'event', 'verb' => 'interacted', 'type' => 'object', 'id' => 'wood'],
                    'actions' => [
                        ['do' => 'meter_add', 'meter' => 'fire', 'amount' => 20],
                        ['do' => 'say', 'text' => 'Crackle'],
                    ]],
                ['id' => 'log', 'once' => false, 'on' => ['on' => 'carried_into', 'object' => 'log', 'zone' => 'pit'],
                    'actions' => [['do' => 'meter_add', 'meter' => 'fire', 'amount' => 20]]],
                ['id' => 'out', 'once' => true, 'on' => ['on' => 'meter', 'meter' => 'fire', 'threshold' => 'out'],
                    'actions' => [['do' => 'fail_attempt', 'reason' => 'The fire went out']]],
            ],
        ];
    }

    /**
     * Wood put on the fire, at a second, by this attempt (by null) or another (by 'a<id>').
     *
     * @param float $t seconds into this attempt
     * @param string|null $by the other attempt, or null for this attempt's own event
     * @return array the event
     */
    private static function wood(float $t, ?string $by = null): array {
        return ['verb' => 'interacted', 'type' => 'object', 'id' => 'wood', 'scene' => null, 'fraction' => null, 't' => $t]
            + ($by === null ? [] : ['by' => $by]);
    }

    /**
     * Evaluate the campfire with a shared option.
     *
     * @param array $shared the shared option's present, sessions, others and pressure
     * @param array $events this attempt's own events
     * @param float $now evaluate up to this second
     * @param array $build extra fields of the room task
     * @return evaluation_result
     */
    private static function evaluate_with(array $shared, array $events, float $now, array $build = []): evaluation_result {
        $graph = self::graph($build);
        $option = $shared + ['meters' => ['fire'], 'objectives' => ['build'], 'present' => [], 'sessions' => [],
            'others' => [], 'pressure' => []];
        return (new evaluator($graph, ['timepressure' => 1.0, 'now' => $now, 'shared' => $option]))->evaluate($events);
    }

    /**
     * The graph the tests use is valid, with a room meter and a room task.
     */
    public function test_graph_is_valid(): void {
        $this->assertSame([], graph_validator::validate(self::graph()));
        $this->assertSame([], graph_validator::validate(self::graph(['credit' => 'present'])));
        $this->assertSame(['fire'], graph_validator::room_meters(self::graph()));
        $this->assertSame(['build'], graph_validator::room_objectives(self::graph()));
    }

    /**
     * Inert unless used: without the option, with an empty one, or with one naming no meter of the graph, every golden
     * meter fixture and a real attempt give exactly today's result (the same JSON, no 'shared' key).
     */
    public function test_no_shared_option_changes_nothing(): void {
        $cases = [];
        foreach (['meter_kept_going', 'meter_runs_out', 'meter_max_rate', 'carry_deliveries'] as $name) {
            $fixture = json_decode(
                file_get_contents(__DIR__ . "/../../fixtures/graph/{$name}.json"),
                true,
                512,
                JSON_THROW_ON_ERROR
            );
            $cases[$name] = [$fixture['graph'], $fixture['options'] ?? [], $fixture['events']];
        }
        $attempts = json_decode(
            file_get_contents(__DIR__ . '/../../fixtures/replay-2026-12-13/attempts.json'),
            true,
            512,
            JSON_THROW_ON_ERROR
        );
        foreach ($attempts as $attempt) {
            if ($attempt['name'] === 'c155-1-25') {
                $cases[$attempt['name']] = [$attempt['graph'], $attempt['options'] + ['now' => (float)$attempt['end']],
                    $attempt['events']];
            }
        }
        $this->assertCount(5, $cases);
        foreach ($cases as $name => [$graph, $options, $events]) {
            $today = json_encode((new evaluator($graph, $options))->evaluate($events)->to_array());
            foreach ([[], ['meters' => []], ['meters' => ['no-such-meter'], 'present' => [[0, 100]]]] as $k => $shared) {
                $with = (new evaluator($graph, $options + ['shared' => $shared]))->evaluate($events)->to_array();
                $this->assertArrayNotHasKey('shared', $with, "{$name} {$k}");
                $this->assertSame($today, json_encode($with), "{$name} {$k}");
            }
        }
    }

    /**
     * A room of one: a room meter with no witnessed presence in any live room is the student's own, as today; the
     * result only gains 'shared'.
     */
    public function test_room_of_one_is_personal(): void {
        foreach (['meter_kept_going', 'meter_runs_out'] as $name) {
            $fixture = json_decode(
                file_get_contents(__DIR__ . "/../../fixtures/graph/{$name}.json"),
                true,
                512,
                JSON_THROW_ON_ERROR
            );
            $options = $fixture['options'] ?? [];
            $today = (new evaluator($fixture['graph'], $options))->evaluate($fixture['events'])->to_array();
            $shared = ['meters' => ['fire'], 'objectives' => [], 'present' => [], 'sessions' => [], 'others' => [],
                'pressure' => []];
            $with = (new evaluator($fixture['graph'], $options + ['shared' => $shared]))
                ->evaluate($fixture['events'])->to_array();
            $this->assertSame(['contributed' => [], 'room' => []], $with['shared'], $name);
            unset($with['shared']);
            $this->assertSame(json_encode($today), json_encode($with), $name);
        }
    }

    /**
     * B's wood raises A's fire while A is present: the room's 40 at second 10 becomes 60. B's event completes none of
     * A's tasks and adds no effect; an event of B's outside every session does nothing.
     */
    public function test_others_raise_the_room_meter_while_present(): void {
        $room = ['present' => [[0, 100]], 'sessions' => [[0, 100]], 'pressure' => [[0, 1.0]]];
        // 50 at 0, 40 at 10; B's wood: 60.
        $result = self::evaluate_with($room + ['others' => [self::wood(10, 'a2')]], [], 10.0);
        $this->assertEqualsWithDelta(60.0, $result->meters['fire'], self::DELTA);
        $this->assertEqualsWithDelta(60.0, $result->shared['room']['fire'], self::DELTA);
        $this->assertSame([], $result->shared['contributed']);
        $this->assertSame(evaluator::OBJECTIVE_AVAILABLE, $result->objectives['touch']['status']);
        $this->assertSame([], $result->effects);

        // Without B: 40.
        $alone = self::evaluate_with($room, [], 10.0);
        $this->assertEqualsWithDelta(40.0, $alone->meters['fire'], self::DELTA);

        // B's wood at 10, the session only from 20: ignored; A is not present yet, so the fire is A's own 40.
        $outside = self::evaluate_with(
            ['present' => [[20, 100]], 'sessions' => [[20, 100]], 'others' => [self::wood(10, 'a2')]],
            [],
            10.0
        );
        $this->assertEqualsWithDelta(40.0, $outside->meters['fire'], self::DELTA);
        $this->assertSame([], $outside->shared['room']);
    }

    /**
     * A leaves at 20: their fire goes on as their own copy from the room's value then (50), and B's wood after that
     * raises the room's fire, not theirs.
     */
    public function test_leaving_keeps_an_own_copy_from_the_room_value(): void {
        // Room: 50 at 0, 40 at 10 + 20 = 60, 50 at 20 (A leaves: own 50), 45 at 25 + 20 = 65, 60 at 30. A's own: 40 at 30.
        $result = self::evaluate_with([
            'present' => [[0, 20]],
            'sessions' => [[0, 100]],
            'others' => [self::wood(10, 'a2'), self::wood(25, 'a2')],
        ], [], 30.0);
        $this->assertEqualsWithDelta(40.0, $result->meters['fire'], self::DELTA);
        $this->assertEqualsWithDelta(60.0, $result->shared['room']['fire'], self::DELTA);
        $this->assertNull($result->failed);
    }

    /**
     * A joins at 30: their fire takes the room's value (60). Their wood alone at 5 is not added to the room's.
     */
    public function test_joining_mid_way_takes_the_room_value(): void {
        // A's own: 45 at 5 + 20 = 65, 40 at 30. The room: 40 at 10 + 20 = 60, 55 at 15 + 20 = 75, 60 at 30.
        $result = self::evaluate_with([
            'present' => [[30, 100]],
            'sessions' => [[0, 100]],
            'others' => [self::wood(10, 'a2'), self::wood(15, 'a2')],
        ], [self::wood(5)], 30.0);
        $this->assertEqualsWithDelta(60.0, $result->meters['fire'], self::DELTA);
        // A's own wood before joining is no contribution to the room.
        $this->assertSame([], $result->shared['contributed']);

        // A second before joining: still their own 41.
        $before = self::evaluate_with([
            'present' => [[30, 100]],
            'sessions' => [[0, 100]],
            'others' => [self::wood(10, 'a2'), self::wood(15, 'a2')],
        ], [self::wood(5)], 29.0);
        $this->assertEqualsWithDelta(41.0, $before->meters['fire'], self::DELTA);
    }

    /**
     * Credit: B's wood takes the room's fire to 80 at 10 while A is present. A earns "build" only by contributing
     * (A's wood at 10, after B's, takes it to 100: still past 80, so it completes then); with credit present, being
     * there is enough.
     */
    public function test_credit_contributed_and_present(): void {
        $room = ['present' => [[0, 100]], 'sessions' => [[0, 100]],
            'others' => [self::wood(5, 'a2'), self::wood(10, 'a2')]];
        // The room: 45 at 5 + 20 = 65, 60 at 10 + 20 = 80: "built" crossed.
        $freerider = self::evaluate_with($room, [], 12.0);
        $this->assertEqualsWithDelta(78.0, $freerider->meters['fire'], self::DELTA);
        $this->assertSame(evaluator::OBJECTIVE_AVAILABLE, $freerider->objectives['build']['status']);
        $this->assertSame([], $freerider->shared['contributed']);

        // A's own wood at 10 (others first on a tie): 80 + 20 = 100, a contribution, still past 80: completed.
        $helper = self::evaluate_with($room, [self::wood(10)], 12.0);
        $this->assertSame(evaluator::OBJECTIVE_COMPLETED, $helper->objectives['build']['status']);
        $this->assertSame(['fire'], $helper->shared['contributed']);
        $this->assertEqualsWithDelta(98.0, $helper->meters['fire'], self::DELTA);

        // A contributed first (at 2), then B's wood crossed: completed at the crossing.
        $early = self::evaluate_with($room, [self::wood(2)], 12.0);
        $this->assertSame(evaluator::OBJECTIVE_COMPLETED, $early->objectives['build']['status']);

        // With credit present.
        $present = self::evaluate_with($room, [], 12.0, ['credit' => 'present']);
        $this->assertSame(evaluator::OBJECTIVE_COMPLETED, $present->objectives['build']['status']);

        // A crossing waits only while A is present: A leaves at 11 and contributes alone at 12 (own copy, 79 + 20).
        $left = self::evaluate_with(['present' => [[0, 11]]] + $room, [self::wood(12)], 12.0);
        $this->assertSame(
            evaluator::OBJECTIVE_COMPLETED,
            $left->objectives['build']['status'],
            'alone again, A\'s own copy crossing 80 is a room of one: it completes as a personal task'
        );
        $this->assertSame([], $left->shared['contributed']);
    }

    /**
     * Joining a room whose fire is past 80 crosses "built" for A (the switch fires in its direction); A earns it at
     * their first contribution.
     */
    public function test_join_crossing_waits_for_a_contribution(): void {
        // The room: 45 at 5 + 20 = 65, 64 at 6 + 20 = 84, 80 at 10. A (own 40 at 10) joins at 10: 40 -> 80 crosses built.
        $room = ['present' => [[10, 100]], 'sessions' => [[0, 100]],
            'others' => [self::wood(5, 'a2'), self::wood(6, 'a2')]];
        $joined = self::evaluate_with($room, [], 10.0);
        $this->assertEqualsWithDelta(80.0, $joined->meters['fire'], self::DELTA);
        $this->assertSame(evaluator::OBJECTIVE_AVAILABLE, $joined->objectives['build']['status']);
        // A's wood at 11: 79 + 20 = 99, past 80.
        $helped = self::evaluate_with($room, [self::wood(11)], 11.0);
        $this->assertSame(evaluator::OBJECTIVE_COMPLETED, $helped->objectives['build']['status']);
    }

    /**
     * A room fire that goes out fails only those present: A, present throughout, fails when the room's fire reaches 0 at
     * 50; C left at 20 and kept their own copy going, so C does not.
     */
    public function test_room_fire_out_fails_only_those_present(): void {
        $a = self::evaluate_with(['present' => [[0, 200]], 'sessions' => [[0, 200]]], [], 60.0);
        $this->assertSame('The fire went out', $a->failed);

        // C: leaves at 20 with 30; own wood at 25 (25 + 20 = 45) and 40 (30 + 20 = 50); 30 at 60. The room is out at 50.
        $c = self::evaluate_with(['present' => [[0, 20]], 'sessions' => [[0, 200]]], [self::wood(25), self::wood(40)], 60.0);
        $this->assertNull($c->failed);
        $this->assertEqualsWithDelta(30.0, $c->meters['fire'], self::DELTA);
        $this->assertEqualsWithDelta(0.0, $c->shared['room']['fire'], self::DELTA);
    }

    /**
     * Others' deliveries keep their own pace, keyed per other attempt: B's log counts once; C's delivery of a log C never
     * took is refused, and so is B's second delivery without taking it again.
     */
    public function test_others_pace_checked_per_attempt(): void {
        $carry = fn(float $t, string $by) => ['verb' => 'carried', 'type' => 'zone', 'id' => 'pit', 'related' => 'log#1',
            't' => $t, 'by' => $by];
        $others = [
            ['verb' => 'took', 'type' => 'object', 'id' => 'log', 'related' => 'log#1', 't' => 5, 'by' => 'a2'],
            $carry(6, 'a2'),
            $carry(7, 'a3'),
            $carry(8, 'a2'),
        ];
        // 44 at 6 + 20 = 64; 62 at 8.
        $result = self::evaluate_with(['present' => [[0, 100]], 'sessions' => [[0, 100]], 'others' => $others], [], 8.0);
        $this->assertEqualsWithDelta(62.0, $result->meters['fire'], self::DELTA);
    }

    /**
     * The room's time pressure is the gentlest of those present: with someone's off (0), the room's fire does not run
     * down, whatever this student's own.
     */
    public function test_room_pressure(): void {
        $off = self::evaluate_with(['present' => [[0, 100]], 'sessions' => [[0, 100]], 'pressure' => [[0, 0.0]]], [], 30.0);
        $this->assertEqualsWithDelta(50.0, $off->meters['fire'], self::DELTA);
        $half = self::evaluate_with(['present' => [[0, 100]], 'sessions' => [[0, 100]], 'pressure' => [[0, 0.5]]], [], 30.0);
        $this->assertEqualsWithDelta(35.0, $half->meters['fire'], self::DELTA);
    }

    /**
     * A session that opened before this attempt began: the room ran from then, with the others' events before second 0.
     */
    public function test_session_opened_before_the_attempt(): void {
        // The room: 50 at -20, 40 at -10 + 20 = 60, 55 at -5 + 20 = 75, 70 at 0 (A joins).
        $result = self::evaluate_with([
            'present' => [[0, 100]],
            'sessions' => [[-20, 100]],
            'others' => [self::wood(-10, 'a2'), self::wood(-5, 'a2')],
        ], [], 0.0);
        $this->assertEqualsWithDelta(70.0, $result->meters['fire'], self::DELTA);
    }

    /**
     * classify() agrees with evaluate() under the shared option.
     */
    public function test_classify_agrees_with_evaluate(): void {
        $graph = self::graph();
        $option = ['meters' => ['fire'], 'present' => [[0, 100]], 'sessions' => [[0, 100]],
            'others' => [self::wood(5, 'a2'), self::wood(10, 'a2')]];
        $evaluator = new evaluator($graph, ['timepressure' => 1.0, 'shared' => $option]);
        $events = [self::wood(2), self::wood(10), self::wood(12)];
        $statuses = $evaluator->evaluate($events)->eventstatus;
        foreach ($events as $i => $event) {
            $this->assertSame($statuses[$i], $evaluator->classify(array_slice($events, 0, $i), $event), "event {$i}");
        }
    }
}
