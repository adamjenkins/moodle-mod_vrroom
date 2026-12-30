@mod @mod_vrroom @javascript
Feature: A teacher lets checkpoints come in a random order
  In order to make a race that is different every time
  As a teacher
  I need to put tasks on cards with a clue each, and the student to get one after another

  # The room editor and the list view work without WebGL.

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
      | activity | name     | course | idnumber | stationtitles           |
      | vrroom   | The race | C1     | vrroom1  | Mill\|Bridge\|Old tower |

  Scenario: Three stations in a random order, with a clue on each card
    Given I am on the "The race" "mod_vrroom > Room editor" page logged in as "teacher1"
    And the VR room room editor is ready
    When I click on "[data-action='vrroom-editor-tab'][data-tab='tasks']" "css_element"
    And I click on "Add a random order" "button"
    And I set the field "Name" in the "[data-shuffle-index='0']" "css_element" to "The chase"
    And I press the tab key
    And I click on "Add a card" "button" in the "[data-shuffle-index='0']" "css_element"
    And I click on "Add a text" "button" in the "[data-shuffle-index='0']" "css_element"
    And I set the field "clue" in the "[data-shuffle-index='0'] [data-card-index='1']" "css_element" to "Over the water"
    And I press the tab key
    And I set the field "Always last" in the "[data-shuffle-index='0']" "css_element" to "Visit Old tower"
    And I click on "[data-action='vrroom-editor-save']" "css_element"
    Then I should see "All changes saved" in the "[data-region='vrroom-editor-status']" "css_element"
    And I reload the page
    And the VR room room editor is ready
    And I click on "[data-action='vrroom-editor-tab'][data-tab='tasks']" "css_element"
    And the field "Name" in the "[data-shuffle-index='0']" "css_element" matches value "The chase"
    And the field "clue" in the "[data-shuffle-index='0'] [data-card-index='1']" "css_element" matches value "Over the water"
    And "[data-shuffle-index='0'] [data-card-index='2']" "css_element" should exist
