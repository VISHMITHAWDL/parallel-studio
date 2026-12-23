# Parallel Studio 9.0

## Upgrade an existing v8.1 installation

1. Pause submissions and take a database backup before upgrading. Keep your current project folder and local environment settings.
2. Open Supabase SQL Editor for the existing project and run the entire file `supabase/research-upgrade.sql`. This is the only SQL file needed for an existing v8.1 database. It preserves records and can be run again. Leave all tables and accounts in place.
3. Merge the contents of this ZIP into your project root, where package.json lives. Replace matching source files. Keep your own .env, .git and Vercel project settings. Compare any independent local edits first.
4. In PowerShell, from that folder, run the following commands.

```powershell
npm ci
npm test
npm run build
npm run dev
```

5. Open http://localhost:5173 and check the selected language as admin. Local development uses the configured database. Use a test project for destructive tests. Stop the dev server with Ctrl+C. Follow VERCEL.md for deployment. Refresh all existing browser tabs after deployment.

Fresh installations only — run `supabase/schema.sql` followed by `supabase/research-upgrade.sql`. The latter already includes the upload table. Create five distinct Supabase Auth accounts, copy .env.example to .env and set all eight values. Use the database connection URI with encoded password for DATABASE_URL. The anon key is the public client credential. The role emails match authenticated users. Keep credentials out of Git. Use Node.js 22 or 24.

## Research exports

As administrator, select the language pair and open **Dataset management → Research exports**. Download the individual JSON files. Each download captures a consistent snapshot at its own start time.

| Button | Contents |
| --- | --- |
| Trial JSON | Submitted pairs in presentation order for each nonempty attempt |
| IRA TASK JSON | Submitted pairs, threshold, decision and available independent responses for each nonempty attempt |
| Evaluation JSON | Only submitted team pairs with their current annotations, statuses and eligible benchmark pair IDs |
| Adjudication JSON | Pending cases and original flagged submissions alongside their resolutions |
| Edit history JSON | Prior versions across stages, linked to the corresponding sentence and attempt |

In Trial and IRA TASK use `attempts[].pairs[]`. Each item has `position`, `pair_id`, `external_id`, `source`, `target`, `one` and `two`. A null response means that person has not submitted. A response includes its status, errors, category severity, selected text and offsets, translation_score and timestamp. The internal field confidence holds the same score. Offsets are zero-based UTF-16 code units, start inclusive and end exclusive. Use the external CSV identifier with language and dataset for matching across restores. Generated database identifiers change on restore. Unsampled and unsubmitted pairs are omitted. No submissions produces an empty attempts or pairs array. Evaluation uses the original dataset size to check completion. Download Edit history separately for earlier versions. Reset attempts remain exportable unless explicitly cleared or deleted.

As adjudicator, open **Adjudication → Compare annotations → IRA metrics JSON** after both participants finish. This separate summary contains the metrics for the whole chosen attempt, including all 14 category rows. Only the adjudicator sees the IRA results in the application. Administrators can export raw research annotations. Keep downloads private.

## Outcomes and editing

- **Submit & next** saves at least one recorded error and a manually entered integer score of 1–100 for the entire pair.
- **No Error** confirms a usable translation without errors. It also requires a score.
- **Discard** confirms the pair is unusable. It stores no score or errors and advances the queue. Discards count toward progress. They are excluded from agreement statistics and the benchmark ID list.
- **Flag for adjudication** is available in Evaluation. Supply a score and optionally a reason up to 1,000 characters. The reason is preserved in the history when a flag is resolved.
- **Legacy discard** represents the original ambiguous pass status. Older records and scores are retained as recorded. In historical IRA calculations these count as an empty category set, consistent with the previous system. They are counted separately in the comparison and omitted from evaluation benchmark IDs until reclassified. Review old rows before using them for analysis.
- Add or clear any pending highlight before submitting. Completed annotations can be searched by CSV ID, internal pair ID, displayed position or sentence text. Combine this with the recorded error category and status. Search stays within the active stage, language, attempt and role. For a legacy row, choose its actual outcome before saving.
- Previously saved drafts are browser-local. Unsubmitted highlights are temporary. A page reload may lose them.

## How IRA is calculated

The two independent users receive the same sample in the same order. Both must complete Trial first. After both submit the full IRA TASK, calculations omit any pair discarded by either person. A blank metric means it is undefined. Review excluded counts before approving.

| Metric | Definition |
| --- | --- |
| Cohen’s κ | The existing pooled binary category-presence calculation over eligible pairs × 14 categories. This is the approval metric. |
| Exact categories | Fraction of eligible pairs with equal sets of categories, including two empty sets |
| Span F1 | Micro F1 over highlighted Unicode code points. A match requires identical pair, side, category and position. Whitespace counts. No marked text on either side yields an undefined result. |
| Score MAE | Mean absolute difference between whole-pair scores, in points |
| Per category | Each annotator’s positive count, both positive, agreement including mutual absence, and binary κ for that category |

Administrators set the threshold per language in Dataset management. The default is 0.65. Changes apply to pending and future attempts. Existing decisions keep their threshold. Editing a previously approved IRA submission requires confirmation, reopens review at the current threshold and pauses Evaluation. Approval requires a defined κ meeting the threshold and an adjudicator decision. No minimum eligible count beyond a defined score is enforced.

## Data management

- Live progress refreshes about every 10 seconds while the dashboard is visible. Trial and IRA TASK show each account on the latest attempt. Evaluation reports shared team submissions and separate progress for A–D.
- **Download backup** creates a compressed .json.gz file for one language with all stages, samples, records, history, decisions and settings. Save one per language. A backup is private and unencrypted. It excludes credentials, browser drafts and unfinished file transfers.
- **Restore backup** accepts an intact v9 backup for the selected language. Use a trusted file you saved yourself. Type the displayed phrase, such as RESTORE en-si. This replaces all three stages for that language in a transaction. It assigns fresh IDs and recomputes IRA scores. Pause other users first and have them refresh afterward. A research JSON export cannot be restored as a backup.
- **Delete one dataset** supports Trial, IRA TASK, all Evaluation or an individual A–D batch in one language. Check the count and type the displayed confirmation. Dependent submissions and history are deleted. Deleting IRA TASK locks Evaluation. Deleting Trial leaves existing IRA decisions unchanged and blocks entry to IRA TASK until Trial is completed again. Removing the final evaluation batch removes that upload. Adding a deleted batch back to a partially populated upload requires restoring a backup or a complete reimport.
- **Clear all data** applies across languages. Back up every language first. This retains the configured thresholds and accounts.
- Keep the original category visibility and independent sampling rules in mind when designing a benchmark. Blind evaluation and stratified sampling were outside this update.

## Operational notes

Exports and restore use compressed, chunked transfer. Use a current Chrome or Edge browser with DecompressionStream. The app caps archives at 256 MiB uncompressed and 96 MB compressed. Function memory and runtime can impose lower limits. Very long individual sentence pairs may exceed response limits. Test representative files on a staging project before formal collection.
