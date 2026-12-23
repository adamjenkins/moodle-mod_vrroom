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

namespace mod_vrroom\local;

use mod_vrroom\local\attempt\mechanics;
use mod_vrroom\local\grading\grader;
use mod_vrroom\local\template\compiled_activity;
use mod_vrroom\local\template\registry as template_registry;

/**
 * Tests for the instance manager.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(instance_manager::class)]
final class instance_manager_test extends \advanced_testcase {
    /**
     * Create a course and a two-station gallery activity.
     *
     * @return array [course, vrroom row, cm]
     */
    private function create_activity(): array {
        global $DB;
        $course = $this->getDataGenerator()->create_course();
        $module = $this->getDataGenerator()->create_module('vrroom', [
            'course' => $course->id,
            'stationtitles' => 'Vase|Portrait',
        ]);
        $vrroom = $DB->get_record('vrroom', ['id' => $module->id], '*', MUST_EXIST);
        $cm = get_coursemodule_from_instance('vrroom', $vrroom->id, $course->id, false, MUST_EXIST);
        return [$course, $vrroom, $cm];
    }

    /**
     * Form data for an update, rebuilt from the stored template config as the form would.
     *
     * @param \stdClass $record The vrroom row.
     * @param \stdClass $cm The course module.
     * @return \stdClass
     */
    private static function form_data_for_update(\stdClass $record, \stdClass $cm): \stdClass {
        $context = \context_module::instance($cm->id);
        $defaults = (array)$record;
        $template = template_registry::get($record->template);
        $template->data_preprocessing($defaults, instance_manager::decode_config($record->templateconfig), $context);
        $data = (object)$defaults;
        $data->instance = $record->id;
        $data->coursemodule = $cm->id;
        $data->cmidnumber = '';
        return $data;
    }

    /**
     * A minimal valid scene.
     *
     * @param string $id Scene id.
     * @return array
     */
    private static function scene(string $id): array {
        return [
            'schema' => 'vrroom-scene/1',
            'id' => $id,
            'name' => 'Scene ' . $id,
            'environment' => [
                'type' => 'preset',
                'preset' => 'gallery-hall',
                'shape' => ['kind' => 'hall', 'width' => 12, 'length' => 30, 'height' => 5,
                    'wallcolor' => '#e8e4dc', 'floorcolor' => '#8a7f72', 'ceiling' => true],
                'sky' => '#20242a',
                'lights' => [['type' => 'ambient', 'intensity' => 0.7]],
                'bounds' => ['min' => [-5.6, 0, -14.6], 'max' => [5.6, 0, 14.6]],
            ],
            'spawn' => [['id' => 'spawn-main', 'position' => [0, 0, 13], 'yaw' => 0]],
            'zones' => [['id' => 'z-1', 'name' => 'One', 'center' => [-3, 1.5, 9], 'size' => [3, 3, 3]]],
            'props' => [],
            'interactables' => [],
        ];
    }

    /**
     * A minimal valid graph.
     *
     * @param string $title Title of its one objective.
     * @return array
     */
    private static function graph(string $title): array {
        return [
            'schema' => 'vrroom-graph/1',
            'hidden' => [],
            'objectives' => [
                ['id' => 'v-1', 'type' => 'visit_zone', 'title' => $title, 'zone' => 'z-1', 'points' => 1, 'required' => true],
            ],
            'rules' => [],
        ];
    }

    /**
     * Moving, when the caller does not say: running, flying and pokes on, flying through walls on except for an escape
     * room; when it does, as asked.
     *
     * @return void
     */
    public function test_allowfly_default_from_the_template(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        $course = $this->getDataGenerator()->create_course(['summary' => '']);
        $escape = $this->getDataGenerator()->create_module('vrroom', ['course' => $course->id, 'template' => 'escape']);
        $blank = $this->getDataGenerator()->create_module('vrroom', ['course' => $course->id, 'template' => 'blank']);
        $asked = $this->getDataGenerator()->create_module('vrroom', ['course' => $course->id, 'template' => 'escape',
            'allownoclip' => 1, 'allowrun' => 0, 'allowpoke' => 0]);
        $fields = 'allowrun, allowfly, allownoclip, allowpoke';
        $this->assertEquals(
            (object)['allowrun' => 1, 'allowfly' => 1, 'allownoclip' => 0, 'allowpoke' => 1],
            $DB->get_record('vrroom', ['id' => $escape->id], $fields)
        );
        $this->assertEquals(
            (object)['allowrun' => 1, 'allowfly' => 1, 'allownoclip' => 1, 'allowpoke' => 1],
            $DB->get_record('vrroom', ['id' => $blank->id], $fields)
        );
        $this->assertEquals(
            (object)['allowrun' => 0, 'allowfly' => 1, 'allownoclip' => 1, 'allowpoke' => 0],
            $DB->get_record('vrroom', ['id' => $asked->id], $fields)
        );
        // The person menu's settings: teachers muting teachers off and one-to-one talks on, unless asked.
        $talk = $this->getDataGenerator()->create_module('vrroom', ['course' => $course->id, 'teachermute' => 1,
            'onetoone' => 0]);
        $this->assertEquals(
            (object)['teachermute' => 0, 'onetoone' => 1],
            $DB->get_record('vrroom', ['id' => $blank->id], 'teachermute, onetoone')
        );
        $this->assertEquals(
            (object)['teachermute' => 1, 'onetoone' => 0],
            $DB->get_record('vrroom', ['id' => $talk->id], 'teachermute, onetoone')
        );
    }

    /**
     * The graph version moves only when the graph changes.
     */
    public function test_graph_version_increments_only_on_change(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        [, $vrroom, $cm] = $this->create_activity();
        $this->assertEquals(1, $vrroom->graphversion);

        // Same config: no new version.
        $data = self::form_data_for_update($vrroom, $cm);
        instance_manager::update_instance($data);
        $vrroom = $DB->get_record('vrroom', ['id' => $vrroom->id], '*', MUST_EXIST);
        $this->assertEquals(1, $vrroom->graphversion);
        $this->assertEquals(1, $DB->count_records('vrroom_graphs', ['vrroomid' => $vrroom->id]));

        // A renamed station changes the objective titles: a new version, the old one kept.
        $oldgraph = instance_manager::get_graph($vrroom->id, 1);
        $data = self::form_data_for_update($vrroom, $cm);
        $data->gallery_title[0] = 'Amphora';
        instance_manager::update_instance($data);
        $vrroom = $DB->get_record('vrroom', ['id' => $vrroom->id], '*', MUST_EXIST);
        $this->assertEquals(2, $vrroom->graphversion);
        $this->assertEquals(2, $DB->count_records('vrroom_graphs', ['vrroomid' => $vrroom->id]));
        $this->assertSame($oldgraph, instance_manager::get_graph($vrroom->id, 1));
        $this->assertNotSame($oldgraph, instance_manager::get_graph($vrroom->id));
        $this->assertSame(instance_manager::get_graph($vrroom->id, 2), instance_manager::get_graph($vrroom->id));
        $this->assertSame(json_decode($vrroom->graphjson, true), instance_manager::get_graph($vrroom->id));

        // Scene id is stable across recompiles.
        $this->assertEquals(1, $DB->count_records('vrroom_scenes', ['vrroomid' => $vrroom->id]));
    }

    /**
     * While the room editor owns the room, the settings form keeps the room and the tasks; a rebuild
     * recompiles from the template and clears the customised flag.
     */
    public function test_customised_room_kept_until_rebuild(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        [, $vrroom, $cm] = $this->create_activity();
        $context = \context_module::instance($cm->id);
        $this->assertEquals(0, $vrroom->customised);
        $templatesceneid = instance_manager::get_scenes($vrroom->id)[0]['id'];

        // The room editor replaces the room and the tasks.
        instance_manager::apply_compiled($vrroom, $context, new compiled_activity([self::scene('scene-a')], self::graph('A'), []));
        $DB->set_field('vrroom', 'customised', 100, ['id' => $vrroom->id]);
        $vrroom = $DB->get_record('vrroom', ['id' => $vrroom->id], '*', MUST_EXIST);
        $configbefore = $vrroom->templateconfig;
        $versionbefore = (int)$vrroom->graphversion;

        // A settings form save changes the activity's own settings only.
        $data = self::form_data_for_update($vrroom, $cm);
        $data->name = 'Renamed walk';
        $data->maxattempts = 3;
        $data->gallery_title[0] = 'Amphora';
        instance_manager::update_instance($data);
        $after = $DB->get_record('vrroom', ['id' => $vrroom->id], '*', MUST_EXIST);
        $this->assertSame('Renamed walk', $after->name);
        $this->assertEquals(3, $after->maxattempts);
        $this->assertEquals(100, $after->customised);
        $this->assertSame($configbefore, $after->templateconfig);
        $this->assertEquals($versionbefore, $after->graphversion);
        $this->assertSame(['scene-a'], array_column(instance_manager::get_scenes($vrroom->id), 'id'));
        $this->assertSame('A', instance_manager::get_graph($vrroom->id)['objectives'][0]['title']);

        // The "Rebuild from the template" action recompiles and clears the flag.
        $data = self::form_data_for_update($after, $cm);
        $data->gallery_title[0] = 'Amphora';
        $data->vrroom_rebuild = 1;
        instance_manager::update_instance($data);
        $rebuilt = $DB->get_record('vrroom', ['id' => $vrroom->id], '*', MUST_EXIST);
        $this->assertEquals(0, $rebuilt->customised);
        $this->assertSame([$templatesceneid], array_column(instance_manager::get_scenes($vrroom->id), 'id'));
        $this->assertGreaterThan($versionbefore, (int)$rebuilt->graphversion);
        $this->assertStringContainsString('Amphora', json_encode(instance_manager::get_graph($vrroom->id)));
    }

    /**
     * apply_compiled() upserts scenes by idnumber and deletes vanished ones.
     */
    public function test_apply_compiled_scenes_upsert_and_delete(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        [, $vrroom, $cm] = $this->create_activity();
        $context = \context_module::instance($cm->id);

        $first = self::scene('scene-a');
        $second = self::scene('scene-b');
        $compiled = new compiled_activity([$first, $second], self::graph('A'), []);
        $version = instance_manager::apply_compiled($vrroom, $context, $compiled);
        $this->assertEquals(2, $version);
        $rows = $DB->get_records('vrroom_scenes', ['vrroomid' => $vrroom->id], 'sortorder ASC');
        $this->assertSame(['scene-a', 'scene-b'], array_values(array_map(fn($r) => $r->idnumber, $rows)));
        $idb = $DB->get_field('vrroom_scenes', 'id', ['vrroomid' => $vrroom->id, 'idnumber' => 'scene-b']);

        // Same graph again, scene-a gone and scene-b renamed: same version, row of scene-b kept.
        $second['name'] = 'Renamed';
        $version = instance_manager::apply_compiled($vrroom, $context, new compiled_activity([$second], self::graph('A'), []));
        $this->assertEquals(2, $version);
        $rows = $DB->get_records('vrroom_scenes', ['vrroomid' => $vrroom->id]);
        $this->assertCount(1, $rows);
        $row = reset($rows);
        $this->assertEquals($idb, $row->id);
        $this->assertSame('Renamed', $row->name);
        $this->assertEquals(0, $row->sortorder);
        $this->assertSame([$second], instance_manager::get_scenes($vrroom->id));

        // A different graph: next version.
        $version = instance_manager::apply_compiled($vrroom, $context, new compiled_activity([$second], self::graph('B'), []));
        $this->assertEquals(3, $version);
        $this->assertEquals(3, $DB->get_field('vrroom', 'graphversion', ['id' => $vrroom->id]));
    }

    /**
     * Changed slot bindings alone also make a new graph version.
     */
    public function test_slot_binding_change_increments_version(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        $generator = $this->getDataGenerator();
        [$course, $vrroom, $cm] = $this->create_activity();
        $context = \context_module::instance($cm->id);

        $qbank = $generator->create_module('qbank', ['course' => $course->id]);
        $qgen = $generator->get_plugin_generator('core_question');
        $category = $qgen->create_question_category(['contextid' => \context_module::instance($qbank->cmid)->id]);
        $question = $qgen->create_question('truefalse', null, ['category' => $category->id]);

        $graph = self::graph('A');
        $scene = self::scene('scene-a');
        $v1 = instance_manager::apply_compiled($vrroom, $context, new compiled_activity([$scene], $graph, []));
        $binding = ['slot' => 1, 'questionbankentryid' => (int)$question->questionbankentryid,
            'maxmark' => 2.0, 'objectiveid' => 'q-1'];
        $v2 = instance_manager::apply_compiled($vrroom, $context, new compiled_activity([$scene], $graph, [$binding]));
        $this->assertSame($v1 + 1, $v2);
        $v3 = instance_manager::apply_compiled($vrroom, $context, new compiled_activity([$scene], $graph, [$binding]));
        $this->assertSame($v2, $v3);
    }

    /**
     * Invalid compiled output is refused with the first error.
     */
    public function test_invalid_compile_throws(): void {
        $method = new \ReflectionMethod(instance_manager::class, 'validate_compiled');

        $badscene = self::scene('scene-a');
        $badscene['schema'] = 'vrroom-scene/0';
        try {
            $method->invoke(null, new compiled_activity([$badscene], self::graph('A'), []));
            $this->fail('An invalid scene was accepted.');
        } catch (\moodle_exception $e) {
            $this->assertSame('invalidscene', $e->errorcode);
        }

        $badgraph = self::graph('A');
        $badgraph['objectives'][0]['type'] = 'teleport_everyone';
        try {
            $method->invoke(null, new compiled_activity([self::scene('scene-a')], $badgraph, []));
            $this->fail('An invalid graph was accepted.');
        } catch (\moodle_exception $e) {
            $this->assertSame('invalidgraph', $e->errorcode);
        }

        try {
            $method->invoke(null, new compiled_activity([], self::graph('A'), []));
            $this->fail('No scene was accepted.');
        } catch (\moodle_exception $e) {
            $this->assertSame('invalidscene', $e->errorcode);
        }

        $binding = ['slot' => 1, 'questionbankentryid' => 1, 'maxmark' => 1.0, 'objectiveid' => 'q-1'];
        try {
            $method->invoke(null, new compiled_activity([self::scene('scene-a')], self::graph('A'), [$binding, $binding]));
            $this->fail('Duplicate slots were accepted.');
        } catch (\moodle_exception $e) {
            $this->assertSame('invalidgraph', $e->errorcode);
        }

        // And a valid one passes.
        $method->invoke(null, new compiled_activity([self::scene('scene-a')], self::graph('A'), []));
    }

    /**
     * A refused compile tells the teacher in plain words; the validator's own English goes into the debugging details.
     */
    public function test_invalid_compile_message_is_for_teachers(): void {
        $method = new \ReflectionMethod(instance_manager::class, 'validate_compiled');
        $badscene = self::scene('scene-a');
        $badscene['schema'] = 'vrroom-scene/0';
        $badgraph = self::graph('A');
        $badgraph['objectives'][0]['type'] = 'teleport_everyone';
        $binding = ['slot' => 1, 'questionbankentryid' => 1, 'maxmark' => 1.0, 'objectiveid' => 'q-1'];
        $cases = [
            'a bad scene' => new compiled_activity([$badscene], self::graph('A'), []),
            'a bad graph' => new compiled_activity([self::scene('scene-a')], $badgraph, []),
            'no scene' => new compiled_activity([], self::graph('A'), []),
            'duplicate slots' => new compiled_activity([self::scene('scene-a')], self::graph('A'), [$binding, $binding]),
        ];
        $plain = get_string('invalidtemplateoutput', 'mod_vrroom');
        foreach ($cases as $name => $compiled) {
            try {
                $method->invoke(null, $compiled);
                $this->fail("{$name} was accepted.");
            } catch (\moodle_exception $e) {
                $this->assertSame($plain, $e->a, "{$name}: the teacher sees the validator's text");
                $this->assertNotEmpty($e->debuginfo, "{$name}: the validator's text is kept for debugging");
            }
        }
    }

    /**
     * An unknown run mode is refused when creating.
     */
    public function test_add_instance_unknown_runtime(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        $course = $this->getDataGenerator()->create_course();
        $this->expectException(\moodle_exception::class);
        $this->expectExceptionMessage(get_string('errorunknownruntime', 'mod_vrroom', 'nosuchmode'));
        $this->getDataGenerator()->create_module('vrroom', ['course' => $course->id, 'runtime' => 'nosuchmode']);
    }

    /**
     * get_graph() of a missing version throws.
     */
    public function test_get_graph_missing_version(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        [, $vrroom] = $this->create_activity();
        $this->expectException(\moodle_exception::class);
        instance_manager::get_graph($vrroom->id, 99);
    }

    /**
     * decode_config() returns objects, and null for nothing stored.
     */
    public function test_decode_config(): void {
        $this->assertNull(instance_manager::decode_config(null));
        $this->assertNull(instance_manager::decode_config(''));
        $config = instance_manager::decode_config('{"stations":[{"id":"a"}]}');
        $this->assertInstanceOf(\stdClass::class, $config);
        $this->assertSame('a', $config->stations[0]->id);
    }

    /**
     * A new activity in the airport starts with its people and its three house rules on; one in another room gets none.
     */
    public function test_add_instance_airport_house_rules_on(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        $course = $this->getDataGenerator()->create_course(['summary' => '']);
        $airport = $this->getDataGenerator()->create_module('vrroom', ['course' => $course->id, 'template' => 'escape',
            'escape_environment' => 'vrroom/airport']);
        $scene = self::start_scene((int)$airport->id);
        $this->assertSame(['hr-security', 'hr-checkin-first', 'hr-no-return'], array_column($scene['houserules'], 'id'));
        $this->assertContains('c-airport-checkin', array_column($scene['characters'], 'id'));
        $cafe = $this->getDataGenerator()->create_module('vrroom', ['course' => $course->id, 'template' => 'escape',
            'escape_environment' => 'vrroom/cafe-bar']);
        $this->assertArrayNotHasKey('houserules', self::start_scene((int)$cafe->id));
    }

    /**
     * An activity's start scene.
     *
     * @param int $vrroomid The activity.
     * @return array the scene document
     */
    private static function start_scene(int $vrroomid): array {
        global $DB;
        $json = $DB->get_field_sql(
            'SELECT scenejson FROM {vrroom_scenes} WHERE vrroomid = ? ORDER BY sortorder, id',
            [$vrroomid],
            IGNORE_MULTIPLE
        );
        return json_decode($json, true);
    }

    /**
     * Live mode settings are saved on add, and the room size is clamped to 2..50.
     */
    public function test_live_settings_saved_on_add(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        $course = $this->getDataGenerator()->create_course();

        $module = $this->getDataGenerator()->create_module('vrroom', [
            'course' => $course->id,
            'stationtitles' => 'Vase',
            'livemode' => 1,
            'livemaxusers' => 4,
        ]);
        $vrroom = $DB->get_record('vrroom', ['id' => $module->id], '*', MUST_EXIST);
        $this->assertEquals(1, $vrroom->livemode);
        $this->assertEquals(4, $vrroom->livemaxusers);

        $module = $this->getDataGenerator()->create_module('vrroom', [
            'course' => $course->id,
            'stationtitles' => 'Vase',
            'livemode' => 1,
            'livemaxusers' => 1,
        ]);
        $this->assertEquals(2, $DB->get_field('vrroom', 'livemaxusers', ['id' => $module->id]));

        $module = $this->getDataGenerator()->create_module('vrroom', [
            'course' => $course->id,
            'stationtitles' => 'Vase',
            'livemode' => 1,
            'livemaxusers' => 500,
        ]);
        $this->assertEquals(50, $DB->get_field('vrroom', 'livemaxusers', ['id' => $module->id]));
    }

    /**
     * Live mode settings are saved on update, also for a room changed in the room editor; an update
     * without the live fields keeps the stored values.
     */
    public function test_live_settings_saved_on_update(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        [, $vrroom, $cm] = $this->create_activity();

        // A template room.
        $data = self::form_data_for_update($vrroom, $cm);
        $data->livemode = 1;
        $data->livemaxusers = 3;
        instance_manager::update_instance($data);
        $after = $DB->get_record('vrroom', ['id' => $vrroom->id], '*', MUST_EXIST);
        $this->assertEquals(1, $after->livemode);
        $this->assertEquals(3, $after->livemaxusers);

        // Without the fields (no run mode can run a live room): the stored values stay.
        $data = self::form_data_for_update($after, $cm);
        unset($data->livemode, $data->livemaxusers);
        $data->name = 'Renamed';
        instance_manager::update_instance($data);
        $after = $DB->get_record('vrroom', ['id' => $vrroom->id], '*', MUST_EXIST);
        $this->assertSame('Renamed', $after->name);
        $this->assertEquals(1, $after->livemode);
        $this->assertEquals(3, $after->livemaxusers);

        // A customised room saves the live fields too.
        $DB->set_field('vrroom', 'customised', 100, ['id' => $vrroom->id]);
        $after = $DB->get_record('vrroom', ['id' => $vrroom->id], '*', MUST_EXIST);
        $data = self::form_data_for_update($after, $cm);
        $data->livemode = 0;
        $data->livemaxusers = 99;
        instance_manager::update_instance($data);
        $after = $DB->get_record('vrroom', ['id' => $vrroom->id], '*', MUST_EXIST);
        $this->assertEquals(100, $after->customised);
        $this->assertEquals(0, $after->livemode);
        $this->assertEquals(50, $after->livemaxusers);
    }

    /**
     * The number of rooms is saved on add and cleaned: at most 20, "no limit" (0) only when
     * students open rooms, at least 1 with fixed rooms; an unknown live mode is stored as off.
     */
    public function test_live_rooms_saved_on_add(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        $course = $this->getDataGenerator()->create_course();

        $cases = [
            // Each case: livemode given, liverooms given, livemode stored, liverooms stored.
            [live_settings::MODE_FIXED, 3, live_settings::MODE_FIXED, 3],
            [live_settings::MODE_FIXED, 25, live_settings::MODE_FIXED, 20],
            [live_settings::MODE_FIXED, 0, live_settings::MODE_FIXED, 1],
            [live_settings::MODE_DYNAMIC, 0, live_settings::MODE_DYNAMIC, 0],
            [live_settings::MODE_DYNAMIC, -1, live_settings::MODE_DYNAMIC, 0],
            [live_settings::MODE_DYNAMIC, 5, live_settings::MODE_DYNAMIC, 5],
            [7, 3, live_settings::MODE_OFF, 3],
        ];
        foreach ($cases as [$mode, $rooms, $expectedmode, $expectedrooms]) {
            $module = $this->getDataGenerator()->create_module('vrroom', [
                'course' => $course->id,
                'stationtitles' => 'Vase',
                'livemode' => $mode,
                'liverooms' => $rooms,
            ]);
            $vrroom = $DB->get_record('vrroom', ['id' => $module->id], '*', MUST_EXIST);
            $this->assertEquals($expectedmode, $vrroom->livemode, "livemode {$mode}, liverooms {$rooms}");
            $this->assertEquals($expectedrooms, $vrroom->liverooms, "livemode {$mode}, liverooms {$rooms}");
        }
    }

    /**
     * "Webcams in live rooms" is saved as 0 or 1 on add and on update (default on), and kept by an
     * update without the live fields.
     */
    public function test_live_video_saved(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        $course = $this->getDataGenerator()->create_course();

        $module = $this->getDataGenerator()->create_module('vrroom', [
            'course' => $course->id,
            'stationtitles' => 'Vase',
            'livemode' => live_settings::MODE_FIXED,
            'livevideo' => 5,
        ]);
        $vrroom = $DB->get_record('vrroom', ['id' => $module->id], '*', MUST_EXIST);
        $this->assertEquals(1, $vrroom->livevideo);

        $cm = get_coursemodule_from_instance('vrroom', $vrroom->id, $course->id, false, MUST_EXIST);
        $data = self::form_data_for_update($vrroom, $cm);
        $data->livevideo = 0;
        instance_manager::update_instance($data);
        $this->assertEquals(0, $DB->get_field('vrroom', 'livevideo', ['id' => $vrroom->id]));

        // Without the live fields the stored value stays.
        $data = self::form_data_for_update($DB->get_record('vrroom', ['id' => $vrroom->id], '*', MUST_EXIST), $cm);
        unset($data->livemode, $data->liverooms, $data->livemaxusers, $data->livevideo);
        instance_manager::update_instance($data);
        $this->assertEquals(0, $DB->get_field('vrroom', 'livevideo', ['id' => $vrroom->id]));

        // With the live fields but no livevideo (a caller that does not know it): the stored value stays.
        $data = self::form_data_for_update($DB->get_record('vrroom', ['id' => $vrroom->id], '*', MUST_EXIST), $cm);
        unset($data->livevideo);
        instance_manager::update_instance($data);
        $this->assertEquals(0, $DB->get_field('vrroom', 'livevideo', ['id' => $vrroom->id]));

        $data->livevideo = '1';
        instance_manager::update_instance($data);
        $this->assertEquals(1, $DB->get_field('vrroom', 'livevideo', ['id' => $vrroom->id]));
    }

    /**
     * "Dancing" is on by default, saved as 0 or 1 on update, and kept by an update without the live fields.
     */
    public function test_live_dance_saved(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        $course = $this->getDataGenerator()->create_course(['summary' => '']);
        $module = $this->getDataGenerator()->create_module('vrroom', [
            'course' => $course->id,
            'stationtitles' => 'Vase',
            'livemode' => live_settings::MODE_FIXED,
        ]);
        $vrroom = $DB->get_record('vrroom', ['id' => $module->id], '*', MUST_EXIST);
        $this->assertEquals(1, $vrroom->livedance);

        $cm = get_coursemodule_from_instance('vrroom', $vrroom->id, $course->id, false, MUST_EXIST);
        $data = self::form_data_for_update($vrroom, $cm);
        $data->livedance = '0';
        instance_manager::update_instance($data);
        $this->assertEquals(0, $DB->get_field('vrroom', 'livedance', ['id' => $vrroom->id]));

        // Without the live fields the stored value stays.
        $data = self::form_data_for_update($DB->get_record('vrroom', ['id' => $vrroom->id], '*', MUST_EXIST), $cm);
        unset($data->livemode, $data->liverooms, $data->livemaxusers, $data->livevideo, $data->stagevoice, $data->livedance);
        instance_manager::update_instance($data);
        $this->assertEquals(0, $DB->get_field('vrroom', 'livedance', ['id' => $vrroom->id]));
    }

    /**
     * Flying is on by default, saved as 0 or 1 on update, and kept by an update without it; flying through walls is
     * a setting of its own.
     */
    public function test_allowfly_saved(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        $course = $this->getDataGenerator()->create_course(['summary' => '']);
        $module = $this->getDataGenerator()->create_module('vrroom', ['course' => $course->id, 'stationtitles' => 'Vase']);
        $vrroom = $DB->get_record('vrroom', ['id' => $module->id], '*', MUST_EXIST);
        $this->assertEquals(1, $vrroom->allowfly);
        $this->assertSame(['walk', 'run', 'fly', 'noclip'], movement::allowed($vrroom));

        $cm = get_coursemodule_from_instance('vrroom', $vrroom->id, $course->id, false, MUST_EXIST);
        $data = self::form_data_for_update($vrroom, $cm);
        $data->allowfly = '0';
        instance_manager::update_instance($data);
        $vrroom = $DB->get_record('vrroom', ['id' => $vrroom->id], '*', MUST_EXIST);
        $this->assertEquals(0, $vrroom->allowfly);
        $this->assertSame(['walk', 'run', 'noclip'], movement::allowed($vrroom));

        // Without the field (an update from elsewhere) the stored value stays.
        $data = self::form_data_for_update($vrroom, $cm);
        unset($data->allowfly);
        instance_manager::update_instance($data);
        $this->assertEquals(0, $DB->get_field('vrroom', 'allowfly', ['id' => $vrroom->id]));

        // Turned on again.
        $data = self::form_data_for_update($DB->get_record('vrroom', ['id' => $vrroom->id], '*', MUST_EXIST), $cm);
        $data->allowfly = '1';
        instance_manager::update_instance($data);
        $this->assertEquals(1, $DB->get_field('vrroom', 'allowfly', ['id' => $vrroom->id]));
    }

    /**
     * "Stage microphone" is on by default, saved as 0 or 1 on update, and kept by an update without the live fields.
     */
    public function test_stage_voice_saved(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        $course = $this->getDataGenerator()->create_course();

        $module = $this->getDataGenerator()->create_module('vrroom', [
            'course' => $course->id,
            'stationtitles' => 'Vase',
            'livemode' => live_settings::MODE_FIXED,
        ]);
        $vrroom = $DB->get_record('vrroom', ['id' => $module->id], '*', MUST_EXIST);
        $this->assertEquals(1, $vrroom->stagevoice);

        $cm = get_coursemodule_from_instance('vrroom', $vrroom->id, $course->id, false, MUST_EXIST);
        $data = self::form_data_for_update($vrroom, $cm);
        $data->stagevoice = '0';
        instance_manager::update_instance($data);
        $this->assertEquals(0, $DB->get_field('vrroom', 'stagevoice', ['id' => $vrroom->id]));

        // Without the live fields the stored value stays.
        $data = self::form_data_for_update($DB->get_record('vrroom', ['id' => $vrroom->id], '*', MUST_EXIST), $cm);
        unset($data->livemode, $data->liverooms, $data->livemaxusers, $data->livevideo, $data->stagevoice);
        instance_manager::update_instance($data);
        $this->assertEquals(0, $DB->get_field('vrroom', 'stagevoice', ['id' => $vrroom->id]));

        $data = self::form_data_for_update($DB->get_record('vrroom', ['id' => $vrroom->id], '*', MUST_EXIST), $cm);
        $data->stagevoice = 1;
        instance_manager::update_instance($data);
        $this->assertEquals(1, $DB->get_field('vrroom', 'stagevoice', ['id' => $vrroom->id]));
    }

    /**
     * A run mode that runs one live room only never gets "students open rooms": it is stored as
     * "On, fixed rooms" (the companion service relies on this), on add and on update.
     */
    public function test_live_dynamic_stored_as_fixed_without_multirooms(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        // With live mode off for the site, the built-in viewer has no live rooms, so no multirooms.
        set_config('liveenabled', 0, 'vrroomruntime_builtin');
        $this->assertFalse(live_settings::runtime_has_multirooms('builtin'));
        $this->assertFalse(live_settings::runtime_has_multirooms('notinstalled'));
        $course = $this->getDataGenerator()->create_course();

        $module = $this->getDataGenerator()->create_module('vrroom', [
            'course' => $course->id,
            'stationtitles' => 'Vase',
            'livemode' => live_settings::MODE_DYNAMIC,
            'liverooms' => 0,
        ]);
        $vrroom = $DB->get_record('vrroom', ['id' => $module->id], '*', MUST_EXIST);
        $this->assertEquals(live_settings::MODE_FIXED, $vrroom->livemode);
        $this->assertEquals(1, $vrroom->liverooms);

        $cm = get_coursemodule_from_instance('vrroom', $vrroom->id, $course->id, false, MUST_EXIST);
        $data = self::form_data_for_update($vrroom, $cm);
        $data->livemode = live_settings::MODE_DYNAMIC;
        $data->liverooms = 4;
        instance_manager::update_instance($data);
        $after = $DB->get_record('vrroom', ['id' => $vrroom->id], '*', MUST_EXIST);
        $this->assertEquals(live_settings::MODE_FIXED, $after->livemode);
        $this->assertEquals(4, $after->liverooms);

        // A stored mode 2 met by an update without the live fields is turned into 1 as well.
        $DB->set_field('vrroom', 'livemode', live_settings::MODE_DYNAMIC, ['id' => $vrroom->id]);
        $after = $DB->get_record('vrroom', ['id' => $vrroom->id], '*', MUST_EXIST);
        $data = self::form_data_for_update($after, $cm);
        unset($data->livemode, $data->liverooms, $data->livemaxusers);
        instance_manager::update_instance($data);
        $this->assertEquals(live_settings::MODE_FIXED, $DB->get_field('vrroom', 'livemode', ['id' => $vrroom->id]));

        // With live mode on for the site again, the built-in viewer runs several rooms.
        set_config('liveenabled', 1, 'vrroomruntime_builtin');
        $this->assertTrue(live_settings::runtime_has_multirooms('builtin'));
    }

    /**
     * The number of rooms is saved on update, also for a room changed in the room editor (the
     * keeproom path lists its columns); an update without the live fields keeps it.
     */
    public function test_live_rooms_saved_on_update(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        [, $vrroom, $cm] = $this->create_activity();

        $data = self::form_data_for_update($vrroom, $cm);
        $data->livemode = live_settings::MODE_DYNAMIC;
        $data->liverooms = 0;
        instance_manager::update_instance($data);
        $after = $DB->get_record('vrroom', ['id' => $vrroom->id], '*', MUST_EXIST);
        $this->assertEquals(live_settings::MODE_DYNAMIC, $after->livemode);
        $this->assertEquals(0, $after->liverooms);

        // Without the fields the stored values stay.
        $data = self::form_data_for_update($after, $cm);
        unset($data->livemode, $data->liverooms, $data->livemaxusers);
        instance_manager::update_instance($data);
        $after = $DB->get_record('vrroom', ['id' => $vrroom->id], '*', MUST_EXIST);
        $this->assertEquals(live_settings::MODE_DYNAMIC, $after->livemode);
        $this->assertEquals(0, $after->liverooms);

        // A customised room: fixed mode cannot keep "no limit", and the number is written.
        $DB->set_field('vrroom', 'customised', 100, ['id' => $vrroom->id]);
        $after = $DB->get_record('vrroom', ['id' => $vrroom->id], '*', MUST_EXIST);
        $data = self::form_data_for_update($after, $cm);
        $data->livemode = live_settings::MODE_FIXED;
        $data->liverooms = 0;
        instance_manager::update_instance($data);
        $after = $DB->get_record('vrroom', ['id' => $vrroom->id], '*', MUST_EXIST);
        $this->assertEquals(100, $after->customised);
        $this->assertEquals(live_settings::MODE_FIXED, $after->livemode);
        $this->assertEquals(1, $after->liverooms);

        $data = self::form_data_for_update($after, $cm);
        $data->liverooms = 7;
        instance_manager::update_instance($data);
        $this->assertEquals(7, $DB->get_field('vrroom', 'liverooms', ['id' => $vrroom->id]));
    }

    /**
     * Another grading method, or another worth of a failed attempt, reaches the gradebook at once; a grade a teacher
     * overrode or locked stays as it is.
     */
    public function test_grading_settings_regrade(): void {
        global $CFG, $DB;
        require_once($CFG->libdir . '/gradelib.php');
        $this->resetAfterTest();
        $this->setAdminUser();
        [$course, $vrroom, $cm] = $this->create_activity();
        $DB->update_record('vrroom', (object)['id' => $vrroom->id, 'grade' => 100, 'failgrade' => mechanics::FAILGRADE_ZERO,
            'grademethod' => grader::GRADE_HIGHEST]);
        $vrroom = $DB->get_record('vrroom', ['id' => $vrroom->id], '*', MUST_EXIST);
        $users = [];
        $usage = 987700;
        // Three finish 0.9 and then 0.4; the last fails with 0.6 earned.
        foreach (['plain', 'overridden', 'locked', 'failed'] as $who) {
            $users[$who] = (int)$this->getDataGenerator()->create_and_enrol($course, 'student')->id;
            foreach ($who === 'failed' ? [0.6] : [0.9, 0.4] as $i => $score) {
                $DB->insert_record('vrroom_attempts', (object)['vrroomid' => $vrroom->id, 'userid' => $users[$who],
                    'attempt' => $i + 1, 'state' => $who === 'failed' ? 'failed' : 'finished', 'uniqueid' => $usage++,
                    'slotmap' => '{}', 'graphversion' => 1, 'score' => $score, 'timestart' => 1000, 'timefinish' => 2000,
                    'timemodified' => 2000]);
            }
        }
        grader::update_grades($vrroom);
        $item = \grade_item::fetch(['itemtype' => 'mod', 'itemmodule' => 'vrroom', 'iteminstance' => $vrroom->id,
            'courseid' => $course->id]);
        $item->update_final_grade($users['overridden'], 77);
        \grade_grade::fetch(['itemid' => $item->id, 'userid' => $users['locked']])->set_locked(true, false, false);
        $grade = fn(string $who): float => (float)$DB->get_field(
            'grade_grades',
            'finalgrade',
            ['itemid' => $item->id, 'userid' => $users[$who]],
            MUST_EXIST
        );
        $this->assertSame([90.0, 77.0, 90.0, 0.0], array_map($grade, array_keys($users)));

        $data = self::form_data_for_update($vrroom, $cm);
        $data->grademethod = grader::GRADE_LAST;
        instance_manager::update_instance($data);
        $this->assertSame([40.0, 77.0, 90.0, 0.0], array_map($grade, array_keys($users)));

        $data = self::form_data_for_update($DB->get_record('vrroom', ['id' => $vrroom->id], '*', MUST_EXIST), $cm);
        $data->failgrade = mechanics::FAILGRADE_EARNED;
        instance_manager::update_instance($data);
        $this->assertSame([40.0, 77.0, 90.0, 60.0], array_map($grade, array_keys($users)));
    }
}
