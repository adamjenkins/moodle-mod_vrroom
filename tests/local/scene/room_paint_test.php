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
 * Tests for paintings on the walls of a room.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(room_paint::class)]
final class room_paint_test extends \advanced_testcase {
    /**
     * A painting as the editor makes it.
     *
     * @param array $line Changes to its line.
     * @param array $item Changes to the painting.
     * @return array
     */
    private static function painting(array $line = [], array $item = []): array {
        return array_merge([
            'id' => 'pa-1', 'kind' => 'paint', 'name' => 'Paint 1', 'position' => [2, 1.5, -14.6], 'rotation' => [0, 12.345, 0],
            'light' => 0.35, 'unlit' => false,
            'lines' => [array_merge(['tool' => 'spray', 'colour' => '#d3202f', 'size' => 80, 'seed' => 12345,
                'points' => [0, 0, 900, -40]], $line)],
        ], $item);
    }

    /**
     * What the scene validator says of a room with these things more.
     *
     * @param array[] $items The things.
     * @return string
     */
    private static function verdict(array $items): string {
        require_once(__DIR__ . '/scene_validator_test.php');
        $scene = scene_validator_test::valid_scene();
        $scene['interactables'] = array_merge($scene['interactables'], $items);
        return implode("\n", scene_validator::validate($scene));
    }

    /**
     * Paintings the editor makes are taken: each tool, a dot, the limits themselves, no light given.
     */
    public function test_good(): void {
        $this->assertSame('', self::verdict([self::painting()]));
        foreach (room_paint::TOOLS as $tool) {
            $this->assertSame('', self::verdict([self::painting(['tool' => $tool, 'points' => [0, 0]])]), $tool);
        }
        $this->assertSame('', self::verdict([self::painting(['size' => room_paint::MAX_SIZE, 'seed' => room_paint::MAX_SEED,
            'points' => [-room_paint::MAX_REACH, room_paint::MAX_REACH]], ['alt' => 'An arrow to the door'])]));
        $plain = self::painting();
        unset($plain['light'], $plain['unlit']);
        $this->assertSame('', self::verdict([$plain]));
    }

    /**
     * A line that is none is refused, and says where it is.
     *
     * @param array $line What is wrong with it.
     */
    #[\PHPUnit\Framework\Attributes\DataProvider('bad_line_provider')]
    public function test_bad_line(array $line): void {
        $this->assertStringContainsString('.lines[0] must be a line', self::verdict([self::painting($line)]));
    }

    /**
     * Lines that are none.
     *
     * @return array[]
     */
    public static function bad_line_provider(): array {
        return [
            'a tool nobody has' => [['tool' => 'laser']],
            'a colour with more in it' => [['colour' => '#d3202f;x']],
            'a colour and a new line' => [['colour' => "#d3202f\n"]],
            'too thick' => [['size' => 401]],
            'too thin' => [['size' => 1]],
            'a broken thickness' => [['size' => 80.5]],
            'no seed' => [['seed' => 0]],
            'a seed as text' => [['seed' => '12']],
            'half a point' => [['points' => [0, 0, 5]]],
            'no point' => [['points' => []]],
            'a point that is not whole' => [['points' => [0, 0.5]]],
            'a point too far off' => [['points' => [0, 8001]]],
            'points by name' => [['points' => ['x' => 1, 'y' => 2]]],
            'something more' => [['onload' => 'x']],
        ];
    }

    /**
     * A painting's own values, and how much of it there may be.
     */
    public function test_bad_painting(): void {
        foreach ([0, -1, 1.5, '1', null] as $light) {
            $this->assertStringContainsString('.light must be', self::verdict([self::painting([], ['light' => $light])]));
        }
        $this->assertStringContainsString('.unlit must be', self::verdict([self::painting([], ['unlit' => 1])]));
        $this->assertStringContainsString('.alt', self::verdict([self::painting([], ['alt' => ['x']])]));
        $line = self::painting()['lines'][0];
        $many = array_fill(0, room_paint::MAX_LINES + 1, $line);
        foreach ([[], null, 'x', ['a' => $line], $many] as $lines) {
            $this->assertStringContainsString('.lines must be a list', self::verdict([self::painting([], ['lines' => $lines])]));
        }
        $long = array_fill(0, room_paint::MAX_POINTS * 2 + 2, 0);
        $this->assertStringContainsString('too many points', self::verdict([self::painting(['points' => $long])]));
    }

    /**
     * One mark, or one word in any writing.
     */
    public function test_made(): void {
        $made = function (array $more, array $less = ['lines']): array {
            return array_diff_key(array_merge(self::painting(), ['tool' => 'chalk', 'colour' => '#f4f4ef', 'size' => 30,
                'seed' => 7, 'high' => 600], $more), array_flip($less));
        };
        foreach (room_paint::MARKS as $mark) {
            $this->assertSame('', self::verdict([$made(['mark' => $mark])]), $mark);
        }
        foreach (['Look up!', '左へ', str_repeat('あ', room_paint::MAX_TEXT), '<b>x</b>'] as $text) {
            $this->assertSame('', self::verdict([$made(['text' => $text])]), $text);
        }
        foreach (['skull', null, ['arrow']] as $mark) {
            $this->assertStringContainsString('.mark is not', self::verdict([$made(['mark' => $mark])]));
        }
        foreach (['', '  ', null, 5, "two\nlines", str_repeat('a', room_paint::MAX_TEXT + 1)] as $text) {
            $this->assertStringContainsString('.text must be', self::verdict([$made(['text' => $text])]));
        }
        $wrong = [['high' => 19], ['high' => 8001], ['high' => '600'], ['size' => 0], ['seed' => 0], ['tool' => 'laser'],
            ['colour' => 'red']];
        foreach ($wrong as $bad) {
            $this->assertStringContainsString('must have a tool', self::verdict([$made(['mark' => 'arrow'] + $bad)]));
        }
        $this->assertStringContainsString('must have a tool', self::verdict([$made(['mark' => 'arrow'], ['lines', 'high'])]));
        $this->assertStringContainsString('either lines', self::verdict([$made(['mark' => 'arrow', 'text' => 'x'])]));
        $this->assertStringContainsString('either lines', self::verdict([$made(['mark' => 'arrow'], [])]));
    }

    /**
     * A picture of the activity's files, painted.
     */
    public function test_picture(): void {
        $file = ['area' => 'assets', 'itemid' => 3, 'filepath' => '/', 'filename' => 'logo.png'];
        $picture = function (array $more = []) use ($file): array {
            $item = array_merge(self::painting(), ['file' => $file, 'tool' => 'spray', 'wide' => 1000, 'cutout' => true], $more);
            unset($item['lines']);
            return $item;
        };
        $this->assertSame('', self::verdict([$picture()]));
        $plain = $picture(['tool' => 'marker', 'wide' => room_paint::MAX_WIDE]);
        unset($plain['cutout']);
        $this->assertSame('', self::verdict([$plain]));
        foreach ([['wide' => 49], ['wide' => 1000.5], ['wide' => null], ['tool' => 'laser'], ['cutout' => 1]] as $bad) {
            $this->assertStringContainsString('must have a tool and a width', self::verdict([$picture($bad)]));
        }
        $this->assertStringContainsString('.file', self::verdict([$picture(['file' => ['area' => 'models'] + $file])]));
        $this->assertStringContainsString('.file', self::verdict([$picture(['file' => 'https://example.com/x.png'])]));
        $this->assertStringContainsString('either lines', self::verdict([$picture(['mark' => 'arrow'])]));
    }

    /**
     * What a painting is painted with, and a tool in the hand, have the same key: both are taken in one room, a tool that is only
     * a word is refused on any other thing, and a painting has no events of a tool.
     */
    public function test_beside_a_tool_in_the_hand(): void {
        $arrow = array_diff_key(self::painting([], ['id' => 'arrow', 'mark' => 'arrow', 'tool' => 'chalk', 'colour' => '#f4f4ef',
            'size' => 30, 'seed' => 7, 'high' => 600]), ['lines' => 1]);
        $stick = ['id' => 'stick', 'kind' => 'grabbable', 'name' => 'Stick', 'shape' => 'box', 'size' => [0.1, 0.1, 0.6],
            'position' => [1, 1, 0], 'rotation' => [0, 0, 0], 'tool' => ['does' => 'strike']];
        $this->assertSame('', self::verdict([$arrow, $stick]));
        foreach (['grabbable', 'model', 'text', 'hotspot'] as $kind) {
            $wrong = ['kind' => $kind, 'tool' => 'chalk'] + $stick;
            $this->assertStringContainsString('.tool must be', self::verdict([$wrong]), $kind);
        }
        $this->assertStringContainsString('must have a tool', self::verdict([['tool' => ['does' => 'strike']] + $arrow]));
        $this->assertSame([], room_tools::item_events($arrow));
        $this->assertCount(4, room_tools::item_events($stick));
    }

    /**
     * The relief of an uneven wall.
     */
    public function test_relief(): void {
        $relief = ['cols' => 3, 'rows' => 2, 'box' => [-500, -200, 500, 200], 'z' => [0, -40, room_paint::NO_WALL, 300, -300, 0]];
        $this->assertSame('', self::verdict([self::painting([], ['relief' => $relief])]));
        $wrong = [
            ['cols' => 18], ['rows' => 1], ['cols' => 4], ['box' => [500, -200, -500, 200]], ['box' => [0, 0, 1]],
            ['box' => [0, 0, 1, 99999]], ['z' => [0, 0, 0, 0, 0, 301]], ['z' => [0, 0, 0, 0, 0, 0.5]], ['z' => ['a' => 0]],
            ['more' => 1],
        ];
        foreach ($wrong as $bad) {
            $changed = self::painting([], ['relief' => $bad + $relief]);
            $this->assertStringContainsString('.relief must be', self::verdict([$changed]));
        }
        $this->assertStringContainsString('.relief must be', self::verdict([self::painting([], ['relief' => null])]));
    }

    /**
     * As many paintings in a room as are allowed, and one more.
     */
    public function test_many(): void {
        $items = [];
        for ($i = 0; $i < room_paint::MAX_PAINTINGS; $i++) {
            $items[] = self::painting([], ['id' => "pa-{$i}"]);
        }
        $this->assertSame('', self::verdict($items));
        $items[] = self::painting([], ['id' => 'pa-more']);
        $this->assertStringContainsString('at most 60 paintings', self::verdict($items));
    }
}
