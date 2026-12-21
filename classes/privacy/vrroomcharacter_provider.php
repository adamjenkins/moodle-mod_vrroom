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

namespace mod_vrroom\privacy;

/**
 * What a character brain's privacy provider (\vrroomcharacter_<name>\privacy\provider) implements when it keeps data
 * per attempt (a conversation and its turns), as mod_assign's sub-plugins implement assignsubmission_provider.
 *
 * mod_vrroom finds the users and contexts through the attempts, so a brain only exports and deletes its rows of the
 * attempts it is given. The provider also implements \core_privacy\local\metadata\provider and
 * \core_privacy\local\request\plugin\subplugin_provider.
 *
 * delete_attempts_data() is also called whenever mod_vrroom deletes attempts for any other reason (a teacher deletes
 * an attempt, a course reset, the activity deleted), through event_store::delete_for_attempts(): it deletes directly
 * (no events, no regrades) and must not throw.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
interface vrroomcharacter_provider extends \core_privacy\local\request\plugin\subplugin_provider {
    /**
     * Export the brain's data of one attempt, below the attempt's own subcontext.
     *
     * @param \context_module $context the activity's context
     * @param \stdClass $attempt the attempt (vrroom_attempts row); its userid is the user being exported
     * @param array $subcontext the attempt's subcontext (add the brain's own folder below it)
     * @return void
     */
    public static function export_attempt_data(\context_module $context, \stdClass $attempt, array $subcontext): void;

    /**
     * Delete the brain's data of these attempts, directly.
     *
     * @param int[] $attemptids attempt ids (vrroom_attempts.id)
     * @return void
     */
    public static function delete_attempts_data(array $attemptids): void;
}
