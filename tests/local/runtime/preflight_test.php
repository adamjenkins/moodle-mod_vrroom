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
 * Tests for the live room pre-flight check a run mode gives teachers.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(preflight::class)]
final class preflight_test extends \advanced_testcase {
    /**
     * A run mode's answer with entity payloads in every text and a safe link.
     *
     * @return array
     */
    private function answer(): array {
        return [
            'status' => 'warning',
            'headline' => 'Theo &amp; <b>bold</b>',
            'detail' => 'Detail <script>x</script>',
            'fix' => ['Step <i>one</i>', '', '  ', 'Step & two'],
            'link' => (object)['url' => 'https://example.com/help?a=1&b=2', 'text' => 'Help <u>me</u>'],
        ];
    }

    /**
     * Every text is escaped at the sink, empty fix steps are dropped and the link keeps its text escaped.
     */
    public function test_render_body_escapes_every_part(): void {
        $this->resetAfterTest();
        $check = preflight::normalise($this->answer());
        $this->assertSame(['Step <i>one</i>', 'Step & two'], $check['fix']);
        $html = preflight::render_body($check);
        $this->assertStringContainsString('<strong>Theo &amp;amp; &lt;b&gt;bold&lt;/b&gt;</strong>', $html);
        $this->assertStringContainsString('Detail &lt;script&gt;x&lt;/script&gt;', $html);
        $this->assertStringContainsString('<li>Step &lt;i&gt;one&lt;/i&gt;</li>', $html);
        $this->assertStringContainsString('<li>Step &amp; two</li>', $html);
        $this->assertStringContainsString('>Help &lt;u&gt;me&lt;/u&gt;</a>', $html);
        $this->assertStringNotContainsString('<script>', $html);
        $this->assertStringNotContainsString('<b>', $html);
        $this->assertStringContainsString('alert-warning', preflight::render_alert($check));
        $this->assertSame('warning', preflight::notification_type($check));
    }

    /**
     * A link that is not http(s) is dropped; unknown statuses and empty answers give nothing.
     */
    public function test_normalise_rejects_bad_input(): void {
        $answer = $this->answer();
        $answer['link'] = ['url' => 'javascript:alert(1)', 'text' => 'Click'];
        $this->assertNull(preflight::normalise($answer)['link']);
        $answer['link'] = ['url' => 'https://example.com/', 'text' => '  '];
        $this->assertNull(preflight::normalise($answer)['link']);
        $this->assertNull(preflight::normalise(array_merge($this->answer(), ['status' => 'great'])));
        $this->assertNull(preflight::normalise(['status' => 'ok', 'headline' => '', 'detail' => '', 'fix' => []]));
        $this->assertNull(preflight::normalise('Live rooms will work.'));
        $this->assertNull(preflight::normalise(null));
        $this->assertSame('ok', preflight::normalise((object)['status' => 'ok', 'headline' => 'Fine'])['status']);
    }
}
