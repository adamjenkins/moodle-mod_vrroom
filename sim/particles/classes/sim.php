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

use mod_vrroom\local\sim\module;

/**
 * Particles in a box: an ideal gas behind a piston. Its readouts are measured from what is drawn (amd/src/sim.js).
 *
 * @package    vrroomsim_particles
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class sim implements module {
    /** @var int Most particles drawn (the headset budget, one instanced draw call). */
    public const MAX_PARTICLES = 400;

    /**
     * The module's major version.
     *
     * @return int
     */
    public function version(): int {
        return 1;
    }

    /**
     * Its parameters, in the live record's order (amd/src/sim.js PARAMS).
     *
     * @return array
     */
    public function params(): array {
        return [
            ['id' => 'particles', 'unit' => '', 'min' => 20, 'max' => self::MAX_PARTICLES, 'default' => 150, 'step' => 10],
            ['id' => 'temperature', 'unit' => 'K', 'min' => 100, 'max' => 1000, 'default' => 300, 'step' => 10],
            ['id' => 'volume', 'unit' => 'L', 'min' => 0.3, 'max' => 1, 'default' => 1, 'step' => 0.05],
        ];
    }

    /**
     * Its outputs.
     *
     * @return array
     */
    public function outputs(): array {
        return [
            ['id' => 'pressure', 'unit' => 'kPa'],
            ['id' => 'meanspeed', 'unit' => 'm/s'],
        ];
    }

    /**
     * Nothing beyond the shared limits: the box may be any shape; the piston moves along its width.
     *
     * @param array $sim The package's sim block.
     * @return string[]
     */
    public function validate(array $sim): array {
        return [];
    }

    /**
     * The most it draws.
     *
     * @return array
     */
    public function budget(): array {
        return ['objects' => self::MAX_PARTICLES + 1, 'drawcalls' => 2];
    }

    /**
     * Its readouts are counted from the particles drawn.
     *
     * @return string
     */
    public function kind(): string {
        return 'measured';
    }
}
