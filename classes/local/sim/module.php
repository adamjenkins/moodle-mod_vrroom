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
 * A simulation module (sub-plugin type vrroomsim): a new kind of behaviour an exhibit package can name.
 *
 * A module is code, installed by an administrator and reviewed like any plugin. A package only names it and gives
 * parameter limits within the module's own (DESIGN-exhibit-framework-BUILD section 5). Each module is the class
 * \vrroomsim_<name>\sim implementing this interface, with the browser side in its amd/src/sim.js.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
interface module {
    /**
     * The module's major version: a package's sim.version must equal it.
     *
     * @return int
     */
    public function version(): int;

    /**
     * Its parameters, in the order the live record carries their values.
     *
     * @return array [{id, unit, min, max, default, step}, and optionally choices (values shown as buttons), local (each
     *     person's own, never sent), rows (the choices' values split into headed groups: lang choicerow_<id>_<n>),
     *     order (where the panel shows it), when ([<id> => values]: a choice shown only while that other parameter
     *     has one of the values), section (the panel's section: registry::SECTIONS), icon (registry::ICONS) and icons
     *     ([<value> => icon] for a choice's buttons), screenonly (a choice greyed out in a headset: the module's
     *     projection() asks the screen's camera for a view a headset cannot have)] (titles: the module's lang string
     *     param_<id>; tooltips, where it has them: param_<id>_tip, choice_<id>_<value>_tip)
     */
    public function params(): array;

    /**
     * Its outputs, which a package's readouts with "source": "sim" name.
     *
     * @return array [{id, unit, names (optional: what its values are called, from 0 on)}] (titles: the module's lang string
     *     output_<id>)
     */
    public function outputs(): array;

    /**
     * Check a package's sim block beyond what every module shares (the parameter limits are checked for every module).
     *
     * @param array $sim The package's sim block.
     * @return string[] Reasons a maker can act on (none: fine).
     */
    public function validate(array $sim): array;

    /**
     * The most it draws, for the headset budget.
     *
     * @return array {objects: int, drawcalls: int}
     */
    public function budget(): array;

    /**
     * How its readouts are made, for the fact sheet and the list view: "measured" (counted from what is drawn) or
     * "ideal" (computed from a formula).
     *
     * @return string
     */
    public function kind(): string;
}
