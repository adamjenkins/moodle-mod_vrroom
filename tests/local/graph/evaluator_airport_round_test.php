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
 * Tests of the server's replay for the airport round (DESIGN-airport-round §3-§5): time_reached at the attempt's own
 * scaled second, conversation endings refused when no start that held could lead to them, house rules in force only
 * from their from; and an old room evaluated exactly as before.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(evaluator::class)]
final class evaluator_airport_round_test extends \basic_testcase {
    /**
     * The airport's room: a clock (boarding at 8 minutes, departure at 12, a deadline), a gate agent whose dialogue
     * starts by condition, a person with an old string start, and the security and no-return house rules.
     *
     * @return array[] scene documents
     */
    private static function scenes(): array {
        return [[
            'id' => 'airport',
            'clock' => ['times' => ['boarding' => 8, 'departure' => 12], 'deadlines' => ['departure']],
            'characters' => [
                ['id' => 'c-gate', 'dialogue' => [
                    'start' => [
                        ['when' => ['objective' => 'checked'], 'line' => 'board'],
                        ['when' => ['time' => 'boarding', 'is' => 'after'], 'line' => 'late'],
                        ['line' => 'hello'],
                    ],
                    'lines' => [
                        'board' => ['text' => 'Boarding pass?', 'replies' => [['text' => 'Here.', 'end' => 'Ready_to_board']]],
                        'late' => ['text' => 'Hurry.', 'replies' => [['text' => 'Coming.', 'next' => 'board']]],
                        'hello' => ['text' => 'Hello.', 'replies' => [['text' => 'Bye.', 'end' => 'Not_yet']]],
                    ],
                ]],
                ['id' => 'c-old', 'dialogue' => [
                    'start' => 'a',
                    'lines' => [
                        'a' => ['text' => 'Hi.', 'replies' => [['text' => 'OK.', 'end' => 'Done']]],
                        'x' => ['text' => 'Never said.', 'replies' => [['text' => 'Hm.', 'end' => 'Hidden']]],
                    ],
                ]],
            ],
            'houserules' => [
                ['id' => 'hr-security', 'zone' => 'airside', 'until' => [['object' => 'scanner']]],
                ['id' => 'hr-no-return', 'zone' => 'landside', 'from' => [['rule' => 'hr-security']], 'until' => []],
            ],
        ]];
    }

    /**
     * The airport's tasks: check in, be ready to board, the other endings; missing the flight fails the attempt, and the
     * gate agent calls boarding (every time the rule is reached; the time itself comes once).
     *
     * @return array the graph
     */
    private static function graph(): array {
        $task = fn(string $id, string $target) => ['id' => $id, 'type' => 'interact', 'title' => $id, 'target' => $target,
            'points' => 1];
        return [
            'schema' => 'vrroom-graph/1',
            'objectives' => [
                $task('checked', 'desk'),
                $task('ready', 'c-gate-Ready_to_board'),
                $task('notyet', 'c-gate-Not_yet'),
                $task('hidden', 'c-old-Hidden'),
            ],
            'rules' => [
                ['id' => 'r-missed', 'on' => ['on' => 'time_reached', 'time' => 'departure'],
                    'actions' => [['do' => 'fail_attempt', 'reason' => 'You missed your flight']]],
                ['id' => 'r-boarding', 'on' => ['on' => 'time_reached', 'time' => 'boarding'], 'once' => false,
                    'actions' => [['do' => 'say', 'character' => 'c-gate', 'text' => 'Now boarding']]],
            ],
        ];
    }

    /**
     * An event at a second of the attempt.
     *
     * @param string $verb The verb.
     * @param string $type The object type.
     * @param string $id The object id.
     * @param float $t Seconds into the attempt.
     * @return array the event
     */
    private static function event(string $verb, string $type, string $id, float $t): array {
        return ['verb' => $verb, 'type' => $type, 'id' => $id, 'scene' => 'airport', 'fraction' => null, 't' => $t];
    }

    /**
     * The evaluator for the airport, at a time pressure (0..1) and evaluated up to a moment.
     *
     * @param float $pressure Time pressure, 0..1.
     * @param float|null $now Seconds into the attempt to evaluate up to, or null for the last event.
     * @return evaluator
     */
    private static function airport(float $pressure = 1.0, ?float $now = null): evaluator {
        return new evaluator(self::graph(), ['timepressure' => $pressure, 'now' => $now,
            'room' => evaluator::room_options(self::scenes()) + ['activities' => []]]);
    }

    /**
     * The test's graph is valid with the rooms (its time names are the clock's), and a time the clock lacks is refused.
     */
    public function test_graph_is_valid(): void {
        $this->assertSame([], graph_validator::validate(self::graph(), self::scenes()));
        $graph = self::graph();
        $graph['rules'][0]['on']['time'] = 'lunch';
        $this->assertSame(['rules[0].on.time "lunch" is not a time of any room\'s clock'], graph_validator::validate(
            $graph,
            self::scenes()
        ));
        // Without the rooms only the shape of the name is checked.
        $this->assertSame([], graph_validator::validate($graph));
        $graph['rules'][0]['on']['time'] = 'Lunch time';
        $this->assertSame(['rules[0].on.time must be the name of a time of the room clock'], graph_validator::validate($graph));
    }

    /**
     * time_reached fires at the scaled second: departure (12 minutes) at 720 s with time pressure 100, at 1440 s with 50;
     * a deadline never comes with time pressure 0; boarding, not a deadline, still comes at 480 s then.
     */
    public function test_time_reached_at_the_scaled_second(): void {
        $this->assertNull(self::airport(1.0, 719.0)->evaluate([])->failed);
        $this->assertSame('You missed your flight', self::airport(1.0, 720.0)->evaluate([])->failed);
        $this->assertNull(self::airport(0.5, 1439.0)->evaluate([])->failed);
        $this->assertSame('You missed your flight', self::airport(0.5, 1440.0)->evaluate([])->failed);
        $off = self::airport(0.0, 100000.0)->evaluate([]);
        $this->assertNull($off->failed);
        $this->assertCount(1, $off->effects);
        $this->assertSame('Now boarding', $off->effects[0]['text']);
        $this->assertSame([], self::airport(0.0, 479.0)->evaluate([])->effects);

        // In the events' own timeline: what came before departure counts, what came after it does not.
        $result = self::airport(1.0)->evaluate([
            self::event('interacted', 'object', 'desk', 700),
            self::event('interacted', 'object', 'c-gate-Ready_to_board', 721),
        ]);
        $this->assertSame('You missed your flight', $result->failed);
        $this->assertSame([evaluator::STATUS_APPLIED, evaluator::STATUS_IGNORED], $result->eventstatus);
        $this->assertSame(evaluator::OBJECTIVE_COMPLETED, $result->objectives['checked']['status']);
        $this->assertSame(evaluator::OBJECTIVE_AVAILABLE, $result->objectives['ready']['status']);
    }

    /**
     * Boarding ends the attempt (end_attempt): it is ended, not failed, and nothing after it counts. The "missed" rule's
     * fail at departure never comes, in the events' timeline or evaluated long after (the boarded attempt re-entered
     * after 12 minutes was failed "You missed your flight", 2026-12-14). A finish action alone still ends nothing.
     */
    public function test_end_attempt_ends_and_no_fail_after(): void {
        $graph = self::graph();
        $graph['rules'][] = ['id' => 'r-boarded', 'on' => ['on' => 'objective_completed', 'objective' => 'ready'],
            'actions' => [['do' => 'end_attempt'], ['do' => 'fail_attempt', 'reason' => 'In the same rule']]];
        $this->assertSame([], graph_validator::validate($graph, self::scenes()));
        $airport = fn(?float $now) => new evaluator($graph, ['timepressure' => 1.0, 'now' => $now,
            'room' => evaluator::room_options(self::scenes()) + ['activities' => []]]);
        $events = [
            self::event('interacted', 'object', 'desk', 100),
            self::event('interacted', 'object', 'c-gate-Ready_to_board', 500),
            self::event('interacted', 'object', 'c-gate-Not_yet', 600),
        ];
        foreach ([null, 721.0, 5000.0] as $now) {
            $result = $airport($now)->evaluate($events);
            $this->assertTrue($result->ended);
            $this->assertNull($result->failed);
            $statuses = [evaluator::STATUS_APPLIED, evaluator::STATUS_APPLIED, evaluator::STATUS_IGNORED];
            $this->assertSame($statuses, $result->eventstatus);
            $this->assertSame(evaluator::OBJECTIVE_AVAILABLE, $result->objectives['notyet']['status']);
            $this->assertSame(2.0, $result->earnedpoints);
            $this->assertTrue($result->to_array()['ended']);
        }
        // Without end_attempt the same walk is failed at departure, as before.
        $this->assertFalse(self::airport(1.0, 721.0)->evaluate($events)->ended);
        $this->assertSame('You missed your flight', self::airport(1.0, 721.0)->evaluate($events)->failed);
    }

    /**
     * A time fires once an attempt: a house-rule reset after it does not make it fire again, though the rule that
     * answers it may fire more than once.
     */
    public function test_time_fires_once_an_attempt(): void {
        $result = self::airport(1.0, 600.0)->evaluate([
            self::event('entered', 'rule', 'hr-security', 470),
            self::event('reset', 'rule', 'hr-security', 500),
            self::event('entered', 'rule', 'hr-security', 550),
        ]);
        $this->assertSame(['Now boarding'], array_column($result->effects, 'text'));
        // It fired at its own second, before the event at 500 s (the effect names that event).
        $this->assertSame(1, $result->effects[0]['event']);
    }

    /**
     * An ending reached from a start whose when did not hold is refused (stored, counted for nothing); the same ending
     * once the condition holds, or through another start entry whose condition held, counts. An ending of the last
     * (fallback) entry always counts.
     */
    public function test_ending_refused_unless_a_start_held(): void {
        $ready = self::event('interacted', 'object', 'c-gate-Ready_to_board', 60);
        $refused = self::airport()->evaluate([$ready]);
        $this->assertSame([evaluator::STATUS_REFUSED], $refused->eventstatus);
        $this->assertSame(evaluator::OBJECTIVE_AVAILABLE, $refused->objectives['ready']['status']);

        // Checked in first: the first start held.
        $checked = self::airport()->evaluate([self::event('interacted', 'object', 'desk', 30), $ready]);
        $this->assertSame([evaluator::STATUS_APPLIED, evaluator::STATUS_APPLIED], $checked->eventstatus);
        $this->assertSame(evaluator::OBJECTIVE_COMPLETED, $checked->objectives['ready']['status']);

        // Not checked in, but boarding (480 s) has come: the second start leads to the same ending.
        $this->assertSame([evaluator::STATUS_REFUSED], self::airport()->evaluate([
            self::event('interacted', 'object', 'c-gate-Ready_to_board', 479),
        ])->eventstatus);
        $late = self::airport()->evaluate([self::event('interacted', 'object', 'c-gate-Ready_to_board', 480)]);
        $this->assertSame(evaluator::OBJECTIVE_COMPLETED, $late->objectives['ready']['status']);

        // The fallback start's ending counts at any time.
        $notyet = self::airport()->evaluate([self::event('interacted', 'object', 'c-gate-Not_yet', 5)]);
        $this->assertSame(evaluator::OBJECTIVE_COMPLETED, $notyet->objectives['notyet']['status']);

        // The server's check at the moment a statement arrives says the same.
        $this->assertSame(evaluator::STATUS_REFUSED, self::airport()->classify([], $ready));

        // What the room option holds for the gate agent's endings: the when of each start that leads there (null for
        // the fallback); the old string-start dialogue is not there at all.
        $this->assertSame(
            ['c-gate-Not_yet' => [null],
                'c-gate-Ready_to_board' => [['objective' => 'checked'], ['time' => 'boarding', 'is' => 'after']]],
            evaluator::room_options(self::scenes())['starts']
        );
    }

    /**
     * A dialogue with a string start (an old one) is never refused, even for an ending its start does not reach.
     */
    public function test_string_start_never_refused(): void {
        $result = self::airport()->evaluate([self::event('interacted', 'object', 'c-old-Hidden', 5)]);
        $this->assertSame([evaluator::STATUS_APPLIED], $result->eventstatus);
        $this->assertSame(evaluator::OBJECTIVE_COMPLETED, $result->objectives['hidden']['status']);
    }

    /**
     * A house rule with a from: walking into its zone before the from holds is no strike; after it (the security rule
     * cleared by its until, or by an enforcer letting the student through), it is. A reset undoes the clearing.
     */
    public function test_house_rule_from(): void {
        $result = self::airport()->evaluate([
            self::event('entered', 'rule', 'hr-no-return', 10),
            self::event('interacted', 'object', 'scanner', 20),
            self::event('entered', 'rule', 'hr-no-return', 30),
        ]);
        $this->assertSame(1, $result->houserules['hr-no-return']['strikes']);

        // Let through by a guard instead of the scanner.
        $result = self::airport()->evaluate([
            self::event('entered', 'rule', 'hr-no-return', 10),
            self::event('interacted', 'rule', 'hr-security', 20),
            self::event('entered', 'rule', 'hr-no-return', 30),
            self::event('entered', 'rule', 'hr-no-return', 40),
        ]);
        $this->assertSame(2, $result->houserules['hr-no-return']['strikes']);

        // Taken out (the reset): the room starts again, security is to be cleared again, the landside hall is free.
        $result = self::airport()->evaluate([
            self::event('interacted', 'object', 'scanner', 20),
            self::event('entered', 'rule', 'hr-no-return', 30),
            self::event('reset', 'rule', 'hr-no-return', 31),
            self::event('entered', 'rule', 'hr-no-return', 40),
        ]);
        $this->assertSame(0, $result->houserules['hr-no-return']['strikes']);
        $this->assertSame(1, $result->houserules['hr-no-return']['resets']);

        // A rule without a from strikes from the start, as before.
        $result = self::airport()->evaluate([self::event('entered', 'rule', 'hr-security', 10)]);
        $this->assertSame(1, $result->houserules['hr-security']['strikes']);
    }

    /**
     * Old rooms (no clock, string starts, no from) give no room option, and their attempts evaluate exactly as before:
     * the same result with the option built from their scenes as without any.
     */
    public function test_old_rooms_evaluate_as_before(): void {
        $old = self::scenes();
        unset($old[0]['clock'], $old[0]['houserules'][1]['from']);
        $old[0]['characters'][0]['dialogue']['start'] = 'hello';
        $this->assertSame([], evaluator::room_options($old));
        $this->assertSame([], evaluator::room_options([]));

        $events = [
            self::event('entered', 'rule', 'hr-no-return', 10),
            self::event('interacted', 'object', 'c-gate-Ready_to_board', 60),
            self::event('interacted', 'object', 'desk', 700),
        ];
        $graph = self::graph();
        $before = (new evaluator($graph, ['timepressure' => 0.5, 'now' => 2000.0]))->evaluate($events)->to_array();
        $with = (new evaluator($graph, ['timepressure' => 0.5, 'now' => 2000.0,
            'room' => evaluator::room_options($old)]))->evaluate($events)->to_array();
        $this->assertSame($before, $with);
        $this->assertNull($with['failed']);
        $this->assertSame(1, $with['houserules']['hr-no-return']['strikes']);
        $this->assertSame(evaluator::OBJECTIVE_COMPLETED, $with['objectives']['ready']['status']);
    }
}
