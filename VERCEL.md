# Deploy the research update

For an existing Vercel project, use the same database, Supabase Auth accounts, eight environment variables and Git remote. Run **supabase/research-upgrade.sql** in the existing Supabase SQL Editor before deploying. Follow README.md for setup and testing.

From the project root in PowerShell, inspect changed files and commit only the update.

```powershell
git status --short
git add src backend supabase/research-upgrade.sql package.json package-lock.json research.test.js README.md VERCEL.md
git diff --cached --stat
git commit -m "Add annotation quality controls, IRA comparison and research exports"
git push
```

If the connected branch deploys automatically, wait for Vercel to report Ready. Verify /api/health returns version 9.0 and reload each existing browser tab. The Vercel rewrite sends /api requests to api/index.js and preserves query parameters. Retain the existing Vite build command and dist output directory. Confirm the database region matches your project. No new secrets are required.

For a new project, configure the variables from .env.example on Vercel, enable the Node.js runtime, and use the Supabase pooler URL with the database password URL-encoded. The API uses prepared statements disabled. Never commit .env.

## Smoke test

1. Use a staging project with disposable data. Upload Trial and IRA TASK CSVs and an Evaluation ZIP. A CSV can have pair_id,source_en,target_si or pair_id,source,target. The ZIP uses A, B, C and D folders with category-specific CSV filenames.
2. Try submitting without a score, with a pending selection, and with a valid score. Verify No Error and Discard appear separately in completed annotations.
3. Submit both IRA attempts. Check the adjudicator's threshold, excluded count, side-by-side rows, and metrics JSON.
4. Download Trial JSON and IRA TASK JSON in the admin account. Check both responses and sequence order. Check an evaluation flag and its reason after adjudication.
5. In staging, download a backup, delete a single dataset and restore it. Verify the other language pair is unchanged.
