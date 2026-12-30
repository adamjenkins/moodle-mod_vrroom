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

namespace mod_vrroom\local;

use mod_vrroom\local\editor\editor_manager;
use mod_vrroom\local\packages\package_store;
use mod_vrroom\local\packages\room_exporter;
use mod_vrroom\local\scene\environment_registry;

defined('MOODLE_INTERNAL') || die();

global $CFG;
require_once($CFG->dirroot . '/mod/vrroom/lib.php');
require_once($CFG->dirroot . '/mod/vrroom/tests/fixtures/panorama_test_image.php');

/**
 * What an activity no longer uses stays for thirty days: a save never deletes a room file, a photo or a model.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(unused_files::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(\mod_vrroom\task\clear_unused_files::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(editor_manager::class)]
final class unused_files_test extends \advanced_testcase {
    protected function tearDown(): void {
        environment_registry::reset_caches();
        parent::tearDown();
    }

    /**
     * An activity in a course, as the admin.
     *
     * @param \stdClass|null $course The course, or null for a new one.
     * @return \stdClass course, cm, context, vrroomid
     */
    private function activity(?\stdClass $course = null): \stdClass {
        $this->resetAfterTest();
        $this->setAdminUser();
        $course = $course ?? $this->getDataGenerator()->create_course(['summary' => '']);
        $module = $this->getDataGenerator()->create_module('vrroom', ['course' => $course->id, 'template' => 'blank']);
        [, $cm] = get_course_and_cm_from_cmid($module->cmid, 'vrroom');
        return (object)['course' => $course, 'cm' => $cm, 'context' => \context_module::instance($cm->id),
            'vrroomid' => (int)$module->id];
    }

    /**
     * Give an activity a room file (the café as a package).
     *
     * @param \stdClass $fx The activity.
     * @return array [package row id, the surroundings that name it]
     */
    private function room(\stdClass $fx): array {
        $zip = make_request_directory() . '/cafe-bar.vrpack';
        $this->assertTrue(room_exporter::export('vrroom', 'cafe-bar', $zip)['ok']);
        $id = (int)package_store::upload($zip, $fx->vrroomid, 2)['id'];
        environment_registry::reset_caches();
        $def = environment_registry::get("pkg{$id}/cafe-bar");
        return [$id, ['type' => 'pack', 'pack' => "pkg{$id}", 'room' => 'cafe-bar', 'sky' => $def['sky'],
            'lights' => $def['lights'], 'bounds' => $def['bounds']]];
    }

    /**
     * Store an editor upload.
     *
     * @param \stdClass $fx The activity.
     * @param string $filename Its name.
     * @param string $content Its content.
     * @return array The reference a room keeps.
     */
    private function upload(\stdClass $fx, string $filename, string $content): array {
        $ref = ['area' => 'assets', 'itemid' => editor_manager::next_asset_itemid($fx->context), 'filepath' => '/',
            'filename' => $filename];
        get_file_storage()->create_file_from_string(['contextid' => $fx->context->id, 'component' => 'mod_vrroom',
            'filearea' => 'assets', 'itemid' => $ref['itemid'], 'filepath' => '/', 'filename' => $filename], $content);
        return $ref;
    }

    /**
     * Whether an editor upload is there.
     *
     * @param \stdClass $fx The activity.
     * @param array $ref Its reference.
     * @return bool
     */
    private function there(\stdClass $fx, array $ref): bool {
        return get_file_storage()->file_exists($fx->context->id, 'mod_vrroom', 'assets', $ref['itemid'], '/', $ref['filename']);
    }

    /**
     * Whether a room file is there: its row and its files.
     *
     * @param \stdClass $fx The activity.
     * @param int $id The package's row.
     * @return bool
     */
    private function room_there(\stdClass $fx, int $id): bool {
        global $DB;
        $files = get_file_storage()->get_area_files($fx->context->id, 'mod_vrroom', 'packages', $id, 'id', false);
        return $DB->record_exists('vrroom_packages', ['id' => $id]) && $files;
    }

    /**
     * Change the activity's first room as the editor does (load, change, save).
     *
     * @param \stdClass $fx The activity.
     * @param callable $change Gets the first room (by reference).
     */
    private function save(\stdClass $fx, callable $change): void {
        global $DB;
        $row = $DB->get_record('vrroom', ['id' => $fx->vrroomid], '*', MUST_EXIST);
        $document = json_decode(editor_manager::load($fx->cm, $fx->context, $row)['documentjson'], true);
        $document['scenes'][0]['spawn'][0]['position'] = [0, 0, 0];
        $change($document['scenes'][0]);
        editor_manager::save($fx->cm, $fx->context, $row, json_encode(array_intersect_key(
            $document,
            array_flip(['schema', 'revision', 'scenes', 'graph', 'bindings'])
        )));
    }

    /**
     * The surroundings a new activity has.
     *
     * @param \stdClass $fx The activity.
     * @return array
     */
    private function plain(\stdClass $fx): array {
        return instance_manager::get_scenes($fx->vrroomid)[0]['environment'];
    }

    /**
     * Bug: other surroundings chosen and saved, then Undo and saved again: the activity's own room is still there, and so
     * is the room of the other activity of the course.
     */
    public function test_bug_room_file_survives_save_undo_save(): void {
        $fx = $this->activity();
        $second = $this->activity($fx->course);
        $plain = $this->plain($fx);
        [$id, $room] = $this->room($fx);
        [$secondid, $secondroom] = $this->room($second);
        $this->save($fx, fn(&$scene) => $scene['environment'] = $room);
        $this->save($second, fn(&$scene) => $scene['environment'] = $secondroom);

        $this->save($fx, fn(&$scene) => $scene['environment'] = $plain);
        $this->assertTrue($this->room_there($fx, $id), 'saved with other surroundings');
        $this->save($fx, fn(&$scene) => $scene['environment'] = $room);
        $this->assertTrue($this->room_there($fx, $id), 'saved again after Undo');
        $this->assertSame("pkg{$id}", $this->plain($fx)['pack']);
        $this->assertTrue($this->room_there($second, $secondid), 'the other activity');
    }

    /**
     * Bug: a photo or a model replaced and saved, then Undo and saved again.
     */
    public function test_bug_photo_and_model_survive_save_undo_save(): void {
        $fx = $this->activity();
        $plain = $this->plain($fx);
        $photo = $this->upload($fx, 'yard.jpg', panorama_test_image::make(1024, 512));
        $model = $this->upload($fx, 'cube.glb', file_get_contents(__DIR__ . '/../fixtures/cube.glb'));
        $item = ['id' => 'm-cube', 'kind' => 'model', 'name' => 'Cube', 'position' => [0, 0, 0], 'file' => $model];
        $with = function (&$scene) use ($photo, $item) {
            $scene['environment'] = ['type' => 'panorama', 'file' => $photo];
            $scene['interactables'][] = $item;
        };
        $this->save($fx, $with);
        $this->save($fx, function (&$scene) use ($plain) {
            $scene['environment'] = $plain;
            $scene['interactables'] = array_values(array_filter($scene['interactables'], fn($i) => $i['id'] !== 'm-cube'));
        });
        $this->assertTrue($this->there($fx, $photo), 'the photo');
        $this->assertTrue($this->there($fx, $model), 'the model');
        $this->save($fx, $with);
        $this->assertSame($photo['itemid'], $this->plain($fx)['file']['itemid']);
    }

    /**
     * Bug: an exhibit taken away and saved, then Undo and saved again.
     */
    public function test_bug_exhibit_survives_save_undo_save(): void {
        $fx = $this->activity();
        $zip = __DIR__ . '/../fixtures/test-pump-0.3.0.vrpack';
        $id = (int)package_store::upload($zip, $fx->vrroomid, 2)['id'];
        $item = ['id' => 'x-1', 'kind' => 'exhibit', 'name' => 'Pump', 'position' => [0, 0, 0], 'package' => "pkg{$id}"];
        $with = function (&$scene) use ($item) {
            $scene['interactables'][] = $item;
        };
        $this->save($fx, $with);
        $this->save($fx, function (&$scene) {
            $scene['interactables'] = [];
        });
        $this->assertTrue($this->room_there($fx, $id));
        $this->save($fx, $with);
        $this->assertTrue($this->room_there($fx, $id));
    }

    /**
     * Bug: a room file and a model uploaded in the editor and not saved yet are still there after a save from a second tab
     * and after the settings page is saved.
     */
    public function test_bug_upload_not_saved_yet_survives_other_saves(): void {
        global $DB;
        $fx = $this->activity();
        [$id, $room] = $this->room($fx);
        $model = $this->upload($fx, 'cube.glb', file_get_contents(__DIR__ . '/../fixtures/cube.glb'));
        $row = $DB->get_record('vrroom', ['id' => $fx->vrroomid], '*', MUST_EXIST);
        $data = (object)(array)$row;
        $data->instance = $data->id;
        $data->coursemodule = $fx->cm->id;
        $data->blank_environment = json_decode($row->templateconfig)->environment;
        vrroom_update_instance($data);
        $this->assertTrue($this->room_there($fx, $id), 'after the settings');

        $this->save($fx, fn(&$scene) => $scene['name'] = 'Second tab');
        $this->assertTrue($this->room_there($fx, $id), 'after the second tab');
        $this->assertTrue($this->there($fx, $model), 'the model after the second tab');
        $this->save($fx, fn(&$scene) => $scene['environment'] = $room);
        $this->assertSame("pkg{$id}", $this->plain($fx)['pack']);
    }

    /**
     * Bug: an activity made with the escape template from a room of the site library gets its own copy, so removing the room
     * from the library leaves it whole; and an older activity without a copy is found before the removal.
     */
    public function test_bug_escape_template_keeps_its_own_copy(): void {
        global $DB;
        $fx = $this->activity();
        $zip = make_request_directory() . '/cafe-bar.vrpack';
        $this->assertTrue(room_exporter::export('vrroom', 'cafe-bar', $zip)['ok']);
        $libraryid = (int)package_store::upload($zip, 0, 2)['id'];
        environment_registry::reset_caches();
        $escape = $this->getDataGenerator()->create_module('vrroom', ['course' => $fx->course->id, 'template' => 'escape',
            'escape_environment' => "pkg{$libraryid}/cafe-bar"]);
        $copy = $DB->get_records('vrroom_packages', ['vrroomid' => $escape->id]);
        $this->assertCount(1, $copy, 'a copy of its own');
        $this->assertSame('pkg' . reset($copy)->id, instance_manager::get_scenes($escape->id)[0]['environment']['pack']);
        $this->assertSame([], unused_files::package_users($libraryid));

        $config = json_encode(['environment' => "pkg{$libraryid}/cafe-bar"]);
        $DB->set_field('vrroom', 'templateconfig', $config, ['id' => $escape->id]);
        $this->assertSame([(int)$escape->id], unused_files::package_users($libraryid));
    }

    /**
     * Nothing is deleted from an activity one of whose rooms cannot be read.
     */
    public function test_unreadable_room_keeps_everything(): void {
        global $DB;
        $clock = $this->mock_clock_with_frozen();
        $fx = $this->activity();
        [$id] = $this->room($fx);
        $DB->set_field('vrroom_scenes', 'scenejson', '{"broken', ['vrroomid' => $fx->vrroomid]);
        $this->clear();
        $clock->bump(31 * DAYSECS);
        $this->clear();
        $this->assertTrue($this->room_there($fx, $id));
    }

    /**
     * Bug: a package whose manifest cannot be read may be a room made with the composer, so it is kept.
     */
    public function test_bug_unreadable_manifest_is_kept(): void {
        global $DB;
        $clock = $this->mock_clock_with_frozen();
        $fx = $this->activity();
        [$id] = $this->room($fx);
        [$plainid] = $this->room($fx);
        $DB->set_field('vrroom_packages', 'manifest', '{"composer":tr', ['id' => $id]);
        $this->clear();
        $clock->bump(31 * DAYSECS);
        $this->clear();
        $this->assertTrue($this->room_there($fx, $id));
        $this->assertFalse($this->room_there($fx, $plainid), 'one that can be read goes');
    }

    /**
     * Bug: an activity with an empty room text, or with no rooms at all, does not say what it uses: nothing goes.
     */
    public function test_bug_no_rooms_keeps_everything(): void {
        global $DB;
        $clock = $this->mock_clock_with_frozen();
        $empty = $this->activity();
        $none = $this->activity($empty->course);
        [$emptyid] = $this->room($empty);
        [$noneid] = $this->room($none);
        $DB->set_field('vrroom_scenes', 'scenejson', '', ['vrroomid' => $empty->vrroomid]);
        $DB->delete_records('vrroom_scenes', ['vrroomid' => $none->vrroomid]);
        $this->clear();
        $clock->bump(31 * DAYSECS);
        $this->clear();
        $this->assertTrue($this->room_there($empty, $emptyid), 'an empty room text');
        $this->assertTrue($this->room_there($none, $noneid), 'no rooms');
    }

    /**
     * Nothing is deleted while the activity's settings are being saved: they may be choosing an old file again.
     */
    public function test_settings_being_saved_keep_everything(): void {
        global $CFG;
        // PostgreSQL gives one connection the same lock twice, so within one test it would hold nobody back: file locks do.
        $CFG->lock_factory = '\\core\\lock\\file_lock_factory';
        $clock = $this->mock_clock_with_frozen();
        $fx = $this->activity();
        [$id] = $this->room($fx);
        $this->clear();
        $clock->bump(31 * DAYSECS);
        $lock = unused_files::lock($fx->vrroomid, 0);
        $this->clear();
        $kept = $this->room_there($fx, $id);
        $lock->release();
        $this->assertTrue($kept);
        $this->clear();
        $this->assertFalse($this->room_there($fx, $id));
    }

    /**
     * Bug: a room file that is gone all the same is not stored as the room's new surroundings: the save says so and the
     * room keeps what it had. A room stored without its file before can still be saved.
     */
    public function test_bug_missing_room_file_refused(): void {
        global $DB;
        $fx = $this->activity();
        $plain = $this->plain($fx);
        [$id, $room] = $this->room($fx);
        package_store::delete($id);
        try {
            $this->save($fx, fn(&$scene) => $scene['environment'] = $room);
            $this->fail('A room file that is gone was stored');
        } catch (\moodle_exception $e) {
            $this->assertSame('erroreditorroomgone', $e->errorcode);
        }
        $this->assertSame($plain['type'], $this->plain($fx)['type']);

        $row = $DB->get_record('vrroom_scenes', ['vrroomid' => $fx->vrroomid], '*', MUST_EXIST);
        $scene = ['environment' => $room] + json_decode($row->scenejson, true);
        $DB->set_field('vrroom_scenes', 'scenejson', json_encode($scene), ['id' => $row->id]);
        $this->save($fx, fn(&$scene) => $scene['name'] = 'Renamed');
        $this->assertSame('Renamed', instance_manager::get_scenes($fx->vrroomid)[0]['name']);
    }

    /**
     * Thirty days after the save that left them, and not before, the daily task deletes a room file and an upload; the
     * days start again when they were used in between; what is used stays.
     */
    public function test_cleared_after_thirty_days(): void {
        global $DB;
        $clock = $this->mock_clock_with_frozen();
        $fx = $this->activity();
        $plain = $this->plain($fx);
        [$id, $room] = $this->room($fx);
        [$usedid, $usedroom] = $this->room($fx);
        $model = $this->upload($fx, 'cube.glb', file_get_contents(__DIR__ . '/../fixtures/cube.glb'));
        $this->save($fx, fn(&$scene) => $scene['environment'] = $room);
        $this->save($fx, fn(&$scene) => $scene['environment'] = $plain);
        $clock->bump(20 * DAYSECS);
        $this->clear();
        $this->save($fx, fn(&$scene) => $scene['environment'] = $room);
        $this->save($fx, fn(&$scene) => $scene['environment'] = $usedroom);
        $clock->bump(11 * DAYSECS);
        $this->clear();
        $this->assertTrue($this->room_there($fx, $id), 'used again eleven days ago');
        $this->assertFalse($this->there($fx, $model), 'an upload no room has named for 31 days');

        $clock->bump(20 * DAYSECS);
        $this->clear();
        $this->assertFalse($this->room_there($fx, $id));
        $this->assertTrue($this->room_there($fx, $usedid));
        $this->assertSame(0, $DB->count_records('vrroom_unused'));
    }

    /**
     * After the upgrade nothing counts as unused since long ago: what the task finds starts its thirty days then.
     */
    public function test_old_unused_files_start_counting_when_found(): void {
        global $DB;
        $clock = $this->mock_clock_with_frozen();
        $fx = $this->activity();
        [$id] = $this->room($fx);
        $model = $this->upload($fx, 'cube.glb', 'x');
        $DB->set_field('vrroom_packages', 'timecreated', 1, ['id' => $id]);
        $clock->bump(400 * DAYSECS);
        $this->clear();
        $clock->bump(29 * DAYSECS);
        $this->clear();
        $this->assertTrue($this->room_there($fx, $id));
        $this->assertTrue($this->there($fx, $model));
        $clock->bump(2 * DAYSECS);
        $this->clear();
        $this->assertFalse($this->room_there($fx, $id));
        $this->assertFalse($this->there($fx, $model));
    }

    /**
     * What anything still names is never deleted: the settings, the tasks, a part of a room nobody thought of, another
     * activity; and pkg1 is not pkg12.
     */
    public function test_named_anywhere_is_kept(): void {
        global $DB;
        $clock = $this->mock_clock_with_frozen();
        $fx = $this->activity();
        $other = $this->activity($fx->course);
        $ids = array_map(fn() => $this->room($fx)[0], range(1, 5));
        $sound = $this->upload($fx, 'bell.mp3', 'x');
        $config = json_encode(['environment' => "pkg{$ids[0]}/cafe-bar"]);
        $DB->set_field('vrroom', 'templateconfig', $config, ['id' => $fx->vrroomid]);
        $graph = $DB->get_record('vrroom_graphs', ['vrroomid' => $fx->vrroomid], '*', MUST_EXIST);
        $DB->set_field('vrroom_graphs', 'graphjson', json_encode(['x' => "pkg{$ids[1]}"]), ['id' => $graph->id]);
        $row = $DB->get_record('vrroom_scenes', ['vrroomid' => $fx->vrroomid], '*', MUST_EXIST);
        $scene = json_decode($row->scenejson, true) + ['newpart' => [['sound' => $sound, 'of' => "pkg{$ids[2]}/x"]]];
        $DB->set_field('vrroom_scenes', 'scenejson', json_encode($scene), ['id' => $row->id]);
        $row = $DB->get_record('vrroom_scenes', ['vrroomid' => $other->vrroomid], '*', MUST_EXIST);
        $scene = json_decode($row->scenejson, true) + ['newpart' => ["pkg{$ids[3]}/x", "pkg{$ids[4]}0/x"]];
        $DB->set_field('vrroom_scenes', 'scenejson', json_encode($scene), ['id' => $row->id]);

        $this->clear();
        $clock->bump(31 * DAYSECS);
        $this->clear();
        foreach (array_slice($ids, 0, 4) as $i => $id) {
            $this->assertTrue($this->room_there($fx, $id), "room {$i}");
        }
        $this->assertTrue($this->there($fx, $sound));
        $this->assertFalse($this->room_there($fx, $ids[4]), 'named by nothing');
    }

    /**
     * Deleting the activity deletes its files at once, used or not, and the notes about them.
     */
    public function test_deleting_the_activity_clears_at_once(): void {
        global $DB;
        $fx = $this->activity();
        [$id] = $this->room($fx);
        $model = $this->upload($fx, 'cube.glb', 'x');
        $this->clear();
        $this->assertSame(2, $DB->count_records('vrroom_unused', ['vrroomid' => $fx->vrroomid]));
        \core_courseformat\formatactions::cm($fx->course->id)->delete($fx->cm->id);
        $this->assertFalse($this->room_there($fx, $id));
        $this->assertFalse($this->there($fx, $model));
        $this->assertSame(0, $DB->count_records('vrroom_unused'));
    }

    /**
     * The text columns of the sub-plugins' own tables name no room file or upload: unused_files searches only mod_vrroom's
     * tables. A new column is a question to whoever adds it, not an error as such.
     */
    public function test_subplugin_tables_name_no_files(): void {
        // Looked at: none of them names a package (pkg<id>) or an editor upload.
        $lookedat = [
            'vrroomruntime_builtin_signals.payload',
            'vrroomcharacter_ai_turn.text',
            'vrroomcharacter_ai_turn.said',
            'vrroomcharacter_ai_turn.lost',
            'vrroomcharacter_ai_goal.quote',
        ];
        $found = [];
        foreach (array_keys(\core_component::get_subplugins('mod_vrroom')) as $type) {
            foreach (\core_component::get_plugin_list($type) as $dir) {
                if (!is_readable($dir . '/db/install.xml')) {
                    continue;
                }
                $xml = simplexml_load_file($dir . '/db/install.xml');
                foreach ($xml->xpath('//TABLE') as $table) {
                    foreach ($table->xpath('FIELDS/FIELD[@TYPE="text"]') as $field) {
                        $found[] = $table['NAME'] . '.' . $field['NAME'];
                    }
                }
            }
        }
        $this->assertContains('vrroomruntime_builtin_signals.payload', $found, 'the tables are read');
        $this->assertSame([], array_values(array_diff($found, $lookedat)), 'Does this column name a room package (pkg<id>) or '
            . 'an editor upload? Then unused_files must search it, or the file is deleted after thirty days. If not, add it here.');
    }

    /**
     * Run the daily task.
     */
    private function clear(): void {
        $this->expectOutputRegex('/.*/s');
        (new \mod_vrroom\task\clear_unused_files())->execute();
    }
}
