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

namespace mod_vrroom\local\scene;

defined('MOODLE_INTERNAL') || die();

require_once(__DIR__ . '/scene_validator_test.php');

/**
 * Tests of a room's example people (room_characters, G2): the airport's check-in agent and security officer offered
 * in the editor in the reader's language; a scene holds only the people put in it; the examples are valid scene
 * characters; their endings as task targets.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(room_characters::class)]
final class room_characters_test extends \advanced_testcase {
    /**
     * The airport's examples (the editor's offer): three people (the second guard enforces the house rule), with their
     * texts from the lang file, at the room's staff sides; any other room has none. A scene's characters are only the
     * people it holds.
     */
    public function test_examples_and_own_list(): void {
        $airport = ['type' => 'pack', 'pack' => 'vrroom', 'room' => 'airport'];
        $people = room_characters::examples_for($airport);
        $this->assertSame(['c-airport-checkin', 'c-airport-security', 'c-airport-guard-2'], array_column($people, 'id'));
        $this->assertSame('Check-in agent', $people[0]['name']);
        $this->assertSame(get_string('npc_airport_checkin_a', 'mod_vrroom'), $people[0]['dialogue']['lines']['a']['text']);
        $this->assertSame('To Edinburgh.', $people[0]['dialogue']['lines']['a']['replies'][0]['text']);
        $this->assertSame('roleplay:checkin:b', $people[0]['place']['spot']);
        $this->assertSame('roleplay:security:b', $people[1]['place']['spot']);
        $this->assertSame([], room_characters::examples_for(['type' => 'pack', 'pack' => 'vrroom', 'room' => 'cafe-bar']));
        $this->assertSame([], room_characters::examples_for(null));

        // Only the people a scene holds: the examples never appear by themselves.
        $this->assertSame([], room_characters::of(['environment' => $airport]));
        $this->assertSame([], room_characters::of(['environment' => $airport, 'characters' => []]));
        $own = [['id' => 'c-1', 'name' => 'Pilot']];
        $this->assertSame($own, room_characters::of(['environment' => $airport, 'characters' => $own]));
    }

    /**
     * The examples are valid scene characters (so the editor can save them once copied), and their endings are the
     * task targets the editor offers ('<person>-<ending>').
     */
    public function test_examples_valid_and_their_endings(): void {
        $scene = scene_validator_test::valid_scene();
        $scene['characters'] = room_characters::examples_for(['type' => 'pack', 'pack' => 'vrroom', 'room' => 'airport']);
        $this->assertSame([], scene_validator::validate($scene));
        $endings = \mod_vrroom\local\editor\editor_manager::dialogue_endings($scene['characters'][0]['dialogue']);
        $this->assertSame(['Not_flying', 'No_passport', 'Checked_in'], $endings);
        $security = \mod_vrroom\local\editor\editor_manager::dialogue_endings($scene['characters'][1]['dialogue']);
        $this->assertSame(['Through_security'], $security);
        $this->assertSame([], \mod_vrroom\local\editor\editor_manager::dialogue_endings(null));
    }

    /**
     * Every text the airport's people say or answer (the example people, and the people of the airport story), and what the
     * airport's role-play cards ask of a student ('role-play/<string>').
     *
     * @return array Texts by 'person/line'.
     */
    private static function airport_texts(): array {
        global $CFG;
        $zip = new \ZipArchive();
        self::assertTrue($zip->open($CFG->dirroot . '/mod/vrroom/stories/airport.vrpack') === true);
        $scene = json_decode($zip->getFromName('scenes/airport.json'), true);
        $zip->close();
        $examples = room_characters::examples_for(['type' => 'pack', 'pack' => 'vrroom', 'room' => 'airport']);
        $texts = [];
        foreach (['example' => $examples, 'story' => room_characters::of($scene)] as $from => $people) {
            foreach ($people as $person) {
                foreach ($person['dialogue']['lines'] ?? [] as $id => $line) {
                    $said = array_merge([$line['text']], array_column($line['replies'] ?? [], 'text'));
                    foreach ($said as $n => $text) {
                        $texts["{$from}/{$person['id']}/{$id}/{$n}"] = $text;
                    }
                }
            }
        }
        foreach (get_string_manager()->load_component_strings('mod_vrroom', 'en') as $key => $text) {
            if (preg_match('/^roleplay_airport_.+_prompt$/', $key)) {
                $texts["role-play/{$key}"] = $text;
            }
        }
        return $texts;
    }

    /**
     * The sums of money in a text, in pounds: "£3.50", "fifty pounds", "three pounds fifty", "thirty pence".
     *
     * @param string $text
     * @return string[] As written on a board without the sign ("50", "3.50").
     */
    private static function sums(string $text): array {
        $units = array_flip(['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven',
            'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen']);
        $tens = ['twenty' => 20, 'thirty' => 30, 'forty' => 40, 'fifty' => 50, 'sixty' => 60, 'seventy' => 70, 'eighty' => 80,
            'ninety' => 90];
        $words = $units + $tens;
        $value = fn(string $said): int => (int)array_sum(array_map(fn($w) => $words[$w], preg_split('/[ -]/', trim($said))));
        $number = '(?:' . implode('|', array_reverse(array_keys($words))) . ')';
        $said = "{$number}(?:[ -]{$number})?";
        $text = strtolower($text);
        $format = fn(int $pounds, int $pence): string => $pence ? sprintf('%d.%02d', $pounds, $pence) : (string)$pounds;
        $sums = [];
        preg_match_all('/£(\d+)(?:\.(\d\d))?/', $text, $found, PREG_SET_ORDER);
        foreach ($found as $sum) {
            $sums[] = $format((int)$sum[1], (int)($sum[2] ?? 0));
        }
        preg_match_all("/\\b({$said}) pounds?(?: ({$said})\\b)?/", $text, $found, PREG_SET_ORDER);
        foreach ($found as $sum) {
            $sums[] = $format($value($sum[1]), empty($sum[2]) ? 0 : $value($sum[2]));
        }
        preg_match_all("/\\b({$said}) pence/", $text, $found, PREG_SET_ORDER);
        foreach ($found as $sum) {
            $sums[] = $format(0, $value($sum[1]));
        }
        return $sums;
    }

    /**
     * What the airport's people say agrees with the airport's own signs (Overseer, 2026-12-22: the lines named prices,
     * gates, desks and drinks that no board has): each sum of money, drink, desk, flight and gate is on a board.
     */
    public function test_the_airports_people_agree_with_its_signs(): void {
        $this->assertSame(['3.50', '50', '3.50', '0.85'], self::sums('£3.50, fifty pounds, three pounds fifty, eighty-five pence'));
        $boards = json_decode(file_get_contents(__DIR__ . '/../../fixtures/airport-boards.json'), true);
        $flights = array_column($boards['departures'], 'flight');
        $wrong = [];
        foreach (self::airport_texts() as $where => $text) {
            if (preg_match('/euro|€|dollar|\$/i', $text)) {
                $wrong[] = "{$where}: the boards are in pounds: {$text}";
            }
            foreach (array_diff(self::sums($text), $boards['prices']) as $sum) {
                $wrong[] = "{$where}: £{$sum} is on no board: {$text}";
            }
            $coffees = '/flat white|black coffee|white coffee|mocha|macchiato|espresso|americano|cappuccino|latte/i';
            preg_match_all($coffees, $text, $drinks);
            foreach (array_diff(array_map('strtolower', $drinks[0]), $boards['drinks']) as $drink) {
                $wrong[] = "{$where}: no {$drink} on the menu: {$text}";
            }
            preg_match_all('/\bdesk (\d+)/i', $text, $desks);
            if ($desks[1] && max($desks[1]) > $boards['desks']) {
                $wrong[] = "{$where}: no such desk: {$text}";
            }
            preg_match_all('/\bVR (\d+)/', $text, $named);
            foreach (array_diff($named[1], $flights) as $flight) {
                $wrong[] = "{$where}: VR {$flight} is on no board: {$text}";
            }
            foreach (preg_split('/(?<=[.!?])\s+/', $text) as $sentence) {
                foreach ($boards['departures'] as $city => $departure) {
                    $named = str_contains($sentence, $city) && preg_match('/\bgate (\d+)/', $sentence, $gate);
                    if ($named && (int)$gate[1] !== $departure['gate']) {
                        $wrong[] = "{$where}: {$city} is gate {$departure['gate']}: {$text}";
                    }
                }
            }
        }
        // The check-in example: "To Edinburgh." is answered with that flight's gate.
        $pass = get_string('npc_airport_checkin_c', 'mod_vrroom');
        if (!str_contains($pass, "gate {$boards['departures']['Edinburgh']['gate']},")) {
            $wrong[] = "example: Edinburgh is gate {$boards['departures']['Edinburgh']['gate']}: {$pass}";
        }
        $this->assertSame([], $wrong);
    }

    /**
     * A role-play card sends a student only to a city that the people at that desk can be told: the example agent, and the
     * airport story's (VR Assign, 2026-12-22: the card said Edinburgh, and the example agent could only be told "To Paris.").
     */
    public function test_the_airports_role_play_cards_agree_with_its_people(): void {
        $boards = json_decode(file_get_contents(__DIR__ . '/../../fixtures/airport-boards.json'), true);
        $texts = self::airport_texts();
        $of = fn(string $from): array => array_filter($texts, fn($where) => str_starts_with($where, $from), ARRAY_FILTER_USE_KEY);
        $cities = fn(string $text): array => array_values(array_filter(
            array_keys($boards['departures']),
            fn($city) => str_contains($text, $city)
        ));
        $cards = $of('role-play/');
        $this->assertCount(8, $cards);
        $this->assertSame(['Edinburgh'], $cities($cards['role-play/roleplay_airport_checkin_a_prompt']));
        foreach (['example/c-airport-checkin/', 'story/c-airport-checkin-agent/'] as $agent) {
            $said = $cities(implode(' ', $of($agent)));
            foreach ($cards as $where => $text) {
                $this->assertSame([], array_values(array_diff($cities($text), $said)), "{$where}, {$agent}");
            }
        }
    }
}
