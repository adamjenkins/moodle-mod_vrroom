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
 * Tests of meters that run down again and again over a long time: an evaluation ends in a bounded number of steps, and the
 * room is in the state it would have come to step by step. tests/js/metercrossings.test.mjs has the same cases and values.
 *
 * The timer loses 5 a second from 100 and is set back up at 0, with a line: once every 20 seconds.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(evaluator::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(graph_validator::class)]
final class meter_crossings_test extends \advanced_testcase {
    /** @var int The most lines one evaluation of a timer may leave (a step for the threshold, one for each action). */
    private const MOST = 20000;

    /** @var float Tolerance for meter values. */
    private const DELTA = 1e-4;

    /**
     * A meter from 0 to 100 with a threshold at 0 on the way down.
     *
     * @param string $id the meter
     * @param float $start its value at the start
     * @param float $decay what it loses a second
     * @return array
     */
    private static function meter(string $id, float $start, float $decay): array {
        return ['id' => $id, 'name' => $id, 'min' => 0, 'max' => 100, 'start' => $start, 'decay' => $decay, 'scope' => 'room',
            'thresholds' => [['id' => 'zero', 'at' => 0, 'direction' => 'down']]];
    }

    /**
     * A rule run each time a meter comes to 0.
     *
     * @param string $meter the meter
     * @param array $actions its actions
     * @return array
     */
    private static function at_zero(string $meter, array $actions): array {
        return ['id' => 'at' . $meter, 'once' => false, 'on' => ['on' => 'meter', 'meter' => $meter, 'threshold' => 'zero'],
            'actions' => $actions];
    }

    /**
     * A room with a timer.
     *
     * @param float $decay what the timer loses a second
     * @param array $meters more meters
     * @param array $rules more rules
     * @param array $actions more actions of the timer's rule
     * @return array the graph
     */
    private static function room(float $decay = 5, array $meters = [], array $rules = [], array $actions = []): array {
        return [
            'schema' => 'vrroom-graph/1',
            'objectives' => [],
            'meters' => [self::meter('timer', 100, $decay), ...$meters],
            'rules' => [self::at_zero('timer', [['do' => 'meter_set', 'meter' => 'timer', 'value' => 100],
                ['do' => 'say', 'text' => 'Tick'], ...$actions]), ...$rules],
        ];
    }

    /**
     * Evaluate a graph up to a time.
     *
     * @param array $graph the graph
     * @param float $now seconds into the attempt
     * @param float[] $times when the student touched something
     * @param array $options more options
     * @return evaluation_result
     */
    private static function run_to(array $graph, float $now, array $times = [], array $options = []): evaluation_result {
        $events = array_map(fn(float $t): array => ['verb' => 'interacted', 'type' => 'object', 'id' => 'cup', 'scene' => 's',
            'fraction' => null, 't' => $t], $times);
        return (new evaluator($graph, $options + ['now' => $now]))->evaluate($events);
    }

    public function test_an_ordinary_timer_keeps_every_time_it_comes_round(): void {
        $result = self::run_to(self::room(50), 2 * HOURSECS - 1);
        $this->assertCount(3599, $result->effects);
        $this->assertEqualsWithDelta(50, $result->meters['timer'], self::DELTA);
    }

    public function test_a_timer_rings_on_for_two_hours_while_nobody_does_anything(): void {
        foreach ([1 => 7199, 2 => 3599, 10 => 719] as $seconds => $rings) {
            $result = self::run_to(self::room(100 / $seconds), 2 * HOURSECS - 0.5);
            $this->assertCount($rings, $result->effects, "every {$seconds} seconds");
        }
    }

    /**
     * When a student did something who comes every day for half an hour, does something each minute, and stays ten minutes more.
     *
     * @param int $days for how many days
     * @return float[]
     */
    private static function visits(int $days): array {
        $times = [];
        for ($day = 0; $day < $days; $day++) {
            foreach ([...range(0, 29), 40] as $minute) {
                $times[] = $day * DAYSECS + $minute * MINSECS + 1.0;
            }
        }
        return $times;
    }

    public function test_the_timer_rings_every_time_in_the_visits_of_four_months(): void {
        $times = self::visits(120);
        foreach ([10 => 240, 60 => 40] as $seconds => $rings) {
            memory_reset_peak_usage();
            $before = memory_get_usage();
            $result = self::run_to(self::room(100 / $seconds), end($times), $times);
            $last = array_filter($result->effects, fn(array $effect): bool => $effect['event'] > count($times) - 31);
            $this->assertCount($rings, $last, "every {$seconds} seconds");
            $this->assertLessThan(25 * 1024 * 1024, memory_get_peak_usage() - $before);
        }
    }

    public function test_a_timer_left_for_weeks_ends_in_bounded_steps_and_memory(): void {
        memory_reset_peak_usage();
        $before = memory_get_usage();
        $result = self::run_to(self::room(), 30 * DAYSECS + 7);
        $this->assertLessThanOrEqual(self::MOST, count($result->effects));
        $this->assertLessThan(25 * 1024 * 1024, memory_get_peak_usage() - $before);
        // Seven seconds into its next round.
        $this->assertEqualsWithDelta(65, $result->meters['timer'], self::DELTA);
    }

    public function test_a_room_meter_in_a_live_room_ends_in_bounded_steps(): void {
        $shared = ['meters' => ['timer'], 'present' => [[0, 90 * DAYSECS]], 'sessions' => [[0, 90 * DAYSECS]],
            'pressure' => [[0, 1.0]]];
        $result = self::run_to(self::room(), 30 * DAYSECS + 7, [], ['shared' => $shared]);
        $this->assertLessThanOrEqual(self::MOST, count($result->effects));
        $this->assertEqualsWithDelta(65, $result->meters['timer'], self::DELTA);
        $this->assertEqualsWithDelta(65, $result->shared['room']['timer'], self::DELTA);
    }

    public function test_a_very_fast_timer_ends_in_bounded_steps(): void {
        // A stored graph may be faster than the check allows: 100,000 rounds in 100 seconds.
        $result = self::run_to(self::room(100000), 100);
        $this->assertLessThanOrEqual(self::MOST, count($result->effects));
    }

    public function test_a_rate_set_by_a_rule_and_time_pressure_are_bounded_too(): void {
        $graph = self::room(0);
        $graph['rules'][] = ['id' => 'go', 'on' => ['on' => 'start'],
            'actions' => [['do' => 'meter_decay', 'meter' => 'timer', 'rate' => 10]]];
        $result = self::run_to($graph, 30 * DAYSECS + 7, [], ['timepressure' => 0.5]);
        $this->assertLessThanOrEqual(self::MOST, count($result->effects));
        $this->assertEqualsWithDelta(65, $result->meters['timer'], self::DELTA);
    }

    public function test_after_weeks_the_timer_goes_on_for_the_student(): void {
        $back = 30 * DAYSECS;
        $result = self::run_to(self::room(), $back + 50, [1000000, $back]);
        $this->assertLessThanOrEqual(2 * self::MOST, count($result->effects));
        // At 20 and 40 seconds after coming back.
        $this->assertCount(2, array_filter($result->effects, fn(array $effect): bool => $effect['event'] === 2));
        $this->assertEqualsWithDelta(50, $result->meters['timer'], self::DELTA);
    }

    public function test_a_slow_meter_fails_the_attempt_at_its_own_time(): void {
        // The air lasts 100 / 0.0002777 = 360,100 seconds.
        $graph = self::room(
            5,
            [self::meter('air', 100, 0.0002777)],
            [self::at_zero('air', [['do' => 'fail_attempt', 'reason' => 'No air left']])]
        );
        $alive = self::run_to($graph, 360000);
        $this->assertNull($alive->failed);
        $this->assertEqualsWithDelta(0.028, $alive->meters['air'], self::DELTA);
        $this->assertLessThanOrEqual(self::MOST / 2, count($alive->effects));
        $this->assertSame('No air left', self::run_to($graph, 360200)->failed);
    }

    public function test_a_meter_the_timer_wears_down_ends_the_attempt_at_its_own_time(): void {
        // It loses 0.002 every 20 seconds: 50,000 rounds, 1,000,000 seconds.
        $graph = self::room(
            5,
            [self::meter('rope', 100, 0)],
            [self::at_zero('rope', [['do' => 'end_attempt']])],
            [['do' => 'meter_add', 'meter' => 'rope', 'amount' => -0.002]]
        );
        $holds = self::run_to($graph, 900000);
        $this->assertFalse($holds->ended);
        $this->assertEqualsWithDelta(10, $holds->meters['rope'], self::DELTA);
        $this->assertLessThanOrEqual(self::MOST, count($holds->effects));
        $this->assertTrue(self::run_to($graph, 1000100)->ended);
    }

    public function test_a_meter_the_timer_keeps_going_never_runs_out(): void {
        // It loses 1 a second and gets 25 back every 20 seconds.
        $graph = self::room(
            5,
            [self::meter('fire', 100, 1)],
            [self::at_zero('fire', [['do' => 'fail_attempt', 'reason' => 'The fire is out']])],
            [['do' => 'meter_add', 'meter' => 'fire', 'amount' => 25]]
        );
        $result = self::run_to($graph, 30 * DAYSECS + 7);
        $this->assertNull($result->failed);
        $this->assertEqualsWithDelta(93, $result->meters['fire'], self::DELTA);
        $this->assertLessThanOrEqual(self::MOST, count($result->effects));
    }

    public function test_timers_that_never_come_round_together_end_too_and_a_fail_is_kept(): void {
        $graph = self::room(
            14.0380377,
            [self::meter('other', 100, 8.4994795), self::meter('air', 100, 0.0002777)],
            [
                self::at_zero('other', [
                    ['do' => 'meter_set', 'meter' => 'other', 'value' => 100],
                    ['do' => 'say', 'text' => 'Tock'],
                ]),
                self::at_zero('air', [['do' => 'fail_attempt', 'reason' => 'No air left']]),
            ]
        );
        $result = self::run_to($graph, 30 * DAYSECS);
        $this->assertSame('No air left', $result->failed);
        $this->assertLessThanOrEqual(self::MOST, count($result->effects));
    }

    public function test_the_check_refuses_a_timer_that_comes_round_too_fast(): void {
        // The meter runs down in a tenth of a second, then in exactly one.
        $this->assertSame(
            ['rules[0] comes round too fast: the meter it sets back up must take at least 1 second to run down again'],
            graph_validator::validate(self::room(1000), null, true)
        );
        $this->assertSame([], graph_validator::validate(self::room(100), null, true));
        // The fastest rate a rule gives the meter counts.
        $faster = self::room(5, [], [], [['do' => 'meter_decay', 'meter' => 'timer', 'rate' => 200]]);
        $this->assertCount(1, graph_validator::validate($faster, null, true));
        // A rule that runs once does not come round.
        $once = self::room(1000);
        $once['rules'][0]['once'] = true;
        $this->assertSame([], graph_validator::validate($once, null, true));
    }

    public function test_the_check_has_a_fastest_rate(): void {
        $graph = self::room(5, [self::meter('air', 100, 1001)], [self::at_zero('air', [
            ['do' => 'meter_decay', 'meter' => 'air', 'rate' => 1000.5]])]);
        $this->assertSame(
            ['meters[1].decay must be a number from 0 to 1000', 'rules[1].actions[0].rate must be a number from 0 to 1000'],
            graph_validator::validate($graph, null, true)
        );
    }

    public function test_only_the_editor_refuses_a_timer_for_its_speed(): void {
        $graph = self::room(5000, [], [], [['do' => 'meter_decay', 'meter' => 'timer', 'rate' => 2000]]);
        $this->assertNotSame([], graph_validator::validate($graph, null, true));
        $this->assertSame([], graph_validator::validate($graph));
    }

    public function test_a_copied_activity_keeps_a_fast_timer(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        $course = $this->getDataGenerator()->create_course(['summary' => '']);
        $vrroom = $this->getDataGenerator()->create_module('vrroom', ['course' => $course->id]);
        $graph = json_decode($DB->get_field('vrroom', 'graphjson', ['id' => $vrroom->id]), true);
        $graph = ['meters' => [self::meter('timer', 100, 5000)], 'rules' => self::room()['rules']] + $graph;
        $json = json_encode($graph);
        $DB->set_field('vrroom', 'graphjson', $json, ['id' => $vrroom->id]);
        $DB->set_field('vrroom_graphs', 'graphjson', $json, ['vrroomid' => $vrroom->id]);
        $newcm = \core_courseformat\formatactions::cm($course->id)->duplicate((int)$vrroom->cmid);
        $copy = json_decode($DB->get_field('vrroom', 'graphjson', ['id' => $newcm->instance]), true);
        $this->assertSame(5000, $copy['meters'][0]['decay'] ?? null);
    }
}
