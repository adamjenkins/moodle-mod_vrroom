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
 * The regression guard for things students carry and show (dev-docs DESIGN-carry-and-show), by replay: real attempts
 * in the rooms that use conversations by condition, house rules' from and the room clock give the same results as
 * before items existed, and hold no items.
 *
 * tests/fixtures/replay-2026-12-14/attempts.json holds 20 attempts on the 5.3 test site, read on 2026-12-14 with no user
 * data, the scene documents of their rooms, and what the evaluator gave at main 90dab88. The room options are worked out
 * again from the rooms by the code under test (evaluator::room_options(), whose endings now follow the ways through a
 * conversation), with the activities each student had completed as recorded.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(evaluator::class)]
final class room_options_replay_test extends \basic_testcase {
    /**
     * The recording.
     *
     * @return array
     */
    private static function recording(): array {
        $file = __DIR__ . '/../../fixtures/replay-2026-12-14/attempts.json';
        return json_decode(file_get_contents($file), true, 512, JSON_THROW_ON_ERROR);
    }

    /**
     * Every recorded attempt, with its room's scenes.
     *
     * @return array name => [attempt, scenes]
     */
    public static function attempts(): array {
        $recording = self::recording();
        $out = [];
        foreach ($recording['attempts'] as $attempt) {
            $out[$attempt['name']] = [$attempt, $recording['rooms'][$attempt['roomkey']]];
        }
        return $out;
    }

    /**
     * Replayed with room options worked out again from its room, an attempt gives the whole result it gave before, and
     * holds no items.
     *
     * @param array $attempt the recorded attempt
     * @param array $scenes its room's scene documents
     */
    #[\PHPUnit\Framework\Attributes\DataProvider('attempts')]
    public function test_attempt_replays_unchanged(array $attempt, array $scenes): void {
        $name = $attempt['name'];
        $options = $attempt['options'];
        $room = evaluator::room_options($scenes);
        $this->assertSame(isset($options['room']), $room !== [], "{$name}: whether the room uses room options");
        if ($room) {
            $room['activities'] = $options['room']['activities'] ?? [];
            $options['room'] = $room;
        }
        $result = (new evaluator($attempt['graph'], ['now' => (float)$attempt['end']] + $options))
            ->evaluate($attempt['events'])->to_array();
        $this->assertSame([], $result['items'], $name);
        unset($result['items']);
        $this->assertEqualsWithDelta($attempt['expect'], $result, 1e-6, $name);
    }

    /**
     * The recording is all there, and it has refused endings, an ended and a failed attempt in it.
     */
    public function test_recording_complete(): void {
        $attempts = self::attempts();
        $this->assertCount(20, $attempts);
        $statuses = [];
        $ended = $failed = 0;
        foreach ($attempts as [$attempt]) {
            foreach ($attempt['expect']['eventstatus'] as $status) {
                $statuses[$status] = ($statuses[$status] ?? 0) + 1;
            }
            $ended += $attempt['expect']['ended'] ? 1 : 0;
            $failed += $attempt['expect']['failed'] !== null ? 1 : 0;
        }
        $this->assertSame(3, $statuses['refused'] ?? 0);
        $this->assertGreaterThan(0, $ended);
        $this->assertGreaterThan(0, $failed);
    }
}
