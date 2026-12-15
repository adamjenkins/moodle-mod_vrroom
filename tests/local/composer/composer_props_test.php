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

/**
 * Tests of the room composer's props (stage 4b): the packs' props.json read and checked, and prop parts in a composition
 * (the document check, the walk floor's obstacles, seats named on a prop).
 *
 * A test cannot install a sub-plugin, so the packs are fixture folders (tests/fixtures/composer/props/<pack>), given to
 * composer_props::phpunit_set_packs(): testgood holds a wooden chair with one seat point and a rug that is no obstacle;
 * testbad holds one good lamp and ten entries each wrong in one way.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(composer_props::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(composer_document::class)]
final class composer_props_test extends \advanced_testcase {
    /**
     * The fixture packs' folder.
     *
     * @return string
     */
    private static function fixtures(): string {
        return __DIR__ . '/../../fixtures/composer/props';
    }

    /**
     * Use only the good fixture pack.
     */
    protected function setUp(): void {
        parent::setUp();
        composer_props::phpunit_set_packs(['testgood' => self::fixtures() . '/testgood']);
    }

    /**
     * Back to the installed packs.
     */
    protected function tearDown(): void {
        composer_props::phpunit_set_packs(null);
        parent::tearDown();
    }

    /**
     * A one-level composition: an 8 x 6 m floor, one more part, and a start.
     *
     * @param array|null $part The part after the floor, or null for none.
     * @param array $places More places, after the start.
     * @return array The composition.
     */
    private static function doc(?array $part, array $places = []): array {
        $parts = [['type' => 'floor', 'level' => 0, 'x' => 0, 'z' => 0, 'w' => 8, 'd' => 6, 'rot' => 0]];
        if ($part !== null) {
            $parts[] = $part;
        }
        return [
            'schema' => 'vrroom-composer/1',
            'id' => 'props-room',
            'title' => 'Props room',
            'grid' => 0.5,
            'base' => ['kind' => 'kit'],
            'levels' => [['name' => 'ground', 'y' => 0]],
            'parts' => $parts,
            'places' => array_merge([['kind' => 'start', 'name' => 'start', 'position' => [-3, 0, -2], 'yaw' => 0]], $places),
        ];
    }

    /**
     * The good pack's props are read with every field, named by their id when the pack has no string, and served.
     */
    public function test_valid_props_are_read(): void {
        $all = composer_props::all();
        $this->assertSame(['testgood/chairwood', 'testgood/rug'], array_keys($all));

        $chair = composer_props::get('testgood/chairwood');
        $this->assertSame('testgood', $chair['pack']);
        $this->assertSame('chairwood', $chair['id']);
        $this->assertSame('chairwood', $chair['name']);
        $this->assertSame('seating', $chair['category']);
        $this->assertSame([0.46, 0.9, 0.5], $chair['size']);
        $this->assertTrue($chair['obstacle']);
        $this->assertSame([['position' => [0.0, 0.45, -0.02], 'yaw' => 0.0]], $chair['seats']);
        $this->assertSame(812, $chair['triangles']);
        $this->assertSame(41234, $chair['bytes']);

        // The rug: no obstacle, no seats, bytes from the file when props.json gives none.
        $rug = composer_props::get('testgood/rug');
        $this->assertFalse($rug['obstacle']);
        $this->assertSame([], $rug['seats']);
        $this->assertSame(filesize(self::fixtures() . '/testgood/composer/props/rug.glb'), $rug['bytes']);

        $this->assertNull(composer_props::get('testgood/nosuch'));
        $this->assertNull(composer_props::get('other/chairwood'));

        $file = composer_props::file('testgood/chairwood');
        $this->assertSame(realpath(self::fixtures() . '/testgood/composer/props/chairwood.glb'), $file['path']);
        $this->assertSame('model/gltf-binary', $file['mimetype']);
        $this->assertNull(composer_props::file('testgood/nosuch'));

        // The revision: the pack's version (1 for a pack that is not installed) and a hash of the file's size and time.
        $revision = composer_props::revision('testgood/chairwood');
        $this->assertMatchesRegularExpression('/^1-[0-9a-f]{10}$/', $revision);
        $this->assertTrue(composer_props::is_current_revision('testgood/chairwood', $revision));
        $this->assertFalse(composer_props::is_current_revision('testgood/chairwood', '1-0000000000'));
        $this->assertSame('', composer_props::revision('testgood/nosuch'));
        $url = composer_props::url('testgood/chairwood')->out(false);
        $this->assertStringContainsString('/mod/vrroom/composerprop.php/testgood/' . $revision . '/chairwood.glb', $url);

        // The page's catalogue: the parts catalogue as it is, and the props with their URLs.
        $this->assertArrayNotHasKey('props', composer_document::catalogue());
        $page = composer_document::page_catalogue();
        $this->assertSame(composer_document::catalogue()['parts'], $page['parts']);
        $this->assertSame(['testgood/chairwood', 'testgood/rug'], array_column($page['props'], 'key'));
        $this->assertSame(
            ['key', 'name', 'category', 'size', 'obstacle', 'seats', 'triangles', 'bytes', 'url'],
            array_keys($page['props'][0])
        );
        $this->assertSame($url, $page['props'][0]['url']);
    }

    /**
     * Every bad entry is left out with a debugging message, and the good entry of the same pack is kept.
     */
    public function test_bad_entries_are_left_out(): void {
        $dir = self::fixtures() . '/testbad';
        $parsed = composer_props::parse(file_get_contents($dir . '/composer/props.json'), 'testbad', $dir);
        $this->assertSame(['testbad/lamp'], array_column($parsed['props'], 'key'));
        $reasons = [
            'props[1]: bad id',
            'props[2]: outside: file is not a .glb file in composer/props/',
            'props[3]: climb: file is not a .glb file in composer/props/',
            'props[4]: missing: file is not a .glb file in composer/props/',
            'props[5]: weapon: unknown category',
            'props[6]: flat: size is not three positive numbers',
            'props[7]: twod: size is not three positive numbers',
            'props[8]: stool: seats are not a list of {position: [x, y, z], yaw}',
            'props[9]: bench: seats are not a list of {position: [x, y, z], yaw}',
            'props[10]: id lamp is given twice',
        ];
        $this->assertSame($reasons, $parsed['errors']);

        composer_props::phpunit_set_packs(['testbad' => $dir, 'testgood' => self::fixtures() . '/testgood']);
        $this->assertSame(['testbad/lamp', 'testgood/chairwood', 'testgood/rug'], array_keys(composer_props::all()));
        $this->assertDebuggingCalledCount(count($reasons));
        // Read once per request: no second round of messages.
        composer_props::all();
        $this->assertDebuggingNotCalled();
    }

    /**
     * A model larger than MAX_BYTES is left out; one of exactly MAX_BYTES is kept. A file that is no props.json of the
     * schema gives no props.
     */
    public function test_too_big_model_is_left_out(): void {
        global $CFG;
        $dir = make_request_directory();
        mkdir($dir . '/composer/props', $CFG->directorypermissions, true);
        $big = fopen($dir . '/composer/props/big.glb', 'w');
        ftruncate($big, composer_props::MAX_BYTES + 1);
        fclose($big);
        $fits = fopen($dir . '/composer/props/fits.glb', 'w');
        ftruncate($fits, composer_props::MAX_BYTES);
        fclose($fits);
        $entry = ['category' => 'decor', 'size' => [1, 1, 1], 'obstacle' => true];
        $json = json_encode(['schema' => 'vrroom-props/1', 'props' => [
            ['id' => 'big', 'file' => 'composer/props/big.glb'] + $entry,
            ['id' => 'fits', 'file' => 'composer/props/fits.glb'] + $entry,
        ]]);
        $parsed = composer_props::parse($json, 'mypack', $dir);
        $this->assertSame(['mypack/fits'], array_column($parsed['props'], 'key'));
        $this->assertSame(composer_props::MAX_BYTES, $parsed['props'][0]['bytes']);
        $this->assertSame(['props[0]: big: file is larger than ' . composer_props::MAX_BYTES . ' bytes'], $parsed['errors']);

        $this->assertSame([], composer_props::parse('{"schema": "vrroom-props/2", "props": []}', 'mypack', $dir)['props']);
        $this->assertSame([], composer_props::parse('not json', 'mypack', $dir)['props']);
    }

    /**
     * A model in composer/props/ that is a symbolic link to a .glb outside the folder is left out (the reader takes
     * the real path), and composerprop.php gets no file for it; a real model beside it is kept.
     */
    public function test_symlink_out_of_the_folder_is_left_out(): void {
        global $CFG;
        $rug = self::fixtures() . '/testgood/composer/props/rug.glb';
        $outside = make_request_directory();
        copy($rug, $outside . '/outside.glb');
        $dir = make_request_directory();
        mkdir($dir . '/composer/props', $CFG->directorypermissions, true);
        copy($rug, $dir . '/composer/props/real.glb');
        $this->assertTrue(symlink($outside . '/outside.glb', $dir . '/composer/props/link.glb'));
        $entry = ['category' => 'decor', 'size' => [1, 0.01, 1], 'obstacle' => false];
        file_put_contents($dir . '/composer/props.json', json_encode(['schema' => 'vrroom-props/1', 'props' => [
            ['id' => 'real', 'file' => 'composer/props/real.glb'] + $entry,
            ['id' => 'link', 'file' => 'composer/props/link.glb'] + $entry,
        ]]));

        composer_props::phpunit_set_packs(['testlink' => $dir]);
        $this->assertSame(['testlink/real'], array_keys(composer_props::all()));
        $this->assertDebuggingCalled(
            'Room pack testlink, composer/props.json: props[1]: link: file is not a .glb file in composer/props/'
        );
        $this->assertNull(composer_props::file('testlink/link'));
        $this->assertNotNull(composer_props::file('testlink/real'));
    }

    /**
     * A prop part of an installed prop is kept as the contract has it; an unknown prop key is refused on its field
     * 'prop', and so are the fields a prop does not have.
     */
    public function test_prop_parts_are_checked(): void {
        $part = ['type' => 'prop', 'prop' => 'testgood/chairwood', 'level' => 0, 'x' => 2, 'z' => 1, 'rot' => 90];
        [$doc, $errors] = composer_document::check(json_encode(self::doc($part)));
        $this->assertSame([], $errors);
        $this->assertSame(
            ['type' => 'prop', 'level' => 0, 'prop' => 'testgood/chairwood', 'x' => 2.0, 'z' => 1.0, 'rot' => 90],
            $doc['parts'][1]
        );

        $unknown = ['prop' => 'testgood/nosuch'] + $part;
        [$doc, $errors] = composer_document::check(json_encode(self::doc($unknown)));
        $this->assertNull($doc);
        $this->assertSame(
            [get_string('composerbadpart', 'mod_vrroom', ['index' => 2, 'type' => 'prop', 'field' => 'prop'])],
            $errors
        );
        [$doc, $errors] = composer_document::check(json_encode(self::doc(['prop' => 7] + $part)));
        $this->assertSame(
            [get_string('composerbadpart', 'mod_vrroom', ['index' => 2, 'type' => 'prop', 'field' => 'prop'])],
            $errors
        );

        $wrong = ['w' => 2, 'd' => 2, 'style' => 'wood', 'text' => 'Hi', 'rot' => 45, 'x' => 'two', 'level' => 3];
        foreach ($wrong as $field => $value) {
            [$doc, $errors] = composer_document::check(json_encode(self::doc([$field => $value] + $part)));
            $this->assertNull($doc, $field);
            $this->assertSame(
                [get_string('composerbadpart', 'mod_vrroom', ['index' => 2, 'type' => 'prop', 'field' => $field])],
                $errors,
                $field
            );
        }
    }

    /**
     * A prop's box blocks the walk floor as a chair part's does: the same box but for its size, turned with rot; a prop
     * that is no obstacle (a rug) blocks nothing. The page's catalogue (props in it) gives the same boxes.
     */
    public function test_prop_box_blocks_the_walk_like_a_chair(): void {
        $catalogue = composer_document::catalogue();
        $prop = ['type' => 'prop', 'prop' => 'testgood/chairwood', 'level' => 0, 'x' => 2, 'z' => 1, 'rot' => 90];
        $chair = ['type' => 'chair', 'level' => 0, 'x' => 2, 'z' => 1, 'rot' => 90];
        $rug = ['type' => 'prop', 'prop' => 'testgood/rug', 'level' => 0, 'x' => 2, 'z' => 1, 'rot' => 0];

        $mine = fn(array $boxes): array => array_values(array_filter($boxes, fn($b) => $b['part'] === 1));
        $propboxes = $mine(composer_walk::obstacles(self::doc($prop), $catalogue));
        $chairboxes = $mine(composer_walk::obstacles(self::doc($chair), $catalogue));
        $this->assertCount(1, $propboxes);
        $this->assertCount(1, $chairboxes);
        // Turned a quarter: the prop's 0.46 wide and 0.5 deep box is 0.5 along x and 0.46 along z; the chair's 0.45 square.
        $this->assertEqualsWithDelta([1.75, 0.0, 0.77], $propboxes[0]['min'], 1e-9);
        $this->assertEqualsWithDelta([2.25, 0.9, 1.23], $propboxes[0]['max'], 1e-9);
        $this->assertEqualsWithDelta([1.775, 0.0, 0.775], $chairboxes[0]['min'], 1e-9);
        $this->assertEqualsWithDelta([2.225, 0.9, 1.225], $chairboxes[0]['max'], 1e-9);
        $this->assertSame($propboxes, $mine(composer_walk::obstacles(self::doc($prop), composer_document::page_catalogue())));
        $this->assertSame([], $mine(composer_walk::obstacles(self::doc($rug), $catalogue)));

        // On the walk floor: the chair and the prop each take cells away from the bare floor; the rug takes none.
        $bare = composer_walk::walk(self::doc(null), $catalogue)['result']['reachedCount'];
        $withchair = composer_walk::walk(self::doc($chair), $catalogue)['result']['reachedCount'];
        $withprop = composer_walk::walk(self::doc($prop), $catalogue)['result']['reachedCount'];
        $withrug = composer_walk::walk(self::doc($rug), $catalogue)['result']['reachedCount'];
        $this->assertLessThan($bare, $withchair);
        $this->assertLessThan($bare, $withprop);
        // The prop's box is a little larger than the chair's: it blocks at least as much.
        $this->assertLessThanOrEqual($withchair, $withprop);
        $this->assertSame($bare, $withrug);
    }

    /**
     * A seat named on a prop: at its seat point turned with the part, facing rot + the seat's yaw, with the default
     * approach in front; the composition keeps it, and its approach is on reached floor.
     */
    public function test_seat_named_on_a_prop(): void {
        $part = ['type' => 'prop', 'prop' => 'testgood/chairwood', 'level' => 0, 'x' => 2, 'z' => 1, 'rot' => 90];
        $seats = composer_document::prop_seats($part, self::doc($part));
        $this->assertCount(1, $seats);
        // The seat point (0, 0.45, -0.02) turned a quarter: -0.02 along z becomes -0.02 along x.
        $this->assertEqualsWithDelta([1.98, 0.45, 1.0], $seats[0]['position'], 1e-9);
        $this->assertEqualsWithDelta(90.0, $seats[0]['yaw'], 1e-9);
        // The approach: APPROACH (0.6 m) in front, the way the sitter faces (+x at yaw 90), on the floor.
        $this->assertEqualsWithDelta([2.58, 0.0, 1.0], $seats[0]['approach'], 1e-9);
        $this->assertFalse(composer_document::behind($seats[0]['position'], $seats[0]['yaw'], $seats[0]['approach']));
        // The same with the page's catalogue, and none on a prop without seats.
        $this->assertSame($seats, composer_document::prop_seats($part, self::doc($part), composer_document::page_catalogue()));
        $rug = ['type' => 'prop', 'prop' => 'testgood/rug', 'level' => 0, 'x' => 0, 'z' => 0, 'rot' => 0];
        $this->assertSame([], composer_document::prop_seats($rug, self::doc($rug)));

        // A seat turned the other way round: rot 270 with the seat facing the prop's front gives yaw 270.
        $back = ['rot' => 270] + $part;
        $this->assertEqualsWithDelta(270.0, composer_document::prop_seats($back, self::doc($back))[0]['yaw'], 1e-9);

        // Named in the composition with no approach of its own: the check gives it the same one, and it is reachable.
        $place = ['kind' => 'seat', 'name' => 'chair_1', 'position' => $seats[0]['position'], 'yaw' => $seats[0]['yaw']];
        [$doc, $errors] = composer_document::check(json_encode(self::doc($part, [$place])));
        $this->assertSame([], $errors);
        $this->assertEqualsWithDelta($seats[0]['approach'], $doc['places'][1]['approach'], 1e-9);
        $walk = composer_walk::walk($doc, composer_document::catalogue());
        $this->assertSame([], $walk['problems']);

        // An approach behind the prop's seat is refused, as on a chair.
        $place['approach'] = [1.4, 0.0, 1.0];
        [$doc, $errors] = composer_document::check(json_encode(self::doc($part, [$place])));
        $this->assertNull($doc);
        $this->assertCount(1, $errors);
    }
}
