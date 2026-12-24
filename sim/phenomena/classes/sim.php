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

use mod_vrroom\local\sim\module;
use mod_vrroom\local\sim\variants;

/**
 * Phenomena one can stop, slow down and open: an engine, a heart. Each is a variant with its own files (amd/src/<name>).
 *
 * @package    vrroomsim_phenomena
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
     * None of its own: each phenomenon has its parameters.
     *
     * @return array
     */
    public function params(): array {
        return [];
    }

    /**
     * None of its own: each phenomenon has its outputs.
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
     * The most a phenomenon draws, not cut open.
     *
     * @return array
     */
    public function budget(): array {
        return ['objects' => 60, 'drawcalls' => 60];
    }

    /**
     * The readouts are formulas of the parameters and the moment.
     *
     * @return string
     */
    public function kind(): string {
        return 'ideal';
    }

    /**
     * The phenomena's names.
     *
     * @return string[]
     */
    public function variants(): array {
        return array_keys(phenomenon::all());
    }

    /**
     * One phenomenon.
     *
     * @param string $name Its name.
     * @return module|null
     */
    public function variant(string $name): ?module {
        $all = phenomenon::all();
        return isset($all[$name]) ? new phenomenon($name, $all[$name]) : null;
    }
}
