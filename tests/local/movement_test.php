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

use mod_vrroom\local\launch\scene_formatter;

/**
 * Tests of how visitors may move: "Visitors may fly", the graph's limit, the form's note and the pace preference.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(movement::class)]
final class movement_test extends \advanced_testcase {
    /**
     * Flying off means walking (and running) only; on, the graph's own limit, else through walls.
     */
    public function test_most(): void {
        $this->assertSame('walk', movement::most((object)['allowfly' => 0, 'graphjson' => '{"movement":"noclip"}']));
        $this->assertSame('noclip', movement::most((object)['allowfly' => 1, 'graphjson' => '{}']));
        $this->assertSame('fly', movement::most((object)['allowfly' => 1, 'graphjson' => '{"movement":"fly"}']));
        $this->assertSame('walk', movement::most((object)['allowfly' => 1, 'graphjson' => '{"movement":"walk"}']));
        $this->assertSame('noclip', movement::most((object)['allowfly' => 1, 'graphjson' => '{"movement":"jump"}']));
        // A row from before the setting: flying allowed.
        $this->assertSame('noclip', movement::most((object)['graphjson' => null]));
    }

    /**
     * The form's note names a time limit and an exit (an escape room, or a finish action anywhere in the graph).
     */
    public function test_graph_reasons(): void {
        $this->assertSame([], movement::graph_reasons(null));
        $this->assertSame([], movement::graph_reasons('{"timelimit":0}', 'gallery'));
        $this->assertSame(['timelimit'], movement::graph_reasons('{"timelimit":600}', 'gallery'));
        $this->assertSame(['exit'], movement::graph_reasons('{}', 'escape'));
        $graph = ['objectives' => [['id' => 'door', 'on_complete' => [['do' => 'finish']]]], 'timelimit' => 300];
        $this->assertSame(['timelimit', 'exit'], movement::graph_reasons(json_encode($graph), 'blank'));
        $this->assertSame([], movement::graph_reasons('not json', 'tour'));
    }

    /**
     * The pace preference reaches the viewer as walk, run or fly; anything else is walk.
     */
    public function test_pace_preference(): void {
        $this->resetAfterTest();
        $user = $this->getDataGenerator()->create_user();
        $this->assertSame('walk', scene_formatter::look($user)['movement']);
        set_user_preference('mod_vrroom_movement', 'run', $user);
        $this->assertSame('run', scene_formatter::look($user)['movement']);
        set_user_preference('mod_vrroom_movement', 'fly', $user);
        $this->assertSame('fly', scene_formatter::look($user)['movement']);
        set_user_preference('mod_vrroom_movement', 'teleport', $user);
        $this->assertSame('walk', scene_formatter::look($user)['movement']);
    }
}
