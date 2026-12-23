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

namespace vrroomsim_numbers;

use mod_vrroom\local\packages\exhibit_view;
use mod_vrroom\local\sim\registry;

/**
 * The number machines: each variant a module of its own, described for the viewer, and refused when there is none of that name.
 *
 * @package    vrroomsim_numbers
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(sim::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(machine::class)]
#[\PHPUnit\Framework\Attributes\CoversMethod(registry::class, 'get_variant')]
#[\PHPUnit\Framework\Attributes\CoversMethod(exhibit_view::class, 'describe_builtin')]
final class sim_test extends \advanced_testcase {
    /**
     * Every machine is an exhibit with titles for all it has, its defaults within its limits.
     */
    public function test_every_machine_is_described(): void {
        $names = registry::get('numbers')->variants();
        $this->assertContains('pizza', $names);
        foreach ($names as $name) {
            $ex = exhibit_view::describe_builtin('numbers', $name);
            $this->assertSame('numbers', $ex['builtin']);
            $this->assertSame($name, $ex['variant']);
            $this->assertSame($name, $ex['sim']['variant']);
            $this->assertTrue($ex['sim']['available']);
            $this->assertNotEmpty($ex['sim']['params']);
            foreach (array_merge($ex['sim']['params'], $ex['sim']['outputs'], [$ex]) as $one) {
                $this->assertStringNotContainsString('[[', $one['title']);
                $this->assertNotSame('', $one['title']);
            }
            foreach ($ex['sim']['params'] as $p) {
                $this->assertGreaterThanOrEqual($p['min'], $p['default']);
                $this->assertLessThanOrEqual($p['max'], $p['default']);
                if (isset($p['names'])) {
                    $this->assertCount((int)round(($p['max'] - $p['min']) / $p['step']) + 1, $p['names']);
                }
            }
        }
        $this->assertDebuggingNotCalled();
    }

    /**
     * A name that is no machine, a variant of a module that has none, and the module without a variant bring no exhibit.
     */
    public function test_no_such_machine(): void {
        $this->assertNull(exhibit_view::describe_builtin('numbers', 'nosuchmachine'));
        $this->assertNull(exhibit_view::describe_builtin('numbers', '../pizza'));
        $this->assertNull(exhibit_view::describe_builtin('numbers', ['pizza']));
        $this->assertNull(exhibit_view::describe_builtin('numbers'));
        $this->assertNull(exhibit_view::describe_builtin('orrery', 'pizza'));
        $this->assertNotNull(exhibit_view::describe_builtin('orrery'));
    }

    /**
     * Two machines may each have a parameter of one name: each keeps its own title and limits.
     */
    public function test_titles_are_the_machines_own(): void {
        $first = fn($name) => array_column(exhibit_view::describe_builtin('numbers', $name)['sim']['params'], null, 'id')['first'];
        $this->assertSame('First slice', $first('pizza')['title']);
        $this->assertSame('First piece', $first('coins')['title']);
        $this->assertSame(0.01, $first('coins')['scale']);
        $this->assertArrayNotHasKey('scale', $first('pizza'));
    }

    /**
     * Words among a parameter's steps are language strings, so that they can be translated; figures are not.
     */
    public function test_words_of_steps_are_strings(): void {
        foreach (machine::all() as $name => $data) {
            $described = array_column(exhibit_view::describe_builtin('numbers', $name)['sim']['params'], null, 'id');
            foreach ($data['params'] as $p) {
                foreach ($p['names'] ?? [] as $i => $word) {
                    $key = "step_{$name}_{$p['id']}_{$i}";
                    $isword = preg_match('/\\p{L}/u', $word) === 1;
                    $this->assertSame($isword, get_string_manager()->string_exists($key, 'vrroomsim_numbers'), $key);
                    $this->assertSame($isword ? get_string($key, 'vrroomsim_numbers') : $word, $described[$p['id']]['names'][$i]);
                }
            }
        }
    }

    /**
     * What is only 0 or 1 is told as no or yes, in the reader's language; every other value stays a number.
     */
    public function test_yes_and_no(): void {
        foreach (['pizza' => 'fits', 'juice' => 'same'] as $name => $flag) {
            $readouts = array_column(exhibit_view::describe_builtin('numbers', $name)['readouts'], null, 'output');
            $this->assertSame([get_string('no'), get_string('yes')], $readouts[$flag]['names'] ?? null);
            unset($readouts[$flag]);
            $this->assertSame([], array_column($readouts, 'names'));
        }
    }

    /**
     * A slider set to a part of a whole, or by a sign, is read out in words, one for each of its steps.
     */
    public function test_parts_are_said_in_words(): void {
        $said = fn($name) => array_map(
            fn($p) => $p['said'] ?? null,
            array_column(exhibit_view::describe_builtin('numbers', $name)['sim']['params'], null, 'id')
        );
        $crank = $said('crank')['turns'];
        $this->assertCount(61, $crank);
        $this->assertSame(['0', '1 twentieth', '3 quarters', '1', '1 and 1 half', '3'], [
            $crank[0], $crank[1], $crank[15], $crank[20], $crank[30], $crank[60]]);
        $pizza = $said('pizza');
        $this->assertCount(25, $pizza['first']);
        $this->assertSame(['5 twenty-fourths', '2 thirds'], [$pizza['second'][5], $pizza['second'][16]]);
        $this->assertSame(['Add', 'Take away'], $pizza['take']);
        $this->assertNull($pizza['cut']);
        $this->assertSame(['1 eighth', '1 quarter', '1 half', '1'], $said('ribbons')['size']);
        $this->assertNull($said('coins')['amount']);
    }

    /**
     * Results that are parts of a whole come with the words to say them, where fractions are taught; decimals stay figures.
     */
    public function test_results_are_said_in_words(): void {
        $words = fn($name) => array_column(exhibit_view::describe_builtin('numbers', $name)['readouts'], 'words', 'output');
        $ribbons = $words('ribbons');
        $this->assertSame(['{n} sixth', '{n} sixths'], $ribbons['product']['parts'][6] ?? null);
        $this->assertSame('{whole} and {part}', $ribbons['product']['and']);
        $this->assertArrayNotHasKey('panes', $ribbons);
        $this->assertSame(['first', 'second', 'sum', 'missing'], array_keys($words('pizza')));
        $this->assertSame(['turns'], array_keys($words('crank')));
        foreach (['coins', 'engine', 'juice'] as $name) {
            $this->assertSame([], $words($name), $name);
        }
    }

    /**
     * A big step (Page up and down) is one that means something on that machine, and a whole number of its steps.
     */
    public function test_big_steps(): void {
        $page = fn($name) => array_column(exhibit_view::describe_builtin('numbers', $name)['sim']['params'], 'page', 'id');
        $this->assertSame(10.0, $page('coins')['amount'] ?? null);
        $this->assertSame(0.25, $page('crank')['turns'] ?? null);
        foreach (machine::all() as $name => $data) {
            foreach ($data['params'] as $p) {
                if (isset($p['page'])) {
                    $steps = $p['page'] / $p['step'];
                    $this->assertEqualsWithDelta(round($steps), $steps, 0.0001, "{$name} {$p['id']}");
                }
            }
        }
    }
}
