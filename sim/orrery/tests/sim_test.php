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

namespace vrroomsim_orrery;

use mod_vrroom\local\editor\editor_manager;
use mod_vrroom\local\graph\evaluator;
use mod_vrroom\local\launch\scene_formatter;
use mod_vrroom\local\packages\exhibit_view;
use mod_vrroom\local\scene\environment_registry;
use mod_vrroom\local\scene\scene_validator;
use mod_vrroom\local\sim\registry;

/**
 * Tests of the Sun, Earth and Moon module: what it declares, its exhibit, and the Space room carrying it (contract C1).
 *
 * @package    vrroomsim_orrery
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(sim::class)]
#[\PHPUnit\Framework\Attributes\CoversMethod(exhibit_view::class, 'describe_builtin')]
#[\PHPUnit\Framework\Attributes\CoversMethod(editor_manager::class, 'cross_check')]
final class sim_test extends \advanced_testcase {
    /**
     * The module is installed, found by its name, and declares the parameters the browser side reads, in its order; the
     * choices have titles and only the heat map is each person's own.
     */
    public function test_declared_and_found(): void {
        $this->assertContains('orrery', registry::names());
        $module = registry::get('orrery');
        $this->assertInstanceOf(sim::class, $module);
        $ids = ['day', 'view', 'moon', 'latitude', 'heat', 'longitude', 'follow', 'yearspin', 'pinlock', 'shadows', 'diagram',
            'seasons', 'axis'];
        $this->assertSame($ids, array_column($module->params(), 'id'));
        // The list as sim.js writes it, however it is wrapped.
        $js = preg_replace('/\[\s+/', '[', preg_replace('/,\s+/', ', ', file_get_contents(__DIR__ . '/../amd/src/sim.js')));
        $this->assertStringContainsString("export const PARAMS = ['" . implode("', '", $ids) . "'];", $js);
        $this->assertSame('ideal', $module->kind());
        $described = registry::describe(['module' => 'orrery', 'version' => 1, 'box' => null]);
        $this->assertTrue($described['available']);
        $params = array_column($described['params'], null, 'id');
        $this->assertSame(['Off', 'Now', 'Day average'], array_column($params['heat']['choices'], 'title'));
        $this->assertSame(['Year', 'Month', 'Day'], array_column($params['view']['choices'], 'title'));
        $this->assertEquals(1, $params['follow']['default'], 'a fresh orrery opens riding with the Earth');
        $spins = array_column($params['yearspin']['choices'], 'title');
        $this->assertSame(['True spin', 'Pin faces the Sun', 'Pin at midnight'], $spins);
        $this->assertArrayNotHasKey('choices', $params['latitude']);
        $this->assertSame(35.7, $params['latitude']['default']);
        $locals = array_keys(array_filter(array_column($described['params'], 'local', 'id')));
        $this->assertSame(['heat', 'follow', 'pinlock', 'diagram', 'seasons', 'axis'], $locals);
        // The panel shows the heat map first, then the view, the follow views and the Moon, the sliders last.
        $byorder = array_column($described['params'], 'order', 'id');
        asort($byorder);
        $panel = ['heat', 'view', 'yearspin', 'follow', 'pinlock', 'moon', 'shadows', 'day', 'latitude', 'longitude',
            'diagram', 'seasons', 'axis'];
        $this->assertSame($panel, array_keys($byorder));
        // Under the follow views, shown only while looking from the pin: lock the view to the sky (first) or the Earth.
        $this->assertSame(['Lock to the sky', 'Lock to the Earth'], array_column($params['pinlock']['choices'], 'title'));
        $this->assertEquals(0, $params['pinlock']['default']);
        $this->assertSame(['id' => 'follow', 'values' => [4.0]], $params['pinlock']['when']);
        $this->assertArrayNotHasKey('when', $params['follow']);
        $follow = ['Free flight', 'Ride with the Earth', 'Ride with the Moon', 'From the Sun', 'From the pin',
            'From the Earth, watch the Moon'];
        $this->assertSame($follow, array_column($params['follow']['choices'], 'title'));
        // The follow views in three headed rows: free flight, riding along, looking from.
        $this->assertSame([[0.0], [1.0, 2.0], [3.0, 4.0, 5.0]], array_column($params['follow']['rows'], 'values'));
        $this->assertSame('Look from', $params['follow']['rows'][2]['title']);
        $this->assertArrayNotHasKey('rows', $params['heat']);
        // The actions: "Now" in the play row, the next lunar and solar eclipses under the controls (sim.js act()).
        $actions = array_map(function ($a) {
            $a = array_diff_key($a, ['icon' => 1, 'tip' => 1]);
            ksort($a);
            return $a;
        }, $described['actions']);
        $expected = [
            ['id' => 'now', 'place' => 'time', 'title' => 'Now'],
            ['id' => 'nexteclipse', 'place' => 'sim', 'section' => 'time', 'title' => 'Next lunar eclipse'],
            ['id' => 'nextsolar', 'place' => 'sim', 'section' => 'time', 'title' => 'Next solar eclipse'],
        ];
        $this->assertSame($expected, $actions);
        $this->assertSame(['now', 'eclipse', 'solar'], array_column($described['actions'], 'icon'));
        $lunar = 'Go to the greatest moment of the next eclipse of the Moon';
        $this->assertStringStartsWith($lunar, $described['actions'][1]['tip']);
        // The panel's look (registry::looks()): each control in a section with an icon, a choice's buttons each with
        // its own, and a tooltip where the module has one.
        $sections = ['day' => 'time', 'view' => 'time', 'moon' => 'show', 'latitude' => 'place', 'heat' => 'show',
            'longitude' => 'place', 'follow' => 'view', 'yearspin' => 'view', 'pinlock' => 'view', 'shadows' => 'show',
            'diagram' => 'view', 'seasons' => 'show', 'axis' => 'show'];
        $this->assertSame($sections, array_column($described['params'], 'section', 'id'));
        $this->assertCount(13, array_filter(array_column($described['params'], 'icon', 'id')));
        // The annotations (owner, 2026-12-13): the diagram view, greyed out in a headset (the only screen-only choice),
        // season markers and the axis's length, each person's own and off or short to start with.
        $this->assertSame(['diagram'], array_keys(array_filter(array_column($described['params'], 'screenonly', 'id'))));
        $this->assertSame(['Perspective', 'Diagram'], array_column($params['diagram']['choices'], 'title'));
        $this->assertSame(['perspective', 'diagram'], array_column($params['diagram']['choices'], 'icon'));
        $this->assertSame(['Short', 'To the poles'], array_column($params['axis']['choices'], 'title'));
        $this->assertSame(['Hidden', 'Shown'], array_column($params['seasons']['choices'], 'title'));
        foreach (['diagram', 'seasons', 'axis'] as $id) {
            $this->assertEquals(0, $params[$id]['default']);
            $this->assertNotEmpty($params[$id]['tip']);
        }
        $this->assertStringContainsString('not in a headset', $params['diagram']['tip']);
        $this->assertSame(['fly', 'earth', 'moon', 'sun', 'pin', 'orbit'], array_column($params['follow']['choices'], 'icon'));
        $this->assertSame('Stand at the pin on the Earth and look at the sky.', $params['follow']['choices'][4]['tip']);
        $this->assertSame('Draw the shadows of the Earth and the Moon as cones during an eclipse.', $params['shadows']['tip']);
        $this->assertArrayNotHasKey('tip', $params['moon']);
        foreach ($described['params'] as $param) {
            $this->assertContains($param['icon'], registry::ICONS);
            $this->assertContains($param['section'], registry::SECTIONS);
        }
        $this->assertSame('Solar eclipse at the pin', array_column($described['outputs'], 'title', 'id')['solar']);
        // Shadow lines are shown unless the activity opens with them hidden.
        $this->assertSame(['Hidden', 'Shown'], array_column($params['shadows']['choices'], 'title'));
        $this->assertEquals(1, $params['shadows']['default']);
        $this->assertSame('Lunar eclipse', array_column($described['outputs'], 'title', 'id')['eclipse']);
        // The particles module (no choices) still describes as it did, with local false.
        $gas = registry::describe(['module' => 'particles', 'version' => 1, 'box' => null]);
        $this->assertFalse($gas['params'][0]['local']);
        $this->assertArrayNotHasKey('choices', $gas['params'][0]);
        // ... and declares no section, icon or tooltip, so its panel is as it was: one group with no heading.
        foreach ($gas['params'] as $param) {
            $this->assertEmpty(array_intersect_key($param, ['section' => 1, 'icon' => 1, 'tip' => 1]));
        }
    }

    /**
     * Its exhibit is described like a package's, with no model and every output as a readout; a module without its own
     * exhibit, or none at all, describes as nothing.
     */
    public function test_builtin_exhibit(): void {
        $ex = exhibit_view::describe_builtin('orrery');
        $this->assertSame('orrery', $ex['builtin']);
        $this->assertNull($ex['url']);
        $this->assertSame('The Sun, the Earth and the Moon', $ex['title']);
        $this->assertTrue($ex['sim']['available']);
        $outputs = ['date', 'time', 'seasonnorth', 'seasonsouth', 'distance', 'noonheight', 'daylight', 'insolation', 'sunnow',
            'moonage', 'eclipse', 'solar'];
        $this->assertSame($outputs, array_column($ex['readouts'], 'output'));
        $this->assertSame('Season, northern hemisphere', $ex['readouts'][2]['title']);
        $this->assertSame(exhibit_view::SIM_LOOP, $ex['time']['loop']);
        // Time runs both ways (a quarter to four times, backwards too), and the clock's seconds are hidden: the date shows.
        $this->assertSame([-4, -2, -1, -0.5, -0.25, 0.25, 0.5, 1, 2, 4], $ex['time']['speeds']);
        $this->assertFalse($ex['time']['clock']);
        $this->assertNull(exhibit_view::describe_builtin('particles'));
        $this->assertNull(exhibit_view::describe_builtin('nosuchsim'));
    }

    /**
     * A room's own exhibit item passes the scene's checks with starting values; a package as well, a bad name or bad
     * starting values do not.
     */
    public function test_item_validated(): void {
        $item = scene_formatter::room_exhibit_item(['builtin' => 'orrery', 'position' => [0, 0, 0], 'yaw' => 0]);
        $this->assertSame('room-orrery', $item['id']);
        $item['opens_with'] = ['sim' => ['heat' => 0, 'latitude' => -33.9]];
        $scene = ['id' => 'scene1', 'name' => 'Room', 'environment' => ['type' => 'preset', 'preset' => 'hall'],
            'spawn' => [['id' => 's1', 'position' => [0, 0, 0], 'yaw' => 0]], 'interactables' => [$item]];
        $errors = fn($scene) => array_values(array_filter(
            scene_validator::validate($scene),
            fn($e) => str_contains($e, 'interactables')
        ));
        $this->assertSame([], $errors($scene));
        $bad = $scene;
        $bad['interactables'][0]['package'] = 'pkg7';
        $this->assertStringContainsString('builtin must name a simulation module', implode("\n", $errors($bad)));
        $bad = $scene;
        $bad['interactables'][0]['builtin'] = '../orrery';
        $this->assertStringContainsString('builtin must name a simulation module', implode("\n", $errors($bad)));
        $bad = $scene;
        $bad['interactables'][0]['opens_with'] = ['sim' => ['heat' => 'hot']];
        $this->assertStringContainsString('opens_with.sim', implode("\n", $errors($bad)));
    }

    /**
     * The Space room carries the orrery (contract C1): a room that names it shows it with no upload, and the teacher's
     * saved copy (with its starting values) is shown in its place, once.
     */
    public function test_space_room_shows_the_orrery(): void {
        $this->resetAfterTest();
        $def = environment_registry::get_pack_room(environment_registry::BUILTIN_PACK, 'space');
        $this->assertNotNull($def, 'the bundled Space room');
        $this->assertSame('orrery', $def['exhibits'][0]['builtin']);
        $course = $this->getDataGenerator()->create_course(['summary' => '']);
        $vrroom = $this->getDataGenerator()->create_module('vrroom', ['course' => $course->id]);
        $context = \context_module::instance($vrroom->cmid);
        $scene = ['id' => 'scene1', 'name' => 'Space', 'environment' => ['type' => 'pack',
            'pack' => environment_registry::BUILTIN_PACK, 'room' => 'space'], 'interactables' => []];
        $shown = scene_formatter::prepare_scene($scene, $context);
        $items = array_values(array_filter($shown['interactables'], fn($i) => ($i['builtin'] ?? '') === 'orrery'));
        $this->assertCount(1, $items);
        $this->assertSame('room-orrery', $items[0]['id']);
        $this->assertSame('orrery', $items[0]['exhibit']['sim']['module']);
        $own = scene_formatter::room_exhibit_item($def['exhibits'][0]) + ['opens_with' => ['sim' => ['heat' => 1]]];
        $scene['interactables'] = [$own];
        $shown = scene_formatter::prepare_scene($scene, $context);
        $items = array_values(array_filter($shown['interactables'], fn($i) => ($i['builtin'] ?? '') === 'orrery'));
        $this->assertCount(1, $items);
        $this->assertSame(['sim' => ['heat' => 1]], $items[0]['opens_with']);
        // A room with no exhibits of its own gets none.
        $scene['environment']['room'] = 'airport';
        $scene['interactables'] = [];
        $this->assertSame([], scene_formatter::prepare_scene($scene, $context)['interactables'] ?? []);
    }

    /**
     * A task can name a room exhibit's readout ("read the hours of daylight"): the editor's check accepts it whether
     * the scene holds the teacher's saved copy of the orrery or only the room's own, refuses a readout it lacks, and
     * the evaluator completes the task on the event the viewer sends (exhibit.js readReadout).
     */
    public function test_task_on_a_room_exhibit_readout(): void {
        $this->resetAfterTest();
        $target = exhibit_view::event_id('room-orrery', 'readout', 'daylight');
        $this->assertSame('room-orrery-readout-daylight', $target);
        $space = ['type' => 'pack', 'pack' => environment_registry::BUILTIN_PACK, 'room' => 'space'];
        $def = environment_registry::get_pack_room(environment_registry::BUILTIN_PACK, 'space');
        $saved = ['id' => 'scene1', 'environment' => $space,
            'interactables' => [scene_formatter::room_exhibit_item($def['exhibits'][0])]];
        $unsaved = ['id' => 'scene1', 'environment' => $space, 'interactables' => []];
        $graph = ['schema' => 'vrroom-graph/1', 'rules' => [], 'objectives' => [
            ['id' => 'day', 'type' => 'interact', 'title' => 'Read the hours of daylight', 'target' => $target,
                'required' => true],
        ]];
        $this->assertSame([], editor_manager::cross_check([$saved], $graph, []));
        $this->assertSame([], editor_manager::cross_check([$unsaved], $graph, []));
        $bad = $graph;
        $bad['objectives'][0]['target'] = exhibit_view::event_id('room-orrery', 'readout', 'nosuchreadout');
        $missing = 'objectives[0].target "room-orrery-readout-nosuchreadout" is not an object in any room';
        $this->assertSame([$missing], editor_manager::cross_check([$saved], $bad, []));

        $evaluator = new evaluator($graph);
        $read = ['verb' => 'interacted', 'type' => 'object', 'id' => $target, 'scene' => 'scene1', 'fraction' => null];
        $this->assertSame(evaluator::STATUS_APPLIED, $evaluator->classify([], $read));
        $this->assertSame(['day'], $evaluator->evaluate([$read])->completed_ids());
    }

    /**
     * Preflight 2026-12-15 (6g): a readout's unit in words is the plugin's string, so it is translated; "million km" and
     * "days" were English in the code. Symbols (°, h, W/m²) stay as they are.
     */
    public function test_word_units_are_strings(): void {
        $strings = get_string_manager()->load_component_strings('vrroomsim_orrery', 'en');
        foreach ((new sim())->outputs() as $output) {
            if (preg_match('/[a-z]{3,}/i', $output['unit'])) {
                $this->assertContains($output['unit'], $strings, $output['id'] . ': ' . $output['unit']);
            }
        }
    }
}
