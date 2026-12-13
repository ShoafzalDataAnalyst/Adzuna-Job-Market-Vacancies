// Live Data Analyst job market dashboard.
// Reads the CSV that GitHub Actions refreshes daily and applies the same rules
// as the Power BI model (see powerbi-project/).
"use strict";

const DATA_URL =
  "https://raw.githubusercontent.com/ShoafzalDataAnalyst/Adzuna-Job-Market-Vacancies/main/powerbi/vacancies_full.csv";

const COUNTRIES = ["United Kingdom", "United States"];
const COUNTRY_CODE = { "United Kingdom": "UK", "United States": "US" };
const COUNTRY_ONLY = new Set(["UK", "US", "United Kingdom", "United States"]);
const MIN_N = 10;
const PAGE_SIZE = 50;
const AGE_BANDS = ["0-7 days", "8-14 days", "15-30 days", "31-60 days", "61-90 days", "Over 90 days"];
const SKILL_NAMES = {
  sql: "SQL", "power bi": "Power BI", python: "Python", statistics: "Statistics", excel: "Excel", etl: "ETL",
  tableau: "Tableau", snowflake: "Snowflake", "machine learning": "Machine learning", aws: "AWS", azure: "Azure",
  dax: "DAX", spark: "Spark", sas: "SAS", looker: "Looker", dbt: "dbt", bigquery: "BigQuery",
  powerpoint: "PowerPoint", gcp: "GCP", vba: "VBA", git: "Git", hadoop: "Hadoop", postgresql: "PostgreSQL",
  mongodb: "MongoDB", airflow: "Airflow", mysql: "MySQL", javascript: "JavaScript", redshift: "Redshift",
  "r programming": "R", nosql: "NoSQL", spss: "SPSS",
};

const state = {
  rows: [],          // standard postings (training ads removed)
  trainingAds: 0,
  latest: null,
  page: "overview",
  jobsPage: 0,
  charts: {},
};

const $ = (id) => document.getElementById(id);
const fmtInt = (n) => Math.round(n).toLocaleString("en-US");
const fmtUsd = (n) => (n == null ? "-" : "$" + Math.round(n).toLocaleString("en-US"));
const fmtUsdShort = (n) => (n == null ? "-" : "$" + Math.round(n / 1000) + "K");
const fmtPct = (x, d = 1) => (x == null || !isFinite(x) ? "-" : (x * 100).toFixed(d) + "%");
const fmtDate = (d) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const isoDate = (d) => d.toISOString().slice(0, 10);

function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function safeUrl(u) {
  return /^https?:\/\//i.test(u || "") ? u : null;
}

function num(v) {
  if (v === "" || v == null) return null;
  const n = Number(v);
  return isFinite(n) ? n : null;
}

// PERCENTILE.INC: linear interpolation between closest ranks
function percentile(sorted, p) {
  if (!sorted.length) return null;
  const pos = (sorted.length - 1) * p;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

function css(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

// ------------------------------------------------------------------ data prep
function prepare(raw) {
  const parsed = raw.map((r) => {
    const date = r.publish_date ? new Date(r.publish_date + "T00:00:00Z") : null;
    const minU = num(r.min_salary_usd);
    const maxU = num(r.max_salary_usd);
    const mid = minU != null && maxU != null ? (minU + maxU) / 2 : null;
    const salaryType = mid == null ? "No salary" : Number(r.salary_is_predicted) === 0 ? "Advertised" : "Estimated";
    const skills = [...new Set(String(r.skills || "").split(";").map((s) => s.trim()).filter(Boolean))];
    const location = (r.location || "").trim();
    return {
      date,
      title: r.title || "",
      company: (r.company || "").trim(),
      country: r.country,
      location,
      locClean: location && !COUNTRY_ONLY.has(location) ? location : null,
      category: r.category || "",
      salaryType,
      mid,
      skills,
      url: safeUrl(r.source_url),
      training: String(r.title || "").toLowerCase().includes("no experience"),
    };
  }).filter((r) => r.date && !isNaN(r.date));

  const latest = new Date(Math.max(...parsed.map((r) => r.date.getTime())));
  for (const r of parsed) {
    r.age = Math.round((latest - r.date) / 86400000);
    const a = r.age;
    r.ageBand = a <= 7 ? 0 : a <= 14 ? 1 : a <= 30 ? 2 : a <= 60 ? 3 : a <= 90 ? 4 : 5;
    r.band = r.salaryType === "Advertised" && r.mid >= 15000 && r.mid <= 300000
      ? Math.min(Math.floor(r.mid / 10000) * 10000, 200000) : null;
    r.search = (r.title + " " + r.company).toLowerCase();
  }
  state.latest = latest;
  state.trainingAds = parsed.filter((r) => r.training).length;
  state.rows = parsed.filter((r) => !r.training).sort((a, b) => b.date - a.date);
}

// ------------------------------------------------------------------ filtering
function filters() {
  return {
    country: $("f-country").value,
    from: $("f-from").value ? new Date($("f-from").value + "T00:00:00Z") : null,
    to: $("f-to").value ? new Date($("f-to").value + "T00:00:00Z") : null,
    salary: $("f-salary").value,
    category: $("f-category").value,
  };
}

// skip: names of filters to ignore (e.g. the age chart ignores the date range)
function select(skip = []) {
  const f = filters();
  return state.rows.filter((r) =>
    (!f.country || r.country === f.country) &&
    (skip.includes("date") || ((!f.from || r.date >= f.from) && (!f.to || r.date <= f.to))) &&
    (skip.includes("salary") || !f.salary || r.salaryType === f.salary) &&
    (!f.category || r.category === f.category));
}

function distinctCount(rows, key) {
  const s = new Set();
  for (const r of rows) if (r[key]) s.add(r[key].toLowerCase());
  return s.size;
}

function salaryStats(rows) {
  const v = rows.filter((r) => r.salaryType === "Advertised").map((r) => r.mid).sort((a, b) => a - b);
  const ok = v.length >= MIN_N;
  return { n: v.length, p25: ok ? percentile(v, 0.25) : null, median: ok ? percentile(v, 0.5) : null, p75: ok ? percentile(v, 0.75) : null };
}

function countBy(rows, keyFn) {
  const m = new Map();
  for (const r of rows) {
    const k = keyFn(r);
    if (k == null) continue;
    m.set(k, (m.get(k) || 0) + 1);
  }
  return m;
}

function skillCounts(rows) {
  const m = new Map();
  for (const r of rows) for (const s of r.skills) m.set(s, (m.get(s) || 0) + 1);
  return m;
}

const skillName = (s) => SKILL_NAMES[s] || s.replace(/\b\w/g, (c) => c.toUpperCase());

// ------------------------------------------------------------------ chart helpers
function palette() {
  return { uk: css("--uk"), us: css("--us"), accent: css("--accent"), text: css("--text"), muted: css("--muted"), border: css("--border"), surface: css("--surface") };
}

function chart(id) {
  const el = $(id);
  let c = state.charts[id];
  if (!c || c.isDisposed()) {
    c = echarts.init(el, null, { renderer: "svg" });
    state.charts[id] = c;
  }
  return c;
}

function baseOption(p) {
  return {
    animationDuration: 400,
    textStyle: { fontFamily: "Segoe UI, system-ui, sans-serif", color: p.text },
    tooltip: {
      confine: true,
      backgroundColor: p.surface, borderColor: p.border, textStyle: { color: p.text, fontSize: 12 },
      extraCssText: "box-shadow: 0 6px 18px rgba(0,0,0,0.18); border-radius: 8px;",
    },
  };
}

function hbar(id, labels, values, color, valueFmt, seriesName) {
  const p = palette();
  chart(id).setOption({
    ...baseOption(p),
    grid: { left: 8, right: 52, top: 6, bottom: 6, containLabel: true },
    tooltip: { ...baseOption(p).tooltip, trigger: "axis", axisPointer: { type: "shadow" },
      valueFormatter: valueFmt },
    xAxis: { type: "value", show: false },
    yAxis: { type: "category", data: labels, inverse: true, axisTick: { show: false },
      axisLine: { show: false }, axisLabel: { color: p.muted, fontSize: 12, width: 150, overflow: "truncate" } },
    series: [{
      name: seriesName, type: "bar", data: values.map((v, i) => ({ value: v, itemStyle: { color: Array.isArray(color) ? color[i] : color } })),
      barMaxWidth: 20, barCategoryGap: "30%", itemStyle: { borderRadius: [0, 4, 4, 0] },
      label: { show: true, position: "right", color: p.muted, fontSize: 11, formatter: (d) => valueFmt(d.value) },
      emphasis: { itemStyle: { shadowBlur: 10, shadowColor: "rgba(0,0,0,0.25)" } },
    }],
  }, true);
}

function groupedColumns(id, categories, seriesByCountry, valueFmt, opts = {}) {
  const p = palette();
  chart(id).setOption({
    ...baseOption(p),
    legend: { top: 0, left: 0, icon: "circle", itemWidth: 9, itemHeight: 9, textStyle: { color: p.muted, fontSize: 12 } },
    grid: { left: 6, right: 10, top: 30, bottom: 4, containLabel: true },
    tooltip: { ...baseOption(p).tooltip, trigger: "axis", axisPointer: { type: "shadow" }, valueFormatter: valueFmt },
    xAxis: { type: "category", data: categories, axisTick: { show: false }, axisLine: { lineStyle: { color: p.border } },
      axisLabel: { color: p.muted, fontSize: 11, interval: 0, rotate: opts.rotate || 0, hideOverlap: true } },
    yAxis: { type: "value", splitLine: { lineStyle: { color: p.border, type: "dashed" } },
      axisLabel: { color: p.muted, fontSize: 11, formatter: (v) => (v >= 1000 ? v / 1000 + "K" : v) } },
    series: COUNTRIES.map((c) => ({
      name: c, type: "bar", data: seriesByCountry[c],
      itemStyle: { color: c === "United Kingdom" ? p.uk : p.us, borderRadius: [4, 4, 0, 0] },
      barMaxWidth: 18, barGap: "10%",
      emphasis: { focus: "series", itemStyle: { shadowBlur: 10, shadowColor: "rgba(0,0,0,0.25)" } },
    })),
  }, true);
}

// ------------------------------------------------------------------ KPIs and tables
function kpiTiles(el, items) {
  el.innerHTML = items.map(([value, label, cls]) =>
    cls === "callout"
      ? `<div class="card kpi callout">${escapeHtml(value)}</div>`
      : `<div class="card kpi"><div class="value">${escapeHtml(value)}</div><div class="label">${escapeHtml(label)}</div></div>`
  ).join("");
}

function countryDot(c) {
  const p = palette();
  return `<span class="dot" style="background:${c === "United Kingdom" ? p.uk : p.us}"></span>`;
}

function crossTable(el, rows, keyFn, keys, header) {
  const all = COUNTRIES.filter((c) => rows.some((r) => r.country === c));
  let html = `<thead><tr><th>${escapeHtml(header)}</th>${all.map((c) => `<th class="num">${COUNTRY_CODE[c]}</th>`).join("")}<th class="num">Total</th></tr></thead><tbody>`;
  for (const k of keys) {
    const sub = rows.filter((r) => keyFn(r) === k);
    html += `<tr><td>${escapeHtml(k)}</td>${all.map((c) => `<td class="num">${fmtInt(sub.filter((r) => r.country === c).length)}</td>`).join("")}<td class="num">${fmtInt(sub.length)}</td></tr>`;
  }
  html += `<tr class="total"><td>Total</td>${all.map((c) => `<td class="num">${fmtInt(rows.filter((r) => r.country === c).length)}</td>`).join("")}<td class="num">${fmtInt(rows.length)}</td></tr></tbody>`;
  el.innerHTML = html;
}

// ------------------------------------------------------------------ pages
function renderOverview() {
  const p = palette();
  const rows = select();
  const noSalary = select(["salary"]);     // salary visuals always use advertised salaries
  const noDate = select(["date"]);         // age visuals ignore the date range
  const stats = salaryStats(noSalary);
  const adv = rows.filter((r) => r.salaryType === "Advertised").length;
  const within90 = noDate.filter((r) => r.age <= 90).length;

  kpiTiles($("kpi-overview"), [
    [fmtInt(rows.length), "Postings"],
    [fmtInt(distinctCount(rows, "company")), "Companies hiring"],
    [fmtInt(distinctCount(rows, "locClean")), "Locations"],
    [fmtPct(rows.length ? adv / rows.length : null), "Salary advertised"],
    [stats.median == null ? "-" : fmtUsdShort(stats.median), "Median advertised salary"],
    [fmtPct(noDate.length ? within90 / noDate.length : null), "Posted in the last 90 days"],
  ]);

  const top = (m, k = 10) => [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, k);
  const locs = top(countBy(rows, (r) => r.locClean));
  hbar("c-locations", locs.map((d) => d[0]), locs.map((d) => d[1]), p.accent, fmtInt, "Postings");
  const comps = top(countBy(rows, (r) => r.company || null));
  hbar("c-companies", comps.map((d) => d[0]), comps.map((d) => d[1]), p.accent, fmtInt, "Postings");
  const byC = COUNTRIES.map((c) => rows.filter((r) => r.country === c).length);
  hbar("c-country", COUNTRIES, byC, [p.uk, p.us], fmtInt, "Postings");

  const age = {};
  for (const c of COUNTRIES) age[c] = AGE_BANDS.map((_, i) => noDate.filter((r) => r.country === c && r.ageBand === i).length);
  groupedColumns("c-age", AGE_BANDS.map((b) => b.replace(" days", "")), age, fmtInt);

  const bands = [];
  for (let b = 10000; b <= 200000; b += 10000) bands.push(b);
  const bandLabel = (b) => (b === 10000 ? "$15k" : b === 200000 ? "$200k+" : "$" + b / 1000 + "k");
  const hist = {};
  for (const c of COUNTRIES) {
    const counts = countBy(noSalary.filter((r) => r.country === c && r.band != null), (r) => r.band);
    hist[c] = bands.map((b) => counts.get(b) || 0);
  }
  groupedColumns("c-hist", bands.map(bandLabel), hist, fmtInt, { rotate: 45 });

  let html = `<thead><tr><th>Country</th><th class="num">n</th><th class="num">25th pct</th><th class="num">Median</th><th class="num">75th pct</th></tr></thead><tbody>`;
  for (const c of COUNTRIES) {
    const sub = noSalary.filter((r) => r.country === c);
    if (!sub.length) continue;
    const s = salaryStats(sub);
    html += `<tr><td title="${c}">${countryDot(c)}${COUNTRY_CODE[c]}</td><td class="num">${fmtInt(s.n)}</td><td class="num">${fmtUsd(s.p25)}</td><td class="num"><strong>${fmtUsd(s.median)}</strong></td><td class="num">${fmtUsd(s.p75)}</td></tr>`;
  }
  html += `<tr class="total"><td>All</td><td class="num">${fmtInt(stats.n)}</td><td class="num">${fmtUsd(stats.p25)}</td><td class="num">${fmtUsd(stats.median)}</td><td class="num">${fmtUsd(stats.p75)}</td></tr></tbody>`;
  $("t-range").innerHTML = html;

  const excluded = noSalary.filter((r) => r.salaryType === "Advertised" && r.band == null).length;
  $("fn-overview").textContent =
    `Source: Adzuna API (UK, US)  |  ${fmtInt(rows.length)} postings, latest ${fmtDate(state.latest)}  |  ` +
    `Salaries: advertised only (n = ${fmtInt(stats.n)}), USD at GBP 1.27  |  ${fmtInt(excluded)} outside $15k-$300k not in histogram  |  ` +
    `${fmtInt(state.trainingAds)} training ads excluded`;
}

function renderSkills() {
  const p = palette();
  const rows = select();
  const withSkills = rows.filter((r) => r.skills.length);
  const counts = skillCounts(rows);
  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const top12 = ranked.slice(0, 12).filter(([, n]) => n >= MIN_N);
  const base = withSkills.length;

  const callout = ranked.length
    ? `${skillName(ranked[0][0])} is the most requested skill: it appears in ${fmtPct(ranked[0][1] / base, 0)} of postings that mention any skill.`
    : "No skills found for this selection.";
  kpiTiles($("kpi-skills"), [
    [fmtInt(base), "Postings that mention a skill"],
    [fmtPct(rows.length ? base / rows.length : null), "Skills coverage"],
    [fmtInt(counts.size), "Distinct skills found"],
    [fmtInt(rows.length), "Postings"],
    [callout, "", "callout"],
  ]);

  hbar("c-skills", top12.map(([s]) => skillName(s)), top12.map(([, n]) => n / base), p.accent, (v) => fmtPct(v), "Share");

  // Same 12 skills for both countries, so the bars line up
  const byCountry = {};
  for (const c of COUNTRIES) {
    const sub = rows.filter((r) => r.country === c);
    const subBase = sub.filter((r) => r.skills.length).length;
    const sc = skillCounts(sub);
    byCountry[c] = top12.map(([s]) => ((sc.get(s) || 0) >= MIN_N && subBase ? (sc.get(s) || 0) / subBase : null));
  }
  const labels = top12.map(([s]) => skillName(s));
  chart("c-skills-country").setOption({
    ...baseOption(p),
    legend: { top: 0, left: 0, icon: "circle", itemWidth: 9, itemHeight: 9, textStyle: { color: p.muted, fontSize: 12 } },
    grid: { left: 8, right: 16, top: 30, bottom: 6, containLabel: true },
    tooltip: { ...baseOption(p).tooltip, trigger: "axis", axisPointer: { type: "shadow" }, valueFormatter: (v) => (v == null ? "under 10 mentions" : fmtPct(v)) },
    xAxis: { type: "value", splitLine: { lineStyle: { color: p.border, type: "dashed" } }, axisLabel: { color: p.muted, formatter: (v) => Math.round(v * 100) + "%" } },
    yAxis: { type: "category", data: labels, inverse: true, axisTick: { show: false }, axisLine: { show: false }, axisLabel: { color: p.muted, fontSize: 12 } },
    series: COUNTRIES.map((c) => ({
      name: c, type: "bar", data: byCountry[c], barMaxWidth: 12, barGap: "15%",
      itemStyle: { color: c === "United Kingdom" ? p.uk : p.us, borderRadius: [0, 4, 4, 0] },
      emphasis: { focus: "series" },
    })),
  }, true);

  const cov = COUNTRIES.map((c) => {
    const sub = rows.filter((r) => r.country === c);
    return sub.length ? sub.filter((r) => r.skills.length).length / sub.length : 0;
  });
  hbar("c-coverage", COUNTRIES, cov, [p.uk, p.us], (v) => fmtPct(v), "Skills coverage");

  const cats = ["0", "1", "2", "3", "4", "5+"];
  const sc = cats.map((_, i) => rows.filter((r) => Math.min(r.skills.length, 5) === i).length);
  chart("c-skillcount").setOption({
    ...baseOption(p),
    grid: { left: 6, right: 10, top: 20, bottom: 4, containLabel: true },
    tooltip: { ...baseOption(p).tooltip, trigger: "axis", axisPointer: { type: "shadow" }, valueFormatter: fmtInt },
    xAxis: { type: "category", data: cats, name: "skills", nameLocation: "end", nameTextStyle: { color: p.muted, fontSize: 11 },
      axisTick: { show: false }, axisLine: { lineStyle: { color: p.border } }, axisLabel: { color: p.muted } },
    yAxis: { type: "value", show: false },
    series: [{ name: "Postings", type: "bar", data: sc, barMaxWidth: 40, itemStyle: { color: p.accent, borderRadius: [4, 4, 0, 0] },
      label: { show: true, position: "top", color: p.muted, fontSize: 11, formatter: (d) => fmtInt(d.value) },
      emphasis: { itemStyle: { shadowBlur: 10, shadowColor: "rgba(0,0,0,0.25)" } } }],
  }, true);

  $("fn-skills").textContent =
    `Skills are found by whole-word matching in the job title and short description, so ${fmtInt(rows.length - base)} postings ` +
    `(${fmtPct(rows.length ? 1 - base / rows.length : null, 0)}) mention none  |  Shares use the ${fmtInt(base)} postings that mention a skill as the base  |  ` +
    `Skills with under ${MIN_N} mentions are hidden`;
}

function jobRows() {
  const t = $("s-title").value.trim().toLowerCase();
  const c = $("s-company").value.trim().toLowerCase();
  const s = $("s-skill").value;
  return select().filter((r) =>
    (!t || r.title.toLowerCase().includes(t)) &&
    (!c || r.company.toLowerCase().includes(c)) &&
    (!s || r.skills.includes(s)));
}

function renderJobs() {
  const rows = jobRows();
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  state.jobsPage = Math.min(state.jobsPage, pages - 1);
  const slice = rows.slice(state.jobsPage * PAGE_SIZE, (state.jobsPage + 1) * PAGE_SIZE);
  $("jobs-count").textContent = fmtInt(rows.length);
  $("t-jobs").querySelector("tbody").innerHTML = slice.length ? slice.map((r) => `
    <tr>
      <td class="date">${fmtDate(r.date)}</td>
      <td class="title">${escapeHtml(r.title)}</td>
      <td>${escapeHtml(r.company)}</td>
      <td>${escapeHtml(r.location)}</td>
      <td>${countryDot(r.country)}${COUNTRY_CODE[r.country] || escapeHtml(r.country)}</td>
      <td class="num">${r.salaryType === "Advertised" ? fmtUsd(r.mid) : ""}</td>
      <td>${r.skills.map((s) => `<span class="chip">${escapeHtml(skillName(s))}</span>`).join("")}</td>
      <td>${r.url ? `<a class="open-link" href="${escapeHtml(r.url)}" target="_blank" rel="noopener noreferrer">Open &#8599;</a>` : ""}</td>
    </tr>`).join("") : `<tr><td colspan="8" class="date">No postings match these filters.</td></tr>`;
  $("p-info").textContent = `Page ${state.jobsPage + 1} of ${pages}`;
  $("p-prev").disabled = state.jobsPage === 0;
  $("p-next").disabled = state.jobsPage >= pages - 1;
}

function renderAbout() {
  const rows = select();
  const noSalary = select(["salary"]);
  const excluded = noSalary.filter((r) => r.salaryType === "Advertised" && r.band == null).length;
  kpiTiles($("kpi-about"), [
    [fmtDate(state.latest), "Latest posting"],
    [fmtInt(rows.length), "Postings shown"],
    [fmtInt(state.trainingAds), "Training ads excluded"],
    [fmtInt(excluded), "Salaries outside $15k-$300k"],
  ]);
  crossTable($("t-salarytype"), rows, (r) => r.salaryType, ["Advertised", "Estimated", "No salary"], "Salary type");
  crossTable($("t-skillstatus"), rows, (r) => (r.skills.length ? "Skills detected" : "No skills detected"),
    ["Skills detected", "No skills detected"], "Skills status");
}

const RENDER = { overview: renderOverview, skills: renderSkills, jobs: renderJobs, about: renderAbout };
const TITLES = {
  overview: ["Data Analyst Job Market: UK and US", 'Live Adzuna job postings for "data analyst", collected daily with Python and GitHub Actions'],
  skills: ["Which skills do Data Analyst postings ask for?", "Share of postings that mention at least one tracked skill"],
  jobs: ["Browse the postings", "Filter and search, then open any posting on Adzuna"],
  about: ["About the data", "How the numbers are collected, cleaned and shown"],
};

function render() {
  if (!state.rows.length) return;
  RENDER[state.page]();
  requestAnimationFrame(() => Object.values(state.charts).forEach((c) => c.resize()));
}

function showPage(page) {
  if (!RENDER[page]) page = "overview";
  state.page = page;
  for (const b of document.querySelectorAll(".tabs button")) b.setAttribute("aria-selected", String(b.dataset.page === page));
  for (const k of Object.keys(RENDER)) $("page-" + k).hidden = k !== page || !state.rows.length;
  $("page-title").textContent = TITLES[page][0];
  $("page-subtitle").textContent = TITLES[page][1];
  if (location.hash !== "#" + page) history.replaceState(null, "", "#" + page);
  render();
}

// ------------------------------------------------------------------ setup
function resetFilters() {
  $("f-country").value = "";
  $("f-salary").value = "";
  $("f-category").value = "";
  const dates = state.rows.map((r) => r.date.getTime());
  $("f-from").value = isoDate(new Date(Math.min(...dates)));
  $("f-to").value = isoDate(state.latest);
  $("s-title").value = "";
  $("s-company").value = "";
  $("s-skill").value = "";
  state.jobsPage = 0;
  render();
}

function setTheme(theme) {
  if (theme) document.documentElement.dataset.theme = theme;
  else delete document.documentElement.dataset.theme;
  try { theme ? localStorage.setItem("theme", theme) : localStorage.removeItem("theme"); } catch (e) { /* storage blocked */ }
  for (const c of Object.values(state.charts)) c.dispose();
  state.charts = {};
  render();
}

function currentTheme() {
  const t = document.documentElement.dataset.theme;
  if (t) return t;
  return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function init() {
  try {
    const saved = localStorage.getItem("theme");
    if (saved) document.documentElement.dataset.theme = saved;
  } catch (e) { /* storage blocked */ }

  for (const b of document.querySelectorAll(".tabs button")) b.addEventListener("click", () => showPage(b.dataset.page));
  for (const id of ["f-country", "f-from", "f-to", "f-salary", "f-category", "s-skill"]) {
    $(id).addEventListener("change", () => { state.jobsPage = 0; render(); });
  }
  let timer;
  for (const id of ["s-title", "s-company"]) {
    $(id).addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(() => { state.jobsPage = 0; render(); }, 200); });
  }
  $("reset").addEventListener("click", resetFilters);
  $("p-prev").addEventListener("click", () => { state.jobsPage--; renderJobs(); $("t-jobs").scrollIntoView({ block: "nearest" }); });
  $("p-next").addEventListener("click", () => { state.jobsPage++; renderJobs(); $("t-jobs").scrollIntoView({ block: "nearest" }); });
  $("theme-toggle").addEventListener("click", () => setTheme(currentTheme() === "dark" ? "light" : "dark"));
  window.addEventListener("resize", () => Object.values(state.charts).forEach((c) => c.resize()));
  window.addEventListener("hashchange", () => showPage(location.hash.slice(1)));

  Papa.parse(DATA_URL, {
    download: true, header: true, skipEmptyLines: true,
    complete: (res) => {
      prepare(res.data);
      if (!state.rows.length) {
        $("status").textContent = "No postings found in the data file.";
        $("status").classList.add("error");
        return;
      }
      const cats = [...new Set(state.rows.map((r) => r.category).filter(Boolean))].sort();
      $("f-category").insertAdjacentHTML("beforeend", cats.map((c) => `<option>${escapeHtml(c)}</option>`).join(""));
      const skills = [...skillCounts(state.rows).entries()].sort((a, b) => b[1] - a[1]);
      $("s-skill").insertAdjacentHTML("beforeend", skills.map(([s]) => `<option value="${escapeHtml(s)}">${escapeHtml(skillName(s))}</option>`).join(""));
      const dates = state.rows.map((r) => r.date.getTime());
      for (const id of ["f-from", "f-to"]) {
        $(id).min = isoDate(new Date(Math.min(...dates)));
        $(id).max = isoDate(state.latest);
      }
      $("status").hidden = true;
      $("updated").textContent = `Data updated daily. Latest posting: ${fmtDate(state.latest)}.`;
      resetFilters();
      showPage(location.hash.slice(1) || "overview");
    },
    error: () => {
      $("status").textContent = "Could not load the data from GitHub. Please refresh the page in a minute.";
      $("status").classList.add("error");
    },
  });
}

document.addEventListener("DOMContentLoaded", init);
