# Campaign workflow editor

The form and the lazy-loaded map edit the same definition. The map supports
group and rule reordering, relationship editing, zoom, mouse panning, and
copying a rule into a group without its old relationships. In relationship
mode, drag a source rule onto a destination to toggle a relationship. The
same action is available by selecting both rules. Groups and rules can also
be duplicated with new identifiers. Group copies retain internal links.
The [desktop screenshot](screenshots/workflow-connections.png) shows a
connection created in an isolated local browser session. Dependencies and
replacements must point to an earlier group. The form provides keyboard
controls for ordering and editing. Undo and redo retain 30 local changes.
Simulation uses the same validated evaluator as checkout.
Conditions support bounded, nested numeric formulas in both editors.
See [numeric expressions](expression-language.md) for evaluation and failure rules.

## Group routes

Use **اتصال مسیر گروه‌ها** to select or drag a source group onto a later
group. This sets its default route. In **مسیرهای گردش کار**, add and order
conditions based on whether a rule in the current or an earlier group was
selected. The first matching condition wins. The final default route is used
when none match. A route can also end evaluation. Groups without a route run
in their normal order.

Routes can only go forward, so evaluation cannot loop. Saving rejects missing
groups or rules, duplicate conditions, and missing or misplaced defaults.
If a route would skip a previously confirmed locked selection, evaluation
requires review. The form and map edit the same routes. Existing definitions
without routes retain their original behavior.

Administrators also get a debounced server-side editor draft. These drafts
are private to the administrator, expire after 30 days, and never publish a
campaign or change a budget. Open the recovery section to restore or delete a
draft. Concurrent updates use a revision check. If another tab changes the
same draft, refresh before continuing. Saving a normal revision removes the
current autosave. Incomplete drafts can be recovered, while normal saving and
publication still require the full definition to validate.
