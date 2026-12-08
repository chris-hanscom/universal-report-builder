(() => {
  'use strict';

  const groupedInteger = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
  const decimal = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const dateLabel = date => date.toISOString().split('T')[0];

  function textLabel(value) {
    if (typeof value === 'boolean') return value ? 'True' : 'False';
    if (value instanceof Date) return dateLabel(value);
    return String(value);
  }

  function fixedNumber(value, digits) {
    if (Object.is(value, -0)) return `-${(0).toFixed(digits)}`;
    const midpointUnits = Math.abs(value) * 2 ** (digits + 1);
    // JS toFixed rounds exact halfway values up. Python rounds them to even.
    if (Number.isSafeInteger(midpointUnits) && midpointUnits % 2 === 1) {
      const shifted = Math.abs(value) * 10 ** digits;
      if (Math.floor(shifted) % 2 === 0) {
        const rounded = (Math.floor(shifted) / 10 ** digits).toFixed(digits);
        return value < 0 ? `-${rounded}` : rounded;
      }
    }
    return value.toFixed(digits);
  }

  function formatNumber(value, formatter) {
    if (value === Infinity) return 'inf';
    if (value === -Infinity) return '-inf';
    if (Number.isNaN(value)) return 'nan';
    if (formatter === decimal && typeof value === 'number' && Math.abs(value) < 1e21) {
      const [integer, fraction] = fixedNumber(value, 2).split('.');
      return `${integer.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${fraction}`;
    }
    return formatter.format(value);
  }

  function formatCell(value, column, allNumericFloats) {
    if (value === null) return '';
    if (typeof value === 'number' || typeof value === 'bigint') {
      return formatNumber(value, column.floats || allNumericFloats ? decimal : groupedInteger);
    }
    return textLabel(value);
  }

  function sum(values) {
    return values.reduce((total, value) => total + value, 0);
  }

  function normalizedName(name) {
    return name.replace(/([A-Z])([A-Z][a-z])/g, '$1 $2').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  }

  function isIdentifier(column) {
    const name = normalizedName(column.name);
    return /(?:^| )id(?: |$)|(?:^| )ids$/.test(name)
      || /(?:^| )(?:zip(?: ?code)?|postal ?code|phone(?: ?number)?|sku|upc|gtin|isbn|ssn)$/.test(name)
      || /^(?:account|invoice|order|record|ticket|customer|employee|member|product|tracking)(?: (?:number|no|code|key))$/.test(name);
  }

  function isRate(column) {
    return column.percent || /%/.test(column.name)
      || /(?:^| )(?:percent|percentage|pct|rate|ratio|average|avg)(?: |$)/.test(normalizedName(column.name));
  }

  function isNumber(value) {
    return (typeof value === 'number' || typeof value === 'bigint') && Number.isFinite(Number(value));
  }

  function formatMeasure(value, column) {
    if (column.percent) {
      return `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(value)}%`;
    }
    return formatNumber(value, decimal);
  }

  function scoreNumeric(values, rowCount) {
    if (!values.length) return -9999;
    const unique = new Set(values).size;
    const numbers = values.map(Number);
    const mean = sum(numbers) / numbers.length;
    const meanAbsolute = numbers.reduce((total, number) => total + Math.abs(number), 0) / numbers.length;
    const squaredDiffs = numbers.reduce((total, number) => total + (number - mean) ** 2, 0);
    const std = numbers.length > 1 ? Math.sqrt(squaredDiffs / (numbers.length - 1)) : 0;
    const constantPenalty = unique <= 1 ? 1.5 : 0;
    return values.length / Math.max(rowCount, 1) * 3 + unique / values.length * 2
      + std / Math.max(meanAbsolute, 1) * 1.2 - constantPenalty;
  }

  function numericCards(columns, rowCount) {
    const ranked = columns.map(column => {
      const valid = column.values.filter(isNumber);
      return { column, valid, score: scoreNumeric(valid, rowCount) };
    }).filter(item => item.score > -1).sort((left, right) => right.score - left.score);
    const limit = ranked.length <= 3 ? ranked.length : ranked.length <= 6 ? 4 : 5;
    return ranked.slice(0, limit).map(({ column, valid }) => {
      const sorted = valid.map(Number).sort((a, b) => a - b);
      const total = sum(sorted);
      const midpoint = Math.floor(sorted.length / 2);
      return {
        column, sorted, total, rate: isRate(column),
        mean: total / sorted.length,
        median: sorted.length % 2 ? sorted[midpoint] : (sorted[midpoint - 1] + sorted[midpoint]) / 2,
        min: sorted[0],
        max: sorted.at(-1)
      };
    });
  }

  function frequency(values) {
    const counts = new Map();
    for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1]);
  }

  function categoryLabel(value) {
    return value === null ? '' : textLabel(value).trim();
  }

  function chooseCategory(groups, rowCount) {
    const candidates = [];
    const cutoff = Math.max(14, Math.min(30, Math.floor(rowCount * 0.2)));
    for (const column of groups.text) {
      if (isIdentifier(column)) continue;
      const labels = column.values.map(categoryLabel).filter(Boolean);
      const counts = frequency(labels);
      if (counts.length < 2 || counts.length > cutoff) continue;
      const topShare = counts[0][1] / labels.length;
      const meanLength = labels.reduce((total, label) => total + [...label].length, 0) / labels.length;
      const score = labels.length / rowCount * 3 + (counts.length <= 8 ? 1.5 : 0.5)
        + (topShare <= 0.85 ? 0.8 : -0.8) + (meanLength <= 24 ? 0.5 : -0.3);
      candidates.push({ column, score });
    }

    for (const column of groups.bool) {
      const labels = column.values.filter(value => value !== null);
      const unique = new Set(labels).size;
      if (unique >= 2 && unique <= 3) candidates.push({ column, score: labels.length / rowCount * 3 + 1 });
    }
    return candidates.sort((a, b) => b.score - a.score)[0]?.column;
  }

  function chart(title, entries) {
    return { title, labels: entries.map(([label]) => label), values: entries.map(([, value]) => value) };
  }

  function categoryCharts(category) {
    if (!category) return [];
    const entries = frequency(category.values.map(value => categoryLabel(value) || 'Blank'));
    const unique = entries.length;
    if (unique < 2) return [];
    const barLimit = unique <= 7 ? unique : unique <= 12 ? 8 : 10;
    const bar = { id: 'category-chart', type: 'bar', label: 'Count', ...chart(`Top values in ${category.name}`, entries.slice(0, barLimit)) };
    if (unique > 12) return [bar];

    const pieLimit = unique <= 4 ? unique : unique <= 7 ? Math.min(6, unique) : 5;
    const slices = unique <= pieLimit ? entries : [
      ...entries.slice(0, pieLimit - 1),
      ['Other', sum(entries.slice(pieLimit - 1).map(([, value]) => value))]
    ];
    return [{ type: 'pie', ...chart(`Share of ${category.name}`, slices) }, bar];
  }

  function histogram(card) {
    if (!Number.isFinite(card.min) || !Number.isFinite(card.max)) return null;
    const bins = Math.min(12, Math.max(6, Math.floor(Math.sqrt(card.sorted.length))));
    const flat = card.min === card.max;
    const minimum = flat ? card.min - 0.5 : card.min;
    const maximum = flat ? card.max + 0.5 : card.max;
    const width = (maximum - minimum) / bins;
    const edges = Array.from({ length: bins + 1 }, (_, index) => index === bins ? maximum : minimum + index * width);
    const counts = Array(bins).fill(0);
    let bin = 0;
    for (const value of card.sorted) {
      while (bin < bins - 1 && value >= edges[bin + 1]) bin++;
      counts[bin]++;
    }
    const labels = counts.map((_, index) => `${fixedNumber(edges[index], 1)}–${fixedNumber(edges[index + 1], 1)}`);
    return { type: 'bar', label: 'Frequency', title: `Distribution of ${card.column.name}`, labels, values: counts };
  }

  function trend(groups, rowCount) {
    const rankedDates = groups.date.map(column => {
      const valid = column.values.filter(value => value !== null);
      return { column, coverage: valid.length, unique: new Set(valid.map(dateLabel)).size };
    }).filter(item => item.unique >= 2).sort((a, b) => b.coverage - a.coverage || b.unique - a.unique);
    const dates = rankedDates[0]?.column.values;
    if (!dates) return null;
    const days = dates.map(date => date ? dateLabel(date) : null);

    const rankedNumbers = groups.numeric.flatMap(column => {
      const paired = [];
      const coveredDays = new Set();
      column.values.forEach((value, index) => {
        if (!isNumber(value) || days[index] === null) return;
        paired.push(value);
        coveredDays.add(days[index]);
      });
      return coveredDays.size >= 2 ? [{ column, score: scoreNumeric(paired, rowCount) }] : [];
    }).sort((a, b) => b.score - a.score);
    const column = rankedNumbers[0]?.column;
    if (!column) return null;

    const byDate = new Map();
    column.values.forEach((value, index) => {
      if (!isNumber(value) || days[index] === null) return;
      accumulate(byDate, days[index], value);
    });
    if (byDate.size < 2) return null;

    const mean = isRate(column);
    const entries = [...byDate].sort(([a], [b]) => a.localeCompare(b)).slice(-30);
    const title = `${mean ? 'Average ' : ''}${column.name} over time`;
    const points = entries.map(([day, data]) => ({ label: day, value: mean ? data.total / data.count : data.total, count: data.count }))
      .filter(point => Number.isFinite(point.value));
    if (points.length < 2) return null;
    return { id: 'trend-chart', type: 'line', label: title, column, mean, points, ...chart(title, points.map(point => [point.label, point.value])) };
  }

  function accumulate(buckets, key, value) {
    const bucket = buckets.get(key) ?? { total: 0, count: 0 };
    bucket.total += Number(value);
    bucket.count++;
    buckets.set(key, bucket);
  }

  function groupComparison(category, cards) {
    if (!category) return null;
    for (const { column, rate } of cards) {
      const buckets = new Map();
      column.values.forEach((value, index) => {
        const label = categoryLabel(category.values[index]);
        if (label && isNumber(value)) accumulate(buckets, label, value);
      });
      if (buckets.size < 2) continue;

      const points = [...buckets].map(([label, data]) => ({
        label, count: data.count, value: rate ? data.total / data.count : data.total
      })).filter(point => Number.isFinite(point.value)).sort((a, b) => b.value - a.value);
      if (points.length < 2) continue;
      const shown = points.slice(0, 10);
      const title = `${rate ? 'Average ' : ''}${column.name} by ${category.name}`;
      return {
        id: 'comparison-chart', type: 'bar', horizontal: true, label: rate ? 'Average' : 'Total',
        column, category, mean: rate, points: shown, groupCount: points.length,
        ...chart(title, shown.map(point => [point.label, point.value]))
      };
    }
    return null;
  }

  function analyze({ columns, rowCount }) {
    const groups = { numeric: [], date: [], bool: [], text: [], identifier: [] };
    let missing = 0;
    let earliest = null;
    let latest = null;
    for (const column of columns) {
      groups[isIdentifier(column) ? 'identifier' : column.type].push(column);
      for (const value of column.values) {
        if (value === null) missing++;
        else if (column.type === 'date') {
          if (!earliest || value < earliest) earliest = value;
          if (!latest || value > latest) latest = value;
        }
      }
    }

    const cards = numericCards(groups.numeric, rowCount);
    const category = chooseCategory(groups, rowCount);
    const charts = [
      ...categoryCharts(category),
      ...cards.slice(0, 2).map(histogram).filter(Boolean)
    ];
    const comparison = groupComparison(category, cards);
    if (comparison) charts.push(comparison);
    const line = trend(groups, rowCount);
    if (line) charts.push(line);

    return {
      columns, rowCount, groups, missing, cards, charts, category, comparison, line,
      missingShare: missing / (rowCount * columns.length),
      dateRange: earliest ? [dateLabel(earliest), dateLabel(latest)] : null
    };
  }

  window.ReportAnalysis = { analyze, formatCell, formatNumber, fixedNumber, groupedInteger, decimal, formatMeasure, categoryLabel, frequency, isNumber };
})();
