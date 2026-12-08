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

  const start = document.getElementById('start');
  const results = document.getElementById('results');
  const target = document.getElementById('report');
  const source = document.getElementById('sourceFile');
  const choose = document.getElementById('chooseFile');
  const picker = document.getElementById('filePicker');
  const rowsInput = document.getElementById('previewRows');
  const options = document.getElementById('options');
  const optionsButton = document.getElementById('optionsButton');
  const example = document.getElementById('exampleButton');
  const status = document.getElementById('status');
  const error = document.getElementById('reportError');
  let busy = false;

  function showOptions(open) {
    options.hidden = !open;
    optionsButton.setAttribute('aria-expanded', String(open));
  }

  async function build(file) {
    if (busy || start.hidden) return;
    error.hidden = true;
    const previewRows = rowsInput.valueAsNumber;
    if (!Number.isSafeInteger(previewRows)) {
      showOptions(true);
      rowsInput.setCustomValidity('Enter a whole number for the preview rows.');
      rowsInput.reportValidity();
      return;
    }

    const filename = file?.name.replace(/\.[^.]+$/, '');
    const settings = {
      title: document.getElementById('reportTitle').value.trim() || filename || 'Universal Weekly Report',
      dark: document.getElementById('theme').value === 'dark',
      previewRows
    };
    const exclusions = document.getElementById('excludedColumns').value;
    busy = true;
    for (const button of [choose, example, optionsButton]) button.disabled = true;
    status.textContent = 'Analyzing your file…';

    try {
      await new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)));
      const data = file
        ? await ReportInput.parseFile(file, exclusions)
        : ReportInput.fromTable(ReportInput.parseCsv(sample), exclusions);
      const report = ReportAnalysis.analyze(data);
      const quality = ReportQuality.inspect(data, report);
      results.classList.toggle('theme-dark', settings.dark);
      if (settings.dark) results.setAttribute('data-bs-theme', 'dark');
      else results.removeAttribute('data-bs-theme');

      start.hidden = true;
      results.hidden = false;
      const heading = ReportView.render(target, report, quality, settings);
      window.scrollTo(0, 0);
      heading.focus({ preventScroll: true });
    } catch (problem) {
      ReportView.clear(target);
      results.hidden = true;
      start.hidden = false;
      error.textContent = problem.message || 'The report could not be generated.';
      error.hidden = false;
    } finally {
      status.textContent = '';
      for (const button of [choose, example, optionsButton]) button.disabled = false;
      busy = false;
    }
  }

  function allowFileDrop(event) {
    if (!event.dataTransfer.types.includes('Files')) return false;
    event.preventDefault();
    return true;
  }

  choose.addEventListener('click', () => source.click());
  source.addEventListener('change', () => {
    const [file] = source.files;
    source.value = '';
    if (file) build(file);
  });
  example.addEventListener('click', () => build(null));
  optionsButton.addEventListener('click', () => showOptions(options.hidden));
  options.addEventListener('submit', event => event.preventDefault());
  rowsInput.addEventListener('input', () => rowsInput.setCustomValidity(''));

  picker.addEventListener('dragover', event => {
    if (!allowFileDrop(event)) return;
    event.dataTransfer.dropEffect = busy ? 'none' : 'copy';
    picker.classList.toggle('is-dragging', !busy);
  });
  picker.addEventListener('dragleave', event => {
    if (!picker.contains(event.relatedTarget)) picker.classList.remove('is-dragging');
  });
  picker.addEventListener('drop', event => {
    if (!allowFileDrop(event)) return;
    picker.classList.remove('is-dragging');
    const [file] = event.dataTransfer.files;
    if (event.dataTransfer.files.length > 1) {
      error.textContent = 'Choose one file for each analysis.';
      error.hidden = false;
    } else if (file) build(file);
  });
  // Keep a file dropped outside the picker from replacing the page.
  start.addEventListener('dragover', allowFileDrop);
  start.addEventListener('drop', allowFileDrop);

  document.getElementById('restart').addEventListener('click', event => {
    event.preventDefault();
    ReportView.clear(target);
    results.hidden = true;
    start.hidden = false;
    showOptions(false);
    error.hidden = true;
    window.scrollTo(0, 0);
    choose.focus({ preventScroll: true });
  });
})();
