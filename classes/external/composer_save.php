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
use mod_vrroom\local\composer\composer_document;
use mod_vrroom\local\composer\composer_store;
use mod_vrroom\local\editor\editor_manager;

/**
 * Save a room made with the room composer as a room package of the activity (a new one, or a composed room of the
 * activity replaced in place).
 *
 * The teacher may manage the activity and upload packages to it. The room's model and preview are no larger than the
 * editor's upload limit, checked before they are decoded; the model must be a GLB and the preview a JPEG. Everything
 * else (the composition, the walk floor, the package) is checked by composer_store.
 *
 * A room made from an uploaded model (base kind "model") sends no model: roomglb is '' and the server takes the
 * activity's own asset the composition names (composer_store). Anything else in roomglb is refused.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class composer_save extends external_api {
    /**
     * Parameters.
     *
     * @return external_function_parameters
     */
    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'cmid' => new external_value(PARAM_INT, 'Course module id'),
            'packageid' => new external_value(PARAM_INT, 'The composed room to replace, or 0 for a new room'),
            // Raw: JSON, checked whole by composer_document::check() (it keeps only the contract's keys).
            'composition' => new external_value(PARAM_RAW, 'The composition (composer.json)'),
            // Raw: base64 of a GLB, decoded strictly and checked in execute() and by the package reader.
            'roomglb' => new external_value(
                PARAM_RAW,
                'The room\'s model (GLB), base64-encoded; empty for a room made from an uploaded model'
            ),
            // Raw: base64 of a JPEG, decoded strictly and checked as an image in execute().
            'preview' => new external_value(PARAM_RAW, 'A JPEG preview, base64-encoded, or empty for none', VALUE_DEFAULT, ''),
        ]);
    }

    /**
     * Check the inputs and save the room.
     *
     * @param int $cmid course module id
     * @param int $packageid the composed room to replace, or 0
     * @param string $composition composer.json
     * @param string $roomglb base64 GLB, or '' for a room made from an uploaded model
     * @param string $preview base64 JPEG, or ''
     * @return array {packageid, key, problems: [{code, name}]}
     */
    public static function execute(int $cmid, int $packageid, string $composition, string $roomglb, string $preview = ''): array {
        global $USER;
        $params = self::validate_parameters(self::execute_parameters(), [
            'cmid' => $cmid,
            'packageid' => $packageid,
            'composition' => $composition,
            'roomglb' => $roomglb,
            'preview' => $preview,
        ]);

        [, $cm] = get_course_and_cm_from_cmid($params['cmid'], 'vrroom');
        $context = \context_module::instance($cm->id);
        self::validate_context($context);
        require_capability('mod/vrroom:manage', $context);
        require_capability('mod/vrroom:uploadpackage', $context);

        $max = editor_manager::get_max_bytes();
        if (strlen($params['composition']) > composer_document::MAX_BYTES) {
            throw new \moodle_exception('composertoolarge', 'mod_vrroom', '', display_size(composer_document::MAX_BYTES));
        }
        // A room made from an uploaded model: the server takes the activity's own file, so the browser sends none.
        // Only the base is read here; composer_store::save() checks the whole composition.
        $sent = json_decode($params['composition'], true, 16);
        $model = is_array($sent) && is_array($sent['base'] ?? null) && ($sent['base']['kind'] ?? null) === 'model';
        if ($model && $params['roomglb'] !== '') {
            throw new \moodle_exception('composermodelbytes', 'mod_vrroom');
        }
        // Base64 is 4 characters for 3 bytes: refuse an oversized model or preview before decoding it.
        $encoded = (int)ceil($max / 3) * 4 + 4;
        if (strlen($params['roomglb']) > $encoded || strlen($params['preview']) > $encoded) {
            throw new \moodle_exception('composertoolarge', 'mod_vrroom', '', display_size($max));
        }
        $glb = '';
        if (!$model) {
            $glb = base64_decode($params['roomglb'], true);
            if ($glb === false || strlen($glb) < 12 || strlen($glb) > $max || !str_starts_with($glb, 'glTF')) {
                throw new \moodle_exception('composerbadglb', 'mod_vrroom');
            }
        }
        $jpeg = '';
        if ($params['preview'] !== '') {
            $jpeg = base64_decode($params['preview'], true);
            $info = $jpeg === false || $jpeg === '' ? false : @getimagesizefromstring($jpeg);
            if (strlen((string)$jpeg) > $max || !is_array($info) || ($info[2] ?? null) !== IMAGETYPE_JPEG) {
                throw new \moodle_exception('composerbadpreview', 'mod_vrroom');
            }
        }

        $saved = composer_store::save(
            $cm,
            $context,
            $params['packageid'],
            $params['composition'],
            $glb,
            $jpeg,
            (int)$USER->id
        );
        return [
            'packageid' => $saved['packageid'],
            'key' => $saved['key'],
            'problems' => array_map(fn($p) => ['code' => $p['code'], 'name' => $p['name']], $saved['problems']),
        ];
    }

    /**
     * Return structure.
     *
     * @return external_single_structure
     */
    public static function execute_returns(): external_single_structure {
        return new external_single_structure([
            'packageid' => new external_value(PARAM_INT, 'The room package\'s id'),
            'key' => new external_value(PARAM_TEXT, 'The room\'s key (pkg<id>/<room id>)'),
            'problems' => new external_multiple_structure(new external_single_structure([
                'code' => new external_value(PARAM_ALPHA, 'Problem code (unreached: floor nobody can reach, left out)'),
                'name' => new external_value(PARAM_TEXT, 'The place it concerns, or empty'),
            ])),
        ]);
    }
}
