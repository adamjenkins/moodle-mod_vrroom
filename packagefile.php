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

/**
 * Serves the files of an uploaded room package (.vrpack): its model, walk and creature floors, preview and pictures.
 *
 * URL: /mod/vrroom/packagefile.php/<package row id>/<first 16 of its SHA-256>/<path in the package>. Only the files
 * the package was checked with are there (package_reader); the uploaded file itself (/_package/) is never served
 * here. An activity's copy is served to those who may view that activity; the site library's to anyone logged in
 * (teachers see its rooms while choosing one). The address carries the package's hash, so the browser caches it as
 * immutable. Everything but pictures is sent as an attachment, with nosniff.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

// Disable moodle specific debug messages and any errors in output.
define('NO_DEBUG_DISPLAY', true);

require_once(__DIR__ . '/../../config.php');
require_once($CFG->libdir . '/filelib.php');

use mod_vrroom\local\packages\package_store;

$relativepath = get_file_argument();
$parts = explode('/', ltrim((string)$relativepath, '/'), 3);
if (count($parts) !== 3 || !ctype_digit($parts[0])) {
    send_file_not_found();
}
[$id, $hash, $path] = $parts;
$row = package_store::get((int)$id);
if (!$row || !hash_equals(substr($row->sha256, 0, 16), $hash)) {
    send_file_not_found();
}
if ((int)$row->vrroomid === 0) {
    require_login(null, false);
    if (!\mod_vrroom\local\file_serving::module_enabled()) {
        send_file_not_found();
    }
} else {
    $cm = get_coursemodule_from_instance('vrroom', (int)$row->vrroomid, 0, false, MUST_EXIST);
    require_login($cm->course, false, $cm);
    require_capability('mod/vrroom:view', context_module::instance($cm->id));
}
$file = package_store::file($row, $path);
if (!$file) {
    send_file_not_found();
}
$inline = in_array($file->get_mimetype(), \mod_vrroom\local\file_serving::INLINE_MIMETYPES, true);
header('X-Content-Type-Options: nosniff');
send_stored_file($file, YEARSECS, 0, !$inline, ['immutable' => true, 'cacheability' => 'private']);
