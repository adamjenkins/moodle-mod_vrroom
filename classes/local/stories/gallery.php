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

/**
 * The story library's page in a course (stories.php): the context of templates/stories.mustache, one card per story
 * (templates/stories_card.mustache). Every text is plain text, escaped by the template.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class gallery {
    /**
     * The page's template context.
     *
     * @param \stdClass $course The course.
     * @param array $stories story_library::list()
     * @param \section_info[] $sections story_library::sections(): [section id => section]
     * @param int $selected The section chosen first (its id), or 0 for the first.
     * @return array
     */
    public static function context(\stdClass $course, array $stories, array $sections, int $selected = 0): array {
        global $CFG;
        require_once($CFG->dirroot . '/course/lib.php');
        $options = [];
        // The format's own names. Unnamed sections that read the same (topics: "New section") also get their number, so
        // a teacher can tell them apart; a name that is already unique (weeks: its dates) is kept as it is.
        $names = [];
        foreach ($sections as $id => $section) {
            // Text, for the card template's own escape: the format gives format_string() output, already escaped.
            $names[$id] = html_entity_decode(get_section_name($course, $section), ENT_QUOTES | ENT_HTML5, 'UTF-8');
        }
        $counts = array_count_values($names);
        foreach ($sections as $id => $section) {
            $name = $names[$id];
            if ($counts[$name] > 1 && (int)$section->section > 0 && trim((string)$section->name) === '') {
                $name = get_string('sectionunnamed', 'mod_vrroom', (object)['name' => $name, 'number' => (int)$section->section]);
            }
            $options[] = ['id' => (int)$id, 'name' => $name, 'selected' => (int)$id === $selected];
        }
        $cards = [];
        $n = 0;
        foreach ($stories as $story) {
            $cards[] = self::card($course, $story, $options, 'vrroom-story-' . $n++);
        }
        return ['hasstories' => $cards !== [], 'stories' => $cards];
    }

    /**
     * One story's card.
     *
     * @param \stdClass $course The course.
     * @param array $story The story (story_library::list()).
     * @param array $sections The section choices [{id, name, selected}].
     * @param string $uid A unique id prefix for the card's elements.
     * @return array
     */
    private static function card(\stdClass $course, array $story, array $sections, string $uid): array {
        $title = $story['title'];
        $fileurl = fn(string $what) => (new \moodle_url('/mod/vrroom/storyfile.php', ['course' => $course->id,
            'story' => $story['id'], 'what' => $what]))->out(false);
        return [
            'uid' => $uid,
            'id' => $story['id'],
            'title' => $title,
            'source' => get_string($story['source'] === 'plugin' ? 'storysourceplugin' : 'storysourcelibrary', 'mod_vrroom'),
            'summary' => $story['summary'],
            'hasmore' => $story['more'] !== [],
            'more' => array_map(fn(array $block) => isset($block['items'])
                ? ['text' => '', 'hasitems' => true, 'items' => $block['items']]
                : ['text' => $block['text'], 'hasitems' => false, 'items' => []], $story['more']),
            'haspreview' => $story['preview'] !== null,
            'previewurl' => $story['preview'] !== null ? $fileurl('preview') : '',
            'previewalt' => get_string('storypicture', 'mod_vrroom', $title),
            'rooms' => $story['rooms'],
            'uses' => self::uses($story['uses']),
            'hasuses' => self::uses($story['uses']) !== [],
            'actionurl' => story_library::url((int)$course->id)->out(false),
            'courseid' => (int)$course->id,
            'sesskey' => sesskey(),
            'sections' => $sections,
            'uselabel' => get_string('storyuselabel', 'mod_vrroom', $title),
            'downloadurl' => $fileurl('package'),
            'downloadlabel' => get_string('storydownloadlabel', 'mod_vrroom', $title),
        ];
    }

    /**
     * What a story uses, one plain-text line each.
     *
     * @param array $uses The story's uses.
     * @return string[]
     */
    public static function uses(array $uses): array {
        $lines = [];
        if ($uses['people']) {
            $lines[] = get_string('storyusespeople', 'mod_vrroom', implode(', ', $uses['people']));
        }
        if ($uses['houserules']) {
            $lines[] = get_string('storyuseshouserules', 'mod_vrroom', $uses['houserules']);
        }
        if ($uses['clock']) {
            $lines[] = get_string('storyusesclock', 'mod_vrroom');
        }
        if ($uses['meters']) {
            $lines[] = get_string('storyusesmeters', 'mod_vrroom', implode(', ', $uses['meters']));
        }
        if ($uses['cutscenes']) {
            $lines[] = get_string('storyusescutscenes', 'mod_vrroom', $uses['cutscenes']);
        }
        return $lines;
    }
}
