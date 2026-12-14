<?php
// This file is part of Moodle - http://moodle.org/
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

namespace mod_vrroom\local\composer;

use mod_vrroom\local\packages\package_file_source;
use mod_vrroom\local\scene\environment_registry;

/**
 * Tests of the room composer's composition: its checks, and the manifest room built from it.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(composer_document::class)]
final class composer_document_test extends \advanced_testcase {
    /**
     * A small shop: an 8 x 6 m floor, a counter, a chair and a sign, with a start, a spot, a zone, a seat, a screen
     * and a PA spot.
     *
     * @return array The composition.
     */
    public static function shop(): array {
        return [
            'schema' => 'vrroom-composer/1',
            'id' => 'my-shop',
            'title' => 'My shop',
            'grid' => 0.5,
            'base' => ['kind' => 'kit'],
            'levels' => [['name' => 'ground', 'y' => 0]],
            'parts' => [
                ['type' => 'floor', 'level' => 0, 'x' => 0, 'z' => 0, 'w' => 8, 'd' => 6, 'rot' => 0, 'style' => 'wood'],
                ['type' => 'counter', 'level' => 0, 'x' => 0, 'z' => -1.5, 'w' => 2, 'rot' => 0],
                ['type' => 'chair', 'level' => 0, 'x' => 3, 'z' => 2, 'rot' => 180],
                ['type' => 'sign', 'level' => 0, 'x' => 0, 'z' => -2.9, 'rot' => 0, 'text' => 'Café & bar'],
                ['type' => 'wall', 'level' => 0, 'x1' => -4, 'z1' => -3, 'x2' => 4, 'z2' => -3,
                    'openings' => [['kind' => 'door', 'at' => 6], ['kind' => 'window', 'at' => 2]]],
            ],
            'places' => [
                ['kind' => 'start', 'name' => 'start', 'position' => [0, 0, 1.5], 'yaw' => 180],
                ['kind' => 'spot', 'name' => 'till', 'position' => [2.5, 0, 0], 'yaw' => 0],
                ['kind' => 'zone', 'name' => 'queue', 'min' => [-3, 0, 1], 'max' => [-2, 2, 2]],
                ['kind' => 'seat', 'name' => 'chair_1', 'position' => [3, 0.45, 2], 'yaw' => 180],
                ['kind' => 'screen', 'name' => 'menu', 'position' => [0, 1.6, -2.8], 'yaw' => 0, 'size' => [1.2, 0.7]],
                ['kind' => 'pa', 'name' => 'pa', 'position' => [-3, 0, -2]],
            ],
            'sky' => '#20242a',
            'mood' => 'day',
        ];
    }

    /**
     * A good composition passes, and its room passes the room checks every uploaded package's room passes.
     */
    public function test_good_composition_makes_a_valid_room(): void {
        $this->resetAfterTest();
        [$doc, $errors] = composer_document::check(json_encode(self::shop()));
        $this->assertSame([], $errors);
        $this->assertNotNull($doc);
        $this->assertSame('my-shop', $doc['id']);
        $this->assertSame('Café & bar', $doc['parts'][3]['text']);
        // A seat with no approach gets one 0.6 m in front of it, on the floor.
        $this->assertEqualsWithDelta([3.0, 0.0, 1.4], $doc['places'][3]['approach'], 1e-6);

        $room = composer_document::room($doc, composer_document::catalogue());
        $this->assertSame(['position' => [0.0, 0.0, 1.5], 'yaw' => 180.0], $room['start']);
        $this->assertSame('start', $room['spawns'][0]['name']);
        $this->assertSame(['till', 'pa'], array_column($room['spots'], 'name'));
        $this->assertSame('queue', $room['zones'][0]['name']);
        $this->assertSame('chair_1', $room['seats'][0]['name']);
        $this->assertSame('menu', $room['screens'][0]['name']);
        $this->assertSame('walk.glb', $room['walk']);
        $this->assertSame([], $room['anchors']);
        $this->assertEqualsWithDelta([-4.5, -0.5, -3.5], $room['bounds']['min'], 1e-6);
        $this->assertEqualsWithDelta([4.5, 3.6, 3.5], $room['bounds']['max'], 1e-6);

        // The room as the package reader hands it to the registry (package_reader::package()).
        $room['name'] = 'room_package';
        $room['file'] = 'rooms/my-shop/room.glb';
        $room['bytes'] = 1000;
        $room['credit'] = '';
        $room['licence'] = '';
        $room['source'] = '';
        $files = new package_file_source('my-shop', ['room.glb' => 1000, 'walk.glb' => 200]);
        $this->assertSame([], environment_registry::check_package_room('my-shop', $room, $files));
    }

    /**
     * What each broken composition changes in the good one.
     *
     * @return array [name => [name]]
     */
    public static function broken_provider(): array {
        $names = ['notjson', 'schema', 'id', 'emptytitle', 'htmltitle', 'longtitle', 'unknowntype', 'rot', 'infinite',
            'diagonalwall', 'doortoowide', 'longsign', 'notresizable', 'twostarts', 'nostart', 'samespot', 'paspot',
            'screenname', 'toomanyparts', 'outside', 'farapproach', 'nofloor', 'modelbase', 'badsky', 'badzone', 'toowide'];
        return array_combine($names, array_map(fn($n) => [$n], $names));
    }

    /**
     * A broken composition is refused, with reasons.
     *
     * @param string $broken What is broken (broken_provider()).
     */
    #[\PHPUnit\Framework\Attributes\DataProvider('broken_provider')]
    public function test_broken_composition_refused(string $broken): void {
        $this->resetAfterTest();
        $doc = self::shop();
        $json = null;
        switch ($broken) {
            case 'notjson':
                $json = '{"schema": "vrroom-composer/1",';
                break;
            case 'schema':
                $doc['schema'] = 'vrroom-composer/2';
                break;
            case 'id':
                $doc['id'] = 'My Shop';
                break;
            case 'emptytitle':
                $doc['title'] = '  ';
                break;
            case 'htmltitle':
                $doc['title'] = '<b>Shop</b>';
                break;
            case 'longtitle':
                $doc['title'] = str_repeat('a', 101);
                break;
            case 'unknowntype':
                $doc['parts'][] = ['type' => 'rocket', 'x' => 0, 'z' => 0, 'rot' => 0];
                break;
            case 'rot':
                $doc['parts'][1]['rot'] = 45;
                break;
            case 'infinite':
                $json = str_replace('"x":3,', '"x":1e400,', json_encode($doc));
                $this->assertStringContainsString('1e400', $json);
                break;
            case 'diagonalwall':
                $doc['parts'][4]['z2'] = -2;
                break;
            case 'doortoowide':
                $doc['parts'][4]['openings'][0]['at'] = 7.8;
                break;
            case 'longsign':
                $doc['parts'][3]['text'] = str_repeat('x', 61);
                break;
            case 'notresizable':
                $doc['parts'][2]['w'] = 2;
                break;
            case 'twostarts':
                $doc['places'][] = ['kind' => 'start', 'name' => 'second', 'position' => [1, 0, 1]];
                break;
            case 'nostart':
                array_shift($doc['places']);
                break;
            case 'samespot':
                $doc['places'][] = ['kind' => 'spot', 'name' => 'till', 'position' => [1, 0, 1]];
                break;
            case 'paspot':
                $doc['places'][5]['name'] = 'till';
                break;
            case 'screenname':
                $doc['places'][4]['name'] = '1menu';
                break;
            case 'toomanyparts':
                $doc['parts'] = array_fill(0, 401, $doc['parts'][2]);
                break;
            case 'outside':
                $doc['places'][1]['position'] = [20, 0, 0];
                break;
            case 'farapproach':
                $doc['places'][3]['approach'] = [3, 0, 0];
                break;
            case 'nofloor':
                array_shift($doc['parts']);
                break;
            case 'modelbase':
                $doc['base'] = ['kind' => 'model', 'asset' => ['itemid' => 3, 'filename' => 'hall.glb']];
                break;
            case 'badsky':
                $doc['sky'] = 'blue';
                break;
            case 'badzone':
                $doc['places'][2]['max'] = [-4, 2, 2];
                break;
            case 'toowide':
                // A second floor far off: the floors reach across 62 m, past composer_document::MAX_EXTENT.
                $doc['parts'][] = ['type' => 'floor', 'level' => 0, 'x' => 56, 'z' => 0, 'rot' => 0, 'w' => 4, 'd' => 4];
                break;
        }
        [$checked, $errors] = composer_document::check($json ?? json_encode($doc));
        $this->assertNull($checked);
        $this->assertNotEmpty($errors);
        foreach ($errors as $error) {
            $this->assertIsString($error);
            $this->assertStringNotContainsString('[[', $error);
        }
    }

    /**
     * A clean composition keeps only the contract's keys: what else the browser sends is left out.
     */
    public function test_unknown_keys_left_out(): void {
        $this->resetAfterTest();
        $shop = self::shop();
        $shop['script'] = 'alert(1)';
        $shop['parts'][0]['onclick'] = 'x';
        $shop['places'][0]['colour'] = '#ffffff';
        [$doc, $errors] = composer_document::check(json_encode($shop));
        $this->assertSame([], $errors);
        $this->assertArrayNotHasKey('script', $doc);
        $this->assertArrayNotHasKey('onclick', $doc['parts'][0]);
        $this->assertArrayNotHasKey('colour', $doc['places'][0]);
    }

    /**
     * The catalogue is read from environments/composer/catalogue.json.
     */
    public function test_catalogue(): void {
        $catalogue = composer_document::catalogue();
        $this->assertSame('vrroom-composer-catalogue/1', $catalogue['schema']);
        foreach (['floor', 'wall', 'counter', 'table', 'chair', 'bench', 'shelf', 'sign', 'plant', 'screen'] as $type) {
            $this->assertArrayHasKey($type, $catalogue['parts']);
        }
    }
}
