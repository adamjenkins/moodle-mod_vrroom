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

use mod_vrroom\local\sim\module;
use mod_vrroom\local\sim\variants;

/**
 * Machines for numbers, one a variant: fractions, ratios, decimals and gears one turns by hand (amd/src/machines).
 *
 * @package    vrroomsim_numbers
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class sim implements module, variants {
    /**
     * The module's major version.
     *
     * @return int
     */
    public function version(): int {
        return 1;
    }

    /**
     * None of its own: each machine has its parameters.
     *
     * @return array
     */
    public function params(): array {
        return [];
    }

    /**
     * None of its own: each machine has its outputs.
     *
     * @return array
     */
    public function outputs(): array {
        return [];
    }

    /**
     * Nothing beyond the shared limits.
     *
     * @param array $sim The package's sim block.
     * @return string[]
     */
    public function validate(array $sim): array {
        return [];
    }

    /**
     * The most a machine draws.
     *
     * @return array
     */
    public function budget(): array {
        return ['objects' => 80, 'drawcalls' => 80];
    }

    /**
     * Its readouts are formulas of the parameters.
     *
     * @return string
     */
    public function kind(): string {
        return 'ideal';
    }

    /**
     * The machines' names.
     *
     * @return string[]
     */
    public function variants(): array {
        return array_keys(machine::all());
    }

    /**
     * One machine.
     *
     * @param string $name Its name.
     * @return module|null
     */
    public function variant(string $name): ?module {
        $all = machine::all();
        return isset($all[$name]) ? new machine($name, $all[$name]) : null;
    }
}
