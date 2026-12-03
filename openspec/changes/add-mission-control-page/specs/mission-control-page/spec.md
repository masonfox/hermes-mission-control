# Spec Delta

## Purpose
The Mission Control page shell: a single-column page in the Hermes web dashboard and Desktop that answers "what needs me, and is everything else moving?" in under a minute, using Hermes theme variables and component kit only.

## ADDED Requirements

### Requirement: Page and navigation entry
The plugin SHALL register one full page route and one sidebar navigation entry labeled "Mission Control" that opens it in both the Hermes Desktop app and the web dashboard. The native Inbox sidebar entry SHALL remain unchanged.

#### Scenario: Open from the sidebar
- **WHEN** Mason clicks the Mission Control nav entry in Desktop or in the web dashboard
- **THEN** the page opens in the main pane with the same content in both hosts
- **AND** the native Inbox nav entry is still present and still opens the native Inbox

#### Scenario: Count badge
- **WHEN** one or more items are in Needs you
- **THEN** the nav entry shows a badge with that count and no badge appears when the count is zero

### Requirement: Single-column section order
The page SHALL render, top to bottom: headline, since-last-visit line with search and bot filter, Needs you, In flight, Reports, keyboard hint footer. Section order SHALL NOT change with content, and the layout on a phone SHALL be the same column, only narrower.

#### Scenario: Phone width
- **WHEN** the viewport is phone width
- **THEN** the same sections appear in the same order with no tab switch
- **AND** an expanded decision stacks the recommendation and its actions first and the reply box below

### Requirement: Template headline
The headline SHALL be assembled from a fixed template using counts and names from the page data. It MUST NOT call a model or any generative service.

#### Scenario: Busy
- **WHEN** four items need Mason and three of them are for librarian
- **THEN** the headline reads "4 things need you. Librarian is waiting on 3. Everything else is moving."

#### Scenario: Singular
- **WHEN** exactly one item needs Mason
- **THEN** the headline reads "1 thing needs you." followed by the waiting-on clause only if one bot owns it

#### Scenario: Healthy
- **WHEN** nothing needs Mason and no job is failing
- **THEN** the headline reads "Nothing needs you. N cards finished since 7:02 AM." with the last-visit time in the page time format

#### Scenario: Broken but not on Mason
- **WHEN** nothing needs Mason and a job has failed but is below the Needs-you failure threshold
- **THEN** the headline reads "Nothing needs you, but <job> has failed <n> time(s)."

#### Scenario: Offline source
- **WHEN** a data source is unavailable
- **THEN** the headline says which source is missing instead of claiming "Nothing needs you"

### Requirement: Since-last-visit line
The page SHALL show "Since you were here at <time>" with counts of new decisions, new reports, and cards done since the previous visit. The baseline time SHALL stay fixed for the duration of one visit and advance when Mason leaves the page. The last-visit time SHALL be stored server-side in the plugin's state file so it is shared across devices.

#### Scenario: Return visit
- **WHEN** Mason opens the page after an earlier visit at 7:02 AM
- **THEN** the line reads "Since you were here at 7:02 AM · 1 new decision · 2 new reports · 3 cards done"

#### Scenario: First visit
- **WHEN** there is no stored last-visit time
- **THEN** the line is omitted rather than invented

### Requirement: Search and bot filter
The page SHALL provide a search field covering card titles, card ids, and report titles and previews, and an "All bots" filter that scopes all three sections to one bot.

#### Scenario: Search by id
- **WHEN** Mason types "t_3b3fb006"
- **THEN** only items whose title or id match remain visible in every section

#### Scenario: Filter from an In-flight link
- **WHEN** Mason clicks "3 waiting on you" on the librarian row
- **THEN** the bot filter is set to librarian and the view moves to Needs you

### Requirement: Card naming
Every kanban card reference SHALL read "Card title (t_id)" with the id at the end of the title, in a smaller, dimmer style, always visible and searchable. Titles MUST wrap to two lines on desktop and phone and MUST NOT be cut off with an ellipsis.

#### Scenario: Long title on a phone
- **WHEN** a card title is longer than one line
- **THEN** it wraps to a second line and the id remains visible at the end of that line

### Requirement: Single time format
All clock times on the page SHALL use the 12-hour format with AM or PM and no leading zero (for example 7:02 AM, 11:00 AM, Sun 6:00 PM). Elapsed waits SHALL use compact durations (5d, 4h, 12m). Clock times SHALL never be shown without AM or PM, and 24-hour times SHALL NOT appear.

#### Scenario: Weekly schedule
- **WHEN** a weekly job is shown with its schedule
- **THEN** it reads "Sun 6:00 PM", not "Sun 18:00"

#### Scenario: Failure time
- **WHEN** a failure is shown
- **THEN** it reads "failed 11:00 AM", not "failed 11:00"

### Requirement: Keyboard model with distinct focus and expanded states
The page SHALL support j/k to move between rows, enter to open or expand, a to approve the recommendation, e to mark done or archive, and s to snooze. The keyboard-focused row and an expanded row SHALL have different visual treatments: focus is a left accent bar plus a focus ring on keyboard use only; expanded is a filled tint with a rotated chevron and no left bar.

#### Scenario: Focused but collapsed
- **WHEN** j moves focus to a collapsed row
- **THEN** it shows the left accent bar and focus ring, with no tint and no expanded content

#### Scenario: Expanded but not focused
- **WHEN** a row is expanded and focus is elsewhere
- **THEN** it shows the tint and chevron state and no left bar

#### Scenario: Focused and expanded
- **WHEN** a row is both
- **THEN** both treatments are visible and distinguishable from each other

### Requirement: Color meaning
Amber SHALL mean only "waiting too long" (stale, over 48 hours). "Waiting on you" in a bot row SHALL use the theme accent color. Red SHALL mean failure. All colors MUST come from theme variables so light, dark, and custom skins work.

#### Scenario: Stale item
- **WHEN** an item has waited more than 48 hours
- **THEN** its wait text is amber and reads "waiting 5d · stale"

#### Scenario: Custom skin
- **WHEN** the user switches to a custom skin
- **THEN** no color on the page remains hard-coded

### Requirement: Counts appear at most twice
Item counts SHALL appear only in the sidebar badge and the headline, plus the per-bot "N waiting on you" link and the In-flight board totals. Section header pills and stat cards MUST NOT be used.

#### Scenario: Section header
- **WHEN** the Needs you section renders
- **THEN** its header shows no count pill
