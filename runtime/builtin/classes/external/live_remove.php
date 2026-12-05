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

namespace vrroomruntime_builtin\external;

use core_external\external_api;
use core_external\external_function_parameters;
use core_external\external_single_structure;
use core_external\external_value;
use vrroomruntime_builtin\local\live\access;
use vrroomruntime_builtin\local\live\room_manager;

/**
 * A teacher removes a person from their own live room (the person menu's Remove from the room): the person's presence
 * goes, their next poll says 'removed', and they are refused in that room until it empties.
 *
 * @package    vrroomruntime_builtin
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class live_remove extends external_api {
    /**
     * Parameters.
     *
     * @return external_function_parameters
     */
    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'peerid' => new external_value(PARAM_ALPHANUM, 'Own peer id from live_join'),
            'target' => new external_value(PARAM_ALPHANUM, 'The peer id of the person to remove'),
        ]);
    }

    /**
     * Remove the person.
     *
     * @param string $peerid Own peer id.
     * @param string $target The person's peer id.
     * @return array
     */
    public static function execute(string $peerid, string $target): array {
        global $USER;
        $params = self::validate_parameters(self::execute_parameters(), ['peerid' => $peerid, 'target' => $target]);
        $own = room_manager::get_own_peer((string)$params['peerid'], (int)$USER->id);
        if (!$own) {
            throw new \moodle_exception('errorliveremovenotfound', 'vrroomruntime_builtin');
        }
        [, $context] = access::load_by_vrroomid((int)$own->vrroomid);
        self::validate_context($context);
        require_capability('mod/vrroom:moderate', $context);
        room_manager::remove_by_moderator($own, (string)$params['target'], $context);
        return ['status' => 'ok'];
    }

    /**
     * Return structure.
     *
     * @return external_single_structure
     */
    public static function execute_returns(): external_single_structure {
        return new external_single_structure([
            'status' => new external_value(PARAM_ALPHA, 'ok'),
        ]);
    }
}
