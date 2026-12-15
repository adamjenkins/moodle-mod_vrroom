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
            'screenname', 'toomanyparts', 'outside', 'farapproach', 'behindapproach', 'nofloor', 'modelbase', 'badsky', 'badzone',
            'toowide',
            'fivelevels', 'groundnotzero', 'levelstooclose', 'levelstoofar', 'levelsfalling', 'longlevelname', 'htmllevelname',
            'stairsnoto', 'stairstosame', 'stairstomissing', 'stairsnarrow', 'stairswide', 'stairsdepth', 'stairsrot',
            'stairsfloatto'];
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
            case 'behindapproach':
                // 0.6 m behind the seat (it faces -z): one would step over the seat to sit (the SIST benches, 2026-12-15).
                $doc['places'][3]['approach'] = [3, 0, 2.6];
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
            case 'fivelevels':
                $doc['levels'] = array_map(fn($i) => ['name' => "floor {$i}", 'y' => 3 * $i], range(0, 4));
                break;
            case 'groundnotzero':
                $doc['levels'] = [['name' => 'ground', 'y' => 1]];
                break;
            case 'levelstooclose':
                $doc['levels'][] = ['name' => 'mezzanine', 'y' => 2.3];
                break;
            case 'levelstoofar':
                $doc['levels'][] = ['name' => 'loft', 'y' => 6.5];
                break;
            case 'levelsfalling':
                $doc['levels'][] = ['name' => 'upstairs', 'y' => 3];
                $doc['levels'][] = ['name' => 'between', 'y' => 2.5];
                break;
            case 'longlevelname':
                $doc['levels'][0]['name'] = str_repeat('g', 41);
                break;
            case 'htmllevelname':
                $doc['levels'][0]['name'] = '<i>ground</i>';
                break;
            case 'toowide':
                // A second floor far off: the floors reach across 62 m, past composer_document::MAX_EXTENT.
                $doc['parts'][] = ['type' => 'floor', 'level' => 0, 'x' => 56, 'z' => 0, 'rot' => 0, 'w' => 4, 'd' => 4];
                break;
        }
        if (str_starts_with($broken, 'stairs')) {
            $doc['levels'][] = ['name' => 'upstairs', 'y' => 3];
            $stairs = ['type' => 'stairs', 'level' => 0, 'to' => 1, 'x' => 0, 'z' => 0, 'rot' => 0];
            switch ($broken) {
                case 'stairsnoto':
                    unset($stairs['to']);
                    break;
                case 'stairstosame':
                    $stairs['to'] = 0;
                    break;
                case 'stairstomissing':
                    $stairs['to'] = 2;
                    break;
                case 'stairsnarrow':
                    $stairs['w'] = 0.9;
                    break;
                case 'stairswide':
                    $stairs['w'] = 3.5;
                    break;
                case 'stairsdepth':
                    $stairs['d'] = 4;
                    break;
                case 'stairsrot':
                    $stairs['rot'] = 45;
                    break;
                case 'stairsfloatto':
                    $stairs['to'] = 1.5;
                    break;
            }
            $doc['parts'][] = $stairs;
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

    /**
     * Up to four levels, each 2.4 to 6 m above the one below, are kept, with names of up to 40 characters.
     */
    public function test_levels_kept(): void {
        $this->resetAfterTest();
        $shop = self::shop();
        $shop['levels'] = [['name' => 'ground', 'y' => 0], ['name' => 'first', 'y' => 2.4], ['name' => 'second', 'y' => 8.4],
            ['name' => str_repeat('t', 40), 'y' => 11.4]];
        [$doc, $errors] = composer_document::check(json_encode($shop));
        $this->assertSame([], $errors);
        $this->assertSame([0.0, 2.4, 8.4, 11.4], array_column($doc['levels'], 'y'));
        $this->assertSame(4, composer_document::MAX_LEVELS);
    }

    /**
     * A level's ceiling (the top level's roof) is kept when 'flat', left out when 'none' or not given, so a room that
     * chose none is stored exactly as before; anything else is refused. It never changes the walk floor or the room.
     */
    public function test_level_ceiling_kept_and_inert(): void {
        $this->resetAfterTest();
        $catalogue = composer_document::catalogue();
        [$plain, $errors] = composer_document::check(json_encode(self::two_levels()));
        $this->assertSame([], $errors);

        $none = self::two_levels();
        $none['levels'][0]['ceiling'] = 'none';
        [$doc, $errors] = composer_document::check(json_encode($none));
        $this->assertSame([], $errors);
        $this->assertSame($plain, $doc, 'none is stored as no ceiling at all');

        $covered = self::two_levels();
        $covered['levels'][0]['ceiling'] = 'flat';
        $covered['levels'][1]['ceiling'] = 'flat';
        [$doc, $errors] = composer_document::check(json_encode($covered));
        $this->assertSame([], $errors);
        $this->assertSame(['flat', 'flat'], array_column($doc['levels'], 'ceiling'));
        $this->assertSame(
            composer_walk::walk($plain, $catalogue)['glb'],
            composer_walk::walk($doc, $catalogue)['glb'],
            'a ceiling or a roof is never walked on'
        );
        $this->assertSame(composer_document::room($plain, $catalogue), composer_document::room($doc, $catalogue));

        $bad = self::two_levels();
        $bad['levels'][1]['ceiling'] = 'vaulted';
        [, $errors] = composer_document::check(json_encode($bad));
        $this->assertCount(1, $errors);
        $this->assertStringContainsString('levels[1].ceiling', $errors[0]);
    }

    /**
     * A composition with a ground floor and an upper floor 3 m up, a flight between them, and a seat upstairs.
     *
     * @return array The composition.
     */
    private static function two_levels(): array {
        $shop = self::shop();
        $shop['levels'] = [['name' => 'ground', 'y' => 0], ['name' => 'upstairs', 'y' => 3]];
        $shop['parts'][] = ['type' => 'floor', 'level' => 1, 'x' => 0, 'z' => 0, 'w' => 8, 'd' => 6, 'rot' => 0];
        $shop['parts'][] = ['type' => 'stairs', 'level' => 0, 'to' => 1, 'x' => -2, 'z' => 0.5, 'rot' => 90, 'w' => 1.5];
        $shop['places'][] = ['kind' => 'seat', 'name' => 'chair_2', 'position' => [2, 3.45, 2], 'yaw' => 0];
        return $shop;
    }

    /**
     * A stairs part keeps its level, the level it rises to and its width; a seat upstairs gets its approach on the
     * upper floor; and the room has the levels, a stairs entry for the flight and bounds reaching 3 m above the top level.
     */
    public function test_room_levels_and_stairs(): void {
        $this->resetAfterTest();
        [$doc, $errors] = composer_document::check(json_encode(self::two_levels()));
        $this->assertSame([], $errors);
        $stairs = $doc['parts'][6];
        $expected = ['type' => 'stairs', 'level' => 0, 'to' => 1, 'x' => -2.0, 'z' => 0.5, 'rot' => 90, 'w' => 1.5];
        $this->assertSame($expected, $stairs);
        $this->assertSame(1, composer_document::level_of($doc['levels'], 3.45));
        $this->assertSame(0, composer_document::level_of($doc['levels'], 0.45));
        $this->assertEqualsWithDelta([2.0, 3.0, 2.6], $doc['places'][6]['approach'], 1e-6);

        $room = composer_document::room($doc, composer_document::catalogue());
        $this->assertSame([['name' => 'level_1', 'y' => 0.0], ['name' => 'level_2', 'y' => 3.0]], $room['levels']);
        $this->assertCount(1, $room['stairs']);
        $flight = $room['stairs'][0];
        $this->assertSame('stairs_1', $flight['name']);
        // Rising 3 m: 17 risers, 5.1 m long, along +x (rot 90) from x -4.55 to 0.55.
        $this->assertEqualsWithDelta([-4.55, 0.0, 0.5], $flight['foot'], 1e-9);
        $this->assertEqualsWithDelta([0.55, 3.0, 0.5], $flight['head'], 1e-9);
        $this->assertEqualsWithDelta(1.5, $flight['width'], 1e-9);
        $this->assertEqualsWithDelta(6.0, $room['bounds']['max'][1], 1e-9);
        $this->assertEqualsWithDelta(-4.55 - composer_document::MARGIN, $room['bounds']['min'][0], 1e-9);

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
     * A one-level room has no levels and no stairs in its manifest room.
     */
    public function test_one_level_room_has_no_levels_or_stairs(): void {
        $this->resetAfterTest();
        [$doc] = composer_document::check(json_encode(self::shop()));
        $room = composer_document::room($doc, composer_document::catalogue());
        $this->assertArrayNotHasKey('levels', $room);
        $this->assertArrayNotHasKey('stairs', $room);
    }

    /**
     * A room made from an uploaded model: no parts, the ground level only, a start, a spot and a seat.
     *
     * @return array The composition.
     */
    public static function hall(): array {
        return [
            'schema' => 'vrroom-composer/1',
            'id' => 'my-hall',
            'title' => 'My hall',
            'base' => ['kind' => 'model', 'asset' => ['itemid' => 3, 'filename' => 'Main Hall.GLB']],
            'levels' => [['name' => 'ground', 'y' => 0]],
            'parts' => [],
            'places' => [
                ['kind' => 'start', 'name' => 'start', 'position' => [0, 0, 0], 'yaw' => 180],
                ['kind' => 'spot', 'name' => 'stage', 'position' => [12, 0.5, -30], 'yaw' => 0],
                ['kind' => 'seat', 'name' => 'bench_1', 'position' => [1, 0.45, 1], 'yaw' => 0,
                    'approach' => [1, 0, 1.6]],
            ],
        ];
    }

    /**
     * A model room's composition is accepted with its asset, and its room's bounds are the model's grown by 0.5 m, at
     * least 3.5 m high; the room passes the room checks of every package.
     */
    public function test_model_room(): void {
        $this->resetAfterTest();
        [$doc, $errors] = composer_document::check(json_encode(self::hall()));
        $this->assertSame([], $errors);
        $this->assertTrue(composer_document::is_model($doc));
        $this->assertSame(['kind' => 'model', 'asset' => ['itemid' => 3, 'filename' => 'Main Hall.GLB']], $doc['base']);
        $this->assertSame([], $doc['parts']);
        // With no floor parts, a place is anywhere within reach: the walk floor decides where it may be.
        $this->assertSame([12.0, 0.5, -30.0], $doc['places'][1]['position']);

        $catalogue = composer_document::catalogue();
        $flat = ['min' => [-14, 0, -32], 'max' => [14, 0.2, 2]];
        $room = composer_document::room($doc, $catalogue, $flat);
        $this->assertEqualsWithDelta([-14.5, -0.5, -32.5], $room['bounds']['min'], 1e-6);
        $this->assertEqualsWithDelta([14.5, 3.5, 2.5], $room['bounds']['max'], 1e-6);
        $tall = composer_document::room($doc, $catalogue, ['min' => [-14, -1, -32], 'max' => [14, 9, 2]]);
        $this->assertEqualsWithDelta([-14.5, -1.5, -32.5], $tall['bounds']['min'], 1e-6);
        $this->assertEqualsWithDelta([14.5, 9.5, 2.5], $tall['bounds']['max'], 1e-6);
        $this->assertSame('walk.glb', $room['walk']);
        $this->assertArrayNotHasKey('levels', $room);
        $this->assertArrayNotHasKey('stairs', $room);
        $this->assertSame(['stage'], array_column($room['spots'], 'name'));

        $room['name'] = 'room_package';
        $room['file'] = 'rooms/my-hall/room.glb';
        $room['bytes'] = 1000;
        $room['credit'] = '';
        $room['licence'] = '';
        $room['source'] = '';
        $files = new package_file_source('my-hall', ['room.glb' => 1000, 'walk.glb' => 200]);
        $this->assertSame([], environment_registry::check_package_room('my-hall', $room, $files));

        // A kit room is built as before, whatever bounds are passed.
        [$shop] = composer_document::check(json_encode(self::shop()));
        $this->assertSame(composer_document::room($shop, $catalogue), composer_document::room($shop, $catalogue, $flat));
    }

    /**
     * A model room's room cannot be built without its model's bounds.
     */
    public function test_model_room_needs_bounds(): void {
        $this->resetAfterTest();
        [$doc] = composer_document::check(json_encode(self::hall()));
        $this->expectException(\coding_exception::class);
        composer_document::room($doc, composer_document::catalogue());
    }

    /**
     * A model room's places reach as far as its model does: its bounds plus MODEL_REACH along x, y and z, so a model
     * larger than REACH (200 m) can have places out to its edges; without the bounds, only package_reader::INSIDE_REACH
     * holds them (the store checks again once it has read the model). A kit room keeps REACH.
     */
    public function test_model_place_reach_follows_model(): void {
        $this->resetAfterTest();
        // The airport room model's bounds: a 500 m ground and a sky dome.
        $airport = ['min' => [-249.9, -57.4, -249.9], 'max' => [249.9, 230, 249.9]];
        $at = function (array $position, ?array $bounds): ?array {
            $doc = self::hall();
            $doc['places'][1]['position'] = $position;
            return composer_document::check(json_encode($doc), $bounds)[0];
        };
        // Before follow-up 3, a place 254 m out was refused by REACH even though the model reaches 250 m.
        $doc = $at([254, 0.5, -30], $airport);
        $this->assertNotNull($doc, 'within the bounds plus 5 m');
        $this->assertSame([254.0, 0.5, -30.0], $doc['places'][1]['position']);
        $this->assertNotNull($at([-254.5, 234, 254.5], $airport), 'every axis within 5 m of the bounds');
        $this->assertNull($at([255.5, 0.5, -30], $airport), 'more than 5 m past the bounds along x');
        $this->assertNull($at([12, 0.5, -255.5], $airport), 'more than 5 m past the bounds along z');
        $this->assertNull($at([12, 235.5, -30], $airport), 'more than 5 m above the model');
        $this->assertNull($at([12, -62.5, -30], $airport), 'more than 5 m below the model');

        // A small model holds its places close.
        $small = ['min' => [-2, 0, -2], 'max' => [2, 3, 2]];
        $this->assertNull($at([12, 0.5, -30], $small));
        $this->assertNotNull($at([6.5, 0.5, -6.5], $small));

        // Bounds that are not numbers are as none.
        $this->assertNotNull($at([254, 0.5, -30], ['min' => [NAN, 0, 0], 'max' => [1, 1, 1]]));
        // With no bounds yet: anywhere within package_reader::INSIDE_REACH.
        $this->assertNotNull($at([254, 0.5, -30], null));
        $this->assertNotNull($at([500, 0.5, -500], null));
        $this->assertNull($at([500.5, 0.5, 0], null));
        $huge = ['min' => [-600, -1, -600], 'max' => [600, 10, 600]];
        $this->assertNull($at([550, 0.5, 0], $huge), 'no further than a package allows');

        // A kit room keeps its own rule, whatever bounds are passed.
        $shop = self::shop();
        [$kit] = composer_document::check(json_encode($shop), $airport);
        $this->assertNotNull($kit);
        $shop['places'][0]['position'] = [250, 0, 0];
        $this->assertNull(composer_document::check(json_encode($shop), $airport)[0]);
    }

    /**
     * What each broken model composition changes in the good one.
     *
     * @return array [name => [name]]
     */
    public static function broken_model_provider(): array {
        $names = ['noasset', 'itemidzero', 'itemidstring', 'itemidfloat', 'nofilename', 'gltf', 'folder', 'backslash',
            'dotsonly', 'hasparts', 'twolevels', 'groundraised', 'farplace', 'unknownkind'];
        return array_combine($names, array_map(fn($n) => [$n], $names));
    }

    /**
     * A broken model composition is refused, with reasons.
     *
     * @param string $broken What is broken (broken_model_provider()).
     */
    #[\PHPUnit\Framework\Attributes\DataProvider('broken_model_provider')]
    public function test_broken_model_refused(string $broken): void {
        $this->resetAfterTest();
        $doc = self::hall();
        switch ($broken) {
            case 'noasset':
                unset($doc['base']['asset']);
                break;
            case 'itemidzero':
                $doc['base']['asset']['itemid'] = 0;
                break;
            case 'itemidstring':
                $doc['base']['asset']['itemid'] = '3';
                break;
            case 'itemidfloat':
                $doc['base']['asset']['itemid'] = 3.5;
                break;
            case 'nofilename':
                unset($doc['base']['asset']['filename']);
                break;
            case 'gltf':
                $doc['base']['asset']['filename'] = 'hall.gltf';
                break;
            case 'folder':
                $doc['base']['asset']['filename'] = 'rooms/hall.glb';
                break;
            case 'backslash':
                $doc['base']['asset']['filename'] = '..\\hall.glb';
                break;
            case 'dotsonly':
                $doc['base']['asset']['filename'] = '.glb';
                break;
            case 'hasparts':
                $doc['parts'] = [['type' => 'floor', 'level' => 0, 'x' => 0, 'z' => 0, 'w' => 8, 'd' => 6, 'rot' => 0]];
                break;
            case 'twolevels':
                $doc['levels'][] = ['name' => 'upstairs', 'y' => 3];
                break;
            case 'groundraised':
                $doc['levels'] = [['name' => 'ground', 'y' => 1]];
                break;
            case 'farplace':
                // Past package_reader::INSIDE_REACH: refused even before the model's bounds are known.
                $doc['places'][1]['position'] = [501, 0, 0];
                break;
            case 'unknownkind':
                $doc['base']['kind'] = 'photo';
                break;
        }
        [$checked, $errors] = composer_document::check(json_encode($doc));
        $this->assertNull($checked);
        $this->assertNotEmpty($errors);
        foreach ($errors as $error) {
            $this->assertIsString($error);
            $this->assertStringNotContainsString('[[', $error);
        }
    }
}
