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

namespace mod_vrroom\local\scene;

use mod_vrroom\local\editor\editor_manager;

defined('MOODLE_INTERNAL') || die();

require_once(__DIR__ . '/scene_validator_test.php');

/**
 * Tests of rides along a line: what a line may say, what its stops are called in tasks and rules, and a rule that sends one.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(room_lines::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(scene_validator::class)]
final class room_lines_test extends \advanced_testcase {
    /**
     * A room whose model (the second thing) goes along a line.
     *
     * @param array $change What is different about the line.
     * @return array
     */
    private static function scene(array $change = []): array {
        $scene = scene_validator_test::valid_scene();
        $gate = $scene['interactables'][0]['id'];
        $scene['interactables'][1]['id'] = 'boat';
        $scene['interactables'][1]['line'] = $change + [
            'points' => [[0, 0, 0], [4, 0.4, -10], [6, 0.2, -30]],
            'stops' => [['id' => 'pier', 'at' => 0, 'name' => 'Pier', 'off' => [2, 0, 0], 'gate' => $gate],
                ['id' => 'isle', 'at' => 2]],
            'speed' => 2, 'speeds' => [null, 0.5], 'goes' => 'back', 'starts' => 'on', 'seat' => [0, 1.2, 0], 'faces' => true,
        ];
        return $scene;
    }

    /**
     * A whole line is right, and so is the shortest there can be.
     */
    public function test_valid(): void {
        $this->assertSame([], scene_validator::validate(self::scene()));
        $scene = self::scene();
        $scene['interactables'][1]['line'] = ['points' => [[0, 0, 0], [0, 6, 0]]];
        $this->assertSame([], scene_validator::validate($scene));
    }

    /**
     * Each thing wrong once.
     *
     * @return array[] [what is different, the message after "interactables[1].line"]
     */
    public static function wrong(): array {
        $points = '.points must be 2 to 64 points [x, y, z] in metres';
        return [
            'one point' => [['points' => [[0, 0, 0]], 'stops' => []], $points],
            'too many points' => [['points' => array_fill(0, 65, [0, 0, 0])], $points],
            'a point far outside' => [['points' => [[0, 0, 0], [0, 0, 2000]], 'stops' => []], $points],
            'too fast' => [['speed' => 6], '.speed must be from 0.1 to 5 metres a second'],
            'standing still at a point' => [['speeds' => [0]], '.speeds must be from 0.1 to 5 metres a second'],
            'another way to go' => [['goes' => 'zigzag'], '.goes must be one of: back, round, once'],
            'another way to start' => [['starts' => 1], '.starts must be one of: on, rule, always'],
            'once, for ever' => [['goes' => 'once', 'starts' => 'always'],
                ': a ride that goes once cannot go by its timetable'],
            'a seat of two numbers' => [['seat' => [0, 1]], '.seat must be 3 finite numbers'],
            'a facing in words' => [['faces' => 'yes'], '.faces must be true or false'],
            'too many stops' => [['stops' => array_fill(0, 13, [])], '.stops must be a list of at most 12 stops'],
            'a stop past the end' => [['stops' => [['id' => 'a', 'at' => 3]]],
                '.stops[0].at must be the number of one of the line\'s points, counted from 0, each at most once'],
            'two stops at one point' => [['stops' => [['id' => 'a', 'at' => 1], ['id' => 'b', 'at' => 1]]],
                '.stops[1].at must be the number of one of the line\'s points, counted from 0, each at most once'],
            'two stops of one name' => [['stops' => [['id' => 'a', 'at' => 0], ['id' => 'a', 'at' => 1]]],
                '.stops[1].id must be 1 to 20 lower-case letters, digits and dashes, and no other stop\'s'],
            'a gate that is not there' => [['stops' => [['id' => 'a', 'at' => 0, 'gate' => 'nothing']]],
                '.stops[0].gate must name another thing of the room by its id'],
            'its own gate' => [['stops' => [['id' => 'a', 'at' => 0, 'gate' => 'boat']]],
                '.stops[0].gate must name another thing of the room by its id'],
        ];
    }

    /**
     * A line that is wrong is refused, in words that say where.
     *
     * @param array $change What is different about the line.
     * @param string $message The message after "interactables[1].line".
     */
    #[\PHPUnit\Framework\Attributes\DataProvider('wrong')]
    public function test_wrong(array $change, string $message): void {
        $this->assertSame(["interactables[1].line{$message}"], scene_validator::validate(self::scene($change)));
    }

    /**
     * Only a model that the physics leaves alone goes along a line.
     */
    public function test_only_models(): void {
        $message = '.line: only a 3D model without physics, in a 3D room, can go along a line';
        $scene = self::scene();
        $scene['interactables'][1]['physics'] = ['body' => 'dynamic'];
        $this->assertContains("interactables[1]{$message}", scene_validator::validate($scene));
        $scene = self::scene();
        $scene['interactables'][0]['line'] = ['points' => [[0, 0, 0], [1, 0, 0]]];
        $this->assertSame(["interactables[0]{$message}"], scene_validator::validate($scene));
    }

    /**
     * The story checker plays the ride: a task to arrive is one that can be done, and it says what is missing.
     */
    public function test_story_checker(): void {
        $this->resetAfterTest();
        $codes = fn(array $scene, array $rules = []) => array_values(array_unique(array_column(array_filter(
            \mod_vrroom\local\story\checker::check([$scene], ['schema' => 'vrroom-graph/1', 'rules' => $rules, 'objectives' => [
                ['id' => 'o1', 'type' => 'interact', 'title' => 'Sail', 'target' => 'boat-at-isle', 'points' => 1,
                    'required' => true],
            ]]),
            fn($problem) => str_starts_with($problem['code'], 'ride_') || $problem['severity'] === 'error'
        ), 'code')));
        $line = self::scene()['interactables'][1]['line'];
        $gated = $line['stops'];
        $gated[1]['gate'] = $gated[0]['gate'];
        $gated[1]['off'] = $gated[0]['off'];
        $this->assertSame([], $codes(self::scene(['stops' => $gated])));
        $open = $gated;
        unset($open[1]['gate']);
        $this->assertSame(['ride_open'], $codes(self::scene(['stops' => $open])));
        $outside = $gated;
        $outside[1]['off'] = [900, 0, 0];
        $this->assertSame(['ride_outside'], $codes(self::scene(['stops' => $outside])));
        // Nothing sends it: the task to arrive cannot be done.
        $waits = $codes(self::scene(['stops' => $gated, 'starts' => 'rule']));
        $this->assertContains('ride_unsent', $waits);
        $this->assertGreaterThan(1, count($waits));
        $send = [['id' => 'r', 'on' => ['on' => 'start'], 'actions' => [['do' => 'ride', 'object' => 'boat', 'stop' => 'isle']]]];
        $this->assertSame([], $codes(self::scene(['stops' => $gated, 'starts' => 'rule']), $send));
    }

    /**
     * A thing one steers oneself: what the viewer would take otherwise than written is named, and nothing is refused.
     */
    public function test_steered(): void {
        $this->assertSame([], room_lines::steered_faults(['body' => 'dynamic']));
        $this->assertSame([], room_lines::steered_faults(['ride' => ['speed' => 6, 'reverse' => 2, 'turn' => 90, 'step' => 0.2,
            'seat' => [0, 1.4, 0], 'off' => [1, 0, 0], 'spin' => true]]));
        $this->assertSame(['ride'], room_lines::steered_faults(['body' => 'fixed', 'ride' => ['speed' => 6]]));
        $this->assertSame(['ride'], room_lines::steered_faults(['ride' => true]));
        $this->assertSame(
            ['speed', 'reverse', 'turn', 'step', 'seat', 'off', 'spin'],
            room_lines::steered_faults(['ride' => ['speed' => 31, 'reverse' => 40, 'turn' => 0, 'step' => 1, 'seat' => [0, 1],
                'off' => 'left', 'spin' => 'yes']])
        );
        $scene = scene_validator_test::valid_scene();
        $scene['interactables'][1]['physics'] = ['body' => 'dynamic', 'ride' => ['speed' => 'fast']];
        $this->assertSame([], scene_validator::validate($scene));
        $found = array_column(\mod_vrroom\local\story\checker::check([$scene], ['schema' => 'vrroom-graph/1']), 'message', 'code');
        $this->assertStringContainsString('speed', $found['ride_limits'] ?? '');
    }

    /**
     * The stops are things a task can name; a rule sends the ride to one it has.
     */
    public function test_stops_in_tasks_and_rules(): void {
        $this->resetAfterTest();
        $scene = self::scene();
        $this->assertSame(
            ['boat-at-pier', 'boat-left-pier', 'boat-at-isle', 'boat-left-isle'],
            room_lines::event_ids($scene['interactables'][1])
        );
        $this->assertSame([], room_lines::event_ids($scene['interactables'][0]));
        $graph = fn(string $target, string $stop) => ['schema' => 'vrroom-graph/1', 'objectives' => [
            ['id' => 'o1', 'type' => 'interact', 'title' => 'To the island', 'target' => $target, 'points' => 1],
        ], 'rules' => [['id' => 'r', 'on' => ['on' => 'start'], 'actions' => [
            ['do' => 'ride', 'object' => 'boat', 'stop' => $stop]]]]];
        $said = fn(array $graph) => implode("\n", editor_manager::cross_check([$scene], $graph, []));
        $this->assertStringNotContainsString('boat', $said($graph('boat-at-isle', 'pier')));
        $this->assertStringContainsString('boat-at-moon', $said($graph('boat-at-moon', 'pier')));
        $this->assertStringContainsString('"boat" has no stop "moon"', $said($graph('boat-at-isle', 'moon')));
    }
}
