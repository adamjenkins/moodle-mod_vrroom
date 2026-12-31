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
 * Tests of canvases to paint on.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(room_canvases::class)]
final class room_canvases_test extends \advanced_testcase {
    /**
     * What the scene validator says of a room with canvases.
     *
     * @param array $changes Changes to a canvas.
     * @param int $count How many of them.
     * @return string
     */
    private static function verdict(array $changes = [], int $count = 1): string {
        require_once(__DIR__ . '/scene_validator_test.php');
        $scene = scene_validator_test::valid_scene();
        for ($i = 1; $i <= $count; $i++) {
            $scene['interactables'][] = array_merge(['id' => "easel{$i}", 'kind' => 'canvas', 'name' => 'My painting',
                'position' => [1, 0, 0], 'rotation' => [0, 0, 0], 'width' => 0.9, 'height' => 0.65], $changes);
        }
        return implode("\n", scene_validator::validate($scene));
    }

    /**
     * What the editor makes is taken, up to the limits.
     */
    public function test_good(): void {
        $this->assertSame('', self::verdict());
        $this->assertSame('', self::verdict(['surface' => 'paper', 'ground' => '#FFFFFF', 'stand' => false, 'keeps' => 'person',
            'brushes' => ['round', 'eraser'], 'paints' => ['#000000'], 'marks' => [1, room_canvases::MAX_STROKES]]));
        $this->assertSame('', self::verdict([], room_canvases::MAX_CANVASES));
        $this->assertNotSame('', self::verdict([], room_canvases::MAX_CANVASES + 1));
    }

    /**
     * What is wrong is refused.
     *
     * @param array $changes Changes to the canvas.
     */
    #[\PHPUnit\Framework\Attributes\DataProvider('bad_provider')]
    public function test_bad(array $changes): void {
        $this->assertNotSame('', self::verdict($changes));
    }

    /**
     * Canvases that are none.
     *
     * @return array[]
     */
    public static function bad_provider(): array {
        return [
            'too small' => [['width' => 0.05]],
            'too large' => [['height' => 7]],
            'a ribbon' => [['width' => 5, 'height' => 0.5]],
            'a size as a word' => [['width' => 'wide']],
            'a surface nobody has' => [['surface' => 'skin']],
            'a colour with more in it' => [['ground' => '#ffffff;x']],
            'no brush' => [['brushes' => []]],
            'a brush nobody has' => [['brushes' => ['broom']]],
            'no paint' => [['paints' => []]],
            'a paint that is none' => [['paints' => ['red']]],
            'a stroke before the first' => [['marks' => [0]]],
            'kept for ever' => [['keeps' => 'ever']],
            'an id too long for its endings' => [['id' => str_repeat('c', 60)]],
        ];
    }

    /**
     * What tasks and rules hear, and the page's tables.
     */
    public function test_events_and_tables(): void {
        global $CFG;
        $canvas = ['id' => 'easel', 'kind' => 'canvas', 'name' => 'My painting', 'marks' => [10]];
        $this->assertSame(
            ['easel-begun', 'easel-strokes-10', 'easel-finished'],
            array_keys(room_canvases::item_events($canvas))
        );
        $this->assertSame([], room_canvases::item_events(['id' => 'easel', 'kind' => 'image']));
        $this->assertSame($canvas, room_canvases::find(['interactables' => [$canvas]], 'easel'));
        $this->assertNull(room_canvases::find(['interactables' => [$canvas]], 'other'));
        $js = file_get_contents($CFG->dirroot . '/mod/vrroom/runtime/builtin/amd/src/canvaspaint-lazy.js');
        preg_match('/export const BRUSHES = \[(.*?)\];/s', $js, $found);
        preg_match_all("/\['([a-z]+)', /", $found[1], $names);
        $this->assertSame(room_canvases::BRUSHES, $names[1]);
        $lang = get_string_manager()->load_component_strings('vrroomruntime_builtin', 'en');
        foreach (room_canvases::BRUSHES as $brush) {
            $this->assertArrayHasKey('canvasbrush' . $brush, $lang);
        }
    }
}
