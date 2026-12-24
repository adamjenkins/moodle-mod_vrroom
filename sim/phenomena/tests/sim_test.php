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

namespace vrroomsim_phenomena;

use mod_vrroom\local\packages\exhibit_view;
use mod_vrroom\local\sim\registry;

/**
 * The phenomena: each file a module of its own, described for the viewer with a title for all it has.
 *
 * @package    vrroomsim_phenomena
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(sim::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(phenomenon::class)]
#[\PHPUnit\Framework\Attributes\CoversMethod(exhibit_view::class, 'describe_builtin')]
final class sim_test extends \advanced_testcase {
    /**
     * Every phenomenon is an exhibit whose words are all there, its defaults within its limits.
     */
    public function test_every_phenomenon_is_described(): void {
        $names = registry::get('phenomena')->variants();
        $this->assertSame(count(glob(__DIR__ . '/../phenomena/*.json')), count($names));
        foreach ($names as $name) {
            $ex = exhibit_view::describe_builtin('phenomena', $name);
            $this->assertSame($name, $ex['variant']);
            $this->assertTrue($ex['time']['bysim']);
            $this->assertNotSame('', $ex['about']);
            $titled = array_merge(
                [$ex],
                $ex['sim']['params'],
                $ex['sim']['outputs'],
                $ex['parts'],
                $ex['layers'],
                $ex['time']['markers']
            );
            foreach ($titled as $one) {
                $this->assertNotSame('', $one['title']);
            }
            $this->assertStringNotContainsString('[[', json_encode($ex));
            // A heading over several readouts is in words, and goes with each of them.
            foreach ($ex['readouts'] as $i => $readout) {
                $this->assertSame($ex['sim']['outputs'][$i]['group'] ?? null, $readout['group'] ?? null);
            }
            foreach ($ex['sim']['params'] as $p) {
                $this->assertGreaterThanOrEqual($p['min'], $p['default']);
                $this->assertLessThanOrEqual($p['max'], $p['default']);
            }
            // The live record holds 16 numbers: the start, the turn and these.
            $this->assertLessThanOrEqual(14, count($ex['sim']['params']));
        }
        $this->assertDebuggingNotCalled();
    }

    /**
     * What a file says of its moments and of its less important parts reaches the viewer.
     */
    public function test_moments_and_parts_reach_the_viewer(): void {
        $eye = exhibit_view::describe_builtin('phenomena', 'eye');
        $this->assertSame([true], array_values(array_unique(array_column($eye['time']['markers'], 'stage'))));
        $engine = exhibit_view::describe_builtin('phenomena', 'engine');
        $this->assertSame([], array_column($engine['time']['markers'], 'stage'));
        $this->assertTrue($engine['cut']['moments']);
        $minor = array_column(array_filter($engine['parts'], fn($p) => !empty($p['minor'])), 'node');
        sort($minor);
        $this->assertSame(['block', 'exhaustcam', 'head', 'intakecam', 'rods'], $minor);
        $names = array_column($engine['sim']['params'], null, 'id')['names'];
        $this->assertSame([1.0, 2.0, 0.0], array_column($names['choices'], 'value'));
    }

    /**
     * A phenomenon that says how fast it may go offers no speed beyond.
     */
    public function test_no_speed_beyond_the_fastest(): void {
        global $CFG;
        foreach (glob($CFG->dirroot . '/mod/vrroom/sim/phenomena/phenomena/*.json') as $file) {
            $fastest = json_decode(file_get_contents($file), true)['fastest'] ?? 4;
            $speeds = exhibit_view::describe_builtin('phenomena', basename($file, '.json'))['time']['speeds'];
            $this->assertEquals($fastest, max($speeds), basename($file));
            $this->assertContains(1, $speeds);
        }
    }

    /**
     * A phenomenon stands in the way of whoever walks; the orrery and the number machines don't.
     */
    public function test_solid(): void {
        $this->assertTrue(exhibit_view::describe_builtin('phenomena', 'engine')['solid']);
        $this->assertFalse(exhibit_view::describe_builtin('orrery')['solid']);
        $this->assertFalse(exhibit_view::describe_builtin('numbers', 'crank')['solid']);
    }

    /**
     * A name that is no phenomenon, and the module without one, bring no exhibit.
     */
    public function test_no_such_phenomenon(): void {
        foreach ([['nosuchthing'], ['../engine'], [['engine']], []] as $variant) {
            $this->assertNull(exhibit_view::describe_builtin('phenomena', ...$variant));
        }
    }

    /**
     * What a file says comes out as the viewer reads it.
     */
    public function test_a_description_is_read(): void {
        $one = new phenomenon('wheel', [
            'size' => [1, 2, 3],
            'params' => [['id' => 'pace', 'min' => 1, 'max' => 4, 'step' => 1, 'default' => 2]],
            'outputs' => [['id' => 'slower', 'unit' => '×'], ['id' => 'angle', 'unit' => '°', 'optional' => true]],
            'parts' => [['id' => 'disc', 'layer' => 'works']],
            'words' => [],
        ]);
        $this->assertSame(['wheel_pace', 'labels'], array_map(fn($p) => $p['string'] ?? $p['id'], $one->params()));
        $this->assertSame(['slower', 'wheel_angle'], array_column($one->outputs(), 'string'));
        $this->assertTrue($one->outputs()[1]['optional']);
        $this->assertTrue($one->params()[1]['local']);
        $this->assertSame([], (new phenomenon('wheel', ['size' => [1, 1, 1]]))->params(), 'no parts, no names to hide');
    }
}
