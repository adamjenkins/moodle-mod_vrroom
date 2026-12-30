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

namespace mod_vrroom\local\packages;

use mod_vrroom\local\instance_manager;
use mod_vrroom\local\scene\environment_registry;

/**
 * Worlds as stories (dev-docs mavr/moodle-mod_vrroom DESIGN-story-library.md): a world carries its meters, follows every
 * renamed id into house rules, people's dialogue starts and the conditions and triggers that name them, keeps the
 * course activities its conditions wait on with a notice, carries the activity's settings, summary and picture, and
 * may name the plugin's built-in rooms instead of carrying them.
 *
 * The rooms are the built-in café exported by room_exporter twice (rooms/cafe/ and rooms/annex/), as in world_test.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(world_reader::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(world_importer::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(world_exporter::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(\mod_vrroom\local\scene\id_paths::class)]
final class world_story_test extends \advanced_testcase {
    /**
     * Where the café's visitors start, [x, y, z].
     *
     * @return float[]
     */
    private static function start(): array {
        $def = environment_registry::get('vrroom/cafe-bar');
        return array_map('floatval', array_values($def['spawn']['position']));
    }

    /**
     * The annex's scene: a crate to carry, a zone, its own start point, a guard with a conversation that starts by
     * condition, and a house rule naming all of them.
     *
     * @return array
     */
    private static function annex_scene(): array {
        $def = environment_registry::get('vrroom/cafe-bar');
        $at = self::start();
        return [
            'schema' => 'vrroom-scene/1',
            'id' => 'annex-scene',
            'name' => 'Annex',
            'environment' => $def['environment'],
            'spawn' => [['id' => 'annex-door', 'position' => $at, 'yaw' => 0]],
            'zones' => [['id' => 'counter', 'center' => $at, 'size' => [2, 2, 2]]],
            'props' => [
                ['id' => 'crate', 'shape' => 'box', 'position' => $at, 'size' => [0.4, 0.4, 0.4],
                    'physics' => ['body' => 'dynamic', 'mass' => 2.5]],
            ],
            'interactables' => [],
            'characters' => [[
                'id' => 'guard',
                'name' => 'Guard',
                'place' => ['position' => $at, 'yaw' => 0],
                'dialogue' => [
                    'start' => [
                        ['when' => ['all' => [['object' => 'crate'], ['not' => ['objective' => 'visit-counter']]]],
                            'line' => 'again'],
                        ['line' => 'hello'],
                    ],
                    'lines' => [
                        'hello' => ['text' => 'Hello.', 'replies' => [['text' => 'Bye.', 'end' => 'Done']]],
                        'again' => ['text' => 'You again.'],
                    ],
                ],
            ]],
            'houserules' => [[
                'id' => 'hr-counter',
                'name' => 'Not behind the counter',
                'zone' => 'counter',
                'until' => [['ending' => 'guard-Done'], ['object' => 'crate'], ['objective' => 'visit-counter']],
                'from' => [['not' => ['any' => [['ending' => 'guard-Done']]]]],
                'enforcers' => ['guard'],
                'roles' => [],
                'strikes' => 3,
                'warnings' => [],
                'reset' => ['show' => 'fade', 'landing' => 'annex-door', 'line' => ''],
            ]],
        ];
    }

    /**
     * The task graph: visit the counter, carry the crate into it, the guard speaks; with meters, a fire fed by carrying
     * the crate (a task to build it, the guard speaking when it is).
     *
     * @param bool $meters Whether it has the fire meter.
     * @return array
     */
    private static function graph(bool $meters): array {
        $graph = [
            'schema' => 'vrroom-graph/1',
            'hidden' => [],
            'objectives' => [
                ['id' => 'visit-counter', 'type' => 'visit_zone', 'title' => 'Visit the counter', 'zone' => 'counter',
                    'required' => true],
            ],
            'rules' => [
                ['id' => 'r-carry', 'on' => ['on' => 'carried_into', 'object' => 'crate', 'zone' => 'counter'],
                    'actions' => [['do' => 'remove_object', 'object' => 'carried']]],
                ['id' => 'r-say', 'on' => ['on' => 'objective_completed', 'objective' => 'visit-counter'],
                    'actions' => [['do' => 'say', 'character' => 'guard', 'text' => 'Not behind the counter.']]],
            ],
        ];
        if ($meters) {
            $graph['meters'] = [['id' => 'fire', 'name' => 'The fire', 'start' => 50, 'min' => 0, 'max' => 100,
                'thresholds' => [['id' => 'full', 'at' => 100, 'direction' => 'up']]]];
            $graph['objectives'][] = ['id' => 'warm', 'type' => 'meter_reached', 'title' => 'Build the fire',
                'meter' => 'fire', 'threshold' => 'full'];
            $graph['rules'][0]['actions'][] = ['do' => 'meter_add', 'meter' => 'fire', 'amount' => 25];
            $graph['rules'][] = ['id' => 'r-full', 'on' => ['on' => 'meter', 'meter' => 'fire', 'threshold' => 'full'],
                'actions' => [['do' => 'say', 'character' => 'guard', 'text' => 'Warm at last.']]];
        }
        return $graph;
    }

    /**
     * A world of two rooms (the café and its annex), linked both ways.
     *
     * @param callable|null $annex Gets the annex's scene and returns it changed.
     * @param callable|null $change Gets the open \ZipArchive (the world written) before it is closed again.
     * @param bool $meters Whether its task graph has the fire meter.
     * @return string The .vrpack file.
     */
    private function world(?callable $annex = null, ?callable $change = null, bool $meters = false): string {
        $out = make_request_directory() . '/world.vrpack';
        $zip = new \ZipArchive();
        $this->assertTrue($zip->open($out, \ZipArchive::CREATE | \ZipArchive::OVERWRITE));
        $this->assertTrue(room_exporter::add_room($zip, 'rooms/cafe/', 'vrroom', 'cafe-bar'));
        $this->assertTrue(room_exporter::add_room($zip, 'rooms/annex/', 'vrroom', 'cafe-bar'));
        $zip->addFromString('package.json', json_encode(['schema' => package_reader::SCHEMA, 'kind' => 'world',
            'id' => 'annex-story', 'version' => '1.0.0', 'title' => 'The annex']));
        $at = self::start();
        $zip->addFromString('world.json', json_encode([
            'start' => 'cafe',
            'rooms' => [['id' => 'cafe', 'title' => 'Café'], ['id' => 'annex', 'title' => 'Annex']],
            'links' => [
                ['from' => 'cafe', 'at' => $at, 'to' => 'annex', 'arrive' => 'annex-door', 'label' => 'To the annex'],
                ['from' => 'annex', 'at' => $at, 'to' => 'cafe', 'arrive' => 'start', 'label' => 'Back to the café'],
            ],
        ]));
        $scene = self::annex_scene();
        $zip->addFromString('scenes/annex.json', json_encode($annex ? $annex($scene) : $scene));
        $zip->addFromString('graph.json', json_encode(self::graph($meters)));
        $zip->close();
        if ($change) {
            $this->assertTrue($zip->open($out));
            $change($zip);
            $zip->close();
        }
        return $out;
    }

    /**
     * An empty-room activity in a new course.
     *
     * @return array [vrroom row, context]
     */
    private function activity(): array {
        global $DB;
        $course = $this->getDataGenerator()->create_course(['summary' => '']);
        $module = $this->getDataGenerator()->create_module('vrroom', ['course' => $course->id, 'template' => 'blank']);
        $vrroom = $DB->get_record('vrroom', ['id' => $module->id], '*', MUST_EXIST);
        return [$vrroom, \context_module::instance($module->cmid)];
    }

    /**
     * The scene of an activity with a given name, the last of them.
     *
     * @param int $vrroomid The activity.
     * @param string $name The scene's name.
     * @return array
     */
    private static function scene_named(int $vrroomid, string $name): array {
        $found = array_values(array_filter(instance_manager::get_scenes($vrroomid), fn($scene) => $scene['name'] === $name));
        return end($found);
    }

    /**
     * Defect 1: a world's meters are carried (the import was refused: "unknown meter"); added to an activity that has a
     * meter of that id, the world's is renamed and its task, trigger and action follow it.
     */
    public function test_meters_carried_and_renamed(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        [$vrroom, $context] = $this->activity();
        $result = world_importer::import($this->world(null, null, true), $vrroom, $context, 2, true);
        $this->assertTrue($result['ok'], json_encode($result['errors']));
        $graph = instance_manager::get_graph((int)$vrroom->id);
        $this->assertSame(['fire'], array_column($graph['meters'] ?? [], 'id'));

        $result = world_importer::import($this->world(null, null, true), $vrroom, $context, 2, false);
        $this->assertTrue($result['ok'], json_encode($result['errors']));
        $graph = instance_manager::get_graph((int)$vrroom->id);
        $this->assertSame(['fire', 'fire-2'], array_column($graph['meters'], 'id'));
        $objectives = array_column($graph['objectives'], null, 'id');
        $this->assertSame('fire-2', $objectives['warm-2']['meter']);
        $rules = array_column($graph['rules'], null, 'id');
        $this->assertSame('fire-2', $rules['r-carry-2']['actions'][1]['meter']);
        $this->assertSame('fire-2', $rules['r-full-2']['on']['meter']);
        $this->assertSame('fire', $rules['r-full']['on']['meter']);
    }

    /**
     * Defect 2: added a second time, the annex's zone, start point, crate and guard are renamed, and everything naming
     * them follows: the house rule's zone, enforcers, landing and conditions (an ending of the guard, the crate, the
     * renamed task), the guard's conversation starts, the carry trigger, the say action.
     */
    public function test_renamed_ids_followed_everywhere(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        [$vrroom, $context] = $this->activity();
        $this->assertTrue(world_importer::import($this->world(), $vrroom, $context, 2, true)['ok']);
        $result = world_importer::import($this->world(), $vrroom, $context, 2, false);
        $this->assertTrue($result['ok'], json_encode($result['errors']));

        $annex = self::scene_named((int)$vrroom->id, 'Annex');
        $this->assertSame('counter-2', $annex['zones'][0]['id']);
        $this->assertSame('guard-2', $annex['characters'][0]['id']);
        $rule = $annex['houserules'][0];
        $this->assertSame('counter-2', $rule['zone']);
        $this->assertSame(['guard-2'], $rule['enforcers']);
        $this->assertSame('annex-door-2', $rule['reset']['landing']);
        $this->assertSame(
            [['ending' => 'guard-2-Done'], ['object' => 'crate-2'], ['objective' => 'visit-counter-2']],
            $rule['until']
        );
        $this->assertSame('guard-2-Done', $rule['from'][0]['not']['any'][0]['ending']);
        $when = $annex['characters'][0]['dialogue']['start'][0]['when'];
        $this->assertSame(['all' => [['object' => 'crate-2'], ['not' => ['objective' => 'visit-counter-2']]]], $when);

        $rules = array_column(instance_manager::get_graph((int)$vrroom->id)['rules'], null, 'id');
        $this->assertSame(['on' => 'carried_into', 'object' => 'crate-2', 'zone' => 'counter-2'], $rules['r-carry-2']['on']);
        $this->assertSame('carried', $rules['r-carry-2']['actions'][0]['object']);
        $this->assertSame('visit-counter-2', $rules['r-say-2']['on']['objective']);
        $this->assertSame('guard-2', $rules['r-say-2']['actions'][0]['character']);
        // The first world's own are as they were.
        $this->assertSame(['on' => 'carried_into', 'object' => 'crate', 'zone' => 'counter'], $rules['r-carry']['on']);
    }

    /**
     * Added a second time, a gesture, its zone, what it is made towards, what lies on a thing and a shadow play keep what they
     * name, by their new ids.
     */
    public function test_gestures_and_what_lies_on_a_thing_follow_the_renamed_ids(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        [$vrroom, $context] = $this->activity();
        $annex = function (array $scene): array {
            $thing = ['kind' => 'grabbable', 'shape' => 'box', 'position' => self::start()];
            $scene['interactables'][] = ['id' => 'tray', 'physics' => ['mass' => 1],
                'held' => ['level' => ['tilted' => 20]]] + $thing;
            $scene['interactables'][] = ['id' => 'crab', 'with' => 'tray'] + $thing;
            $scene['zones'][] = ['id' => 'mirror', 'name' => 'Mirror', 'center' => self::start(), 'size' => [2, 2, 2]];
            $scene['gestures'] = [['id' => 'duck', 'is' => 'ducked', 'name' => 'Get down', 'zone' => 'mirror'],
                ['id' => 'to', 'is' => 'toward', 'at' => 'crab', 'name' => 'Point at the crab']];
            $scene['shadow'] = ['id' => 'beam', 'lamp' => [0, 1, 3], 'sheet' => ['position' => [0, 1, 0], 'size' => [2, 2]],
                'hands' => ['two' => 'Both hands'], 'things' => [['object' => 'tray', 'near' => 'Near the lamp']]];
            return $scene;
        };
        $change = function (\ZipArchive $zip): void {
            $graph = self::graph(false);
            foreach (['duck-over', 'tray-tilted', 'beam-tray-near', 'beam-hands-two'] as $id) {
                $graph['rules'][] = ['id' => "r-{$id}", 'on' => ['on' => 'event', 'verb' => 'interacted', 'type' => 'object',
                    'id' => $id], 'once' => false, 'actions' => [['do' => 'hide', 'target' => 'crate']]];
            }
            $zip->addFromString('graph.json', json_encode($graph));
        };
        foreach ([true, false] as $replace) {
            $result = world_importer::import($this->world($annex, $change), $vrroom, $context, 2, $replace);
            $this->assertTrue($result['ok'], json_encode($result['errors']));
        }
        $scene = self::scene_named((int)$vrroom->id, 'Annex');
        $things = array_column($scene['interactables'], null, 'id');
        $this->assertSame('tray-2', $things['crab-2']['with']);
        $this->assertSame(['duck-2', 'mirror-2'], [$scene['gestures'][0]['id'], $scene['gestures'][0]['zone']]);
        $rules = array_column(instance_manager::get_graph((int)$vrroom->id)['rules'], null, 'id');
        $this->assertSame('duck-2-over', $rules['r-duck-over-2']['on']['id']);
        $this->assertSame('tray-2-tilted', $rules['r-tray-tilted-2']['on']['id']);
        $this->assertSame('crab-2', $scene['gestures'][1]['at']);
        $this->assertSame(['beam-2', 'tray-2'], [$scene['shadow']['id'], $scene['shadow']['things'][0]['object']]);
        $this->assertSame('beam-2-tray-2-near', $rules['r-beam-tray-near-2']['on']['id']);
        $this->assertSame('beam-2-hands-two', $rules['r-beam-hands-two-2']['on']['id']);
    }

    /**
     * Added a second time, a random order is another one: its cards keep the renamed tasks and things, and the triggers,
     * conditions and references ask for it by its new id.
     */
    public function test_a_random_order_follows_the_renamed_ids(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        [$vrroom, $context] = $this->activity();
        $annex = function (array $scene): array {
            $scene['characters'][0]['dialogue']['start'][0]['when'] = ['shuffle' => 'race', 'is' => 'over'];
            return $scene;
        };
        $change = function (\ZipArchive $zip): void {
            $graph = self::graph(false);
            $graph['shuffles'] = [['id' => 'race', 'cards' => [['id' => 'one', 'task' => $graph['objectives'][0]['id'],
                'shows' => ['crate'], 'things' => ['goes' => 'annex-door', 'wait' => 2], 'words' => ['clue' => 'crate']]]]];
            $graph['rules'][] = ['id' => 'r-card', 'on' => ['on' => 'card_done', 'shuffle' => 'race'],
                'when' => ['shuffle' => 'race', 'card' => 'one', 'is' => 'here'],
                'actions' => [['do' => 'say', 'text' => '{card:race.here.clue}']]];
            $zip->addFromString('graph.json', json_encode($graph));
        };
        foreach ([true, false] as $replace) {
            $result = world_importer::import($this->world($annex, $change), $vrroom, $context, 2, $replace);
            $this->assertTrue($result['ok'], json_encode($result['errors']));
        }
        $graph = instance_manager::get_graph((int)$vrroom->id);
        [$first, $second] = $graph['shuffles'];
        $this->assertSame(['race', 'race-2'], [$first['id'], $second['id']]);
        $this->assertSame([$first['cards'][0]['task'] . '-2', ['crate-2'], ['goes' => 'annex-door-2', 'wait' => 2],
            ['clue' => 'crate']], [$second['cards'][0]['task'], $second['cards'][0]['shows'], $second['cards'][0]['things'],
            $second['cards'][0]['words']]);
        $rule = array_column($graph['rules'], null, 'id')['r-card-2'];
        $this->assertSame(['race-2', 'race-2', '{card:race-2.here.clue}'], [$rule['on']['shuffle'], $rule['when']['shuffle'],
            $rule['actions'][0]['text']]);
        $scene = self::scene_named((int)$vrroom->id, 'Annex');
        $this->assertSame('race-2', $scene['characters'][0]['dialogue']['start'][0]['when']['shuffle']);
    }

    /**
     * Added a second time, a thing with a handle is renamed, short enough for what is done with it; what changes with it, the
     * conditions and the rules that name a stop follow.
     */
    public function test_a_handle_follows_the_renamed_ids(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        [$vrroom, $context] = $this->activity();
        $long = str_repeat('x', 56);
        $annex = function (array $scene) use ($long): array {
            $thing = ['kind' => 'grabbable', 'shape' => 'box', 'position' => self::start()];
            $scene['interactables'][] = ['id' => 'lever', 'handle' => ['kind' => 'turn', 'axis' => 'x', 'from' => 0, 'to' => 70,
                'stops' => [['id' => 'down', 'name' => 'Pull the lever down', 'at' => 70]],
                'moves' => [['object' => 'crate', 'from' => 1, 'to' => 2]]]] + $thing;
            $scene['interactables'][] = ['id' => $long, 'handle' => ['kind' => 'turn', 'axis' => 'z', 'round' => true,
                'name' => 'Turn the pipe']] + $thing;
            $scene['houserules'][0]['until'][] = ['object' => 'lever-at-down'];
            return $scene;
        };
        $change = function (\ZipArchive $zip): void {
            $graph = self::graph(false);
            $graph['rules'][] = ['id' => 'r-pull', 'on' => ['on' => 'event', 'verb' => 'interacted', 'type' => 'object',
                'id' => 'lever-at-down'], 'once' => false, 'actions' => [['do' => 'hide', 'target' => 'crate']]];
            $zip->addFromString('graph.json', json_encode($graph));
        };
        foreach ([true, false] as $replace) {
            $result = world_importer::import($this->world($annex, $change), $vrroom, $context, 2, $replace);
            $this->assertTrue($result['ok'], json_encode($result['errors']));
        }
        $scene = self::scene_named((int)$vrroom->id, 'Annex');
        $things = array_column($scene['interactables'], null, 'id');
        $this->assertSame('crate-2', $things['lever-2']['handle']['moves'][0]['object']);
        $this->assertContains(['object' => 'lever-2-at-down'], $scene['houserules'][0]['until']);
        $rules = array_column(instance_manager::get_graph((int)$vrroom->id)['rules'], null, 'id');
        $this->assertSame('lever-at-down', $rules['r-pull']['on']['id']);
        $this->assertSame('lever-2-at-down', $rules['r-pull-2']['on']['id']);
        foreach (\mod_vrroom\local\scene\room_actions::event_ids($scene) as $id) {
            $this->assertLessThanOrEqual(64, strlen($id));
        }
    }

    /**
     * A rule's condition names the world's own tasks, things, people's endings and items: added a second time, it names the
     * renamed ones, or the rule would wait for what the first copy of the world does. The moments of the clock stay.
     */
    public function test_a_rules_condition_follows_the_renamed_ids(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        [$vrroom, $context] = $this->activity();
        $graph = self::graph(false);
        $graph['rules'][0]['when'] = ['all' => [['object' => 'crate'], ['not' => ['objective' => 'visit-counter']],
            ['any' => [['ending' => 'guard-Done']]]]];
        $change = fn(\ZipArchive $zip) => $zip->addFromString('graph.json', json_encode($graph));
        $this->assertTrue(world_importer::import($this->world(null, $change), $vrroom, $context, 2, true)['ok']);
        $result = world_importer::import($this->world(null, $change), $vrroom, $context, 2, false);
        $this->assertTrue($result['ok'], json_encode($result['errors']));
        $rules = array_column(instance_manager::get_graph((int)$vrroom->id)['rules'], null, 'id');
        $this->assertSame($graph['rules'][0]['when'], $rules['r-carry']['when']);
        $this->assertSame(['all' => [['object' => 'crate-2'], ['not' => ['objective' => 'visit-counter-2']],
            ['any' => [['ending' => 'guard-2-Done']]]]], $rules['r-carry-2']['when']);
    }

    /**
     * Defect 2, the reader: two rooms with the same person's id are refused naming both (before, the tasks and rules
     * naming the person went to one of them without a word).
     */
    public function test_shared_character_id_refused(): void {
        $this->resetAfterTest();
        $zip = $this->world(null, function (\ZipArchive $zip): void {
            $cafe = self::annex_scene();
            $cafe['id'] = 'cafe-scene';
            $cafe['name'] = 'Café';
            $cafe['spawn'] = [['id' => 'cafe-door', 'position' => self::start(), 'yaw' => 0]];
            $cafe['zones'] = [];
            $cafe['props'] = [];
            unset($cafe['houserules']);
            $cafe['characters'][0]['dialogue']['start'] = 'hello';
            $zip->addFromString('scenes/cafe.json', json_encode($cafe));
        });
        $read = world_reader::read($zip, make_request_directory());
        $this->assertFalse($read['ok']);
        $messages = implode("\n", array_column($read['errors'], 'message'));
        $this->assertStringContainsString('uses the id "guard", which scenes/', $messages);
    }

    /**
     * Defect 4: a condition waiting on a course activity names another course's: kept as it is, and one notice lists
     * the activities to choose again.
     */
    public function test_activity_conditions_kept_with_a_notice(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        [$vrroom, $context] = $this->activity();
        $zip = $this->world(function (array $scene): array {
            $scene['houserules'][0]['until'][] = ['activity' => 987654];
            $scene['characters'][0]['dialogue']['start'][0]['when'] = ['any' => [['activity' => 987655]]];
            return $scene;
        });
        $result = world_importer::import($zip, $vrroom, $context, 2, true);
        $this->assertTrue($result['ok'], json_encode($result['errors']));
        $annex = self::scene_named((int)$vrroom->id, 'Annex');
        $this->assertContains(['activity' => 987654], $annex['houserules'][0]['until']);
        $notices = array_values(array_filter($result['warnings'], fn($w) => str_contains($w['message'], 'choose the activity '
            . 'again')));
        $this->assertCount(1, $notices);
        $this->assertStringContainsString('987654, 987655', $notices[0]['message']);
    }

    /**
     * An activity's settings, summary and picture travel: written by the exporter (settings.json, world.json's summary
     * from the description as plain text), read back checked, and made the new activity's only when asked for; grades
     * and the like are never written.
     */
    public function test_settings_summary_round_trip(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        [$first, $firstcontext] = $this->activity();
        $this->assertTrue(world_importer::import($this->world(), $first, $firstcontext, 2, true)['ok']);
        $DB->update_record('vrroom', (object)['id' => $first->id, 'intro' => '<p>Carry the crate &amp; build the fire.</p>',
            'introformat' => FORMAT_HTML, 'livemode' => 1, 'liverooms' => 3, 'livedance' => 0, 'startmood' => 'dusk',
            'daycycle' => 10, 'weather' => 'rain', 'timepressure' => 50, 'failgrade' => 1, 'failretry' => 0,
            'completionobjectives' => 1, 'characterai' => 0, 'characterhint' => 0,
            'grade' => 42]);
        $out = make_request_directory() . '/story.vrpack';
        $export = world_exporter::export((int)$first->id, $out);
        $this->assertTrue($export['ok'], $export['message']);

        $zip = new \ZipArchive();
        $this->assertTrue($zip->open($out));
        $settings = json_decode($zip->getFromName('settings.json'), true);
        $world = json_decode($zip->getFromName('world.json'), true);
        $preview = $world['preview'] ?? null;
        $this->assertTrue($preview === null || $zip->locateName($preview) !== false);
        $zip->close();
        $this->assertSame('Carry the crate & build the fire.', $world['summary']);
        $this->assertSame(world_reader::SETTINGS, array_keys($settings));
        $this->assertArrayNotHasKey('grade', $settings);
        $this->assertSame(3, $settings['liverooms']);
        $this->assertSame('dusk', $settings['startmood']);
        $this->assertSame('rain', $settings['weather']);

        $read = world_reader::read($out, make_request_directory());
        $this->assertTrue($read['ok'], json_encode($read['errors']));
        $this->assertSame(50, $read['settings']['timepressure']);

        // Without asking, the new activity keeps its own settings; asked for, it takes the world's (but not its grade).
        [$second, $secondcontext] = $this->activity();
        $this->assertTrue(world_importer::import($out, $second, $secondcontext, 2, true)['ok']);
        $this->assertSame(100, (int)$DB->get_field('vrroom', 'timepressure', ['id' => $second->id]));
        $result = world_importer::import($out, $second, $secondcontext, 2, true, licences::FROM_PACKAGE, true);
        $this->assertTrue($result['ok'], json_encode($result['errors']));
        $row = $DB->get_record('vrroom', ['id' => $second->id], '*', MUST_EXIST);
        $this->assertSame(50, (int)$row->timepressure);
        $this->assertSame(1, (int)$row->livemode);
        $this->assertSame(3, (int)$row->liverooms);
        $this->assertSame(0, (int)$row->livedance);
        $this->assertSame('dusk', $row->startmood);
        $this->assertSame('rain', $row->weather);
        $this->assertSame(10, (int)$row->daycycle);
        $this->assertSame(1, (int)$row->completionobjectives);
        $this->assertSame([0, 0], [(int)$row->characterai, (int)$row->characterhint]);
        $this->assertSame('<p>Carry the crate &amp; build the fire.</p>', $row->intro);
        $this->assertSame((int)$second->grade, (int)$row->grade);
        // Never in add mode.
        [$third, $thirdcontext] = $this->activity();
        $this->assertTrue(world_importer::import($out, $third, $thirdcontext, 2, false, licences::FROM_PACKAGE, true)['ok']);
        $this->assertSame(100, (int)$DB->get_field('vrroom', 'timepressure', ['id' => $third->id]));
    }

    /**
     * settings.json is checked as the activity form allows its settings; an unknown key, mood or weather is left out
     * with a notice.
     * world.json's summary and preview are checked too.
     */
    public function test_settings_summary_preview_checked(): void {
        $this->resetAfterTest();
        $read = world_reader::read($this->world(null, function (\ZipArchive $zip): void {
            $zip->addFromString('settings.json', json_encode(['timepressure' => 70, 'futurething' => 1, 'daycycle' => 10]));
        }), make_request_directory());
        $this->assertFalse($read['ok']);
        $this->assertSame([['file' => 'settings.json', 'key' => 'timepressure',
            'message' => 'is not a value the activity\'s settings allow']], $read['errors']);
        $this->assertContains(['file' => 'settings.json', 'key' => 'futurething', 'message' => 'is not a setting this site '
            . 'knows: left out'], $read['warnings']);

        // A mood or weather from a newer site is left out with a notice, and the rest of the world comes in; a value
        // of the wrong type still refuses it.
        $read = world_reader::read($this->world(null, function (\ZipArchive $zip): void {
            $zip->addFromString('settings.json', json_encode(['startmood' => 'fog', 'weather' => 'hail', 'daycycle' => 10]));
        }), make_request_directory());
        $this->assertTrue($read['ok'], json_encode($read['errors']));
        $this->assertSame(['daycycle' => 10], $read['settings']);
        foreach (['startmood', 'weather'] as $key) {
            $this->assertContains(['file' => 'settings.json', 'key' => $key, 'message' => 'is not one this site has: '
                . 'left out'], $read['warnings']);
        }
        $read = world_reader::read($this->world(null, function (\ZipArchive $zip): void {
            $zip->addFromString('settings.json', json_encode(['weather' => 5]));
        }), make_request_directory());
        $this->assertFalse($read['ok']);
        $this->assertSame(['weather'], array_column($read['errors'], 'key'));

        $world = function (array $extra): string {
            return $this->world(null, function (\ZipArchive $zip) use ($extra): void {
                $data = json_decode($zip->getFromName('world.json'), true);
                $zip->addFromString('world.json', json_encode($extra + $data));
            });
        };
        $read = world_reader::read(
            $world(['summary' => str_repeat('a', 1001), 'preview' => 'rooms/cafe/nothing.png']),
            make_request_directory()
        );
        $this->assertEqualsCanonicalizing(['summary', 'preview'], array_column($read['errors'], 'key'));
        $read = world_reader::read($world(['summary' => 'A café and its annex.']), make_request_directory());
        $this->assertTrue($read['ok'], json_encode($read['errors']));
        $this->assertSame('A café and its annex.', $read['world']['summary']);
    }

    /**
     * Built-in rooms by reference: with the option, a scene in a built-in room is written with no room folder, and the
     * world imported elsewhere stands in the installed room; without it, the room is carried as before.
     */
    public function test_builtin_room_by_reference(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        [$first] = $this->activity();
        $def = environment_registry::get('vrroom/cafe-bar');
        $row = $DB->get_record('vrroom_scenes', ['vrroomid' => $first->id], '*', MUST_EXIST);
        $scene = json_decode($row->scenejson, true);
        $scene['environment'] = $def['environment'];
        $scene['spawn'][0]['position'] = self::start();
        $DB->set_field('vrroom_scenes', 'scenejson', json_encode($scene), ['id' => $row->id]);

        $names = function (string $file): array {
            $zip = new \ZipArchive();
            $this->assertTrue($zip->open($file));
            $list = [];
            for ($i = 0; $i < $zip->numFiles; $i++) {
                $list[] = (string)$zip->getNameIndex($i);
            }
            $zip->close();
            return $list;
        };
        $carried = make_request_directory() . '/carried.vrpack';
        $this->assertTrue(world_exporter::export((int)$first->id, $carried)['ok']);
        $this->assertNotEmpty(array_filter($names($carried), fn($name) => str_starts_with($name, 'rooms/')));

        $byref = make_request_directory() . '/byref.vrpack';
        $this->assertTrue(world_exporter::export((int)$first->id, $byref, '1.0.0', true)['ok']);
        $this->assertSame([], array_values(array_filter($names($byref), fn($name) => str_starts_with($name, 'rooms/'))));

        [$second, $secondcontext] = $this->activity();
        $result = world_importer::import($byref, $second, $secondcontext, 2, true);
        $this->assertTrue($result['ok'], json_encode($result['errors']));
        $this->assertSame([], $result['packages']);
        $scenes = instance_manager::get_scenes((int)$second->id);
        $this->assertCount(1, $scenes);
        $this->assertSame('vrroom', $scenes[0]['environment']['pack']);
        $this->assertSame('cafe-bar', $scenes[0]['environment']['room']);
    }

    /**
     * Security (preflight 2026-12-15): a story's description in Markdown is shown as the activity's own, and Moodle shows
     * activity descriptions unclean (format_module_intro(): noclean). Cleaning the Markdown source left a Markdown
     * javascript: link alone; what is kept must have no script link once shown.
     */
    public function test_markdown_description_cannot_carry_a_script_link(): void {
        $this->resetAfterTest();
        $read = world_reader::read($this->world(null, function (\ZipArchive $zip): void {
            $zip->addFromString('settings.json', json_encode([
                'intro' => "Start [here](javascript:alert(document.cookie)) and *enjoy*.",
                'introformat' => (int)FORMAT_MARKDOWN,
            ]));
        }), make_request_directory());
        $this->assertTrue($read['ok'], json_encode($read['errors']));
        $settings = $read['settings'];
        $shown = format_text($settings['intro'], (int)($settings['introformat'] ?? FORMAT_HTML), ['noclean' => true]);
        $this->assertStringNotContainsStringIgnoringCase('javascript:', $shown);
        $this->assertStringContainsString('<em>enjoy</em>', $shown);
    }

    /**
     * A description that does not say its format is HTML, as it was cleaned, whatever the activity it is put into had.
     */
    public function test_description_without_a_format_is_html(): void {
        $this->resetAfterTest();
        $read = world_reader::read($this->world(null, function (\ZipArchive $zip): void {
            $zip->addFromString('settings.json', json_encode(['intro' => 'Start [here](javascript:alert(1)).']));
        }), make_request_directory());
        $this->assertTrue($read['ok'], json_encode($read['errors']));
        $this->assertSame((int)FORMAT_HTML, $read['settings']['introformat'] ?? null);
    }

    /**
     * A person whose figure the world's room does not have is warned of, not refused.
     */
    public function test_unknown_figure_is_warned_of(): void {
        $this->resetAfterTest();
        $n = 0;
        $read = world_reader::read($this->world(function (array $scene) use (&$n): array {
            $n = count($scene['characters'] ?? []);
            $scene['characters'][] = ['id' => 'c-fox', 'name' => 'Fox', 'look' => ['figure' => 'fox'],
                'place' => ['position' => [0, 0, 0]]];
            return $scene;
        }), make_request_directory());
        $this->assertTrue($read['ok'], json_encode($read['errors']));
        $this->assertContains("characters[{$n}].look.figure", array_column($read['warnings'], 'key'));
    }
}
