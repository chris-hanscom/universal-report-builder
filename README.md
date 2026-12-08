# Universal Report Builder

Turn a CSV or Excel spreadsheet into an interactive report in your browser. The site uses static HTML, CSS, and JavaScript. All analysis runs locally, and source files stay in the browser.

[Try Universal Report Builder](https://chris-hanscom.github.io/universal-report-builder/)

![Universal Report Builder settings for the sample report](docs/screenshots/report-settings.webp)

[Category and distribution charts](docs/screenshots/category-charts.webp) · [Revenue trend](docs/screenshots/revenue-trend.webp) · [Data preview table](docs/screenshots/data-preview.webp)

## Use the builder

1. Open `index.html` in a modern browser, or visit the published GitHub Pages site.
2. Choose a `.csv`, `.xlsx`, or `.xls` file. Use **Try sample data** to see a report without selecting a file.
3. Set the report title, choose a light or dark theme, and enter any columns to exclude. Separate column names with commas. Matching ignores capitalization and surrounding spaces.
4. Choose how many rows to show in the preview and select **Generate report**. The report appears below the settings.

The default preview is 50 rows. Use `0` for a header-only preview. A negative count omits that many rows from the end. Summaries and charts use all rows after the excluded columns are removed.

## What the report includes

- Row and column totals, missing cell count and percentage, and detected date range.
- Automatic numeric, date, Boolean, and text column profiling, including support for common currency and percentage strings.
- Numeric summary cards with totals, averages, medians, and maximums.
- Category pie and bar charts, including automatic grouping into **Other** when appropriate.
- Histograms for the two highest-ranked numeric columns and a daily trend covering up to 30 dates when usable date and numeric columns are available.
- A scrollable data preview with sticky headers.

CSV input uses comma-separated UTF-8 text and supports quoted fields with embedded commas or newlines. Excel uses the first worksheet and reads saved formula values. Use consistent date formats in a column for reliable detection. Spreadsheet parsing and edge-case type inference can differ from pandas, especially with mixed date formats. Large files and large table previews use browser memory.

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
| `js/render.js` | Report layout, preview table, and chart rendering |
| `js/app.js` | Form handling and sample data |
| `vendor/` | Pinned browser libraries and their license notices |
| `docs/screenshots/` | Screenshots of the sample report |

The bundled libraries are SheetJS Community Edition 0.20.3 for Excel files, Chart.js 4.5.1 for chart rendering, and Bootstrap 5.3.8 for base styling. There is no installation or build step.
