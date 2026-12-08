(() => {
  'use strict';

  const sample = `Date,Region,Revenue,Units,Reviewed,Notes
2026-11-02,North,1230.00,12,Yes,
2026-11-02,West,982.00,9,No,
2026-11-03,South,1580.00,15,Yes,New account
2026-11-04,North,1315.00,13,Yes,
2026-11-05,West,1760.00,17,Yes,
2026-11-05,South,1180.00,11,No,Follow-up needed
2026-11-06,North,1489.00,14,Yes,
2026-11-06,West,1108.00,10,Yes,
2026-11-09,North,1830.00,18,Yes,
2026-11-10,South,1970.00,19,No,
2026-11-10,West,1250.00,12,Yes,
2026-11-11,North,1535.00,15,Yes,`;

  const form = document.getElementById('reportForm');
  const source = document.getElementById('sourceFile');
  const rowsInput = document.getElementById('previewRows');
  const example = document.getElementById('exampleButton');
  const generate = document.getElementById('generateButton');
  const status = document.getElementById('status');
  const error = document.getElementById('reportError');
  const target = document.getElementById('report');

  async function build(useSample) {
    if (!rowsInput.reportValidity()) return;
    const previewRows = rowsInput.valueAsNumber;
    if (!Number.isSafeInteger(previewRows)) {
      error.textContent = 'Enter a whole number for the preview rows.';
      error.hidden = false;
      return;
    }
    const settings = {
      title: document.getElementById('reportTitle').value.trim() || 'Universal Weekly Report',
      dark: document.getElementById('theme').value === 'dark',
      previewRows
    };
    const file = source.files[0];
    const exclusions = document.getElementById('excludedColumns').value;
    generate.disabled = true;
    example.disabled = true;
    error.hidden = true;
    target.hidden = true;
    status.textContent = 'Building report…';
    form.setAttribute('aria-busy', 'true');

    try {
      // Let the browser show the busy state before running the analysis.
      await new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)));
      const data = useSample
        ? ReportInput.fromTable(ReportInput.parseCsv(sample), exclusions)
        : await ReportInput.parseFile(file, exclusions);
      const heading = ReportView.render(target, ReportAnalysis.analyze(data), settings);
      status.textContent = useSample ? 'Showing a report for the sample data.' : `Report generated for ${file.name}.`;
      heading.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'start' });
    } catch (problem) {
      target.hidden = true;
      status.textContent = '';
      error.textContent = problem.message || 'The report could not be generated.';
      error.hidden = false;
    } finally {
      form.removeAttribute('aria-busy');
      generate.disabled = false;
      example.disabled = false;
    }
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    build(false);
  });
  example.addEventListener('click', () => build(true));
})();
