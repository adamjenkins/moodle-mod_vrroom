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

namespace mod_vrroom\local\editor;

use mod_vrroom\local\scene\environment_registry;
use mod_vrroom\local\scene\scene_validator;

/**
 * A room from a pack (the built-in rooms among them) that grew after an activity was made: the room's own current
 * walkable area and floors count, not the copy the activity stored when it was made.
 *
 * The showcase airport (made when the airport's area ended at z 12) refused a start point on the forecourt the
 * airport has since gained: "outside the area students can walk in".
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(editor_manager::class)]
final class editor_stale_bounds_test extends \advanced_testcase {
    /**
     * An activity whose first room is a built-in room, stored with an older (smaller) walkable area.
     *
     * @param string $room built-in room id
     * @param array $stalebounds the bounds the activity stored when it was made
     * @return \stdClass cm, context, vrroomid
     */
    private function activity_with_stale_room(string $room, array $stalebounds): \stdClass {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        $generator = $this->getDataGenerator();
        $course = $generator->create_course(['summary' => '']);
        $module = $generator->create_module('vrroom', ['course' => $course->id, 'stationtitles' => 'Vase|Portrait']);
        [, $cm] = get_course_and_cm_from_cmid($module->cmid, 'vrroom');
        $def = environment_registry::get('vrroom/' . $room);
        $this->assertNotNull($def, "The built-in room {$room} is there.");
        $row = $DB->get_record('vrroom_scenes', ['vrroomid' => $module->id], '*', IGNORE_MULTIPLE);
        $scene = json_decode($row->scenejson, true);
        $scene['environment'] = $def['environment'];
        $scene['environment']['bounds'] = $stalebounds;
        $scene['spawn'][0]['position'] = $def['spawn']['position'];
        // The stations stand at the room's start, on its ground floor, so nothing but the new spot is in question.
        foreach ($scene['zones'] as &$zone) {
            $zone['center'] = [$def['spawn']['position'][0], 0, $def['spawn']['position'][2]];
        }
        unset($zone);
        $DB->set_field('vrroom_scenes', 'scenejson', json_encode($scene), ['id' => $row->id]);
        return (object)['cm' => $cm, 'context' => \context_module::instance($cm->id), 'vrroomid' => (int)$module->id];
    }

    /**
     * The editor document, decoded to arrays.
     *
     * @param \stdClass $fx fixture
     * @return array
     */
    private function load_document(\stdClass $fx): array {
        global $DB;
        $vrroom = $DB->get_record('vrroom', ['id' => $fx->vrroomid], '*', MUST_EXIST);
        $loaded = editor_manager::load($fx->cm, $fx->context, $vrroom);
        return json_decode($loaded['documentjson'], true, 512, JSON_THROW_ON_ERROR);
    }

    /**
     * Save a document as the editor sends it.
     *
     * @param \stdClass $fx fixture
     * @param array $document document
     * @return array save() result
     */
    private function save_document(\stdClass $fx, array $document): array {
        global $DB;
        $vrroom = $DB->get_record('vrroom', ['id' => $fx->vrroomid], '*', MUST_EXIST);
        $payload = [
            'schema' => $document['schema'],
            'revision' => $document['revision'],
            'scenes' => $document['scenes'],
            'graph' => $document['graph'],
            'bindings' => $document['bindings'],
        ];
        return editor_manager::save($fx->cm, $fx->context, $vrroom, json_encode($payload, JSON_THROW_ON_ERROR));
    }

    /**
     * An old airport activity (its stored area ends at z 12) takes a start point on the forecourt (z 14.6), and is
     * stored with the room's current area afterwards.
     */
    public function test_old_airport_takes_the_forecourt(): void {
        global $DB;
        $fx = $this->activity_with_stale_room('airport', ['min' => [-15, 0, -10], 'max' => [15, 3.8, 12]]);
        $current = environment_registry::get('vrroom/airport')['bounds'];
        $this->assertGreaterThan(14.6, $current['max'][2]);

        $document = $this->load_document($fx);
        $spawn = $document['scenes'][0]['spawn'][0];
        $spawn['id'] = 'forecourt';
        $spawn['name'] = 'forecourt';
        $spawn['position'] = [0, 0, 14.6];
        $document['scenes'][0]['spawn'][] = $spawn;
        $this->save_document($fx, $document);

        $row = $DB->get_record('vrroom_scenes', ['vrroomid' => $fx->vrroomid], '*', IGNORE_MULTIPLE);
        $stored = json_decode($row->scenejson, true);
        $this->assertSame([0, 0, 14.6], $stored['spawn'][1]['position']);
        $this->assertEquals($current, $stored['environment']['bounds']);
        $this->assertEquals(
            ['min' => array_map('floatval', $current['min']), 'max' => array_map('floatval', $current['max'])],
            scene_validator::walkable_bounds(['type' => 'pack', 'pack' => 'vrroom', 'room' => 'airport',
                'bounds' => ['min' => [-15, 0, -10], 'max' => [15, 3.8, 12]]])
        );
    }

    /**
     * An old Space activity takes a station on the walk floor (y -1.6) that the room has had since it became walkable.
     */
    public function test_old_space_takes_a_station_on_the_floor(): void {
        $fx = $this->activity_with_stale_room('space', ['min' => [-19, -19, -19], 'max' => [19, 19, 19]]);
        $document = $this->load_document($fx);
        $document['scenes'][0]['spawn'][0]['position'] = [0, -1.6, 18];
        // Every station on the walk floor at y -1.6 (the room's one level), at the March equinox station.
        foreach ($document['scenes'][0]['zones'] as $i => $zone) {
            $document['scenes'][0]['zones'][$i]['center'] = [-17, -1.6, 2 * $i];
            $document['scenes'][0]['zones'][$i]['size'] = [2, 2, 2];
        }
        $this->assertNotEmpty($document['scenes'][0]['zones']);
        $this->save_document($fx, $document);
        $this->assertSame([0, -1.6, 18], $this->load_document($fx)['scenes'][0]['spawn'][0]['position']);
    }
}
