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
 * Tests of what hands do with things: what a handle may say, and what it is called in tasks and rules.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(room_actions::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(scene_validator::class)]
final class room_actions_test extends \advanced_testcase {
    /** @var array A lever with two stops. */
    private const LEVER = ['kind' => 'turn', 'axis' => 'x', 'from' => 0, 'to' => 70, 'stops' => [
        ['id' => 'up', 'name' => 'Push the lever up', 'at' => 0], ['id' => 'down', 'name' => 'Pull the lever down', 'at' => 70]]];

    /** @var array A pipe that is kept turning. */
    private const PIPE = ['kind' => 'turn', 'axis' => 'z', 'round' => true, 'runs' => 8, 'name' => 'Turn the pipe'];

    /**
     * A room whose model (the second thing) has a handle.
     *
     * @param array $handle The handle.
     * @return array
     */
    private static function scene(array $handle = self::LEVER): array {
        $scene = scene_validator_test::valid_scene();
        $scene['interactables'][1]['id'] = 'lever';
        $scene['interactables'][1]['handle'] = $handle;
        return $scene;
    }

    /**
     * Handles as the design's examples have them.
     *
     * @return array[]
     */
    public static function right(): array {
        return [
            'a lever' => [self::LEVER],
            'a line that springs back' => [['kind' => 'slide', 'axis' => 'z', 'from' => 0, 'to' => 0.35, 'spring' => true,
                'stops' => [['id' => 'slack', 'name' => 'Let the left line go', 'at' => 0],
                    ['id' => 'pulled', 'name' => 'Pull the left line', 'at' => 0.3]]]],
            'a ring that gives a jar its belly' => [['kind' => 'ring', 'axis' => 'y', 'from' => 0.12, 'to' => 0.24, 'start' => 0.18,
                'stops' => [['id' => 'narrow', 'name' => 'Narrow belly', 'at' => 0.12],
                    ['id' => 'middle', 'name' => 'Middle belly', 'at' => 0.18],
                    ['id' => 'wide', 'name' => 'Wide belly', 'at' => 0.24]],
                'moves' => [['object' => 'p-1', 'morph' => 'belly', 'from' => 0, 'to' => 1],
                    ['object' => 'lever', 'morph' => 'thin', 'from' => 1, 'to' => 0],
                    ['object' => 'p-1', 'from' => 1, 'to' => [1.4, 1, 1.4]]]]],
            'three times round' => [['kind' => 'turn', 'axis' => 'y', 'from' => 1080, 'to' => 0, 'part' => 'Crank',
                'hinge' => [0, 0.5, 0], 'stops' => [['id' => 'open', 'name' => 'Open', 'at' => 0]]]],
            'kept turning' => [self::PIPE],
            'kept turning, as long as usual' => [array_diff_key(self::PIPE, ['runs' => 1])],
        ];
    }

    /**
     * Each of them is right.
     *
     * @param array $handle The handle.
     */
    #[\PHPUnit\Framework\Attributes\DataProvider('right')]
    public function test_right(array $handle): void {
        $this->assertSame([], scene_validator::validate(self::scene($handle)));
    }

    /**
     * Each thing wrong once.
     *
     * @return array[] [the handle, the message after "interactables[1].handle"]
     */
    public static function wrong(): array {
        $stop = fn(array $change) => ['stops' => [$change + ['id' => 'a', 'name' => 'A', 'at' => 1]]] + self::LEVER;
        $moves = fn(array $change) => ['moves' => [$change + ['object' => 'p-1', 'from' => 1, 'to' => 2]]] + self::LEVER;
        $number = ' must be a number from ';
        return [
            'another kind' => [['kind' => 'push'] + self::LEVER, '.kind must be one of: turn, slide, ring'],
            'another axis' => [['axis' => 'w'] + self::LEVER, '.axis must be one of: x, y, z'],
            'turned too far' => [['to' => 3601] + self::LEVER, ".to{$number}-3600 to 3600"],
            'drawn out too far' => [['kind' => 'slide', 'to' => 2.1] + $stop([]), ".to{$number}-2 to 2"],
            'a ring of nothing' => [['kind' => 'ring', 'from' => 0.01, 'to' => 2] + $stop([]), ".from{$number}0.02 to 2"],
            'no way to go' => [['to' => 0] + $stop(['at' => 0]), ': from and to must not be the same'],
            'a start outside' => [['start' => 71] + self::LEVER, ".start{$number}0 to 70"],
            'no stops' => [['stops' => []] + self::LEVER, '.stops must be a list of 1 to 8 stops'],
            'nine stops' => [['stops' => array_fill(0, 9, [])] + self::LEVER, '.stops must be a list of 1 to 8 stops'],
            'a stop outside' => [$stop(['at' => 71]), ".stops[0].at{$number}0 to 70"],
            'a stop without a name' => [$stop(['name' => ' ']), '.stops[0].name must be a text of 1 to 80 characters'],
            'a name too long' => [$stop(['name' => str_repeat('é', 81)]), '.stops[0].name must be a text of 1 to 80 characters'],
            'a stop id too long' => [$stop(['id' => str_repeat('a', 21)]),
                '.stops[0].id must be 1 to 20 lower-case letters, digits and dashes, and no other stop\'s'],
            'two stops at one place' => [['stops' => [['id' => 'a', 'name' => 'A', 'at' => 1], ['id' => 'b', 'name' => 'B',
                'at' => 1.0]]] + self::LEVER, '.stops[1].at must be a number, and no other stop\'s'],
            'a spring in words' => [['spring' => 'yes'] + self::LEVER, '.spring must be true or false'],
            'a hinge of two numbers' => [['hinge' => [0, 1]] + self::LEVER, '.hinge must be 3 finite numbers'],
            'a part without a name' => [['part' => ''] + self::LEVER, '.part must be a text of 1 to 80 characters'],
            'runs without being round' => [['runs' => 6] + self::LEVER,
                ': runs and name belong to a handle that goes round without an end (round); each stop has its own name'],
            'five that change' => [['moves' => array_fill(0, 5, [])] + self::LEVER,
                '.moves must be a list of at most 4 things that change with the handle'],
            'something that is not there changes' => [$moves(['object' => 'nothing']), '.moves[0].object must name a thing of the '
                . 'room by its id; a handle cannot change the size of its own thing'],
            'its own size' => [$moves(['object' => 'lever']), '.moves[0].object must name a thing of the room by its id; a handle '
                . 'cannot change the size of its own thing'],
            'no size at all' => [$moves(['from' => 0]), ".moves[0].from{$number}0.01 to 20"],
            'a shape far too much' => [$moves(['morph' => 'belly', 'to' => 3]), ".moves[0].to{$number}-2 to 2"],
            'round and drawn out' => [['kind' => 'slide'] + self::PIPE, ': a handle that goes round without an end must turn, and '
                . 'has no from, to, start, stops, spring or moves'],
            'round with ends' => [['from' => 0] + self::PIPE, ': a handle that goes round without an end must turn, and '
                . 'has no from, to, start, stops, spring or moves'],
            'runs too long' => [['runs' => 61] + self::PIPE, ".runs{$number}2 to 60"],
            'round without a name' => [array_diff_key(self::PIPE, ['name' => 1]), '.name must be a text of 1 to 80 characters'],
        ];
    }

    /**
     * A handle that is wrong is refused, in words that say where.
     *
     * @param array $handle The handle.
     * @param string $message The message after "interactables[1].handle".
     */
    #[\PHPUnit\Framework\Attributes\DataProvider('wrong')]
    public function test_wrong(array $handle, string $message): void {
        $this->assertSame(["interactables[1].handle{$message}"], scene_validator::validate(self::scene($handle)));
    }

    /**
     * Only a model or a thing to pick up, which nothing else moves, has a handle.
     */
    public function test_only_some_things(): void {
        $message = '.handle: only a 3D model or a thing to pick up, in a 3D room, without physics and without a line, '
            . 'can have a handle';
        foreach (['physics' => ['body' => 'dynamic'], 'line' => ['points' => [[0, 0, 0], [1, 0, 0]]]] as $key => $value) {
            $scene = self::scene();
            $scene['interactables'][1][$key] = $value;
            $this->assertSame(["interactables[1]{$message}"], scene_validator::validate($scene));
        }
        $scene = self::scene();
        $scene['interactables'][3]['handle'] = self::LEVER;
        $this->assertSame(["interactables[3]{$message}"], scene_validator::validate($scene));
        $scene = self::scene();
        $scene['interactables'][] = ['id' => 'ball', 'kind' => 'grabbable', 'shape' => 'sphere', 'position' => [0, 1, 0],
            'handle' => self::LEVER];
        $this->assertSame([], scene_validator::validate($scene));
    }

    /**
     * What is done with a thing has an id of at most 64 characters, which nothing else in the room has.
     */
    public function test_ids(): void {
        $this->assertSame(['lever-at-up' => 'Push the lever up', 'lever-at-down' => 'Pull the lever down'],
            room_actions::names(self::scene()));
        $this->assertSame(['lever-turning' => 'Turn the pipe: turning', 'lever-stopped' => 'Turn the pipe: stopped'],
            room_actions::names(self::scene(self::PIPE)));
        $this->assertSame([], room_actions::event_ids(scene_validator_test::valid_scene()));
        $this->assertSame([], room_actions::event_ids(null));

        $long = ['stops' => [['id' => str_repeat('s', 20), 'name' => 'S', 'at' => 1]]] + self::LEVER;
        foreach ([[$long, 40], [self::PIPE, 56]] as [$handle, $most]) {
            $scene = self::scene($handle);
            $scene['interactables'][1]['id'] = str_repeat('x', $most);
            $this->assertSame($most, room_actions::max_id($scene['interactables'][1]));
            $this->assertSame([], scene_validator::validate($scene));
            foreach (room_actions::event_ids($scene) as $id) {
                $this->assertLessThanOrEqual(64, strlen($id));
            }
            $scene['interactables'][1]['id'] .= 'x';
            $this->assertCount(1, scene_validator::validate($scene));
        }
        $this->assertSame(64, room_actions::max_id(['id' => 'a']));

        $scene = self::scene();
        $scene['zones'][] = ['id' => 'lever-at-up', 'center' => [0, 0, 0], 'size' => [1, 1, 1]];
        $this->assertSame(
            ['The id "lever-at-up" is what hands do with a thing of this room; nothing else in the room can have it'],
            scene_validator::validate($scene)
        );
    }

    /**
     * A task and a rule can name what is done; the checks before saving and the story checker know it, and miss what is not there.
     */
    public function test_tasks_and_rules_name_it(): void {
        $this->resetAfterTest();
        $graph = fn(string $id) => ['schema' => 'vrroom-graph/1', 'hidden' => [], 'objectives' => [
            ['id' => 'o1', 'type' => 'interact', 'title' => 'Pull', 'target' => $id, 'points' => 1, 'required' => true]],
            'rules' => [['id' => 'r1', 'on' => ['on' => 'event', 'verb' => 'interacted', 'type' => 'object', 'id' => $id],
                'once' => false, 'actions' => [['do' => 'finish']]]]];
        $errors = fn(string $id) => array_filter(\mod_vrroom\local\story\checker::check([self::scene()], $graph($id)),
            fn($problem) => $problem['severity'] === 'error');
        $this->assertSame([], editor_manager::cross_check([self::scene()], $graph('lever-at-down'), []));
        $this->assertSame([], $errors('lever-at-down'));
        $this->assertNotSame([], editor_manager::cross_check([self::scene()], $graph('lever-at-sideways'), []));
        $this->assertNotSame([], $errors('lever-at-sideways'));
    }
}
