(() => {
  'use strict';

  const idWords = ['id', 'record', 'zip', 'phone', 'postal', 'account', 'invoice', 'order number'];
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

  function scoreNumeric(values, name, rowCount) {
    if (!values.length) return -9999;
    const unique = new Set(values).size;
    const numbers = values.map(Number);
    const mean = sum(numbers) / numbers.length;
    const meanAbsolute = numbers.reduce((total, number) => total + Math.abs(number), 0) / numbers.length;
    const squaredDiffs = numbers.reduce((total, number) => total + (number - mean) ** 2, 0);
    const std = numbers.length > 1 ? Math.sqrt(squaredDiffs / (numbers.length - 1)) : 0;
    const idPenalty = idWords.some(word => name.toLowerCase().includes(word)) ? 1.25 : 0;
    const constantPenalty = unique <= 1 ? 1.5 : 0;
    return values.length / Math.max(rowCount, 1) * 3 + unique / values.length * 2
      + std / Math.max(meanAbsolute, 1) * 1.2 - idPenalty - constantPenalty;
  }

  function numericCards(columns, rowCount) {
    const ranked = columns.map(column => {
      const valid = column.values.filter(value => value !== null);
      return { column, valid, score: scoreNumeric(valid, column.name, rowCount) };
    }).filter(item => item.score > -1).sort((left, right) => right.score - left.score);
    const limit = ranked.length <= 3 ? ranked.length : ranked.length <= 6 ? 4 : 5;
    return ranked.slice(0, limit).map(({ column, valid }) => {
      const sorted = valid.map(Number).sort((a, b) => a - b);
      const total = sum(sorted);
      const midpoint = Math.floor(sorted.length / 2);
      return {
        column, sorted, total,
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

  function chooseCategory(groups, rowCount) {
    const candidates = [];
    const cutoff = Math.max(14, Math.min(30, Math.floor(rowCount * 0.2)));
    for (const column of groups.text) {
      const labels = column.values.filter(value => value !== null).map(value => textLabel(value).trim()).filter(Boolean);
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

  function categoryCharts(groups, rowCount) {
    const category = chooseCategory(groups, rowCount);
    if (!category) return [];
    const entries = frequency(category.values.map(value => value === null ? 'Blank' : textLabel(value).trim() || 'Blank'));
    const unique = entries.length;
    if (unique < 2) return [];
    const barLimit = unique <= 7 ? unique : unique <= 12 ? 8 : 10;
    const bar = { type: 'bar', label: 'Count', ...chart(`Top values in ${category.name}`, entries.slice(0, barLimit)) };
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
      return { column, coverage: valid.length, unique: new Set(valid.map(Number)).size };
    }).filter(item => item.coverage >= 2).sort((a, b) => b.coverage - a.coverage || b.unique - a.unique);
    const dates = rankedDates[0]?.column.values;
    if (!dates) return null;

    const rankedNumbers = groups.numeric.flatMap(column => {
      const paired = column.values.filter((value, index) => value !== null && dates[index] !== null);
      return paired.length >= 2 ? [{ column, score: scoreNumeric(paired, column.name, rowCount) }] : [];
    }).sort((a, b) => b.score - a.score);
    const column = rankedNumbers[0]?.column;
    if (!column) return null;

    const byDate = new Map();
    column.values.forEach((value, index) => {
      if (value === null || dates[index] === null) return;
      const day = dateLabel(dates[index]);
      byDate.set(day, (byDate.get(day) ?? 0) + Number(value));
    });
    if (byDate.size < 2) return null;

    const entries = [...byDate].sort(([a], [b]) => a.localeCompare(b)).slice(-30);
    const title = `${column.name} over time`;
    return { type: 'line', label: title, ...chart(title, entries) };
  }

  function analyze({ columns, rowCount }) {
    const groups = { numeric: [], date: [], bool: [], text: [] };
    let missing = 0;
    let earliest = null;
    let latest = null;
    for (const column of columns) {
      groups[column.type].push(column);
      for (const value of column.values) {
        if (value === null) missing++;
        else if (column.type === 'date') {
          if (!earliest || value < earliest) earliest = value;
          if (!latest || value > latest) latest = value;
        }
      }
    }

    const cards = numericCards(groups.numeric, rowCount);
    const charts = [
      ...categoryCharts(groups, rowCount),
      ...cards.slice(0, 2).map(histogram).filter(Boolean)
    ];
    const line = trend(groups, rowCount);
    if (line) charts.push(line);

    return {
      columns, rowCount, groups, missing, cards, charts,
      missingShare: missing / (rowCount * columns.length),
      dateRange: earliest ? [dateLabel(earliest), dateLabel(latest)] : null
    };
  }

  window.ReportAnalysis = { analyze, formatCell, formatNumber, fixedNumber, groupedInteger, decimal };
})();
