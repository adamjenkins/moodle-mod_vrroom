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
// along with Moodle.  If not, see <http://www.gnu.org/licenses/>.

namespace mod_vrroom\local\graph;

/**
 * Tests of the server's replay for things students carry and show (DESIGN-carry-and-show §2-§3): items given and taken
 * by rules, the has condition in a conversation's start, replies offered by condition or by an item to show, and
 * endings refused unless one way to them held. The golden fixtures items_*.json test the same in both evaluators.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(evaluator::class)]
final class evaluator_items_test extends \basic_testcase {
    /**
     * The airport with a boarding pass: the check-in agent's ending gives it; the security officer opens on "has the
     * boarding pass"; the gate agent's "Here it is." shows it, and another reply is offered only after security.
     *
     * @return array[] scene documents
     */
    private static function scenes(): array {
        return [[
            'id' => 'airport',
            'items' => [['id' => 'boarding_pass', 'name' => 'Boarding pass', 'icon' => 'ticket']],
            'characters' => [
                ['id' => 'c-checkin', 'dialogue' => ['start' => 'hello', 'lines' => [
                    'hello' => ['text' => 'Where to?', 'replies' => [['text' => 'Edinburgh.', 'end' => 'Checked_in']]],
                ]]],
                ['id' => 'c-security', 'dialogue' => [
                    'start' => [['when' => ['has' => 'boarding_pass'], 'line' => 'hello'], ['line' => 'no_pass']],
                    'lines' => [
                        'hello' => ['text' => 'Trays here.', 'replies' => [['text' => 'Done.', 'end' => 'Through_security']]],
                        'no_pass' => ['text' => 'Boarding pass?', 'replies' => [['text' => 'Not yet.', 'end' => 'Check_in_first']]],
                    ],
                ]],
                ['id' => 'c-gate', 'dialogue' => ['start' => 'hello', 'lines' => [
                    'hello' => ['text' => 'Boarding pass, please.', 'replies' => [
                        ['text' => 'Here it is.', 'show' => 'boarding_pass', 'next' => 'seat'],
                        ['text' => 'I lost it.', 'next' => 'lost'],
                    ]],
                    'seat' => ['text' => 'Seat 14A.', 'replies' => [
                        ['text' => 'Thanks.', 'end' => 'Ready_to_board'],
                        ['text' => 'Can I sit with my friend?', 'when' => ['ending' => 'c-security-Through_security'],
                            'end' => 'Seat_changed'],
                    ]],
                    'lost' => ['text' => 'Your passport, then.', 'replies' => [['text' => 'Here.', 'next' => 'seat']]],
                ]]],
                ['id' => 'c-old', 'dialogue' => ['start' => 'a', 'lines' => [
                    'a' => ['text' => 'Hi.', 'replies' => [['text' => 'OK.', 'end' => 'Done']]],
                ]]],
            ],
        ]];
    }

    /**
     * The tasks, and the rule that gives the boarding pass at check-in.
     *
     * @return array the graph
     */
    private static function graph(): array {
        $task = fn(string $id, string $target) => ['id' => $id, 'type' => 'interact', 'title' => $id, 'target' => $target,
            'points' => 1];
        return [
            'schema' => 'vrroom-graph/1',
            'objectives' => [
                $task('checkin', 'c-checkin-Checked_in'),
                $task('security', 'c-security-Through_security'),
                $task('ready', 'c-gate-Ready_to_board'),
                $task('seat', 'c-gate-Seat_changed'),
            ],
            'rules' => [
                ['id' => 'r-pass', 'on' => ['on' => 'event', 'verb' => 'interacted', 'type' => 'object',
                    'id' => 'c-checkin-Checked_in'], 'actions' => [['do' => 'give', 'item' => 'boarding_pass']]],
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
     * The evaluator for the airport.
     *
     * @return evaluator
     */
    private static function airport(): evaluator {
        return new evaluator(self::graph(), ['room' => evaluator::room_options(self::scenes()) + ['activities' => []]]);
    }

    /**
     * The graph is valid with the rooms.
     */
    public function test_graph_is_valid(): void {
        $this->assertSame([], graph_validator::validate(self::graph(), self::scenes()));
    }

    /**
     * The ways to each ending: the security officer's by its start (has the boarding pass, or none for the fallback);
     * the gate agent's by its replies (showing the pass, or the way round through "I lost it", which needs nothing;
     * changing seat also needs security done). A dialogue with no condition anywhere is not there.
     */
    public function test_room_option_ways(): void {
        $starts = evaluator::room_options(self::scenes())['starts'];
        $this->assertSame([['has' => 'boarding_pass']], $starts['c-security-Through_security']);
        $this->assertSame([null], $starts['c-security-Check_in_first']);
        // Showing the pass, or the way round with none: the way with none is all that is kept, as it always holds.
        $this->assertSame([null], $starts['c-gate-Ready_to_board']);
        $this->assertSame([['ending' => 'c-security-Through_security']], $starts['c-gate-Seat_changed']);
        $this->assertArrayNotHasKey('c-old-Done', $starts);
        $this->assertArrayNotHasKey('c-checkin-Checked_in', $starts);
        $this->assertNull(evaluator::dialogue_paths(self::scenes()[0]['characters'][0]['dialogue']));
    }

    /**
     * The security officer's start is "has the boarding pass" (instead of "reached the check-in ending"): going through
     * security before checking in is refused; once the check-in agent's ending has given the pass, it counts.
     */
    public function test_has_in_a_start(): void {
        $through = self::event('interacted', 'object', 'c-security-Through_security', 20);
        $early = self::airport()->evaluate([$through]);
        $this->assertSame([evaluator::STATUS_REFUSED], $early->eventstatus);
        $this->assertSame([], $early->items);

        $result = self::airport()->evaluate([self::event('interacted', 'object', 'c-checkin-Checked_in', 10), $through]);
        $this->assertSame([evaluator::STATUS_APPLIED, evaluator::STATUS_APPLIED], $result->eventstatus);
        $this->assertSame(['boarding_pass'], $result->items);
        $this->assertSame(evaluator::OBJECTIVE_COMPLETED, $result->objectives['security']['status']);
    }

    /**
     * A reply offered only by condition: its ending is refused while the condition did not hold, and counts once it
     * does; showing an item needs it held.
     */
    public function test_reply_conditions(): void {
        $seat = self::event('interacted', 'object', 'c-gate-Seat_changed', 30);
        $this->assertSame([evaluator::STATUS_REFUSED], self::airport()->evaluate([$seat])->eventstatus);
        $this->assertSame(evaluator::STATUS_REFUSED, self::airport()->classify([], $seat));

        $result = self::airport()->evaluate([
            self::event('interacted', 'object', 'c-checkin-Checked_in', 10),
            self::event('interacted', 'object', 'c-security-Through_security', 20),
            self::event('showed', 'item', 'boarding_pass', 25),
            $seat,
        ]);
        $this->assertSame(
            [evaluator::STATUS_APPLIED, evaluator::STATUS_APPLIED, evaluator::STATUS_IGNORED, evaluator::STATUS_APPLIED],
            $result->eventstatus
        );
        $this->assertSame(evaluator::OBJECTIVE_COMPLETED, $result->objectives['seat']['status']);

        // Shown with no pass held: refused.
        $this->assertSame(
            [evaluator::STATUS_REFUSED],
            self::airport()->evaluate([self::event('showed', 'item', 'boarding_pass', 5)])->eventstatus
        );
    }

    /**
     * A show reply on the only way to an ending makes the ending need the item shown (server-only "shown": an accepted
     * showed since the last reset), not held, since a rule on the showed may take it back first.
     */
    public function test_show_needs_shown(): void {
        $dialogue = ['start' => 'a', 'lines' => [
            'a' => ['text' => 'Ticket?', 'replies' => [['text' => 'Here.', 'show' => 'ticket', 'end' => 'In']]],
        ]];
        $this->assertSame(
            ['endings' => ['In' => [['shown' => 'ticket']]], 'overflow' => false],
            evaluator::dialogue_paths($dialogue)
        );
    }

    /**
     * Showing an item that a rule then takes back still lets the conversation end (bug found by the stage 2 build,
     * 2026-12-14: a show reply's way needed the item held at the ending, after the rule on showed had taken it, so the
     * ending was refused). Without a show the ending is refused; a showed refused (not held) does not count; a reset
     * forgets what was shown.
     */
    public function test_shown_then_taken_back(): void {
        $scenes = [[
            'id' => 'airport',
            'items' => [['id' => 'boarding_pass', 'name' => 'Boarding pass']],
            'characters' => [['id' => 'c-gate', 'dialogue' => ['start' => 'hello', 'lines' => [
                'hello' => ['text' => 'Boarding pass, please.', 'replies' => [
                    ['text' => 'Here it is.', 'show' => 'boarding_pass', 'end' => 'Boarded'],
                ]],
            ]]]],
        ]];
        $graph = ['schema' => 'vrroom-graph/1', 'objectives' => [], 'rules' => [
            ['id' => 'r-give', 'on' => ['on' => 'start'], 'actions' => [['do' => 'give', 'item' => 'boarding_pass']]],
            ['id' => 'r-keep', 'on' => ['on' => 'event', 'verb' => 'showed', 'type' => 'item', 'id' => 'boarding_pass'],
                'actions' => [['do' => 'take', 'item' => 'boarding_pass']]],
        ]];
        $run = fn(array $events) => (new evaluator($graph, ['room' => evaluator::room_options($scenes)
            + ['activities' => []]]))->evaluate($events);
        $shown = self::event('showed', 'item', 'boarding_pass', 5);
        $boarded = self::event('interacted', 'object', 'c-gate-Boarded', 6);

        // Neither counts toward a task here (ignored), but the ending is not refused.
        $result = $run([$shown, $boarded]);
        $this->assertSame([evaluator::STATUS_IGNORED, evaluator::STATUS_IGNORED], $result->eventstatus);
        $this->assertSame([], $result->items);

        $this->assertSame([evaluator::STATUS_REFUSED], $run([$boarded])->eventstatus);
        // Shown twice: the second is refused (taken back), and the ending still counts by the first.
        $this->assertSame(
            [evaluator::STATUS_IGNORED, evaluator::STATUS_REFUSED, evaluator::STATUS_IGNORED],
            $run([$shown, self::event('showed', 'item', 'boarding_pass', 5.5), $boarded])->eventstatus
        );
    }

    /**
     * Ways are kept apart up to MAX_PATHS; a dialogue with more (by their conditions) says so (scene_validator refuses
     * it), and its first MAX_PATHS ways are still kept.
     */
    public function test_too_many_ways(): void {
        $lines = [];
        for ($i = 0; $i < 6; $i++) {
            $next = $i === 5 ? ['end' => 'Out'] : ['next' => 'l' . ($i + 1)];
            $lines['l' . $i] = ['text' => 'Line ' . $i, 'replies' => [
                ['text' => 'A', 'when' => ['objective' => 'a' . $i]] + $next,
                ['text' => 'B', 'when' => ['objective' => 'b' . $i]] + $next,
            ]];
        }
        $paths = evaluator::dialogue_paths(['start' => 'l0', 'lines' => $lines]);
        $this->assertTrue($paths['overflow']);
        $this->assertCount(evaluator::MAX_PATHS, $paths['endings']['Out']);

        // Five such lines make 32 ways: all kept.
        unset($lines['l5']);
        $lines['l4']['replies'][0] = ['text' => 'A', 'when' => ['objective' => 'a4'], 'end' => 'Out'];
        $lines['l4']['replies'][1] = ['text' => 'B', 'when' => ['objective' => 'b4'], 'end' => 'Out'];
        $paths = evaluator::dialogue_paths(['start' => 'l0', 'lines' => $lines]);
        $this->assertFalse($paths['overflow']);
        $this->assertCount(32, $paths['endings']['Out']);
    }
}
