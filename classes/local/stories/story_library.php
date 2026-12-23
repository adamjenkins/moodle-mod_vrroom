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

namespace mod_vrroom\local\stories;

use mod_vrroom\local\packages\package_store;
use mod_vrroom\local\packages\world_importer;
use mod_vrroom\local\packages\world_reader;

/**
 * The story library (DESIGN-story-library stage 3): whole activities shared as world packages (.vrpack of kind
 * 'world'), which a teacher browses in a gallery (stories.php), downloads, or uses in a course: a new VR room is made
 * in the chosen section and the world becomes its rooms, tasks and settings.
 *
 * A story comes from one of two places:
 * - the plugin's own stories/<name>.vrpack, id 'plugin:<name>';
 * - the site library: a vrroom_packages row of kind 'world' (vrroomid 0), id 'library:<row id>', whose manifest keeps
 *   what describe() said when it was added.
 *
 * Nothing in a story is trusted: describe() reads only package.json, world.json, the scene documents and graph.json
 * from the zip (each read with a size cap, never extracted to a path), and the import (world_importer) gives the world
 * every check it gets elsewhere. Texts are plain text: escape them where they are shown.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class story_library {
    /** @var string Prefix of the id of a story shipped with the plugin. */
    public const PLUGIN = 'plugin:';

    /** @var string Prefix of the id of a story of the site library. */
    public const LIBRARY = 'library:';

    /** @var string The empty-room template a story's new activity is made with (the world replaces its room). */
    public const TEMPLATE = 'blank';

    /** @var int Largest JSON document read from a story to describe it, in bytes. */
    public const MAX_JSON = 16 * 1024 * 1024;

    /** @var int Largest description read for a story's card, in bytes. */
    public const MAX_INTRO = 256 * 1024;

    /** @var int Most blocks of a description on a card, and most items in one of its lists. */
    public const MAX_BLOCKS = 30;

    /** @var int Longest text of one block or item on a card, in characters. */
    public const MAX_BLOCK_TEXT = 2000;

    /** @var int Largest preview picture served, in bytes. */
    public const MAX_PREVIEW = 8 * 1024 * 1024;

    /** @var string Pattern of the name of a plugin story file (without .vrpack) and of a room id. */
    private const NAME_PATTERN = '/^[a-z0-9][a-z0-9_-]{0,39}$/';

    /** @var string|null The folder of the plugin's own stories, changed only by tests. */
    private static ?string $plugindir = null;

    /** @var array|null The plugin's stories described in this request: [id => story]. */
    private static ?array $pluginstories = null;

    /**
     * Whether the user may browse the story library of a course and use a story there: they may add a VR room to it.
     *
     * @param \context_course $context The course's context.
     * @param int|null $userid The user (null: the current one).
     * @return bool
     */
    public static function can_use(\context_course $context, ?int $userid = null): bool {
        return self::enabled() && has_capability('moodle/course:manageactivities', $context, $userid)
            && has_capability('mod/vrroom:addinstance', $context, $userid);
    }

    /**
     * Whether the VR room is enabled on the site (Site administration > Plugins > Activity modules): the story library
     * makes VR rooms, so it is closed with them.
     *
     * @return bool
     */
    private static function enabled(): bool {
        return in_array('vrroom', \core\plugininfo\mod::get_enabled_plugins() ?: [], true);
    }

    /**
     * Throw unless the current user may browse and use the story library in a course (stories.php, storyfile.php).
     *
     * @param \context_course $context The course's context.
     * @throws \required_capability_exception
     */
    public static function require_access(\context_course $context): void {
        if (!self::enabled()) {
            // As core refuses a disabled activity's pages.
            throw new \moodle_exception('moduledisable', 'error', '', 'vrroom');
        }
        require_capability('moodle/course:manageactivities', $context);
        require_capability('mod/vrroom:addinstance', $context);
    }

    /**
     * The gallery of a course.
     *
     * @param int $courseid The course.
     * @return \moodle_url
     */
    public static function url(int $courseid): \moodle_url {
        return new \moodle_url('/mod/vrroom/stories.php', ['course' => $courseid]);
    }

    /**
     * The folder of the plugin's own stories.
     *
     * @return string
     */
    private static function plugin_dir(): string {
        global $CFG;
        return self::$plugindir ?? $CFG->dirroot . '/mod/vrroom/stories';
    }

    /**
     * Use another folder for the plugin's own stories (tests only).
     *
     * @param string|null $dir The folder, or null for the plugin's own.
     */
    public static function set_plugin_dir_for_testing(?string $dir): void {
        if (!defined('PHPUNIT_TEST') || !PHPUNIT_TEST) {
            throw new \coding_exception('Only for tests');
        }
        self::$plugindir = $dir;
        self::$pluginstories = null;
    }

    /**
     * Every story: the plugin's own (by file name), then the site library's (newest first).
     *
     * @return array [id => {id, source: 'plugin'|'library', title, summary, more: [{text}|{items: string[]}],
     *     rooms: string[], uses: {people: string[], houserules: int, clock: bool, meters: string[], cutscenes: int},
     *     preview: string|null (its path in the zip),
     *     packageid, version, rowid: int (library) or 0, timecreated: int}]
     */
    public static function list(): array {
        return self::plugin_stories() + self::library_stories();
    }

    /**
     * One story of list().
     *
     * @param string $id The story's id.
     * @return array|null The story, or null when there is no such story.
     */
    public static function get(string $id): ?array {
        $stories = self::list();
        return $stories[$id] ?? null;
    }

    /**
     * The plugin's own stories.
     *
     * @return array [id => story]
     */
    private static function plugin_stories(): array {
        if (self::$pluginstories !== null) {
            return self::$pluginstories;
        }
        $stories = [];
        $dir = self::plugin_dir();
        $files = is_dir($dir) ? (glob($dir . '/*.vrpack') ?: []) : [];
        sort($files, SORT_STRING);
        foreach ($files as $file) {
            $name = basename($file, '.vrpack');
            if (preg_match(self::NAME_PATTERN, $name) !== 1 || !is_file($file)) {
                continue;
            }
            $story = self::describe($file);
            if ($story === null) {
                continue;
            }
            $id = self::PLUGIN . $name;
            $stories[$id] = ['id' => $id, 'source' => 'plugin', 'rowid' => 0, 'timecreated' => (int)filemtime($file)]
                + $story;
        }
        self::$pluginstories = $stories;
        return $stories;
    }

    /**
     * The site library's stories: rows of kind 'world', described when they were added.
     *
     * @return array [id => story]
     */
    private static function library_stories(): array {
        global $DB;
        $stories = [];
        $rows = $DB->get_records(
            'vrroom_packages',
            ['vrroomid' => 0, 'kind' => world_reader::KIND],
            'timecreated DESC, id DESC'
        );
        foreach ($rows as $row) {
            $data = package_store::decode((string)$row->manifest, world_reader::KIND);
            $story = is_array($data) && is_array($data['story'] ?? null) ? self::clean($data['story']) : null;
            if ($story === null) {
                continue;
            }
            $id = self::LIBRARY . (int)$row->id;
            $story['title'] = (string)$row->title !== '' ? (string)$row->title : $story['title'];
            $stories[$id] = ['id' => $id, 'source' => 'library', 'rowid' => (int)$row->id,
                'timecreated' => (int)$row->timecreated] + $story;
        }
        return $stories;
    }

    /**
     * A story's description as stored, in the shape describe() gives (a manifest is data: its types are checked).
     *
     * @param array $story The stored description.
     * @return array|null
     */
    private static function clean(array $story): ?array {
        $text = fn($value) => is_string($value) ? $value : '';
        $texts = fn($value) => is_array($value) ? array_values(array_filter($value, 'is_string')) : [];
        $uses = is_array($story['uses'] ?? null) ? $story['uses'] : [];
        $title = $text($story['title'] ?? null);
        if ($title === '') {
            return null;
        }
        return [
            'title' => $title,
            'summary' => $text($story['summary'] ?? null),
            'more' => self::clean_blocks($story['more'] ?? null),
            'rooms' => $texts($story['rooms'] ?? null),
            'uses' => [
                'people' => $texts($uses['people'] ?? null),
                'houserules' => max(0, (int)($uses['houserules'] ?? 0)),
                'clock' => !empty($uses['clock']),
                'meters' => $texts($uses['meters'] ?? null),
                'cutscenes' => max(0, (int)($uses['cutscenes'] ?? 0)),
            ],
            'preview' => is_string($story['preview'] ?? null) && self::good_preview_name($story['preview'])
                ? $story['preview'] : null,
            'packageid' => $text($story['packageid'] ?? null),
            'version' => $text($story['version'] ?? null),
        ];
    }

    /**
     * Describe a world package from the documents in its zip: its title, summary, rooms, what it uses and its picture.
     * Nothing is extracted to disk; the world's own checks are world_reader's, when it is added or used.
     *
     * The card's text comes from the activity's description (settings.json's intro) when the story carries one: its
     * opening paragraph is the summary and the rest (paragraphs, and lists with their items) is "more"; otherwise the
     * summary is world.json's summary and there is no more.
     *
     * @param string $file The .vrpack.
     * @return array|null {title, summary, more: [{text}|{items: string[]}], rooms: string[], uses: {people: string[],
     *     houserules: int, clock: bool, meters: string[], cutscenes: int}, preview: string|null, packageid, version},
     *     or null when it is not a world
     */
    public static function describe(string $file): ?array {
        if (!is_file($file) || !world_reader::is_world($file)) {
            return null;
        }
        $zip = new \ZipArchive();
        if ($zip->open($file, \ZipArchive::RDONLY) !== true) {
            return null;
        }
        try {
            $package = self::json($zip, 'package.json') ?? [];
            $world = self::json($zip, 'world.json');
            if ($world === null || ($package['kind'] ?? null) !== world_reader::KIND) {
                return null;
            }
            $plain = fn($value) => is_string($value) ? trim(clean_param($value, PARAM_TEXT)) : '';
            $rooms = [];
            $roomids = [];
            foreach (is_array($world['rooms'] ?? null) ? $world['rooms'] : [] as $room) {
                $roomid = is_array($room) ? ($room['id'] ?? null) : null;
                if (!is_string($roomid) || preg_match(self::NAME_PATTERN, $roomid) !== 1 || isset($roomids[$roomid])) {
                    continue;
                }
                $roomids[$roomid] = true;
                $title = $plain($room['title'] ?? '');
                $rooms[] = $title !== '' ? $title : $roomid;
            }
            $people = [];
            $houserules = 0;
            $clock = false;
            $cutscenes = [];
            foreach (array_keys($roomids) as $roomid) {
                $scene = self::json($zip, "scenes/{$roomid}.json");
                if ($scene === null) {
                    continue;
                }
                foreach (is_array($scene['characters'] ?? null) ? $scene['characters'] : [] as $character) {
                    $name = is_array($character) ? $plain($character['name'] ?? '') : '';
                    if ($name !== '') {
                        $people[$name] = true;
                    }
                }
                $rules = is_array($scene['houserules'] ?? null) ? $scene['houserules'] : [];
                $houserules += count($rules);
                foreach ($rules as $rule) {
                    $reset = is_array($rule) && is_array($rule['reset'] ?? null) ? $rule['reset'] : [];
                    if (($reset['show'] ?? null) === 'cutscene' && is_string($reset['cutscene'] ?? null)) {
                        $cutscenes[$reset['cutscene']] = true;
                    }
                }
                if (is_array($scene['clock'] ?? null) && $scene['clock'] !== []) {
                    $clock = true;
                }
            }
            $meters = [];
            $graph = self::json($zip, 'graph.json');
            foreach (is_array($graph['meters'] ?? null) ? $graph['meters'] : [] as $meter) {
                $name = is_array($meter) ? $plain($meter['name'] ?? '') : '';
                if ($name !== '') {
                    $meters[$name] = true;
                }
            }
            $title = $plain($package['title'] ?? '');
            $id = is_string($package['id'] ?? null) ? $package['id'] : '';
            $summary = $plain($world['summary'] ?? '');
            if ($summary === '') {
                $summary = $plain($package['summary'] ?? '');
            }
            $settings = self::json($zip, 'settings.json');
            $more = is_string($settings['intro'] ?? null) ? self::intro_blocks($settings['intro']) : [];
            if (isset($more[0]['text'])) {
                $summary = array_shift($more)['text'];
            }
            return [
                'title' => \core_text::substr($title !== '' ? $title : ($id !== '' ? $id : ($rooms[0] ?? '?')), 0, 255),
                'summary' => $summary,
                'more' => $more,
                'rooms' => $rooms,
                'uses' => [
                    'people' => array_keys($people),
                    'houserules' => $houserules,
                    'clock' => $clock,
                    'meters' => array_keys($meters),
                    'cutscenes' => count($cutscenes),
                ],
                'preview' => self::preview_name($zip, $world),
                'packageid' => preg_match(self::NAME_PATTERN, $id) === 1 ? $id : '',
                'version' => is_string($package['version'] ?? null)
                    && preg_match('/^\d{1,4}\.\d{1,4}\.\d{1,4}$/', $package['version']) === 1 ? $package['version'] : '',
            ];
        } finally {
            $zip->close();
        }
    }

    /**
     * A description's blocks as plain text, in order: each paragraph (or heading, or other block) as {text}, each list
     * as {items}. Only text is kept, never markup; capped at MAX_BLOCKS blocks, MAX_BLOCKS items a list and
     * MAX_BLOCK_TEXT characters a text.
     *
     * @param string $html The description (HTML, as an activity's intro).
     * @return array [{text: string}|{items: string[]}]
     */
    public static function intro_blocks(string $html): array {
        if (trim($html) === '' || strlen($html) > self::MAX_INTRO) {
            return [];
        }
        $text = fn(string $value) => \core_text::substr(
            trim((string)preg_replace('/\s+/u', ' ', $value)),
            0,
            self::MAX_BLOCK_TEXT
        );
        $doc = new \DOMDocument();
        $previous = libxml_use_internal_errors(true);
        $loaded = $doc->loadHTML('<?xml encoding="utf-8"?><body>' . $html . '</body>', LIBXML_NONET | LIBXML_NOBLANKS);
        libxml_clear_errors();
        libxml_use_internal_errors($previous);
        $body = $loaded ? $doc->getElementsByTagName('body')->item(0) : null;
        if ($body === null) {
            return [];
        }
        $blocks = [];
        $loose = '';
        $flush = function () use (&$blocks, &$loose, $text): void {
            if ($text($loose) !== '') {
                $blocks[] = ['text' => $text($loose)];
            }
            $loose = '';
        };
        foreach ($body->childNodes as $node) {
            if (count($blocks) >= self::MAX_BLOCKS) {
                break;
            }
            $name = $node instanceof \DOMElement ? strtolower($node->nodeName) : '';
            if ($name === 'ul' || $name === 'ol') {
                $flush();
                $items = [];
                foreach ($node->childNodes as $item) {
                    if (
                        $item instanceof \DOMElement && strtolower($item->nodeName) === 'li'
                        && $text($item->textContent) !== '' && count($items) < self::MAX_BLOCKS
                    ) {
                        $items[] = $text($item->textContent);
                    }
                }
                if ($items !== []) {
                    $blocks[] = ['items' => $items];
                }
            } else if (in_array($name, ['p', 'div', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote'], true)) {
                $flush();
                $loose = $node->textContent;
                $flush();
            } else if (!in_array($name, ['script', 'style'], true)) {
                $loose .= $node->textContent;
            }
        }
        $flush();
        return array_slice($blocks, 0, self::MAX_BLOCKS);
    }

    /**
     * Stored blocks (intro_blocks()' shape), their types checked.
     *
     * @param mixed $blocks The stored value.
     * @return array [{text: string}|{items: string[]}]
     */
    private static function clean_blocks($blocks): array {
        $clean = [];
        foreach (is_array($blocks) ? array_slice($blocks, 0, self::MAX_BLOCKS) : [] as $block) {
            if (is_array($block) && is_string($block['text'] ?? null) && $block['text'] !== '') {
                $clean[] = ['text' => $block['text']];
            } else if (is_array($block) && is_array($block['items'] ?? null)) {
                $items = array_values(array_filter(
                    array_slice($block['items'], 0, self::MAX_BLOCKS),
                    fn($item) => is_string($item) && $item !== ''
                ));
                if ($items !== []) {
                    $clean[] = ['items' => $items];
                }
            }
        }
        return $clean;
    }

    /**
     * A JSON object of the zip, read with a size cap.
     *
     * @param \ZipArchive $zip The open zip.
     * @param string $name The entry.
     * @return array|null The object, or null (missing, too large or not an object).
     */
    private static function json(\ZipArchive $zip, string $name): ?array {
        $stat = $zip->statName($name);
        if ($stat === false || $stat['size'] > self::MAX_JSON) {
            return null;
        }
        $text = $zip->getFromName($name, self::MAX_JSON + 1);
        if (!is_string($text) || strlen($text) > self::MAX_JSON) {
            return null;
        }
        $data = json_decode($text, true, 64);
        return is_array($data) && ($data === [] || !array_is_list($data)) ? $data : null;
    }

    /**
     * Whether a name a story gives its picture is a plain path inside the zip: no '..', not absolute, a .png or .jpg.
     *
     * @param string $name The path.
     * @return bool
     */
    private static function good_preview_name(string $name): bool {
        return strlen($name) <= 200
            && preg_match('~^[A-Za-z0-9][A-Za-z0-9._-]*(/[A-Za-z0-9][A-Za-z0-9._-]*)*\.(png|jpe?g)$~i', $name) === 1
            && !str_contains($name, '..');
    }

    /**
     * The story's picture: the one world.json names (preview), else preview.png or preview.jpg at the root.
     *
     * @param \ZipArchive $zip The open zip.
     * @param array $world world.json.
     * @return string|null Its path in the zip, or null when there is none.
     */
    private static function preview_name(\ZipArchive $zip, array $world): ?string {
        $names = [];
        if (is_string($world['preview'] ?? null)) {
            $names[] = $world['preview'];
        }
        array_push($names, 'preview.png', 'preview.jpg');
        foreach ($names as $name) {
            if (self::good_preview_name($name) && $zip->locateName($name) !== false) {
                return $name;
            }
        }
        return null;
    }

    /**
     * The story's .vrpack on disk (a library story is copied into this request's directory).
     *
     * @param string $id The story's id (from list()).
     * @return string|null The file, or null when there is no such story.
     */
    public static function file(string $id): ?string {
        $story = self::get($id);
        if ($story === null) {
            return null;
        }
        if ($story['source'] === 'plugin') {
            return self::plugin_dir() . '/' . substr($id, strlen(self::PLUGIN)) . '.vrpack';
        }
        $row = package_store::get($story['rowid']);
        $original = $row ? package_store::original($row) : null;
        if (!$original) {
            return null;
        }
        $file = make_request_directory() . '/story.vrpack';
        $original->copy_content_to($file);
        return $file;
    }

    /**
     * The stored file of a library story (sent as it is), or null for a plugin story.
     *
     * @param string $id The story's id (from list()).
     * @return \stored_file|null
     */
    public static function stored_file(string $id): ?\stored_file {
        $story = self::get($id);
        if ($story === null || $story['source'] !== 'library') {
            return null;
        }
        $row = package_store::get($story['rowid']);
        return $row ? package_store::original($row) : null;
    }

    /**
     * The name a story's download is given.
     *
     * @param array $story The story (list()).
     * @return string
     */
    public static function download_name(array $story): string {
        $name = $story['packageid'] !== '' ? $story['packageid'] : 'story';
        return $name . ($story['version'] !== '' ? '-' . $story['version'] : '') . '.vrpack';
    }

    /**
     * A story's picture, when it has one that is really a PNG or a JPEG.
     *
     * @param string $id The story's id (from list()).
     * @return array|null [bytes, mimetype, file name], or null
     */
    public static function preview(string $id): ?array {
        $story = self::get($id);
        if ($story === null || $story['preview'] === null) {
            return null;
        }
        $file = self::file($id);
        if ($file === null) {
            return null;
        }
        $zip = new \ZipArchive();
        if ($zip->open($file, \ZipArchive::RDONLY) !== true) {
            return null;
        }
        $stat = $zip->statName($story['preview']);
        $bytes = ($stat !== false && $stat['size'] <= self::MAX_PREVIEW)
            ? $zip->getFromName($story['preview'], self::MAX_PREVIEW + 1) : false;
        $zip->close();
        if (!is_string($bytes) || $bytes === '' || strlen($bytes) > self::MAX_PREVIEW) {
            return null;
        }
        $info = @getimagesizefromstring($bytes);
        $types = [IMAGETYPE_PNG => ['image/png', 'png'], IMAGETYPE_JPEG => ['image/jpeg', 'jpg']];
        if (!is_array($info) || !isset($types[$info[2]])) {
            return null;
        }
        [$mimetype, $extension] = $types[$info[2]];
        return [$bytes, $mimetype, 'preview.' . $extension];
    }

    /**
     * The sections of a course a story may be put in: its listed sections (not the delegated ones of subsections).
     *
     * @param \stdClass $course The course.
     * @return \section_info[] [section id => section]
     */
    public static function sections(\stdClass $course): array {
        $sections = [];
        foreach (get_fast_modinfo($course)->get_listed_section_info_all() as $section) {
            $sections[(int)$section->id] = $section;
        }
        return $sections;
    }

    /**
     * Use a story in a course: a new VR room (empty-room template) in the chosen section, named after the story, whose
     * rooms, tasks and settings become the story's. When the import fails the new activity is deleted again.
     *
     * The caller has checked require_access() in the course; every id here is bound to it: the story must be one of
     * list(), the section one of the course's sections().
     *
     * @param string $id The story's id.
     * @param \stdClass $course The course.
     * @param int $sectionid The section's id (course_sections.id).
     * @param int $userid Who uses it.
     * @return array {ok: bool, cmid: int (0 when it failed), errors: [{file, key, message}], warnings: [{file, key,
     *     message}]}
     * @throws \moodle_exception When the story or the section is not one of those offered.
     */
    public static function use_in_course(string $id, \stdClass $course, int $sectionid, int $userid): array {
        global $CFG, $DB;
        require_once($CFG->dirroot . '/course/modlib.php');
        $story = self::get($id);
        if ($story === null) {
            throw new \moodle_exception('storynotfound', 'mod_vrroom');
        }
        $sections = self::sections($course);
        if (!isset($sections[$sectionid])) {
            throw new \moodle_exception('storynosection', 'mod_vrroom');
        }
        $file = self::file($id);
        if ($file === null) {
            throw new \moodle_exception('storynotfound', 'mod_vrroom');
        }
        $sectionnum = (int)$sections[$sectionid]->section;
        [, , , , $data] = prepare_new_moduleinfo_data($course, 'vrroom', $sectionnum);
        $data->name = \core_text::substr($story['title'], 0, 255);
        $data->introeditor = ['text' => '', 'format' => FORMAT_HTML, 'itemid' => (int)($data->introeditor['itemid'] ?? 0)];
        $data->template = self::TEMPLATE;
        $data->cmidnumber = '';
        $data->visible = (int)$sections[$sectionid]->visible;
        $data->visibleoncoursepage = 1;
        $data = add_moduleinfo($data, $course);
        $cmid = (int)$data->coursemodule;
        $vrroom = $DB->get_record('vrroom', ['id' => $data->instance], '*', MUST_EXIST);
        $context = \context_module::instance($cmid);
        try {
            $result = world_importer::import($file, $vrroom, $context, $userid, true, applysettings: true);
        } catch (\Throwable $e) {
            $result = ['ok' => false, 'errors' => [['file' => '', 'key' => '', 'message' => $e->getMessage()]],
                'warnings' => []];
        }
        if (empty($result['ok'])) {
            \core_courseformat\formatactions::cm($course->id)->delete($cmid);
            return ['ok' => false, 'cmid' => 0, 'errors' => $result['errors'] ?? [], 'warnings' => $result['warnings'] ?? []];
        }
        return ['ok' => true, 'cmid' => $cmid, 'errors' => [], 'warnings' => $result['warnings'] ?? []];
    }

    /**
     * Problems of a package as a plain-text list item each: "file [key]: message".
     *
     * @param array $problems [{file, key, message}]
     * @return string[] plain text (escape it)
     */
    public static function problem_lines(array $problems): array {
        $lines = [];
        foreach ($problems as $problem) {
            $file = (string)($problem['file'] ?? '');
            $key = (string)($problem['key'] ?? '');
            $lines[] = ($file === '' ? get_string('packagethepackage', 'mod_vrroom') : $file)
                . ($key !== '' ? ' [' . $key . ']' : '') . ': ' . (string)($problem['message'] ?? '');
        }
        return $lines;
    }
}
