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

namespace mod_vrroom\external;

use core_external\external_api;
use core_external\external_function_parameters;
use core_external\external_multiple_structure;
use core_external\external_single_structure;
use core_external\external_value;
use mod_vrroom\local\instance_manager;
use mod_vrroom\local\story\checker;

/**
 * The story checker for the editors: the problems of an activity's story, saved or as being edited (dev-docs mavr
 * moodle-mod_vrroom/DESIGN-story-checker.md).
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class check_story extends external_api {
    /** @var float The longest a check walks a story's orders for a page or the editor (s). */
    const SECONDS = 2.0;

    /** @var float And on a command line (s). */
    const SECONDS_CLI = 60.0;

    /**
     * Parameters.
     *
     * @return external_function_parameters
     */
    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'cmid' => new external_value(PARAM_INT, 'Course module id'),
            // Raw: JSON, decoded here and only read by the checker; nothing of it is kept.
            'documentjson' => new external_value(PARAM_RAW, 'A vrroom-editdoc/1 document being edited, or empty for the '
                . 'saved activity', VALUE_DEFAULT, ''),
        ]);
    }

    /**
     * Check the story. Nothing is stored or changed.
     *
     * @param int $cmid course module id
     * @param string $documentjson the document being edited, or '' for the saved one
     * @return array ['problems' => array]
     */
    public static function execute(int $cmid, string $documentjson = ''): array {
        $params = self::validate_parameters(self::execute_parameters(), ['cmid' => $cmid, 'documentjson' => $documentjson]);
        [, $cm] = get_course_and_cm_from_cmid($params['cmid'], 'vrroom');
        $context = \context_module::instance($cm->id);
        self::validate_context($context);
        require_capability('mod/vrroom:manage', $context);

        if ($params['documentjson'] === '') {
            return ['problems' => self::problems_of((int)$cm->instance)];
        }
        if (strlen($params['documentjson']) > \mod_vrroom\local\editor\editor_manager::MAX_REQUEST_BYTES) {
            throw new \invalid_parameter_exception('documentjson: too large');
        }
        $document = json_decode($params['documentjson'], true, 64);
        if (
            !is_array($document) || array_is_list($document) || !is_array($document['scenes'] ?? null)
                || !is_array($document['graph'] ?? null)
        ) {
            throw new \invalid_parameter_exception('documentjson: not a vrroom-editor document');
        }
        // The checker reads each room's seats, poles and pads: only rooms this activity may use.
        \mod_vrroom\local\editor\editor_manager::refuse_foreign_rooms($document['scenes'], (int)$cm->instance);
        return ['problems' => checker::check(
            $document['scenes'],
            $document['graph'],
            checker::MAX_STATES,
            self::seconds(),
            self::template_of((int)$cm->instance)
        )];
    }

    /**
     * The template of an activity: what ends a visit depends on it.
     *
     * @param int $vrroomid the activity instance
     * @return string
     */
    private static function template_of(int $vrroomid): string {
        global $DB;
        return (string)$DB->get_field('vrroom', 'template', ['id' => $vrroomid], MUST_EXIST);
    }

    /**
     * How long a check may take: somebody waits for a page or for the editor; a command line has more time.
     *
     * @return float seconds
     */
    private static function seconds(): float {
        return CLI_SCRIPT && !PHPUNIT_TEST ? self::SECONDS_CLI : self::SECONDS;
    }

    /**
     * The problems of a saved activity's story.
     *
     * @param int $vrroomid the activity instance
     * @return array[]
     */
    public static function problems_of(int $vrroomid): array {
        $scenes = instance_manager::get_scenes($vrroomid);
        $graph = instance_manager::get_graph($vrroomid);
        $template = self::template_of($vrroomid);
        // A walk can take a second for a story of the airport's size, two at most for any: kept by what the story is (and
        // the checker's version and the language), so the activity page asks again only after a change.
        $cache = \cache::make_from_params(\cache_store::MODE_APPLICATION, 'mod_vrroom', 'storycheck');
        $key = sha1(implode('|', [checker::VERSION, current_language(), $template, json_encode($scenes), json_encode($graph)]));
        $problems = $cache->get($key);
        if (!is_array($problems)) {
            // Kept too when its time stopped it, saying that not every order was checked: a page never pays twice.
            $problems = checker::check($scenes, $graph, checker::MAX_STATES, self::seconds(), $template);
            $cache->set($key, $problems);
        }
        return $problems;
    }

    /**
     * Return structure.
     *
     * @return external_single_structure
     */
    public static function execute_returns(): external_single_structure {
        return new external_single_structure(['problems' => self::problems_structure()]);
    }

    /**
     * The structure of a list of story problems (also returned by editor_save).
     *
     * @return external_multiple_structure
     */
    public static function problems_structure(): external_multiple_structure {
        return new external_multiple_structure(new external_single_structure([
            'code' => new external_value(PARAM_ALPHANUMEXT, 'What kind of problem'),
            'severity' => new external_value(PARAM_ALPHA, 'error, warning or notice'),
            'message' => new external_value(PARAM_TEXT, 'The problem in plain words'),
            'refs' => new external_multiple_structure(new external_single_structure([
                'kind' => new external_value(PARAM_ALPHA, 'The kind of item: objective, houserule, rule, line, reply, '
                    . 'ending, person, prop, spot, zone, time or screen'),
                'id' => new external_value(PARAM_RAW, 'The item id as the editor keys it'),
            ]), 'The items the problem concerns'),
        ]), 'Problems of the story, errors first');
    }
}
