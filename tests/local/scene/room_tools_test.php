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

/**
 * Tests of tools in the hand, what they work on, and lanes.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(room_tools::class)]
final class room_tools_test extends \advanced_testcase {
    /**
     * What the scene validator says of a room with a stick, a card and a lane.
     *
     * @param array $stick Changes to the stick.
     * @param array $card Changes to the card.
     * @param array|null $lane Changes to the lane; null: no lane.
     * @return string
     */
    private static function verdict(array $stick = [], array $card = [], ?array $lane = null): string {
        require_once(__DIR__ . '/scene_validator_test.php');
        $scene = scene_validator_test::valid_scene();
        $scene['interactables'][] = array_merge(['id' => 'stick', 'kind' => 'grabbable', 'name' => 'Stick', 'shape' => 'cylinder',
            'size' => [0.1, 0.6, 0.1], 'position' => [1, 1, 0], 'rotation' => [0, 0, 0],
            'tool' => ['hand' => 'left', 'stays' => true, 'does' => 'strike', 'marks' => ['verb'], 'speed' => 0.8]], $stick);
        $scene['interactables'][] = array_merge(['id' => 'card', 'kind' => 'text', 'name' => 'Card', 'text' => 'run', 'width' => 1,
            'position' => [1, 1, -2], 'rotation' => [0, 0, 0], 'struck' => ['mark' => 'verb', 'side' => 'left',
            'gone' => true]], $card);
        if ($lane !== null) {
            $scene['lanes'] = [array_merge(['id' => 'lane', 'name' => 'Words', 'at' => [0, 0, 0],
                'things' => [['text' => 'run', 'side' => 'left'], ['text' => 'house', 'side' => 'right']]], $lane)];
        }
        return implode("\n", scene_validator::validate($scene));
    }

    /**
     * What the editor makes is taken.
     */
    public function test_good(): void {
        $this->assertSame('', self::verdict());
        $this->assertSame('', self::verdict(['tool' => []], ['struck' => []]), 'an empty object, as PHP reads it');
        $this->assertSame('', self::verdict(['tool' => ['begins' => true, 'does' => 'light', 'grip' => [0, 0.1, 0],
            'turn' => [0, 90, 0],
            'part' => ['kind' => 'beam', 'from' => [0, 0, 0], 'to' => [0, 1, 0], 'angle' => 12, 'far' => 6], 'on' => ['card'],
            'for' => 1, 'buzz' => 0.2]]));
        $this->assertSame('', self::verdict([], [], ['rounds' => [['take' => 5], ['take' => 8, 'every' => 1.5, 'speed' => 2]],
            'pass' => 0.7, 'turn' => 90, 'from' => 5, 'apart' => 0.6, 'begins' => true]));
    }

    /**
     * How dark a room is, what glows on, and how many beams a thing asks for.
     */
    public function test_dark(): void {
        require_once(__DIR__ . '/scene_validator_test.php');
        $says = fn($dark) => implode("\n", scene_validator::validate(['dark' => $dark] + scene_validator_test::valid_scene()));
        $this->assertSame('', $says(['level' => 0.9, 'glows' => ['exit', 'Lamp glass']]));
        $this->assertSame('', $says([]));
        $this->assertStringContainsString('dark.level', $says(['level' => 1.5]));
        $this->assertStringContainsString('dark.glows', $says(['glows' => ['']]));
        $this->assertStringContainsString('dark', $says(1));
        $this->assertSame('', self::verdict([], ['struck' => ['beams' => 2]]));
        $this->assertStringContainsString('struck.beams', self::verdict([], ['struck' => ['beams' => 9]]));
        $events = room_tools::item_events(['id' => 'vase', 'kind' => 'model', 'name' => 'Vase', 'struck' => ['beams' => 2]]);
        $this->assertSame('Vase: in 2 beams at once', $events['vase-lit-by-2']);
    }

    /**
     * What is wrong is said, with its place.
     *
     * @param array $stick Changes to the stick.
     * @param array $card Changes to the card.
     * @param array|null $lane Changes to the lane.
     * @param string $says What the message holds.
     */
    #[\PHPUnit\Framework\Attributes\DataProvider('bad_provider')]
    public function test_bad(array $stick, array $card, ?array $lane, string $says): void {
        $this->assertStringContainsString($says, self::verdict($stick, $card, $lane));
    }

    /**
     * Tools, things and lanes that are none.
     *
     * @return array[]
     */
    public static function bad_provider(): array {
        return [
            'a tool that is a word' => [['tool' => 'stick'], [], null, '.tool'],
            'a hand nobody has' => [['tool' => ['hand' => 'third']], [], null, '.tool.hand'],
            'a deed nobody knows' => [['tool' => ['does' => 'burn']], [], null, '.tool.does'],
            'too fast' => [['tool' => ['speed' => 11]], [], null, '.tool.speed'],
            'held a mile off' => [['tool' => ['grip' => [0, 9, 0]]], [], null, '.tool.grip'],
            'a part without a kind' => [['tool' => ['part' => ['radius' => 0.1]]], [], null, '.tool.part.kind'],
            'on a thing that is not worked on' => [['tool' => ['on' => ['stick']]], [], null, '"stick"'],
            'on a thing that is not there' => [['tool' => ['on' => ['gone']]], [], null, '"gone"'],
            'a sound that is none' => [['tool' => ['sound' => 'card']], [], null, '.tool.sound'],
            'a mark with a blank' => [['tool' => ['marks' => ['a verb']]], [], null, '.tool.marks'],
            'both at once' => [['struck' => []], [], null, 'struck'],
            'both a tool and physical' => [['physics' => ['mass' => 1]], [], null, 'physics'],
            'a side that is none' => [[], ['struck' => ['side' => 'top']], null, '.struck.side'],
            'gone by a word' => [[], ['struck' => ['gone' => 'yes']], null, '.struck.gone'],
            'a lane without things' => [[], [], ['things' => []], 'lanes[0].things'],
            'a thing that is both' => [[], [], ['things' => [['text' => 'run', 'object' => 'stick']]], 'lanes[0].things[0]'],
            'a tool in a lane' => [[], [], ['things' => [['object' => 'stick']]], 'lanes[0].things[0]'],
            'a word that is too long' => [[], [], ['things' => [['text' => str_repeat('a', 61)]]], 'lanes[0].things[0]'],
            'no place' => [[], [], ['at' => null], 'lanes[0].at'],
            'no rounds' => [[], [], ['rounds' => []], 'lanes[0].rounds'],
            'too many in a round' => [[], [], ['rounds' => [['take' => 101]]], 'lanes[0].rounds[0].take'],
            'an id that is taken' => [[], [], ['id' => 'card'], 'lanes[0]'],
            'an id too long for its endings' => [[], [], ['id' => str_repeat('l', 60)], 'lanes[0]'],
        ];
    }

    /**
     * What tasks and rules hear, with the names a teacher reads.
     */
    public function test_events(): void {
        $stick = ['id' => 'stick', 'kind' => 'model', 'name' => 'Stick', 'tool' => []];
        $this->assertSame(['stick-hit', 'stick-wrong', 'stick-taken', 'stick-put'], array_keys(room_tools::item_events($stick)));
        $this->assertStringContainsString('Stick', room_tools::item_events($stick)['stick-taken']);
        $card = ['id' => 'card', 'kind' => 'image', 'name' => 'Card', 'struck' => ['side' => 'left']];
        $this->assertSame(
            ['card-hit', 'card-hit-left', 'card-hit-right', 'card-wrong', 'card-lit'],
            array_keys(room_tools::item_events($card))
        );
        $this->assertSame([], room_tools::item_events(['id' => 'card', 'kind' => 'image']));
        [$lane] = room_tools::lanes_of(['lanes' => [['id' => 'lane', 'name' => 'Words', 'rounds' => [[], []]],
            ['name' => 'No id']]]);
        $this->assertSame(
            ['lane-started', 'lane-done', 'lane-hit', 'lane-wrong', 'lane-missed', 'lane-round-1', 'lane-round-2'],
            array_keys(room_tools::lane_events($lane))
        );
    }

    /**
     * The page reads the same words: what tools, things and lanes there are.
     */
    public function test_the_page_has_the_same_tables(): void {
        global $CFG;
        $js = file_get_contents($CFG->dirroot . '/mod/vrroom/runtime/builtin/amd/src/toolrules.js');
        $list = fn(array $words) => "['" . implode("', '", $words) . "']";
        $this->assertStringContainsString('const TOOL_ITEMS = ' . $list(room_tools::TOOL_ITEMS), $js);
        $this->assertStringContainsString('const STRUCK_ITEMS = ' . $list(room_tools::STRUCK_ITEMS), $js);
        $this->assertStringContainsString($list(room_tools::PARTS) . '.includes(part.kind)', $js);
        foreach (room_tools::DOES as $does) {
            $this->assertStringContainsString("{$does}: '", $js);
        }
    }
}
