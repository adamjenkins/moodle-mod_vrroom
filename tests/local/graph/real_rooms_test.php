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

use mod_vrroom\local\scene\scene_validator;

/**
 * The regression guard for a room's mechanics: rooms made before them still validate and evaluate as before.
 *
 * The fixtures in tests/fixtures/rooms-2026-12-13/ are the scene and graph JSON (no media) of the plugin author's own
 * showcase rooms, read on 2026-12-13, shipped under the plugin's licence.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(graph_validator::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(evaluator::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(scene_validator::class)]
final class real_rooms_test extends \basic_testcase {
    /**
     * Every room fixture.
     *
     * @return array name => [file]
     */
    public static function rooms(): array {
        $rooms = [];
        foreach (glob(__DIR__ . '/../../fixtures/rooms-2026-12-13/*.json') as $file) {
            $rooms[basename($file, '.json')] = [$file];
        }
        return $rooms;
    }

    /**
     * Each room's graph and scenes validate with no errors, and its graph evaluates with no meters and no fail; with
     * no events, and with time passing (t on every event, now an hour on), nothing changes.
     *
     * @param string $file the fixture
     */
    #[\PHPUnit\Framework\Attributes\DataProvider('rooms')]
    public function test_room_unchanged(string $file): void {
        $room = json_decode(file_get_contents($file), true, 512, JSON_THROW_ON_ERROR);
        $this->assertSame([], graph_validator::validate($room['graph']), $room['name']);
        foreach ($room['scenes'] as $scene) {
            $this->assertSame([], scene_validator::validate($scene['scene']), $room['name'] . ' / ' . $scene['name']);
        }

        $timeless = (new evaluator($room['graph']))->evaluate([]);
        $timed = (new evaluator($room['graph'], ['now' => 3600.0]))->evaluate([]);
        $this->assertSame([], $timeless->meters);
        $this->assertNull($timeless->failed);
        $this->assertEquals($timeless->to_array(), $timed->to_array(), $room['name']);
    }

    /**
     * The fixtures are all there: 16 rooms of the showcase course and 12 of its Marketplace copy.
     */
    public function test_all_rooms_present(): void {
        $this->assertCount(28, self::rooms());
    }
}
