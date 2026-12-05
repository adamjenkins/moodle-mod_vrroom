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
     * Walking always; running, flying and flying through walls each as its setting says, the flights capped by the
     * graph's own limit.
     */
    public function test_allowed(): void {
        $all = ['allowrun' => 1, 'allowfly' => 1, 'allownoclip' => 1, 'graphjson' => '{}'];
        $row = fn(array $set) => (object)array_merge($all, $set);
        $this->assertSame(['walk', 'run', 'fly', 'noclip'], movement::allowed($row([])));
        $this->assertSame(['walk', 'fly', 'noclip'], movement::allowed($row(['allowrun' => 0])));
        $this->assertSame(['walk', 'run', 'noclip'], movement::allowed($row(['allowfly' => 0])));
        $this->assertSame(['walk', 'run', 'fly'], movement::allowed($row(['allownoclip' => 0])));
        $this->assertSame(['walk'], movement::allowed($row(['allowrun' => 0, 'allowfly' => 0, 'allownoclip' => 0])));
        // The graph's limit caps the flights, never running.
        $this->assertSame(['walk', 'run', 'fly'], movement::allowed($row(['graphjson' => '{"movement":"fly"}'])));
        $this->assertSame(['walk', 'run'], movement::allowed($row(['graphjson' => '{"movement":"walk"}'])));
        $this->assertSame(['walk', 'run', 'fly', 'noclip'], movement::allowed($row(['graphjson' => '{"movement":"jump"}'])));
        // A row from before allownoclip flies through walls as it flew; one from before every setting moves every way.
        $this->assertSame(['walk', 'run'], movement::allowed((object)['allowfly' => 0, 'graphjson' => null]));
        $this->assertSame(['walk', 'run', 'fly', 'noclip'], movement::allowed((object)['graphjson' => null]));
    }

    /**
     * A restored backup keeps how its activity moved: before allownoclip, both flights follow allowfly; before
     * allowfly, an escape room walks (unless its graph flies); running and pokes default to on.
     */
    public function test_clean_restored(): void {
        $old = (object)['allowfly' => 0, 'template' => 'blank', 'graphjson' => '{}'];
        movement::clean_restored($old);
        $this->assertSame([0, 0, 1, 1], [$old->allowfly, $old->allownoclip, $old->allowrun, $old->allowpoke]);
        $flew = (object)['allowfly' => '1', 'template' => 'blank'];
        movement::clean_restored($flew);
        $this->assertSame([1, 1], [$flew->allowfly, $flew->allownoclip]);
        $escape = (object)['template' => 'escape', 'graphjson' => '{}'];
        movement::clean_restored($escape);
        $this->assertSame([0, 0], [$escape->allowfly, $escape->allownoclip]);
        $new = (object)['allowfly' => 1, 'allownoclip' => 0, 'allowrun' => 0, 'allowpoke' => 0, 'template' => 'escape'];
        movement::clean_restored($new);
        $this->assertSame([1, 0, 0, 0], [$new->allowfly, $new->allownoclip, $new->allowrun, $new->allowpoke]);
        // The person menu's settings: a backup from before them restores with teachers not muting teachers and
        // one-to-one talks on; a newer one keeps its own.
        $this->assertSame([0, 1], [$old->teachermute, $old->onetoone]);
        $set = (object)['allowfly' => 1, 'teachermute' => '1', 'onetoone' => '0'];
        movement::clean_restored($set);
        $this->assertSame([1, 0], [$set->teachermute, $set->onetoone]);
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
     * The pace preference reaches the viewer as walk, run, fly or noclip; anything else is walk.
     */
    public function test_pace_preference(): void {
        $this->resetAfterTest();
        $user = $this->getDataGenerator()->create_user();
        $this->assertSame('walk', scene_formatter::look($user)['movement']);
        set_user_preference('mod_vrroom_movement', 'run', $user);
        $this->assertSame('run', scene_formatter::look($user)['movement']);
        set_user_preference('mod_vrroom_movement', 'fly', $user);
        $this->assertSame('fly', scene_formatter::look($user)['movement']);
        set_user_preference('mod_vrroom_movement', 'noclip', $user);
        $this->assertSame('noclip', scene_formatter::look($user)['movement']);
        set_user_preference('mod_vrroom_movement', 'teleport', $user);
        $this->assertSame('walk', scene_formatter::look($user)['movement']);
    }
}
