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

        $task = new \mod_vrroom\task\render_deck();
        $task->set_custom_data(['deckid' => (int)$deck->id]);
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
     * Render a deck's upload into pages (run by the adhoc task).
     *
     * @param int $deckid
     * @return string 'ready', 'failed', 'waiting' (a converter is still working: run again later) or 'gone'
     */
    public static function render(int $deckid): string {
        global $DB;
        $deck = $DB->get_record('vrroom_decks', ['id' => $deckid]);
        if (!$deck) {
            return 'gone';
        }
        $cm = get_coursemodule_from_instance('vrroom', $deck->vrroomid, 0, false, IGNORE_MISSING);
        if (!$cm) {
            return 'gone';
        }
        $context = \context_module::instance($cm->id);
        $fs = get_file_storage();
        $sources = $fs->get_area_files($context->id, 'mod_vrroom', self::SOURCE_AREA, $deckid, 'filename', false);
        try {
            $pages = self::render_files($context, $deckid, array_values($sources));
        } catch (deck_exception $e) {
            if ($e->errorcode === 'deckwaiting') {
                return 'waiting';
            }
            $fs->delete_area_files($context->id, 'mod_vrroom', self::NEW_AREA, $deckid);
            $deck->state = 'failed';
            $deck->error = $e->errorcode;
            $deck->timemodified = time();
            $DB->update_record('vrroom_decks', $deck);
            return 'failed';
        }
        // The new pages replace the old ones in one go.
        $fs->delete_area_files($context->id, 'mod_vrroom', self::PAGES_AREA, $deckid);
        foreach ($fs->get_area_files($context->id, 'mod_vrroom', self::NEW_AREA, $deckid, 'filename', false) as $file) {
            $fs->create_file_from_storedfile(['filearea' => self::PAGES_AREA], $file);
        }
        $fs->delete_area_files($context->id, 'mod_vrroom', self::NEW_AREA, $deckid);
        $deck->pages = $pages;
        $deck->state = 'ready';
        $deck->error = '';
        $deck->timemodified = time();
        $DB->update_record('vrroom_decks', $deck);
        return 'ready';
    }

    /**
     * Render the uploaded files into NEW_AREA as /1.png, /2.png, ...
     *
     * @param \context_module $context
     * @param int $deckid
     * @param \stored_file[] $sources
     * @return int number of pages
     * @throws deck_exception with a string key: deckunreadable, decknoconverter, decknogs, decktoomanypages,
     *     deckwaiting (try again later)
     */
    private static function render_files(\context_module $context, int $deckid, array $sources): int {
        if (!$sources) {
            throw new deck_exception('deckunreadable');
        }
        $fs = get_file_storage();
        $fs->delete_area_files($context->id, 'mod_vrroom', self::NEW_AREA, $deckid);
        $extension = strtolower(pathinfo($sources[0]->get_filename(), PATHINFO_EXTENSION));
        if (count($sources) > 1 || in_array($extension, self::PICTURE_TYPES, true)) {
            if (count($sources) > self::max_pages()) {
                throw new deck_exception('decktoomanypages');
            }
            $n = 0;
            foreach ($sources as $source) {
                $ext = strtolower(pathinfo($source->get_filename(), PATHINFO_EXTENSION));
                if (!in_array($ext, self::PICTURE_TYPES, true)) {
                    throw new deck_exception('deckunreadable');
                }
                $png = self::resize_picture($source->get_content());
                $n++;
                self::store_page($context, $deckid, $n, $png);
            }
            return $n;
        }
        $pdf = $sources[0];
        if ($extension !== 'pdf') {
            $pdf = self::convert_to_pdf($sources[0]);
        }
        return self::render_pdf($context, $deckid, $pdf);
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
     * @param \context_module $context
     * @param int $deckid
     * @param \stored_file $pdf
     * @return int number of pages
     * @throws deck_exception decknogs, deckunreadable, decktoomanypages
     */
    private static function render_pdf(\context_module $context, int $deckid, \stored_file $pdf): int {
        global $CFG;
        $gs = (string)($CFG->pathtogs ?? '');
        if ($gs === '' || !is_executable($gs)) {
            throw new deck_exception('decknogs');
        }
        $dir = make_request_directory();
        $input = $dir . '/deck.pdf';
        $pdf->copy_content_to($input);
        $max = self::max_pages();
        // One page more than allowed tells a deck that is too long; 150 dpi, then scaled to PAGE_WIDTH.
        $command = escapeshellarg($gs) . ' -q -sDEVICE=png16m -dSAFER -dBATCH -dNOPAUSE -r150 -dTextAlphaBits=4'
            . ' -dGraphicsAlphaBits=4 -dFirstPage=1 -dLastPage=' . ($max + 1)
            . ' -sOutputFile=' . escapeshellarg($dir . '/page-%d.png') . ' ' . escapeshellarg($input) . ' 2>&1';
        $output = [];
        $result = 0;
        exec($command, $output, $result);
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
        for ($i = 1; $i <= $n; $i++) {
            self::store_page($context, $deckid, $i, self::resize_picture((string)file_get_contents($dir . "/page-{$i}.png")));
        }
        return $n;
    }

    /**
     * A picture as a PNG at most PAGE_WIDTH wide.
     *
     * @param string $bytes the picture
     * @return string PNG bytes
     * @throws deck_exception deckunreadable
     */
    private static function resize_picture(string $bytes): string {
        $image = @imagecreatefromstring($bytes);
        if ($image === false) {
            throw new deck_exception('deckunreadable');
        }
        $width = imagesx($image);
        $height = imagesy($image);
        if ($width > self::PAGE_WIDTH) {
            $scaled = imagescale($image, self::PAGE_WIDTH, (int)round($height * self::PAGE_WIDTH / $width));
            if ($scaled !== false) {
                $image = $scaled;
            }
        }
        ob_start();
        imagepng($image, null, 6);
        return (string)ob_get_clean();
    }

    /**
     * Store one rendered page in NEW_AREA.
     *
     * @param \context_module $context
     * @param int $deckid
     * @param int $n page number
     * @param string $png PNG bytes
     */
    private static function store_page(\context_module $context, int $deckid, int $n, string $png): void {
        get_file_storage()->create_file_from_string([
            'contextid' => $context->id,
            'component' => 'mod_vrroom',
            'filearea' => self::NEW_AREA,
            'itemid' => $deckid,
            'filepath' => '/',
            'filename' => "{$n}.png",
            'mimetype' => 'image/png',
        ], $png);
    }
}
