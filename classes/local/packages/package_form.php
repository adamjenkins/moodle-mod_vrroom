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

namespace mod_vrroom\local\packages;

use mod_vrroom\local\scene\environment_registry;

/**
 * "Upload a room file" in an activity's settings, where its surroundings are chosen (the gallery and blank
 * templates): a choice in the room list and a file field for a room package (.vrpack).
 *
 * The form's validation reads the package (package_reader) and shows every reason a refused one has. Saving keeps it
 * as the activity's own copy and puts its room in the form's room choice, before the template builds the room; a
 * room chosen from the site library is copied into the activity the same way (the activity pins its own copy).
 * Where the template accepts one (the empty room), a world package (several rooms, world_reader) may be uploaded
 * instead: it becomes the activity's rooms and tasks once the template has built its room (import_world()).
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class package_form {
    /** @var string The room list's choice for an uploaded room file. */
    public const CHOICE = 'package';

    /**
     * Add the choice to a room list (selectgroups options), when the user may upload packages.
     *
     * @param array $environments group label => [key => name]
     * @param \context $context The course or the activity.
     */
    public static function add_choice(array &$environments, \context $context): void {
        if (!has_capability('mod/vrroom:uploadpackage', $context)) {
            return;
        }
        $environments[get_string('packagegroup', 'mod_vrroom')] = [self::CHOICE => get_string('packageupload', 'mod_vrroom')];
    }

    /**
     * Where the right to upload a package is asked for: the activity itself, or its course while it is being made.
     *
     * @param int $courseid The course.
     * @param int $vrroomid The activity; 0 for a new one.
     * @return \context
     */
    public static function upload_context(int $courseid, int $vrroomid): \context {
        if ($vrroomid <= 0) {
            return \context_course::instance($courseid);
        }
        return \context_module::instance(
            get_coursemodule_from_instance('vrroom', $vrroomid, $courseid, false, MUST_EXIST)->id
        );
    }

    /**
     * Add the file field, shown when the choice is made.
     *
     * @param \MoodleQuickForm $mform The form.
     * @param string $field The file field's name.
     * @param string $choicefield The room list's name.
     */
    public static function add_field(\MoodleQuickForm $mform, string $field, string $choicefield): void {
        $mform->addElement(
            'filepicker',
            $field,
            get_string('packagefile', 'mod_vrroom'),
            null,
            ['accepted_types' => '*', 'maxbytes' => 0]
        );
        $mform->addHelpButton($field, 'packagefile', 'mod_vrroom');
        $mform->hideIf($field, $choicefield, 'neq', self::CHOICE);
        licences::add_field($mform, $field . '_licence');
        $mform->hideIf($field . '_licence', $choicefield, 'neq', self::CHOICE);
    }

    /**
     * Check an uploaded package: every reason a refused one has, as the field's error.
     *
     * @param array $data The form's data.
     * @param string $field The file field.
     * @param string $choicefield The room list.
     * @param array $errors The form's errors, added to.
     * @param bool $worlds Whether a world package (several rooms, world_reader) is accepted: it then becomes the
     *     activity's rooms once the template has built its room (save(), instance_manager).
     * @return int|null How many stations the package's room has (its anchors), or null when it was refused or is a world.
     */
    public static function validate(array $data, string $field, string $choicefield, array &$errors, bool $worlds = false): ?int {
        if (($data[$choicefield] ?? null) !== self::CHOICE) {
            return null;
        }
        $zip = self::draft_file((int)($data[$field] ?? 0));
        if ($zip === null) {
            $errors[$field] = get_string('packagemissing', 'mod_vrroom');
            return null;
        }
        if (world_reader::is_world($zip)) {
            if (!$worlds) {
                $errors[$field] = get_string('packageworldnothere', 'mod_vrroom');
                return null;
            }
            // A world replaces the activity's rooms and tasks: never once students have attempts (said here, in the
            // form, rather than as an error page when it is saved).
            $vrroomid = (int)($data['instance'] ?? 0);
            if ($vrroomid > 0 && \mod_vrroom\local\instance_manager::has_attempts($vrroomid)) {
                $errors[$field] = get_string('worldhasattempts', 'mod_vrroom');
                return null;
            }
            $world = world_reader::read($zip, make_request_directory());
            if (!$world['ok']) {
                $errors[$field] = self::describe($world['errors']);
            }
            return null;
        }
        $read = package_reader::read($zip, make_request_directory());
        if (!$read['ok']) {
            $errors[$field] = self::describe($read['errors']);
            return null;
        }
        if (!empty($read['exhibit'])) {
            $errors[$field] = get_string('packageisexhibit', 'mod_vrroom');
            return null;
        }
        $anchors = count($read['room']['anchors'] ?? []);
        foreach ($read['room']['levels'] ?? [] as $level) {
            $anchors += count(is_array($level) ? ($level['anchors'] ?? []) : []);
        }
        return $anchors;
    }

    /**
     * Why a model in a draft area cannot be used (data outside the file, a codec VR room lacks, ...), or null.
     *
     * @param int $draftitemid The draft area.
     * @return string|null The first reason: plain text that quotes the file (editor_manager::glb_problem()), to be escaped
     *     where it is shown.
     */
    public static function draft_model_problem(int $draftitemid): ?string {
        global $USER;
        if ($draftitemid <= 0) {
            return null;
        }
        $files = get_file_storage()->get_area_files(
            \context_user::instance($USER->id)->id,
            'user',
            'draft',
            $draftitemid,
            'id',
            false
        );
        foreach ($files as $file) {
            $problem = \mod_vrroom\local\editor\editor_manager::glb_problem($file);
            if ($problem !== null) {
                return $problem;
            }
        }
        return null;
    }

    /**
     * Keep the uploaded package (or copy a chosen library room) and put its room in the form's room choice.
     *
     * @param \stdClass $formdata The form's data (its room choice is changed).
     * @param \context_module $context The activity.
     * @param string $field The file field.
     * @param string $choicefield The room list.
     */
    public static function save(\stdClass $formdata, \context_module $context, string $field, string $choicefield): void {
        global $USER;
        $choice = (string)($formdata->$choicefield ?? '');
        $libraryid = $choice === self::CHOICE ? 0 : environment_registry::library_package($choice);
        if ($choice !== self::CHOICE && !$libraryid) {
            // Nothing to keep: a built-in room, an upload of a bare model, or a package the activity has already.
            return;
        }
        $vrroomid = (int)($formdata->vrroomid ?? 0) ?: (int)get_coursemodule_from_id(
            'vrroom',
            $context->instanceid,
            0,
            false,
            MUST_EXIST
        )->instance;
        if ($choice === self::CHOICE) {
            require_capability('mod/vrroom:uploadpackage', $context);
            $zip = self::draft_file((int)($formdata->$field ?? 0));
            if ($zip === null) {
                throw new \moodle_exception('packagemissing', 'mod_vrroom');
            }
            $licence = $formdata->{$field . '_licence'} ?? licences::FROM_PACKAGE;
            if (world_reader::is_world($zip)) {
                // A world becomes the activity's rooms after the template has built its own (instance_manager calls
                // import_world()); the template builds its default room meanwhile.
                $formdata->vrroom_worldfile = $zip;
                $formdata->vrroom_worldlicence = is_string($licence) ? $licence : '';
                return;
            }
            $result = package_store::upload($zip, $vrroomid, (int)$USER->id, $context, is_string($licence) ? $licence : '');
            if (!$result['ok']) {
                throw new \moodle_exception('packagerefused', 'mod_vrroom', '', self::describe($result['errors']));
            }
            $formdata->$choicefield = self::key(package_store::get($result['id']));
            return;
        }
        if ($libraryid) {
            $formdata->$choicefield = self::key(package_store::get(package_store::copy_to_activity(
                $libraryid,
                $vrroomid,
                $context
            )));
        }
    }

    /**
     * Make an uploaded world package (save() kept its file) the activity's rooms and tasks, once the template has built
     * its own room: called by instance_manager after the template's room is stored. Nothing happens for any other upload.
     *
     * @param \stdClass $formdata The form's data.
     * @param \stdClass $vrroom The activity's row.
     * @param \context_module $context The activity.
     * @throws \moodle_exception packagerefused (the whole save fails)
     */
    public static function import_world(\stdClass $formdata, \stdClass $vrroom, \context_module $context): void {
        global $USER;
        $zip = $formdata->vrroom_worldfile ?? null;
        if (!is_string($zip) || $zip === '') {
            return;
        }
        // Only the file save() copied out of the draft area, in this request's own directory.
        $mine = realpath(get_request_storage_directory());
        $real = realpath($zip);
        if ($mine === false || $real === false || !str_starts_with($real, $mine . DIRECTORY_SEPARATOR)) {
            throw new \moodle_exception('packagemissing', 'mod_vrroom');
        }
        $licence = (string)($formdata->vrroom_worldlicence ?? licences::FROM_PACKAGE);
        world_importer::import_or_throw($zip, $vrroom, $context, (int)$USER->id, true, $licence);
        unset($formdata->vrroom_worldfile, $formdata->vrroom_worldlicence);
    }

    /**
     * The room key of a package: pkg<id>/<room id>.
     *
     * @param \stdClass $row The package.
     * @return string
     */
    public static function key(\stdClass $row): string {
        return environment_registry::PACKAGE_PREFIX . $row->id . '/' . $row->packageid;
    }

    /**
     * The refusal reasons as HTML, one line each: "file, "key": message".
     *
     * The parts come from the uploaded file (zip entry names, lang keys), and formslib and the exception page print
     * the text as HTML, so each part is escaped here, as library.php does.
     *
     * @param array $errors [{file, key, message}]
     * @return string HTML
     */
    public static function describe(array $errors): string {
        $lines = [s(get_string('packagerefusedintro', 'mod_vrroom'))];
        foreach ($errors as $error) {
            $where = $error['file'] === '' ? get_string('packagethepackage', 'mod_vrroom') : $error['file'];
            $lines[] = '• ' . s($where) . ($error['key'] !== '' ? ', "' . s($error['key']) . '"' : '') . ': '
                . s($error['message']);
        }
        return implode('<br>', $lines);
    }

    /**
     * The file in a draft area, copied to a temporary file.
     *
     * @param int $draftitemid The draft area.
     * @return string|null The temporary file, or null when the area is empty.
     */
    private static function draft_file(int $draftitemid): ?string {
        global $USER;
        if ($draftitemid <= 0) {
            return null;
        }
        $files = get_file_storage()->get_area_files(
            \context_user::instance($USER->id)->id,
            'user',
            'draft',
            $draftitemid,
            'id DESC',
            false
        );
        $file = reset($files);
        if (!$file) {
            return null;
        }
        $path = make_request_directory() . '/upload.vrpack';
        $file->copy_content_to($path);
        return $path;
    }
}
