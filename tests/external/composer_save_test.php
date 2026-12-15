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

namespace mod_vrroom\external;

use core_external\external_api;
use mod_vrroom\local\composer\composer_document;
use mod_vrroom\local\composer\composer_walk;
use mod_vrroom\local\editor\editor_manager;
use mod_vrroom\local\packages\package_store;

/**
 * Tests of mod_vrroom_composer_save (the room composer's save).
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(composer_save::class)]
final class composer_save_test extends \advanced_testcase {
    /**
     * A small shop: an 8 x 6 m floor with a counter, a start and a spot.
     *
     * @return string composer.json
     */
    private static function composition(): string {
        return json_encode([
            'schema' => 'vrroom-composer/1',
            'id' => 'my-shop',
            'title' => 'My shop',
            'parts' => [
                ['type' => 'floor', 'level' => 0, 'x' => 0, 'z' => 0, 'w' => 8, 'd' => 6, 'rot' => 0],
                ['type' => 'counter', 'level' => 0, 'x' => 0, 'z' => -1.5, 'w' => 2, 'rot' => 0],
            ],
            'places' => [
                ['kind' => 'start', 'name' => 'start', 'position' => [0, 0, 1.5], 'yaw' => 180],
                ['kind' => 'spot', 'name' => 'till', 'position' => [2.5, 0, 0], 'yaw' => 0],
            ],
        ]);
    }

    /**
     * A tiny room model (one triangle), base64-encoded.
     *
     * @return string
     */
    private static function glb(): string {
        return base64_encode(composer_walk::glb(['positions' => [0, 0, 0, 1, 0, 0, 0, 0, 1], 'indices' => [0, 1, 2]]));
    }

    /**
     * A 64 x 36 picture, base64-encoded.
     *
     * @param bool $png A PNG instead of a JPEG.
     * @return string
     */
    private static function picture(bool $png = false): string {
        $image = imagecreatetruecolor(64, 36);
        ob_start();
        if ($png) {
            imagepng($image);
        } else {
            imagejpeg($image);
        }
        return base64_encode((string)ob_get_clean());
    }

    /**
     * A course with a VR room activity, an editing teacher and a student.
     *
     * @return \stdClass {course, module, teacher, student}
     */
    private function setup_activity(): \stdClass {
        $this->resetAfterTest();
        $generator = $this->getDataGenerator();
        $course = $generator->create_course(['summary' => '']);
        $module = $generator->create_module('vrroom', ['course' => $course->id]);
        return (object)[
            'course' => $course,
            'module' => $module,
            'teacher' => $generator->create_and_enrol($course, 'editingteacher'),
            'student' => $generator->create_and_enrol($course, 'student'),
        ];
    }

    /**
     * The editing teacher saves a new room, then saves it again in place.
     */
    public function test_teacher_saves(): void {
        global $DB;
        $fx = $this->setup_activity();
        $this->setUser($fx->teacher);
        $result = external_api::clean_returnvalue(
            composer_save::execute_returns(),
            composer_save::execute($fx->module->cmid, 0, self::composition(), self::glb(), self::picture())
        );
        $this->assertGreaterThan(0, $result['packageid']);
        $this->assertSame('pkg' . $result['packageid'] . '/my-shop', $result['key']);
        $this->assertSame([], $result['problems']);
        $this->assertTrue($DB->record_exists('vrroom_packages', ['id' => $result['packageid'], 'vrroomid' => $fx->module->id]));

        $again = external_api::clean_returnvalue(
            composer_save::execute_returns(),
            composer_save::execute($fx->module->cmid, $result['packageid'], self::composition(), self::glb())
        );
        $this->assertSame($result['packageid'], $again['packageid']);
    }

    /**
     * A student may not save rooms.
     */
    public function test_student_refused(): void {
        global $DB;
        $fx = $this->setup_activity();
        $this->setUser($fx->student);
        try {
            composer_save::execute($fx->module->cmid, 0, self::composition(), self::glb(), self::picture());
            $this->fail('A student must be refused');
        } catch (\required_capability_exception $e) {
            $this->assertSame('nopermissions', $e->errorcode);
        }
        $this->assertSame(0, $DB->count_records('vrroom_packages', ['vrroomid' => $fx->module->id]));
    }

    /**
     * With the VR room activity disabled on the site, the editing teacher's save is refused: core leaves a disabled
     * module's activities out of the course's modinfo (get_course_mods(), m.visible = 1), so the course module is not
     * found (invalidcoursemoduleid) before any capability is asked. Nothing is saved.
     */
    public function test_refused_when_module_disabled(): void {
        global $DB;
        $fx = $this->setup_activity();
        \core\plugininfo\mod::enable_plugin('vrroom', 0);
        $this->setUser($fx->teacher);
        try {
            composer_save::execute($fx->module->cmid, 0, self::composition(), self::glb(), self::picture());
            $this->fail('Saved with the VR room activity disabled');
        } catch (\moodle_exception $e) {
            $this->assertSame('invalidcoursemoduleid', $e->errorcode);
        }
        $this->assertSame(0, $DB->count_records('vrroom_packages', ['vrroomid' => $fx->module->id]));
    }

    /**
     * A teacher who may manage the activity but not upload packages to it is refused.
     */
    public function test_upload_capability_required(): void {
        global $DB;
        $fx = $this->setup_activity();
        $role = (int)$DB->get_field('role', 'id', ['shortname' => 'editingteacher']);
        assign_capability(
            'mod/vrroom:uploadpackage',
            CAP_PROHIBIT,
            $role,
            \context_module::instance($fx->module->cmid)->id,
            true
        );
        accesslib_clear_all_caches_for_unit_testing();
        $this->setUser($fx->teacher);
        $this->expectException(\required_capability_exception::class);
        composer_save::execute($fx->module->cmid, 0, self::composition(), self::glb(), self::picture());
    }

    /**
     * The id of another course's composed room is refused: the teacher of this activity cannot replace it.
     */
    public function test_other_activity_package_refused(): void {
        global $DB;
        $fx = $this->setup_activity();
        $generator = $this->getDataGenerator();
        $othercourse = $generator->create_course(['summary' => '']);
        $othermodule = $generator->create_module('vrroom', ['course' => $othercourse->id]);
        $otherteacher = $generator->create_and_enrol($othercourse, 'editingteacher');
        $this->setUser($otherteacher);
        $theirs = composer_save::execute($othermodule->cmid, 0, self::composition(), self::glb(), self::picture());
        $sha = $DB->get_field('vrroom_packages', 'sha256', ['id' => $theirs['packageid']]);

        $this->setUser($fx->teacher);
        try {
            composer_save::execute($fx->module->cmid, $theirs['packageid'], self::composition(), self::glb());
            $this->fail('Another course\'s room must not be replaced');
        } catch (\moodle_exception $e) {
            $this->assertSame('composernotfound', $e->errorcode);
        }
        $this->assertSame($sha, $DB->get_field('vrroom_packages', 'sha256', ['id' => $theirs['packageid']]));
        $owner = (int)$DB->get_field('vrroom_packages', 'vrroomid', ['id' => $theirs['packageid']]);
        $this->assertSame((int)$othermodule->id, $owner);
        $this->assertSame(0, $DB->count_records('vrroom_packages', ['vrroomid' => $fx->module->id]));
    }

    /**
     * What each refused input is, as [roomglb, preview] (null: the good one), and the error expected.
     *
     * @return array
     */
    public static function refused_provider(): array {
        return [
            'oversized model' => ['big', null, 'composertoolarge'],
            'oversized preview' => [null, 'big', 'composertoolarge'],
            'not a GLB' => [base64_encode('This is a text file, not a model.'), null, 'composerbadglb'],
            'not base64' => ['!!!not base64!!!', null, 'composerbadglb'],
            'empty model' => ['', null, 'composerbadglb'],
            'PNG preview' => [null, 'png', 'composerbadpreview'],
            'not a picture' => [null, base64_encode('not a picture'), 'composerbadpreview'],
        ];
    }

    /**
     * Oversized input, a model that is not a GLB and a preview that is not a JPEG are refused, and nothing is kept.
     *
     * @param string|null $roomglb The model sent ('big': too large; null: the good one).
     * @param string|null $preview The preview sent ('big': too large, 'png': a PNG; null: the good one).
     * @param string $error The error string expected.
     */
    #[\PHPUnit\Framework\Attributes\DataProvider('refused_provider')]
    public function test_refused_input(?string $roomglb, ?string $preview, string $error): void {
        global $DB;
        $fx = $this->setup_activity();
        $this->setUser($fx->teacher);
        set_config('maxmodelsize', 1, 'mod_vrroom');
        $big = base64_encode('glTF' . str_repeat("\0", 1048576 + 10));
        $roomglb = $roomglb === 'big' ? $big : ($roomglb ?? self::glb());
        $preview = match ($preview) {
            'big' => $big,
            'png' => self::picture(true),
            null => self::picture(),
            default => $preview,
        };
        try {
            composer_save::execute($fx->module->cmid, 0, self::composition(), $roomglb, $preview);
            $this->fail('expected ' . $error);
        } catch (\moodle_exception $e) {
            $this->assertSame($error, $e->errorcode);
        }
        $this->assertSame(0, $DB->count_records('vrroom_packages', ['vrroomid' => $fx->module->id]));
    }

    /**
     * Two floors 3 m apart and a flight between them whose head comes up past the upper floor's edge, so it has no
     * landing at its head.
     *
     * @return string composer.json
     */
    private static function no_head_landing(): string {
        return json_encode([
            'schema' => 'vrroom-composer/1',
            'id' => 'two-floors',
            'title' => 'Two floors',
            'levels' => [['name' => 'ground', 'y' => 0], ['name' => 'upstairs', 'y' => 3]],
            'parts' => [
                ['type' => 'floor', 'level' => 0, 'x' => 0, 'z' => 0, 'w' => 6, 'd' => 12, 'rot' => 0],
                ['type' => 'floor', 'level' => 1, 'x' => 0, 'z' => 0, 'w' => 6, 'd' => 12, 'rot' => 0],
                // 5.1 m long: from z 0.95 to 6.05, past the upper floor's edge at z 6.
                ['type' => 'stairs', 'level' => 0, 'to' => 1, 'x' => 0, 'z' => 3.5, 'rot' => 0],
            ],
            'places' => [
                ['kind' => 'start', 'name' => 'start', 'position' => [0, 0, -4.5], 'yaw' => 0],
            ],
        ]);
    }

    /**
     * A flight with no landing at its head is refused (stairlanding), and nothing is kept.
     */
    public function test_flight_without_head_landing_refused(): void {
        global $DB;
        $fx = $this->setup_activity();
        $this->setUser($fx->teacher);
        try {
            composer_save::execute($fx->module->cmid, 0, self::no_head_landing(), self::glb(), self::picture());
            $this->fail('A flight with no landing at its head must be refused');
        } catch (\moodle_exception $e) {
            $this->assertSame('composerrefusedwalk', $e->errorcode);
            $this->assertStringContainsString('stairs_1', $e->a);
        }
        $this->assertSame(0, $DB->count_records('vrroom_packages', ['vrroomid' => $fx->module->id]));
        $walk = composer_walk::walk(json_decode(self::no_head_landing(), true), composer_document::catalogue());
        $this->assertContains(['code' => 'stairlanding', 'name' => 'stairs_1', 'end' => 'head'], $walk['problems']);
    }

    /**
     * A room made from the activity's uploaded model hall.glb (asset item 3): a start and a spot on its floor.
     *
     * @return string composer.json
     */
    private static function hall(): string {
        return json_encode([
            'schema' => 'vrroom-composer/1',
            'id' => 'my-hall',
            'title' => 'My hall',
            'base' => ['kind' => 'model', 'asset' => ['itemid' => 3, 'filename' => 'hall.glb']],
            'parts' => [],
            'places' => [
                ['kind' => 'start', 'name' => 'start', 'position' => [0, 0, 0], 'yaw' => 180],
                ['kind' => 'spot', 'name' => 'stage', 'position' => [1, 0, 1], 'yaw' => 0],
            ],
        ]);
    }

    /**
     * Store a 4 x 4 m floor as the activity's uploaded model hall.glb (asset item 3).
     *
     * @param int $cmid The activity's course module id.
     * @return \stored_file
     */
    private static function store_hall(int $cmid): \stored_file {
        $bytes = composer_walk::glb([
            'positions' => [-2, 0, -2, 2, 0, -2, 2, 0, 2, -2, 0, 2],
            'indices' => [0, 2, 1, 0, 3, 2],
        ]);
        return get_file_storage()->create_file_from_string([
            'contextid' => \context_module::instance($cmid)->id,
            'component' => 'mod_vrroom',
            'filearea' => editor_manager::ASSET_AREA,
            'itemid' => 3,
            'filepath' => '/',
            'filename' => 'hall.glb',
        ], $bytes);
    }

    /**
     * The editing teacher saves a room made from an uploaded model, sending no model: room.glb is the asset's bytes.
     */
    public function test_teacher_saves_model_room(): void {
        global $DB;
        $fx = $this->setup_activity();
        $asset = self::store_hall($fx->module->cmid);
        $this->setUser($fx->teacher);
        $result = external_api::clean_returnvalue(
            composer_save::execute_returns(),
            composer_save::execute($fx->module->cmid, 0, self::hall(), '', self::picture())
        );
        $this->assertSame('pkg' . $result['packageid'] . '/my-hall', $result['key']);
        $row = $DB->get_record('vrroom_packages', ['id' => $result['packageid'], 'vrroomid' => $fx->module->id], '*', MUST_EXIST);
        $this->assertSame($asset->get_content(), package_store::file($row, 'room.glb')->get_content());
    }

    /**
     * A model room for which the page sends a model is refused, and nothing is kept.
     */
    public function test_model_room_with_bytes_refused(): void {
        global $DB;
        $fx = $this->setup_activity();
        self::store_hall($fx->module->cmid);
        $this->setUser($fx->teacher);
        try {
            composer_save::execute($fx->module->cmid, 0, self::hall(), self::glb(), self::picture());
            $this->fail('A model room with a model sent must be refused');
        } catch (\moodle_exception $e) {
            $this->assertSame('composermodelbytes', $e->errorcode);
        }
        $this->assertSame(0, $DB->count_records('vrroom_packages', ['vrroomid' => $fx->module->id]));
    }

    /**
     * A student may not save a room made from a model either.
     */
    public function test_student_refused_model_room(): void {
        global $DB;
        $fx = $this->setup_activity();
        self::store_hall($fx->module->cmid);
        $this->setUser($fx->student);
        try {
            composer_save::execute($fx->module->cmid, 0, self::hall(), '', self::picture());
            $this->fail('A student must be refused');
        } catch (\required_capability_exception $e) {
            $this->assertSame('nopermissions', $e->errorcode);
        }
        $this->assertSame(0, $DB->count_records('vrroom_packages', ['vrroomid' => $fx->module->id]));
    }
}
