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

namespace mod_vrroom\local\decks;

use mod_vrroom\local\scene\environment_registry;

/**
 * Slide decks on the screens of an activity's rooms.
 *
 * A room declares a screen as a picture slot of kind 'screen' (environment_registry 'slots'). A teacher
 * uploads a deck for a screen by the slot's name: a PDF, a PowerPoint or OpenDocument presentation (when the
 * site has a document converter), or pictures (one page each). The upload is stored (file area SOURCE_AREA,
 * item id = the deck's id) and an adhoc task (\mod_vrroom\task\render_deck) turns it into pages (PAGES_AREA,
 * /<n>.png, PAGE_WIDTH pixels wide) away from the upload request: a presentation through core's document
 * converter API to PDF first, a PDF through Ghostscript (as assignfeedback_editpdf does), pictures resized.
 * Meanwhile the deck is 'preparing' and the room shows the screen's own picture; when it fails, 'failed' with
 * the reason (a string key). Replacing a deck keeps the old pages until the new ones are ready.
 *
 * Every upload is a version of its own (version(): its files' ids), carried in the task's data. Pages, state and
 * error are written under the deck's lock, and only while the upload they were made from is still the deck's.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class deck_manager {
    /** @var string File area of an uploaded deck (item id = deck id). */
    public const SOURCE_AREA = 'decksource';
    /** @var string File area of a deck's rendered pages (item id = deck id; /<n>.png). */
    public const PAGES_AREA = 'deckpages';
    /** @var string File area pages are rendered into before they replace the old ones (item id = deck id). */
    public const NEW_AREA = 'decknew';
    /** @var int Width in pixels of a rendered page (readable from the back row on a 6 m screen). */
    public const PAGE_WIDTH = 1600;
    /** @var int Most pixels of a slide picture that is opened (8000 x 8000; a 6000 x 4000 photo is 24 million). */
    public const MAX_PIXELS = 64000000;
    /** @var int Largest width and height of a PDF page in points (8000 pixels at 150 dpi); a larger page is scaled down. */
    private const MAX_PAGE_POINTS = 3840;
    /** @var int Most seconds Ghostscript may work on a deck. */
    private const PDF_SECONDS = 600;
    /** @var int[] Kinds of picture that are opened (PICTURE_TYPES by their content). */
    private const PICTURE_KINDS = [IMAGETYPE_PNG, IMAGETYPE_JPEG, IMAGETYPE_GIF, IMAGETYPE_WEBP];
    /** @var int Default most pages of a deck (setting slidesmaxpages). */
    public const DEFAULT_MAX_PAGES = 100;
    /** @var int Default largest upload in MB (setting slidesmaxsize). */
    public const DEFAULT_MAX_MB = 50;
    /** @var string[] File name endings of a document deck. */
    public const DOCUMENT_TYPES = ['pdf', 'ppt', 'pptx', 'odp'];
    /** @var string[] File name endings of a picture page. */
    public const PICTURE_TYPES = ['png', 'jpg', 'jpeg', 'gif', 'webp'];
    /** @var string[] States of a deck. */
    public const STATES = ['preparing', 'ready', 'failed'];

    /**
     * The most pages a deck may have (site setting).
     *
     * @return int
     */
    public static function max_pages(): int {
        $max = (int)get_config('mod_vrroom', 'slidesmaxpages');
        return $max > 0 ? $max : self::DEFAULT_MAX_PAGES;
    }

    /**
     * The largest deck upload in bytes (site setting, MB).
     *
     * @return int
     */
    public static function max_bytes(): int {
        $mb = (int)get_config('mod_vrroom', 'slidesmaxsize');
        return ($mb > 0 ? $mb : self::DEFAULT_MAX_MB) * 1048576;
    }

    /**
     * Whether a screen name is a slot name.
     *
     * @param string $screen
     * @return bool
     */
    public static function is_screen_name(string $screen): bool {
        return preg_match(environment_registry::SLOT_NAME_PATTERN, $screen) === 1;
    }

    /**
     * The activity's decks, by screen name.
     *
     * @param int $vrroomid
     * @return \stdClass[] deck rows keyed by screen
     */
    public static function get_decks(int $vrroomid): array {
        global $DB;
        $decks = [];
        foreach ($DB->get_records('vrroom_decks', ['vrroomid' => $vrroomid], 'screen') as $deck) {
            $decks[$deck->screen] = $deck;
        }
        return $decks;
    }

    /**
     * What the editor and the room need to know of a deck.
     *
     * @param \stdClass $deck deck row
     * @param \context $context the activity's context
     * @return array ['id', 'screen', 'title', 'state', 'error' (text, '' when none), 'pages', 'pageurl' (with {n}
     *     for the page number; '' until ready)]
     */
    public static function describe(\stdClass $deck, \context $context): array {
        $pageurl = '';
        if ((int)$deck->pages > 0) {
            $pageurl = \moodle_url::make_pluginfile_url(
                $context->id,
                'mod_vrroom',
                self::PAGES_AREA,
                (int)$deck->id,
                '/',
                '00000.png'
            )->out(false);
            // The page number goes where the placeholder name is.
            $pageurl = str_replace('00000.png', '{n}.png', $pageurl);
        }
        $error = '';
        if ($deck->state === 'failed' && $deck->error !== '' && get_string_manager()->string_exists($deck->error, 'mod_vrroom')) {
            $error = get_string($deck->error, 'mod_vrroom');
        }
        return [
            'id' => (int)$deck->id,
            'screen' => (string)$deck->screen,
            'title' => (string)$deck->title,
            'state' => (string)$deck->state,
            'error' => $error,
            'pages' => (int)$deck->pages,
            'pageurl' => $pageurl,
        ];
    }

    /**
     * Store an upload as a screen's deck (a new deck, or the next version of the screen's deck) and queue its
     * rendering.
     *
     * @param \stdClass $vrroom the activity
     * @param \context_module $context its context
     * @param string $screen the screen slot's name
     * @param \stored_file[] $files the uploaded files (one document, or pictures)
     * @param int $userid who uploads
     * @return \stdClass the deck row
     */
    public static function store(
        \stdClass $vrroom,
        \context_module $context,
        string $screen,
        array $files,
        int $userid
    ): \stdClass {
        global $DB;
        if (!self::is_screen_name($screen) || !$files) {
            throw new \moodle_exception('deckbadupload', 'mod_vrroom');
        }
        // The file picker's limits are the browser's: the draft area can be posted with sub-folders or a larger size.
        $bytes = 0;
        foreach ($files as $file) {
            if ($file->get_filepath() !== '/') {
                throw new \moodle_exception('deckbadupload', 'mod_vrroom');
            }
            $bytes += (int)$file->get_filesize();
        }
        if ($bytes > self::max_bytes()) {
            throw new \moodle_exception('decktoolarge', 'mod_vrroom', '', display_size(self::max_bytes()));
        }
        $now = time();
        $deck = $DB->get_record('vrroom_decks', ['vrroomid' => $vrroom->id, 'screen' => $screen]);
        if (!$deck) {
            $deck = (object)['vrroomid' => (int)$vrroom->id, 'screen' => $screen, 'title' => '', 'pages' => 0,
                'state' => 'preparing', 'error' => '', 'userid' => $userid, 'timecreated' => $now, 'timemodified' => $now];
            $deck->id = $DB->insert_record('vrroom_decks', $deck);
        }
        $lock = self::lock((int)$deck->id);
        try {
            $fs = get_file_storage();
            $fs->delete_area_files($context->id, 'mod_vrroom', self::SOURCE_AREA, $deck->id);
            $names = [];
            foreach ($files as $file) {
                $copy = $fs->create_file_from_storedfile([
                    'contextid' => $context->id,
                    'component' => 'mod_vrroom',
                    'filearea' => self::SOURCE_AREA,
                    'itemid' => $deck->id,
                    'filepath' => '/',
                ], $file);
                $names[] = $copy->get_filename();
            }
            sort($names);
            $deck->title = \core_text::substr(count($names) === 1 ? $names[0] : implode(', ', $names), 0, 255);
            $deck->state = 'preparing';
            $deck->error = '';
            $deck->userid = $userid;
            $deck->timemodified = $now;
            $DB->update_record('vrroom_decks', $deck);
            $version = self::version(self::sources((int)$context->id, (int)$deck->id));
        } finally {
            $lock->release();
        }

        // The version makes each upload a task of its own, also while the task of the one before is running.
        $task = new \mod_vrroom\task\render_deck();
        $task->set_custom_data(['deckid' => (int)$deck->id, 'version' => $version]);
        \core\task\manager::queue_adhoc_task($task, true);
        return $deck;
    }

    /**
     * Take a screen's deck away (its files too).
     *
     * @param \stdClass $vrroom the activity
     * @param \context_module $context its context
     * @param string $screen the screen slot's name
     */
    public static function delete(\stdClass $vrroom, \context_module $context, string $screen): void {
        global $DB;
        $deck = $DB->get_record('vrroom_decks', ['vrroomid' => $vrroom->id, 'screen' => $screen]);
        if (!$deck) {
            return;
        }
        self::delete_files($context->id, (int)$deck->id);
        $DB->delete_records('vrroom_decks', ['id' => $deck->id]);
    }

    /**
     * Delete a deck's files.
     *
     * @param int $contextid
     * @param int $deckid
     */
    public static function delete_files(int $contextid, int $deckid): void {
        $fs = get_file_storage();
        foreach ([self::SOURCE_AREA, self::PAGES_AREA, self::NEW_AREA] as $area) {
            $fs->delete_area_files($contextid, 'mod_vrroom', $area, $deckid);
        }
    }

    /**
     * The files of a deck's upload, by name.
     *
     * @param int $contextid
     * @param int $deckid
     * @return \stored_file[]
     */
    private static function sources(int $contextid, int $deckid): array {
        return array_values(get_file_storage()->get_area_files(
            $contextid,
            'mod_vrroom',
            self::SOURCE_AREA,
            $deckid,
            'filename',
            false
        ));
    }

    /**
     * What tells one upload of a deck from the next: its stored files' ids (new ones for every upload, also of the
     * same file).
     *
     * @param \stored_file[] $sources
     * @return string
     */
    private static function version(array $sources): string {
        $ids = array_map(fn($file) => (int)$file->get_id(), $sources);
        sort($ids);
        return sha1(implode(',', $ids));
    }

    /**
     * The lock under which a deck's upload, pages and state change.
     *
     * @param int $deckid
     * @return \core\lock\lock
     * @throws deck_exception deckrenderfailed when it cannot be had
     */
    private static function lock(int $deckid): \core\lock\lock {
        $lock = \core\lock\lock_config::get_lock_factory('mod_vrroom_deck')->get_lock((string)$deckid, 30);
        if (!$lock) {
            throw new deck_exception('deckrenderfailed');
        }
        return $lock;
    }

    /**
     * Render a deck's upload into pages (run by the adhoc task).
     *
     * @param int $deckid
     * @param string $version the upload to render (version()); '' (a task queued without one) for the deck's own now
     * @return string 'ready', 'failed', 'waiting' (a converter is still working: run again later), 'replaced' (the deck
     *     has another upload by now, which has its own task) or 'gone'
     */
    public static function render(int $deckid, string $version = ''): string {
        global $DB;
        try {
            $deck = $DB->get_record('vrroom_decks', ['id' => $deckid]);
            $cm = $deck ? get_coursemodule_from_instance('vrroom', $deck->vrroomid, 0, false, IGNORE_MISSING) : false;
            if (!$cm) {
                return 'gone';
            }
            $context = \context_module::instance($cm->id);
            $sources = self::sources((int)$context->id, $deckid);
            $current = self::version($sources);
            if ($version !== '' && $version !== $current) {
                return 'replaced';
            }
            $version = $current;
            raise_memory_limit(MEMORY_HUGE);
            $pages = self::render_files(make_request_directory(), $sources);
            return self::publish($context, $deckid, $version, $pages);
        } catch (\Throwable $e) {
            $error = 'deckrenderfailed';
            if ($e instanceof deck_exception) {
                if ($e->errorcode === 'deckwaiting') {
                    return 'waiting';
                }
                $error = $e->errorcode;
            } else {
                // The teacher reads a plain message; the reason is for the task's log.
                mtrace('vrroom deck ' . $deckid . ': ' . get_class($e) . ': ' . $e->getMessage());
            }
            return self::fail($deckid, $error, $version) ? 'failed' : 'replaced';
        }
    }

    /**
     * Put rendered pages in the place of a deck's old ones, unless the deck has another upload by now.
     *
     * @param \context_module $context
     * @param int $deckid
     * @param string $version the upload the pages were made from
     * @param string[] $pages paths of the pages' PNG files, in order
     * @return string 'ready', 'replaced' or 'gone'
     */
    private static function publish(\context_module $context, int $deckid, string $version, array $pages): string {
        global $DB;
        $lock = self::lock($deckid);
        try {
            if (!$DB->record_exists('vrroom_decks', ['id' => $deckid])) {
                return 'gone';
            }
            if (self::version(self::sources((int)$context->id, $deckid)) !== $version) {
                return 'replaced';
            }
            $fs = get_file_storage();
            $fs->delete_area_files($context->id, 'mod_vrroom', self::NEW_AREA, $deckid);
            foreach ($pages as $i => $page) {
                $fs->create_file_from_pathname([
                    'contextid' => $context->id,
                    'component' => 'mod_vrroom',
                    'filearea' => self::NEW_AREA,
                    'itemid' => $deckid,
                    'filepath' => '/',
                    'filename' => ($i + 1) . '.png',
                    'mimetype' => 'image/png',
                ], $page);
            }
            // The new pages replace the old ones in one go.
            $fs->delete_area_files($context->id, 'mod_vrroom', self::PAGES_AREA, $deckid);
            foreach ($fs->get_area_files($context->id, 'mod_vrroom', self::NEW_AREA, $deckid, 'filename', false) as $file) {
                $fs->create_file_from_storedfile(['filearea' => self::PAGES_AREA], $file);
            }
            $fs->delete_area_files($context->id, 'mod_vrroom', self::NEW_AREA, $deckid);
            $DB->update_record('vrroom_decks', (object)['id' => $deckid, 'pages' => count($pages), 'state' => 'ready',
                'error' => '', 'timemodified' => time()]);
            return 'ready';
        } finally {
            $lock->release();
        }
    }

    /**
     * Say that a deck could not be prepared, if it is still being prepared from the same upload.
     *
     * @param int $deckid
     * @param string $error why: a mod_vrroom string key
     * @param string $version the upload it is about; '' when the task has none
     * @return bool whether the deck is now failed
     */
    public static function fail(int $deckid, string $error, string $version = ''): bool {
        global $DB;
        $lock = self::lock($deckid);
        try {
            $deck = $DB->get_record('vrroom_decks', ['id' => $deckid]);
            if (!$deck || $deck->state !== 'preparing') {
                return false;
            }
            $cm = get_coursemodule_from_instance('vrroom', $deck->vrroomid, 0, false, IGNORE_MISSING);
            if ($cm) {
                $contextid = (int)\context_module::instance($cm->id)->id;
                if ($version !== '' && self::version(self::sources($contextid, $deckid)) !== $version) {
                    return false;
                }
                get_file_storage()->delete_area_files($contextid, 'mod_vrroom', self::NEW_AREA, $deckid);
            }
            $DB->update_record('vrroom_decks', (object)['id' => $deckid, 'state' => 'failed', 'error' => $error,
                'timemodified' => time()]);
            return true;
        } finally {
            $lock->release();
        }
    }

    /**
     * Render the uploaded files into a directory.
     *
     * @param string $dir an empty directory
     * @param \stored_file[] $sources
     * @return string[] paths of the pages' PNG files, in order
     * @throws deck_exception with a string key: deckunreadable, deckpicturetoolarge, decknoconverter, decknogs,
     *     decktoomanypages, decktooslow, deckwaiting (try again later)
     */
    private static function render_files(string $dir, array $sources): array {
        if (!$sources) {
            throw new deck_exception('deckunreadable');
        }
        $extension = strtolower(pathinfo($sources[0]->get_filename(), PATHINFO_EXTENSION));
        if (count($sources) > 1 || in_array($extension, self::PICTURE_TYPES, true)) {
            if (count($sources) > self::max_pages()) {
                throw new deck_exception('decktoomanypages');
            }
            $pages = [];
            foreach ($sources as $source) {
                $ext = strtolower(pathinfo($source->get_filename(), PATHINFO_EXTENSION));
                if (!in_array($ext, self::PICTURE_TYPES, true)) {
                    throw new deck_exception('deckunreadable');
                }
                $pages[] = self::write_page($dir, count($pages) + 1, (string)$source->get_content());
            }
            return $pages;
        }
        $pdf = $sources[0];
        if ($extension !== 'pdf') {
            $pdf = self::convert_to_pdf($sources[0]);
        }
        return self::render_pdf($dir, $pdf);
    }

    /**
     * A presentation as PDF through core's document converter API (fileconverter_unoconv, _googledrive).
     *
     * @param \stored_file $file
     * @return \stored_file the PDF
     * @throws deck_exception decknoconverter, deckwaiting, deckunreadable
     */
    private static function convert_to_pdf(\stored_file $file): \stored_file {
        $converter = new \core_files\converter();
        if (!$converter->can_convert_storedfile_to($file, 'pdf')) {
            throw new deck_exception('decknoconverter');
        }
        $conversion = $converter->start_conversion($file, 'pdf');
        $status = $conversion ? (int)$conversion->get('status') : \core_files\conversion::STATUS_FAILED;
        if ($status === \core_files\conversion::STATUS_COMPLETE) {
            $pdf = $conversion->get_destfile();
            if ($pdf) {
                return $pdf;
            }
        }
        if ($status === \core_files\conversion::STATUS_PENDING || $status === \core_files\conversion::STATUS_IN_PROGRESS) {
            throw new deck_exception('deckwaiting');
        }
        throw new deck_exception('deckunreadable');
    }

    /**
     * Render a PDF's pages with Ghostscript (site setting pathtogs), at most max_pages().
     *
     * @param string $dir the directory to work in
     * @param \stored_file $pdf
     * @return string[] paths of the pages' PNG files, in order
     * @throws deck_exception decknogs, deckunreadable, deckpicturetoolarge, decktoomanypages, decktooslow
     */
    private static function render_pdf(string $dir, \stored_file $pdf): array {
        global $CFG;
        $gs = (string)($CFG->pathtogs ?? '');
        if ($gs === '' || !is_executable($gs)) {
            throw new deck_exception('decknogs');
        }
        $input = $dir . '/deck.pdf';
        $pdf->copy_content_to($input);
        $max = self::max_pages();
        // The only paper there is: any size up to MAX_PAGE_POINTS. A page up to that keeps its own size, a larger one is
        // scaled down to fit (page size policy 3).
        $side = self::MAX_PAGE_POINTS;
        $paper = 'currentpagedevice /InputAttributes get dup length dict begin {pop null def} forall '
            . "0 <</PageSize [1 1 {$side} {$side}]>> def "
            . '<</InputAttributes currentdict end /Policies <</PageSize 3>>>> setpagedevice';
        // One page more than allowed tells a deck that is too long; 150 dpi, then scaled to PAGE_WIDTH.
        self::run([
            $gs, '-q', '-sDEVICE=png16m', '-dSAFER', '-dBATCH', '-dNOPAUSE', '-r150', '-dTextAlphaBits=4',
            '-dGraphicsAlphaBits=4', '-dFirstPage=1', '-dLastPage=' . ($max + 1), '-sOutputFile=' . $dir . '/page-%d.png',
            '-c', $paper, '-f', $input,
        ], $dir . '/gs.log', self::PDF_SECONDS);
        $n = 0;
        while (file_exists($dir . '/page-' . ($n + 1) . '.png')) {
            $n++;
        }
        if ($n === 0) {
            throw new deck_exception('deckunreadable');
        }
        if ($n > $max) {
            throw new deck_exception('decktoomanypages');
        }
        $pages = [];
        for ($i = 1; $i <= $n; $i++) {
            $pages[] = self::write_page($dir, $i, (string)file_get_contents($dir . "/page-{$i}.png"));
            unlink($dir . "/page-{$i}.png");
        }
        return $pages;
    }

    /**
     * Run a program, for a limited time.
     *
     * @param string[] $command the program and its arguments (no shell reads them)
     * @param string $log file for what it prints
     * @param int $seconds most seconds it may take; then it is stopped
     * @throws deck_exception deckrenderfailed (it did not start), decktooslow
     */
    private static function run(array $command, string $log, int $seconds): void {
        $pipes = [];
        $process = proc_open($command, [['pipe', 'r'], ['file', $log, 'a'], ['file', $log, 'a']], $pipes);
        if (!is_resource($process)) {
            throw new deck_exception('deckrenderfailed');
        }
        fclose($pipes[0]);
        $end = microtime(true) + $seconds;
        while (proc_get_status($process)['running']) {
            if (microtime(true) > $end) {
                // Signal 9: it cannot be put off.
                proc_terminate($process, 9);
                proc_close($process);
                throw new deck_exception('decktooslow');
            }
            usleep(50000);
        }
        proc_close($process);
    }

    /**
     * A picture as a PNG at most PAGE_WIDTH wide. Its size is read from its header first: a picture over the limit is
     * never opened.
     *
     * @param string $bytes the picture
     * @return string PNG bytes
     * @throws deck_exception deckunreadable, deckpicturetoolarge
     */
    private static function resize_picture(string $bytes): string {
        // Core PHP's own header reader: unlike packages\image_header it knows GIF too.
        $info = @getimagesizefromstring($bytes);
        if (!$info || $info[0] < 1 || $info[1] < 1 || !in_array($info[2], self::PICTURE_KINDS, true)) {
            throw new deck_exception('deckunreadable');
        }
        [$width, $height] = $info;
        // An open picture takes 4 bytes a pixel, and its smaller copy some more (as panorama::memory_allows()).
        $limit = get_real_size((string)ini_get('memory_limit'));
        if (
            $width * $height > self::MAX_PIXELS
                || ($limit > 0 && $width * $height * 5 + memory_get_usage() >= $limit)
        ) {
            throw new deck_exception('deckpicturetoolarge');
        }
        $image = @imagecreatefromstring($bytes);
        if ($image === false) {
            throw new deck_exception('deckunreadable');
        }
        if ($width > self::PAGE_WIDTH) {
            $scaled = imagescale($image, self::PAGE_WIDTH, max(1, (int)round($height * self::PAGE_WIDTH / $width)));
            if ($scaled !== false) {
                $image = $scaled;
            }
        }
        ob_start();
        imagepng($image, null, 6);
        return (string)ob_get_clean();
    }

    /**
     * Write a picture as a page's PNG file.
     *
     * @param string $dir
     * @param int $n page number
     * @param string $bytes the picture
     * @return string the file's path
     * @throws deck_exception deckunreadable, deckpicturetoolarge, deckrenderfailed
     */
    private static function write_page(string $dir, int $n, string $bytes): string {
        $path = "{$dir}/ready-{$n}.png";
        $png = self::resize_picture($bytes);
        if (file_put_contents($path, $png) !== strlen($png)) {
            throw new deck_exception('deckrenderfailed');
        }
        return $path;
    }
}
