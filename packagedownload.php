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
 * Downloads a room package (.vrpack) as it was uploaded, unchanged, as an attachment.
 *
 * URL: /mod/vrroom/packagedownload.php?id=<package row id>. A package of the site library: for those who may manage the
 * library (mod/vrroom:managelibrary, system). An activity's own package: for those who may edit that activity's room
 * (mod/vrroom:manage). Only the stored upload (/_package/) is sent, never anything made from it.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

define('NO_DEBUG_DISPLAY', true);

require_once(__DIR__ . '/../../config.php');
require_once($CFG->libdir . '/filelib.php');

use mod_vrroom\local\packages\package_store;

$id = required_param('id', PARAM_INT);
$row = package_store::get($id);
if (!$row) {
    send_file_not_found();
}
if ((int)$row->vrroomid === 0) {
    require_login(null, false);
    require_capability('mod/vrroom:managelibrary', context_system::instance());
} else {
    $cm = get_coursemodule_from_instance('vrroom', (int)$row->vrroomid, 0, false, MUST_EXIST);
    require_login($cm->course, false, $cm);
    require_capability('mod/vrroom:manage', context_module::instance($cm->id));
}
$file = package_store::original($row);
if (!$file) {
    send_file_not_found();
}
header('X-Content-Type-Options: nosniff');
send_stored_file($file, 0, 0, true, ['cacheability' => 'private']);
