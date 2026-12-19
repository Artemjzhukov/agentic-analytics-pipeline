# Agent-Orchestrated Analytics Pipeline

A local, text-first tooling pipeline for a data-analytics job search — **built by
directing an AI coding agent, not by hand.** No database, no cloud, no server to run.

---

## What it is

Five small tools that all operate on plain text (Markdown, YAML, TSV, HTML):

| Tool | What it does |
|------|--------------|
| `src/review-page.mjs` | Builds a clickable review page from a company pool — minus the ones already reviewed (they have a note) and the ones an automatic scanner already covers. Serves the next batch of 60 as entries are closed. |
| `src/focus-page.mjs` | Renders the round dashboard: action cards bucketed into **needs a reaction / in progress / information / closed**, with every card cross-checked against the tracker so a card can never claim "to send" for something already sent. |
| `src/notes-server.mjs` | A local HTTP editor for the notes file: textarea, Save (or Ctrl+S), a one-step backup before every write, and a server that can write exactly one file — there is no path parameter at all. |
| `src/batch-jd.mjs` + `src/fetch-jd.mjs` | Pull job descriptions to disk and emit a compact digest, so large texts never have to enter the model's context. |
| `edit-notes.cmd` | Windows launcher: double-click to open the notes editor in the browser. |

## Where the data ends up

The same text files are also modelled as a warehouse: [career_ops_dbt](https://github.com/Artemjzhukov/Portfolio/tree/main/career_ops_dbt)
builds a dbt + DuckDB star schema on top of them — 385 postings across 233 companies,
the daily funnel, reposts and an SCD2 history of application status — with tests and
sqlfluff in CI on every push. The orchestration layer is Node, the modelling layer is
SQL; both read the same files.

## The interesting part: it was built by directing an agent

This pipeline is a demonstration of agentic development. I did not write the code by
hand. What I did was:

- define the **data contract** (which files are system-owned, which are user data, and
  which tool may write which file),
- **decompose** each tool into a spec small enough to be verifiable,
- **review the diff** and reject the parts that invented behaviour,
- **verify** the result rather than trusting it: hash the file before and after a
  round trip, count the rows the generator produced, smoke-test the scripts from a
  clean directory with synthetic data.

That is the actual skill on display here — decomposition and verification, not
prompting. It is also why the tools are deliberately small and single-purpose: a
script an agent can be *checked* against beats a clever one nobody can verify.

## Architecture

- **Text-first data layer.** A Markdown tracker, YAML config, TSV logs, HTML output.
  Anything a human can read and a diff can show. Nothing requires a database to inspect.
- **Two-layer data contract.** System files (the tooling) are kept separate from user
  data (CV, tracker, notes) so the tooling can be updated without touching records —
  enforced by `.gitignore` *and* by every tool writing only its own declared file.
- **Canonical writes.** One writer per file. The tracker is updated only through a
  validated setter (state machine + shared lock + atomic replace), never by
  hand-editing a table. A status change that would break the state machine is refused.
- **Zero-token scanning.** The scanner talks to ATS APIs directly (Greenhouse, Lever,
  Ashby, Workday, SmartRecruiters, iCIMS, Recruitee, Workable, BambooHR and others), so a
  sweep of 707 company boards plus 22 job boards costs **no model tokens at all** — the
  last run (2026-12-18) pulled 53,594 postings and let 115 through the filters. The agent
  only ever sees what survives the filters.
- **Context discipline.** Job descriptions are fetched to disk and reduced to a digest;
  the full text is injected into a report by a script, never pasted through the model.
  This is the difference between a pipeline that scales and one that drowns in tokens.

## Why Node.js and not Python

Honest answer: it follows from what this layer actually does.

1. **Every artefact is text.** Markdown, YAML, TSV, HTML. Node's standard library reads,
   parses and writes all of them with no build step, no virtualenv, no packaging
   ceremony. The whole data layer is files a human can open.
2. **The PDF and browser steps are Node-native.** Rendering HTML to PDF and driving a
   browser fallback for pages with no API are both Playwright, which is a first-class
   Node library — one runtime for the entire pipeline instead of two.
3. **The tools are short-lived CLI processes.** An agent invokes `node tool.mjs`, reads
   stdout, and moves on. Node starts fast, and this pipeline has zero runtime
   dependencies beyond Playwright.
4. **The modelling layer *is* Python — and that is exactly where I use Python.** Pandas,
   scikit-learn, gradient boosting, feature selection, time series: that is Python's
   territory and my ML work lives there. This repository is the orchestration and data
   layer, not the modelling layer.
5. **Choosing per layer, not by preference.** If these tools did heavy numeric
   transforms, or if the data layer were a warehouse rather than text files, the answer
   would be Python — and I would say so rather than defend a habit.

The real decision is not "JS versus Python" in the abstract. It is keeping the
orchestration layer dependency-light and leaving the mathematics in the ecosystem that
owns it.

## Results

Engineering outcomes, measured on the working copy on 2026-12-18:

- **Coverage:** 828 tracked companies (747 enabled) plus 46 job boards (22 enabled) —
  477 of those boards came from a discovery script that mines a public ATS slug dataset,
  GitHub repo search and Hacker News threads, and 4 were disabled after probing.
- **One sweep:** 707 company boards + 22 job boards in a single run: 53,594 postings
  fetched and filtered down to 115 new ones — at **zero model tokens** (pure API calls).
  Across 21 runs since 2026-10-10 that is 432,859 postings seen, 385 accepted into the
  scan history, and 65 fetch errors logged rather than swallowed.
- **Board audit:** 290 portal entries probed against the live ATS — 173 healthy boards
  holding 13,547 live postings, 52 small, 14 empty, 7 erroring, and **44 that no provider
  claims at all**, which is the failure mode a reachability check would call healthy.
- **451-company manual-review pool** with note-based dedup: nothing is reviewed twice,
  and the next batch of 60 is served automatically as entries are closed.
- **35 evaluation reports, 36 tracked applications and 26 tailored CV PDFs** produced end
  to end through the pipeline.
- **Canonical writes everywhere:** every tracker change goes through a validated,
  locked, atomic setter — no hand-editing, no partial writes.
- **A verified notes editor:** a save round-trip that returns an identical file
  (sha256 before == after) with a one-step backup.

**Should results be in a README?** Yes — but *engineering* results, not job-search
vanity metrics. "53,594 postings filtered at zero token cost" says something about the
design; "I got an interview" says nothing about the code and does not belong in a public
repository. Deliberately excluded: employer names, application outcomes, compensation,
and anything else that is about the person rather than the pipeline.

## Honest limitations

- This is tooling for one person's workflow, not a product. There is no test suite beyond
  the smoke tests and round-trip checks described above.
- The fixtures in this repo are invented; the numbers above come from the working copy
  and are dated 2026-12-18.
- It depends on the base project's report schema and provider modules — porting it
  elsewhere means porting that contract too.

## Attribution

Built on top of **career-ops** by Santiago Fernández de Valderrama (MIT). The base
project provides the provider modules, the report schema and the data contract; the
tools in `src/` are my own, written in that working copy and ported here with
configurable paths. `LICENSE` preserves the original copyright.

## How to run

```bash
node src/review-page.mjs              # → data/review.html, data/shortlist.txt
node src/focus-page.mjs 2026-10-09    # → output/focus-2026-10-09.html
node src/notes-server.mjs 7777        # → http://127.0.0.1:7777 (editor)
node src/batch-jd.mjs                 # → jds-tmp/ + a compact digest
```

All fixtures here are synthetic: invented companies, invented numbers, no real data.

