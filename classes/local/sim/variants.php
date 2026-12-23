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

namespace mod_vrroom\local\sim;

/**
 * A simulation module that is several machines in one (vrroomsim_numbers): each variant has its own parameters and outputs.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
interface variants {
    /**
     * The variants' names.
     *
     * @return string[]
     */
    public function variants(): array;

    /**
     * One variant, as a module of its own, or null when there is none of that name.
     *
     * @param string $name The name.
     * @return module|null
     */
    public function variant(string $name): ?module;
}
