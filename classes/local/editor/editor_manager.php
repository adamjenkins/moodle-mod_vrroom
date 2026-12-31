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

namespace mod_vrroom\local\editor;

use mod_vrroom\local\attempt\attempt_manager;
use mod_vrroom\local\graph\graph_validator;
use mod_vrroom\local\instance_manager;
use mod_vrroom\local\launch\scene_formatter;
use mod_vrroom\local\panorama;
use mod_vrroom\local\questions\bank;
use mod_vrroom\local\scene\roleplaces;
use mod_vrroom\local\questions\slots;
use mod_vrroom\local\packages\exhibit_view;
use mod_vrroom\local\packages\package_store;
use mod_vrroom\local\scene\environment_registry;
use mod_vrroom\local\scene\scene_validator;
use mod_vrroom\local\template\compiled_activity;
use mod_vrroom\local\unused_files;

/**
 * The room editor's document: loading it, and validating and saving it as one unit.
 *
 * The editor saves rooms, tasks and question bindings together. The save is a trust boundary
 * (mod/vrroom:manage carries RISK_XSS): everything the browser sends is validated again here,
 * whatever the editor's own checks said.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class editor_manager {
    /** @var string Schema of the editor document. */
    public const DOC_SCHEMA = 'vrroom-editdoc/1';

    /**
     * @var int The most one room, or one version of the tasks, may hold as JSON, in bytes: saved, imported and restored. Our
     * largest room has 67 KB. Files are not in it. assignsubmission_vrtour reads it for its own saves too.
     */
    public const MAX_DOCUMENT_BYTES = 2097152;

    /** @var int The most the editor may send at once (every room and the tasks), in bytes. */
    public const MAX_REQUEST_BYTES = 4 * self::MAX_DOCUMENT_BYTES;

    /** @var string File area of the files uploaded in the editor. */
    public const ASSET_AREA = 'assets';

    /** @var int Most question bindings in one activity. */
    public const MAX_BINDINGS = 200;

    /** @var float Largest mark of one question binding. */
    public const MAX_MARK = 1000.0;

    /** @var string[] File areas whose files the editor lists and may reference. */
    public const AREAS = ['models', 'media', 'environment', 'assets'];

    /** @var string[] Text formats a hotspot text may have (FORMAT_MOODLE, FORMAT_HTML, FORMAT_PLAIN, FORMAT_MARKDOWN). */
    public const TEXT_FORMATS = ['0', '1', '2', '4'];

    /**
     * @var array Asset kind => file extensions. asset_kind() takes the first kind that matches, so a
     * 360° photo (panorama, listed last) is an image by extension; uploads and list_assets() mark it.
     */
    public const KIND_EXTENSIONS = [
        'model' => ['glb'],
        'image' => ['png', 'jpg', 'jpeg', 'gif', 'webp'],
        'audio' => ['mp3', 'ogg', 'oga', 'm4a'],
        'video' => ['mp4', 'webm'],
        'panorama' => ['jpg', 'jpeg', 'png', 'webp'],
    ];

    /** @var int Seconds a save waits for another save of the same activity to finish. */
    private const LOCK_TIMEOUT = 10;

    /** @var int Flags of the JSON sent to the editor. */
    private const CLIENT_JSON_FLAGS = JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR;

    /**
     * Everything the editor starts from.
     *
     * @param \cm_info $cm The course module.
     * @param \context_module $context The module context.
     * @param \stdClass $vrroom The vrroom row.
     * @return array ['documentjson', 'assetsjson', 'presetsjson', 'questionsjson', 'infojson'] as JSON strings.
     */
    public static function load(\cm_info $cm, \context_module $context, \stdClass $vrroom): array {
        global $DB;

        // Scenes and the graph are decoded as objects, so that empty JSON objects stay objects.
        $scenes = [];
        foreach ($DB->get_records('vrroom_scenes', ['vrroomid' => $vrroom->id], 'sortorder ASC, id ASC') as $row) {
            $scenes[] = self::with_current_bounds(self::with_room_exhibits(
                self::with_roleplaces(json_decode((string)$row->scenejson, false, 512, JSON_THROW_ON_ERROR))
            ));
        }
        $graph = null;
        if ((string)$vrroom->graphjson !== '') {
            $graph = json_decode((string)$vrroom->graphjson, false, 512, JSON_THROW_ON_ERROR);
        }
        if (!$graph instanceof \stdClass) {
            $graph = (object)['schema' => graph_validator::SCHEMA, 'hidden' => [], 'objectives' => [], 'rules' => []];
        }

        $bindings = [];
        $boundids = [];
        foreach (slots::get_slots((int)$vrroom->id, $context) as $slot) {
            $bindings[] = [
                'slot' => (int)$slot->slot,
                'questionbankentryid' => (int)$slot->questionbankentryid,
                'maxmark' => round((float)$slot->maxmark, 7),
            ];
            if ((int)$slot->questionbankentryid > 0) {
                $boundids[(int)$slot->questionbankentryid] = true;
            }
        }

        $document = [
            'schema' => self::DOC_SCHEMA,
            'revision' => self::revision($vrroom, $context),
            'template' => (string)$vrroom->template,
            'customised' => (int)($vrroom->customised ?? 0),
            'hasattempts' => $DB->record_exists('vrroom_attempts', ['vrroomid' => $vrroom->id]),
            'scenes' => $scenes,
            'graph' => $graph,
            'bindings' => $bindings,
        ];

        // Presets and installed pack rooms under one key space (environment_registry), plus an entry
        // for every pack room a room uses that this site lacks (the editor offers it as "not installed").
        $presets = [];
        foreach (environment_registry::get_all((int)$vrroom->id) as $key => $def) {
            $presets[$key] = self::client_environment($def);
        }
        foreach ($scenes as $scene) {
            $environment = $scene instanceof \stdClass ? ($scene->environment ?? null) : null;
            if (!$environment instanceof \stdClass || ($environment->type ?? null) !== 'pack') {
                continue;
            }
            if (!is_string($environment->pack ?? null) || !is_string($environment->room ?? null)) {
                continue;
            }
            $key = $environment->pack . '/' . $environment->room;
            if (!isset($presets[$key])) {
                $presets[$key] = [
                    'kind' => 'pack',
                    'pack' => $environment->pack,
                    'room' => $environment->room,
                    'name' => $key,
                    'group' => get_string('envgroup_missing', 'mod_vrroom'),
                    'missing' => true,
                    'bounds' => $environment->bounds ?? null,
                    'previewurl' => null,
                ];
            }
        }

        $questions = [];
        foreach (bank::get_choices((int)$cm->course) as $qbeid => $label) {
            $questions[] = ['id' => (int)$qbeid, 'label' => self::plain_label($label), 'available' => true];
            unset($boundids[(int)$qbeid]);
        }
        foreach (array_keys($boundids) as $qbeid) {
            $questions[] = [
                'id' => (int)$qbeid,
                'label' => self::plain_label(get_string('questionmissing', 'mod_vrroom')),
                'available' => false,
            ];
        }

        $info = [
            'cmid' => (int)$cm->id,
            'courseid' => (int)$cm->course,
            'contextid' => (int)$context->id,
            'viewurl' => (new \moodle_url('/mod/vrroom/view.php', ['id' => $cm->id]))->out(false),
            // Any number of objects and stations (0.2.6); a plugin embedding the editor may set its own most.
            'maxinteractables' => 0,
            'maxzones' => 0,
            'maxhints' => graph_validator::MAX_HINTS,
            'maxbytes' => self::get_max_bytes(),
            // The largest request PHP takes (post_max_size): a save above it is refused before VR room sees it.
            'maxrequest' => (int)get_real_size((string)ini_get('post_max_size')),
            'panorama' => panorama::limits(),
            // What this editor offers; another plugin embedding the editor turns parts off.
            'features' => ['logic' => true, 'questions' => true,
                // Upload a room file (.vrpack) into this activity.
                'packages' => has_capability('mod/vrroom:uploadpackage', $context)],
            // The course's activities with completion tracking, for a house rule's "Allowed in after" (activity_gates).
            'activities' => \mod_vrroom\local\scene\activity_gates::choices($cm),
            // A person's avatar, part by part (the story editor, stage 6): the avatar designer's allowed values and
            // its default design, when local_vravatar is installed; without it a person's look is a costume only.
            'avatar' => self::avatar_parts(),
            // The exhibits this activity may place (its own, then the site library's), for Add > Exhibit.
            'exhibits' => array_merge(
                array_map(fn($row) => self::client_exhibit($row), package_store::exhibits((int)$vrroom->id)),
                self::builtin_exhibits()
            ),
            // A person's AI card (character brains, vrroomcharacter_*): persona and goal, and each enabled brain's own
            // fields; none while no brain is enabled.
            'brains' => \mod_vrroom\local\character\host::editor_cards(),
            'personamax' => \mod_vrroom\local\scene\scene_validator::MAX_LINE_TEXT,
            // The story checker's warnings this teacher has dismissed here (the Story tab; a preference per activity).
            'storydismissed' => \mod_vrroom\local\story\dismissals::of((int)$cm->id),
            // The way back, always on the toolbar (mod_vrroom/editor_app asks to save unsaved changes first).
            'exit' => [
                'label' => get_string('editorbacktoactivity', 'mod_vrroom'),
                'url' => (new \moodle_url('/mod/vrroom/view.php', ['id' => $cm->id]))->out(false),
            ],
            // Shown in the 3D preview while the activity has no room.
            'emptystate' => [
                'title' => get_string('editoremptytitle', 'mod_vrroom'),
                'text' => get_string('editoremptytext', 'mod_vrroom'),
            ],
        ];

        return [
            'documentjson' => json_encode($document, self::CLIENT_JSON_FLAGS),
            'assetsjson' => json_encode(self::list_assets($context), self::CLIENT_JSON_FLAGS),
            'presetsjson' => json_encode((object)$presets, self::CLIENT_JSON_FLAGS),
            'questionsjson' => json_encode($questions, self::CLIENT_JSON_FLAGS),
            'infojson' => json_encode($info, self::CLIENT_JSON_FLAGS),
        ];
    }

    /**
     * The optimistic-lock revision of what is stored: a sha1 of the rooms, the graph and the bindings.
     *
     * @param \stdClass $vrroom The vrroom row (graphjson is read from it).
     * @param \context_module $context The module context.
     * @return string 40 hex characters.
     */
    public static function revision(\stdClass $vrroom, \context_module $context): string {
        global $DB;

        $rows = [];
        foreach (
            $DB->get_records(
                'vrroom_scenes',
                ['vrroomid' => $vrroom->id],
                'sortorder ASC, id ASC',
                'id, idnumber, sortorder, scenejson'
            ) as $row
        ) {
            $rows[] = [(string)$row->idnumber, (int)$row->sortorder, (string)$row->scenejson];
        }
        $bindings = [];
        foreach (slots::get_slots((int)$vrroom->id, $context) as $slot) {
            $bindings[] = [(int)$slot->slot, (int)$slot->questionbankentryid, round((float)$slot->maxmark, 7)];
        }
        return sha1(json_encode([$rows, (string)$vrroom->graphjson, $bindings], instance_manager::JSON_FLAGS));
    }

    /**
     * A scene as stored (decoded to objects) with an installed pack room's current walkable area, so that the editor
     * shows and checks the room as it is now, not as it was when the activity chose it.
     *
     * @param mixed $scene the decoded scene
     * @return mixed the scene
     */
    private static function with_current_bounds($scene) {
        if (!$scene instanceof \stdClass || !(($scene->environment ?? null) instanceof \stdClass)) {
            return $scene;
        }
        $bounds = environment_registry::current_bounds(json_decode(json_encode($scene->environment), true));
        if ($bounds !== null) {
            $scene->environment->bounds = json_decode(json_encode($bounds));
        }
        return $scene;
    }

    /**
     * Validate an editor document and store it.
     *
     * Any failure throws and nothing is written. The check of the revision and the write happen under
     * a per-activity lock, so of two saves made from the same revision at the same moment only the
     * first is stored and the second gets the normal conflict message.
     *
     * Teacher-facing messages name rooms, zones and objectives by their names; the validators'
     * developer English (with ids and paths) goes into the exception's debug information only.
     *
     * @param \cm_info $cm The course module.
     * @param \context_module $context The module context.
     * @param \stdClass $vrroom The vrroom row, as currently stored (refreshed in place from the database).
     * @param string $documentjson The vrroom-editdoc/1 document from the editor.
     * @return array ['revision' => string, 'graphversion' => int, 'scenesupdated' => bool, 'graphupdated' => bool,
     *     'customised' => int]
     * @throws \moodle_exception erroreditorinvalid, erroreditorconflict, erroreditorasset,
     *     erroreditorbadglb, erroreditorpanorama, errorquestionduplicate
     */
    public static function save(\cm_info $cm, \context_module $context, \stdClass $vrroom, string $documentjson): array {
        global $DB;

        // 1. Shape.
        $document = self::parse_document($documentjson);

        // Saves of one activity run one at a time: another save holding the lock for longer than the
        // timeout means the room is being changed somewhere else.
        $lock = self::lock((int)$vrroom->id, self::LOCK_TIMEOUT);
        if (!$lock) {
            throw new \moodle_exception('erroreditorconflict', 'mod_vrroom');
        }
        try {
            // The row the caller read may predate a save that finished while this one waited.
            foreach ((array)$DB->get_record('vrroom', ['id' => $vrroom->id], '*', MUST_EXIST) as $field => $value) {
                $vrroom->$field = $value;
            }
            // A room of the site library becomes the activity's own copy before it is stored (the activity pins it).
            self::pin_library_rooms($document, (int)$vrroom->id, $context);
            // A pack room that grew since the activity stored it: its current area is checked and stored.
            if (is_array($document['scenes'] ?? null)) {
                foreach ($document['scenes'] as $i => $scene) {
                    if (is_array($scene) && is_array($scene['environment'] ?? null)) {
                        $document['scenes'][$i]['environment'] = environment_registry::with_current_bounds($scene['environment']);
                    }
                }
            }
            [$version, $versionbefore, $scenesupdated, $scenes, $customised] =
                self::validate_and_store($cm, $context, $vrroom, $document);
            // A save deletes no file: Undo, a second tab or a document put back may still name it (unused_files).
            unused_files::mark((int)$vrroom->id, $context);
        } finally {
            $lock->release();
        }

        // 8. Events.
        $graphupdated = $version !== $versionbefore;
        if ($scenesupdated) {
            \mod_vrroom\event\scene_updated::create([
                'objectid' => $vrroom->id,
                'context' => $context,
                'other' => ['scenecount' => count($scenes)],
            ])->trigger();
        }
        if ($graphupdated) {
            $graphid = (int)$DB->get_field('vrroom_graphs', 'id', ['vrroomid' => $vrroom->id, 'version' => $version], MUST_EXIST);
            \mod_vrroom\event\graph_updated::create([
                'objectid' => $graphid,
                'context' => $context,
                'other' => ['vrroomid' => (int)$vrroom->id, 'version' => $version],
            ])->trigger();
        }

        $fresh = $DB->get_record('vrroom', ['id' => $vrroom->id], '*', MUST_EXIST);
        return [
            'revision' => self::revision($fresh, $context),
            'graphversion' => $version,
            'scenesupdated' => $scenesupdated,
            'graphupdated' => $graphupdated,
            'customised' => $customised,
        ];
    }

    /**
     * The lock under which an activity's rooms are saved, and its unused files deleted.
     *
     * @param int $vrroomid The activity.
     * @param int $timeout How long to wait for it, in seconds.
     * @return \core\lock\lock|false
     */
    public static function lock(int $vrroomid, int $timeout) {
        return \core\lock\lock_config::get_lock_factory('mod_vrroom')->get_lock('editor_' . $vrroomid, $timeout);
    }

    /**
     * Check rooms as the room editor's save stores them, for every path that stores rooms (the save, a world import):
     * the set and each room (scene_validator), every file a room names is one of the activity's files, models are
     * binary glTF 2.0 (is_glb()), 360° photos pass panorama::check(), information texts are in a known text format, and
     * start points and zones are inside their room (check_bounds()). One function, so that an import and the editor
     * always agree. No limit on how many rooms or how large: those are the site's (its upload and request limits).
     *
     * @param array $scenes The rooms, decoded (runtime keys stripped).
     * @param \context_module $context The activity's context (where the files are).
     * @param array $stored The rooms as stored before (a start point or zone already outside stays allowed).
     * @param int $vrroomid The activity (whose exhibit packages the rooms may use).
     * @throws \moodle_exception erroreditorinvalid, erroreditorgoal, erroreditorasset, erroreditorbadglb
     */
    public static function check_rooms(array $scenes, \context_module $context, array $stored, int $vrroomid): void {
        $errors = scene_validator::validate_set($scenes);
        if ($errors) {
            $teacher = self::scene_set_problem($scenes, $context) ?? self::item_problem($scenes, [], $errors, $context);
            throw new \moodle_exception(
                'erroreditorinvalid',
                'mod_vrroom',
                '',
                self::message($teacher ?? self::check_said($scenes, $errors[0])),
                implode('; ', array_slice($errors, 0, 5))
            );
        }
        self::check_goals($scenes, $vrroomid);
        $fs = get_file_storage();
        foreach (self::file_refs($scenes) as $ref) {
            $file = $fs->get_file(
                $context->id,
                'mod_vrroom',
                (string)$ref['area'],
                (int)$ref['itemid'],
                (string)$ref['filepath'],
                (string)$ref['filename']
            );
            if (!$file || $file->is_directory()) {
                throw new \moodle_exception('erroreditorasset', 'mod_vrroom', '', s((string)$ref['filename']));
            }
        }
        // 3D models and room models must really be binary glTF 2.0; anything else only fails in the viewer.
        foreach (self::model_refs($scenes) as $ref) {
            $file = $fs->get_file(
                $context->id,
                'mod_vrroom',
                (string)$ref['area'],
                (int)$ref['itemid'],
                (string)$ref['filepath'],
                (string)$ref['filename']
            );
            if (!$file || !self::is_glb($file)) {
                throw new \moodle_exception('erroreditorbadglb', 'mod_vrroom', '', s((string)$ref['filename']));
            }
        }
        // 360° photos must be images within the site's size limits (any shape: 2:1 looks best).
        foreach ($scenes as $i => $scene) {
            $environment = $scene['environment'] ?? null;
            if (!scene_validator::is_panorama($environment)) {
                continue;
            }
            $ref = $environment['file'];
            $file = $fs->get_file(
                $context->id,
                'mod_vrroom',
                (string)$ref['area'],
                (int)$ref['itemid'],
                (string)$ref['filepath'],
                (string)$ref['filename']
            );
            $problem = $file ? panorama::check($file) : 'panoramabadtype';
            if ($problem !== null) {
                throw new \moodle_exception(
                    'erroreditorinvalid',
                    'mod_vrroom',
                    '',
                    self::message(self::panorama_problem($scene, $problem, $context)),
                    "scenes[{$i}].environment.file: {$problem}"
                );
            }
        }
        foreach ($scenes as $i => $scene) {
            foreach ($scene['interactables'] ?? [] as $j => $item) {
                if (
                    !isset($item['content']) || !is_array($item['content'])
                        || !array_key_exists('textformat', $item['content'])
                ) {
                    continue;
                }
                if (!in_array($item['content']['textformat'], self::TEXT_FORMATS, true)) {
                    throw self::invalid("scenes[{$i}].interactables[{$j}].content.textformat is not a known text format");
                }
            }
        }
        self::check_bounds($scenes, $stored, $context);
    }

    /**
     * The refusal of a room, or of the whole document, over the limit of its size.
     *
     * @param string $room What is too large, a room by its name or the tasks; '' for the whole document.
     * @return \moodle_exception
     */
    private static function too_large(string $room): \moodle_exception {
        $limit = display_size($room === '' ? self::MAX_REQUEST_BYTES : self::MAX_DOCUMENT_BYTES);
        $text = $room === '' ? get_string('erroreditorlarge', 'mod_vrroom', $limit)
            : get_string('erroreditorlargeroom', 'mod_vrroom', (object)['room' => $room, 'limit' => $limit]);
        return new \moodle_exception('erroreditorinvalid', 'mod_vrroom', '', self::message($text));
    }

    /**
     * A room editor document decoded, its schema checked.
     *
     * @param string $documentjson The JSON vrroom-editdoc/1 document.
     * @return array The decoded document.
     * @throws \moodle_exception erroreditorinvalid
     */
    private static function parse_document(string $documentjson): array {
        if (strlen($documentjson) > self::MAX_REQUEST_BYTES) {
            throw self::too_large('');
        }
        try {
            $document = json_decode($documentjson, true, 64, JSON_THROW_ON_ERROR);
        } catch (\JsonException $e) {
            throw self::invalid('document: not a vrroom-editor document');
        }
        if (!is_array($document) || array_is_list($document) || ($document['schema'] ?? null) !== self::DOC_SCHEMA) {
            throw self::invalid('document: not a vrroom-editor document');
        }
        return $document;
    }

    /**
     * Steps 3 to 6 of a save, which a draft preview runs too: the rooms, the tasks, the question bindings, and that
     * they agree. Nothing is written.
     *
     * @param \cm_info $cm The course module.
     * @param \context_module $context The module context.
     * @param \stdClass $vrroom The vrroom row.
     * @param array $document The decoded document.
     * @param array $stored The rooms stored now (instance_manager::get_scenes()).
     * @return array [scenes, graph, bindings], as they would be stored
     * @throws \moodle_exception As save().
     */
    private static function check_document(
        \cm_info $cm,
        \context_module $context,
        \stdClass $vrroom,
        array $document,
        array $stored
    ): array {
        // 3. Rooms.
        $scenes = $document['scenes'] ?? null;
        if (!is_array($scenes) || !array_is_list($scenes)) {
            throw self::invalid('scenes must be a list');
        }
        foreach ($scenes as $i => $scene) {
            if (is_array($scene)) {
                $scenes[$i] = self::store_roleplaces(self::strip_runtime_keys($scene));
                if (strlen((string)json_encode($scenes[$i], instance_manager::JSON_FLAGS)) > self::MAX_DOCUMENT_BYTES) {
                    throw self::too_large(is_string($scene['name'] ?? null) ? $scene['name'] : '');
                }
            }
        }
        if (strlen((string)json_encode($document['graph'] ?? null, instance_manager::JSON_FLAGS)) > self::MAX_DOCUMENT_BYTES) {
            throw self::too_large(get_string('erroreditorlargetasks', 'mod_vrroom'));
        }
        self::check_rooms($scenes, $context, $stored, (int)$vrroom->id);

        // 4. Tasks.
        $graph = $document['graph'] ?? null;
        if (!is_array($graph) || ($graph !== [] && array_is_list($graph))) {
            throw self::invalid('graph must be an object');
        }
        // PHP decodes an empty JSON object ({}) as []. An empty 'unlock' means "no condition", so it
        // is dropped; stored as [] it would fail the client-side validator (graph.js isObject).
        if (isset($graph['objectives']) && is_array($graph['objectives'])) {
            foreach ($graph['objectives'] as $i => $objective) {
                if (is_array($objective) && array_key_exists('unlock', $objective) && $objective['unlock'] === []) {
                    unset($graph['objectives'][$i]['unlock']);
                }
            }
        }
        $errors = graph_validator::validate($graph, $scenes, true);
        if ($errors) {
            $teacher = self::item_problem($scenes, $graph, $errors, $context);
            if ($teacher === null) {
                throw self::invalid(implode('; ', array_slice($errors, 0, 5)));
            }
            throw new \moodle_exception(
                'erroreditorinvalid',
                'mod_vrroom',
                '',
                self::message($teacher),
                implode('; ', array_slice($errors, 0, 5))
            );
        }

        // 5. Question bindings.
        $bindings = self::clean_bindings($document['bindings'] ?? null, $graph);
        $keep = [];
        foreach (slots::get_slots((int)$vrroom->id, $context) as $slot) {
            if ((int)$slot->questionbankentryid > 0) {
                $keep[] = (int)$slot->questionbankentryid;
            }
        }
        $used = [];
        foreach ($bindings as $binding) {
            $qbeid = $binding['questionbankentryid'];
            if (isset($used[$qbeid])) {
                throw new \moodle_exception('errorquestionduplicate', 'mod_vrroom');
            }
            $used[$qbeid] = true;
            $key = bank::validate_entry($qbeid, (int)$cm->course, $keep);
            if ($key !== null) {
                throw new \moodle_exception('erroreditorinvalid', 'mod_vrroom', '', get_string($key, 'mod_vrroom'));
            }
        }

        // 6. Rooms and tasks agree, for the new tasks and for the tasks of every attempt in progress.
        $problems = self::cross_check_problems($scenes, $graph, $bindings, $context, (int)$vrroom->id);
        if ($problems) {
            $problem = reset($problems);
            throw new \moodle_exception(
                'erroreditorinvalid',
                'mod_vrroom',
                '',
                self::message($problem['message']),
                $problem['debug']
            );
        }
        return [$scenes, $graph, $bindings];
    }

    /**
     * A draft of the room editor's document, checked as a save checks it (check_document()), for a teacher preview of
     * unsaved edits (the Story tab's "Preview from here"). Nothing is stored, pinned or pruned; whether someone saved
     * since the draft was loaded does not matter (no revision check), nor do attempts in progress (nobody's attempt
     * changes). The caller checks the capability to edit the room.
     *
     * @param \cm_info $cm The course module.
     * @param \context_module $context The module context.
     * @param \stdClass $vrroom The vrroom row.
     * @param string $documentjson The JSON vrroom-editdoc/1 document.
     * @return array [scenes as get_scenes() returns them, graph]
     * @throws \moodle_exception erroreditorinvalid and the other refusals of save()
     */
    public static function draft(\cm_info $cm, \context_module $context, \stdClass $vrroom, string $documentjson): array {
        $document = self::parse_document($documentjson);
        if (is_array($document['scenes'] ?? null)) {
            // Before any room is read: another activity's room package is not this draft's to preview.
            self::refuse_foreign_rooms($document['scenes'], (int)$vrroom->id);
            foreach ($document['scenes'] as $i => $scene) {
                if (is_array($scene) && is_array($scene['environment'] ?? null)) {
                    $document['scenes'][$i]['environment'] = environment_registry::with_current_bounds($scene['environment']);
                }
            }
        }
        [$scenes, $graph] = self::check_document(
            $cm,
            $context,
            $vrroom,
            $document,
            instance_manager::get_scenes((int)$vrroom->id)
        );
        $stored = [];
        foreach ($scenes as $scene) {
            // As a stored room reads back (instance_manager apply_compiled(), get_scenes()).
            $stored[] = json_decode(json_encode(instance_manager::physics_objects($scene)), true);
        }
        return [$stored, $graph];
    }

    /**
     * The part of save() that runs under the activity's lock: the revision check, validation and the write.
     *
     * @param \cm_info $cm The course module.
     * @param \context_module $context The module context.
     * @param \stdClass $vrroom The vrroom row, freshly read.
     * @param array $document The decoded document (schema already checked).
     * @return array [graph version after, graph version before, whether the rooms changed, saved scenes, customised time]
     * @throws \moodle_exception As save().
     */
    private static function validate_and_store(\cm_info $cm, \context_module $context, \stdClass $vrroom, array $document): array {
        global $DB;

        // 2. Nobody saved since this document was loaded.
        $revisionbefore = self::revision($vrroom, $context);
        if (!is_string($document['revision'] ?? null) || !hash_equals($revisionbefore, $document['revision'])) {
            throw new \moodle_exception('erroreditorconflict', 'mod_vrroom');
        }

        // 3. to 6. Rooms, tasks, question bindings, and that they agree.
        $stored = instance_manager::get_scenes((int)$vrroom->id);
        self::refuse_gone_rooms(is_array($document['scenes'] ?? null) ? $document['scenes'] : [], $stored);
        [$scenes, $graph, $bindings] = self::check_document($cm, $context, $vrroom, $document, $stored);
        self::check_open_attempts($vrroom, $scenes, $stored, $context);

        // 7. Store.
        $scenesbefore = self::scene_signature((int)$vrroom->id);
        $versionbefore = (int)$vrroom->graphversion;
        $customised = (int)($vrroom->customised ?? 0);
        $now = time();

        $transaction = $DB->start_delegated_transaction();
        try {
            $version = instance_manager::apply_compiled($vrroom, $context, new compiled_activity($scenes, $graph, $bindings));
            // Only a save that changed the rooms, the tasks or the questions customises the room (and
            // so locks the template); saving what was loaded leaves the activity as it was.
            if (self::revision($vrroom, $context) !== $revisionbefore) {
                $customised = $customised > 0 ? $customised : $now;
                $DB->set_field('vrroom', 'customised', $customised, ['id' => $vrroom->id]);
                $DB->set_field('vrroom', 'timemodified', $now, ['id' => $vrroom->id]);
                $vrroom->customised = $customised;
                $vrroom->timemodified = $now;
            }
            $transaction->allow_commit();
        } catch (\Throwable $e) {
            $transaction->rollback($e);
        }

        return [$version, $versionbefore, self::scene_signature((int)$vrroom->id) !== $scenesbefore, $scenes, $customised];
    }

    /**
     * The cross-check's problems in full, for a caller that reports them itself (a world import, world_importer):
     * each with its teacher-facing message (naming the task), its developer English and the missing id when there is one.
     *
     * @param array $scenes Valid decoded scene documents.
     * @param array $graph Valid decoded graph.
     * @param array|null $bindings Clean bindings, each with 'slot' (null: questions are not checked).
     * @param \context|null $context Context to format names in.
     * @param int $vrroomid The activity: whose exhibit packages a room may name, with the site library's (0: those only).
     * @return array[] Each ['debug' => string, 'message' => string, 'missing' => string|null]; [] = consistent.
     */
    public static function cross_check_details(
        array $scenes,
        array $graph,
        ?array $bindings,
        ?\context $context = null,
        int $vrroomid = 0
    ): array {
        return self::cross_check_problems($scenes, $graph, $bindings, $context, $vrroomid);
    }

    /**
     * Check that the tasks only refer to things the rooms contain, and that questions line up.
     *
     * @param array $scenes Valid decoded scene documents.
     * @param array $graph Valid decoded graph.
     * @param array $bindings Clean bindings, each with 'slot'.
     * @return string[] Developer English; [] = consistent.
     */
    public static function cross_check(array $scenes, array $graph, array $bindings): array {
        return array_column(self::cross_check_problems($scenes, $graph, $bindings), 'debug');
    }

    /**
     * The problems cross_check() reports, each with a teacher-facing message.
     *
     * @param array $scenes Valid decoded scene documents.
     * @param array $graph Valid decoded graph.
     * @param array|null $bindings Clean bindings, each with 'slot'; null skips the question checks (an older
     *     graph version, whose questions are kept by the attempts that use it).
     * @param \context|null $context Context to format names in; null takes them as plain text.
     * @param int $vrroomid The activity checked: a room may name its exhibit packages and the site library's (0: the site
     *     library's only). Passed, not read from the context: a new activity's course module has no instance yet.
     * @return array[] Each ['debug' => developer English, 'message' => plain-text teacher message,
     *     'missing' => id of the room, zone, object or start point that is not there, or null].
     */
    private static function cross_check_problems(
        array $scenes,
        array $graph,
        ?array $bindings,
        ?\context $context = null,
        int $vrroomid = 0
    ): array {
        $sceneids = [];
        $zones = [];
        $zonesbyscene = [];
        $interactables = [];
        $props = [];
        $plates = [];
        $carryables = [];
        $spawns = [];
        $standsof = [];
        $allzones = [];
        foreach ($scenes as $scene) {
            $sceneid = (string)($scene['id'] ?? '');
            $sceneids[$sceneid] = true;
            $zonesbyscene[$sceneid] = [];
            foreach ($scene['zones'] ?? [] as $zone) {
                $zones[(string)$zone['id']] = true;
                $zonesbyscene[$sceneid][(string)$zone['id']] = true;
            }
            foreach ($scene['interactables'] ?? [] as $item) {
                $interactables[(string)$item['id']] = (string)($item['kind'] ?? '');
                // The stops of a ride along a line, arrived at and left.
                foreach (\mod_vrroom\local\scene\room_lines::event_ids($item) as $eventid) {
                    $interactables[$eventid] ??= 'linestop';
                }
                // An exhibit's parts, marked moments and goals are things a task can name ("look at the outlet valve").
                // Only a package this activity may use (its own, or the site library's): never another's by its id.
                if (($item['kind'] ?? '') === 'exhibit') {
                    foreach (\mod_vrroom\local\packages\exhibit_view::placed_event_ids($item, (int)$vrroomid) as $eventid) {
                        $interactables[$eventid] = $interactables[$eventid] ?? 'exhibitpart';
                    }
                }
            }
            // What hands do with a thing, and what the body does.
            foreach (\mod_vrroom\local\scene\room_actions::event_ids($scene) as $eventid) {
                $interactables[$eventid] ??= 'handle';
            }
            // The places that draw lightning, struck.
            foreach (\mod_vrroom\local\scene\room_strikes::event_ids($scene) as $eventid) {
                $interactables[$eventid] ??= 'strike';
            }
            // The room's own exhibits the scene has no saved copy of: the viewer adds them (scene_formatter), so their
            // readouts can be named too (contract C1).
            foreach (self::unsaved_room_exhibits($scene) as $item) {
                $interactables[$item['id']] = $interactables[$item['id']] ?? 'exhibit';
                foreach (self::builtin_event_ids($item['id'], $item['builtin'], $item['variant'] ?? null) as $eventid) {
                    $interactables[$eventid] = $interactables[$eventid] ?? 'exhibitpart';
                }
            }
            // A character is something to talk to: "talk to X" is an interact objective on its id (the room's example
            // people while the scene has none of its own).
            foreach (\mod_vrroom\local\scene\room_characters::of($scene) as $character) {
                if (is_array($character) && isset($character['id'])) {
                    $interactables[(string)$character['id']] = 'character';
                    // Each ending of their conversation: "reach this ending" is an interact objective on
                    // '<character id>-<ending>' (runtime characters.js records it so).
                    foreach (self::dialogue_endings($character['dialogue'] ?? null) as $ending) {
                        $interactables[$character['id'] . '-' . $ending] = 'characterending';
                    }
                    // What a reply counts as while the talk goes on: a rule may wait for it.
                    foreach (\mod_vrroom\local\scene\counted::names($character) as $name) {
                        $interactables[$character['id'] . '-' . $name] ??= 'charactercounted';
                    }
                }
            }
            foreach ($scene['props'] ?? [] as $prop) {
                $props[(string)$prop['id']] = true;
                // A floor plate is pressed for everyone present: "press the plate" is an interact objective on its id
                // (xapi handler: a prop with physics.plate is a known object). Not something to collect.
                if (is_array($prop['physics'] ?? null) && isset($prop['physics']['plate'])) {
                    $plates[(string)$prop['id']] = true;
                } else if (is_array($prop['physics'] ?? null) && scene_validator::carryable($prop['physics'])) {
                    // A thing to pick up and carry (the logs for the fire) is something to collect.
                    $carryables[(string)$prop['id']] = true;
                }
            }
            foreach ($scene['spawn'] ?? [] as $spawn) {
                $spawns[(string)$spawn['id']] = true;
            }
            $allzones = array_merge($allzones, array_column($scene['zones'] ?? [], 'id'));
            // Where a rule may move each person of the room: its start points and its zones.
            $stands = array_column(array_merge($scene['spawn'] ?? [], $scene['zones'] ?? []), 'id');
            foreach (\mod_vrroom\local\scene\room_characters::of($scene) as $character) {
                if (is_array($character) && isset($character['id'])) {
                    $standsof[(string)$character['id']] = array_fill_keys(array_map('strval', $stands), true);
                }
            }
        }
        $objectives = is_array($graph['objectives'] ?? null) ? $graph['objectives'] : [];
        // An action that asks for a card of a random order is checked with what each card has.
        $rules = \mod_vrroom\local\graph\shuffles::spelled_out($graph)['rules'] ?? [];
        $rules = is_array($rules) ? $rules : [];
        // Who walks with the visitor can be left in any room.
        $anywhere = array_fill_keys(array_map('strval', array_merge(array_keys($spawns), $allzones)), true);
        foreach (\mod_vrroom\local\scene\room_characters::companions($scenes, $rules) as $who) {
            if (isset($standsof[$who])) {
                $standsof[$who] = $anywhere;
            }
        }
        $problems = [];
        $add = function (string $debug, string $key, $a = null, ?string $missing = null) use (&$problems): void {
            $problems[] = ['debug' => $debug, 'message' => get_string($key, 'mod_vrroom', $a), 'missing' => $missing];
        };
        $title = fn(array $objective): string => self::label($objective['title'] ?? '', $context);

        // Questions asked in a talk: each is a question of the activity's tasks.
        $slots = [];
        foreach ($objectives as $objective) {
            if (($objective['type'] ?? null) === 'answer_question') {
                $slots[(string)($objective['slot'] ?? '')] = true;
            }
        }
        foreach ($scenes as $scene) {
            foreach (\mod_vrroom\local\scene\room_characters::of($scene) as $character) {
                foreach (is_array($character) ? $character['dialogue']['lines'] ?? [] : [] as $lineid => $line) {
                    if (isset($line['asks']) && !isset($slots[(string)$line['asks']])) {
                        $add(
                            "the line \"{$lineid}\" of \"{$character['id']}\" asks slot {$line['asks']}, which no task has",
                            'erroreditorlineasks',
                            self::label($character['name'] ?? '', $context)
                        );
                    }
                }
            }
        }

        // What an exhibit's goal waits for: without it neither that goal nor those after it can ever be reached.
        foreach ($scenes as $scene) {
            foreach ($scene['interactables'] ?? [] as $item) {
                foreach (is_array($item['goals'] ?? null) ? $item['goals'] : [] as $goal) {
                    $asked = $goal['asked'] ?? null;
                    if ($asked === null || isset($interactables[$asked]) || isset($plates[$asked]) || isset($props[$asked])) {
                        continue;
                    }
                    $add(
                        "the goal \"{$goal['id']}\" of \"{$item['id']}\" waits for \"{$asked}\", which is nothing in any room",
                        'erroreditorgoalasked',
                        (object)['exhibit' => self::label($item['name'] ?? $item['id'], $context), 'asked' => s($asked)]
                    );
                }
            }
        }

        // Zones of visit_zone objectives.
        foreach ($objectives as $k => $objective) {
            if (($objective['type'] ?? null) !== 'visit_zone') {
                continue;
            }
            $zone = (string)($objective['zone'] ?? '');
            $scene = $objective['scene'] ?? null;
            if ($scene !== null && $scene !== '') {
                if (!isset($zonesbyscene[(string)$scene][$zone])) {
                    $add(
                        "objectives[{$k}].zone \"{$zone}\" is not a zone of room \"{$scene}\"",
                        'erroreditorobjectivezone',
                        $title($objective),
                        $zone
                    );
                }
            } else if (!isset($zones[$zone])) {
                $add(
                    "objectives[{$k}].zone \"{$zone}\" is not a zone of any room",
                    'erroreditorobjectivezone',
                    $title($objective),
                    $zone
                );
            }
        }

        // Objects of interact and collect objectives.
        foreach ($objectives as $k => $objective) {
            $type = $objective['type'] ?? null;
            if ($type === 'interact') {
                $target = (string)($objective['target'] ?? '');
                if (!isset($interactables[$target]) && !isset($plates[$target])) {
                    $add(
                        "objectives[{$k}].target \"{$target}\" is not an object in any room",
                        'erroreditorobjectivetarget',
                        $title($objective),
                        $target
                    );
                }
            } else if ($type === 'collect') {
                foreach ($objective['targets'] ?? [] as $j => $target) {
                    if (!isset($interactables[(string)$target]) && !isset($carryables[(string)$target])) {
                        $add(
                            "objectives[{$k}].targets[{$j}] \"{$target}\" is not an object in any room",
                            'erroreditorobjectivetarget',
                            $title($objective),
                            (string)$target
                        );
                    }
                }
            }
        }

        // What can be hidden, shown and hidden again: things, blocks, tasks (out of the student's list until a rule shows
        // them), zones (out of play) and meters (not shown).
        $hideable = $interactables + $props + $zones;
        foreach (array_merge($objectives, is_array($graph['meters'] ?? null) ? $graph['meters'] : []) as $entry) {
            $hideable[(string)($entry['id'] ?? '')] = true;
        }
        foreach ($graph['hidden'] ?? [] as $k => $id) {
            if (!isset($hideable[(string)$id])) {
                $add("hidden[{$k}] \"{$id}\" is not an object or block in any room", 'erroreditorhiddenmissing', null, (string)$id);
            }
        }
        foreach (\mod_vrroom\local\graph\shuffles::of($graph) as $id => $shuffle) {
            foreach (array_merge([], ...array_column($shuffle['cards'], 'shows')) as $shown) {
                if (!isset($hideable[$shown])) {
                    $add("shuffle \"{$id}\" shows \"{$shown}\", which is in no room", 'erroreditorshuffleshows', $shown, $shown);
                }
            }
        }
        foreach ($rules as $k => $rule) {
            foreach ($rule['actions'] ?? [] as $a => $action) {
                $do = $action['do'] ?? null;
                $target = (string)($action['target'] ?? '');
                if (($do === 'show' || $do === 'hide') && !isset($hideable[$target])) {
                    $add(
                        "rules[{$k}].actions[{$a}].target \"{$target}\" is not an object or block in any room",
                        'erroreditorruleobject',
                        $k + 1,
                        $target
                    );
                }
            }
        }

        // Items given, taken back and shown (DESIGN-carry-and-show §2): items a room declares.
        $items = \mod_vrroom\local\scene\room_items::of_scenes($scenes);
        foreach ($rules as $k => $rule) {
            foreach ($rule['actions'] ?? [] as $a => $action) {
                $do = $action['do'] ?? null;
                $item = (string)($action['item'] ?? '');
                if (in_array($do, ['give', 'take', 'show_item'], true) && !isset($items[$item])) {
                    $add(
                        "rules[{$k}].actions[{$a}].item \"{$item}\" is not an item of any room",
                        'erroreditorruleitem',
                        $k + 1,
                        $item
                    );
                }
                $kept = $do === 'start_again' ? ($action['keep']['items'] ?? null) : null;
                foreach (is_array($kept) ? $kept : [] as $item) {
                    if (!isset($items[(string)$item])) {
                        $add(
                            "rules[{$k}].actions[{$a}].keep.items \"{$item}\" is not an item of any room",
                            'erroreditorruleitem',
                            $k + 1,
                            (string)$item
                        );
                    }
                }
            }
        }

        // A ride along a line sent to a stop: one of its own.
        foreach ($rules as $k => $rule) {
            foreach ($rule['actions'] ?? [] as $a => $action) {
                $ride = (string)($action['object'] ?? '');
                $stop = (string)($action['stop'] ?? '');
                $event = \mod_vrroom\local\packages\exhibit_view::event_id($ride, 'at', $stop);
                if (($action['do'] ?? null) === 'ride' && ($interactables[$event] ?? null) !== 'linestop') {
                    $add(
                        "rules[{$k}].actions[{$a}]: \"{$ride}\" has no stop \"{$stop}\"",
                        'erroreditorruleride',
                        $k + 1,
                        isset($interactables[$ride]) ? $stop : $ride
                    );
                }
            }
        }

        // Lightning called, or drawn, by a place of the rooms.
        foreach ($rules as $k => $rule) {
            foreach ($rule['actions'] ?? [] as $a => $action) {
                $target = (string)($action['target'] ?? '');
                $event = \mod_vrroom\local\scene\room_strikes::event_id($target);
                if (in_array($action['do'] ?? null, ['strike', 'draw'], true) && ($interactables[$event] ?? null) !== 'strike') {
                    $add(
                        "rules[{$k}].actions[{$a}].target \"{$target}\" is no place that draws lightning",
                        'erroreditorrulestrike',
                        $k + 1,
                        $target
                    );
                }
            }
        }

        // A room made dark or light.
        foreach ($rules as $k => $rule) {
            foreach ($rule['actions'] ?? [] as $a => $action) {
                $id = (string)($action['scene'] ?? '');
                if (($action['do'] ?? null) === 'dark' && $id !== '' && !isset($sceneids[$id])) {
                    $add(
                        "rules[{$k}].actions[{$a}].scene \"{$id}\" is not a room of this activity",
                        'erroreditorruledark',
                        $k + 1,
                        $id
                    );
                }
            }
        }

        // Media to play.
        foreach ($rules as $k => $rule) {
            foreach ($rule['actions'] ?? [] as $a => $action) {
                if (($action['do'] ?? null) !== 'play_media') {
                    continue;
                }
                $target = (string)($action['target'] ?? '');
                if (($interactables[$target] ?? null) !== 'media') {
                    $add(
                        "rules[{$k}].actions[{$a}].target \"{$target}\" is not an audio or video object",
                        'erroreditorrulemedia',
                        $k + 1,
                        isset($interactables[$target]) ? null : $target
                    );
                }
            }
        }

        // Whom an action waits for (after), whom a line is said to (to), and from or to where, or as whom, somebody comes or
        // goes on foot (by).
        foreach ($rules as $k => $rule) {
            foreach ($rule['actions'] ?? [] as $a => $action) {
                $by = array_key_exists('by', $action) ? (string)$action['by'] : null;
                $who = (string)($action['target'] ?? '');
                // Who shows up may be the person they were until now, in the same room.
                $was = $by !== null && ($action['do'] ?? null) === 'show' && isset($standsof[$by], $standsof[$who])
                    && $standsof[$by] === $standsof[$who];
                $wrong = $by !== null && !$was && !isset($standsof[$who][$by]) ? (isset($standsof[$who]) ? $by : $who) : null;
                if ($wrong === null && array_key_exists('after', $action) && !isset($standsof[(string)$action['after']])) {
                    $wrong = (string)$action['after'];
                }
                if (
                    $wrong === null && ($action['do'] ?? null) === 'say' && array_key_exists('to', $action)
                        && !isset($standsof[(string)$action['to']])
                ) {
                    $wrong = (string)$action['to'];
                }
                if ($wrong !== null) {
                    $add(
                        "rules[{$k}].actions[{$a}]: \"{$wrong}\" is no person, start point or zone it can mean",
                        'erroreditorrulemoveperson',
                        $k + 1,
                        $wrong
                    );
                }
            }
        }

        // Teleport targets.
        foreach ($rules as $k => $rule) {
            foreach ($rule['actions'] ?? [] as $a => $action) {
                if (!in_array($action['do'] ?? null, ['teleport', 'start_again'], true)) {
                    continue;
                }
                $target = (string)($action['target'] ?? '');
                if ($action['do'] === 'teleport' && array_key_exists('character', $action)) {
                    $who = (string)$action['character'];
                    $along = in_array($target, [graph_validator::WITH, graph_validator::HOME], true) && isset($standsof[$who]);
                    if (!$along && !isset($standsof[$who][$target])) {
                        $add(
                            "rules[{$k}].actions[{$a}] moves \"{$who}\" to \"{$target}\", which is not a start point or zone of"
                                . " a room with that person",
                            'erroreditorrulemoveperson',
                            $k + 1,
                            isset($standsof[$who]) ? $target : $who
                        );
                    }
                    continue;
                }
                if (!isset($spawns[$target])) {
                    $add(
                        "rules[{$k}].actions[{$a}].target \"{$target}\" is not a start point of any room",
                        'erroreditorruleteleport',
                        $k + 1,
                        $target
                    );
                }
            }
        }

        // Event triggers naming a zone, an object or a room.
        foreach ($rules as $k => $rule) {
            $on = $rule['on'] ?? null;
            if (!is_array($on) || ($on['on'] ?? null) !== 'event' || !isset($on['id']) || $on['id'] === null) {
                continue;
            }
            $id = (string)$on['id'];
            $type = $on['type'] ?? null;
            if ($type === 'zone' && !isset($zones[$id])) {
                $add("rules[{$k}].on.id \"{$id}\" is not a zone of any room", 'erroreditorruletrigger', $k + 1, $id);
            } else if ($type === 'object' && !isset($interactables[$id])) {
                $add("rules[{$k}].on.id \"{$id}\" is not an object in any room", 'erroreditorruletrigger', $k + 1, $id);
            } else if ($type === 'scene' && !isset($sceneids[$id])) {
                $add("rules[{$k}].on.id \"{$id}\" is not a room of this activity", 'erroreditorruletrigger', $k + 1, $id);
            }
        }

        if ($bindings === null) {
            return $problems;
        }

        // Question slots: one binding per answer_question objective, and nothing else.
        $objectiveslots = [];
        foreach ($objectives as $objective) {
            if (($objective['type'] ?? null) === 'answer_question') {
                $objectiveslots[(int)$objective['slot']] = $objective;
            }
        }
        $bindingslots = [];
        foreach ($bindings as $binding) {
            $bindingslots[(int)$binding['slot']] = true;
        }
        foreach ($objectiveslots as $slot => $objective) {
            if (!isset($bindingslots[$slot])) {
                $add("question slot {$slot} has no question", 'erroreditorslotnoquestion', $title($objective));
            }
        }
        foreach (array_keys($bindingslots) as $slot) {
            if (!isset($objectiveslots[$slot])) {
                $add("question slot {$slot} is bound but no objective answers it", 'erroreditorslotunused');
            }
        }

        // Questions opened by information points.
        foreach ($scenes as $i => $scene) {
            foreach ($scene['interactables'] ?? [] as $j => $item) {
                $question = $item['content']['question'] ?? null;
                if ($question !== null && !isset($objectiveslots[(int)$question])) {
                    $add(
                        "scenes[{$i}].interactables[{$j}].content.question names slot {$question}, which no objective answers",
                        'erroreditorinfoquestion',
                        self::label($item['name'] ?? '', $context)
                    );
                }
            }
        }

        return $problems;
    }

    /**
     * Refuse rooms that the task graph of an attempt in progress still needs.
     *
     * Rooms are not versioned: an attempt keeps the graph version it started with, but plays in the
     * rooms as they are now. Every graph version that an attempt in progress (whose time has not run
     * out) uses must still find its zones, objects and start points in the new rooms.
     *
     * @param \stdClass $vrroom The vrroom row.
     * @param array $scenes The new rooms, validated.
     * @param array $stored The rooms as stored before this save (for the names of what is gone).
     * @param \context_module $context The module context.
     * @throws \moodle_exception erroreditorinvalid naming what is missing and how many students need it.
     */
    private static function check_open_attempts(\stdClass $vrroom, array $scenes, array $stored, \context_module $context): void {
        global $DB;

        $versions = $DB->get_records_sql_menu(
            'SELECT graphversion, COUNT(DISTINCT userid) AS students
               FROM {vrroom_attempts}
              WHERE vrroomid = :vrroomid AND state = :state AND (timedue = 0 OR timedue > :now)
           GROUP BY graphversion',
            ['vrroomid' => $vrroom->id, 'state' => attempt_manager::STATE_INPROGRESS, 'now' => time()]
        );
        $needs = [];
        $first = null;
        foreach ($versions as $version => $students) {
            try {
                $graph = instance_manager::get_graph((int)$vrroom->id, (int)$version);
            } catch (\moodle_exception $e) {
                continue;
            }
            $missing = [];
            foreach (self::cross_check_problems($scenes, $graph, null, $context, (int)$vrroom->id) as $problem) {
                if ($problem['missing'] === null || isset($missing[$problem['missing']])) {
                    continue;
                }
                $missing[$problem['missing']] = $problem;
                $needs[$problem['missing']] = ($needs[$problem['missing']] ?? 0) + (int)$students;
                $first = $first ?? $problem;
            }
        }
        if ($first === null) {
            return;
        }

        // Name what is gone by its name in the stored rooms, else by the objective that uses it.
        $name = self::item_names($stored, $context)[$first['missing']] ?? null;
        if ($name === null) {
            $name = self::item_names($scenes, $context)[$first['missing']] ?? null;
        }
        $a = (object)['count' => $needs[$first['missing']], 'name' => $name ?? get_string('erroreditorunnamed', 'mod_vrroom')];
        throw new \moodle_exception(
            'erroreditorinvalid',
            'mod_vrroom',
            '',
            self::message(get_string($a->count === 1 ? 'erroreditorinprogressone' : 'erroreditorinprogress', 'mod_vrroom', $a)),
            'attempts in progress: ' . $first['debug']
        );
    }

    /**
     * The heights of a room's floors where walkers' feet are: 0, and each level of a room pack room with levels.
     *
     * @param mixed $environment The scene's environment.
     * @return float[]
     */
    private static function floor_heights($environment): array {
        $floors = [0.0];
        if (
            is_array($environment) && ($environment['type'] ?? '') === 'pack' && is_string($environment['pack'] ?? null)
                && is_string($environment['room'] ?? null)
        ) {
            $def = environment_registry::get_pack_room($environment['pack'], $environment['room']);
            foreach ($def['levels'] ?? [] as $level) {
                $floors[] = (float)$level['y'];
            }
        }
        return array_values(array_unique($floors, SORT_REGULAR));
    }

    /**
     * Refuse start points and zone centres outside the walkable area of their room.
     *
     * The walkable area is what the viewer clamps the student to (scene_validator::walkable_bounds()).
     * Rooms whose area is not known (an uploaded room model without stored bounds) are not checked, nor
     * are 360° photo rooms (their area is the zero box at the centre).
     * A start point or zone that is stored outside already, in a room whose area did not change, is
     * left alone, so that rooms saved before this check stay editable.
     *
     * @param array $scenes The new rooms, validated.
     * @param array $stored The rooms as stored before this save.
     * @param \context_module $context The module context.
     * @throws \moodle_exception erroreditorinvalid naming the start point or zone.
     */
    private static function check_bounds(array $scenes, array $stored, \context_module $context): void {
        $before = [];
        foreach ($stored as $scene) {
            if (!is_array($scene) || !is_string($scene['id'] ?? null)) {
                continue;
            }
            $positions = [];
            foreach ($scene['spawn'] ?? [] as $spawn) {
                $positions['spawn'][(string)($spawn['id'] ?? '')] = $spawn['position'] ?? null;
            }
            foreach ($scene['zones'] ?? [] as $zone) {
                $positions['zones'][(string)($zone['id'] ?? '')] = $zone['center'] ?? null;
            }
            $before[$scene['id']] = [
                'bounds' => scene_validator::walkable_bounds($scene['environment'] ?? null),
                'positions' => $positions,
            ];
        }

        foreach ($scenes as $i => $scene) {
            $bounds = scene_validator::walkable_bounds($scene['environment']);
            // Unknown, or the zero box of a 360° photo room (nobody walks there, so nothing is outside).
            if ($bounds === null || ($bounds['min'] == [0.0, 0.0, 0.0] && $bounds['max'] == [0.0, 0.0, 0.0])) {
                continue;
            }
            $old = $before[$scene['id']] ?? null;
            $samearea = $old !== null && $old['bounds'] == $bounds;
            $room = self::label($scene['name'], $context);
            $floors = self::floor_heights($scene['environment']);
            foreach (['spawn' => 'position', 'zones' => 'center'] as $list => $key) {
                foreach ($scene[$list] ?? [] as $j => $item) {
                    // The 3D room tests the walker's feet (on one of the room's floors) against a zone, so a zone must
                    // reach a floor.
                    $reachesfloor = $list !== 'zones';
                    foreach ($floors as $floor) {
                        $reachesfloor = $reachesfloor || abs((float)($item[$key][1] ?? 0) - $floor)
                            <= abs((float)($item['size'][1] ?? 0)) / 2 + 1e-6;
                    }
                    if ($reachesfloor && scene_validator::inside_bounds($item[$key], $bounds)) {
                        continue;
                    }
                    if ($samearea && ($old['positions'][$list][$item['id']] ?? null) == $item[$key]) {
                        continue;
                    }
                    $name = trim(self::plain_label(format_string((string)($item['name'] ?? ''), true, ['context' => $context])));
                    $stringkey = ($list === 'spawn' ? 'erroreditorspawnoutside' : 'erroreditorzoneoutside')
                        . ($name === '' ? 'unnamed' : '');
                    throw new \moodle_exception(
                        'erroreditorinvalid',
                        'mod_vrroom',
                        '',
                        self::message(get_string($stringkey, 'mod_vrroom', (object)['name' => $name, 'room' => $room])),
                        "scenes[{$i}].{$list}[{$j}].{$key} is outside environment bounds"
                    );
                }
            }
        }
    }

    /**
     * A teacher-facing message for the scene validator errors that editing can cause.
     *
     * Most validator errors describe a document the editor never sends; those keep the developer
     * message. The ones a teacher can reach (too many rooms or objects, a room without a start point,
     * a portal into a deleted room) are explained with the names of the rooms and objects.
     *
     * Other plugins that store rooms (the virtual tour assignment submission) use it for their own saves.
     *
     * @param array $scenes The rooms as sent.
     * @param \context $context Context to format names in.
     * @return string|null Plain-text message, or null when none of these is the problem.
     */
    public static function scene_set_problem(array $scenes, \context $context): ?string {
        if (!array_is_list($scenes) || count($scenes) < 1) {
            return get_string('erroreditornorooms', 'mod_vrroom');
        }
        $spawnsbyscene = [];
        foreach ($scenes as $scene) {
            if (!is_array($scene) || !is_string($scene['id'] ?? null)) {
                continue;
            }
            foreach (is_array($scene['spawn'] ?? null) ? $scene['spawn'] : [] as $spawn) {
                if (is_array($spawn) && is_string($spawn['id'] ?? null)) {
                    $spawnsbyscene[$scene['id']][$spawn['id']] = true;
                }
            }
        }
        foreach ($scenes as $scene) {
            if (!is_array($scene)) {
                continue;
            }
            $room = self::label($scene['name'] ?? '', $context);
            if (!is_array($scene['spawn'] ?? null) || count($scene['spawn']) < 1) {
                return get_string('erroreditornospawn', 'mod_vrroom', $room);
            }
            $items = is_array($scene['interactables'] ?? null) ? $scene['interactables'] : [];
            foreach ($items as $item) {
                if (!is_array($item) || ($item['kind'] ?? null) !== 'portal') {
                    continue;
                }
                $target = is_array($item['target'] ?? null) ? $item['target'] : [];
                $targetscene = $target['scene'] ?? null;
                $targetspawn = $target['spawn'] ?? null;
                if (!is_string($targetscene) || !is_string($targetspawn) || !isset($spawnsbyscene[$targetscene][$targetspawn])) {
                    $a = (object)['name' => self::label($item['name'] ?? '', $context), 'room' => $room];
                    return get_string('erroreditorportaltarget', 'mod_vrroom', $a);
                }
            }
        }
        return null;
    }

    /**
     * A teacher-facing message for a 360° photo that panorama::check() refused.
     *
     * @param array $scene The room whose photo it is.
     * @param string $problem The string identifier panorama::check() returned.
     * @param \context $context Context to format the room name in.
     * @return string Plain text.
     */
    public static function panorama_problem(array $scene, string $problem, \context $context): string {
        $a = (object)[
            'room' => self::label($scene['name'] ?? '', $context),
            'problem' => panorama::message($problem),
        ];
        return get_string('erroreditorpanorama', 'mod_vrroom', $a);
    }

    /**
     * Names of every start point, zone, block and object of a set of rooms, and of the rooms.
     *
     * @param array $scenes Decoded scene documents.
     * @param \context $context Context to format names in.
     * @return string[] id => plain-text name (unnamed things are left out).
     */
    private static function item_names(array $scenes, \context $context): array {
        $names = [];
        foreach ($scenes as $scene) {
            if (!is_array($scene)) {
                continue;
            }
            $lists = [[$scene]];
            foreach (['spawn', 'zones', 'props', 'interactables'] as $list) {
                $lists[] = is_array($scene[$list] ?? null) ? $scene[$list] : [];
            }
            foreach ($lists as $list) {
                foreach ($list as $item) {
                    if (!is_array($item) || !is_string($item['id'] ?? null) || !is_string($item['name'] ?? null)) {
                        continue;
                    }
                    $name = trim(self::plain_label(format_string($item['name'], true, ['context' => $context])));
                    if ($name !== '') {
                        $names[$item['id']] = $name;
                    }
                }
            }
        }
        return $names;
    }

    /**
     * A name for a teacher-facing message: plain text, or "(no name)" when empty.
     *
     * @param mixed $name The stored name (may hold HTML or multi-language spans).
     * @param \context|null $context Context to format it in; null takes it as plain text.
     * @return string
     */
    private static function label($name, ?\context $context): string {
        $name = is_string($name) ? $name : '';
        if ($context !== null) {
            $name = format_string($name, true, ['context' => $context]);
        }
        $name = trim(self::plain_label($name));
        return $name !== '' ? $name : get_string('erroreditorunnamed', 'mod_vrroom');
    }

    /**
     * Whether a stored file is binary glTF 2.0: the "glTF" magic, version 2 and a length that fits the file.
     *
     * The room editor uses this for 3D models and room models. Uploads should be checked with it as well,
     * so that a renamed file is refused when it is added and not only when the room is saved.
     *
     * @param \stored_file $file The file.
     * @return bool
     */
    public static function is_glb(\stored_file $file): bool {
        $size = (int)$file->get_filesize();
        if ($size < 12) {
            return false;
        }
        try {
            $handle = $file->get_content_file_handle();
        } catch (\Throwable $e) {
            return false;
        }
        if (!$handle) {
            return false;
        }
        $header = fread($handle, 12);
        fclose($handle);
        if (!is_string($header) || strlen($header) !== 12) {
            return false;
        }
        $values = unpack('a4magic/Vversion/Vlength', $header);
        if (!($values['magic'] === 'glTF' && $values['version'] === 2 && $values['length'] >= 12 && $values['length'] <= $size)) {
            return false;
        }
        return self::glb_problem($file) === null;
    }

    /**
     * What makes a GLB file unsafe or unshowable, or null: data outside the file (an external or data URI, which every
     * student's browser would fetch), a required extension VR room cannot decode (Draco, Meshopt, KTX2: with the fix),
     * too many extras (glb_inspector, the same checks as a room package's models).
     *
     * @param \stored_file $file The file.
     * @return string|null The first reason: plain text that quotes the file (its name, names in it). Whoever shows it as
     *     HTML escapes it, once: a form's errors and an exception's message are HTML.
     */
    public static function glb_problem(\stored_file $file): ?string {
        $path = make_request_directory() . '/model.glb';
        $file->copy_content_to($path);
        $errors = \mod_vrroom\local\packages\glb_inspector::inspect($path)['errors'];
        return $errors ? $file->get_filename() . ' ' . $errors[0] : null;
    }

    /**
     * The file references of a set of rooms that must be GLB models: room models, 3D models and grabbables with a model.
     *
     * @param array $scenes Valid decoded scene documents.
     * @return array[] File references.
     */
    public static function model_refs(array $scenes): array {
        $refs = [];
        foreach ($scenes as $scene) {
            if (($scene['environment']['type'] ?? null) === 'model' && is_array($scene['environment']['file'] ?? null)) {
                $refs[] = $scene['environment']['file'];
            }
            foreach ($scene['interactables'] ?? [] as $item) {
                if (in_array($item['kind'] ?? null, ['model', 'grabbable'], true) && is_array($item['file'] ?? null)) {
                    $refs[] = $item['file'];
                }
            }
        }
        return $refs;
    }

    /**
     * Every file of the areas the editor can use.
     *
     * The smaller copies of 360° photos (in variants/ folders) are never listed. An image that has
     * such copies, that is in the environment area (only 360° photos are uploaded there) or that is
     * at least 1.5 times as wide as it is high, is marked 'panorama' => true (its kind stays image).
     *
     * @param \context_module $context The module context.
     * @return array[] Each ['area', 'itemid', 'filepath', 'filename', 'url', 'mimetype', 'kind', 'filesize'],
     *     plus 'panorama' => true for a 360° photo, and its 'previewurl' (panorama_preview()) when it has one.
     */
    public static function list_assets(\context_module $context): array {
        $fs = get_file_storage();
        $assets = [];
        foreach (self::AREAS as $area) {
            $files = $fs->get_area_files($context->id, 'mod_vrroom', $area, false, 'itemid, filepath, filename', false);
            // Folders holding smaller copies, by item id and the original's filepath.
            $withvariants = [];
            foreach ($files as $file) {
                if (panorama::is_variant($file)) {
                    $parent = substr($file->get_filepath(), 0, -strlen(panorama::VARIANTS_DIR . '/'));
                    $withvariants[(int)$file->get_itemid()][$parent] = true;
                }
            }
            foreach ($files as $file) {
                if (panorama::is_variant($file)) {
                    continue;
                }
                $entry = self::asset_entry($file);
                if (
                    $entry['kind'] === 'image' && in_array($entry['mimetype'], panorama::IMAGE_MIMETYPES, true)
                        && ($area === 'environment' || isset($withvariants[(int)$file->get_itemid()][$file->get_filepath()])
                            || panorama::has_ratio($file))
                ) {
                    $entry['panorama'] = true;
                    $preview = self::panorama_preview($file);
                    if ($preview !== null) {
                        $entry['previewurl'] = $preview;
                    }
                }
                $assets[] = $entry;
            }
        }
        return $assets;
    }

    /**
     * A picture of a 360° photo small enough for a page (the details panel shows it): its phone-sized copy, or the photo
     * itself when it is no wider than that copy would be (no copy is made then); null for a wider photo without copies.
     *
     * @param \stored_file $file The photo.
     * @return string|null
     */
    private static function panorama_preview(\stored_file $file): ?string {
        $mobile = panorama::find_variants($file)['mobile'];
        if ($mobile === null) {
            $info = panorama::image_info($file);
            if (!is_array($info) || (int)$info['width'] > panorama::mobile_width()) {
                return null;
            }
            $mobile = $file;
        }
        return \moodle_url::make_pluginfile_url(
            $mobile->get_contextid(),
            'mod_vrroom',
            $mobile->get_filearea(),
            $mobile->get_itemid(),
            $mobile->get_filepath(),
            $mobile->get_filename()
        )->out(false);
    }

    /**
     * The editor's description of one stored file.
     *
     * @param \stored_file $file The file.
     * @return array ['area', 'itemid', 'filepath', 'filename', 'url', 'mimetype', 'kind', 'filesize']
     */
    public static function asset_entry(\stored_file $file): array {
        return [
            'area' => $file->get_filearea(),
            'itemid' => (int)$file->get_itemid(),
            'filepath' => $file->get_filepath(),
            'filename' => $file->get_filename(),
            'url' => \moodle_url::make_pluginfile_url(
                $file->get_contextid(),
                'mod_vrroom',
                $file->get_filearea(),
                $file->get_itemid(),
                $file->get_filepath(),
                $file->get_filename()
            )->out(false),
            'mimetype' => (string)$file->get_mimetype(),
            'kind' => self::asset_kind($file->get_filename()),
            'filesize' => (int)$file->get_filesize(),
        ];
    }

    /**
     * The kind of an asset from its file name.
     *
     * @param string $filename The file name.
     * @return string model, image, audio, video or other.
     */
    public static function asset_kind(string $filename): string {
        $extension = \core_text::strtolower(pathinfo($filename, PATHINFO_EXTENSION));
        foreach (self::KIND_EXTENSIONS as $kind => $extensions) {
            if (in_array($extension, $extensions, true)) {
                return $kind;
            }
        }
        return 'other';
    }

    /**
     * The item id for the next editor upload.
     *
     * @param \context_module $context The module context.
     * @return int 1 + the highest item id in the assets area, 1 when it is empty.
     */
    public static function next_asset_itemid(\context_module $context): int {
        global $DB;
        $max = $DB->get_field_sql(
            'SELECT MAX(itemid) FROM {files} WHERE contextid = :contextid AND component = :component AND filearea = :filearea',
            ['contextid' => $context->id, 'component' => 'mod_vrroom', 'filearea' => self::ASSET_AREA]
        );
        return max(0, (int)$max) + 1;
    }

    /**
     * Every file reference in a set of rooms: environment files, interactable files and hotspot media.
     *
     * @param array $scenes Decoded scene documents.
     * @return array[] File references.
     */
    public static function file_refs(array $scenes): array {
        $refs = [];
        foreach ($scenes as $scene) {
            if (!is_array($scene)) {
                continue;
            }
            if (isset($scene['environment']['file']) && is_array($scene['environment']['file'])) {
                $refs[] = $scene['environment']['file'];
            }
            foreach ($scene['interactables'] ?? [] as $item) {
                if (!is_array($item)) {
                    continue;
                }
                if (isset($item['file']) && is_array($item['file'])) {
                    $refs[] = $item['file'];
                }
                foreach ($item['content']['media'] ?? [] as $media) {
                    if (is_array($media)) {
                        $refs[] = $media;
                    }
                }
            }
        }
        return array_values(array_filter($refs, fn($ref): bool => isset($ref['area'], $ref['filename'])));
    }

    /**
     * Largest editor upload in bytes, from the mod_vrroom maxmodelsize setting (MB, default 20).
     *
     * @return int
     */
    public static function get_max_bytes(): int {
        $mb = (int)get_config('mod_vrroom', 'maxmodelsize');
        return ($mb > 0 ? $mb : 20) * 1048576;
    }

    /**
     * Refuse a room in another activity's uploaded room package (pkg<id>): never stored, previewed or checked (the same
     * rule as the room lists); one this site does not have shows as a plain hall. Every reader of a document's rooms
     * calls this first: the save, the draft preview and the story check.
     *
     * @param array $scenes The document's rooms.
     * @param int $vrroomid The activity checked.
     * @throws \moodle_exception erroreditorroompackmissing, naming the room as the document names it
     */
    public static function refuse_foreign_rooms(array $scenes, int $vrroomid): void {
        foreach ($scenes as $scene) {
            $env = is_array($scene) ? ($scene['environment'] ?? null) : null;
            if (
                is_array($env) && ($env['type'] ?? null) === 'pack' && is_string($env['pack'] ?? null)
                    && !environment_registry::pack_owned($env['pack'], $vrroomid)
            ) {
                throw new \moodle_exception(
                    'erroreditorroompackmissing',
                    'mod_vrroom',
                    '',
                    s((string)($scene['name'] ?? $scene['id'] ?? ''))
                );
            }
        }
    }

    /**
     * Refuse surroundings whose uploaded room file is gone, unless the activity was stored with them already (a restored
     * activity, say, which must stay editable).
     *
     * @param array $scenes The rooms to save.
     * @param array $stored The rooms stored now.
     * @throws \moodle_exception erroreditorroomgone
     */
    private static function refuse_gone_rooms(array $scenes, array $stored): void {
        $pack = function ($scene): string {
            $env = is_array($scene) ? ($scene['environment'] ?? null) : null;
            return is_array($env) && ($env['type'] ?? null) === 'pack' && is_string($env['pack'] ?? null) ? $env['pack'] : '';
        };
        $known = array_map($pack, $stored);
        foreach ($scenes as $scene) {
            $name = $pack($scene);
            if (
                preg_match('/^' . environment_registry::PACKAGE_PREFIX . '(\d+)$/', $name, $m)
                    && !in_array($name, $known, true) && !package_store::get((int)$m[1])
            ) {
                throw new \moodle_exception(
                    'erroreditorroomgone',
                    'mod_vrroom',
                    '',
                    s((string)($scene['name'] ?? $scene['id'] ?? ''))
                );
            }
        }
    }

    /**
     * Refuse a placed exhibit whose goals ask for something its simulation does not have (rooms scene_validator has passed).
     *
     * @param array $scenes The rooms.
     * @param int $vrroomid The activity, whose exhibit packages they may use.
     * @throws \moodle_exception erroreditorgoal
     */
    private static function check_goals(array $scenes, int $vrroomid): void {
        foreach ($scenes as $scene) {
            foreach ($scene['interactables'] ?? [] as $item) {
                if (($item['kind'] ?? null) !== 'exhibit' || empty($item['goals'])) {
                    continue;
                }
                if (array_key_exists('builtin', $item)) {
                    $described = exhibit_view::describe_builtin((string)$item['builtin'], $item['variant'] ?? null);
                } else {
                    $row = exhibit_view::package_of($item['package'] ?? null, $vrroomid);
                    $described = $row ? exhibit_view::describe($row) : null;
                }
                // Null: this site does not have the exhibit, and cannot tell.
                $fault = $described ? exhibit_view::goal_fault($item, $described) : null;
                if ($fault !== null) {
                    $names = ['exhibit' => s((string)($item['name'] ?? $item['id'] ?? '')), 'goal' => s($fault)];
                    throw new \moodle_exception('erroreditorgoal', 'mod_vrroom', '', (object)$names);
                }
            }
        }
    }

    /**
     * Copy every site-library room package a document's rooms use into the activity, and point the rooms at the copy.
     *
     * @param array $document The editor document (changed).
     * @param int $vrroomid The activity.
     * @param \context_module $context Its context.
     */
    private static function pin_library_rooms(array &$document, int $vrroomid, \context_module $context): void {
        self::refuse_foreign_rooms(is_array($document['scenes'] ?? null) ? $document['scenes'] : [], $vrroomid);
        foreach ($document['scenes'] ?? [] as $i => $scene) {
            // Exhibits of the library placed in the room: the activity's own copy too.
            foreach (is_array($scene) && is_array($scene['interactables'] ?? null) ? $scene['interactables'] : [] as $j => $item) {
                if (!is_array($item) || ($item['kind'] ?? null) !== 'exhibit') {
                    continue;
                }
                if (array_key_exists('builtin', $item)) {
                    // A room's own exhibit (builtin) has no package to copy.
                    continue;
                }
                $row = \mod_vrroom\local\packages\exhibit_view::package_of($item['package'] ?? null, $vrroomid, true);
                if (!$row) {
                    // Another activity's package, or one deleted since: never stored.
                    throw new \moodle_exception(
                        'erroreditorexhibitmissing',
                        'mod_vrroom',
                        '',
                        s((string)($item['name'] ?? $item['id'] ?? ''))
                    );
                }
                if ((int)$row->vrroomid === 0) {
                    $copy = package_store::copy_to_activity((int)$row->id, $vrroomid, $context);
                    $document['scenes'][$i]['interactables'][$j]['package'] = environment_registry::PACKAGE_PREFIX . $copy;
                }
            }
            $env = is_array($scene) ? ($scene['environment'] ?? null) : null;
            if (
                !is_array($env) || ($env['type'] ?? null) !== 'pack' || !is_string($env['pack'] ?? null)
                    || !is_string($env['room'] ?? null)
            ) {
                continue;
            }
            $libraryid = environment_registry::library_package($env['pack'] . '/' . $env['room']);
            if ($libraryid) {
                $copy = package_store::copy_to_activity($libraryid, $vrroomid, $context);
                $document['scenes'][$i]['environment']['pack'] = environment_registry::PACKAGE_PREFIX . $copy;
            }
        }
    }

    /**
     * The endings of a character's conversation (the ends its replies name), once each.
     *
     * @param mixed $dialogue The character's dialogue.
     * @return string[]
     */
    public static function dialogue_endings($dialogue): array {
        $found = [];
        foreach (is_array($dialogue) && is_array($dialogue['lines'] ?? null) ? $dialogue['lines'] : [] as $line) {
            foreach (is_array($line) && is_array($line['replies'] ?? null) ? $line['replies'] : [] as $reply) {
                if (is_array($reply) && is_string($reply['end'] ?? null) && $reply['end'] !== '') {
                    $found[$reply['end']] = true;
                }
            }
        }
        return array_keys($found);
    }

    /**
     * What the room editor needs of one exhibit package (exhibit_view::describe()).
     *
     * @param \stdClass $row The package.
     * @return array
     */
    public static function client_exhibit(\stdClass $row): array {
        // The room editor (mod/vrroom:manage) also gets the address that downloads the package as it was uploaded.
        return \mod_vrroom\local\packages\exhibit_view::describe($row)
            + ['downloadurl' => \mod_vrroom\local\packages\package_store::download_url($row)->out(false)];
    }

    /**
     * What the room editor needs of one room, by its key (a room just uploaded, for the editor's room list).
     *
     * @param string $key environment key
     * @return array|null
     */
    public static function client_room(string $key): ?array {
        $def = environment_registry::get($key);
        return $def === null ? null : self::client_environment($def);
    }

    /**
     * What the room editor needs of an environment definition (presets keep every presets.json key).
     *
     * Every entry has 'previewurl': the room's preview image URL, or null when it has none.
     *
     * @param array $def definition from environment_registry
     * @return array
     */
    private static function client_environment(array $def): array {
        // An uploaded room package is listed by where it is kept, not by its own group (which would put it next to the
        // built-in room it may be a copy of).
        if (
            str_starts_with((string)($def['pack'] ?? ''), environment_registry::PACKAGE_PREFIX)
                && preg_match('/^' . environment_registry::PACKAGE_PREFIX . '\d+$/', (string)$def['pack'])
        ) {
            $library = environment_registry::library_package($def['pack'] . '/' . ($def['room'] ?? ''));
            $def['group'] = get_string($library ? 'envgroup_library' : 'envgroup_own', 'mod_vrroom');
        }
        if ($def['kind'] === 'preset') {
            unset($def['environment'], $def['missing']);
            $def['previewurl'] = environment_registry::preview_url($def);
            return $def;
        }
        return [
            'kind' => 'pack',
            'pack' => $def['pack'],
            'room' => $def['room'],
            'name' => $def['name'],
            'group' => $def['group'],
            'sky' => $def['sky'],
            'lights' => $def['lights'],
            'disc' => $def['disc'] ?? null,
            'bounds' => $def['bounds'],
            'spawn' => $def['spawn'],
            'url' => $def['url'],
            // How a visitor walks it, so the editor's Walk view walks as the room does: the walk mesh, the floors
            // (with their heights, for the plan's floor chooser), the declared stairs and the walk mesh's cut-back.
            'walk' => $def['walkurl'] ?? null,
            'levels' => self::client_levels($def['levels'] ?? []),
            'stairs' => $def['stairs'] ?? [],
            'walkclear' => (float)($def['walkclear'] ?? 0),
            'previewurl' => $def['previewurl'],
            'credit' => environment_registry::credit_line($def),
            'creditlabel' => get_string('editorenvironmentcredit', 'mod_vrroom', environment_registry::credit_line($def)),
            'slots' => $def['slots'] ?? [],
            // Places a character can stand or sit: the room's role-play sides and seats.
            'spots' => self::character_spots($def),
            // The room's example people (room_characters), shown until a teacher edits the people of the room.
            'characters' => \mod_vrroom\local\scene\room_characters::examples_for(['type' => 'pack', 'pack' => $def['pack'],
                'room' => $def['room']]),
            // The room's example house rules (room_houserules), offered as "Add this room's house rules".
            'houserules' => \mod_vrroom\local\scene\room_houserules::examples_for($def),
            // The room's own role-play places ("Reset to the room's own places" in the editor).
            'roleplaces' => roleplaces::from_room($def['roleplay'] ?? []),
            // The room's creature templates (a teacher chooses how many cats, 0-6, and their coats).
            'creatures' => array_map(
                fn($c) => ['name' => $c['name'], 'kind' => $c['kind'], 'coat' => $c['coat']],
                $def['creatures'] ?? []
            ),
            // The room's own exhibits (contract C1), as the items the editor adds when the room is chosen.
            'exhibits' => self::room_exhibit_items($def),
            // The room's cut-scene camera sets (cameras named cutscene_<set>_<beat>), for a house rule's reset.cameras.
            'camerasets' => self::camera_sets($def['places']['cameras'] ?? []),
            // The room's own props (room_looks), which a thing can be (a model with "prop": the airport's suitcase).
            'props' => array_values(array_map(
                fn($prop) => ['name' => (string)$prop['name']],
                array_filter($def['props'] ?? [], 'is_array')
            )),
            // The figures its people may look like (room_looks): shown in the 3D view and offered with a person's clothes.
            'figures' => $def['figures'] ?? [],
            // The room's live text screens (room_screens): their names and what each says when no scene changes it,
            // for the story editor's screens (DESIGN-story-editor.md stage 4).
            'screens' => array_map(
                fn($screen) => ['name' => (string)$screen['name'], 'today' => $screen['today'] ?? null],
                $def['screens'] ?? []
            ),
            // The weathers the room declares (contract C5), by name: those a rule's weather action may turn to
            // (DESIGN-weather-moods stage 4; clear is always possible and not listed).
            'weathers' => array_values(array_map(fn($weather) => (string)$weather['name'], $def['weathers'] ?? [])),
        ];
    }

    /** @var array<string, array> A validator's list => [the item's lang string, its name key, field => label string]. */
    private const ITEM_FIELDS = [
        'characters' => ['erroreditoritem_person', 'name', ['name' => 'editorcharactername', 'look' => 'editorcharactercostume',
            'place' => 'editorcharacterplace', 'routine' => 'editorroutine', 'dialogue' => 'editorcharacterline',
            'passing' => 'editorcharacterpassing']],
        'houserules' => ['erroreditoritem_houserule', 'name', ['name' => 'editorhouserulename', 'zone' => 'editorhouserulezone',
            'from' => 'storyhouserulefrom', 'until' => 'editorhouseruleuntil', 'enforcers' => 'editorhouseruleenforcers',
            'strikes' => 'editorhouserulestrikes', 'reset' => 'editorhouseruleshow']],
        'interactables' => ['erroreditoritem_thing', 'name', ['name' => 'editorname']],
        'zones' => ['erroreditoritem_zone', 'name', ['name' => 'editorname']],
        'spawn' => ['erroreditoritem_spawn', 'name', ['name' => 'editorname']],
        'items' => ['erroreditoritem_item', 'name', ['name' => 'itemsname', 'text' => 'itemstext',
            'icon' => 'itemsicon']],
        'props' => ['erroreditoritem_thing', 'name', ['name' => 'editorname']],
        'roleplaces' => ['erroreditoritem_roleplace', 'name', ['name' => 'editorname']],
        'creatures' => ['erroreditoritem_animal', '', []],
        'objectives' => ['erroreditoritem_task', 'title', []],
        'rules' => ['erroreditoritem_rule', '', []],
        'shuffles' => ['erroreditoritem_shuffle', 'name', []],
    ];

    /**
     * The first validator error that names one item, in the teacher's words: the room, the item (a person, a house
     * rule, a thing, a task ...) by its name, and the field to look at. Null when no error names an item.
     *
     * @param array $scenes The rooms.
     * @param array $graph The logic graph ([] for a room check).
     * @param string[] $errors The validators' errors ("scenes[0]: houserules[1].enforcers[0] must be ...",
     *     "objectives[2].target ...").
     * @param \context $context The activity's context (names are filtered as the editor shows them).
     * @return string|null
     */
    public static function item_problem(array $scenes, array $graph, array $errors, \context $context): ?string {
        foreach ($errors as $error) {
            $matched = preg_match('/^(?:scenes\[(\d+)\]:\s*)?([a-z]+)\[(\d+)\](?:\.([a-z_]+))?/', (string)$error, $m);
            if (!$matched || !isset(self::ITEM_FIELDS[$m[2]])) {
                continue;
            }
            [$itemstring, $namekey, $fields] = self::ITEM_FIELDS[$m[2]];
            $ingraph = $m[1] === '';
            if ($ingraph !== in_array($m[2], ['objectives', 'rules', 'shuffles'], true)) {
                continue;
            }
            $scene = $ingraph ? null : ($scenes[(int)$m[1]] ?? null);
            $list = $ingraph ? ($graph[$m[2]] ?? null) : (is_array($scene) ? ($scene[$m[2]] ?? null) : null);
            $item = is_array($list) ? ($list[(int)$m[3]] ?? null) : null;
            $name = is_array($item) && $namekey !== '' && is_string($item[$namekey] ?? null) && trim($item[$namekey]) !== ''
                ? self::label($item[$namekey], $context) : get_string('erroreditoritemnumber', 'mod_vrroom', (int)$m[3] + 1);
            $field = $m[4] ?? '';
            // Never the field's name in the data: where the page has no word for it, the item is named alone.
            $fieldlabel = $ingraph ? path_words::of(substr((string)$error, strlen("{$m[2]}[{$m[3]}]")))
                : (isset($fields[$field]) ? get_string($fields[$field], 'mod_vrroom') : '');
            $a = (object)['item' => get_string($itemstring, 'mod_vrroom'), 'name' => $name, 'field' => $fieldlabel,
                'room' => is_array($scene) ? self::label($scene['name'] ?? '', $context) : ''];
            $key = 'erroreditorinvaliditem' . ($a->room !== '' ? 'room' : '') . ($fieldlabel !== '' ? 'field' : '');
            $said = get_string($key, 'mod_vrroom', $a);
            if ($m[2] === 'characters' && $field === '' && is_array($item)) {
                // What a brain says about its own card is written for teachers.
                $why = \mod_vrroom\local\character\host::validate_character($item, '');
                $said .= $why ? ' ' . ltrim($why[0], ': ') : '';
            }
            return $said;
        }
        return null;
    }

    /**
     * The camera sets of a room's cut scenes: the <set> of each camera named cutscene_<set>_<beat> (grab, shove,
     * walk_1 ... walk_3, walk_1_end; cutscene.js cameraSet()), sorted.
     *
     * @param array $cameras The room's cameras (places.cameras).
     * @return string[]
     */
    public static function camera_sets(array $cameras): array {
        $sets = [];
        foreach ($cameras as $camera) {
            $name = is_array($camera) ? (string)($camera['name'] ?? '') : '';
            if (preg_match('/^cutscene_([a-z][a-z0-9]{0,31})_(grab|shove|walk_[123](_end)?)$/', $name, $m)) {
                $sets[$m[1]] = true;
            }
        }
        $sets = array_keys($sets);
        sort($sets);
        return $sets;
    }

    /**
     * The avatar designer's parts for the editor's people: each part's allowed values and the default design, or null
     * when local_vravatar is not installed (it is optional).
     *
     * @return array|null ['parts' => [['key', 'label', 'options' => [['value', 'label']]] or ['key', 'label', 'flag' => true]],
     *     'outfits' => [['value', 'label']] (the Clothes of a person with a design: the whole wardrobe),
     *     'defaults' => the default "vrroom-avatar/1" document]
     */
    public static function avatar_parts(): ?array {
        $design = '\\local_vravatar\\local\\design';
        if (!class_exists($design)) {
            return null;
        }
        $strings = get_string_manager();
        $word = function (array $keys, string $fallback) use ($strings): string {
            foreach ($keys as $key) {
                if ($strings->string_exists($key, 'local_vravatar')) {
                    return get_string($key, 'local_vravatar');
                }
            }
            return $fallback;
        };
        $parts = [];
        $outfits = [];
        // The outfit is the editor's Clothes; the picture is the user's own photo, not a scripted person's.
        foreach ($design::choices() as $key => $values) {
            if ($key === 'outfit') {
                $outfits = array_map(fn($v) => ['value' => (string)$v,
                    'label' => $word(['costume_' . $v, 'outfit_' . $v], (string)$v)], array_values($values));
                continue;
            }
            $parts[] = ['key' => $key, 'label' => $word(['part_' . $key, $key], $key),
                'options' => array_map(fn($v) => ['value' => (string)$v,
                    'label' => $word([$key . '_' . $v, 'colour_' . $v, $v], (string)$v)], array_values($values))];
        }
        foreach (['ears', 'glasses'] as $flag) {
            $parts[] = ['key' => $flag, 'label' => $word(['part_' . $flag, $flag], $flag), 'flag' => true];
        }
        $defaults = $design::defaults();
        unset($defaults['picture']);
        return ['parts' => $parts, 'outfits' => $outfits, 'defaults' => $defaults];
    }

    /**
     * The event ids a simulation module's own exhibit sends when placed as itemid (its readouts read, as for an
     * uploaded exhibit: exhibit_view::event_ids()); [] when no installed module of that name brings one.
     *
     * @param string $itemid The placed exhibit's id.
     * @param string $name The module's name (the item's builtin).
     * @param mixed $variant Which of its variants (the item's variant), or null.
     * @return string[]
     */
    private static function builtin_event_ids(string $itemid, string $name, $variant = null): array {
        $described = \mod_vrroom\local\packages\exhibit_view::describe_builtin($name, $variant);
        return $described ? \mod_vrroom\local\packages\exhibit_view::event_ids($itemid, ['exhibit' => $described]) : [];
    }

    /**
     * The room's own exhibits (contract C1) a decoded scene holds no saved copy of, as the items the viewer adds.
     *
     * @param array $scene The scene (arrays).
     * @return array[]
     */
    private static function unsaved_room_exhibits(array $scene): array {
        $env = $scene['environment'] ?? null;
        if (!is_array($env) || ($env['type'] ?? '') !== 'pack') {
            return [];
        }
        $have = array_column(array_filter($scene['interactables'] ?? [], 'is_array'), 'builtin');
        $def = environment_registry::get_pack_room((string)($env['pack'] ?? ''), (string)($env['room'] ?? ''));
        return array_values(array_filter(self::room_exhibit_items($def), fn($i) => !in_array($i['builtin'], $have, true)));
    }

    /**
     * A room's own exhibits (contract C1) as exhibit items, for the modules this site has.
     *
     * @param array|null $def The room (environment_registry).
     * @return array[]
     */
    private static function room_exhibit_items(?array $def): array {
        $items = [];
        foreach (is_array($def['exhibits'] ?? null) ? $def['exhibits'] : [] as $exhibit) {
            $name = is_array($exhibit) ? (string)($exhibit['builtin'] ?? '') : '';
            if ($name !== '' && \mod_vrroom\local\packages\exhibit_view::describe_builtin($name)) {
                $items[] = \mod_vrroom\local\launch\scene_formatter::room_exhibit_item($exhibit);
            }
        }
        return $items;
    }

    /**
     * The exhibits installed simulation modules bring themselves, in the editor's list (key builtin:<module>).
     *
     * @return array[]
     */
    private static function builtin_exhibits(): array {
        $list = [];
        foreach (\mod_vrroom\local\sim\registry::names() as $name) {
            $module = \mod_vrroom\local\sim\registry::get($name);
            foreach ($module instanceof \mod_vrroom\local\sim\variants ? $module->variants() : [null] as $variant) {
                $described = \mod_vrroom\local\packages\exhibit_view::describe_builtin($name, $variant);
                if ($described) {
                    $list[] = $described;
                }
            }
        }
        return $list;
    }

    /**
     * A stored scene with its room's own exhibits added when it has not got them (contract C1): the editor shows them
     * as items the teacher sets up; the viewer adds them the same way (scene_formatter).
     *
     * @param mixed $scene The decoded scene (objects).
     * @return mixed
     */
    private static function with_room_exhibits($scene) {
        $env = $scene instanceof \stdClass ? ($scene->environment ?? null) : null;
        if (!$env instanceof \stdClass || ($env->type ?? '') !== 'pack') {
            return $scene;
        }
        $def = environment_registry::get_pack_room((string)($env->pack ?? ''), (string)($env->room ?? ''));
        $items = self::room_exhibit_items($def);
        if (!$items) {
            return $scene;
        }
        $list = isset($scene->interactables) && is_array($scene->interactables) ? $scene->interactables : [];
        foreach ($items as $item) {
            $have = array_filter($list, fn($i) => $i instanceof \stdClass && ($i->builtin ?? null) === $item['builtin']);
            if (!$have) {
                $list[] = json_decode(json_encode($item));
            }
        }
        $scene->interactables = $list;
        return $scene;
    }

    /**
     * A room's floors as the editor's Walk and Plan use them: key, display name, height and the floor's own start.
     *
     * @param array $levels The room's levels (environment_registry).
     * @return array list of ['key', 'name', 'y', 'start']
     */
    private static function client_levels(array $levels): array {
        $list = [];
        foreach ($levels as $level) {
            $list[] = [
                'key' => (string)($level['key'] ?? ''),
                'name' => (string)($level['name'] ?? ''),
                'y' => (float)($level['y'] ?? 0),
                'start' => $level['start'] ?? null,
            ];
        }
        return $list;
    }

    /**
     * A room's own role-play pairs (display text), or [] for a room with none (a preset hall, a missing pack room).
     *
     * @param array $environment The scene's environment.
     * @return array
     */
    private static function room_roleplay(array $environment): array {
        if (
            ($environment['type'] ?? null) !== 'pack' || !is_string($environment['pack'] ?? null)
                || !is_string($environment['room'] ?? null)
        ) {
            return [];
        }
        $def = environment_registry::get_pack_room($environment['pack'], $environment['room']);
        return $def['roleplay'] ?? [];
    }

    /**
     * A stored scene as the editor works on it: its role-play places always listed (the room's own when it has none
     * of its own), each with its role's text (the room's where the teacher left it).
     *
     * @param \stdClass $scene The stored scene, decoded as objects.
     * @return \stdClass
     */
    private static function with_roleplaces(\stdClass $scene): \stdClass {
        $environment = json_decode(json_encode($scene->environment ?? new \stdClass()), true) ?: [];
        if (($environment['type'] ?? null) === 'panorama') {
            return $scene;
        }
        $room = roleplaces::from_room(self::room_roleplay($environment));
        if (!isset($scene->roleplaces) || !is_array($scene->roleplaces)) {
            // A room without role-play places shows none (an added pair starts the list).
            if ($room) {
                $scene->roleplaces = $room;
            }
            return $scene;
        }
        $own = [];
        foreach ($room as $place) {
            $own[$place['pair'] . ':' . $place['side']] = $place;
        }
        foreach ($scene->roleplaces as $place) {
            $match = $own[($place->pair ?? '') . ':' . ($place->side ?? '')] ?? null;
            foreach (['name', 'prompt'] as $key) {
                if (!isset($place->$key)) {
                    $place->$key = $match[$key] ?? '';
                }
            }
        }
        return $scene;
    }

    /**
     * What a scene stores of its role-play places: nothing when they are the room's own (roleplaces::normalise()).
     *
     * @param array $scene The scene from the editor.
     * @return array
     */
    private static function store_roleplaces(array $scene): array {
        if (!array_key_exists('roleplaces', $scene) || !is_array($scene['roleplaces'])) {
            return $scene;
        }
        $stored = roleplaces::normalise($scene['roleplaces'], self::room_roleplay($scene['environment'] ?? []));
        if ($stored === null) {
            unset($scene['roleplaces']);
        } else {
            $scene['roleplaces'] = $stored;
        }
        return $scene;
    }

    /**
     * The places of a pack room a character can be put: each side of each role-play spot and each seat (staff
     * places, behind a counter, first), with their position and yaw.
     *
     * @param array $def environment definition
     * @return array list of ['spot' (roleplay:<name>:<a|b> or seat:<name>), 'label', 'position', 'yaw', 'staff', 'role',
     *     'place']
     */
    private static function character_spots(array $def): array {
        $spots = [];
        foreach ($def['roleplay'] ?? [] as $pair) {
            foreach (['a', 'b'] as $side) {
                if (!isset($pair[$side]['position'])) {
                    continue;
                }
                $spots[] = ['spot' => "roleplay:{$pair['name']}:{$side}", 'label' => "{$pair['name']} ({$side})",
                    'position' => $pair[$side]['position'], 'yaw' => (float)$pair[$side]['yaw'],
                    'staff' => !empty($pair[$side]['staff']),
                    // The role taken on this side (roles[0] for a, roles[1] for b) and the room's name for the place
                    // (the pair's label), for the house rules' list.
                    'role' => (string)($pair['roles'][$side === 'a' ? 0 : 1]['name'] ?? ''),
                    'place' => (string)($pair['label'] ?? '')];
            }
        }
        foreach ($def['seats'] ?? [] as $seat) {
            $spots[] = ['spot' => "seat:{$seat['name']}", 'label' => $seat['name'], 'position' => $seat['position'],
                'yaw' => (float)$seat['yaw'], 'staff' => !empty($seat['staff']), 'role' => '',
                'place' => ''];
        }
        usort($spots, fn($a, $b) => [(int)!$a['staff'], $a['label']] <=> [(int)!$b['staff'], $b['label']]);
        return $spots;
    }

    /**
     * Remove what only the launch config adds: file URLs, formatted hotspot HTML, a pack room's
     * URL, name, credit, missing flag, walk mesh URL, levels and links, a 360° photo's variants, hotspot media kinds,
     * and a slot picture's fitted box and slot kind.
     *
     * Other plugins that store rooms (the virtual tour assignment submission) use it for their own saves.
     *
     * @param array $scene A decoded scene document.
     * @return array
     */
    public static function strip_runtime_keys(array $scene): array {
        if (isset($scene['environment']['file']) && is_array($scene['environment']['file'])) {
            unset($scene['environment']['file']['url']);
        }
        if (isset($scene['environment']) && is_array($scene['environment'])) {
            unset($scene['environment']['variants']);
        }
        if (isset($scene['environment']) && is_array($scene['environment'])) {
            // For every type of room: only a pack's gets these, and a hall that brings one was not made in the editor.
            $scene['environment'] = array_diff_key($scene['environment'], array_flip(scene_formatter::ENVIRONMENT_KEYS));
        }
        if (isset($scene['interactables']) && is_array($scene['interactables'])) {
            foreach ($scene['interactables'] as $j => $item) {
                if (!is_array($item)) {
                    continue;
                }
                if (isset($item['file']) && is_array($item['file'])) {
                    unset($item['file']['url']);
                }
                unset($item['fitbox'], $item['slotkind']);
                if (isset($item['content']) && is_array($item['content'])) {
                    unset($item['content']['html']);
                    if (isset($item['content']['media']) && is_array($item['content']['media'])) {
                        foreach ($item['content']['media'] as $m => $media) {
                            if (is_array($media)) {
                                unset($media['url'], $media['kind']);
                                if (isset($media['file']) && is_array($media['file'])) {
                                    unset($media['file']['url']);
                                }
                                $item['content']['media'][$m] = $media;
                            }
                        }
                    }
                }
                $scene['interactables'][$j] = $item;
            }
        }
        return $scene;
    }

    /**
     * Check the bindings and take each one's objective from the graph.
     *
     * @param mixed $bindings The document's bindings.
     * @param array $graph The validated graph.
     * @return array[] Each ['slot' => int, 'questionbankentryid' => int, 'maxmark' => float, 'objectiveid' => string].
     * @throws \moodle_exception erroreditorinvalid
     */
    private static function clean_bindings($bindings, array $graph): array {
        if ($bindings === null) {
            $bindings = [];
        }
        if (!is_array($bindings) || !array_is_list($bindings) || count($bindings) > self::MAX_BINDINGS) {
            throw self::invalid('bindings must be a list of at most ' . self::MAX_BINDINGS . ' questions');
        }
        $objectivebyslot = [];
        foreach ($graph['objectives'] ?? [] as $objective) {
            if (($objective['type'] ?? null) === 'answer_question') {
                $objectivebyslot[(int)$objective['slot']] = (string)$objective['id'];
            }
        }
        $clean = [];
        $seen = [];
        foreach ($bindings as $k => $binding) {
            $slot = is_array($binding) ? ($binding['slot'] ?? null) : null;
            $qbeid = is_array($binding) ? ($binding['questionbankentryid'] ?? null) : null;
            $maxmark = is_array($binding) ? ($binding['maxmark'] ?? null) : null;
            if (!is_int($slot) || $slot < 1 || isset($seen[$slot])) {
                throw self::invalid("bindings[{$k}].slot must be a unique integer of at least 1");
            }
            if (!is_int($qbeid) || $qbeid <= 0) {
                throw self::invalid("bindings[{$k}].questionbankentryid must be a question");
            }
            if (
                (!is_int($maxmark) && !is_float($maxmark)) || !is_finite((float)$maxmark)
                    || $maxmark <= 0 || $maxmark > self::MAX_MARK
            ) {
                throw self::invalid("bindings[{$k}].maxmark must be a number greater than 0 and at most 1000");
            }
            $seen[$slot] = true;
            // The client's objective id is ignored: the graph says which objective answers the slot.
            $clean[] = [
                'slot' => $slot,
                'questionbankentryid' => $qbeid,
                'maxmark' => (float)$maxmark,
                'objectiveid' => $objectivebyslot[$slot] ?? '',
            ];
        }
        return $clean;
    }

    /**
     * The stored rooms as a comparable list of [idnumber, scenejson].
     *
     * @param int $vrroomid The vrroom id.
     * @return array
     */
    private static function scene_signature(int $vrroomid): array {
        global $DB;
        $signature = [];
        foreach (
            $DB->get_records(
                'vrroom_scenes',
                ['vrroomid' => $vrroomid],
                'sortorder ASC, id ASC',
                'id, idnumber, scenejson'
            ) as $row
        ) {
            $signature[] = [(string)$row->idnumber, (string)$row->scenejson];
        }
        return $signature;
    }

    /**
     * A question choice label as plain text (the editor escapes it).
     *
     * @param string $label HTML-safe label.
     * @return string
     */
    private static function plain_label(string $label): string {
        return html_entity_decode(strip_tags($label), ENT_QUOTES | ENT_HTML5, 'UTF-8');
    }

    /**
     * A validator message, made safe to show inside a lang string (exception messages are HTML).
     *
     * @param string $message Developer English that may quote ids.
     * @return string
     */
    private static function message(string $message): string {
        return s($message);
    }

    /**
     * The room check's own words for a refusal no item of the editor names (2026-12-15: a cut scene's script was refused
     * as "a form VR room cannot store", and nobody could tell why): its message (a lang string of the check); a cut
     * scene's in the teacher's words (cutscene_words: the cut scene by its title, the walk, move or place by name, no
     * data path).
     *
     * @param array $scenes The rooms, decoded.
     * @param string $error The check's first message, such as "scenes[0]: cutscenes[1].script.dirs.x.from names ...".
     * @return string Plain text for the teacher.
     */
    private static function check_said(array $scenes, string $error): string {
        if (preg_match('/^scenes\[(\d+)\]: cutscenes\[(\d+)\]\.(.+)$/s', $error, $m)) {
            $scene = is_array($scenes[(int)$m[1]] ?? null) ? $scenes[(int)$m[1]] : [];
            $entry = $scene['cutscenes'][(int)$m[2]] ?? null;
            if (is_array($entry)) {
                $title = is_string($entry['title'] ?? null) && trim($entry['title']) !== '' ? $entry['title']
                    : (string)($entry['id'] ?? '');
                return get_string('erroreditorinvalidcutscene', 'mod_vrroom', (object)['title' => $title,
                    'problem' => \mod_vrroom\local\scene\cutscene_words::of($scene, $entry, $m[3])]);
            }
        }
        if (preg_match('/^(?:scenes\[(\d+)\]:\s*)?[a-z_]+(?:\[\d+\])?(?:\.|\[|\s+must\b)/', $error)) {
            // A place in the data says nothing to a teacher: the path is in the debugging details.
            return get_string('erroreditorinvalidgeneric', 'mod_vrroom');
        }
        return get_string('erroreditorinvalidcheck', 'mod_vrroom', $error);
    }

    /**
     * A refusal the editor cannot explain in the teacher's terms: a plain message for the teacher, the validators'
     * developer English in the debugging details only.
     *
     * @param string $debug What the validator said.
     * @return \moodle_exception erroreditorinvalid
     */
    private static function invalid(string $debug): \moodle_exception {
        return new \moodle_exception(
            'erroreditorinvalid',
            'mod_vrroom',
            '',
            self::message(get_string('erroreditorinvalidgeneric', 'mod_vrroom')),
            $debug
        );
    }
}
