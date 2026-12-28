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
     * Another student's rule with a condition: the room clock's is checked for them too; what they did is not known here,
     * so such a rule does not count for them, while this attempt's own does.
     */
    public function test_a_condition_on_anothers_rule(): void {
        $value = function (?array $when, array $own, array $others): float {
            $graph = self::graph();
            $graph['rules'][0] += $when === null ? [] : ['when' => $when];
            $this->assertSame([], graph_validator::validate($graph));
            $shared = ['meters' => ['fire'], 'objectives' => ['build'], 'present' => [[0, 100]],
                'sessions' => [[0, 100]], 'others' => $others, 'pressure' => []];
            $options = ['timepressure' => 1.0, 'now' => 10.0, 'shared' => $shared,
                'room' => ['clock' => ['times' => ['noon' => 0.1]], 'activities' => []]];
            return (float)(new evaluator($graph, $options))->evaluate($own)->to_array()['meters']['fire'];
        };
        $theirs = [self::wood(8, 'a7')];
        $base = $value(null, [], []);
        $this->assertGreaterThan($base + 5, $value(null, [], $theirs));
        $this->assertGreaterThan($base + 5, $value(['time' => 'noon', 'is' => 'after'], [], $theirs));
        $this->assertEqualsWithDelta($base, $value(['time' => 'noon', 'is' => 'before'], [], $theirs), 0.001);
        $this->assertEqualsWithDelta($base, $value(['not' => ['objective' => 'build']], [], $theirs), 0.001);
        $this->assertGreaterThan($base + 5, $value(['not' => ['objective' => 'build']], [self::wood(8)], []));
    }

    /**
     * A rule starts the room again for this student while they are in the live room: their own task opens again and keeps its
     * marks, the room's meter and the room's task go on for everybody. Another student's bell starts nothing here.
     */
    public function test_start_again_leaves_the_rooms_own_alone(): void {
        $graph = self::graph();
        $graph['rules'][] = ['id' => 'bell', 'on' => ['on' => 'event', 'verb' => 'interacted', 'type' => 'object', 'id' => 'bell'],
            'actions' => [['do' => 'start_again', 'target' => 's']]];
        $this->assertSame([], graph_validator::validate($graph));
        $bell = ['id' => 'bell'] + self::wood(10);
        $evaluate = function (array $own, array $others) use ($graph): array {
            $shared = ['meters' => ['fire'], 'objectives' => ['build'], 'present' => [[0, 100]], 'sessions' => [[0, 100]],
                'others' => $others, 'pressure' => []];
            return (new evaluator($graph, ['timepressure' => 1.0, 'now' => 20.0, 'shared' => $shared]))->evaluate($own)->to_array();
        };
        // Two logs: the fire is built up (80), and the student touched the wood.
        $wood = [self::wood(1), self::wood(2)];
        $without = $evaluate($wood, []);
        $with = $evaluate([...$wood, $bell], []);
        $this->assertSame('completed', $without['objectives']['build']['status']);
        $this->assertSame('completed', $with['objectives']['build']['status']);
        $this->assertEqualsWithDelta($without['meters']['fire'], $with['meters']['fire'], 0.001);
        $this->assertSame('available', $with['objectives']['touch']['status']);
        $this->assertEqualsWithDelta(1.0, $with['objectives']['touch']['earned'], 0.001);
        $this->assertEqualsWithDelta($without['score'], $with['score'], 0.001);
        $this->assertSame(2, $with['again']['round']);
        $theirs = $evaluate($wood, [['by' => 'a7'] + $bell]);
        $this->assertArrayNotHasKey('again', $theirs);
        $this->assertSame('completed', $theirs['objectives']['touch']['status']);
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
            $this->assertSame(['contributed' => [], 'room' => [], 'collect' => []], $with['shared'], $name);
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
    /**
     * Stage 2: the log pile, a room collect task "stack three logs in the pit" (collect into a zone, count 3).
     *
     * @param array $stack extra fields of the task (credit, scope)
     * @return array the graph
     */
    private static function pit(array $stack = []): array {
        return [
            'schema' => 'vrroom-graph/1',
            'objectives' => [
                $stack + ['id' => 'stack', 'type' => 'collect', 'title' => 'Stack three logs in the pit', 'targets' => ['log'],
                    'into' => 'pit', 'count' => 3, 'points' => 1, 'required' => true, 'scope' => 'room'],
            ],
            'rules' => [],
        ];
    }

    /**
     * A log taken one second before and put in the pit at a second, by this attempt (by null) or another.
     *
     * @param float $t seconds into this attempt (the delivery)
     * @param string $piece the log
     * @param string|null $by the other attempt, or null for this attempt's own events
     * @return array[] the took and carried events
     */
    private static function deliver(float $t, string $piece, ?string $by = null): array {
        $extra = $by === null ? [] : ['by' => $by];
        return [
            ['verb' => 'took', 'type' => 'object', 'id' => 'log', 'related' => $piece, 'scene' => null, 'fraction' => null,
                't' => $t - 1] + $extra,
            ['verb' => 'carried', 'type' => 'zone', 'id' => 'pit', 'related' => $piece, 'scene' => null,
                'fraction' => null, 't' => $t] + $extra,
        ];
    }

    /**
     * Evaluate the log pile with a shared option.
     *
     * @param array $shared the shared option's present, sessions and others
     * @param array $events this attempt's own events
     * @param float $now evaluate up to this second
     * @param array $stack extra fields of the task
     * @return evaluation_result
     */
    private static function collect_with(array $shared, array $events, float $now, array $stack = []): evaluation_result {
        $option = $shared + ['meters' => [], 'objectives' => ['stack'], 'present' => [], 'sessions' => [], 'others' => [],
            'pressure' => []];
        return (new evaluator(self::pit($stack), ['now' => $now, 'shared' => $option]))->evaluate($events);
    }

    /**
     * The log pile graph is valid; a room collect needs into.
     */
    public function test_room_collect_graph(): void {
        $this->assertSame([], graph_validator::validate(self::pit()));
        $this->assertSame(['stack'], graph_validator::room_objectives(self::pit()));
        $this->assertSame([], graph_validator::room_objectives(self::pit(['scope' => 'personal'])));
    }

    /**
     * Credit: B's three logs (at 2, 11, 21) reach the room's count while A is present. A, who put none in, earns nothing
     * (credit contributed); A, who put one in at 4, earns it when the count reaches 3 at 11; A, who puts one in at 23
     * after the count was reached, earns it then; with credit present, A earns it at 21 without a log.
     */
    public function test_room_collect_credit(): void {
        $others = array_merge(
            self::deliver(2, 'log#1', 'a2'),
            self::deliver(11, 'log#1', 'a2'),
            self::deliver(21, 'log#1', 'a2')
        );
        $room = ['present' => [[0, 100]], 'sessions' => [[0, 100]], 'others' => $others];

        $freerider = self::collect_with($room, [], 30.0);
        $this->assertSame(evaluator::OBJECTIVE_AVAILABLE, $freerider->objectives['stack']['status']);
        $this->assertSame(['stack' => 3], $freerider->shared['collect']);
        $this->assertSame([], $freerider->shared['contributed']);

        $helper = self::collect_with($room, self::deliver(4, 'log#2'), 15.0);
        $this->assertSame(evaluator::OBJECTIVE_COMPLETED, $helper->objectives['stack']['status']);
        $this->assertSame(['stack' => 3], $helper->shared['collect']);
        $this->assertSame(['stack'], $helper->shared['contributed']);
        $before = self::collect_with($room, self::deliver(4, 'log#2'), 10.0);
        $this->assertSame(evaluator::OBJECTIVE_AVAILABLE, $before->objectives['stack']['status']);
        $this->assertSame(['stack' => 2], $before->shared['collect']);

        $late = self::collect_with($room, self::deliver(23, 'log#2'), 30.0);
        $this->assertSame(evaluator::OBJECTIVE_COMPLETED, $late->objectives['stack']['status']);
        $this->assertSame(['stack' => 4], $late->shared['collect']);

        $present = self::collect_with($room, [], 30.0, ['credit' => 'present']);
        $this->assertSame(evaluator::OBJECTIVE_COMPLETED, $present->objectives['stack']['status']);
    }

    /**
     * Leaving keeps the count reached: A leaves at 15 with the room's 2; A's own log at 21 makes 3 (alone, a room of
     * one: completed); B's log at 30 adds to the room's count, not A's.
     */
    public function test_room_collect_leave_keeps_count(): void {
        $others = array_merge(
            self::deliver(2, 'log#1', 'a2'),
            self::deliver(11, 'log#1', 'a2'),
            self::deliver(30, 'log#1', 'a2')
        );
        $room = ['present' => [[0, 15]], 'sessions' => [[0, 100]], 'others' => $others];
        $left = self::collect_with($room, [], 20.0);
        $this->assertSame(evaluator::OBJECTIVE_AVAILABLE, $left->objectives['stack']['status']);

        $own = self::collect_with($room, self::deliver(21, 'log#2'), 35.0);
        $this->assertSame(evaluator::OBJECTIVE_COMPLETED, $own->objectives['stack']['status']);
        $this->assertSame(['stack' => 3], $own->shared['collect']);
        $this->assertSame([], $own->shared['contributed']);
    }

    /**
     * Joining mid-way takes the room's count: A's own log alone at 4 is not added; at 20 A has the room's 2; B's third
     * at 30 reaches 3, which waits for A's contribution; A's log at 40 makes 4 and completes it.
     */
    public function test_room_collect_join_takes_room_count(): void {
        $others = array_merge(
            self::deliver(2, 'log#1', 'a2'),
            self::deliver(11, 'log#1', 'a2'),
            self::deliver(30, 'log#1', 'a2')
        );
        $room = ['present' => [[20, 100]], 'sessions' => [[0, 100]], 'others' => $others];
        $events = array_merge(self::deliver(4, 'log#2'), self::deliver(40, 'log#2'));

        // At 35 s only the events so far: the own delivery at 4 s (alone) and none since joining.
        $joined = self::collect_with($room, self::deliver(4, 'log#2'), 35.0);
        $this->assertSame(evaluator::OBJECTIVE_AVAILABLE, $joined->objectives['stack']['status']);
        $this->assertSame(['stack' => 3], $joined->shared['collect']);
        $this->assertSame([], $joined->shared['contributed']);

        $helped = self::collect_with($room, $events, 45.0);
        $this->assertSame(evaluator::OBJECTIVE_COMPLETED, $helped->objectives['stack']['status']);
        $this->assertSame(['stack' => 4], $helped->shared['collect']);
    }

    /**
     * A new session starts its count at 0: B's two logs in the first session do not carry into the second.
     */
    public function test_room_collect_new_session_starts_at_zero(): void {
        $others = array_merge(
            self::deliver(2, 'log#1', 'a2'),
            self::deliver(11, 'log#1', 'a2'),
            self::deliver(32, 'log#1', 'a2')
        );
        $room = ['present' => [[0, 15], [30, 100]], 'sessions' => [[0, 15], [30, 100]], 'others' => $others];
        $first = self::collect_with($room, [], 14.0);
        $this->assertSame(['stack' => 2], $first->shared['collect']);
        $second = self::collect_with($room, [], 35.0);
        $this->assertSame(['stack' => 1], $second->shared['collect']);
        $this->assertSame(evaluator::OBJECTIVE_AVAILABLE, $second->objectives['stack']['status']);
        // Between sessions there is no room count.
        $between = self::collect_with($room, [], 20.0);
        $this->assertSame([], $between->shared['collect']);
    }

    /**
     * Another attempt's delivery of a piece it never took does not count, even when someone else took it.
     */
    public function test_room_collect_never_taken_refused(): void {
        $others = [
            ['verb' => 'took', 'type' => 'object', 'id' => 'log', 'related' => 'log#1', 't' => 1, 'by' => 'a2'],
            ['verb' => 'carried', 'type' => 'zone', 'id' => 'pit', 'related' => 'log#1', 't' => 2, 'by' => 'a3'],
            ['verb' => 'carried', 'type' => 'zone', 'id' => 'pit', 'related' => 'log#5', 't' => 3, 'by' => 'a3'],
        ];
        $result = self::collect_with(['present' => [[0, 100]], 'sessions' => [[0, 100]], 'others' => $others], [], 5.0);
        $this->assertSame(['stack' => 0], $result->shared['collect']);
    }

    /**
     * A log laid in the bucket's goal: said once, in the run of the one who laid it; for the others it only counts on the
     * room's meter, once each time it was taken and laid there.
     */
    public function test_laid_wrong_said_once_in_a_room(): void {
        $graph = self::graph();
        $graph['rules'] = [
            ['id' => 'log', 'on' => ['on' => 'carried_into', 'object' => 'log', 'zone' => 'pit'],
                'actions' => [['do' => 'say', 'text' => 'Good']]],
            ['id' => 'bucket', 'on' => ['on' => 'carried_into', 'object' => 'bucket', 'zone' => 'well'],
                'actions' => [['do' => 'say', 'text' => 'Good']]],
            ['id' => 'wrong', 'once' => false, 'on' => ['on' => 'laid_wrong'],
                'actions' => [['do' => 'say', 'text' => 'Not there'], ['do' => 'meter_add', 'meter' => 'fire', 'amount' => 20]]],
        ];
        $this->assertSame([], graph_validator::validate($graph));
        $lay = fn(float $t, ?string $by) => array_map(
            fn(array $event): array => $event['verb'] === 'carried' ? ['id' => 'well'] + $event : $event,
            self::deliver($t, 'log#1', $by)
        );
        $run = fn(array $own, array $others) => (new evaluator($graph, ['timepressure' => 0.0, 'now' => 10.0,
            'shared' => ['meters' => ['fire'], 'objectives' => ['build'], 'present' => [[0, 100]], 'sessions' => [[0, 100]],
                'others' => $others, 'pressure' => []]]))->evaluate($own);
        $said = fn($result): array => array_column(array_filter($result->effects, fn($e) => $e['do'] === 'say'), 'text');

        $mine = $run($lay(2, null), []);
        $this->assertSame(['Not there'], $said($mine));
        $theirs = $run([], array_merge($lay(2, 'a2'), $lay(4, 'a2')));
        $this->assertSame([], $said($theirs));
        $this->assertEqualsWithDelta($mine->shared['room']['fire'], $theirs->shared['room']['fire'], 0.001);
        $this->assertGreaterThan($run([], [])->shared['room']['fire'], $theirs->shared['room']['fire']);
    }

    /**
     * min_interval is kept per other attempt: B's second log 2 s after its first is refused, C's log at the same second
     * counts, and B's third, 5 s after its first counted one, counts.
     */
    public function test_room_collect_min_interval_per_by(): void {
        $others = array_merge(
            self::deliver(2, 'log#1', 'a2'),
            self::deliver(4, 'log#1', 'a2'),
            self::deliver(4, 'log#3', 'a3'),
            self::deliver(7, 'log#1', 'a2')
        );
        $room = ['present' => [[0, 100]], 'sessions' => [[0, 100]], 'others' => $others];
        $this->assertSame(['stack' => 2], self::collect_with($room, [], 5.0)->shared['collect']);
        $this->assertSame(['stack' => 3], self::collect_with($room, [], 8.0)->shared['collect']);
    }

    /**
     * Inert unless used: a graph whose collect has no scope gives no room task, and an option naming no room collect (a
     * collect without into, an unknown id) leaves the run exactly as today.
     */
    public function test_room_collect_inert_unless_used(): void {
        $this->assertSame([], graph_validator::room_objectives(self::pit(['scope' => null])));
        $events = array_merge(self::deliver(2, 'log#1'), self::deliver(9, 'log#1'));
        $graph = self::pit(['scope' => 'personal']);
        $today = json_encode((new evaluator($graph, ['now' => 10.0]))->evaluate($events)->to_array());
        foreach ([[], ['objectives' => []], ['objectives' => ['nope'], 'present' => [[0, 100]]]] as $k => $shared) {
            $with = (new evaluator($graph, ['now' => 10.0, 'shared' => $shared]))->evaluate($events)->to_array();
            $this->assertSame($today, json_encode($with), "case {$k}");
        }
        $fixture = json_decode(
            file_get_contents(__DIR__ . '/../../fixtures/graph/collect_n_of_set.json'),
            true,
            512,
            JSON_THROW_ON_ERROR
        );
        $ids = array_column($fixture['graph']['objectives'], 'id');
        $plain = json_encode((new evaluator($fixture['graph'], $fixture['options'] ?? []))->evaluate($fixture['events'])
            ->to_array());
        $listed = (new evaluator($fixture['graph'], ($fixture['options'] ?? []) + ['shared' => ['objectives' => $ids,
            'present' => [[0, 100]], 'sessions' => [[0, 100]]]]))->evaluate($fixture['events'])->to_array();
        $this->assertSame($plain, json_encode($listed), 'a collect without into is never a room count');
    }
}
