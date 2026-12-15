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

namespace mod_vrroom\output;

use context_module;
use mod_vrroom\local\grading\grader;
use stdClass;

/**
 * A user's attempts and final grade, as the activity page shows them (templates/attempts_summary.mustache). The page
 * draws it on load, and the room draws it again when an attempt ends in place (mod_vrroom_get_attempts_summary).
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class attempts_summary {
    /**
     * The template context for one user's attempts at one activity.
     *
     * @param stdClass $vrroom The activity's record.
     * @param context_module $context The activity's context.
     * @param int $userid Whose attempts.
     * @return array hasattempts, attempts (attempt, state, score, grade, timefinish), finalgrade ('' for none)
     */
    public static function for_user(stdClass $vrroom, context_module $context, int $userid): array {
        global $DB;
        $attempts = $DB->get_records('vrroom_attempts', ['vrroomid' => $vrroom->id, 'userid' => $userid], 'attempt ASC');
        $rows = [];
        foreach ($attempts as $attempt) {
            $hasscore = $attempt->score !== null && in_array($attempt->state, ['finished', 'failed'], true);
            $state = get_string('state_' . $attempt->state, 'vrroom');
            if ($attempt->state === 'failed' && trim((string)$attempt->failreason) !== '') {
                // Text, for the template's own escape (format_string() escaped it once already).
                $state = get_string('state_failedreason', 'vrroom', format_string(
                    $attempt->failreason,
                    true,
                    ['context' => $context, 'escape' => false]
                ));
            }
            $attemptscore = $hasscore ? grader::attempt_score($vrroom, $attempt) : 0.0;
            $rows[] = [
                'attempt' => (int)$attempt->attempt,
                'state' => $state,
                'score' => $hasscore ? get_string('percents', 'moodle', format_float((float)$attempt->score * 100, 2)) : '-',
                'grade' => ($hasscore && (int)$vrroom->grade > 0) ? grader::format_grade($vrroom, $attemptscore) : '-',
                'timefinish' => $attempt->timefinish ? userdate($attempt->timefinish) : '-',
            ];
        }
        $finalgrade = '';
        if ((int)$vrroom->grade > 0 && $attempts) {
            $score = grader::calculate_user_score($vrroom, $userid);
            if ($score !== null) {
                $finalgrade = get_string(
                    'yourfinalgrade',
                    'vrroom',
                    grader::format_grade($vrroom, $score) . ' / ' . format_float((float)$vrroom->grade, 2)
                );
            }
        }
        return ['hasattempts' => !empty($rows), 'attempts' => $rows, 'finalgrade' => $finalgrade];
    }
}
