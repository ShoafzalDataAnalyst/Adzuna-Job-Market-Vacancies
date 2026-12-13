# Data Analyst Job Market Dashboard (UK and US)

A self-updating dashboard of Data Analyst job postings in the United Kingdom and the United States. A Python pipeline
collects new postings from the Adzuna API every day on GitHub Actions, and the dashboard reads the fresh data
straight from this repository. It runs entirely on free services.

**Live dashboard: https://shoafzaldataanalyst.github.io/Adzuna-Job-Market-Vacancies/**

![Overview page of the dashboard](screenshots/overview.png)

## What you can do with it

- **Overview**: postings, companies and locations, top hiring companies and cities, the age of open postings,
  and advertised salaries by country (median and middle 50%).
- **Skills**: which tools and methods postings ask for (SQL, Power BI, Python, Excel and about 30 more), overall and UK vs US.
- **Job list**: search postings by job title, company or skill, and open any ad on Adzuna.
- **About the data**: how the data is collected and cleaned, with data-quality counts.

Every page has filters for country, posting date, salary type and job category, and the numbers update with the
daily pipeline run. There is also a dark mode, and the layout works on phones.

| Skills | Job list |
|---|---|
| ![Skills page](screenshots/skills.png) | ![Job list page](screenshots/job-list.png) |

## Three versions of the same dashboard

| Version | Folder | Notes |
|---|---|---|
| Web dashboard (live) | [`docs/`](docs/) | HTML, CSS and JavaScript with Apache ECharts, hosted on GitHub Pages. Reads the CSV on every visit. |
| Power BI report | [`powerbi-project/`](powerbi-project/) | Power BI Project (`.pbip`): Power Query, star schema, 30 DAX measures, four report pages. |
| Streamlit app (first version) | [`dashboard/`](dashboard/) | Python and Plotly, reads the SQLite database. [Open it](https://adzuna-job-market-vacancies.streamlit.app/) |

The web dashboard and the Power BI report use the same rules and show the same numbers. The web version exists
because publishing a Power BI report publicly needs a work or school Microsoft account; it gives anyone a link
that opens instantly. To open the Power BI version, see [`powerbi-project/README.md`](powerbi-project/README.md).

## How it works

```
GitHub Actions (daily, 06:00 UTC)
        |
        v
  src/collector.py  ->  src/cleaner.py  ->  src/loader.py
  (Adzuna API)          (parsing, skill      (SQLite tables, views,
                         detection)           CSV export)
        |
        +--> output/adzuna.db      SQLite database, committed back to the repo
        +--> powerbi/*.csv         8 CSV exports, committed back to the repo
                  |
                  +--> Web dashboard (GitHub Pages) reads vacancies_full.csv on every visit
                  +--> Power BI report refreshes from the same CSV
                  +--> Streamlit app reads the database
```

No server, paid database or always-on computer is needed. GitHub Actions runs the job on its free cloud runners
and commits the new data back to the repository.

## Data rules

The dashboard follows a few rules so the numbers are not misleading:

- **Salaries**: only salaries advertised by the employer are used. Adzuna estimates a salary for most other ads;
  those are counted but never shown as salaries. Salaries are the midpoint of the advertised range, converted to
  USD at fixed rates (GBP 1.27, EUR 1.08), and shown as medians and percentiles, never averages.
- **Small groups**: any salary or skill figure based on fewer than 10 postings is hidden.
- **Training ads**: paid courses advertised as jobs (titles containing "no experience") are excluded.
- **Locations**: postings whose location is only the country ("UK", "US") are left out of location counts.
- **Skills**: Adzuna has no skills field, so skills are found by whole-word matching in the job title and the short
  description the API returns (see `SKILL_KEYWORDS` in `src/cleaner.py`). Skill shares use the postings that
  mention at least one skill as the base.
- **No trend line**: ads expire and drop out of the API, so counts by publish date always rise towards recent weeks.
  The dashboard shows the age of open postings instead of a misleading "growth" chart.

## Tech stack

- **Python**: `requests`, `pandas`, `SQLAlchemy`
- **SQLite**: the whole database is one file, version-controlled in the repo
- **GitHub Actions**: daily scheduled pipeline
- **Web dashboard**: HTML, CSS, JavaScript, Apache ECharts, PapaParse, GitHub Pages
- **Power BI**: Power Query (M), DAX, TMDL, Power BI Project format
- **Streamlit and Plotly**: first version of the dashboard
- **Adzuna API**: job postings data (UK and US)

## Project structure

```
.github/workflows/etl.yml   daily pipeline on GitHub Actions
src/
  config.py                 settings, environment variables, country and currency maps
  collector.py              calls the Adzuna API (retries, rate-limit back-off, no keys in logs)
  cleaner.py                parsing, normalisation, skill detection
  loader.py                 SQLite loading, reference tables, views, CSV export
  main.py                   runs the full pipeline
sql/schema.sql              database schema reference
output/adzuna.db            SQLite database (updated daily)
powerbi/*.csv               CSV exports used by the dashboards (updated daily)
docs/                       live web dashboard (GitHub Pages)
powerbi-project/            Power BI report as a Power BI Project
dashboard/app.py            Streamlit app (first version)
screenshots/                images used in this README
```

## Running it yourself

1. Clone the repository.
2. Get free Adzuna API keys at [developer.adzuna.com](https://developer.adzuna.com/).
3. Copy `env.example` to `.env` and fill in `ADZUNA_APP_ID` and `ADZUNA_APP_KEY`.
4. Install the dependencies:
   ```
   pip install -r requirements.txt
   ```
5. Run the pipeline:
   ```
   python src/main.py
   ```
6. Open the web dashboard locally (it reads the CSV from GitHub):
   ```
   python -m http.server --directory docs 8000
   ```
   then go to http://localhost:8000

To run the pipeline on GitHub Actions, add `ADZUNA_APP_ID` and `ADZUNA_APP_KEY` as repository secrets
(Settings > Secrets and variables > Actions).

## API quota

Adzuna's free tier allows about 1,000 API calls a month. The workflow runs once a day and reads at most 10 pages
per country (`MAX_PAGES_PER_COUNTRY`), which is about 600 calls a month. Both settings can be changed in
`.github/workflows/etl.yml`.

## Previous version

The first version of this project collected Uzbekistan job postings from HeadHunter (hh.uz) into SQL Server with a
Power BI report on a local PC. HeadHunter closed its public vacancy search to unauthenticated requests in 2026, so
the project was rebuilt on Adzuna with free cloud automation. The original version is kept as
[Release v1-hh-uz-sqlserver](../../releases/tag/v1-hh-uz-sqlserver).
