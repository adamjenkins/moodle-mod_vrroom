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

namespace mod_vrroom\local\stories;

use core_course\hook\before_activitychooserbutton_exported;

/**
 * "VR room from a story" in a section's "Add content" menu: it opens the course's story library with that section
 * chosen. Added through core's hook for that menu, as core's subsection adds "Subsection": not through the activity
 * chooser's content items, whose callback makes core call every sub-plugin of mod_vrroom too (one missing from disk
 * would break the chooser in every course).
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class menu {
    /**
     * Add the link to a section's "Add content" menu, for a user who may use the story library in that course.
     * Core dispatches the hook for every such menu on the page (each section, and between activities while editing), so
     * whether the user may is worked out once per course and request.
     *
     * @param before_activitychooserbutton_exported $hook The hook.
     */
    public static function before_activitychooserbutton(before_activitychooserbutton_exported $hook): void {
        global $USER;
        $section = $hook->get_section();
        $courseid = (int)$section->course;
        $cache = \cache::make_from_params(\cache_store::MODE_REQUEST, 'mod_vrroom', 'storymenu');
        $key = $courseid . '_' . (int)$USER->id;
        $may = $cache->get($key);
        if ($may === false) {
            $may = story_library::can_use(\core\context\course::instance($courseid)) ? 1 : 0;
            $cache->set($key, $may);
        }
        if (!$may) {
            return;
        }
        $url = story_library::url($courseid);
        $url->param('sectionid', (int)$section->id);
        $hook->get_activitychooserbutton()->add_action_link(new \action_link(
            $url,
            get_string('storymenu', 'mod_vrroom'),
            null,
            ['class' => 'dropdown-item', 'data-action' => 'vrroom-storymenu'],
            new \pix_icon('monologo', '', 'mod_vrroom')
        ));
    }
}
