@mod @mod_vrroom @javascript
Feature: A refused save in the room editor is plain to see
  In order never to lose work without knowing it
  As a teacher
  I need a save that was refused to say so in an alert that stays until I close it, with my changes kept unsaved

  # 2026-12-15: a cut scene's save was refused at 00:48 and the teacher's work was lost without anyone noticing. A save
  # the editor's own task check refused said so only in the status line (and switched to the Tasks tab).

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

  Scenario: A task with no question chosen: the save is refused in an alert, the changes stay, Save works again
    Given I am on the "Campground" "mod_vrroom > Room editor" page logged in as "teacher1"
    And the VR room room editor is ready
    When I click on "[data-action='vrroom-editor-tab'][data-tab='tasks']" "css_element"
    And I click on "Add objective" "button"
    And I set the field "Title" in the "[data-objective-index='0']" "css_element" to "Answer the ranger"
    And I set the field "Type" in the "[data-objective-index='0']" "css_element" to "Answer a question"
    And I press the tab key
    And I click on "[data-action='vrroom-editor-save']" "css_element"
    Then I should see "Choose a question for \"Answer the ranger\"." in the "[data-region='vrroom-editor-note'].alert-danger" "css_element"
    And I should see "Unsaved changes" in the "[data-region='vrroom-editor-status']" "css_element"
    And "[data-action='vrroom-editor-save']:not([disabled])" "css_element" should exist
    And I click on "[data-action='vrroom-editor-note-close']" "css_element"
    And "[data-region='vrroom-editor-note'].d-none" "css_element" should exist
    And I click on "[data-action='vrroom-editor-save']" "css_element"
    And I should see "Choose a question for \"Answer the ranger\"." in the "[data-region='vrroom-editor-note'].alert-danger" "css_element"
    And the field "Title" in the "[data-objective-index='0']" "css_element" matches value "Answer the ranger"
