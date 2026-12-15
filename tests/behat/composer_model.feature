@mod @mod_vrroom @javascript
Feature: A teacher makes a room from an uploaded 3D model in the room composer
  In order to use a room I modelled myself
  As a teacher
  I need to choose my .glb model, see its size against the advice, put the start on its floor and save it

  # Everything here is done in the list view, which works with or without WebGL (without it the composer shows a
  # plain panel instead of the 3D view), so this runs in any browser CI has. The model is a 4 x 4 m floor at y 0:
  # the composer's model-flat-floor walk fixture, written as a .glb into the activity's own files.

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
      | activity | name | course | idnumber |
      | vrroom   | Hall | C1     | vrroom1  |
    And the VR room "Hall" has the uploaded model "hall.glb" made from the composer fixture "model-flat-floor"

  Scenario: Choose the model, see its budget, put the start by number fields, save and find the room in the editor
    Given I am on the "Hall" "mod_vrroom > Room composer" page logged in as "teacher1"
    And I set the field "Room title" to "Model hall"
    When I click on "Use a 3D model (.glb)" "radio"
    And I set the field "Model" to "hall.glb"
    # The server's figures of the file (glb_inspector), as advice: none is past package_limits::ADVICE.
    Then I should see "Triangles: 2" in the "[data-region='composer-budget']" "css_element"
    And I should see "Draw calls: 1" in the "[data-region='composer-budget']" "css_element"
    And I should see "Nodes: 1" in the "[data-region='composer-budget']" "css_element"
    And I should see "Largest picture: none" in the "[data-region='composer-budget']" "css_element"
    And I should see "File size:" in the "[data-region='composer-budget']" "css_element"
    And I should not see "may load slowly" in the "[data-region='composer-budget']" "css_element"
    # The new room's start (z 2, on the floor's edge) is moved to the middle of the model, where its floor is.
    And the field with xpath "//input[@data-row='place:0'][@data-field='z']" matches value "0"
    And I should see "All the floor can be reached from the start." in the "[data-region='composer-problems']" "css_element"
    And I set the field with xpath "//input[@data-row='place:0'][@data-field='x']" to "1"
    And I press the tab key
    And I should see "start moved to x 1, z 0" in the "[data-region='composer-list'] [role='status']" "css_element"
    # The height comes from the model's walk floor.
    And the field with xpath "//input[@data-row='place:0'][@data-field='y']" matches value "0"
    And I click on "[data-action='composer-save']" "css_element"
    And I should see "Saved."
    And I am on the "Hall" "mod_vrroom > Room editor" page
    And the VR room room editor is ready
    And the "Surroundings" select box should contain "Model hall"
