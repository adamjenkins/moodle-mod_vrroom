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

namespace mod_vrroom\local\graph;

use core_external\external_api;
use mod_vrroom\external\helper;
use mod_vrroom\local\attempt\attempt_manager;
use mod_vrroom\local\editor\editor_manager;
use mod_vrroom\local\story\checker;

/**
 * Weather that changes with the story (DESIGN-weather-moods, stage 4): a rule's weather action is state the server
 * derives (the attempt state), inert where no rule uses it, and the story checker warns about a weather the room does
 * not have. The evaluators' agreement is in the graph fixtures weather_rules and weather_reset_clears.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(evaluator::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(evaluation_result::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(attempt_manager::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(checker::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(editor_manager::class)]
final class weather_rules_test extends \advanced_testcase {
    /**
     * A graph fixture.
     *
     * @param string $name
     * @return array
     */
    private static function fixture(string $name): array {
        return json_decode(file_get_contents(__DIR__ . "/../../fixtures/graph/{$name}.json"), true, 512, JSON_THROW_ON_ERROR);
    }

    /**
     * A showcase story (scenes and graph) as exported from the 5.3 test site.
     *
     * @param int $cmid
     * @return array
     */
    private static function showcase(int $cmid): array {
        return json_decode(file_get_contents(__DIR__ . "/../../fixtures/story/showcase-cm{$cmid}.json"), true);
    }

    /**
     * A graph without a weather action gives the result and the attempt state of today, with no weather at all.
     */
    public function test_without_a_weather_action_nothing_changes(): void {
        $fixture = self::fixture('escape_chain');
        $result = (new evaluator($fixture['graph'], $fixture['options'] ?? []))->evaluate($fixture['events']);
        $this->assertNull($result->weather);
        $this->assertArrayNotHasKey('weather', $result->to_array());
        $state = attempt_manager::build_state(7, 'inprogress', 1, $result, count($fixture['events']));
        $this->assertArrayNotHasKey('weather', $state);
        $this->assertSame($state, external_api::clean_returnvalue(helper::attempt_state_structure(), $state));
    }

    /**
     * The attempt state carries the weather the server's own replay of the rules set last, and the web services may
     * return it.
     */
    public function test_the_state_carries_the_weather_the_rules_set(): void {
        $fixture = self::fixture('weather_rules');
        $result = (new evaluator($fixture['graph']))->evaluate($fixture['events']);
        $state = attempt_manager::build_state(7, 'inprogress', 1, $result, 1);
        $this->assertSame('snow', $state['weather']);
        $this->assertSame('snow', external_api::clean_returnvalue(helper::attempt_state_structure(), $state)['weather']);
        // Before the bell, the start rule's rain.
        $this->assertSame('rain', (new evaluator($fixture['graph']))->evaluate([])->weather);
    }

    /**
     * The attempt state says how dark the rules have made the rooms; nothing while none has.
     */
    public function test_the_state_carries_the_darkness_the_rules_set(): void {
        $fixture = self::fixture('dark_rules');
        $result = (new evaluator($fixture['graph']))->evaluate($fixture['events']);
        $state = attempt_manager::build_state(7, 'inprogress', 1, $result, 1);
        $state = external_api::clean_returnvalue(helper::attempt_state_structure(), $state);
        $this->assertEquals(['cellar' => 1, '' => 0.25], array_column($state['dark'], 'level', 'scene'));
        $bright = self::fixture('weather_rules');
        $result = (new evaluator($bright['graph']))->evaluate($bright['events']);
        $this->assertArrayNotHasKey('dark', attempt_manager::build_state(7, 'inprogress', 1, $result, 1));
        // A level and a fade that cannot be, and a room that is no name.
        $graph = $fixture['graph'];
        $graph['rules'][0]['actions'] = [['do' => 'dark', 'level' => 2, 'fade' => 500, 'scene' => 'a b'], ['do' => 'dark']];
        $this->assertCount(4, graph_validator::validate($graph));
    }

    /**
     * The attempt state says where the people stand whom a rule moved, as only the server sees what a group does together; it
     * says nothing of them while nobody was moved.
     */
    public function test_the_state_carries_where_moved_people_stand(): void {
        $graph = ['schema' => 'vrroom-graph/1', 'objectives' => [], 'rules' => [['id' => 'r', 'on' => ['on' => 'start'],
            'actions' => [['do' => 'teleport', 'character' => 'kai', 'target' => 's-2']]]]];
        $state = attempt_manager::build_state(7, 'inprogress', 1, (new evaluator($graph))->evaluate([]), 0);
        $state = external_api::clean_returnvalue(helper::attempt_state_structure(), $state);
        $this->assertSame([['id' => 'kai', 'place' => 's-2']], $state['people']);
        // At the visitor's side is a place too.
        $graph['rules'][0]['actions'][0]['target'] = '@visitor';
        $state = attempt_manager::build_state(7, 'inprogress', 1, (new evaluator($graph))->evaluate([]), 0);
        $state = external_api::clean_returnvalue(helper::attempt_state_structure(), $state);
        $this->assertSame([['id' => 'kai', 'place' => '@visitor']], $state['people']);
        $still = attempt_manager::build_state(7, 'inprogress', 1, (new evaluator(['rules' => []] + $graph))->evaluate([]), 0);
        $this->assertArrayNotHasKey('people', $still);
    }

    /**
     * The editor is told the weathers a pack room declares, for the rules editor's weather action.
     */
    public function test_the_editor_gets_the_room_weathers(): void {
        $this->resetAfterTest();
        $camp = editor_manager::client_room('vrroom/campsite');
        $this->assertSame(['rain', 'snow', 'autumn', 'winter', 'spring', 'summer'], $camp['weathers']);
        $this->assertSame([], editor_manager::client_room('vrroom/airport')['weathers']);
    }

    /**
     * The story checker warns about a weather action turning to a weather the room does not have, and not about one it
     * has, or about clear.
     */
    public function test_the_checker_warns_about_a_weather_the_room_does_not_have(): void {
        $this->resetAfterTest();
        $rule = ['id' => 'rainfall', 'on' => ['on' => 'start'], 'actions' => [['do' => 'weather', 'to' => 'rain', 'fade' => 20],
            ['do' => 'weather', 'to' => 'clear']]];
        // The campsite has rain (contract C5): nothing to say.
        $camp = self::showcase(1292);
        $camp['graph']['rules'][] = $rule;
        $this->assertNotContains('weather_undeclared', array_column(checker::check($camp['scenes'], $camp['graph']), 'code'));
        // The airport has no weathers: rain there would change nothing.
        $airport = self::showcase(1146);
        $airport['graph']['rules'][] = $rule;
        $found = array_values(array_filter(
            checker::check($airport['scenes'], $airport['graph']),
            fn($problem) => $problem['code'] === 'weather_undeclared'
        ));
        $this->assertCount(1, $found, 'one warning: clear is never one');
        $this->assertSame('warning', $found[0]['severity']);
        $this->assertSame([['kind' => 'rule', 'id' => 'rainfall']], $found[0]['refs']);
        $this->assertStringContainsString('Rain', $found[0]['message']);
    }
}
