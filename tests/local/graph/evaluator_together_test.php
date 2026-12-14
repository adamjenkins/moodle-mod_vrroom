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
 * Tests of together (DESIGN-shared-state, "Stage 4 contract, part 1"): a task or trigger that holds when enough people
 * use its objects or carry into its zones within a few seconds of each other, this attempt one of them.
 *
 * The rods table: "Both of you put a rod on the mat at once" (a together task on the mat zone, 2 people within 3 s);
 * two levers pulled together open the box (a together trigger that unlocks the bonus task); greet at the door.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(evaluator::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(graph_validator::class)]
final class evaluator_together_test extends \basic_testcase {
    /** @var array A live room this attempt is present in from second 0 to 100. */
    private const LIVE = ['present' => [[0, 100]], 'sessions' => [[0, 100]], 'pressure' => [[0, 1.0]]];

    /**
     * The rods table graph.
     *
     * @param array $rules extra rules
     * @return array
     */
    private static function table(array $rules = []): array {
        return [
            'schema' => 'vrroom-graph/1',
            'hidden' => [],
            'meters' => [['id' => 'cheer', 'name' => 'Cheer', 'start' => 0, 'min' => 0, 'max' => 100]],
            'objectives' => [
                ['id' => 'greet', 'title' => 'Greet', 'type' => 'interact', 'target' => 'door', 'points' => 1,
                    'required' => true],
                ['id' => 'both', 'title' => 'Both of you put a rod on the mat at once', 'type' => 'together',
                    'zones' => ['mat'], 'people' => 2, 'within' => 3, 'points' => 2, 'required' => true],
                ['id' => 'bonus', 'title' => 'Open the box', 'type' => 'interact', 'target' => 'box', 'points' => 1,
                    'unlock' => ['after' => ['greet', 'both']]],
            ],
            'rules' => $rules,
        ];
    }

    /**
     * A rod carried onto the mat.
     *
     * @param float $t seconds into the attempt
     * @param string|null $by another attempt, or null for this attempt's own
     * @return array
     */
    private static function rod(float $t, ?string $by = null): array {
        return ['verb' => 'carried', 'type' => 'zone', 'id' => 'mat', 'scene' => 's', 'fraction' => null, 't' => $t,
            'related' => 'rod#' . (int)$t] + ($by === null ? [] : ['by' => $by]);
    }

    /**
     * An object used.
     *
     * @param string $id object id
     * @param float $t seconds into the attempt
     * @param string|null $by another attempt, or null for this attempt's own
     * @return array
     */
    private static function use(string $id, float $t, ?string $by = null): array {
        return ['verb' => 'interacted', 'type' => 'object', 'id' => $id, 'scene' => 's', 'fraction' => null, 't' => $t]
            + ($by === null ? [] : ['by' => $by]);
    }

    /**
     * Evaluate the table.
     *
     * @param array $events this attempt's events
     * @param array|null $others the others' events in a live room; null: no shared option (alone)
     * @param array $rules extra rules
     * @param array $options extra options
     * @return evaluation_result
     */
    private static function room(array $events, ?array $others, array $rules = [], array $options = []): evaluation_result {
        if ($others !== null) {
            $options['shared'] = self::LIVE + ['meters' => [], 'objectives' => [], 'others' => $others];
        }
        return (new evaluator(self::table($rules), $options + ['now' => 60.0]))->evaluate($events);
    }

    /**
     * The table and its together parts validate; bad ones are named.
     */
    public function test_validation(): void {
        $this->assertSame([], graph_validator::validate(self::table([
            ['id' => 'levers', 'on' => ['on' => 'together', 'objects' => ['lever1', 'lever2']],
                'actions' => [['do' => 'unlock', 'objective' => 'bonus']]],
        ])));
        $bad = self::table([['id' => 'r', 'on' => ['on' => 'together', 'people' => 9, 'within' => 0],
            'actions' => [['do' => 'unlock', 'objective' => 'bonus']]]]);
        $bad['objectives'][1]['zones'] = ['mat', 'mat'];
        $errors = graph_validator::validate($bad);
        $this->assertContains('objectives[1].zones must be a non-empty array of distinct ids', $errors);
        $this->assertContains('rules[0].on needs objects or zones: what the people use together', $errors);
        $this->assertContains('rules[0].on.people must be a whole number of people from 2 to 8', $errors);
        $this->assertContains('rules[0].on.within must be a number of seconds from 1 to 30', $errors);
        $this->assertTrue(graph_validator::has_together(self::table()));
    }

    /**
     * This attempt puts a rod on the mat, another a second later: the task is this attempt's, and the other's part
     * completed it (each replays the group as its own).
     */
    public function test_the_other_completes_the_group(): void {
        $result = self::room([self::rod(10)], [self::rod(11, 'a2')]);
        $this->assertSame(evaluator::OBJECTIVE_COMPLETED, $result->objectives['both']['status']);
        $this->assertSame(2.0, $result->objectives['both']['earned']);
        // The other first, this attempt within the window: the same.
        $after = self::room([self::rod(12)], [self::rod(10, 'a2')]);
        $this->assertSame(evaluator::OBJECTIVE_COMPLETED, $after->objectives['both']['status']);
    }

    /**
     * Too far apart (4 s, within 3), or the same person twice, or someone else's group without this attempt: no.
     */
    public function test_not_together(): void {
        $apart = self::room([self::rod(10)], [self::rod(14, 'a2')]);
        $this->assertSame(evaluator::OBJECTIVE_AVAILABLE, $apart->objectives['both']['status']);
        $twice = self::room([self::rod(10), self::rod(11)], []);
        $this->assertSame(evaluator::OBJECTIVE_AVAILABLE, $twice->objectives['both']['status']);
        $theirs = self::room([], [self::rod(10, 'a2'), self::rod(11, 'a3')]);
        $this->assertSame(evaluator::OBJECTIVE_AVAILABLE, $theirs->objectives['both']['status']);
    }

    /**
     * Alone it never holds, unless the student "can do group tasks alone" (the teacher's override): then their part is
     * enough.
     */
    public function test_alone_and_the_override(): void {
        $alone = self::room([self::rod(10)], null);
        $this->assertSame(evaluator::OBJECTIVE_AVAILABLE, $alone->objectives['both']['status']);
        $allowed = self::room([self::rod(10)], null, [], ['groupalone' => true]);
        $this->assertSame(evaluator::OBJECTIVE_COMPLETED, $allowed->objectives['both']['status']);
    }

    /**
     * A together trigger: two levers pulled together run the rule as this attempt's own, whoever pulled last; a group of
     * three fires it once (the parts are spent by the firing).
     */
    public function test_trigger(): void {
        $rules = [
            ['id' => 'levers', 'on' => ['on' => 'together', 'objects' => ['lever1', 'lever2']], 'once' => false,
                'actions' => [['do' => 'meter_add', 'meter' => 'cheer', 'amount' => 10]]],
        ];
        $pair = self::room([self::use('lever1', 5)], [self::use('lever2', 6, 'a2')], $rules);
        $this->assertSame(10.0, $pair->meters['cheer']);
        $three = self::room([self::use('lever1', 5)], [self::use('lever2', 5.5, 'a2'), self::use('lever2', 6, 'a3')], $rules);
        $this->assertSame(10.0, $three->meters['cheer'], 'once for the group');
    }

    /**
     * A log too heavy for one (physics.needs 2): carried into the fire, it counts only when this attempt and another took it
     * since its last carry; alone, or with the other's hands before the last carry, it does not; with the override it does.
     */
    public function test_heavy_needs_two_pairs_of_hands(): void {
        $graph = ['schema' => 'vrroom-graph/1', 'hidden' => [], 'rules' => [], 'objectives' => [
            ['id' => 'log', 'title' => 'Put the log on the fire', 'type' => 'collect', 'targets' => ['log'], 'into' => 'fire',
                'count' => 1, 'points' => 1],
        ]];
        $took = fn(float $t, ?string $by = null) => ['verb' => 'took', 'type' => 'object', 'id' => 'log', 'scene' => 's',
            'fraction' => null, 't' => $t, 'related' => 'log'] + ($by === null ? [] : ['by' => $by]);
        $carried = ['verb' => 'carried', 'type' => 'zone', 'id' => 'fire', 'scene' => 's', 'fraction' => null, 't' => 20.0,
            'related' => 'log'];
        $scenes = [['props' => [['id' => 'log', 'physics' => ['needs' => 2]]]]];
        $room = evaluator::room_options($scenes);
        $this->assertSame(['log' => 2], $room['heavy']);
        $status = function (array $others, array $options = []) use ($graph, $took, $carried, $room): string {
            $options += ['room' => $room, 'now' => 60.0];
            if ($others !== []) {
                $options['shared'] = self::LIVE + ['meters' => [], 'objectives' => [], 'others' => $others];
            }
            return (new evaluator($graph, $options))->evaluate([$took(10), $carried])->objectives['log']['status'];
        };
        $this->assertSame(evaluator::OBJECTIVE_AVAILABLE, $status([]), 'alone');
        $this->assertSame(evaluator::OBJECTIVE_COMPLETED, $status([$took(11, 'a2')]), 'two pairs of hands');
        $this->assertSame(evaluator::OBJECTIVE_COMPLETED, $status([], ['groupalone' => true]), 'can do group tasks alone');
    }

    /**
     * Lifting a log together (walk 2026-12-15): each takes a piece of it, and a take is a use. The browser records an
     * interacted only at a person's first touch of a thing, and a helper's take only as took, so a group lift after the
     * first one, or with a helper, would otherwise never count.
     */
    public function test_a_take_is_a_use(): void {
        $rules = [
            ['id' => 'lift', 'on' => ['on' => 'together', 'objects' => ['log']], 'once' => false,
                'actions' => [['do' => 'meter_add', 'meter' => 'cheer', 'amount' => 10]]],
        ];
        $took = fn(float $t, ?string $by = null) => ['verb' => 'took', 'type' => 'object', 'id' => 'log', 'scene' => 's',
            'fraction' => null, 't' => $t, 'related' => 'log#2'] + ($by === null ? [] : ['by' => $by]);
        $lift = self::room([$took(10)], [$took(12, 'a2')], $rules);
        $this->assertSame(10.0, $lift->meters['cheer'], 'the helper\'s take counts');
        // Both touched the log long before (their interacted); the lift itself is two takes.
        $again = self::room([self::use('log', 1), $took(30)], [self::use('log', 2, 'a2'), $took(31, 'a2')], $rules);
        $this->assertSame(20.0, $again->meters['cheer'], 'the first touch and the later lift, each a group');
    }
}
