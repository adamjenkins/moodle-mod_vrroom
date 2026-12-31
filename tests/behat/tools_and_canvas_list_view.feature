@mod @mod_vrroom @javascript
Feature: Tools in the hand and canvases work in the list view
  In order to take part without 3D
  As a student
  I need to use the tool that is in my hand and to paint a picture that is kept

  Background:
    Given the following "users" exist:
      | username | firstname | lastname | email                |
      | teacher1 | Teacher   | One      | teacher1@example.com |
      | student1 | Student   | One      | student1@example.com |
    And the following "courses" exist:
      | fullname | shortname |
      | Course 1 | C1        |
    And the following "course enrolments" exist:
      | user     | course | role           |
      | teacher1 | C1     | editingteacher |
      | student1 | C1     | student        |
    And the following "activities" exist:
      | activity | name        | course | idnumber |
      | vrroom   | Studio room | C1     | vrroom1  |
    And the VR room "Studio room" has only the tool "The stick", "The ball" to strike and the canvas "My painting"

  Scenario: A student strikes with the tool in the hand, paints with the keys and finds the painting on the activity page
    Given I am on the "Studio room" "vrroom activity" page logged in as "student1"
    When I press "Open the list view"
    And the VR room room is ready
    Then I should see "The ball" in the "[data-region='vrroom-list-tools']" "css_element"
    And I click on "The stick: The ball" "button"
    And I should not see "The ball" in the "[data-region='vrroom-list-tools']" "css_element"
    And I click on "Paint: My painting" "button"
    And I click on "Chalk" "button" in the "[data-region='vrroom-canvasflat']" "css_element"
    And I click on "[data-region='vrroom-canvas-board']" "css_element"
    And I click on "[data-region='vrroom-canvasflat'] [data-action='finish']" "css_element"
    And I click on "[data-region='vrroom-canvasflat'] [data-action='close']" "css_element"
    And I am on the "Studio room" "vrroom activity" page
    And I should see "My painting" in the "[data-region='vrroom-paintings']" "css_element"
    And I log out
    And I am on the "Studio room" "vrroom activity" page logged in as "teacher1"
    And I navigate to "Reports" in current page administration
    And I should see "Student One"
