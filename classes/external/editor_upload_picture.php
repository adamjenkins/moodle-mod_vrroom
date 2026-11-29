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
use core_external\external_single_structure;
use core_external\external_value;
use mod_vrroom\local\editor\editor_manager;

/**
 * Store a picture dropped on the room editor (on one of the room's picture slots) as an asset of the activity.
 *
 * The same checks as the editor's upload form for an image (asset_upload): the teacher may manage the activity,
 * the name is a picture's, the file is no larger than the editor's upload limit and really is a picture.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class editor_upload_picture extends external_api {
    /** @var int[] Image types a dropped picture may be (getimagesize types). */
    private const IMAGE_TYPES = [IMAGETYPE_PNG, IMAGETYPE_JPEG, IMAGETYPE_GIF, IMAGETYPE_WEBP];

    /**
     * Parameters.
     *
     * @return external_function_parameters
     */
    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'cmid' => new external_value(PARAM_INT, 'Course module id'),
            'filename' => new external_value(PARAM_FILE, 'The picture\'s file name'),
            // Raw: base64 of a picture, decoded strictly and checked as an image in execute() before it is stored.
            'content' => new external_value(PARAM_RAW, 'The picture, base64-encoded'),
        ]);
    }

    /**
     * Check the picture and store it under a new item id of the assets area.
     *
     * @param int $cmid course module id
     * @param string $filename file name
     * @param string $content base64 content
     * @return array the asset entry (editor_manager::asset_entry())
     */
    public static function execute(int $cmid, string $filename, string $content): array {
        global $USER;
        $params = self::validate_parameters(self::execute_parameters(), [
            'cmid' => $cmid,
            'filename' => $filename,
            'content' => $content,
        ]);

        [, $cm] = get_course_and_cm_from_cmid($params['cmid'], 'vrroom');
        $context = \context_module::instance($cm->id);
        self::validate_context($context);
        require_capability('mod/vrroom:manage', $context);

        $name = clean_filename($params['filename']);
        $extension = strtolower(pathinfo($name, PATHINFO_EXTENSION));
        if ($name === '' || !in_array($extension, editor_manager::KIND_EXTENSIONS['image'], true)) {
            throw new \moodle_exception('editorpicturebad', 'mod_vrroom', '', s($name !== '' ? $name : 'file'));
        }
        // Base64 is 4 characters for 3 bytes: refuse an oversized picture before decoding it.
        $max = editor_manager::get_max_bytes();
        if (strlen($params['content']) > (int)ceil($max / 3) * 4 + 4) {
            throw new \moodle_exception('editorpicturetoolarge', 'mod_vrroom', '', display_size($max));
        }
        $bytes = base64_decode($params['content'], true);
        if ($bytes === false || $bytes === '' || strlen($bytes) > $max) {
            throw new \moodle_exception('editorpicturebad', 'mod_vrroom', '', s($name));
        }
        $info = @getimagesizefromstring($bytes);
        if (!is_array($info) || !in_array($info[2] ?? null, self::IMAGE_TYPES, true)) {
            throw new \moodle_exception('editorpicturebad', 'mod_vrroom', '', s($name));
        }

        $fs = get_file_storage();
        $file = $fs->create_file_from_string([
            'contextid' => $context->id,
            'component' => 'mod_vrroom',
            'filearea' => editor_manager::ASSET_AREA,
            'itemid' => editor_manager::next_asset_itemid($context),
            'filepath' => '/',
            'filename' => $name,
            'userid' => $USER->id,
        ], $bytes);
        $entry = editor_manager::asset_entry($file);
        return [
            'area' => $entry['area'],
            'itemid' => $entry['itemid'],
            'filepath' => $entry['filepath'],
            'filename' => $entry['filename'],
            'url' => $entry['url'],
            'mimetype' => $entry['mimetype'],
            'kind' => $entry['kind'],
            'filesize' => $entry['filesize'],
        ];
    }

    /**
     * Return structure: the asset entry.
     *
     * @return external_single_structure
     */
    public static function execute_returns(): external_single_structure {
        return new external_single_structure([
            'area' => new external_value(PARAM_AREA, 'File area'),
            'itemid' => new external_value(PARAM_INT, 'Item id'),
            'filepath' => new external_value(PARAM_PATH, 'File path'),
            'filename' => new external_value(PARAM_FILE, 'File name'),
            'url' => new external_value(PARAM_URL, 'File URL'),
            'mimetype' => new external_value(PARAM_RAW, 'Mime type'),
            'kind' => new external_value(PARAM_ALPHA, 'Asset kind'),
            'filesize' => new external_value(PARAM_INT, 'Size in bytes'),
        ]);
    }
}
