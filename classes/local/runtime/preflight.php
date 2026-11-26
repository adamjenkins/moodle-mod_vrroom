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

namespace mod_vrroom\local\runtime;

/**
 * Asks a run mode whether its live rooms will work (base::live_preflight()) and draws the answer.
 *
 * The run mode's answer is plain text; everything is escaped here.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class preflight {
    /** @var string[] Bootstrap alert class by status. */
    private const ALERT = ['ok' => 'alert-success', 'warning' => 'alert-warning', 'fail' => 'alert-danger'];

    /** @var string[] Notification type by status. */
    private const NOTIFICATION = ['ok' => 'success', 'warning' => 'warning', 'fail' => 'error'];

    /**
     * The run mode's check, cleaned up, or null when it has nothing to say (or fails).
     *
     * @param base $runtime the run mode
     * @param \stdClass|null $vrroom activity row, null on the "add" form
     * @param \context $context module context, or course context on "add"
     * @return array|null ['status', 'headline', 'detail', 'fix' => string[], 'link' => ['url', 'text']|null]
     */
    public static function check(base $runtime, ?\stdClass $vrroom, \context $context): ?array {
        try {
            $result = $runtime->live_preflight($vrroom, $context);
        } catch (\Throwable $e) {
            debugging('Live pre-flight check of ' . $runtime->get_name() . ' failed: ' . $e->getMessage(), DEBUG_DEVELOPER);
            return null;
        }
        return self::normalise($result);
    }

    /**
     * Clean a run mode's answer: known status, strings, a list of fix steps, a link as an array.
     *
     * @param mixed $result what live_preflight() returned
     * @return array|null
     */
    public static function normalise($result): ?array {
        if (is_object($result)) {
            $result = (array)$result;
        }
        if (!is_array($result)) {
            return null;
        }
        $status = $result['status'] ?? null;
        if (!is_string($status) || !isset(self::ALERT[$status])) {
            return null;
        }
        $text = fn($value): string => is_scalar($value) ? trim((string)$value) : '';
        $fix = [];
        foreach (is_array($result['fix'] ?? null) ? $result['fix'] : [] as $step) {
            if ($text($step) !== '') {
                $fix[] = $text($step);
            }
        }
        $link = $result['link'] ?? null;
        if (is_object($link)) {
            $link = (array)$link;
        }
        if (
            !is_array($link) || preg_match('~^https?://\S+$~', $text($link['url'] ?? null)) !== 1
                || $text($link['text'] ?? null) === ''
        ) {
            $link = null;
        } else {
            $link = ['url' => $text($link['url']), 'text' => $text($link['text'])];
        }
        $checked = [
            'status' => $status,
            'headline' => $text($result['headline'] ?? null),
            'detail' => $text($result['detail'] ?? null),
            'fix' => $fix,
            'link' => $link,
        ];
        if ($checked['headline'] === '' && $checked['detail'] === '' && !$fix) {
            return null;
        }
        return $checked;
    }

    /**
     * The check's content, escaped: headline in <strong>, detail in <p>, fix steps in <ol>, the link.
     *
     * @param array $check what check() returned
     * @return string HTML
     */
    public static function render_body(array $check): string {
        $html = '';
        if ($check['headline'] !== '') {
            $html .= \html_writer::tag('strong', s($check['headline']));
        }
        if ($check['detail'] !== '') {
            $html .= \html_writer::tag('p', s($check['detail']), ['class' => 'mb-1']);
        }
        if ($check['fix']) {
            $items = '';
            foreach ($check['fix'] as $step) {
                $items .= \html_writer::tag('li', s($step));
            }
            $html .= \html_writer::tag('ol', $items, ['class' => 'mb-1']);
        }
        if ($check['link'] !== null) {
            // The link text is escaped here; html_writer::link() escapes the URL attribute itself.
            $link = \html_writer::link(new \moodle_url($check['link']['url']), s($check['link']['text']));
            $html .= \html_writer::tag('p', $link, ['class' => 'mb-0']);
        }
        return $html;
    }

    /**
     * The check as a Bootstrap alert, for a static form element.
     *
     * @param array $check what check() returned
     * @return string HTML
     */
    public static function render_alert(array $check): string {
        return \html_writer::div(self::render_body($check), 'alert ' . self::ALERT[$check['status']] . ' mb-0');
    }

    /**
     * Notification type of a check, for $OUTPUT->notification().
     *
     * @param array $check what check() returned
     * @return string 'success', 'warning' or 'error'
     */
    public static function notification_type(array $check): string {
        return self::NOTIFICATION[$check['status']];
    }
}
