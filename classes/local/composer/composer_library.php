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

namespace mod_vrroom\local\composer;

use mod_vrroom\local\file_serving;
use mod_vrroom\local\packages\package_store;

/**
 * Copy a room made with the room composer from its activity to the site library (composelibrary.php), so any activity
 * can take it from there and reopen it in the composer (DESIGN-room-composer, stage 4a).
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class composer_library {
    /**
     * Whether a user may copy the activity's composed rooms to the site library: the VR room activity is enabled on the
     * site, and the user has mod/vrroom:manage in the activity and mod/vrroom:managelibrary on the site.
     *
     * @param \context_module $context The activity's context.
     * @param int|null $userid The user, or null for the current one.
     * @return bool
     */
    public static function can_copy(\context_module $context, ?int $userid = null): bool {
        return file_serving::module_enabled()
            && has_capability('mod/vrroom:manage', $context, $userid)
            && has_capability('mod/vrroom:managelibrary', \context_system::instance(), $userid);
    }

    /**
     * Copy a composed room of this activity to the site library, for a user who may do both (can_copy()).
     *
     * @param \cm_info|\stdClass $cm The activity's course module.
     * @param \context_module $context Its context.
     * @param int $packageid The package, which must be a composed room of this very activity.
     * @param int $userid Who copies it.
     * @return int The library row's id.
     * @throws \moodle_exception moduledisable when the VR room activity is disabled on the site.
     * @throws \required_capability_exception Without either capability.
     * @throws \moodle_exception composernotfound when the package is not a composed room of this activity.
     */
    public static function copy($cm, \context_module $context, int $packageid, int $userid): int {
        global $DB;
        if ((int)$context->instanceid !== (int)$cm->id) {
            throw new \coding_exception('The context is not the activity\'s');
        }
        file_serving::require_module_enabled();
        require_capability('mod/vrroom:manage', $context, $userid);
        require_capability('mod/vrroom:managelibrary', \context_system::instance(), $userid);
        // The id is bound to the activity whose capability was checked.
        $row = $DB->get_record('vrroom_packages', ['id' => $packageid, 'vrroomid' => (int)$cm->instance]);
        if ((int)$cm->instance <= 0 || !$row || !package_store::composed($row)) {
            throw new \moodle_exception('composernotfound', 'mod_vrroom');
        }
        return package_store::copy_to_library((int)$row->id, $userid);
    }
}
