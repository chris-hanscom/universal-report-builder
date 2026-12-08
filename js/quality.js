(() => {
  'use strict';

  const { categoryLabel, formatMeasure, frequency, groupedInteger, isNumber } = ReportAnalysis;
  const count = value => groupedInteger.format(value);
  const percent = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 1 });
  const day = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' });
  const records = size => `${count(size)} ${size === 1 ? 'record' : 'records'}`;

  function quantile(sorted, fraction) {
    const position = (sorted.length - 1) * fraction;
    const lower = Math.floor(position);
    return sorted[lower] * (1 - position + lower) + sorted[Math.ceil(position)] * (position - lower);
  }

  function outlierRows(columns) {
    const rows = [];
    let tested = 0;
    for (const column of columns) {
      const sorted = column.values.filter(isNumber).map(Number).sort((a, b) => a - b);
      if (sorted.length < 8) continue;
      const q1 = quantile(sorted, 0.25);
      const q3 = quantile(sorted, 0.75);
      const spread = q3 - q1;
      if (!Number.isFinite(spread) || spread <= 0) continue;
      tested++;
      const low = q1 - 1.5 * spread;
      const high = q3 + 1.5 * spread;
      column.values.forEach((value, index) => {
        if (isNumber(value) && (value < low || value > high)) {
          rows.push([index + 1, column.name, formatMeasure(Number(value), column), Number(value) < low ? 'Below range' : 'Above range']);
        }
      });
    }
    return { rows, tested };
  }

  function dataChecks(data, report) {
    const missing = { id: 'missing-evidence', title: 'Missing values', headings: ['Data row', 'Columns with missing values'], rows: [] };
    const duplicates = { id: 'duplicate-evidence', title: 'Exact duplicate rows', headings: ['Repeated data row', 'First matching data row'], rows: [] };
    const firstRows = new Map();

    data.rawRows.forEach((row, index) => {
      const blankColumns = [];
      const originalValues = data.columns.map(column => {
        if (column.values[index] === null) blankColumns.push(column.name);
        const raw = row[column.sourceIndex];
        return raw instanceof Date ? [raw.toISOString()] : (raw ?? null);
      });
      if (blankColumns.length) missing.rows.push([index + 1, blankColumns.join(', ')]);

      const key = JSON.stringify(originalValues);
      if (firstRows.has(key)) duplicates.rows.push([index + 1, firstRows.get(key)]);
      else firstRows.set(key, index + 1);
    });

    const outliers = {
      id: 'outlier-evidence', title: 'Unusual values',
      headings: ['Data row', 'Column', 'Value', 'Outside typical range'],
      ...outlierRows(report.groups.numeric)
    };

    missing.description = `${count(report.missing)} missing cells across ${records(missing.rows.length)} after cleanup.`;
    duplicates.description = `${count(duplicates.rows.length)} repeated rows based on exact values in the included columns. The first occurrence is listed for comparison.`;
    outliers.description = outliers.tested
      ? `${count(outliers.rows.length)} values beyond the 1.5 × interquartile range fences across ${count(outliers.tested)} eligible columns. These may be valid observations.`
      : 'This check needs at least eight numeric values in a column and a nonzero interquartile range.';

    return { missing, duplicates, outliers, checks: [missing, duplicates, outliers] };
  }

  function findings(report, quality) {
    const items = [];
    function add(text, id, label) { items.push({ text, id, label }); }

    if (report.line) {
      const { points, column, mean } = report.line;
      const peak = points.reduce((highest, point) => point.value > highest.value ? point : highest);
      const ties = points.filter(point => point.value === peak.value).length;
      if (ties < points.length) {
        const date = day.format(new Date(peak.label + 'T00:00:00Z'));
        const timing = ties === 1 ? `on ${date}` : `on ${count(ties)} days, including ${date}`;
        const scope = points.length === 30 ? ' among the 30 dates shown' : '';
        add(`${mean ? 'Average ' : ''}${column.name} reached ${formatMeasure(peak.value, column)} ${timing}${scope}.`, report.line.id, 'View trend');
      }
    }

    if (report.comparison) {
      const { points, column, category, mean } = report.comparison;
      const top = points[0];
      if (top.value > points[1].value) {
        add(`${top.label} had the highest ${mean ? 'average' : 'total'} ${column.name} by ${category.name}, at ${formatMeasure(top.value, column)} across ${records(top.count)}.`, report.comparison.id, 'Compare groups');
      }
    }

    if (quality.duplicates.rows.length) {
      add(`${records(quality.duplicates.rows.length)} matched earlier rows exactly across the included columns.`, quality.duplicates.id, 'Review duplicates');
    }
    if (quality.outliers.rows.length) {
      add(`${count(quality.outliers.rows.length)} numeric values fell outside their columns’ typical ranges.`, quality.outliers.id, 'Review unusual values');
    }
    if (quality.missing.rows.length) {
      const largest = report.columns.map(column => ({
        name: column.name, missing: column.values.filter(value => value === null).length
      })).reduce((a, b) => a.missing >= b.missing ? a : b);
      add(`${largest.name} had ${count(largest.missing)} missing values across ${percent.format(largest.missing / report.rowCount)} of rows.`, quality.missing.id, 'Review missing values');
    }

    if (report.category && report.charts.some(chart => chart.id === 'category-chart')) {
      const labels = report.category.values.map(categoryLabel).filter(Boolean);
      const [first, next] = frequency(labels);
      if (first && (!next || first[1] > next[1])) {
        add(`${first[0]} was the most common value in ${report.category.name}, appearing in ${count(first[1])} of ${count(labels.length)} populated rows.`, 'category-chart', 'View category chart');
      }
    }

    const boolean = report.groups.bool.find(column => column.values.includes(false) && column !== report.category);
    if (boolean) {
      const counts = boolean.values.filter(value => value === false).length;
      add(`${boolean.name} was false in ${records(counts)}.`, 'column-profile', 'View column profile');
    }

    if (items.length < 3 && report.cards.length) {
      const { column, median, min, max } = report.cards[0];
      add(`${column.name} had a median of ${formatMeasure(median, column)} and ranged from ${formatMeasure(min, column)} to ${formatMeasure(max, column)}.`, 'numeric-summaries', 'View summary');
    }
    if (items.length < 3 && !report.missing && !quality.duplicates.rows.length) {
      add('Every included cell was populated, and the duplicate check found zero repeated rows.', 'data-quality', 'View data checks');
    }
    return items.slice(0, 5);
  }

  function inspect(data, report) {
    const quality = dataChecks(data, report);
    return { checks: quality.checks, findings: findings(report, quality), rawRows: data.rawRows };
  }

  window.ReportQuality = { inspect };
})();
