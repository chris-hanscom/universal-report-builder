# Universal Report Builder

Choose a CSV or Excel spreadsheet to get an interactive report with key findings, charts, and data-quality checks. All analysis runs locally in your browser.

[Try Universal Report Builder](https://chris-hanscom.github.io/universal-report-builder/)

![Universal Report Builder home screen with a file picker and optional settings](docs/screenshots/report-settings.webp)

[Sample findings](docs/screenshots/key-findings.webp) · [Category and distribution charts](docs/screenshots/category-charts.webp) · [Revenue trend](docs/screenshots/revenue-trend.webp) · [Data preview table](docs/screenshots/data-preview.webp)

## Use the builder

1. Open `index.html` in a modern browser, or visit the published GitHub Pages site.
2. Choose or drop a `.csv`, `.xlsx`, or `.xls` file. The report opens as soon as the file is analyzed. **Try sample data** opens a report you can explore immediately.
3. Use **Options** before choosing a file to set the report title, theme, excluded columns, or preview length. By default, the file name becomes the report title. Column exclusions ignore capitalization and surrounding spaces.
4. Use **Run another analysis** to return to the file picker.

The default preview is 50 rows. Use `0` for a header-only preview. A negative count omits that many rows from the end. Charts and summaries use all rows in the included columns.

## What the report includes

- **Key Findings** summarizes up to five observations and links to the supporting charts or data checks.
- **Comparisons and trends** show category counts, numeric distributions, totals by group, and daily trends for up to 30 dates when the data supports them.
- **Column profiling** identifies numeric, date, Boolean, and text fields. Header patterns identify common IDs, ZIP codes, phone numbers, and similar fields so they stay out of numeric totals. Rates and percentages use simple averages where an aggregate is needed.
- **Data Quality** identifies missing cells after parsing, exact repeated rows across the included source columns, and values beyond 1.5 times the interquartile range. Unusual-value checks require eight or more numeric values and a nonzero interquartile range. Open a check to inspect affected records and see the original values.
- **Preview Table** displays the cleaned data with sticky column headers.

CSV input uses comma-separated UTF-8 text and supports quoted fields with embedded commas or newlines. Excel uses the first worksheet and reads saved formula values. Consistent date formats make automatic detection more reliable. Large files and large previews use browser memory.

## Publish on GitHub Pages

1. Create a GitHub repository and extract the ZIP.
2. Upload the extracted files and folders to the repository root. Keep `index.html` at the root, alongside `css/`, `js/`, and `vendor/`.
3. In the repository's **Settings → Pages**, choose **Deploy from a branch**.
4. Select your default branch (usually `main`), choose **/(root)**, then select **Save**. GitHub shows the site URL after deployment.

[GitHub Pages publishing instructions](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

The package includes a `.nojekyll` file for plain static publishing. Include it when copying the project with GitHub Desktop or Git.

## Project structure

| Path | Purpose |
| --- | --- |
| `index.html` | Page structure and report settings |
| `css/app.css` | Builder layout and controls |
| `css/report.css` | Report layout and light and dark themes |
| `js/parse.js` | File reading, column cleanup, exclusions, and type detection |
| `js/analyze.js` | Summary statistics, chart selection, and chart data |
| `js/quality.js` | Data checks, key findings, and their supporting evidence |
| `js/render.js` | Report layout, preview table, and chart rendering |
| `js/app.js` | Form handling and sample data |
| `vendor/` | Pinned browser libraries and their license notices |
| `docs/screenshots/` | Screenshots of the sample report |

The bundled libraries are SheetJS Community Edition 0.20.3 for Excel files, Chart.js 4.5.1 for chart rendering, and Bootstrap 5.3.8 for base styling. There is no installation or build step.
