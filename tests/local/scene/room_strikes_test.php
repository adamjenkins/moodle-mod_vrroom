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

namespace mod_vrroom\local\scene;

use mod_vrroom\local\graph\graph_validator;
use mod_vrroom\local\story\checker;

defined('MOODLE_INTERNAL') || die();

require_once(__DIR__ . '/scene_validator_test.php');

/**
 * Tests of the places of a room that draw lightning.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(room_strikes::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(checker::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(graph_validator::class)]
final class room_strikes_test extends \advanced_testcase {
    /**
     * A room with a point that draws lightning.
     *
     * @param array $change What is different about the place.
     * @param array $strikes What is different about the strikes.
     * @return array
     */
    private static function scene(array $change = [], array $strikes = []): array {
        $scene = scene_validator_test::valid_scene();
        $place = array_filter($change + ['id' => 'old-one', 'name' => 'The Old One', 'at' => [400, 0, 400]], fn($v) => $v !== null);
        $scene['strikes'] = $strikes + ['every' => [7, 13], 'first' => 6, 'places' => [$place]];
        return $scene;
    }

    /**
     * Places that are right.
     */
    public function test_valid(): void {
        $this->assertSame([], scene_validator::validate(self::scene()));
        $whole = ['glow' => '#eafcff', 'often' => 4, 'draws' => false, 'stays' => true];
        $this->assertSame([], scene_validator::validate(self::scene($whole)));
        $this->assertSame([], scene_validator::validate(self::scene(['at' => null, 'node' => 'strike-old-one'])));
        $this->assertSame(['old-one-Struck'], room_strikes::event_ids(self::scene()));
        $this->assertSame([], room_strikes::event_ids(['strikes' => 'none']));
    }

    /**
     * What is wrong, and the beginning of the words that say so.
     *
     * @return array
     */
    public static function wrong(): array {
        return [
            'no places' => [[], ['places' => []], 'strikes.places must be'],
            'too often' => [[], ['every' => [1, 5]], 'strikes.every must be'],
            'most before least' => [[], ['every' => [9, 5]], 'strikes.every must be'],
            'too soon' => [[], ['first' => 0], 'strikes.first must be'],
            'an id another thing has' => [['id' => 'spawn-1'], [], 'strikes.places[0]'],
            'a long id' => [['id' => str_repeat('a', 58)], [], 'strikes.places[0].id must be at most 57'],
            'nowhere' => [['at' => null], [], 'strikes.places[0] must have one of'],
            'two at once' => [['node' => 'x'], [], 'strikes.places[0] must have one of'],
            'a thing that is not there' => [['at' => null, 'thing' => 'nothing'], [], 'strikes.places[0] must have one of'],
            'a colour that is none' => [['glow' => 'red'], [], 'strikes.places[0].glow'],
            'a word for yes' => [['stays' => 'yes'], [], 'strikes.places[0].stays'],
            'never' => [['often' => 0], [], 'strikes.places[0].often must be'],
        ];
    }

    /**
     * Places that are wrong are refused, in words that say where.
     *
     * @param array $change What is different about the place.
     * @param array $strikes What is different about the strikes.
     * @param string $begins How the message begins.
     */
    #[\PHPUnit\Framework\Attributes\DataProvider('wrong')]
    public function test_wrong(array $change, array $strikes, string $begins): void {
        $scene = self::scene($change, $strikes);
        if ($change === ['id' => 'spawn-1']) {
            $scene['strikes']['places'][0]['id'] = $scene['spawn'][0]['id'];
        }
        $errors = scene_validator::validate($scene);
        $this->assertCount(1, $errors, implode("\n", $errors));
        $this->assertStringStartsWith($begins, $errors[0]);
    }

    /**
     * Nobody arrives under a strike.
     */
    public function test_not_at_a_start(): void {
        $scene = self::scene();
        $scene['strikes']['places'][0]['at'] = $scene['spawn'][0]['position'];
        $errors = scene_validator::validate($scene);
        [$x, , $z] = $scene['spawn'][0]['position'];
        $near = array_filter($scene['spawn'], fn($spawn) => hypot($spawn['position'][0] - $x, $spawn['position'][2] - $z) < 5);
        $this->assertCount(count($near), $errors);
        $this->assertStringContainsString('is less than 5 m from the start point', $errors[0]);
    }

    /**
     * Rules call a strike or let a place draw, and wrong ones are refused.
     */
    public function test_actions(): void {
        $graph = fn(array $action) => ['schema' => 'vrroom-graph/1', 'objectives' => [], 'rules' => [
            ['id' => 'r1', 'on' => ['on' => 'start'], 'actions' => [$action]]]];
        $this->assertSame([], graph_validator::validate($graph(['do' => 'strike', 'target' => 'old-one', 'delay' => 2])));
        $this->assertSame([], graph_validator::validate($graph(['do' => 'draw', 'target' => 'old-one', 'next' => true])));
        $this->assertCount(1, graph_validator::validate($graph(['do' => 'strike'])));
        $this->assertCount(1, graph_validator::validate($graph(['do' => 'draw', 'target' => 'old-one', 'on' => 'no'])));
    }

    /**
     * The story checker: a strike a task waits for can come, unless the place draws none and no rule calls one.
     */
    public function test_story(): void {
        $this->resetAfterTest();
        $codes = fn(array $scene, array $rules = []) => array_column(checker::check([$scene], ['schema' => 'vrroom-graph/1',
            'rules' => $rules, 'objectives' => [['id' => 'o1', 'type' => 'interact', 'title' => 'See it', 'points' => 1,
                'target' => 'old-one-Struck', 'required' => true]]]), 'code');
        $never = $codes(self::scene(['draws' => false]));
        $by = [['id' => 'r1', 'on' => ['on' => 'start'], 'actions' => [['do' => 'draw', 'target' => 'old-one', 'next' => true]]]];
        $this->assertNotEmpty($never);
        $this->assertSame([], array_diff($codes(self::scene(['draws' => false]), $by), $codes(self::scene())));
        $this->assertNotSame($never, $codes(self::scene(['draws' => false]), $by));
        $this->assertContains('strike_unnamed', $codes(self::scene(['name' => null])));
        $this->assertNotContains('strike_unnamed', $codes(self::scene()));
    }

    /**
     * A node that is not there, or that is more than one thing, is found in the model's document.
     */
    public function test_nodes(): void {
        $faults = function (string $node, array $nodes): array {
            return room_strikes::node_faults(self::scene(['at' => null, 'node' => $node]), ['nodes' => $nodes]);
        };
        $wood = [['name' => 'forest', 'children' => [1, 2, 3]], ['name' => 'oak', 'mesh' => 0], ['name' => 'ash', 'mesh' => 1],
            ['name' => 'elm', 'mesh' => 2], ['name' => 'hut', 'mesh' => 3], ['name' => 'empty']];
        $this->assertSame([], $faults('oak', $wood));
        $this->assertSame(['old-one' => 'missing'], $faults('beech', $wood));
        $this->assertSame(['old-one' => 'missing'], $faults('empty', $wood));
        $this->assertSame(['old-one' => 'shared'], $faults('forest', $wood));
        $this->assertSame(['old-one' => 'shared'], $faults('oak', array_merge($wood, [['name' => 'oak', 'mesh' => 4]])));
        // A circle in a broken file ends.
        $this->assertSame(['old-one' => 'missing'], $faults('a', [['name' => 'a', 'children' => [0]]]));
    }
}
