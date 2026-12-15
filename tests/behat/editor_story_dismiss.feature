@mod @mod_vrroom @javascript
Feature: A teacher dismisses a story warning that is fine by design
  In order to keep the Story tab's problems to the ones that need work
  As a teacher
  I need to dismiss a warning for myself, keep it dismissed and bring it back

  # The airport's nested zones (zone_nested) are by design. A dismissal is each teacher's own preference.

  Background:
    Given the following "users" exist:
      | username | firstname | lastname | email                |
      | teacher1 | Teacher   | One      | teacher1@example.com |
      | teacher2 | Teacher   | Two      | teacher2@example.com |
    And the following "courses" exist:
      | fullname | shortname |
      | Course 1 | C1        |
    And the following "course enrolments" exist:
      | user     | course | role           |
      | teacher1 | C1     | editingteacher |
      | teacher2 | C1     | editingteacher |
    And the following "activities" exist:
      | activity | name             | course | idnumber | template | blank_environment |
      | vrroom   | Airport check-in | C1     | vrroom1  | blank    | vrroom/airport    |

  Scenario: A dismissed warning stays dismissed for its teacher only, and Show again brings it back
    Given I am on the "Airport check-in" "mod_vrroom > Room editor" page logged in as "teacher1"
    And the VR room room editor is ready
    And I click on "[data-action='vrroom-editor-tab'][data-tab='story']" "css_element"
    And I should see "lies wholly inside" in the "[data-region='vrroom-story-problems']" "css_element"
    When I click on "//li[contains(., 'lies wholly inside')]//button[@data-story-dismiss]" "xpath_element"
    Then I should see "Dismissed (1)" in the "[data-region='vrroom-story-problems']" "css_element"
    And I should not see "lies wholly inside" in the "[data-region='vrroom-story-problems']" "css_element"
    And I reload the page
    And the VR room room editor is ready
    And I click on "[data-action='vrroom-editor-tab'][data-tab='story']" "css_element"
    And I should see "Dismissed (1)" in the "[data-region='vrroom-story-problems']" "css_element"
    And I should not see "lies wholly inside" in the "[data-region='vrroom-story-problems']" "css_element"
    And I log out
    # Another teacher of the course still sees it.
    And I am on the "Airport check-in" "mod_vrroom > Room editor" page logged in as "teacher2"
    And the VR room room editor is ready
    And I click on "[data-action='vrroom-editor-tab'][data-tab='story']" "css_element"
    And I should see "lies wholly inside" in the "[data-region='vrroom-story-problems']" "css_element"
    And I should not see "Dismissed (" in the "[data-region='vrroom-story-problems']" "css_element"
    And I log out
    # Show again brings it back, and it stays back.
    And I am on the "Airport check-in" "mod_vrroom > Room editor" page logged in as "teacher1"
    And the VR room room editor is ready
    And I click on "[data-action='vrroom-editor-tab'][data-tab='story']" "css_element"
    And I click on "Dismissed (1)" "text" in the "[data-region='vrroom-story-dismissed']" "css_element"
    And I click on "//li[contains(., 'lies wholly inside')]//button[contains(., 'Show again')]" "xpath_element"
    And I should see "lies wholly inside" in the "[data-region='vrroom-story-problems']" "css_element"
    And I should not see "Dismissed (" in the "[data-region='vrroom-story-problems']" "css_element"
    And I reload the page
    And the VR room room editor is ready
    And I click on "[data-action='vrroom-editor-tab'][data-tab='story']" "css_element"
    And I should see "lies wholly inside" in the "[data-region='vrroom-story-problems']" "css_element"
    And I should not see "Dismissed (" in the "[data-region='vrroom-story-problems']" "css_element"
