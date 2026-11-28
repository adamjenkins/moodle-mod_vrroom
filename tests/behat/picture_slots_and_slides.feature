@mod @mod_vrroom @javascript @_file_upload
Feature: Teachers fill a room's picture slots and put slides on its screen
  In order to show my own pictures and slides in a ready-made room
  As a teacher
  I need to fill the room's picture slots and upload slides for its screen, and students see them in the list view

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
      | activity | name    | course | idnumber | stationtitles     | gallery_environment         |
      | vrroom   | Gallery | C1     | vrroom1  | Welcome\|Portrait | vrroom/twostorey-gallery    |
      | vrroom   | Lecture | C1     | vrroom2  | Welcome\|Question | vrroom/raked-lecture-hall   |

  Scenario: Fill a picture slot, describe the picture and take it out again
    Given I am on the "Gallery" "mod_vrroom > Room editor" page logged in as "teacher1"
    And the VR room room editor is ready
    Then I should see "Picture slots"
    And I should see "Picture 1" in the "[data-region='vrroom-editor-slots']" "css_element"
    When I click on "Put a picture in Picture 1" "button"
    And I upload "mod/vrroom/tests/fixtures/slot-picture.png" file to "File" filemanager
    And I click on "Save changes" "button" in the ".modal-dialog" "css_element"
    Then I should see "slot-picture.png" in the "[data-region='vrroom-editor-slots']" "css_element"
    When I click on "Description of the picture in Picture 1" "button"
    And I set the field "Description" to "A yellow card with a white band"
    And I press the tab key
    And I click on "Save" "button" in the "[data-region='vrroom-editor']" "css_element"
    Then I should see "All changes saved" in the "[data-region='vrroom-editor-status']" "css_element"
    When I click on "Remove the picture from Picture 1" "button"
    Then I should not see "slot-picture.png" in the "[data-region='vrroom-editor-slots']" "css_element"

  Scenario: Upload slides for the screen, see them prepared, and find them in the list view
    Given I am on the "Lecture" "mod_vrroom > Room editor" page logged in as "teacher1"
    And the VR room room editor is ready
    When I click on "Upload slides for Screen" "button"
    And I upload "mod/vrroom/tests/fixtures/slide-1.png" file to "Slides" filemanager
    And I upload "mod/vrroom/tests/fixtures/slide-2.png" file to "Slides" filemanager
    And I click on "Save changes" "button" in the ".modal-dialog" "css_element"
    Then I should see "Preparing your slides" in the "[data-region='vrroom-editor-slots']" "css_element"
    And I run all adhoc tasks
    And I wait until "2 slides" "text" exists
    And I log out
    And I am on the "Lecture" "vrroom activity" page logged in as "student1"
    And I press "Open the list view"
    And the VR room room is ready
    Then "img[alt='Slide 1 of 2']" "css_element" should exist
    And "img[alt='Slide 2 of 2']" "css_element" should exist

  Scenario: Choose who may present in a live room
    Given I am on the "Lecture" "vrroom activity editing" page logged in as "teacher1"
    And I expand all fieldsets
    When I set the following fields to these values:
      | Live mode       | On, fixed rooms                                |
      | Who can present | Teachers, and anyone standing at the lectern   |
    And I press "Save and return to course"
    And I am on the "Lecture" "vrroom activity editing" page
    And I expand all fieldsets
    Then the field "Who can present" matches value "Teachers, and anyone standing at the lectern"
