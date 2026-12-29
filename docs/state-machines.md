# State machines

Update the matching section and test when you change a transition. Test filenames refer to `tests/`.

## Saving settings

Before a save or reset replaces unreadable settings, `saveSettings` keeps the exact text under the same key with `:backup` at the end. Each key keeps its latest unreadable copy. The page offers a download. If the browser refuses the backup, the original stays in place and the page reports that changes were not saved.

The notice asks for a download before reload if any copy exists only on this page. Confirming deletion clears the notice and download for the reset keys only.

When there is no room for a backup, Reset in Framework, Pattern or Glass Card offers the original for download. Cancel, Escape and closing the dialog leave settings alone. Only “Delete original and reset” allows the tool to discard the original. If another tab changes the settings or their backup, the dialog updates the download and asks again. If a removal fails, the tool restores earlier removals and shows the save warning. If the browser also blocks restoration, the page keeps the text available to download until reload.

See `framework-reset.test.mjs`, `settings-tabs.test.mjs`, `framework-elements.test.mjs`, `framework-site-theme.test.mjs`, `pattern-tabs.test.mjs` and `glass-tabs.test.mjs`.

## Framework settings

`mergeState` restores saved differences over starter defaults. `persistState` saves only the open panel or selected element on navigation. For design edits, `updatedSettings` compares this tab's controls with their previous values and applies the changes to the latest saved settings. `mergeColors` matches palette rows by ID, using their original position for older saves. `updatePrimitives` applies only this tab's changes to the latest saved values, keeping other edits from open tabs. Until reload, the Framework settings bar, Preview and export use the values shown in this tab. Framework Reset clears saved differences. After confirmed deletion it cancels any pending preview update and refreshes the controls without writing the defaults back. If the browser refuses Reset, even opening a panel or choosing an element retries the full change until a save succeeds.

See `settings-tabs.test.mjs` and `settings-bar.test.mjs`.

## Element CSS

`editRuleDeclarations` saves valid CSS by rule path. Invalid text becomes a draft and Preview keeps the last valid result. If storage refuses a draft or its removal, the editor reports it. `select` and `acceptAccessibilityRepair` read the latest saved rules. `prepareAccessibilityRepair` checks both measured declarations before applying a suggestion. If the rule has changed, the dialog refreshes its suggestions from the saved rules. It shows the error and moves focus to the first new option or the heading. `resetElement` and `resetGroup` clear only the matching edits and drafts. `resetFramework` clears them all.

See `framework-elements.test.mjs` and `accessibility-repair.test.mjs`.

## Framework startup

`createStartupQueue` starts immediately unless saved edits require the CSS parser. `afterStart` queues events in order while startup or a parser download is pending. A failed download allows a retry. `catchUpDroppedEdits` replays skipped edits before export. Export waits until the edits apply or a reset clears them.

See `site-speed.test.mjs`.

## Export and contrast

`continueWithContrastDecision` calls `validate`. An unapplied edit or unavailable file stops the action. A contrast advisory holds the action in `pendingExport`. Accepting a repair runs the checks again. `cancelImprovements` continues without a repair. Closing the main export dialog clears the pending action.

See `site-speed.test.mjs`, `framework-export-artifacts.test.mjs` and `accessibility-repair.test.mjs`.

## Pattern editor

`applyCss` and `applyHtml` keep the last valid preview while text is invalid. Valid edits, appearance controls and export names use `latestState` to preserve other saved fields. `applyState` refreshes the same pattern after a storage event without writing it back. If a save fails, the next edit combines unsaved changes with the latest saved fields and tries again. Reset removes the saved pattern and restores its defaults.

See `pattern-tabs.test.mjs` and `pattern-packages.test.mjs`.

## Glass card

`parseStoredGlassCardSettings` starts with saved values or defaults. `updateSetting` previews input and saves on change. Light movement saves on pointer release, cancellation or an arrow key. Scene selection saves immediately. `persist` merges changed fields into the latest saved card. Reset removes the saved card.

See `glass-tabs.test.mjs` and `glass-card.test.mjs`.

## Agent work graph

`validateAgentGraph` checks pending, in-progress, completed, blocked and cancelled tasks. `readyAgentNodes` offers pending tasks once their dependencies have evidence of completion or an approved human decision. It allows only one production writer at a time.

See `agent-graph.test.mjs`.
