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

namespace mod_vrroom;

/**
 * Runs one of the activity's pages in a test, as the current user, and gives what it prints.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
trait page_output {
    /**
     * What a page prints.
     *
     * @param string $file the page's file name in the activity's folder
     * @param array $params its GET parameters
     * @return string HTML
     */
    protected function page_output(string $file, array $params): string {
        // The page is included here, so it finds core's globals as a page does.
        global $CFG, $DB, $USER, $PAGE, $OUTPUT, $COURSE, $SITE, $SESSION, $ADMIN;
        $PAGE = new \moodle_page();
        $OUTPUT = new \core\output\bootstrap_renderer();
        $before = $_GET;
        $level = ob_get_level();
        $_GET = $params;
        ob_start();
        try {
            require($CFG->dirroot . '/mod/vrroom/' . $file);
            $html = '';
            while (ob_get_level() > $level) {
                $html = ob_get_clean() . $html;
            }
            return $html;
        } finally {
            while (ob_get_level() > $level) {
                ob_end_clean();
            }
            $_GET = $before;
        }
    }
}
