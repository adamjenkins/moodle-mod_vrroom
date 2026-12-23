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

use mod_vrroom\local\editor\editor_manager;
use mod_vrroom\local\packages\package_reader;
use mod_vrroom\local\packages\package_store;
use mod_vrroom\local\scene\environment_registry;

/**
 * Tests of saving a composed room as a room package of its activity, resaving it in place and reading it back.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(composer_store::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(composer_document::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(package_store::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(package_reader::class)]
final class composer_store_test extends \advanced_testcase {
    /**
     * A small shop: an 8 x 6 m floor with a counter and a chair, a start, a spot and a seat.
     *
     * @return array The composition.
     */
    private static function shop(): array {
        return [
            'schema' => 'vrroom-composer/1',
            'id' => 'my-shop',
            'title' => 'My shop',
            'parts' => [
                ['type' => 'floor', 'level' => 0, 'x' => 0, 'z' => 0, 'w' => 8, 'd' => 6, 'rot' => 0],
                ['type' => 'counter', 'level' => 0, 'x' => 0, 'z' => -1.5, 'w' => 2, 'rot' => 0],
                ['type' => 'chair', 'level' => 0, 'x' => 3, 'z' => 2, 'rot' => 180],
            ],
            'places' => [
                ['kind' => 'start', 'name' => 'start', 'position' => [0, 0, 1.5], 'yaw' => 180],
                ['kind' => 'spot', 'name' => 'till', 'position' => [2.5, 0, 0], 'yaw' => 0],
                ['kind' => 'seat', 'name' => 'chair_1', 'position' => [3, 0.45, 2], 'yaw' => 180],
            ],
        ];
    }

    /**
     * A tiny room model: one triangle, as the server writes a walk floor.
     *
     * @return string GLB bytes
     */
    private static function glb(): string {
        return composer_walk::glb(['positions' => [0, 0, 0, 1, 0, 0, 0, 0, 1], 'indices' => [0, 1, 2]]);
    }

    /**
     * A 64 x 36 JPEG preview.
     *
     * @return string JPEG bytes
     */
    private static function jpeg(): string {
        $image = imagecreatetruecolor(64, 36);
        ob_start();
        imagejpeg($image);
        return (string)ob_get_clean();
    }

    /**
     * A course with a VR room activity and an editing teacher, who is the current user.
     *
     * @return \stdClass {module, cm, context, teacher}
     */
    private function setup_activity(): \stdClass {
        $this->resetAfterTest();
        $generator = $this->getDataGenerator();
        $course = $generator->create_course(['summary' => '']);
        $module = $generator->create_module('vrroom', ['course' => $course->id]);
        $teacher = $generator->create_and_enrol($course, 'editingteacher');
        $this->setUser($teacher);
        [, $cm] = get_course_and_cm_from_cmid($module->cmid, 'vrroom');
        return (object)[
            'module' => $module,
            'cm' => $cm,
            'context' => \context_module::instance($module->cmid),
            'teacher' => $teacher,
        ];
    }

    /**
     * Save a composition as the fixture's teacher.
     *
     * @param \stdClass $fx The fixture (setup_activity()).
     * @param array $doc The composition.
     * @param int $packageid The package to replace, or 0.
     * @param string $preview The preview, or ''.
     * @return array composer_store::save()'s result
     */
    private function save(\stdClass $fx, array $doc, int $packageid = 0, string $preview = ''): array {
        return composer_store::save(
            $fx->cm,
            $fx->context,
            $packageid,
            json_encode($doc),
            self::glb(),
            $preview,
            (int)$fx->teacher->id
        );
    }

    /**
     * A new room becomes a package of the activity, marked as composed, offered to that activity only, and its
     * composition reads back.
     */
    public function test_save_new_room(): void {
        global $DB;
        $fx = $this->setup_activity();
        $result = $this->save($fx, self::shop(), 0, self::jpeg());
        $id = $result['packageid'];
        $this->assertGreaterThan(0, $id);
        $this->assertSame(environment_registry::PACKAGE_PREFIX . $id . '/my-shop', $result['key']);
        $this->assertSame([], $result['problems']);

        $row = $DB->get_record('vrroom_packages', ['id' => $id], '*', MUST_EXIST);
        $this->assertSame((int)$fx->module->id, (int)$row->vrroomid);
        $this->assertSame('room', $row->kind);
        $this->assertSame('My shop', $row->title);
        $this->assertSame('1.0.0', $row->version);
        $manifest = json_decode($row->manifest, true);
        $this->assertTrue($manifest['composer']);
        $this->assertTrue(package_store::composed($row));
        $this->assertSame('My shop: a room made with the room composer.', $manifest['texts']['en']['summary']);
        $this->assertArrayNotHasKey('licence', $manifest['package']);
        $this->assertSame('preview.jpg', $manifest['preview']);
        foreach (['room.glb', 'walk.glb', 'composer.json', 'preview.jpg', 'lang/en.json'] as $path) {
            $this->assertNotNull(package_store::file($row, $path), $path);
        }

        // The registry offers it to this activity, and not to another.
        $this->assertNotNull(environment_registry::get($result['key']));
        $other = $this->getDataGenerator()->create_module('vrroom', ['course' => $fx->module->course]);
        $pack = environment_registry::PACKAGE_PREFIX . $id;
        $this->assertTrue(environment_registry::pack_owned($pack, (int)$fx->module->id));
        $this->assertFalse(environment_registry::pack_owned($pack, (int)$other->id));

        $composition = json_decode((string)composer_store::composition($id, (int)$fx->module->id), true);
        $this->assertSame('my-shop', $composition['id']);
        $this->assertSame('vrroom-composer/1', $composition['schema']);
        $this->assertNull(composer_store::composition($id, (int)$other->id));
        $list = composer_store::list((int)$fx->module->id);
        $this->assertCount(1, $list);
        $this->assertSame($id, $list[0]->id);
        $this->assertSame($result['key'], $list[0]->key);
        $this->assertSame([], composer_store::list((int)$other->id));
    }

    /**
     * A resave replaces the package in place: the same row and key, a new SHA-256, version and title, one row.
     */
    public function test_resave_in_place(): void {
        global $DB;
        $fx = $this->setup_activity();
        $first = $this->save($fx, self::shop());
        $before = $DB->get_record('vrroom_packages', ['id' => $first['packageid']], '*', MUST_EXIST);

        $changed = self::shop();
        $changed['title'] = 'My corner shop';
        // A changed id is not taken on a resave: the room keeps its key.
        $changed['id'] = 'another-id';
        $second = $this->save($fx, $changed, $first['packageid']);
        $this->assertSame($first['packageid'], $second['packageid']);
        $this->assertSame($first['key'], $second['key']);

        $after = $DB->get_record('vrroom_packages', ['id' => $first['packageid']], '*', MUST_EXIST);
        $this->assertNotSame($before->sha256, $after->sha256);
        $this->assertSame('1.0.1', $after->version);
        $this->assertSame('My corner shop', $after->title);
        $this->assertTrue(package_store::composed($after));
        $this->assertSame(1, $DB->count_records('vrroom_packages', ['vrroomid' => $fx->module->id]));
        $composition = json_decode((string)composer_store::composition($first['packageid'], (int)$fx->module->id), true);
        $this->assertSame('My corner shop', $composition['title']);
        $this->assertSame('my-shop', $composition['id']);
        // The old files are gone: one package file, of the new version.
        $original = package_store::original($after);
        $this->assertSame('my-shop-1.0.1.vrpack', $original->get_filename());
        $this->assertSame($after->sha256, hash('sha256', $original->get_content()));
    }

    /**
     * A start inside a counter is refused, and nothing is kept.
     */
    public function test_start_in_counter_refused(): void {
        global $DB;
        $fx = $this->setup_activity();
        $doc = self::shop();
        $doc['places'][0]['position'] = [0, 0, -1.5];
        try {
            $this->save($fx, $doc);
            $this->fail('A blocked start must be refused');
        } catch (\moodle_exception $e) {
            $this->assertSame('composerrefusedwalk', $e->errorcode);
        }
        $this->assertSame(0, $DB->count_records('vrroom_packages', ['vrroomid' => $fx->module->id]));
    }

    /**
     * Floor nobody can reach from the start is only reported: the room is saved.
     */
    public function test_unreached_floor_reported(): void {
        $fx = $this->setup_activity();
        $doc = self::shop();
        $doc['parts'][] = ['type' => 'floor', 'level' => 0, 'x' => 10, 'z' => 0, 'w' => 2, 'd' => 2, 'rot' => 0];
        $result = $this->save($fx, $doc);
        $this->assertGreaterThan(0, $result['packageid']);
        $this->assertContains('unreached', array_column($result['problems'], 'code'));
    }

    /**
     * A bad composition is refused before anything is built.
     */
    public function test_bad_composition_refused(): void {
        $fx = $this->setup_activity();
        $doc = self::shop();
        $doc['places'][] = ['kind' => 'start', 'name' => 'second', 'position' => [1, 0, 1]];
        $this->expectException(\moodle_exception::class);
        $this->expectExceptionMessage(get_string('composeronestart', 'mod_vrroom'));
        $this->save($fx, $doc);
    }

    /**
     * Only a composed room of the same activity can be replaced: not another activity's, not an uploaded package.
     */
    public function test_replace_only_own_composed_room(): void {
        global $DB;
        $fx = $this->setup_activity();
        $generator = $this->getDataGenerator();
        $othercourse = $generator->create_course(['summary' => '']);
        $othermodule = $generator->create_module('vrroom', ['course' => $othercourse->id]);
        [, $othercm] = get_course_and_cm_from_cmid($othermodule->cmid, 'vrroom');
        $theirs = composer_store::save(
            $othercm,
            \context_module::instance($othermodule->cmid),
            0,
            json_encode(self::shop()),
            self::glb(),
            '',
            (int)$fx->teacher->id
        );
        try {
            $this->save($fx, self::shop(), $theirs['packageid']);
            $this->fail('Another activity\'s room must not be replaced');
        } catch (\moodle_exception $e) {
            $this->assertSame('composernotfound', $e->errorcode);
        }

        // A package of this activity that the composer did not make.
        $own = $this->save($fx, self::shop());
        $manifest = json_decode($DB->get_field('vrroom_packages', 'manifest', ['id' => $own['packageid']]), true);
        unset($manifest['composer']);
        $DB->set_field('vrroom_packages', 'manifest', json_encode($manifest), ['id' => $own['packageid']]);
        try {
            $this->save($fx, self::shop(), $own['packageid']);
            $this->fail('An uploaded package must not be replaced by the composer');
        } catch (\moodle_exception $e) {
            $this->assertSame('composernotfound', $e->errorcode);
        }
    }

    /**
     * A composed room no scene uses never counts as unused; another unused package does.
     */
    public function test_composed_rooms_never_unused(): void {
        global $DB;
        $fx = $this->setup_activity();
        $composed = $this->save($fx, self::shop())['packageid'];
        $plain = $this->save($fx, ['id' => 'plain-room'] + self::shop())['packageid'];
        $manifest = json_decode($DB->get_field('vrroom_packages', 'manifest', ['id' => $plain]), true);
        unset($manifest['composer']);
        $DB->set_field('vrroom_packages', 'manifest', json_encode($manifest), ['id' => $plain]);

        $notes = \mod_vrroom\local\unused_files::mark((int)$fx->module->id, \context_module::instance($fx->module->cmid));
        $this->assertSame([(int)$plain], array_map('intval', array_values(array_column($notes, 'itemid'))));
        $this->assertTrue($DB->record_exists('vrroom_packages', ['id' => $composed]));
    }

    /**
     * A composed room is deleted only when it is the activity's own and none of its rooms uses it.
     */
    public function test_delete_composed_room(): void {
        global $DB;
        $fx = $this->setup_activity();
        $used = $this->save($fx, self::shop())['packageid'];
        $spare = $this->save($fx, ['id' => 'spare-room'] + self::shop())['packageid'];
        $config = json_encode(['environment' => environment_registry::PACKAGE_PREFIX . $used . '/my-shop']);
        $DB->set_field('vrroom', 'templateconfig', $config, ['id' => $fx->module->id]);

        $this->assertTrue(composer_store::in_use($used, (int)$fx->module->id));
        $this->assertFalse(composer_store::in_use($spare, (int)$fx->module->id));
        try {
            composer_store::delete($used, (int)$fx->module->id);
            $this->fail('A room in use was deleted');
        } catch (\moodle_exception $e) {
            $this->assertSame('composerinuse', $e->errorcode);
        }
        // Another activity cannot delete it, even by its id.
        $other = $this->getDataGenerator()->create_module('vrroom', ['course' => $fx->cm->course]);
        try {
            composer_store::delete($spare, (int)$other->id);
            $this->fail('Another activity deleted the room');
        } catch (\moodle_exception $e) {
            $this->assertSame('composernotfound', $e->errorcode);
        }
        composer_store::delete($spare, (int)$fx->module->id);
        $this->assertFalse($DB->record_exists('vrroom_packages', ['id' => $spare]));
        $this->assertTrue($DB->record_exists('vrroom_packages', ['id' => $used]));
    }

    /**
     * The package reader allows composer.json at a package's root and checks it as JSON like any other file.
     */
    public function test_reader_allows_composer_json(): void {
        $this->resetAfterTest();
        $dir = make_request_directory();
        $zip = $dir . '/bad.vrpack';
        $archive = new \ZipArchive();
        $archive->open($zip, \ZipArchive::CREATE);
        $archive->addFromString('composer.json', '{not json');
        $archive->addFromString('package.json', '{}');
        $archive->close();
        $read = package_reader::read($zip, make_request_directory());
        $this->assertFalse($read['ok']);
        $this->assertSame(['composer.json'], array_values(array_unique(array_column($read['errors'], 'file'))));
        $this->assertStringContainsString('not valid JSON', $read['errors'][0]['message']);
    }

    /**
     * A 4 x 4 m floor at y 0, centred on the origin, as an uploaded model: two triangles facing up.
     *
     * @return string GLB bytes
     */
    private static function floor_model(): string {
        return composer_walk::glb([
            'positions' => [-2, 0, -2, 2, 0, -2, 2, 0, 2, -2, 0, 2],
            'indices' => [0, 2, 1, 0, 3, 2],
        ]);
    }

    /**
     * A floor strip 2 m wide from x -2 to 253 at y 0, as an uploaded model: a model reaching further than
     * composer_document::REACH (200 m).
     *
     * @return string GLB bytes
     */
    private static function strip_model(): string {
        return composer_walk::glb([
            'positions' => [-2, 0, -1, 253, 0, -1, 253, 0, 1, -2, 0, 1],
            'indices' => [0, 2, 1, 0, 3, 2],
        ]);
    }

    /**
     * A GLB with only a JSON chunk.
     *
     * @param array $gltf The glTF JSON.
     * @return string GLB bytes
     */
    private static function json_glb(array $gltf): string {
        $json = json_encode($gltf, JSON_UNESCAPED_SLASHES);
        $json .= str_repeat(' ', (4 - strlen($json) % 4) % 4);
        return pack('a4VV', 'glTF', 2, 20 + strlen($json)) . pack('VV', strlen($json), 0x4E4F534A) . $json;
    }

    /**
     * Store a file in an activity's files.
     *
     * @param \context $context The activity's context.
     * @param string $filename The file's name.
     * @param string $bytes Its content.
     * @param int $itemid Its item id.
     * @param string $area Its file area (the assets area by default).
     * @return \stored_file
     */
    private static function store_asset(
        \context $context,
        string $filename,
        string $bytes,
        int $itemid = 3,
        string $area = editor_manager::ASSET_AREA
    ): \stored_file {
        return get_file_storage()->create_file_from_string([
            'contextid' => $context->id,
            'component' => 'mod_vrroom',
            'filearea' => $area,
            'itemid' => $itemid,
            'filepath' => '/',
            'filename' => $filename,
        ], $bytes);
    }

    /**
     * A room made from an uploaded model: the hall (asset item 3), a start and a spot on its floor.
     *
     * @param string $filename The model's file name.
     * @return array The composition.
     */
    private static function hall(string $filename = 'hall.glb'): array {
        return [
            'schema' => 'vrroom-composer/1',
            'id' => 'my-hall',
            'title' => 'My hall',
            'base' => ['kind' => 'model', 'asset' => ['itemid' => 3, 'filename' => $filename]],
            'levels' => [['name' => 'ground', 'y' => 0]],
            'parts' => [],
            'places' => [
                ['kind' => 'start', 'name' => 'start', 'position' => [0, 0, 0], 'yaw' => 180],
                ['kind' => 'spot', 'name' => 'stage', 'position' => [1, 0, 1], 'yaw' => 0],
            ],
        ];
    }

    /**
     * Save a model room as the fixture's teacher, sending no model (as the browser does).
     *
     * @param \stdClass $fx The fixture (setup_activity()).
     * @param array $doc The composition.
     * @param int $packageid The package to replace, or 0.
     * @param string $roomglb What the browser sends as the model ('' for a model room).
     * @return array composer_store::save()'s result
     */
    private function save_model(\stdClass $fx, array $doc, int $packageid = 0, string $roomglb = ''): array {
        return composer_store::save($fx->cm, $fx->context, $packageid, json_encode($doc), $roomglb, '', (int)$fx->teacher->id);
    }

    /**
     * Save a model room that must be refused, and check that nothing was kept.
     *
     * @param \stdClass $fx The fixture (setup_activity()).
     * @param array $doc The composition.
     * @param string $errorcode The error expected.
     * @param string $roomglb What the browser sends as the model.
     * @return \moodle_exception The refusal.
     */
    private function refused_model(\stdClass $fx, array $doc, string $errorcode, string $roomglb = ''): \moodle_exception {
        global $DB;
        try {
            $this->save_model($fx, $doc, 0, $roomglb);
            $this->fail('expected ' . $errorcode);
        } catch (\moodle_exception $e) {
            $this->assertSame($errorcode, $e->errorcode, $e->getMessage());
        }
        $this->assertSame(0, $DB->count_records('vrroom_packages', ['vrroomid' => $fx->module->id]));
        return $e;
    }

    /**
     * A room made from an uploaded model is kept: room.glb is the asset byte for byte, walk.glb is the server's own,
     * the room's bounds are the model's grown by 0.5 m (and 3.5 m high), and the kept package reads again.
     */
    public function test_model_room_saved(): void {
        global $DB;
        $fx = $this->setup_activity();
        $asset = self::store_asset($fx->context, 'hall.glb', self::floor_model());
        $result = $this->save_model($fx, self::hall());
        $this->assertSame(environment_registry::PACKAGE_PREFIX . $result['packageid'] . '/my-hall', $result['key']);
        $this->assertSame([], $result['problems']);

        $row = $DB->get_record('vrroom_packages', ['id' => $result['packageid']], '*', MUST_EXIST);
        $this->assertTrue(package_store::composed($row));
        $this->assertSame($asset->get_content(), package_store::file($row, 'room.glb')->get_content());
        $walk = package_store::file($row, 'walk.glb');
        $this->assertNotNull($walk);
        $this->assertNotSame($asset->get_content(), $walk->get_content());
        $this->assertStringStartsWith('glTF', $walk->get_content());

        $package = json_decode(package_store::file($row, 'package.json')->get_content(), true);
        $this->assertEqualsWithDelta([-2.5, -0.5, -2.5], $package['room']['bounds']['min'], 1e-6);
        $this->assertEqualsWithDelta([2.5, 3.5, 2.5], $package['room']['bounds']['max'], 1e-6);
        $this->assertSame('walk.glb', $package['room']['walk']);
        $this->assertSame(['stage'], array_column($package['room']['spots'], 'name'));

        // The kept package is accepted by the package reader again, as an upload of it would be.
        $kept = make_request_directory() . '/kept.vrpack';
        package_store::original($row)->copy_content_to($kept);
        $read = package_reader::read($kept, make_request_directory());
        $this->assertTrue($read['ok'], json_encode($read['errors']));

        // It reopens from its own room.glb, not the asset.
        $composition = json_decode((string)composer_store::composition($result['packageid'], (int)$fx->module->id), true);
        $this->assertSame(['kind' => 'model', 'asset' => ['itemid' => 3, 'filename' => 'hall.glb']], $composition['base']);
        $url = composer_store::model_url($result['packageid'], (int)$fx->module->id);
        $this->assertStringContainsString('/mod/vrroom/packagefile.php/' . $row->id . '/' . substr($row->sha256, 0, 16)
            . '/room.glb', (string)$url);
        $other = $this->getDataGenerator()->create_module('vrroom', ['course' => $fx->module->course]);
        $this->assertNull(composer_store::model_url($result['packageid'], (int)$other->id));
        // A kit room has no model of its own to reopen from.
        $kit = $this->save($fx, self::shop());
        $this->assertNull(composer_store::model_url($kit['packageid'], (int)$fx->module->id));
    }

    /**
     * A resave of a model room whose asset the room editor has since pruned uses the package's own room.glb; a resave
     * naming another, missing asset is refused.
     */
    public function test_model_room_resaved_after_asset_pruned(): void {
        global $DB;
        $fx = $this->setup_activity();
        $asset = self::store_asset($fx->context, 'hall.glb', self::floor_model());
        $bytes = $asset->get_content();
        $first = $this->save_model($fx, self::hall());
        $asset->delete();

        $moved = self::hall();
        $moved['places'][1]['position'] = [-1, 0, -1];
        $second = $this->save_model($fx, $moved, $first['packageid']);
        $this->assertSame($first['packageid'], $second['packageid']);
        $row = $DB->get_record('vrroom_packages', ['id' => $first['packageid']], '*', MUST_EXIST);
        $this->assertSame('1.0.1', $row->version);
        $this->assertSame($bytes, package_store::file($row, 'room.glb')->get_content());

        try {
            $this->save_model($fx, self::hall('other.glb'), $first['packageid']);
            $this->fail('A missing asset must be refused');
        } catch (\moodle_exception $e) {
            $this->assertSame('composermodelmissing', $e->errorcode);
        }
    }

    /**
     * The model is looked up in this activity's assets only: the same item id and file name in another course's
     * activity, or in another file area of this activity, is refused as missing.
     */
    public function test_model_bound_to_own_assets(): void {
        $fx = $this->setup_activity();
        $generator = $this->getDataGenerator();
        $othercourse = $generator->create_course(['summary' => '']);
        $othermodule = $generator->create_module('vrroom', ['course' => $othercourse->id]);
        self::store_asset(\context_module::instance($othermodule->cmid), 'hall.glb', self::floor_model());
        $this->refused_model($fx, self::hall(), 'composermodelmissing');

        self::store_asset($fx->context, 'hall.glb', self::floor_model(), 3, 'models');
        $e = $this->refused_model($fx, self::hall(), 'composermodelmissing');
        $this->assertStringContainsString('hall.glb', $e->getMessage());
    }

    /**
     * What each unusable model is, and what its refusal says.
     *
     * @return array [name => [file name, content kind, text expected in the reason]]
     */
    public static function unusable_model_provider(): array {
        return [
            'renamed text file' => ['notes.glb', 'text', 'notes.glb'],
            'external picture' => ['pictured.glb', 'external', 'outside the file'],
            'Draco' => ['squeezed.glb', 'draco', 'cannot decode'],
            'Meshopt' => ['packed.glb', 'meshopt', 'not a rule about what the model may show'],
        ];
    }

    /**
     * A model that is not a GLB, keeps a picture outside the file or uses compression the viewer cannot decode is
     * refused with the reason, and nothing is kept.
     *
     * @param string $filename The asset's file name.
     * @param string $kind What is in it: text, external, draco or meshopt.
     * @param string $reason Text the refusal must hold.
     */
    #[\PHPUnit\Framework\Attributes\DataProvider('unusable_model_provider')]
    public function test_unusable_model_refused(string $filename, string $kind, string $reason): void {
        $fx = $this->setup_activity();
        $bytes = match ($kind) {
            'text' => 'This is a text file with a .glb name, not a model.',
            'external' => self::json_glb(['asset' => ['version' => '2.0'],
                'images' => [['uri' => 'https://example.com/wood.png']]]),
            'draco' => self::json_glb(['asset' => ['version' => '2.0'],
                'extensionsUsed' => ['KHR_draco_mesh_compression'], 'extensionsRequired' => ['KHR_draco_mesh_compression']]),
            'meshopt' => self::json_glb(['asset' => ['version' => '2.0'],
                'extensionsUsed' => ['EXT_meshopt_compression'], 'extensionsRequired' => ['EXT_meshopt_compression']]),
        };
        self::store_asset($fx->context, $filename, $bytes);
        $e = $this->refused_model($fx, self::hall($filename), 'composermodelbad');
        $this->assertStringContainsString($reason, $e->getMessage());
        $this->assertStringContainsString($filename, $e->getMessage());
    }

    /**
     * A model room for which the browser sends a model of its own is refused, even when that model is a good GLB.
     */
    public function test_model_room_with_sent_bytes_refused(): void {
        $fx = $this->setup_activity();
        self::store_asset($fx->context, 'hall.glb', self::floor_model());
        $this->refused_model($fx, self::hall(), 'composermodelbytes', self::floor_model());
    }

    /**
     * A model room whose start is off the model's floor is refused (startblocked), as a kit room's is.
     */
    public function test_model_start_off_floor_refused(): void {
        $fx = $this->setup_activity();
        self::store_asset($fx->context, 'hall.glb', self::floor_model());
        $doc = self::hall();
        $doc['places'][0]['position'] = [5, 0, 5];
        $doc['places'][1]['position'] = [1, 0, 1];
        $e = $this->refused_model($fx, $doc, 'composerrefusedwalk');
        $this->assertStringContainsString(get_string('composerproblemstartblocked', 'mod_vrroom'), $e->getMessage());
    }

    /**
     * A model room's places reach as far as its model does: a spot 252 m out on a 255 m model is kept (REACH, 200 m,
     * refused it before stage 3 follow-up 3), and a spot more than 5 m past a small model's bounds is refused as a
     * composition error, before the walk.
     */
    public function test_model_places_follow_model_bounds(): void {
        global $DB;
        $fx = $this->setup_activity();
        self::store_asset($fx->context, 'hall.glb', self::strip_model());
        $doc = self::hall();
        $doc['places'][1]['position'] = [252, 0, 0];
        $saved = $this->save_model($fx, $doc);
        $kept = package_store::file($DB->get_record('vrroom_packages', ['id' => $saved['packageid']]), 'composer.json');
        $this->assertEquals([252, 0, 0], json_decode($kept->get_content(), true)['places'][1]['position']);

        $fx2 = $this->setup_activity();
        self::store_asset($fx2->context, 'hall.glb', self::floor_model());
        $far = self::hall();
        $far['places'][1]['position'] = [7.5, 0, 0];
        $e = $this->refused_model($fx2, $far, 'composerrefused');
        $this->assertStringContainsString('stage', $e->getMessage());
    }

    /**
     * A model room's place off the floor the start reaches is refused (placeunreached).
     */
    public function test_model_place_off_floor_refused(): void {
        $fx = $this->setup_activity();
        self::store_asset($fx->context, 'hall.glb', self::floor_model());
        $doc = self::hall();
        $doc['places'][1]['position'] = [4, 0, 4];
        $e = $this->refused_model($fx, $doc, 'composerrefusedwalk');
        $this->assertStringContainsString('stage', $e->getMessage());
    }
}
