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

namespace mod_vrroom\task;

use mod_vrroom\local\decks\deck_manager;

/**
 * Turn an uploaded slide deck into pages for a room's screen (deck_manager::render()), away from the upload.
 *
 * Custom data: {deckid, version (the upload to render; missing in a task queued before 0.2.9 or by a restore), tries}.
 * While a document converter is still working the task runs again a minute later, at most RETRIES times. A run that
 * ended without an answer (the process was stopped) is not repeated: the deck becomes 'failed'.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class render_deck extends \core\task\adhoc_task {
    /** @var int Most times the task waits for a converter. */
    private const RETRIES = 30;

    /**
     * Render the deck.
     */
    public function execute() {
        $data = $this->get_custom_data();
        $deckid = (int)($data->deckid ?? 0);
        $tries = (int)($data->tries ?? 0);
        $version = (string)($data->version ?? '');
        if ($this->get_fail_delay() > 0) {
            // An earlier run of this task died on the deck: it would again.
            deck_manager::fail($deckid, 'deckrenderfailed', $version);
            mtrace("vrroom deck {$deckid}: not tried again");
            return;
        }
        $result = deck_manager::render($deckid, $version);
        mtrace("vrroom deck {$deckid}: {$result}");
        if ($result !== 'waiting') {
            return;
        }
        if ($tries >= self::RETRIES) {
            deck_manager::fail($deckid, 'decknoconverter', $version);
            return;
        }
        $next = new self();
        $next->set_custom_data(['deckid' => $deckid, 'version' => $version, 'tries' => $tries + 1]);
        $next->set_next_run_time(time() + 60);
        \core\task\manager::queue_adhoc_task($next);
    }
}
