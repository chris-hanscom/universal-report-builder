(() => {
  'use strict';

  const missingStrings = new Set([
    '', '#N/A', '#N/A N/A', '#NA', '-1.#IND', '-1.#QNAN', '-NaN', '-nan', '1.#IND',
    '1.#QNAN', '<NA>', 'N/A', 'NA', 'NULL', 'NaN', 'None', 'n/a', 'nan', 'null'
  ]);
  const booleans = new Map(Object.entries({
    true: true, false: false, yes: true, no: false, y: true, n: false, 1: true, 0: false
  }));
  const monthNames = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
  const numericLiteral = /^[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:e[+-]?[0-9]+)?$/i;

  function parseCsv(text) {
    const records = [];
    const source = text.replace(/^\uFEFF/, '');
    let fields = [];
    let field = '';
    let quoted = false;
    let started = false;
    let hasContent = false;

    function endField() {
      fields.push(field);
      field = '';
      started = false;
    }

    function endRecord() {
      endField();
      if (hasContent || fields[0].trim()) records.push(fields);
      fields = [];
      hasContent = false;
    }

    for (let i = 0; i < source.length; i++) {
      const character = source[i];
      if (quoted) {
        if (character !== '"') field += character;
        else if (source[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else if (character === '"' && !started) {
        hasContent = true;
        quoted = true;
        started = true;
      } else if (character === ',') {
        hasContent = true;
        endField();
      } else if (character === '\n' || character === '\r') {
        endRecord();
        if (character === '\r' && source[i + 1] === '\n') i++;
      } else {
        field += character;
        started = true;
      }
    }

    if (quoted) throw new Error('The CSV ends inside a quoted field. Check for a missing closing quote.');
    if (started || fields.length) endRecord();
    if (!records.length) throw new Error('The CSV has no header row.');

    const header = records.shift();
    // pandas treats extra leading fields in the first data row as an implicit index.
    const indexWidth = Math.max(0, (records[0]?.length ?? 0) - header.length);
    const expectedWidth = header.length + indexWidth;
    const rows = records.map((record, index) => {
      if (record.length > expectedWidth) {
        throw new Error(`CSV record ${index + 2} has ${record.length} fields. Expected ${expectedWidth}.`);
      }
      return record.slice(indexWidth);
    });
    return { header, rows };
  }

  function parseWorkbook(bytes) {
    const workbook = XLSX.read(bytes, { type: 'array', cellDates: true, cellText: false, dense: true, sheets: 0 });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    if (!sheet?.['!ref']) return { header: [], rows: [] };

    const cells = sheet['!data'] ?? [];
    let maxColumn = 0;
    for (const row of cells) if (row) maxColumn = Math.max(maxColumn, row.length - 1);
    const range = { s: { r: 0, c: 0 }, e: { r: Math.max(0, cells.length - 1), c: maxColumn } };
    const rows = XLSX.utils.sheet_to_json(sheet, {
      header: 1, range, raw: true, blankrows: true, defval: null, UTC: true
    });
    let width = 0;
    let lastRow = -1;
    rows.forEach((row, index) => {
      while (row.length && (row.at(-1) == null || row.at(-1) === '')) row.pop();
      if (row.length) lastRow = index;
      width = Math.max(width, row.length);
    });
    const table = rows.slice(0, lastRow + 1);
    const first = table.shift() ?? [];
    return { header: Array.from({ length: width }, (_, index) => first[index]), rows: table };
  }

  function columnNames(header) {
    const blanks = header.map(value => value == null || value === '');
    const names = header.map((value, index) => {
      if (blanks[index]) return `Unnamed: ${index}`;
      if (value instanceof Date) return value.toISOString().slice(0, 19).replace('T', ' ');
      if (typeof value === 'boolean') return value ? 'True' : 'False';
      return String(value);
    });
    const reserved = new Set(names);
    const used = new Set();
    const indices = names.map((_, index) => index).sort((a, b) => Number(blanks[a]) - Number(blanks[b]));
    for (const index of indices) {
      const base = names[index];
      let name = base;
      for (let suffix = 1; used.has(name); suffix++) {
        name = `${base}.${suffix}`;
        while (reserved.has(name)) name = `${base}.${++suffix}`;
      }
      names[index] = name;
      used.add(name);
    }
    return names.map(name => name.trim());
  }

  function isMissing(value) {
    return value == null || missingStrings.has(value)
      || (value instanceof Date && Number.isNaN(value.getTime()));
  }

  function numberValue(value, cleanup) {
    if (typeof value === 'number') return Number.isNaN(value) ? null : value;
    if (typeof value !== 'string') return null;
    const text = (cleanup ? value.replace(/[,$%]/g, '') : value).trim();
    if (/^[+-]?inf(?:inity)?$/i.test(text)) return text.startsWith('-') ? -Infinity : Infinity;
    if (!numericLiteral.test(text)) return null;
    if (/^[+-]?\d+$/.test(text)) {
      const integer = BigInt(text);
      if (integer > 9007199254740991n || integer < -9007199254740991n) return integer;
    }
    const number = Number(text);
    return Number.isFinite(number) ? number : null;
  }

  function makeDate(year, month, day) {
    const date = new Date(0);
    date.setUTCFullYear(year, month - 1, day);
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
    return date;
  }

  function dateResult(year, month, day, time, format) {
    const date = makeDate(year, month, day);
    if (!date) return null;
    if (!time) return { date, format, zone: '' };
    const match = time.match(/^([T ])(\d{1,2}):(\d{2})(?::(\d{2})([.,]\d{1,9})?)?(?:\s*(AM|PM))?(?:\s*(Z|UTC|GMT|[+-]\d{2}:?\d{2}))?$/i);
    if (!match) return null;
    const [, separator, hour, minute, second, fraction, meridiem, zone] = match;
    let hours = Number(hour);
    if (meridiem) {
      if (hours < 1 || hours > 12) return null;
      hours = hours % 12 + (meridiem.toUpperCase() === 'PM' ? 12 : 0);
    }
    if (hours > 23 || Number(minute) > 59 || Number(second ?? 0) > 59) return null;
    if (/^[+-]/.test(zone ?? '') && (Number(zone.slice(1, 3)) > 23 || Number(zone.slice(-2)) > 59)) return null;
    date.setUTCHours(hours, Number(minute), Number(second ?? 0), Number((fraction ?? '').slice(1, 4).padEnd(3, '0')));
    // Keep the written wall-clock time. The report groups by the source calendar day.
    const zoneKey = /^(z|utc|gmt|[+-]00:?00)$/i.test(zone ?? '') ? 'utc' : (zone ?? '').replace(':', '');
    const signature = [format, separator, Boolean(second), Boolean(fraction), Boolean(meridiem), Boolean(zone)].join('|');
    return { date, format: signature, zone: zoneKey };
  }

  function dateCandidate(value, preferredFormat = '') {
    if (value instanceof Date) {
      const iso = value.toISOString();
      return dateCandidate(iso.slice(0, iso.endsWith('.000Z') ? 19 : 23).replace('T', ' '), preferredFormat);
    }
    if (typeof value !== 'string') return null;
    const text = value.trim();
    let match = text.match(/^(\d{4})([-/.])(\d{1,2})\2(\d{1,2})(.*)$/);
    if (match) return dateResult(+match[1], +match[3], +match[4], match[5], `ymd${match[2]}`);

    match = text.match(/^(\d{1,2})([-/.])(\d{1,2})\2(\d{2}|\d{4})(.*)$/);
    if (match) {
      const [, first, separator, second, year, time] = match;
      const dayFirst = preferredFormat ? preferredFormat.startsWith('dmy') : +first > 12;
      const fullYear = year.length === 4 ? +year : +year + (+year >= 69 ? 1900 : 2000);
      return dateResult(fullYear, +(dayFirst ? second : first), +(dayFirst ? first : second), time,
        `${dayFirst ? 'dmy' : 'mdy'}${separator}${year.length}`);
    }

    match = text.match(/^(\d{4})[-/](\d{1,2})$/);
    if (match) return dateResult(+match[1], +match[2], 1, '', `ym${text[4]}`);
    if (/^\d{4}$/.test(text) && +text >= 1000) return dateResult(+text, 1, 1, '', 'y');
    if (/^\d{8}$/.test(text)) return dateResult(+text.slice(0, 4), +text.slice(4, 6), +text.slice(6), '', 'compact');

    match = text.match(/^([a-z]+)\.?[ -](\d{1,2}),?[ -]+(\d{4})(.*)$/i);
    if (match) return dateResult(+match[3], monthNames.indexOf(match[1].toLowerCase().slice(0, 3)) + 1, +match[2], match[4], 'name-first');

    match = text.match(/^(\d{1,2})[ -]([a-z]+)\.?[ -](\d{4})(.*)$/i);
    if (match) return dateResult(+match[3], monthNames.indexOf(match[2].toLowerCase().slice(0, 3)) + 1, +match[1], match[4], 'day-first-name');

    match = text.match(/^([a-z]+)\.?[ -](\d{4})$/i);
    if (match) return dateResult(+match[2], monthNames.indexOf(match[1].toLowerCase().slice(0, 3)) + 1, 1, '', 'named-month');
    return null;
  }

  function inferDates(values) {
    const first = dateCandidate(values.find(value => value !== null));
    const converted = values.map(value => {
      const match = dateCandidate(value, first?.format);
      return match && (!first || first.format === match.format) ? match : null;
    });
    const found = converted.filter(Boolean);
    if (!found.length || new Set(found.map(item => item.zone)).size !== 1) return null;
    return converted.map(item => item?.date ?? null);
  }

  function boolValue(value, extended) {
    if (typeof value === 'boolean') return value;
    const text = String(value).trim().toLowerCase();
    return extended || text === 'true' || text === 'false' ? (booleans.get(text) ?? null) : null;
  }

  function inferColumn(rawValues, spreadsheet) {
    const values = rawValues.map(value => isMissing(value) ? null : value);
    const present = values.filter(value => value !== null);
    if (!present.length) return { type: 'numeric', floats: true, values };

    const fraction = converted => converted.filter(value => value !== null).length / present.length;
    function numeric(converted) {
      const floats = converted.some(value => value === null
        || (typeof value === 'number' && !Number.isInteger(value)));
      return { type: 'numeric', floats, values: floats ? converted.map(value => value === null ? null : Number(value)) : converted };
    }

    const directNumbers = values.map(value => numberValue(value, false));
    if (fraction(directNumbers) === 1) {
      const result = numeric(directNumbers);
      if (present.some(value => typeof value === 'string' && /[.e]/i.test(value) && numericLiteral.test(value.trim()))) result.floats = true;
      return result;
    }

    const directBooleans = values.map(value => value === null ? null : boolValue(value, false));
    if (fraction(directBooleans) === 1 && (present.length === values.length || (spreadsheet && present.every(value => typeof value === 'boolean')))) {
      return { type: 'bool', values: directBooleans };
    }

    if (present.every(value => value instanceof Date)) return { type: 'date', values };

    const dates = inferDates(values);
    if (dates && fraction(dates) >= 0.8) return { type: 'date', values: dates };

    const cleanedNumbers = values.map(value => numberValue(value, true));
    if (fraction(cleanedNumbers) >= 0.8) {
      const result = numeric(cleanedNumbers);
      if (present.some(value => typeof value === 'string' && /[.e]/i.test(value) && numericLiteral.test(value.replace(/[,$%]/g, '').trim()))) result.floats = true;
      return result;
    }

    const bools = values.map(value => value === null ? null : boolValue(value, true));
    if (fraction(bools) >= 0.9) {
      return { type: fraction(bools) === 1 && present.length === values.length ? 'bool' : 'text', values: bools };
    }
    return { type: 'text', values };
  }

  function fromTable(table, exclusions = '', spreadsheet = false) {
    const excluded = new Set((Array.isArray(exclusions) ? exclusions : exclusions.split(','))
      .map(name => name.trim().toLowerCase()).filter(Boolean));
    const columns = columnNames(table.header).flatMap((name, index) => {
      if (excluded.has(name.toLowerCase())) return [];
      const rawValues = table.rows.map(row => row[index]);
      const inferred = inferColumn(rawValues, spreadsheet);
      const present = rawValues.filter(value => !isMissing(value));
      const percent = inferred.type === 'numeric' && present.length > 0
        && present.filter(value => typeof value === 'string' && value.trim().endsWith('%')).length / present.length >= 0.8;
      return [{ name, sourceIndex: index, percent, ...inferred }];
    });
    if (!table.rows.length || !columns.length) throw new Error('The input file has no rows or columns after loading and filtering.');
    return { columns, rowCount: table.rows.length, rawRows: table.rows };
  }

  async function parseFile(file, exclusions) {
    const extension = file.name.toLowerCase().split('.').at(-1);
    if (extension === 'csv') return fromTable(parseCsv(await file.text()), exclusions);
    if (extension === 'xls' || extension === 'xlsx') {
      const bytes = await file.arrayBuffer();
      // SheetJS also recognizes plain text. Require the matching Excel container.
      const signature = [...new Uint8Array(bytes, 0, Math.min(bytes.byteLength, 8))];
      const zip = signature[0] === 0x50 && signature[1] === 0x4b;
      const binary = signature[0] === 0xd0 && signature[1] === 0xcf;
      const legacy = signature[0] === 0x09 && [0x00, 0x02, 0x04, 0x08].includes(signature[1]);
      if ((extension === 'xlsx' && !zip && !binary) || (extension === 'xls' && !binary && !legacy)) {
        throw new Error(`The file does not contain a valid .${extension} workbook.`);
      }
      return fromTable(parseWorkbook(bytes), exclusions, true);
    }
    throw new Error('Choose a CSV, XLSX, or XLS file.');
  }

  window.ReportInput = { parseFile, parseCsv, fromTable };
})();
