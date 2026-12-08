(() => {
  'use strict';

  const { formatCell, formatNumber, fixedNumber, groupedInteger, decimal } = ReportAnalysis;
  const chartInstances = [];

  function element(tag, classes = '', text) {
    const node = document.createElement(tag);
    if (classes) node.className = classes;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function hero(report, title) {
    const section = element('header', 'hero mb-4');
    const heading = element('h2', 'display-6 fw-bold mb-3', title);
    heading.tabIndex = -1;
    section.append(heading);
    const metrics = [
      `Rows: ${groupedInteger.format(report.rowCount)}`,
      `Columns: ${groupedInteger.format(report.columns.length)}`,
      `Missing cells: ${groupedInteger.format(report.missing)}`,
      `Missing %: ${fixedNumber(report.missingShare * 100, 1)}%`
    ];
    if (report.dateRange) metrics.push(`Date range: ${report.dateRange.join(' to ')}`);
    const grid = element('div', 'row g-2');
    for (const metric of metrics) {
      const slot = element('div', 'col-md-auto');
      slot.append(element('span', 'meta-pill', metric));
      grid.append(slot);
    }
    section.append(grid);
    return section;
  }

  function metricCards(cards) {
    const grid = element('section', 'row g-3 mb-4');
    grid.setAttribute('aria-label', 'Numeric summaries');

    if (!cards.length) {
      const slot = element('div', 'col-12');
      const card = element('div', 'metric-card');
      card.append(
        element('div', 'metric-label', 'Dataset'),
        element('div', 'metric-value', 'No numeric columns'),
        element('div', 'metric-sub', 'Column profiling and charting still ran where possible.')
      );
      slot.append(card);
      grid.append(slot);
      return grid;
    }

    for (const summary of cards) {
      const slot = element('div', 'col-md-6 col-xl-3');
      const card = element('div', 'metric-card h-100');
      const details = element('div', 'metric-sub');
      for (const [label, value] of [['Avg', summary.mean], ['Median', summary.median], ['Max', summary.max]]) {
        details.append(element('div', '', `${label} ${formatNumber(value, decimal)}`));
      }
      card.append(
        element('div', 'metric-label', summary.column.name),
        element('div', 'metric-value', formatNumber(summary.total, decimal)),
        details
      );
      slot.append(card);
      grid.append(slot);
    }
    return grid;
  }

  function columnProfile(groups) {
    const section = element('section', 'report-panel mb-4');
    section.append(element('h3', 'h4 mb-3', 'Column Profile'));
    const grid = element('div', 'row g-4');

    for (const groupings of [[['Numeric', groups.numeric], ['Date', groups.date]], [['Text', groups.text], ['Boolean', groups.bool]]]) {
      const slot = element('div', 'col-lg-6');
      groupings.forEach(([heading, columns], index) => {
        slot.append(element('h4', `h6 mb-2${index ? ' mt-4' : ''}`, heading));
        if (!columns.length) slot.append(element('p', 'text-muted mb-0', 'None detected'));
        for (const column of columns) slot.append(element('span', 'pill', column.name));
      });
      grid.append(slot);
    }
    section.append(grid);
    return section;
  }

  function chartGrid(charts) {
    const grid = element('section', 'row g-3 mb-4');
    grid.setAttribute('aria-label', 'Charts');
    const canvases = [];

    if (!charts.length) {
      const column = element('div', 'col-12');
      const panel = element('div', 'report-panel');
      panel.append(
        element('h3', 'h5 mb-2', 'Charts'),
        element('p', 'mb-0', 'No strong automatic chart candidates were detected for this file.')
      );
      column.append(panel);
      grid.append(column);
    }

    for (const chart of charts) {
      const wide = chart.type === 'line';
      const column = element('div', wide ? 'col-12' : 'col-lg-6');
      const panel = element('div', 'report-panel h-100');
      const wrap = element('div', wide ? 'chart-wrap chart-wrap-wide' : 'chart-wrap');
      const canvas = element('canvas');
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', `${chart.title}. ${chart.labels.map((label, index) => `${label}: ${chart.values[index]}`).join('; ')}`);
      wrap.append(canvas);
      panel.append(element('h3', 'h5 mb-3', chart.title), wrap);
      column.append(panel);
      grid.append(column);
      canvases.push({ canvas, chart });
    }

    return { grid, canvases };
  }

  function drawChart(canvas, chart, dark) {
    const tick = dark ? '#e5e7eb' : '#374151';
    const grid = dark ? 'rgba(203, 213, 225, 0.18)' : 'rgba(31, 41, 55, 0.10)';
    const axisOptions = () => ({ ticks: { color: tick }, grid: { color: grid } });
    const pie = chart.type === 'pie';
    const dataset = { data: chart.values.map(value => Number.isFinite(value) ? value : null) };
    if (!pie) dataset.label = chart.label;
    if (chart.type === 'line') Object.assign(dataset, { tension: 0.25, fill: false });

    const options = {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { position: pie ? 'bottom' : 'top', labels: { color: tick } } }
    };
    if (!pie) options.scales = { x: axisOptions(), y: axisOptions() };
    chartInstances.push(new Chart(canvas, {
      type: chart.type,
      data: { labels: chart.labels, datasets: [dataset] },
      options
    }));
  }

  function previewTable(report, requestedRows) {
    const section = element('section', 'report-panel');
    const header = element('div', 'd-flex justify-content-between align-items-center flex-wrap gap-2 mb-3');
    const count = requestedRows < 0
      ? Math.max(0, report.rowCount + requestedRows) : Math.min(requestedRows, report.rowCount);
    header.append(
      element('h3', 'h4 mb-0', 'Preview Table'),
      element('div', 'small-note', `Showing ${groupedInteger.format(count)} of ${groupedInteger.format(report.rowCount)} rows after parsing and cleanup.`)
    );
    const wrap = element('div', 'table-responsive report-table-wrap');
    wrap.tabIndex = 0;
    wrap.setAttribute('role', 'region');
    wrap.setAttribute('aria-label', 'Scrollable data preview');
    const table = element('table', 'table table-striped table-hover table-sm align-middle mb-0');
    table.id = 'previewTable';
    const headings = table.createTHead().insertRow();
    for (const column of report.columns) {
      const heading = element('th', '', column.name);
      heading.scope = 'col';
      headings.append(heading);
    }

    const rows = table.createTBody();
    const allNumericFloats = report.groups.numeric.length === report.columns.length
      && report.columns.some(column => column.floats);
    for (let index = 0; index < count; index++) {
      const row = rows.insertRow();
      for (const column of report.columns) {
        row.insertCell().textContent = formatCell(column.values[index], column, allNumericFloats);
      }
    }
    wrap.append(table);
    section.append(header, wrap);
    return section;
  }

  function render(target, report, settings) {
    for (const instance of chartInstances.splice(0)) instance.destroy();
    const { title, dark, previewRows } = settings;
    const leading = hero(report, title);
    const { grid, canvases } = chartGrid(report.charts);

    target.classList.toggle('theme-dark', dark);
    if (dark) target.setAttribute('data-bs-theme', 'dark');
    else target.removeAttribute('data-bs-theme');
    target.replaceChildren(leading, metricCards(report.cards), columnProfile(report.groups), grid, previewTable(report, previewRows));
    target.hidden = false;
    for (const { canvas, chart } of canvases) drawChart(canvas, chart, dark);
    return leading.querySelector('h2');
  }

  window.ReportView = { render };
})();
