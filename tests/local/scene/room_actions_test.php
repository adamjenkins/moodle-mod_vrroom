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
        $this->assertSame(
            ['lever-at-up' => 'Push the lever up', 'lever-at-down' => 'Pull the lever down'],
            room_actions::names(self::scene())
        );
        $this->assertSame(
            ['lever-turning' => 'Turn the pipe: turning', 'lever-stopped' => 'Turn the pipe: stopped'],
            room_actions::names(self::scene(self::PIPE))
        );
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
        $errors = fn(string $id) => array_filter(
            \mod_vrroom\local\story\checker::check([self::scene()], $graph($id)),
            fn($problem) => $problem['severity'] === 'error'
        );
        // Its question asks for a slot no task of this graph answers.
        $scene = self::scene();
        unset($scene['interactables'][0]['content']['question']);
        $this->assertSame([], editor_manager::cross_check([$scene], $graph('lever-at-down'), []));
        $this->assertSame([], $errors('lever-at-down'));
        $this->assertNotSame([], editor_manager::cross_check([$scene], $graph('lever-at-sideways'), []));
        $this->assertNotSame([], $errors('lever-at-sideways'));
    }

    /** @var array A tray, a puppet's cross and a jar in one: all that can be said of how a thing is held. */
    private const HELD = ['level' => ['tilted' => 20, 'spilt' => 40], 'fast' => 0.9, 'names' => ['hasty' => 'Hurry with the tray'],
        'tips' => [['way' => 'away', 'name' => 'Nod'], ['way' => 'lowered', 'name' => 'Sit down']],
        'shield' => ['left' => 'Hand to the left', 'right' => 'Hand to the right']];

    /**
     * A room with a tray that can be carried, and on it a crab.
     *
     * @param array $tray What is different with the tray.
     * @param array $crab What is different with the crab.
     * @return array
     */
    private static function carried(array $tray = [], array $crab = []): array {
        $scene = scene_validator_test::valid_scene();
        $box = ['kind' => 'grabbable', 'shape' => 'box', 'position' => [0, 1, 0]];
        $scene['interactables'] = [
            $tray + ['id' => 'tray', 'name' => 'The tray', 'physics' => ['mass' => 1, 'calm' => true], 'held' => self::HELD] + $box,
            $crab + ['id' => 'crab', 'with' => 'tray'] + $box];
        return $scene;
    }

    /**
     * How a thing is held, what lies on it and what its button says, as the design's examples have them.
     */
    public function test_held_is_right(): void {
        $this->assertSame([], scene_validator::validate(self::carried()));
        $this->assertSame([], scene_validator::validate(self::carried(['held' => ['level' => true]])));
        // An empty object, read from JSON.
        $this->assertSame([], scene_validator::validate(self::carried(['held' => ['level' => []]])));
        $this->assertSame([], scene_validator::validate(self::carried(['button' => 'Pull the bell rope'])));
        // A hand can be kept beside what only stands there.
        $still = self::carried(['held' => ['shield' => ['left' => 'Hand to the left']]]);
        unset($still['interactables'][0]['physics']);
        $this->assertSame([], scene_validator::validate($still));
    }

    /**
     * Each thing wrong once.
     *
     * @return array[] [the tray's or the crab's, how it is held, the message]
     */
    public static function held_wrong(): array {
        $only = 'interactables[0].held: only a 3D model or a thing to pick up, in a 3D room, that physics let one carry can be '
            . 'held; without physics it can have a shield only';
        $with = 'interactables[1].with: only a 3D model or a thing to pick up, in a 3D room, without physics and without a line, '
            . 'can lie on another';
        $number = ' must be a number from ';
        $ways = 'must be a list of ways, each once, of: away, back, left, right, turned, raised, lowered';
        $held = fn(array $held, string $message) => [['held' => $held], [], "interactables[0].held{$message}"];
        return [
            'nothing said' => $held(['names' => []], ' must have at least one of: level, fast, tips, shield'),
            'tilted too soon' => $held(['level' => ['tilted' => 4]], ".level.tilted{$number}5 to 60"),
            'spilt before it is tilted' => $held(['level' => ['tilted' => 50]], '.level: spilt must be more than tilted'),
            'too slow to be hasty' => $held(['fast' => 0.2], ".fast{$number}0.3 to 3"),
            'no way' => $held(['tips' => []], ".tips {$ways}"),
            'another way' => $held(['tips' => [['way' => 'up', 'name' => 'Up']]], ".tips[0] {$ways}"),
            'one way twice' => $held(
                ['tips' => [['way' => 'back', 'name' => 'A'], ['way' => 'back', 'name' => 'B']]],
                ".tips[1] {$ways}"
            ),
            'a way without a name' => $held(['tips' => [['way' => 'back']]], '.tips[0].name must be a text of 1 to 80 characters'),
            'a hand above it' => $held(
                ['shield' => ['above' => 'Hand above']],
                '.shield must have a name for left, for right or for both, and nothing else'
            ),
            'a side without a name' => $held(['shield' => ['left' => '']], '.shield.left must be a text of 1 to 80 characters'),
            'a name for what cannot happen' => $held(
                ['fast' => 1, 'names' => ['spilt' => 'Spill it']],
                '.names may name tilted and spilt (with level) and hasty (with fast) only'
            ),
            'nobody can carry it' => [['physics' => ['mass' => 1, 'carry' => false]], [], $only],
            'a button without words' => [['button' => ' '], [], 'interactables[0].button must be a text of 1 to 80 characters'],
            'on nothing' => [[], ['with' => 'table'], 'interactables[1].with must name another thing of the room by its id'],
            'on itself' => [[], ['with' => 'crab'], 'interactables[1].with must name another thing of the room by its id'],
            'on it, and physical' => [[], ['physics' => ['mass' => 1]], $with],
        ];
    }

    /**
     * What is wrong is refused, in words that say where.
     *
     * @param array $tray What is different with the tray.
     * @param array $crab What is different with the crab.
     * @param string $message The message.
     */
    #[\PHPUnit\Framework\Attributes\DataProvider('held_wrong')]
    public function test_held_wrong(array $tray, array $crab, string $message): void {
        $this->assertSame([$message], scene_validator::validate(self::carried($tray, $crab)));
    }

    /**
     * Twelve things lie on one, and nothing on what lies on something itself.
     */
    public function test_what_lies_on_a_thing(): void {
        $scene = self::carried();
        $crab = $scene['interactables'][1];
        for ($i = 2; $i <= 12; $i++) {
            $scene['interactables'][$i] = ['id' => "crab-{$i}"] + $crab;
        }
        $this->assertSame([], scene_validator::validate($scene));
        $scene['interactables'][] = ['id' => 'crab-13'] + $crab;
        $this->assertSame(['At most 12 things can lie on "tray"'], scene_validator::validate($scene));
        $scene = self::carried();
        $scene['interactables'][] = ['id' => 'flea', 'with' => 'crab'] + $crab;
        $this->assertSame(['interactables[2].with: what it lies on lies on something itself'], scene_validator::validate($scene));
    }

    /**
     * What is done with a thing in the hand is called as its author calls it, and has ids short enough.
     */
    public function test_held_names_and_ids(): void {
        $this->assertSame([
            'tray-tilted' => 'The tray: tilted', 'tray-level' => 'The tray: held level', 'tray-spilt' => 'The tray: spilt',
            'tray-hasty' => 'Hurry with the tray', 'tray-tipped-away' => 'Nod', 'tray-tipped-lowered' => 'Sit down',
            'tray-shield-left' => 'Hand to the left', 'tray-shield-right' => 'Hand to the right',
            'tray-shield-off' => 'The tray: no hand beside it',
        ], room_actions::names(self::carried()));
        // The longest here: "-tipped-lowered".
        $this->assertSame(49, room_actions::max_id(self::carried()['interactables'][0]));
        $scene = self::carried([], ['with' => str_repeat('x', 49)]);
        $scene['interactables'][0]['id'] = str_repeat('x', 49);
        $this->assertSame([], scene_validator::validate($scene));
        $scene['interactables'][0]['id'] .= 'x';
        $scene['interactables'][1]['with'] .= 'x';
        $this->assertCount(1, scene_validator::validate($scene));
        $scene = self::carried([], ['id' => 'tray-level']);
        $this->assertSame(
            ['The id "tray-level" is what hands do with a thing of this room; nothing else in the room can have it'],
            scene_validator::validate($scene)
        );
    }

    /**
     * What the body does: known by its own id and by its end, named as its buttons are.
     */
    public function test_gestures(): void {
        $scene = scene_validator_test::valid_scene();
        $scene['zones'][] = ['id' => 'mirror', 'name' => 'The mirror', 'center' => [0, 1, 0], 'size' => [2, 2, 2]];
        $scene['gestures'] = [
            ['id' => 'duck', 'is' => 'ducked', 'name' => 'Get down', 'after' => 'Stand up', 'zone' => 'mirror', 'for' => 0.5,
                'ease' => 0.8],
            ['id' => 'lean', 'is' => 'leaned-left', 'name' => 'Lean to the left']];
        $this->assertSame([], scene_validator::validate($scene));
        $this->assertSame(['duck' => 'Get down', 'duck-over' => 'Stand up', 'lean' => 'Lean to the left',
            'lean-over' => 'Lean to the left: over'], room_actions::names($scene));

        $wrong = function (array $change) use ($scene): array {
            $scene['gestures'][1] = $change + $scene['gestures'][1];
            return scene_validator::validate($scene);
        };
        $this->assertSame(['gestures[1].is must be one of: ' . implode(', ', room_actions::GESTURES)], $wrong(['is' => 'jumped']));
        $this->assertSame(['gestures[1].name must be a text of 1 to 80 characters'], $wrong(['name' => '']));
        $this->assertSame(['gestures[1].after must be a text of 1 to 80 characters'], $wrong(['after' => '']));
        $this->assertSame(['gestures[1].zone does not name a zone of this scene'], $wrong(['zone' => 'cellar']));
        $this->assertSame(['gestures[1].for must be a number from 0.2 to 10'], $wrong(['for' => 11]));
        $this->assertSame(['gestures[1].ease must be a number from 0.5 to 1.5'], $wrong(['ease' => 2]));
        $this->assertCount(1, $wrong(['id' => 'duck']));
        $this->assertCount(1, $wrong(['id' => 'duck-over']));
        $this->assertCount(1, $wrong(['id' => str_repeat('x', 60)]));
        $this->assertSame([], $wrong(['id' => str_repeat('x', 59)]));
        $scene['gestures'] = array_fill(0, 13, $scene['gestures'][0]);
        $this->assertSame(['gestures must be a list of at most 12 gestures'], scene_validator::validate($scene));
    }

    /**
     * What the hands do: a hand is held out to something of the room, and what is done in a moment has no end.
     */
    public function test_gestures_of_the_hands(): void {
        $scene = scene_validator_test::valid_scene();
        $scene['gestures'] = [];
        foreach (['arms-up', 'arms-down', 'arms-out', 'wave', 'still'] as $is) {
            $scene['gestures'][] = ['id' => $is, 'is' => $is, 'name' => ucfirst($is)];
        }
        $scene['gestures'][] = ['id' => 'to', 'is' => 'toward', 'at' => 'z-1', 'name' => 'To the vase'];
        $this->assertSame([], scene_validator::validate($scene));
        $this->assertSame(
            ['arms-up', 'arms-up-over', 'arms-down', 'arms-out', 'arms-out-over', 'wave', 'still', 'still-over', 'to'],
            array_keys(room_actions::names($scene))
        );
        foreach (['m-1', 'z-2'] as $at) {
            $scene['gestures'][5]['at'] = $at;
            $this->assertSame([], scene_validator::validate($scene));
        }
        foreach (['nobody', '', 3, null] as $at) {
            $scene['gestures'][5]['at'] = $at;
            $this->assertSame(
                ['gestures[5].at must name a zone, a thing or a person of the room by its id'],
                scene_validator::validate($scene)
            );
        }
    }

    /**
     * A room with a lamp, a sheet and a cut-out.
     *
     * @param array $change What of the shadow play is otherwise; null takes it away.
     * @return array
     */
    private static function attic(array $change = []): array {
        $scene = scene_validator_test::valid_scene();
        $scene['interactables'][1] = ['id' => 'dog', 'name' => 'The dog'] + $scene['interactables'][1];
        $scene['shadow'] = array_filter(
            $change + ['id' => 'beam', 'lamp' => [0, 1.5, 3],
            'sheet' => ['position' => [0, 2.2, -4], 'rotation' => [0, 0, 0], 'size' => [5, 3]],
            'hands' => ['two' => 'Hold up both hands'],
            'things' => [['object' => 'dog', 'near' => 'Hold the dog near the lamp', 'far' => 'Hold it near the sheet']]],
            fn($value) => $value !== null
        );
            return $scene;
    }

    /**
     * A shadow play is known by what is held into its light.
     */
    public function test_shadow(): void {
        $this->assertSame([], scene_validator::validate(self::attic()));
        $this->assertSame([], scene_validator::validate(self::attic(['things' => null, 'near' => 7])));
        $this->assertSame([], scene_validator::validate(self::attic(['hands' => null, 'id' => str_repeat('x', 20)])));
        $this->assertSame(['beam-dog-near' => 'Hold the dog near the lamp', 'beam-dog-far' => 'Hold it near the sheet',
            'beam-dog-off' => 'The dog: out of the light', 'beam-hands-two' => 'Hold up both hands',
            'beam-hands-off' => 'The hands: out of the light'], room_actions::names(self::attic()));
        $long = self::attic(['id' => str_repeat('x', 20)]);
        $long['interactables'][1]['id'] = $long['shadow']['things'][0]['object'] = str_repeat('y', 38);
        $this->assertSame([], scene_validator::validate($long));
        $this->assertSame(64, max(array_map('strlen', room_actions::event_ids($long))));
        $taken = self::attic();
        $taken['zones'][0]['name'] = 'x';
        $taken['zones'][] = ['id' => 'beam-hands-two', 'name' => 'Z', 'center' => [0, 1, 0], 'size' => [1, 1, 1]];
        $this->assertCount(1, scene_validator::validate($taken));
    }

    /**
     * What a shadow play may not be, each with its message.
     *
     * @return array[]
     */
    public static function wrong_shadows(): array {
        $sheet = ['position' => [0, 2.2, -4], 'rotation' => [0, 0, 0], 'size' => [5, 3]];
        $dog = ['object' => 'dog', 'near' => 'Near'];
        return [
            'an id too long' => [['id' => str_repeat('x', 21)], 'shadow'],
            'no lamp' => [['lamp' => null], 'shadow.lamp'],
            'a lamp beside the sheet' => [['lamp' => [6, 1.5, -4]], 'at least 0.5 metres before or behind the sheet'],
            'a sheet seen from its edge' => [['lamp' => [0, 2.2, 3], 'sheet' => ['rotation' => [0, 90, 0]] + $sheet],
                'at least 0.5 metres before or behind the sheet'],
            'a sheet without a size' => [['sheet' => ['size' => [0, 3]] + $sheet], 'shadow.sheet.size must be two numbers'],
            'near beyond the sheet' => [['near' => 8], 'less than the way from the lamp'],
            'nearer than near' => [['near' => 0.1], 'shadow.near'],
            'nothing to hold' => [['hands' => null, 'things' => null], 'at least one of: hands, things'],
            'hands without a name' => [['hands' => []], 'shadow.hands must have a name for at least one of: one, two'],
            'three hands' => [['hands' => ['three' => 'x']], 'shadow.hands must have a name for at least one of: one, two'],
            'an empty name' => [['hands' => ['one' => '']], 'shadow.hands.one'],
            'no things' => [['things' => []], 'shadow.things must be a list of 1 to 12 things'],
            'a thing that is not there' => [['things' => [['object' => 'cat', 'near' => 'x']]],
                'shadow.things[0].object must name'],
            'a picture' => [['things' => [['object' => 'i-2', 'near' => 'x']]], 'shadow.things[0].object must name'],
            'the same twice' => [['things' => [$dog, $dog]], 'shadow.things[1].object must name'],
            'a thing without a name' => [['things' => [['object' => 'dog']]], 'at least one of: near, far'],
        ];
    }

    /**
     * What a shadow play may not be.
     *
     * @param array $change What is wrong.
     * @param string $message Words of the message.
     */
    #[\PHPUnit\Framework\Attributes\DataProvider('wrong_shadows')]
    public function test_shadow_wrong(array $change, string $message): void {
        $errors = scene_validator::validate(self::attic($change));
        $this->assertCount(1, $errors, implode('; ', $errors));
        $this->assertStringContainsString($message, $errors[0]);
    }

    /**
     * Two hands held out to almost the same place are pointed out; from different places they are told apart.
     */
    public function test_hands_held_out_close_together(): void {
        $this->resetAfterTest();
        $close = function (float $x, array $second = []): array {
            $scene = scene_validator_test::valid_scene();
            $scene['zones'][] = ['id' => 'stand', 'name' => 'Stand', 'center' => [0, 1, 0], 'size' => [2, 2, 2]];
            $scene['zones'][] = ['id' => 'a', 'name' => 'A', 'center' => [0, 1, -5], 'size' => [1, 1, 1]];
            $scene['zones'][] = ['id' => 'b', 'name' => 'B', 'center' => [$x, 1, -5], 'size' => [1, 1, 1]];
            $scene['gestures'] = [['id' => 'to-a', 'is' => 'toward', 'at' => 'a', 'name' => 'To A', 'zone' => 'stand'],
                $second + ['id' => 'to-b', 'is' => 'toward', 'at' => 'b', 'name' => 'To B', 'zone' => 'stand']];
            $graph = ['schema' => 'vrroom-graph/1', 'hidden' => [], 'objectives' => [], 'rules' => []];
            return array_values(array_filter(
                \mod_vrroom\local\story\checker::check([$scene], $graph),
                fn($problem) => $problem['code'] === 'gesture_close'
            ));
        };
        $this->assertCount(1, $close(0.5));
        $this->assertSame('notice', $close(0.5)[0]['severity']);
        $this->assertSame([], $close(5));
        $this->assertSame([], $close(0.5, ['zone' => 'z-1']));
    }

    /**
     * Tasks and rules can name what is done with a thing in the hand and what the body does, and nothing that cannot happen.
     */
    public function test_tasks_and_rules_name_what_is_held_and_done(): void {
        $this->resetAfterTest();
        $scene = self::carried();
        $scene['gestures'] = [['id' => 'duck', 'is' => 'ducked', 'name' => 'Get down'],
            ['id' => 'hello', 'is' => 'wave', 'name' => 'Wave']];
        $scene['shadow'] = self::attic(['things' => [['object' => 'tray', 'far' => 'Far']]])['shadow'];
        $graph = fn(string $id) => ['schema' => 'vrroom-graph/1', 'hidden' => [], 'objectives' => [
            ['id' => 'o1', 'type' => 'interact', 'title' => 'Do it', 'target' => $id, 'points' => 1, 'required' => true]],
            'rules' => []];
        $errors = fn(string $id) => array_filter(
            \mod_vrroom\local\story\checker::check([$scene], $graph($id)),
            fn($problem) => $problem['severity'] === 'error'
        );
        foreach (
            ['tray-spilt', 'tray-hasty', 'tray-tipped-away', 'tray-shield-off', 'duck', 'duck-over', 'hello', 'beam-tray-far',
            'beam-tray-off', 'beam-hands-two'] as $id
        ) {
            $this->assertSame([], editor_manager::cross_check([$scene], $graph($id), []), $id);
            $this->assertSame([], $errors($id), $id);
        }
        foreach (['tray-tipped-left', 'crab-tilted', 'lean', 'hello-over', 'beam-tray-near', 'beam-hands-one'] as $id) {
            $this->assertNotSame([], editor_manager::cross_check([$scene], $graph($id), []), $id);
            $this->assertNotSame([], $errors($id), $id);
        }
    }
}
