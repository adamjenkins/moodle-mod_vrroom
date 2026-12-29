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

namespace mod_vrroom\local\character;

/**
 * Where a task is done, as a guide a brain runs is told: a machine's goal at the machine, what hands do at the thing.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(story::class)]
final class story_where_test extends \basic_testcase {
    /**
     * The machine is named for its goal; what really has such an id keeps it; what belongs to nothing has no place.
     */
    public function test_goal_of_a_machine(): void {
        $scenes = [['id' => 'fair', 'zones' => [['id' => 'mirror', 'name' => 'The mirror']], 'gestures' => [
            ['id' => 'duck', 'is' => 'ducked', 'name' => 'Get down', 'after' => 'Stand up', 'zone' => 'mirror'],
            ['id' => 'lean', 'is' => 'leaned-left', 'name' => 'Lean', 'after' => 'Straight']], 'interactables' => [
            ['id' => 'pizza-machine', 'kind' => 'exhibit', 'name' => 'Fraction wheels'],
            ['id' => 'juice-goal-bell', 'kind' => 'model', 'name' => 'The bell'],
            ['id' => 'lever', 'kind' => 'model', 'name' => 'The lever', 'handle' => ['stops' => [['id' => 'down']]]],
            ], 'shadow' => ['id' => 'beam', 'hands' => ['two' => 'Both hands'],
            'things' => [['object' => 'lever', 'near' => 'Near']]]]];
        $where = new \ReflectionMethod(story::class, 'where');
        $of = fn(string $target) => $where->invoke(null, $scenes, [], ['target' => $target]);
        $this->assertSame(['pizza-machine', 'Fraction wheels', 'fair'], $of('pizza-machine-goal-g3'));
        $this->assertSame(['juice-goal-bell', 'The bell', 'fair'], $of('juice-goal-bell'));
        $this->assertSame(['', '', ''], $of('juice-goal-bell-goal-g1'));
        $this->assertSame(['', '', ''], $of('train-goal-g1'));
        $this->assertSame(['lever', 'The lever', 'fair'], $of('lever-at-down'));
        $this->assertSame(['', '', ''], $of('lever-at-up'));
        $this->assertSame(['mirror', 'The mirror', 'fair'], $of('duck'));
        $this->assertSame(['', '', 'fair'], $of('lean-over'));
        $this->assertSame(['lever', 'The lever', 'fair'], $of('beam-lever-near'));
        $this->assertSame(['', '', 'fair'], $of('beam-hands-two'));
        $this->assertSame(['', '', ''], $of('beam-lever-far'));
    }
}
