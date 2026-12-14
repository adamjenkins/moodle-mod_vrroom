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
 * Tests of roles (DESIGN-shared-state §6 and its stage 3 contract): who holds which role alone and in a live room, the
 * claims refused or ignored, and the tasks of other roles kept out of the grade.
 *
 * The kitchen: a cook chops (2 points, required) and gathers two herbs (1 point); a waiter serves at the table (2 points,
 * required); everyone greets at the door (1 point, required).
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(evaluator::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(evaluation_result::class)]
final class evaluator_roles_test extends \basic_testcase {
    /**
     * The kitchen graph: no room meter and no room task, only roles.
     *
     * @param array $extra top-level fields to add (roles_alone)
     * @return array the graph
     */
    private static function kitchen(array $extra = []): array {
        return $extra + [
            'schema' => 'vrroom-graph/1',
            'roles' => [
                ['id' => 'cook', 'name' => 'Cook', 'prompt' => 'You cook.', 'spot' => 'kitchen#a'],
                ['id' => 'waiter', 'name' => 'Waiter', 'max' => 1],
            ],
            'objectives' => [
                ['id' => 'chop', 'type' => 'interact', 'title' => 'Chop', 'target' => 'knife', 'points' => 2,
                    'required' => true, 'roles' => ['cook']],
                ['id' => 'gather', 'type' => 'collect', 'title' => 'Gather herbs', 'targets' => ['herb1', 'herb2'],
                    'count' => 2, 'points' => 1, 'roles' => ['cook']],
                ['id' => 'serve', 'type' => 'visit_zone', 'title' => 'Serve', 'zone' => 'table', 'points' => 2,
                    'required' => true, 'roles' => ['waiter']],
                ['id' => 'greet', 'type' => 'interact', 'title' => 'Greet', 'target' => 'door', 'points' => 1,
                    'required' => true],
            ],
            'rules' => [],
        ];
    }

    /**
     * An event at a second.
     *
     * @param string $verb verb
     * @param string $type object type
     * @param string $id object id
     * @param float $t seconds into the attempt
     * @param string|null $by another attempt ('a<id>'), or null for this attempt's own
     * @return array the event
     */
    private static function ev(string $verb, string $type, string $id, float $t, ?string $by = null): array {
        return ['verb' => $verb, 'type' => $type, 'id' => $id, 'scene' => 'kitchen', 'fraction' => null, 't' => $t]
            + ($by === null ? [] : ['by' => $by]);
    }

    /**
     * A role claim at a second.
     *
     * @param string $role role id
     * @param float $t seconds into the attempt
     * @param string|null $by another attempt, or null for this attempt's own
     * @return array the event
     */
    private static function claim(string $role, float $t, ?string $by = null): array {
        return self::ev('took_role', 'role', $role, $t, $by);
    }

    /**
     * Evaluate the kitchen.
     *
     * @param array $events this attempt's events
     * @param array|null $shared the shared option's present, sessions and others; null: no option
     * @param array $extra top-level graph fields
     * @return evaluation_result
     */
    private static function run_kitchen(array $events, ?array $shared = null, array $extra = []): evaluation_result {
        $options = ['now' => 200.0];
        if ($shared !== null) {
            $options['shared'] = $shared + ['meters' => [], 'objectives' => [], 'present' => [], 'sessions' => [],
                'others' => [], 'pressure' => []];
        }
        return (new evaluator(self::kitchen($extra), $options))->evaluate($events);
    }

    /** @var array A live room this attempt is present in from second 0 to 100. */
    private const LIVE = ['present' => [[0, 100]], 'sessions' => [[0, 100]], 'pressure' => [[0, 1.0]]];

    /**
     * The kitchen graph is valid.
     */
    public function test_graph_is_valid(): void {
        $this->assertSame([], graph_validator::validate(self::kitchen()));
        $this->assertSame([], graph_validator::validate(self::kitchen(['roles_alone' => 'one'])));
    }

    /**
     * Alone (no shared option): every role is held and every task is the student's; the grade is of all five points.
     */
    public function test_alone_holds_all(): void {
        $result = self::run_kitchen([
            self::ev('interacted', 'object', 'knife', 1),
            self::ev('entered', 'zone', 'table', 2),
            self::ev('interacted', 'object', 'door', 3),
        ]);
        $this->assertSame(['held' => ['cook', 'waiter'], 'notyours' => []], self::heldandnotyours($result->roles));
        $this->assertSame([null, true], [$result->roles['claimed'], $result->roles['alone']], 'alone, nothing taken');
        $this->assertSame(['applied', 'applied', 'applied'], $result->eventstatus);
        $this->assertSame(6.0, $result->maxpoints);
        $this->assertSame(5.0, $result->earnedpoints);
        $this->assertSame([3, 3], [$result->requireddone, $result->requiredtotal]);
        $this->assertTrue($result->allrequiredcompleted);
        $this->assertSame(['held' => ['cook', 'waiter'], 'notyours' => []], self::heldandnotyours($result->to_array()['roles']));

        // A shared option that never saw the student present: still alone, every role held.
        $never = self::run_kitchen([], ['present' => []]);
        $this->assertSame(['held' => ['cook', 'waiter'], 'notyours' => []], self::heldandnotyours($never->roles));
    }

    /**
     * roles_alone one: before a claim no role is held and every role task is locked and out of the grade; after a claim
     * of cook, cook's tasks are the student's and the waiter's are not.
     */
    public function test_roles_alone_one(): void {
        $extra = ['roles_alone' => 'one'];
        $before = self::run_kitchen([self::ev('interacted', 'object', 'knife', 1)], null, $extra);
        $this->assertSame(['held' => [], 'notyours' => ['chop', 'gather', 'serve']], self::heldandnotyours($before->roles));
        $this->assertSame(['ignored'], $before->eventstatus);
        $this->assertSame(evaluator::OBJECTIVE_LOCKED, $before->objectives['chop']['status']);
        $this->assertSame(1.0, $before->maxpoints);
        $this->assertSame([0, 1], [$before->requireddone, $before->requiredtotal]);

        $after = self::run_kitchen([
            self::claim('cook', 1),
            self::ev('interacted', 'object', 'knife', 2),
            self::ev('entered', 'zone', 'table', 3),
        ], null, $extra);
        $this->assertSame(['applied', 'applied', 'ignored'], $after->eventstatus);
        $this->assertSame(['held' => ['cook'], 'notyours' => ['serve']], self::heldandnotyours($after->roles));
        $this->assertSame(['cook', true], [$after->roles['claimed'], $after->roles['alone']], 'alone (one), cook taken');
        $this->assertSame(evaluator::OBJECTIVE_COMPLETED, $after->objectives['chop']['status']);
        $this->assertSame(evaluator::OBJECTIVE_LOCKED, $after->objectives['serve']['status']);
        $this->assertSame(4.0, $after->maxpoints);
        $this->assertSame(2.0, $after->earnedpoints);
        $this->assertSame([1, 2], [$after->requireddone, $after->requiredtotal]);
    }

    /**
     * A claim in a live room (a graph with only roles): present, only the claimed role is held; before any claim none.
     */
    public function test_claim_in_a_live_room(): void {
        $none = self::run_kitchen([], self::LIVE);
        $this->assertSame(['held' => [], 'notyours' => ['chop', 'gather', 'serve']], self::heldandnotyours($none->roles));

        $result = self::run_kitchen([self::claim('waiter', 5), self::ev('entered', 'zone', 'table', 6)], self::LIVE);
        $this->assertSame(['applied', 'applied'], $result->eventstatus);
        $this->assertSame(['held' => ['waiter'], 'notyours' => ['chop', 'gather']], self::heldandnotyours($result->roles));
        $this->assertSame(evaluator::OBJECTIVE_COMPLETED, $result->objectives['serve']['status']);
        // A role-only graph keeps the shared option, with no room meter and no room count.
        $this->assertSame(['contributed' => [], 'room' => [], 'collect' => []], $result->shared);

        // A claim of a role the graph does not have is refused.
        $unknown = self::run_kitchen([self::claim('chef', 5)], self::LIVE);
        $this->assertSame(['refused'], $unknown->eventstatus);
        $this->assertSame([], $unknown->roles['held']);
    }

    /**
     * The roles re-walk's bug (2026-12-15, cm 1316): another's refused claim was counted as the role they hold, so the role
     * they really hold looked free and this attempt was given it. Cook and waiter both have max 1 here.
     */
    public function test_others_refused_claim_keeps_their_role(): void {
        // This attempt takes cook at 5; a2 takes waiter at 6, then asks for cook at 8 (this attempt holds it: refused for
        // a2); this attempt then asks for waiter at 10: a2 still holds it, so it is refused and cook is kept.
        $result = self::run_kitchen(
            [self::claim('cook', 5), self::claim('waiter', 10)],
            self::LIVE + ['others' => [self::claim('waiter', 6, 'a2'), self::claim('cook', 8, 'a2')]]
        );
        $this->assertSame(['applied', 'refused'], $result->eventstatus);
        $this->assertSame(['cook'], $result->roles['held']);

        // A claim of a role the graph does not have leaves a2 their waiter too.
        $unknown = self::run_kitchen(
            [self::claim('waiter', 10)],
            self::LIVE + ['others' => [self::claim('waiter', 6, 'a2'), self::claim('nobody', 8, 'a2')]]
        );
        $this->assertSame(['refused'], $unknown->eventstatus);
    }

    /**
     * Another's claim carries the server's verdict on it (stored on the event when it was made): a refused one leaves
     * them their role, whatever the reason, even one their events cannot show (a part already made in a role task).
     */
    public function test_others_stored_verdict_is_read(): void {
        // Attempt a2 takes waiter at 6, then asks for cook at 8 and was refused (a part made in waiter's task): cook is free,
        // so the rules alone would take the claim as accepted. The stored verdict says a2 still holds waiter.
        $refused = self::claim('cook', 8, 'a2') + ['verdict' => 'refused'];
        $result = self::run_kitchen(
            [self::claim('waiter', 10)],
            self::LIVE + ['others' => [self::claim('waiter', 6, 'a2'), $refused]]
        );
        $this->assertSame(['refused'], $result->eventstatus);

        // An applied verdict is taken as it is, even where the rules would refuse it (a full role then).
        $applied = self::claim('waiter', 7, 'a3') + ['verdict' => 'applied'];
        $both = self::run_kitchen(
            [self::claim('cook', 10)],
            self::LIVE + ['others' => [self::claim('cook', 6, 'a2'), self::claim('waiter', 6, 'a3'),
                self::claim('cook', 8, 'a3') + ['verdict' => 'refused'], $applied]]
        );
        $this->assertSame(['refused'], $both->eventstatus, 'a2 holds cook');
    }

    /**
     * Full: max 1 and another attempt present holds the role (its last claim at or before then), so the claim is
     * refused. Accepted when the other only claims it later, when the other gave it up for another role, when this
     * attempt is not present at that moment, or when max is 0 (cook: max defaults to 1; here waiter's max is 1).
     */
    public function test_claim_refused_when_full(): void {
        $full = self::run_kitchen([self::claim('waiter', 10)], self::LIVE + ['others' => [self::claim('waiter', 5, 'a2')]]);
        $this->assertSame(['refused'], $full->eventstatus);
        $this->assertSame([], $full->roles['held']);

        // Cook's max defaults to 1 as well.
        $cook = self::run_kitchen([self::claim('cook', 10)], self::LIVE + ['others' => [self::claim('cook', 5, 'a2')]]);
        $this->assertSame(['refused'], $cook->eventstatus);

        // The other claims it only at 20: at 10 it is free.
        $later = self::run_kitchen([self::claim('waiter', 10)], self::LIVE + ['others' => [self::claim('waiter', 20, 'a2')]]);
        $this->assertSame(['applied'], $later->eventstatus);
        $this->assertSame(['waiter'], $later->roles['held']);

        // The other moved on to cook at 8: their last claim is what they hold.
        $moved = self::run_kitchen(
            [self::claim('waiter', 10)],
            self::LIVE + ['others' => [self::claim('waiter', 5, 'a2'), self::claim('cook', 8, 'a2')]]
        );
        $this->assertSame(['applied'], $moved->eventstatus);

        // This attempt is not present at 10 (only from 30): no room to be full.
        $away = self::run_kitchen(
            [self::claim('waiter', 10)],
            ['present' => [[30, 100]], 'sessions' => [[0, 100]], 'others' => [self::claim('waiter', 5, 'a2')]]
        );
        $this->assertSame(['applied'], $away->eventstatus);
        $this->assertSame(['waiter'], $away->roles['held']);

        // Max 0: any number.
        $graph = self::kitchen();
        $graph['roles'][1]['max'] = 0;
        $option = self::LIVE + ['meters' => [], 'objectives' => [], 'others' => [self::claim('waiter', 5, 'a2')]];
        $any = (new evaluator($graph, ['now' => 200.0, 'shared' => $option]))->evaluate([self::claim('waiter', 10)]);
        $this->assertSame(['applied'], $any->eventstatus);
    }

    /**
     * After a contribution to a role task (a task completed, or a collect's counted pick) a claim of another role is
     * refused; before it, a claim replaces the role and the old role's available tasks go back to locked.
     */
    public function test_claim_refused_after_contribution(): void {
        $completed = self::run_kitchen([
            self::claim('cook', 1),
            self::ev('interacted', 'object', 'knife', 2),
            self::claim('waiter', 3),
        ], self::LIVE);
        $this->assertSame(['applied', 'applied', 'refused'], $completed->eventstatus);
        $this->assertSame(['held' => ['cook'], 'notyours' => ['serve']], self::heldandnotyours($completed->roles));

        $picked = self::run_kitchen([
            self::claim('cook', 1),
            self::ev('interacted', 'object', 'herb1', 2),
            self::claim('waiter', 3),
        ], self::LIVE);
        $this->assertSame(['applied', 'applied', 'refused'], $picked->eventstatus);
        $this->assertSame(['cook'], $picked->roles['held']);

        // A task with no roles is no contribution: the role can still change, and cook's tasks are locked again.
        $replaced = self::run_kitchen([
            self::claim('cook', 1),
            self::ev('interacted', 'object', 'door', 2),
            self::claim('waiter', 3),
        ], self::LIVE);
        $this->assertSame(['applied', 'applied', 'applied'], $replaced->eventstatus);
        $this->assertSame(['held' => ['waiter'], 'notyours' => ['chop', 'gather']], self::heldandnotyours($replaced->roles));
        $this->assertSame(evaluator::OBJECTIVE_LOCKED, $replaced->objectives['chop']['status']);
        $this->assertSame(evaluator::OBJECTIVE_AVAILABLE, $replaced->objectives['serve']['status']);
        $this->assertSame(evaluator::OBJECTIVE_COMPLETED, $replaced->objectives['greet']['status']);
    }

    /**
     * A claim of the role already held is ignored, even after a contribution.
     */
    public function test_reclaim_is_ignored(): void {
        $result = self::run_kitchen([
            self::claim('cook', 1),
            self::claim('cook', 2),
            self::ev('interacted', 'object', 'knife', 3),
            self::claim('cook', 4),
        ], self::LIVE);
        $this->assertSame(['applied', 'ignored', 'applied', 'ignored'], $result->eventstatus);
        $this->assertSame(['cook'], $result->roles['held']);
    }

    /**
     * Tasks that are not the student's are locked, never completed or hinted, and out of points, required counts and
     * all_required_completed: the waiter who served and greeted has every required task of theirs done, score 1.
     */
    public function test_not_yours_tasks_excluded_from_the_grade(): void {
        $result = self::run_kitchen([
            self::claim('waiter', 1),
            self::ev('interacted', 'object', 'knife', 2),
            self::ev('requested', 'hint', 'chop-hint', 3),
            self::ev('entered', 'zone', 'table', 4),
            self::ev('interacted', 'object', 'door', 5),
        ], self::LIVE);
        $this->assertSame(['applied', 'ignored', 'ignored', 'applied', 'applied'], $result->eventstatus);
        $this->assertSame(['chop', 'gather'], $result->roles['notyours']);
        $this->assertSame(evaluator::OBJECTIVE_LOCKED, $result->objectives['chop']['status']);
        $this->assertSame(0.0, $result->objectives['chop']['earned']);
        $this->assertSame(0, $result->objectives['chop']['hintsused']);
        $this->assertSame(3.0, $result->maxpoints);
        $this->assertSame(3.0, $result->earnedpoints);
        $this->assertSame(1.0, $result->score);
        $this->assertSame([2, 2], [$result->requireddone, $result->requiredtotal]);
        $this->assertTrue($result->allrequiredcompleted);
    }

    /**
     * A graph without roles gives exactly today's JSON on every golden fixture, with an empty roles list or roles_alone
     * as well, and no 'roles' key.
     */
    public function test_no_roles_changes_nothing(): void {
        $files = glob(__DIR__ . '/../../fixtures/graph/*.json');
        $this->assertGreaterThanOrEqual(30, count($files));
        foreach ($files as $file) {
            $fixture = json_decode(file_get_contents($file), true, 512, JSON_THROW_ON_ERROR);
            if (array_key_exists('roles', $fixture['graph'])) {
                // A fixture about roles (roles_weather): not one of the graphs without roles this is about.
                continue;
            }
            $options = $fixture['options'] ?? [];
            $today = (new evaluator($fixture['graph'], $options))->evaluate($fixture['events'])->to_array();
            $this->assertArrayNotHasKey('roles', $today, $fixture['name']);
            foreach ([['roles' => []], ['roles_alone' => 'one']] as $extra) {
                $with = (new evaluator($fixture['graph'] + $extra, $options))->evaluate($fixture['events'])->to_array();
                $this->assertSame(json_encode($today), json_encode($with), $fixture['name']);
            }
        }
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

    /**
     * The roles panel's "Taken by" (walk 2026-12-15): a role this attempt does not hold that others fill to its max is
     * reported full with who holds it; one with room left, or held here, or after leaving the room, is not.
     */
    public function test_full_roles_named_for_the_panel(): void {
        $here = ['present' => [[0, 300]], 'sessions' => [[0, 300]], 'pressure' => [[0, 1.0]]];
        $one = self::run_kitchen([], $here + ['others' => [self::claim('waiter', 5, 'a2')]]);
        $this->assertSame(['waiter' => ['a2']], $one->roles['full']);
        // Two others on the cook and waiter roles; this attempt holds the cook: only the waiter is full for it.
        $others = ['others' => [self::claim('waiter', 5, 'a2'), self::claim('cook', 6, 'a3')]];
        $mine = self::run_kitchen([self::claim('cook', 4)], $here + $others);
        $this->assertSame(['waiter' => ['a2']], $mine->roles['full']);
        // A role with room left (max 2) is not full.
        $graph = self::kitchen();
        $graph['roles'][1]['max'] = 2;
        $shared = $here + ['meters' => [], 'objectives' => [], 'others' => [self::claim('waiter', 5, 'a2')]];
        $roomy = (new evaluator($graph, ['now' => 200.0, 'shared' => $shared]))->evaluate([]);
        $this->assertArrayNotHasKey('full', $roomy->roles);
        // The holder's claim was in an earlier session of the room (0 to 50), this student is now in a later one (60 to
        // 300) where the holder has done nothing: still full, but no name (its name tag is not in this room now).
        $earlier = ['present' => [[0, 300]], 'sessions' => [[0, 50], [60, 300]], 'pressure' => [[0, 1.0]]];
        $gone = self::run_kitchen([], $earlier + ['others' => [self::claim('waiter', 5, 'a2')]]);
        $this->assertSame(['waiter' => ['']], $gone->roles['full']);
        // Not in the room now (present until 100, now 200): none.
        $left = self::run_kitchen([], self::LIVE + ['others' => [self::claim('waiter', 5, 'a2')]]);
        $this->assertArrayNotHasKey('full', $left->roles);
    }
}
