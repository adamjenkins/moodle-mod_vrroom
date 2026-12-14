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
 * The regression guard for a room's mechanics, by replay: real attempts give the same results as before meters existed.
 *
 * tests/fixtures/replay-2026-12-13/attempts.json holds the events of 35 attempts in the plugin author's showcase
 * courses, read on 2026-12-13 with no user data (each attempt is named by room and number only), the graph version and
 * question mode each ran under, and what the evaluator gave before the mechanics (graph.js at fa3cad2, which shares
 * its golden fixtures with this evaluator). synthetic.json holds 44 made-up complete attempts in the 28 showcase rooms,
 * with that evaluator's whole result for each.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(evaluator::class)]
final class real_attempts_replay_test extends \basic_testcase {
    /**
     * Every recorded attempt.
     *
     * @return array name => [attempt]
     */
    public static function attempts(): array {
        $file = __DIR__ . '/../../fixtures/replay-2026-12-13/attempts.json';
        $list = json_decode(file_get_contents($file), true, 512, JSON_THROW_ON_ERROR);
        $attempts = [];
        foreach ($list as $attempt) {
            $attempts[$attempt['name']] = [$attempt];
        }
        return $attempts;
    }

    /**
     * Replayed with each event's time and evaluated up to the attempt's end, an attempt gives what it gave before.
     *
     * @param array $attempt the recorded attempt
     */
    #[\PHPUnit\Framework\Attributes\DataProvider('attempts')]
    public function test_attempt_replays_unchanged(array $attempt): void {
        $result = (new evaluator($attempt['graph'], $attempt['options'] + ['now' => $attempt['end']]))
            ->evaluate($attempt['events']);
        $expect = $attempt['expect'];
        $name = $attempt['name'];
        $this->assertEqualsWithDelta($expect['score'], $result->score, 1e-6, $name);
        $this->assertSame($expect['finished'], $result->finished, $name);
        $this->assertSame($expect['allrequiredcompleted'], $result->allrequiredcompleted, $name);
        $this->assertSame($expect['hidden'], array_values($result->hidden), $name);
        $this->assertSame($expect['eventstatus'], array_values($result->eventstatus), $name);
        foreach ($expect['objectives'] as $id => $objective) {
            $this->assertSame($objective['status'], $result->objectives[$id]['status'], "{$name} {$id}");
            $this->assertEqualsWithDelta($objective['earned'], $result->objectives[$id]['earned'], 1e-6, "{$name} {$id}");
        }
        $this->assertNull($result->failed, $name);
    }

    /**
     * Synthetic complete attempts in every showcase room.
     *
     * @return array name => [attempt]
     */
    public static function synthetic(): array {
        $file = __DIR__ . '/../../fixtures/replay-2026-12-13/synthetic.json';
        $list = json_decode(file_get_contents($file), true, 512, JSON_THROW_ON_ERROR);
        $attempts = [];
        foreach ($list as $attempt) {
            $attempts[$attempt['name']] = [$attempt];
        }
        return $attempts;
    }

    /**
     * A synthetic complete attempt (every task done, questions wrong and right, hints, house rules struck, cleared and
     * reset) gives the whole result it gave before the mechanics, with no meters, no fail and no end_attempt added.
     *
     * @param array $attempt the synthetic attempt, with the old evaluator's whole result
     */
    #[\PHPUnit\Framework\Attributes\DataProvider('synthetic')]
    public function test_synthetic_attempt_unchanged(array $attempt): void {
        $result = (new evaluator($attempt['graph'], $attempt['options'] + ['now' => (float)$attempt['end']]))
            ->evaluate($attempt['events'])->to_array();
        $this->assertSame([], $result['meters'], $attempt['name']);
        $this->assertNull($result['failed'], $attempt['name']);
        $this->assertFalse($result['ended'], $attempt['name']);
        $this->assertSame([], $result['items'], $attempt['name']);
        unset($result['meters'], $result['failed'], $result['ended'], $result['items']);
        $this->assertEqualsWithDelta($attempt['expect'], $result, 1e-6, $attempt['name']);
    }

    /**
     * The recording is all there, and its finished attempts give the scores stored on the site.
     */
    public function test_recording_complete(): void {
        $attempts = self::attempts();
        $this->assertCount(35, $attempts);
        $this->assertCount(44, self::synthetic());
        foreach ($attempts as [$attempt]) {
            if ($attempt['state'] === 'finished') {
                $this->assertEqualsWithDelta($attempt['storedscore'], $attempt['expect']['score'], 1e-5, $attempt['name']);
            }
        }
    }
}
