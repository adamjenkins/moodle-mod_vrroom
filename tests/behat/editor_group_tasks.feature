@mod @mod_vrroom @javascript
Feature: A teacher makes a group task in the room editor
  In order to give a live room work that takes several people
  As a teacher
  I need to say how many people a thing takes to carry, add a task for several people at once and see both kept

  # Shared state stage 4 (DESIGN-shared-state §7). The room editor works without WebGL: the lists and fields are enough.

  Background:
    Given the following "users" exist:
      | username | firstname | lastname | email                |
      | teacher1 | Teacher   | One      | teacher1@example.com |
    And the following "courses" exist:
      | fullname | shortname |
      | Course 1 | C1        |
    And the following "course enrolments" exist:
      | user     | course | role           |
      | teacher1 | C1     | editingteacher |
    And the following "activities" exist:
      | activity | name       | course | idnumber | stationtitles |
      | vrroom   | Campground | C1     | vrroom1  | Fire ring     |
    And the VR room "Campground" has only a thing "Log" that can be carried

  Scenario: A heavy log and a task for two people at once are kept and named
    Given I am on the "Campground" "mod_vrroom > Room editor" page logged in as "teacher1"
    And the VR room room editor is ready
    When I click on "Log" "button" in the "[data-region='vrroom-editor-outline']" "css_element"
    And I set the field "People it takes to carry" to "2"
    And I press the tab key
    And I click on "[data-action='vrroom-editor-tab'][data-tab='tasks']" "css_element"
    And I click on "Add objective" "button"
    And I set the field "Title" in the "[data-objective-index='0']" "css_element" to "Lift the log together"
    And I set the field "Type" in the "[data-objective-index='0']" "css_element" to "Several people at once"
    And I set the field "People" in the "[data-objective-index='0']" "css_element" to "2"
    And I press the tab key
    And I click on "[data-action='vrroom-editor-save']" "css_element"
    Then I should see "All changes saved" in the "[data-region='vrroom-editor-status']" "css_element"
    And I reload the page
    And the VR room room editor is ready
    And I click on "Log" "button" in the "[data-region='vrroom-editor-outline']" "css_element"
    And the field "People it takes to carry" matches value "2"
    And I click on "[data-action='vrroom-editor-tab'][data-tab='tasks']" "css_element"
    And the field "Type" in the "[data-objective-index='0']" "css_element" matches value "Several people at once"
    And the field "People" in the "[data-objective-index='0']" "css_element" matches value "2"
    And I should see "Lift the log together: 2 people at once; Log: 2 people to carry" in the "[data-region='vrroom-mechanics-group']" "css_element"
    And I click on "[data-action='vrroom-editor-tab'][data-tab='story']" "css_element"
    And I should see "\"Lift the log together\" needs 2 people at once"
