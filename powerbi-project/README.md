# Power BI dashboard (PBIP project)

This folder is the Power BI report saved as a **Power BI Project** (`.pbip`): the data
model and the report pages are plain text files, so every change is visible in git.

```
Adzuna_Dashboard.pbip              <- double-click this to open in Power BI Desktop
Adzuna_Dashboard.SemanticModel/    <- data model: Power Query, columns, DAX measures, relationships (TMDL)
Adzuna_Dashboard.Report/           <- report pages, visuals and theme (report.json)
```

The model reads the CSVs that GitHub Actions commits every day, straight from
`https://raw.githubusercontent.com/ShoafzalDataAnalyst/Adzuna-Job-Market-Vacancies/main/powerbi/`.
Nothing has to be downloaded by hand.

## Open it for the first time

1. Download the repository (GitHub Desktop: fetch, then switch to the branch that holds this folder).
2. Open the `powerbi-project` folder and double-click `Adzuna_Dashboard.pbip`.
3. Power BI Desktop opens with empty visuals, because a project stores no data. On the
   **Home** ribbon, click **Refresh**.
4. If asked how to connect to `raw.githubusercontent.com`, choose **Anonymous**, level
   **Root URL**, then **Connect**. If asked about privacy levels, choose **Public**.
5. Wait for the refresh to finish. The four pages (Overview, Skills, Job list, About the data) fill in.

## Check the numbers

Expected values for the data as of 29 November 2026 (they grow every day). All slicers are cleared:

| Visual | Expected |
|---|---|
| Postings (training ads excluded) | 8,360 (UK 3,155, US 5,205) |
| Companies hiring | 3,092 (Power BI ignores upper/lower case, so "Leidos" and "LEIDOS" count once) |
| Locations | 1,621 |
| Salary advertised | 24.1% |
| Median advertised salary | $74,408 |
| UK salary range: n, 25th, median, 75th | 1,431, $44,450, $60,325, $85,725 |
| US salary range: n, 25th, median, 75th | 580, $97,695, $106,575, $112,500 |
| Posted in the last 90 days | 90.2% |
| Postings that mention a skill | 1,668 (20.0%) |
| SQL share (top skill) | 45.3% |
| Training ads excluded | 68 |
| Salaries outside $15k-$300k | 88 |

## Pages

- **Overview**: KPIs, top locations and companies, age of postings, salary histogram and salary range by country.
- **Skills**: which skills postings ask for, overall and UK vs US.
- **Job list**: searchable table of postings, newest first; the link icon opens the ad on Adzuna.
- **About the data**: method, exclusions and data-quality counts.

The **Reset filters** button clears all slicers (in Power BI Desktop hold Ctrl and click it; in the browser just click). The page buttons in the header work the same way..

## Optional: default the date slicer to the last 180 days

1. On the Overview page, click the **Posting date** slicer.
2. Hover over it, click the small arrow (v) in its top-right corner and choose **Relative Date**.
3. Set it to **Last**, **180**, **Days**. Do the same on the Skills page, or just change one:
   the slicers are synced, so a selection on one page applies to the other.

## Save and publish

- Keep working in the `.pbip` (File > Save) so that git shows your changes.
- To publish: **Home > Publish**, choose **My workspace**. In the Power BI service, open
  the report and choose **File > Embed report > Publish to web (public)** to get a link
  anyone can open. Only publish public data.
- Daily refresh: in the service, open the semantic model's **Settings > Data source
  credentials** (Anonymous) and then **Scheduled refresh** (for example 08:00 UTC, after the
  06:00 UTC pipeline run).

## Design rules used

- Country colours: UK `#00247D`, US `#B22234`; neutral greys elsewhere.
- Salaries: advertised only, medians and 25th/75th percentiles, groups under n = 10 hidden.
- Histogram: $10k bands from $15k, with everything from $200k to $300k in one "$200k+" band.
- Training ads (title contains "no experience") are removed by a hidden report-level filter.
- Country-only locations (UK, US) are blanked in `Location (cleaned)` and left out of location counts.
- The age chart and "Posted in the last 90 days" ignore the date slicer.
- Every footnote number is a live DAX measure.
