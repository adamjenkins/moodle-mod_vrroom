@mod @mod_vrroom @javascript
Feature: A room's rules change the weather, and the teacher sees it in the preview
  In order to tell a story in which the weather turns
  As a teacher
  I need the preview to show the weather now, and the list view to say when it changes

  # The list view only: no WebGL needed (DESIGN-weather-moods stage 4). The campsite declares rain (contract C5).
  Background:
    Given the following "users" exist:
      | username | firstname | lastname | email                |
      | teacher1 | Teacher   | One      | teacher1@example.com |
    And the following "courses" exist:
      | fullname | shortname | summary |
      | Course 1 | C1        |         |
    And the following "course enrolments" exist:
      | user     | course | role           |
      | teacher1 | C1     | editingteacher |
    And the following "activities" exist:
      | activity | name             | course | idnumber | template | blank_environment |
      | vrroom   | Campground storm | C1     | vrroom1  | blank    | vrroom/campsite   |
    And the VR room "Campground storm" turns the weather to "rain" at the clock time "rainfall" after 2 minutes

  Scenario: The preview starts clear and turns to rain at the clock time
    Given I am on the "Campground storm" "vrroom activity" page logged in as "teacher1"
    When I press "Preview the list view"
    And the VR room room is ready
    Then I should see "Weather now: Clear" in the ".vrroom-preview" "css_element"
    And I should not see "It starts to rain."
    And I press "Jump to rainfall (2 min)"
    And I should see "Weather now: Rain" in the ".vrroom-preview" "css_element"
    And I should see "It starts to rain." in the ".vrroom-list-weather" "css_element"
