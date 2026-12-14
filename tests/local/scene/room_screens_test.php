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
 * Tests of a room's live text screens (room_screens, DESIGN-airport-round §7): the manifest key checked and turned into
 * what the room page gets.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(room_screens::class)]
final class room_screens_test extends \advanced_testcase {
    /**
     * A room with a cell screen and a sheet screen, as the airport's are written.
     *
     * @return array the manifest room (its bounds and screens)
     */
    private static function room(): array {
        return [
            'bounds' => ['min' => [-15, 0, -10], 'max' => [15, 3.8, 18.2]],
            'screens' => [
                ['name' => 'board_vr214_time', 'position' => [-1.302, 2.181, 4.287], 'yaw' => 0, 'size' => [0.369, 0.118],
                    'bg' => '#0d1824', 'today' => ['layout' => 'cell', 'text' => '13:45', 'color' => '#ffd75e',
                    'font' => 'mono', 'align' => 'left', 'textheight' => 0.62, 'top' => 0.16]],
                ['name' => 'gate7', 'position' => [-9.6, 2.3, -8.418], 'yaw' => 90, 'size' => [1.2, 0.68], 'bg' => '#0d1824',
                    'today' => ['layout' => 'sheet', 'title' => 'VR 214  Edinburgh', 'lines' => ['Now boarding'],
                    'title_color' => '#ffd75e', 'color' => '#ffffff']],
            ],
        ];
    }

    /**
     * The airport's way of writing screens is valid, and each broken in one way is refused.
     */
    public function test_check(): void {
        $errors = [];
        room_screens::check(self::room(), $errors);
        $this->assertSame([], $errors);
        $errors = [];
        room_screens::check(['bounds' => self::room()['bounds']], $errors);
        $this->assertSame([], $errors, 'a room without screens');

        $broken = [
            'not a list' => fn(array &$r) => $r['screens'] = ['gate7' => $r['screens'][1]],
            'seventeen screens' => fn(array &$r) => $r['screens'] = array_map(
                fn($i) => array_merge($r['screens'][1], ['name' => 's' . $i]),
                range(1, 17)
            ),
            'a name twice' => fn(array &$r) => $r['screens'][1]['name'] = 'board_vr214_time',
            'a name with a capital' => fn(array &$r) => $r['screens'][1]['name'] = 'Gate7',
            'outside the bounds' => fn(array &$r) => $r['screens'][1]['position'] = [-20, 2, 0],
            'above the ceiling' => fn(array &$r) => $r['screens'][1]['position'] = [0, 5, 0],
            'a yaw as text' => fn(array &$r) => $r['screens'][1]['yaw'] = '90',
            'wider than 4 m' => fn(array &$r) => $r['screens'][1]['size'] = [4.5, 1],
            'a size of three' => fn(array &$r) => $r['screens'][1]['size'] = [1, 1, 1],
            'a height of 0' => fn(array &$r) => $r['screens'][1]['size'] = [1, 0],
            'a background by name' => fn(array &$r) => $r['screens'][1]['bg'] = 'navy',
            'no today' => function (array &$r) {
                unset($r['screens'][1]['today']);
            },
            'an unknown layout' => fn(array &$r) => $r['screens'][1]['today']['layout'] = 'ticker',
            'seven lines' => fn(array &$r) => $r['screens'][1]['today']['lines'] = array_fill(0, 7, 'x'),
            'a text of 81 characters' => fn(array &$r) => $r['screens'][0]['today']['text'] = str_repeat('8', 81),
            'an unknown font' => fn(array &$r) => $r['screens'][0]['today']['font'] = 'serif',
            'an unknown alignment' => fn(array &$r) => $r['screens'][0]['today']['align'] = 'justify',
            'a text height above 1' => fn(array &$r) => $r['screens'][0]['today']['textheight'] = 1.5,
            'an unknown field' => fn(array &$r) => $r['screens'][0]['today']['blink'] = true,
        ];
        foreach ($broken as $case => $mutate) {
            $room = self::room();
            $mutate($room);
            $errors = [];
            room_screens::check($room, $errors);
            $this->assertNotEmpty($errors, $case);
        }
    }

    /**
     * The room page gets each screen with numbers as numbers and only the fields of what a screen says.
     */
    public function test_def_screens(): void {
        $screens = room_screens::def_screens(self::room());
        $this->assertSame(['board_vr214_time', 'gate7'], array_column($screens, 'name'));
        $this->assertSame([-9.6, 2.3, -8.418], $screens[1]['position']);
        $this->assertSame(90.0, $screens[1]['yaw']);
        $this->assertSame([1.2, 0.68], $screens[1]['size']);
        $this->assertSame(['layout' => 'cell', 'text' => '13:45', 'color' => '#ffd75e', 'font' => 'mono', 'align' => 'left',
            'textheight' => 0.62, 'top' => 0.16], $screens[0]['today']);
        $this->assertSame(['Now boarding'], $screens[1]['today']['lines']);
        $this->assertSame([], room_screens::def_screens([]));
    }

    /**
     * The installed airport's screens reach its room definition (environment_registry) as the room page gets them.
     */
    public function test_airport_def_has_screens(): void {
        $def = environment_registry::get_pack_room('vrroom', 'airport');
        $this->assertNotNull($def);
        $this->assertContains('gate7', array_column($def['screens'], 'name'));
        $this->assertSame([], environment_registry::get_pack_room('vrroom', 'cafe-bar')['screens']);
    }
}
