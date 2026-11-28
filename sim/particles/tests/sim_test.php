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

namespace vrroomsim_particles;

use mod_vrroom\local\sim\registry;

/**
 * Tests of the Particles in a box module's declaration and of the simulation registry with it.
 *
 * @package    vrroomsim_particles
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(sim::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(registry::class)]
final class sim_test extends \advanced_testcase {
    /**
     * The module is installed, found by its name, and declares what the browser side computes, in the record's order.
     */
    public function test_declared_and_found(): void {
        $this->assertContains('particles', registry::names());
        $module = registry::get('particles');
        $this->assertInstanceOf(sim::class, $module);
        $this->assertSame(1, $module->version());
        $this->assertSame(['particles', 'temperature', 'volume'], array_column($module->params(), 'id'));
        $this->assertSame(['pressure', 'meanspeed'], array_column($module->outputs(), 'id'));
        $this->assertSame('measured', $module->kind());
        $this->assertSame(sim::MAX_PARTICLES, $module->params()[0]['max']);
        // The browser side's own list (amd/src/sim.js PARAMS and MAX) is the same.
        $js = file_get_contents(__DIR__ . '/../amd/src/sim.js');
        $this->assertStringContainsString("export const PARAMS = ['particles', 'temperature', 'volume'];", $js);
        $this->assertStringContainsString('export const MAX = ' . sim::MAX_PARTICLES . ';', $js);
        $this->assertNull(registry::get('nosuchsim'));
        $this->assertNull(registry::get('../particles'));
    }

    /**
     * A package's limits: the module's own when none are given; narrower ones kept; wider ones, unknown parameters and a
     * default outside its limits refused.
     */
    public function test_limits(): void {
        $module = registry::get('particles');
        [$errors, $kept] = registry::limits($module, null);
        $this->assertSame([], $errors);
        $this->assertSame(['min' => 100.0, 'max' => 1000.0, 'default' => 300.0], $kept['temperature']);
        [$errors, $kept] = registry::limits($module, ['volume' => ['min' => 0.5, 'max' => 0.9, 'default' => 0.9]]);
        $this->assertSame([], $errors);
        $this->assertSame(['min' => 0.5, 'max' => 0.9, 'default' => 0.9], $kept['volume']);
        [$errors] = registry::limits($module, ['volume' => ['min' => 0.1]]);
        $this->assertStringContainsString('within the module', $errors[0]);
        [$errors] = registry::limits($module, ['wind' => ['min' => 1]]);
        $this->assertStringContainsString('is not a parameter of this module', $errors[0]);
        [$errors] = registry::limits($module, ['particles' => ['default' => 10]]);
        $this->assertStringContainsString('must be between its min', $errors[0]);
        [$errors] = registry::limits($module, [1, 2]);
        $this->assertStringContainsString('must be an object', $errors[0]);
    }
}
