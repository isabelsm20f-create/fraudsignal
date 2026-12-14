# User testing

| File | What it does |
|---|---|
| `create_form.gs` | Google Apps Script. It creates the anonymous bilingual questionnaire (about 4 minutes), its response Google Sheet and a Summary tab, in the account that runs it. |
| `analyze_responses.py` | Turns the downloaded responses (CSV) into `validation/user_testing_summary.md` (aggregates only). Comments go to the private `data_private/user_testing/comments.md`. |

**Create the form, once, about 2 minutes:**
1. Go to https://script.google.com and choose **New project**.
2. Paste `create_form.gs` over the sample code, then **Save**.
3. Pick `createFraudSignalForm` in the function menu, then **Run** → **Review permissions**. Choose your account and
   allow access. The script asks only for permission to create a form and a sheet in your own Drive.
4. Open **Execution log**. It shows the link to share with testers, the edit link and the Sheet link.
5. Optional: open the form, use **Preview** (eye icon) and send one test answer. Then delete that answer in
   **Responses**, so it is not counted.

**Analyse, after testing:**
1. In the Sheet, choose **File → Download → CSV**, and save it as `data_private/user_testing/responses.csv`.
2. Run `.venv/bin/python user_testing/analyze_responses.py`.
3. Copy the results and themes into `FINAL_PROJECT_SUMMARY.md` §10.

**Privacy:** the form collects no email, name or sign-in. Raw answers never enter the repository.
`tests/test_user_testing.py` checks the analysis on synthetic data only.
