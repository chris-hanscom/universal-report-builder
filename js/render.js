(() => {
  'use strict';

  const { formatCell, formatMeasure, fixedNumber, groupedInteger } = ReportAnalysis;
  const chartInstances = [];

  function element(tag, classes = '', text) {
    const node = document.createElement(tag);
    if (classes) node.className = classes;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function hero(report, title) {
    const section = element('header', 'hero mb-4');
    const heading = element('h1', 'display-6 fw-bold mb-3', title);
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
    const grid = element('section', `row g-3 mb-4 row-cols-1 row-cols-sm-2 row-cols-lg-${Math.max(1, cards.length)}`);
    grid.setAttribute('aria-label', 'Numeric summaries');
    grid.id = 'numeric-summaries';
    grid.tabIndex = -1;

    if (!cards.length) {
      const slot = element('div', 'col-12');
      const card = element('div', 'metric-card');
      card.append(
        element('div', 'metric-label', 'Dataset'),
        element('div', 'metric-value', 'No numeric measures')
      );
      slot.append(card);
      grid.append(slot);
      return grid;
    }

    for (const summary of cards) {
      const slot = element('div', 'col');
      const card = element('div', 'metric-card h-100');
      const details = element('div', 'metric-sub');
      const stats = summary.rate ? [] : [['Average', summary.mean]];
      stats.push(['Median', summary.median], ['Max', summary.max]);
      for (const [label, value] of stats) {
        details.append(element('div', '', `${label} ${formatMeasure(value, summary.column)}`));
      }
      card.append(
        element('div', 'metric-label', summary.column.name),
        element('div', 'metric-value', formatMeasure(summary.rate ? summary.mean : summary.total, summary.column)),
        element('div', 'metric-sub metric-kind', summary.rate ? 'Average' : 'Total'),
        details
      );
      slot.append(card);
      grid.append(slot);
    }
    return grid;
  }

  function columnProfile(groups) {
    const section = element('section', 'report-panel mb-4');
    section.id = 'column-profile';
    section.tabIndex = -1;
    section.append(element('h2', 'h4 mb-3', 'Column Profile'));
    const grid = element('div', 'row g-4');

    for (const groupings of [[['Numeric', groups.numeric], ['Date', groups.date]], [['Text', groups.text], ['Boolean', groups.bool], ['Identifiers', groups.identifier]]]) {
      const slot = element('div', 'col-lg-6');
      groupings.forEach(([heading, columns], index) => {
        slot.append(element('h4', `h6 mb-2${index ? ' mt-4' : ''}`, heading));
        if (!columns.length) slot.append(element('p', 'text-muted mb-0', 'None detected'));
        for (const column of columns) {
          if (heading === 'Boolean') {
            const trueCount = column.values.filter(value => value === true).length;
            const falseCount = column.values.filter(value => value === false).length;
            slot.append(element('span', 'pill', `${column.name} (${groupedInteger.format(trueCount)} true, ${groupedInteger.format(falseCount)} false)`));
          } else {
            slot.append(element('span', 'pill', column.name));
          }
        }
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
      const wide = chart.type === 'line' || chart.horizontal;
      const column = element('div', wide ? 'col-12' : 'col-lg-6');
      const panel = element('div', 'report-panel h-100');
      if (chart.id) {
        panel.id = chart.id;
        panel.tabIndex = -1;
      }
      const wrap = element('div', wide ? 'chart-wrap chart-wrap-wide' : 'chart-wrap');
      const canvas = element('canvas');
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', `${chart.title}. ${chart.labels.map((label, index) => `${label}: ${chart.values[index]}`).join('; ')}`);
      wrap.append(canvas);
      panel.append(element('h2', 'h5 mb-3', chart.title));
      if (chart.groupCount) {
        const shown = chart.groupCount > chart.points.length ? `Top ${chart.points.length} of ${chart.groupCount} groups. ` : '';
        const aggregation = chart.mean ? 'Simple average of the available values in each group.' : 'Total of the available values in each group.';
        panel.append(element('p', 'small-note', shown + aggregation));
      }
      panel.append(wrap);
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
    if (!pie) {
      options.scales = { x: axisOptions(), y: axisOptions() };
      if (chart.horizontal) options.indexAxis = 'y';
      if (chart.type === 'bar') options.scales[chart.horizontal ? 'x' : 'y'].beginAtZero = true;
      if (chart.type === 'bar' && !chart.horizontal && (chart.label === 'Count' || chart.label === 'Frequency')) options.scales.y.ticks.precision = 0;
    }
    if (chart.points) {
      options.plugins.tooltip = {
        callbacks: {
          label: context => {
            const point = chart.points[context.dataIndex];
            return `${formatMeasure(point.value, chart.column)} across ${groupedInteger.format(point.count)} ${point.count === 1 ? 'record' : 'records'}`;
          }
        }
      };
    }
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
      element('h2', 'h4 mb-0', 'Preview Table'),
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

  function evidenceLink(text, destination) {
    const link = element('a', 'evidence-link', text);
    link.href = `#${destination}`;
    link.addEventListener('click', event => {
      const target = document.getElementById(destination);
      if (!target) return;
      event.preventDefault();
      const details = target.closest('details');
      if (details) details.open = true;
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'start' });
    });
    return link;
  }

  function keyFindings(items) {
    const section = element('section', 'report-panel findings-panel mb-4');
    section.append(element('h2', 'h4 mb-3', 'Key Findings'));
    if (!items.length) {
      section.append(element('p', 'mb-0', 'Explore the column profile, quality checks, and data preview below.'));
      return section;
    }

    const list = element('ul', 'findings-list');
    items.forEach(finding => {
      const row = element('li');
      row.append(element('span', '', finding.text), evidenceLink(finding.label, finding.id));
      list.append(row);
    });
    section.append(list);
    return section;
  }

  function recordDetails(columns, row, rowNumber) {
    const figure = element('div', 'source-record');
    const heading = element('h3', 'h6 mb-2', `Source values for data row ${groupedInteger.format(rowNumber)}`);
    heading.tabIndex = -1;
    const values = element('dl', 'mb-0');
    for (const column of columns) {
      const raw = row[column.sourceIndex];
      const label = raw instanceof Date ? raw.toISOString() : (raw === '' || raw == null ? '(blank)' : String(raw));
      values.append(element('dt', '', column.name), element('dd', '', label));
    }
    figure.append(heading, values);
    return { figure, heading };
  }

  function checkTable(check, quality, report) {
    const block = element('details', 'quality-check');
    const title = element('summary', '', check.title);
    title.id = check.id;
    block.append(title, element('p', 'small-note', check.description));
    if (!check.rows.length) return block;

    const wrap = element('div', 'table-responsive report-table-wrap');
    wrap.tabIndex = 0;
    wrap.setAttribute('role', 'region');
    wrap.setAttribute('aria-label', check.title);
    const table = element('table', 'table table-striped table-sm align-middle mb-0');
    const headers = table.createTHead().insertRow();
    for (const label of [...check.headings, 'Source']) {
      const cell = element('th', '', label);
      cell.scope = 'col';
      headers.append(cell);
    }
    const rows = table.createTBody();
    const detail = element('div');
    const controls = element('div', 'evidence-pagination');
    const previous = element('button', 'btn btn-sm btn-outline-secondary', 'Previous');
    const next = element('button', 'btn btn-sm btn-outline-secondary', 'Next');
    const status = element('span', 'small-note');
    status.setAttribute('role', 'status');
    controls.append(previous, next, status);
    const pageSize = 12;
    let page = 0;

    function drawPage() {
      rows.replaceChildren();
      detail.replaceChildren();
      const from = page * pageSize;
      const to = Math.min(from + pageSize, check.rows.length);
      for (const values of check.rows.slice(from, to)) {
        const row = rows.insertRow();
        for (const value of values) row.insertCell().textContent = typeof value === 'number' ? groupedInteger.format(value) : value;
        const sources = check.id === 'duplicate-evidence' ? values.slice(0, 2) : values.slice(0, 1);
        const sourceCell = row.insertCell();
        for (const rowNumber of sources) {
          const button = element('button', 'btn btn-link btn-sm px-1', `View row ${groupedInteger.format(rowNumber)}`);
          button.type = 'button';
          button.addEventListener('click', () => {
            const { figure, heading } = recordDetails(report.columns, quality.rawRows[rowNumber - 1], rowNumber);
            detail.replaceChildren(figure);
            heading.focus();
          });
          sourceCell.append(button);
        }
      }
      previous.disabled = page === 0;
      next.disabled = to === check.rows.length;
      status.textContent = `${groupedInteger.format(from + 1)}–${groupedInteger.format(to)} of ${groupedInteger.format(check.rows.length)}`;
    }

    previous.addEventListener('click', () => { page--; drawPage(); });
    next.addEventListener('click', () => { page++; drawPage(); });
    block.addEventListener('toggle', () => {
      if (block.open && !rows.hasChildNodes()) drawPage();
    });
    wrap.append(table);
    block.append(wrap);
    if (check.rows.length > pageSize) block.append(controls);
    block.append(detail);
    return block;
  }

  function dataQuality(quality, report) {
    const section = element('section', 'report-panel mb-4');
    section.id = 'data-quality';
    section.tabIndex = -1;
    section.append(
      element('h2', 'h4 mb-2', 'Data Quality'),
      element('p', 'small-note', 'Data row 1 is the first record after the header. Open a check to inspect the affected records.')
    );
    for (const check of quality.checks) section.append(checkTable(check, quality, report));
    return section;
  }

  function clear(target) {
    for (const instance of chartInstances.splice(0)) instance.destroy();
    target.replaceChildren();
    target.hidden = true;
  }

  function render(target, report, quality, settings) {
    clear(target);
    const { title, dark, previewRows } = settings;
    const leading = hero(report, title);
    const { grid, canvases } = chartGrid(report.charts);

    target.replaceChildren(leading, keyFindings(quality.findings), metricCards(report.cards), grid,
      dataQuality(quality, report), columnProfile(report.groups), previewTable(report, previewRows));
    target.hidden = false;
    for (const { canvas, chart } of canvases) drawChart(canvas, chart, dark);
    return leading.querySelector('h1');
  }

  window.ReportView = { render, clear };
})();
