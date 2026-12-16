const XLSXStyle = require('xlsx-js-style');

const FY_MONTHS = [
  { num: 4, full: 'April', short: 'Apr', bSheet: 'B-Apr', oShort: 'Apr' },
  { num: 5, full: 'May', short: 'May', bSheet: 'B-May', oShort: 'May' },
  { num: 6, full: 'June', short: 'June', bSheet: 'B-June', oShort: 'June' },
  { num: 7, full: 'July', short: 'July', bSheet: 'B-July', oShort: 'July' },
  { num: 8, full: 'August', short: 'Aug', bSheet: 'B-Aug', oShort: 'Aug' },
  { num: 9, full: 'September', short: 'Sept', bSheet: 'B-Sept', oShort: 'Sep' },
  { num: 10, full: 'October', short: 'Oct', bSheet: 'B-Oct', oShort: 'Oct' },
  { num: 11, full: 'November', short: 'Nov', bSheet: 'B-Nov', oShort: 'Nov' },
  { num: 12, full: 'December', short: 'Dec', bSheet: 'B-Dec', oShort: 'Dec' },
  { num: 1, full: 'January', short: 'Jan', bSheet: 'B-Jan', oShort: 'Jan' },
  { num: 2, full: 'February', short: 'Feb', bSheet: 'B-Feb', oShort: 'Feb' },
  { num: 3, full: 'March', short: 'Mar', bSheet: 'B-Mar', oShort: 'Mar' },
];

const PURCHASE_CATEGORIES = [
  'COIL',
  'COIL-JOB WORK',
  'FLANGE',
  'FLANGE-JOB WORK',
  'OTHER CONSUMABLE',
  'GASKET',
  'LABOUR CHARGES',
  'SILICON',
  'FASTENER',
  'ALUMINIUM FOIL TAPE',
  'THREADED ROD',
  'CLEAT',
  'GLUE',
  'INSULATION',
  'CORNER',
  'RIVET',
  'TRANSPORT',
  'SCRAP',
  'COIL TRANSPORTATION',
  'MANPOWER',
];

const THIN_BORDER = {
  top: { style: 'thin', color: { rgb: 'BFBFBF' } },
  bottom: { style: 'thin', color: { rgb: 'BFBFBF' } },
  left: { style: 'thin', color: { rgb: 'BFBFBF' } },
  right: { style: 'thin', color: { rgb: 'BFBFBF' } },
};

const MED_BORDER = {
  top: { style: 'medium', color: { rgb: '1F2937' } },
  bottom: { style: 'medium', color: { rgb: '1F2937' } },
  left: { style: 'thin', color: { rgb: '808080' } },
  right: { style: 'thin', color: { rgb: '808080' } },
};

const NUM_FMT_INR = '#,##0.00';
const NUM_FMT_INT = '#,##0';
const NUM_FMT_PCT = '0.0%';

/**
 * Convert a 0-based column index to an Excel column letter (e.g., 0 -> A, 25 -> Z, 26 -> AA).
 */
function colLetter(idx) {
  let s = '';
  let n = idx + 1;
  while (n > 0) {
    const rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

/**
 * Create a styled value cell.
 */
function valCell(v, { fill, font, align, numFmt, border } = {}) {
  const cell = { v, t: typeof v === 'number' ? 'n' : 's', s: {} };
  if (fill) cell.s.fill = { fgColor: { rgb: fill } };
  if (font) cell.s.font = font;
  if (align) cell.s.alignment = align;
  if (numFmt) cell.s.numFmt = numFmt;
  cell.s.border = border || THIN_BORDER;
  return cell;
}

/**
 * Create a styled formula cell with a cached numeric/string fallback.
 */
function fmlCell(f, cached = 0, { fill, font, align, numFmt, border } = {}) {
  const cell = { f, v: cached, t: typeof cached === 'number' ? 'n' : 's', s: {} };
  if (fill) cell.s.fill = { fgColor: { rgb: fill } };
  if (font) cell.s.font = font;
  if (align) cell.s.alignment = align;
  if (numFmt) cell.s.numFmt = numFmt;
  cell.s.border = border || THIN_BORDER;
  return cell;
}

/**
 * Parse a date string (YYYY-MM-DD, DD-MM-YYYY, DD.MM.YYYY, etc.) into { year, monthNum }.
 */
function parseDateParts(dateStr, fallbackMonth, fallbackYear) {
  const s = String(dateStr || '').trim();
  let y = 0;
  let m = 0;

  const iso = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (iso) {
    y = parseInt(iso[1], 10);
    m = parseInt(iso[2], 10);
  } else {
    const dmy = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
    if (dmy) {
      m = parseInt(dmy[2], 10);
      y = parseInt(dmy[3], 10);
      if (y < 100) y += 2000;
    }
  }

  if (!m && fallbackMonth) {
    const ml = String(fallbackMonth).trim().toLowerCase();
    const found = FY_MONTHS.find(
      (fm) => fm.full.toLowerCase() === ml || fm.short.toLowerCase() === ml || fm.oShort.toLowerCase() === ml
    );
    if (found) m = found.num;
  }
  if (!y && fallbackYear) {
    const yn = parseInt(fallbackYear, 10);
    if (!Number.isNaN(yn)) y = yn;
  }
  return { year: y, monthNum: m };
}

/**
 * Determine the Financial Year start year (April..March) from the requested year or dataset.
 */
function resolveFyStartYear(yearParam, billingList, commercialList, maintenanceList) {
  const explicit = parseInt(yearParam, 10);
  if (!Number.isNaN(explicit) && explicit >= 2000) {
    return explicit;
  }
  const years = [];
  for (const r of [...(billingList || []), ...(commercialList || []), ...(maintenanceList || [])]) {
    const { year, monthNum } = parseDateParts(r.date || r.entry_date, r.month, r.year);
    if (year >= 2000) {
      years.push(monthNum >= 1 && monthNum <= 3 ? year - 1 : year);
    }
  }
  if (years.length > 0) {
    return Math.max(...years);
  }
  const now = new Date();
  return now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
}

/**
 * Map a billing row's party/product/raw_material to one of the 8 B-Summary revenue buckets.
 */
function classifyBillingBucket(row) {
  const party = String(row.party_name || row.customer || '').toLowerCase();
  const product = String(row.product || '').toLowerCase();
  const raw = String(row.raw_material || '').toLowerCase();

  if (party.includes('knnd') || party.includes('k n n d') || party.includes('knndpl')) return 'KNND';
  if (party.includes('camair') || party.includes('cam air') || party.includes('cam-air')) return 'Camair';
  if (product.includes('pressure') || raw.includes('pressure')) return 'Pressure Test';
  if (product.includes('stock transfer') || party.includes('stock transfer')) return 'Stock Transfer';
  if (product.includes('scrap') || raw.includes('scrap')) return 'Scrap';
  if (product.includes('freight') || product.includes('transport') || raw.includes('freight')) return 'Freight';
  if (party.trim()) return 'Other Party';
  return 'Others';
}

/**
 * Map a purchase / paid record to one of the standard Purchase sheet categories.
 */
function classifyPurchaseCategory(row) {
  const text = [
    row.raw_material,
    row.item_description,
    row.po_category,
    row.category,
    row.item_name,
    row.material,
    row.description,
  ]
    .filter(Boolean)
    .join(' ')
    .toUpperCase();

  if (text.includes('COIL-JOB WORK') || (text.includes('JOB') && (text.includes('COIL') || text.includes('GSM')))) {
    return 'COIL-JOB WORK';
  }
  if (text.includes('GSM')) return 'COIL';
  for (const cat of PURCHASE_CATEGORIES) {
    if (text.includes(cat)) return cat;
  }
  if (text.includes('GALV') || text.includes('GI ') || text.includes('SHEET')) return 'COIL';
  if (text.includes('JOB')) return 'COIL-JOB WORK';
  if (text.includes('LABOUR') || text.includes('LABOR') || text.includes('WO-')) return 'LABOUR CHARGES';
  if (text.includes('FREIGHT') || text.includes('TRANS')) return 'TRANSPORT';
  return 'OTHER CONSUMABLE';
}

/**
 * Normalize unit string into one of Sqmt, Nos, Rmt, Kg, or Other.
 */
function normalizeUnit(u) {
  const s = String(u || '').trim().toLowerCase();
  if (s.includes('sq')) return 'Sqmt';
  if (s.includes('rmt') || s.includes('rm')) return 'Rmt';
  if (s.includes('no') || s === 'pcs' || s === 'pc' || s === 'ea') return 'Nos';
  if (s.includes('kg')) return 'Kg';
  return u ? String(u).trim() : 'Nos';
}

/**
 * Build the `Billing Data` worksheet matching the template's red/green header and formulas.
 */
function buildBillingDataSheet(billingList) {
  const headers = [
    'SI No', 'Month', 'Date', 'OTF no', 'Invoice No',
    'Customer', 'Customer Name', 'Project Name', 'Product',
    'Raw Material', 'Unit', 'Qty', 'Rate', 'Amount',
  ];
  const headerRow = headers.map((h, idx) =>
    valCell(h, {
      fill: idx < 2 ? 'FF0000' : '92D050',
      font: { bold: true, color: { rgb: idx < 2 ? 'FFFFFF' : '000000' }, sz: 10 },
      align: { horizontal: 'center', vertical: 'center', wrapText: true },
    })
  );

  const aoa = [headerRow];
  billingList.forEach((b, idx) => {
    const r = idx + 2;
    const qty = Number(b.qty) || 0;
    const rate = Number(b.price) || 0;
    const amt = Number(b.total) || qty * rate;
    const dateVal = String(b.date || '');
    const monthVal = String(b.month || '');
    const party = String(b.party_name || '');
    const bucket = classifyBillingBucket(b);

    aoa.push([
      fmlCell(`IF(C${r}="","",COUNTA($C$2:C${r}))`, idx + 1, { align: { horizontal: 'center' }, numFmt: NUM_FMT_INT }),
      fmlCell(`IF(C${r}="","",TEXT(C${r},"mmmm"))`, monthVal, { align: { horizontal: 'center' } }),
      valCell(dateVal, { align: { horizontal: 'center' } }),
      valCell(String(b.otf || ''), { align: { horizontal: 'center' } }),
      valCell(String(b.invoice_no || ''), { align: { horizontal: 'center' } }),
      valCell(bucket),
      valCell(party),
      valCell(String(b.site || '')),
      valCell(String(b.product || '')),
      valCell(String(b.raw_material || b.raw_item_name || '')),
      valCell(normalizeUnit(b.units), { align: { horizontal: 'center' } }),
      valCell(qty, { align: { horizontal: 'right' }, numFmt: NUM_FMT_INR }),
      valCell(rate, { align: { horizontal: 'right' }, numFmt: NUM_FMT_INR }),
      fmlCell(`L${r}*M${r}`, amt, { align: { horizontal: 'right' }, numFmt: NUM_FMT_INR }),
    ]);
  });

  const ws = XLSXStyle.utils.aoa_to_sheet(aoa);
  ws['!cols'] = [
    { wch: 7 }, { wch: 12 }, { wch: 12 }, { wch: 16 }, { wch: 16 },
    { wch: 16 }, { wch: 24 }, { wch: 24 }, { wch: 20 },
    { wch: 18 }, { wch: 9 }, { wch: 12 }, { wch: 12 }, { wch: 15 },
  ];
  ws['!rows'] = [{ hpt: 24 }];
  return ws;
}

/**
 * Build a monthly `B-{Mon}` breakdown worksheet (Customer x Unit: Qty, Rate, Amount).
 */
function buildMonthlyBillingBreakdownSheet(monthMeta, monthRows) {
  const units = ['Sqmt', 'Rmt', 'Nos', 'Kg'];
  const row1 = [
    valCell(`Customer (${monthMeta.full})`, { fill: 'D9E1F2', font: { bold: true, sz: 10 }, align: { horizontal: 'center', vertical: 'center' } }),
  ];
  const row2 = [
    valCell('Customer / Party', { fill: 'D9E1F2', font: { bold: true, sz: 10 }, align: { horizontal: 'left', vertical: 'center' } }),
  ];
  const merges = [{ s: { r: 0, c: 0 }, e: { r: 1, c: 0 } }];

  let colIdx = 1;
  units.forEach((u) => {
    row1.push(
      valCell(u, { fill: 'BDD7EE', font: { bold: true, sz: 10 }, align: { horizontal: 'center' } }),
      valCell('', { fill: 'BDD7EE' }),
      valCell('', { fill: 'BDD7EE' })
    );
    merges.push({ s: { r: 0, c: colIdx }, e: { r: 0, c: colIdx + 2 } });
    row2.push(
      valCell('Qty', { fill: 'EDEDED', font: { bold: true, sz: 9 }, align: { horizontal: 'center' } }),
      valCell('Rate', { fill: 'EDEDED', font: { bold: true, sz: 9 }, align: { horizontal: 'center' } }),
      valCell('Amount', { fill: 'EDEDED', font: { bold: true, sz: 9 }, align: { horizontal: 'center' } })
    );
    colIdx += 3;
  });

  row1.push(
    valCell('Total', { fill: 'FFF2CC', font: { bold: true, sz: 10 }, align: { horizontal: 'center' } }),
    valCell('', { fill: 'FFF2CC' }),
    valCell('', { fill: 'FFF2CC' })
  );
  merges.push({ s: { r: 0, c: colIdx }, e: { r: 0, c: colIdx + 2 } });
  row2.push(
    valCell('Total Qty', { fill: 'FFF2CC', font: { bold: true, sz: 9 }, align: { horizontal: 'center' } }),
    valCell('Total Rate', { fill: 'FFF2CC', font: { bold: true, sz: 9 }, align: { horizontal: 'center' } }),
    valCell('Total Amount', { fill: 'FFF2CC', font: { bold: true, sz: 9 }, align: { horizontal: 'center' } })
  );

  // Aggregate by customer name
  const byCustomer = new Map();
  monthRows.forEach((b) => {
    const cust = String(b.party_name || classifyBillingBucket(b) || 'Unknown').trim();
    if (!byCustomer.has(cust)) {
      byCustomer.set(cust, { Sqmt: { qty: 0, amt: 0 }, Rmt: { qty: 0, amt: 0 }, Nos: { qty: 0, amt: 0 }, Kg: { qty: 0, amt: 0 } });
    }
    const u = normalizeUnit(b.units);
    const bucket = byCustomer.get(cust)[u] || byCustomer.get(cust).Nos;
    const qty = Number(b.qty) || 0;
    const amt = Number(b.total) || qty * (Number(b.price) || 0);
    bucket.qty += qty;
    bucket.amt += amt;
  });

  const aoa = [row1, row2];
  const entries = Array.from(byCustomer.entries());
  if (entries.length === 0) {
    entries.push(['No Billing Entries', { Sqmt: { qty: 0, amt: 0 }, Rmt: { qty: 0, amt: 0 }, Nos: { qty: 0, amt: 0 }, Kg: { qty: 0, amt: 0 } }]);
  }

  entries.forEach(([cust, map], idx) => {
    const r = idx + 3;
    const dataRow = [valCell(cust, { font: { sz: 10 } })];
    const qtyRefs = [];
    const amtRefs = [];

    units.forEach((u, uIdx) => {
      const cBase = 1 + uIdx * 3;
      const qCol = colLetter(cBase);
      const aCol = colLetter(cBase + 2);
      const qVal = map[u].qty;
      const aVal = map[u].amt;
      const rateVal = qVal > 0 ? aVal / qVal : 0;
      qtyRefs.push(`${qCol}${r}`);
      amtRefs.push(`${aCol}${r}`);

      dataRow.push(
        valCell(qVal, { align: { horizontal: 'right' }, numFmt: NUM_FMT_INR }),
        fmlCell(`IFERROR(${aCol}${r}/${qCol}${r},0)`, rateVal, { align: { horizontal: 'right' }, numFmt: NUM_FMT_INR }),
        valCell(aVal, { align: { horizontal: 'right' }, numFmt: NUM_FMT_INR })
      );
    });

    const totQCol = colLetter(1 + units.length * 3);
    const totACol = colLetter(1 + units.length * 3 + 2);
    const totQ = units.reduce((s, u) => s + map[u].qty, 0);
    const totA = units.reduce((s, u) => s + map[u].amt, 0);

    dataRow.push(
      fmlCell(qtyRefs.join('+'), totQ, { align: { horizontal: 'right' }, numFmt: NUM_FMT_INR, font: { bold: true } }),
      fmlCell(`IFERROR(${totACol}${r}/${totQCol}${r},0)`, totQ > 0 ? totA / totQ : 0, { align: { horizontal: 'right' }, numFmt: NUM_FMT_INR }),
      fmlCell(amtRefs.join('+'), totA, { align: { horizontal: 'right' }, numFmt: NUM_FMT_INR, font: { bold: true } })
    );
    aoa.push(dataRow);
  });

  // Total Result row
  const startR = 3;
  const endR = 2 + entries.length;
  const totalRowIdx = endR + 1;
  const totRow = [valCell('Total Result', { fill: 'D9E1F2', font: { bold: true, sz: 10 }, border: MED_BORDER })];
  for (let c = 1; c < 1 + (units.length + 1) * 3; c++) {
    const col = colLetter(c);
    if ((c - 1) % 3 === 1) {
      const qCol = colLetter(c - 1);
      const aCol = colLetter(c + 1);
      totRow.push(fmlCell(`IFERROR(${aCol}${totalRowIdx}/${qCol}${totalRowIdx},0)`, 0, { fill: 'D9E1F2', font: { bold: true }, numFmt: NUM_FMT_INR, border: MED_BORDER }));
    } else {
      totRow.push(fmlCell(`SUM(${col}${startR}:${col}${endR})`, 0, { fill: 'D9E1F2', font: { bold: true }, numFmt: NUM_FMT_INR, border: MED_BORDER }));
    }
  }
  aoa.push(totRow);

  const ws = XLSXStyle.utils.aoa_to_sheet(aoa);
  ws['!merges'] = merges;
  ws['!cols'] = [{ wch: 26 }, ...Array(15).fill({ wch: 13 })];
  return ws;
}

/**
 * Build a monthly `O-{Mon}-{yy}` Overheads worksheet (`#44546A` header, yellow `#FFFF00` Total row).
 * Returns `{ ws, totalRow }` so `B-Summary` can reference `'O-{Mon}-{yy}'!E{totalRow}`.
 */
function buildMonthlyOverheadSheet(sheetName, monthMeta, calYear, monthMaintRows) {
  const headers = ['SI No', 'Month', 'Year', 'Particulars', 'Total'];
  const headerRow = headers.map((h) =>
    valCell(h, {
      fill: '44546A',
      font: { bold: true, color: { rgb: 'FFFFFF' }, sz: 10 },
      align: { horizontal: 'center', vertical: 'center' },
    })
  );

  const aoa = [headerRow];
  const rows = monthMaintRows.length > 0
    ? monthMaintRows
    : [{ title: 'No Overheads Recorded', amount: 0 }];

  let sum = 0;
  rows.forEach((m, idx) => {
    const amt = Number(m.amount) || 0;
    sum += amt;
    const desc = [m.category, m.title, m.payee].filter(Boolean).join(' - ') || 'Overhead';
    aoa.push([
      valCell(idx + 1, { align: { horizontal: 'center' }, numFmt: NUM_FMT_INT }),
      valCell(monthMeta.full, { align: { horizontal: 'center' } }),
      valCell(calYear, { align: { horizontal: 'center' }, numFmt: '0' }),
      valCell(desc),
      valCell(amt, { align: { horizontal: 'right' }, numFmt: NUM_FMT_INR }),
    ]);
  });

  const endDataRow = rows.length + 1;
  const totalRow = endDataRow + 1;
  aoa.push([
    valCell('', { fill: 'FFFF00', border: MED_BORDER }),
    valCell('', { fill: 'FFFF00', border: MED_BORDER }),
    valCell('', { fill: 'FFFF00', border: MED_BORDER }),
    valCell('Total', { fill: 'FFFF00', font: { bold: true, sz: 10 }, align: { horizontal: 'right' }, border: MED_BORDER }),
    fmlCell(`SUM(E2:E${endDataRow})`, sum, { fill: 'FFFF00', font: { bold: true, sz: 10 }, align: { horizontal: 'right' }, numFmt: NUM_FMT_INR, border: MED_BORDER }),
  ]);

  const ws = XLSXStyle.utils.aoa_to_sheet(aoa);
  ws['!cols'] = [{ wch: 8 }, { wch: 13 }, { wch: 9 }, { wch: 42 }, { wch: 16 }];
  ws['!rows'] = [{ hpt: 22 }];
  return { ws, totalRow, totalAmount: sum };
}

/**
 * Build the `Purchase` worksheet (20 categories x 12 FY months + Grand Total).
 * Returns `{ ws, grandTotalRow }`.
 */
function buildPurchaseSheet(fyStartYear, purchaseRecords) {
  const titleRow = [valCell(`Purchase Summary FY ${fyStartYear}-${String(fyStartYear + 1).slice(-2)}`, { fill: '002060', font: { bold: true, color: { rgb: 'FFFFFF' }, sz: 11 } })];
  const headerRow = [
    valCell('Row Labels', { fill: 'BDD7EE', font: { bold: true, sz: 10 }, align: { horizontal: 'left' } }),
    ...FY_MONTHS.map((fm) => valCell(fm.full, { fill: 'BDD7EE', font: { bold: true, sz: 10 }, align: { horizontal: 'center' } })),
    valCell('Grand Total', { fill: 'BDD7EE', font: { bold: true, sz: 10 }, align: { horizontal: 'center' } }),
  ];

  // Bucket amounts by [category][monthNum]
  const matrix = {};
  PURCHASE_CATEGORIES.forEach((cat) => {
    matrix[cat] = {};
    FY_MONTHS.forEach((fm) => { matrix[cat][fm.num] = 0; });
  });

  purchaseRecords.forEach((rec) => {
    const { monthNum } = parseDateParts(rec.date || rec.invoice_date, rec.month, rec.year);
    if (!monthNum) return;
    const cat = classifyPurchaseCategory(rec);
    const amt = Number(rec.total || rec.grand_total || rec.total_amount || rec.amount_paid || rec.amount || 0);
    if (matrix[cat] && matrix[cat][monthNum] !== undefined) {
      matrix[cat][monthNum] += amt;
    }
  });

  const aoa = [titleRow, headerRow];
  const firstDataRow = 3;
  PURCHASE_CATEGORIES.forEach((cat, idx) => {
    const r = firstDataRow + idx;
    const row = [valCell(cat, { font: { sz: 10 } })];
    let rowSum = 0;
    FY_MONTHS.forEach((fm) => {
      const val = matrix[cat][fm.num] || 0;
      rowSum += val;
      row.push(valCell(val, { align: { horizontal: 'right' }, numFmt: NUM_FMT_INR }));
    });
    row.push(fmlCell(`SUM(B${r}:M${r})`, rowSum, { align: { horizontal: 'right' }, numFmt: NUM_FMT_INR, font: { bold: true } }));
    aoa.push(row);
  });

  const lastDataRow = firstDataRow + PURCHASE_CATEGORIES.length - 1;
  const grandTotalRow = lastDataRow + 1;
  const gtRow = [valCell('Grand Total', { fill: 'BDD7EE', font: { bold: true, sz: 10 }, border: MED_BORDER })];
  for (let c = 1; c <= 13; c++) {
    const col = colLetter(c);
    gtRow.push(fmlCell(`SUM(${col}${firstDataRow}:${col}${lastDataRow})`, 0, { fill: 'BDD7EE', font: { bold: true, sz: 10 }, align: { horizontal: 'right' }, numFmt: NUM_FMT_INR, border: MED_BORDER }));
  }
  aoa.push(gtRow);

  const ws = XLSXStyle.utils.aoa_to_sheet(aoa);
  ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 13 } }];
  ws['!cols'] = [{ wch: 26 }, ...Array(13).fill({ wch: 14 })];
  return { ws, grandTotalRow };
}

/**
 * Build the `Manpower` worksheet with monthly SUISPL / ABSIPL summary + daily log.
 */
function buildManpowerSheet(fyLabel, attendanceList) {
  const titleRow = [valCell(`Camduct Floor Labour List ${fyLabel}`, { fill: '002060', font: { bold: true, color: { rgb: 'FFFFFF' }, sz: 11 } })];
  const headerRow = [
    valCell('Month', { fill: 'D9E1F2', font: { bold: true, sz: 10 }, align: { horizontal: 'center' } }),
    valCell('Sum of SUISPL Manpower', { fill: 'D9E1F2', font: { bold: true, sz: 10 }, align: { horizontal: 'center' } }),
    valCell('Sum of ABSIPL Manpower', { fill: 'D9E1F2', font: { bold: true, sz: 10 }, align: { horizontal: 'center' } }),
    valCell('Total', { fill: 'FFE699', font: { bold: true, sz: 10 }, align: { horizontal: 'center' } }),
    valCell(''),
    valCell('OT Manpower', { fill: 'D9E1F2', font: { bold: true, sz: 10 }, align: { horizontal: 'center' } }),
    valCell('OT Hours', { fill: 'D9E1F2', font: { bold: true, sz: 10 }, align: { horizontal: 'center' } }),
    valCell('Amount', { fill: 'D9E1F2', font: { bold: true, sz: 10 }, align: { horizontal: 'center' } }),
  ];

  // Aggregate attendance by monthNum and date
  const byMonth = {};
  FY_MONTHS.forEach((fm) => { byMonth[fm.num] = { suispl: 0, absipl: 0, otCount: 0, otHours: 0 }; });
  const byDate = new Map();

  attendanceList.forEach((a) => {
    const status = String(a.status || '').toLowerCase();
    if (status === 'absent' || status === 'a') return;
    const cat = String(a.category || '').toUpperCase();
    if (cat !== 'SUISPL' && cat !== 'ABSIPL') return;
    const { monthNum } = parseDateParts(a.date);
    if (!monthNum || !byMonth[monthNum]) return;

    if (cat === 'SUISPL') byMonth[monthNum].suispl += 1;
    if (cat === 'ABSIPL') byMonth[monthNum].absipl += 1;

    const otStr = String(a.ot || '').trim();
    const otHrs = parseFloat(otStr.replace(':', '.')) || 0;
    if (otHrs > 0) {
      byMonth[monthNum].otCount += 1;
      byMonth[monthNum].otHours += otHrs;
    }

    const dKey = String(a.date || '');
    if (dKey) {
      if (!byDate.has(dKey)) byDate.set(dKey, { monthNum, suispl: 0, absipl: 0 });
      if (cat === 'SUISPL') byDate.get(dKey).suispl += 1;
      if (cat === 'ABSIPL') byDate.get(dKey).absipl += 1;
    }
  });

  const aoa = [titleRow, headerRow];
  FY_MONTHS.forEach((fm, idx) => {
    const r = idx + 3;
    const m = byMonth[fm.num];
    aoa.push([
      valCell(fm.full, { align: { horizontal: 'left' } }),
      valCell(m.suispl, { align: { horizontal: 'right' }, numFmt: NUM_FMT_INT }),
      valCell(m.absipl, { align: { horizontal: 'right' }, numFmt: NUM_FMT_INT }),
      fmlCell(`SUM(B${r}:C${r})`, m.suispl + m.absipl, { fill: 'FFF2CC', align: { horizontal: 'right' }, numFmt: NUM_FMT_INT, font: { bold: true } }),
      valCell(''),
      valCell(m.otCount, { align: { horizontal: 'right' }, numFmt: NUM_FMT_INT }),
      valCell(m.otHours, { align: { horizontal: 'right' }, numFmt: NUM_FMT_INR }),
      valCell(0, { align: { horizontal: 'right' }, numFmt: NUM_FMT_INR }),
    ]);
  });

  aoa.push([
    valCell('Total Result', { fill: 'D9E1F2', font: { bold: true }, border: MED_BORDER }),
    fmlCell('SUM(B3:B14)', 0, { fill: 'D9E1F2', font: { bold: true }, align: { horizontal: 'right' }, numFmt: NUM_FMT_INT, border: MED_BORDER }),
    fmlCell('SUM(C3:C14)', 0, { fill: 'D9E1F2', font: { bold: true }, align: { horizontal: 'right' }, numFmt: NUM_FMT_INT, border: MED_BORDER }),
    fmlCell('SUM(D3:D14)', 0, { fill: 'FFE699', font: { bold: true }, align: { horizontal: 'right' }, numFmt: NUM_FMT_INT, border: MED_BORDER }),
    valCell(''),
    fmlCell('SUM(F3:F14)', 0, { fill: 'D9E1F2', font: { bold: true }, align: { horizontal: 'right' }, numFmt: NUM_FMT_INT, border: MED_BORDER }),
    fmlCell('SUM(G3:G14)', 0, { fill: 'D9E1F2', font: { bold: true }, align: { horizontal: 'right' }, numFmt: NUM_FMT_INR, border: MED_BORDER }),
    fmlCell('SUM(H3:H14)', 0, { fill: 'D9E1F2', font: { bold: true }, align: { horizontal: 'right' }, numFmt: NUM_FMT_INR, border: MED_BORDER }),
  ]);

  // Blank separator rows + Daily Attendance Log at row 19
  aoa.push([], [], []);
  aoa.push([
    valCell('Month', { fill: '44546A', font: { bold: true, color: { rgb: 'FFFFFF' } } }),
    valCell('Date', { fill: '44546A', font: { bold: true, color: { rgb: 'FFFFFF' } } }),
    valCell('SUISPL Manpower', { fill: '44546A', font: { bold: true, color: { rgb: 'FFFFFF' } } }),
    valCell('ABSIPL Manpower', { fill: '44546A', font: { bold: true, color: { rgb: 'FFFFFF' } } }),
    valCell('Total', { fill: '44546A', font: { bold: true, color: { rgb: 'FFFFFF' } } }),
  ]);

  const sortedDates = Array.from(byDate.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  sortedDates.forEach(([dateStr, d], idx) => {
    const r = 20 + idx;
    const fm = FY_MONTHS.find((x) => x.num === d.monthNum);
    aoa.push([
      valCell(fm ? fm.full : ''),
      valCell(dateStr, { align: { horizontal: 'center' } }),
      valCell(d.suispl, { align: { horizontal: 'right' }, numFmt: NUM_FMT_INT }),
      valCell(d.absipl, { align: { horizontal: 'right' }, numFmt: NUM_FMT_INT }),
      fmlCell(`SUM(C${r}:D${r})`, d.suispl + d.absipl, { align: { horizontal: 'right' }, numFmt: NUM_FMT_INT, font: { bold: true } }),
    ]);
  });

  const ws = XLSXStyle.utils.aoa_to_sheet(aoa);
  ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 7 } }];
  ws['!cols'] = [{ wch: 16 }, { wch: 24 }, { wch: 24 }, { wch: 14 }, { wch: 4 }, { wch: 14 }, { wch: 12 }, { wch: 14 }];
  return ws;
}

/**
 * Build the `B-Summary` executive sheet referencing `Billing Data`, `Purchase`, `Manpower`, and `O-*`.
 */
function buildBSummarySheet({ fyStartYear, fyLabel, purchaseTotalRow, overheadMeta, billingStats, commercialList }) {
  const yy1 = String(fyStartYear).slice(-2);
  const yy2 = String(fyStartYear + 1).slice(-2);
  const titleRow = [
    valCell(`CD - Turnover Data - ${fyLabel}`, {
      fill: '002060',
      font: { bold: true, color: { rgb: 'FFFFFF' }, sz: 13 },
      align: { horizontal: 'center', vertical: 'center' },
    }),
  ];

  const row2Headers = [
    'SI No', 'Month',
    'Total Billed', '', '', '', '', '', '', '',
    'Total Billed', 'Total Purchase', 'selling and distribution overhead',
    'Total Overheads', 'Total Purchase + Overheads', 'Margin', 'Margin %',
    'Sqmt/Month', 'No/Month', 'Rmt/Month', 'Sqmt/Day', 'No/Day', 'Rmt/Day',
    'Floor Labour per Month', 'Floor Labour per Day', 'Sqm/labour',
  ];
  const row3Headers = [
    '', '',
    'KNND', 'Camair', 'Pressure Test', 'Other Party', 'Stock Transfer', 'Scrap', 'Freight', 'Others',
    '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '',
  ];

  const colColor = (c) => {
    if (c === 10 || c === 14) return 'FFFF00';
    if (c >= 20 && c <= 22) return 'F8CBAD';
    if (c === 23 || c === 24) return 'FFE699';
    if (c === 25) return 'DAE3F3';
    return 'D9E1F2';
  };

  const aoa = [
    titleRow,
    row2Headers.map((h, c) => valCell(h, { fill: colColor(c), font: { bold: true, sz: 10 }, align: { horizontal: 'center', vertical: 'center', wrapText: true } })),
    row3Headers.map((h, c) => valCell(h, { fill: colColor(c), font: { bold: true, sz: 9 }, align: { horizontal: 'center', vertical: 'center', wrapText: true } })),
  ];

  // Track freight/transport from commercial sheet by monthNum
  const transportByMonth = {};
  FY_MONTHS.forEach((fm) => { transportByMonth[fm.num] = 0; });
  commercialList.forEach((c) => {
    const { monthNum } = parseDateParts(c.entry_date, c.month, c.year);
    if (monthNum && transportByMonth[monthNum] !== undefined) {
      transportByMonth[monthNum] += Number(c.transport_exp || 0);
    }
  });

  FY_MONTHS.forEach((fm, idx) => {
    const r = idx + 4;
    const yy = fm.num >= 4 ? yy1 : yy2;
    const monthLabel = `${fm.short}-${yy}`;
    const stripe = idx % 2 === 0 ? 'D6DCE5' : 'DEEBF7';
    const purchaseCol = colLetter(idx + 1); // B..M on Purchase sheet
    const oInfo = overheadMeta[fm.num];
    const mStats = billingStats[fm.num] || { Sqmt: 0, Nos: 0, Rmt: 0 };
    const manpowerRow = idx + 3; // Rows 3..14 on Manpower sheet

    const row = [
      valCell(idx + 1, { fill: stripe, align: { horizontal: 'center' }, numFmt: NUM_FMT_INT }),
      valCell(monthLabel, { fill: stripe, font: { bold: true }, align: { horizontal: 'center' } }),
    ];

    // C..J use SUMIFS against 'Billing Data' so Excel evaluates without a PivotCache
    const buckets = ['KNND', 'Camair', 'Pressure Test', 'Other Party', 'Stock Transfer', 'Scrap', 'Freight', 'Others'];
    buckets.forEach((bName) => {
      row.push(
        fmlCell(
          `SUMIFS('Billing Data'!$N:$N,'Billing Data'!$B:$B,"${fm.full}",'Billing Data'!$F:$F,"${bName}")`,
          0,
          { fill: stripe, align: { horizontal: 'right' }, numFmt: NUM_FMT_INR }
        )
      );
    });

    row.push(
      fmlCell(`SUM(C${r}:J${r})`, 0, { fill: 'FFFF00', font: { bold: true }, align: { horizontal: 'right' }, numFmt: NUM_FMT_INR }),
      fmlCell(`Purchase!${purchaseCol}${purchaseTotalRow}`, 0, { fill: stripe, align: { horizontal: 'right' }, numFmt: NUM_FMT_INR }),
      valCell(transportByMonth[fm.num] || 0, { fill: stripe, align: { horizontal: 'right' }, numFmt: NUM_FMT_INR }),
      fmlCell(`'${oInfo.sheetName}'!E${oInfo.totalRow}`, oInfo.totalAmount, { fill: stripe, align: { horizontal: 'right' }, numFmt: NUM_FMT_INR }),
      fmlCell(`SUM(L${r}:N${r})`, 0, { fill: 'FFFF00', font: { bold: true }, align: { horizontal: 'right' }, numFmt: NUM_FMT_INR }),
      fmlCell(`K${r}-O${r}`, 0, { fill: stripe, font: { bold: true }, align: { horizontal: 'right' }, numFmt: NUM_FMT_INR }),
      fmlCell(`IFERROR(P${r}/K${r},0)`, 0, { fill: stripe, align: { horizontal: 'right' }, numFmt: NUM_FMT_PCT }),
      fmlCell(`SUMIFS('Billing Data'!$L:$L,'Billing Data'!$B:$B,"${fm.full}",'Billing Data'!$K:$K,"Sqmt")`, mStats.Sqmt, { fill: stripe, align: { horizontal: 'right' }, numFmt: NUM_FMT_INR }),
      fmlCell(`SUMIFS('Billing Data'!$L:$L,'Billing Data'!$B:$B,"${fm.full}",'Billing Data'!$K:$K,"Nos")`, mStats.Nos, { fill: stripe, align: { horizontal: 'right' }, numFmt: NUM_FMT_INR }),
      fmlCell(`SUMIFS('Billing Data'!$L:$L,'Billing Data'!$B:$B,"${fm.full}",'Billing Data'!$K:$K,"Rmt")`, mStats.Rmt, { fill: stripe, align: { horizontal: 'right' }, numFmt: NUM_FMT_INR }),
      fmlCell(`R${r}/25`, 0, { fill: 'F8CBAD', align: { horizontal: 'right' }, numFmt: NUM_FMT_INR }),
      fmlCell(`S${r}/25`, 0, { fill: 'F8CBAD', align: { horizontal: 'right' }, numFmt: NUM_FMT_INR }),
      fmlCell(`T${r}/25`, 0, { fill: 'F8CBAD', align: { horizontal: 'right' }, numFmt: NUM_FMT_INR }),
      fmlCell(`Manpower!D${manpowerRow}`, 0, { fill: 'FFE699', align: { horizontal: 'right' }, numFmt: NUM_FMT_INT }),
      fmlCell(`(X${r}/25)-5`, 0, { fill: 'FFE699', align: { horizontal: 'right' }, numFmt: NUM_FMT_INR }),
      fmlCell(`IFERROR(U${r}/Y${r},0)`, 0, { fill: 'DAE3F3', align: { horizontal: 'right' }, numFmt: NUM_FMT_INR })
    );
    aoa.push(row);
  });

  // Row 16: Yearly Total
  const totalRow = [
    valCell('', { fill: 'C5E0B4', border: MED_BORDER }),
    valCell('Yearly Total', { fill: 'C5E0B4', font: { bold: true }, border: MED_BORDER }),
  ];
  for (let c = 2; c <= 25; c++) {
    const col = colLetter(c);
    if (c === 16) {
      totalRow.push(fmlCell('IFERROR(P16/K16,0)', 0, { fill: 'C5E0B4', font: { bold: true }, align: { horizontal: 'right' }, numFmt: NUM_FMT_PCT, border: MED_BORDER }));
    } else {
      totalRow.push(fmlCell(`SUM(${col}4:${col}15)`, 0, { fill: 'C5E0B4', font: { bold: true }, align: { horizontal: 'right' }, numFmt: c >= 23 && c <= 24 ? NUM_FMT_INR : NUM_FMT_INR, border: MED_BORDER }));
    }
  }
  aoa.push(totalRow);

  // Row 17: Average
  const avgRow = [
    valCell('', { fill: 'F8CBAD', border: MED_BORDER }),
    valCell('Average', { fill: 'F8CBAD', font: { bold: true }, border: MED_BORDER }),
  ];
  for (let c = 2; c <= 25; c++) {
    const col = colLetter(c);
    const fill = c === 20 ? 'FFFF00' : 'F8CBAD';
    if (c === 16) {
      avgRow.push(fmlCell('IFERROR(P17/K17,0)', 0, { fill, font: { bold: true }, align: { horizontal: 'right' }, numFmt: NUM_FMT_PCT, border: MED_BORDER }));
    } else {
      avgRow.push(fmlCell(`AVERAGE(${col}4:${col}15)`, 0, { fill, font: { bold: true }, align: { horizontal: 'right' }, numFmt: NUM_FMT_INR, border: MED_BORDER }));
    }
  }
  aoa.push(avgRow);

  // Rows 18-19: Overhead % summary
  aoa.push([
    valCell(''),
    valCell('Total', { font: { bold: true } }),
    fmlCell('K16', 0, { font: { bold: true }, numFmt: NUM_FMT_INR }),
    ...Array(8).fill(valCell('')),
    fmlCell('N16+M16', 0, { font: { bold: true }, numFmt: NUM_FMT_INR }),
  ]);
  aoa.push([
    valCell(''),
    valCell('In %', { font: { bold: true } }),
    fmlCell('IFERROR(L18/C18,0)', 0, { font: { bold: true }, numFmt: NUM_FMT_PCT }),
  ]);
  aoa.push([]);

  // Rows 21-24: Actual Billing & Overheads % FY
  aoa.push([
    valCell(''), valCell(''),
    valCell('Total Billed', { fill: 'D9E1F2', font: { bold: true } }),
    valCell('Cam Air', { fill: 'D9E1F2', font: { bold: true } }),
    valCell('Stock Transfer', { fill: 'D9E1F2', font: { bold: true } }),
    valCell('Pressure Test', { fill: 'D9E1F2', font: { bold: true } }),
    valCell('Others', { fill: 'D9E1F2', font: { bold: true } }),
    valCell('Total Overheads', { fill: 'D9E1F2', font: { bold: true } }),
  ]);
  aoa.push([
    valCell(''), valCell(''),
    fmlCell('K16', 0, { numFmt: NUM_FMT_INR }),
    fmlCell('D16', 0, { numFmt: NUM_FMT_INR }),
    fmlCell('G16', 0, { numFmt: NUM_FMT_INR }),
    fmlCell('E16', 0, { numFmt: NUM_FMT_INR }),
    fmlCell('J16', 0, { numFmt: NUM_FMT_INR }),
    fmlCell('N16+M16', 0, { numFmt: NUM_FMT_INR }),
  ]);
  aoa.push([
    valCell(''), valCell(''),
    fmlCell('C22-D22-E22-F22-G22', 0, { fill: 'FFF2CC', font: { bold: true }, numFmt: NUM_FMT_INR }),
    valCell('Total Actual Billing', { font: { bold: true } }),
  ]);
  aoa.push([
    valCell(''), valCell(''),
    fmlCell('IFERROR(H22/C23,0)', 0, { fill: 'E2EFDA', font: { bold: true }, numFmt: NUM_FMT_PCT }),
    valCell('In % FY', { font: { bold: true } }),
  ]);
  aoa.push([], [], []);

  // Rows 28-30: Company Target vs Achieved
  aoa.push([
    valCell(''),
    valCell('Company', { fill: '002060', font: { bold: true, color: { rgb: 'FFFFFF' } } }),
    valCell('Target', { fill: '002060', font: { bold: true, color: { rgb: 'FFFFFF' } } }),
    valCell('Achieved in %', { fill: '002060', font: { bold: true, color: { rgb: 'FFFFFF' } } }),
  ]);
  aoa.push([
    valCell(''),
    valCell('Knnd', { font: { bold: true } }),
    valCell(130000000, { align: { horizontal: 'right' }, numFmt: NUM_FMT_INR }),
    fmlCell('C16/C29', 0, { align: { horizontal: 'right' }, numFmt: NUM_FMT_PCT, font: { bold: true } }),
  ]);
  aoa.push([
    valCell(''),
    valCell('Other Party', { font: { bold: true } }),
    valCell(20000000, { align: { horizontal: 'right' }, numFmt: NUM_FMT_INR }),
    fmlCell('F16/C30', 0, { align: { horizontal: 'right' }, numFmt: NUM_FMT_PCT, font: { bold: true } }),
  ]);

  const ws = XLSXStyle.utils.aoa_to_sheet(aoa);
  const merges = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 25 } },
    { s: { r: 1, c: 0 }, e: { r: 2, c: 0 } },
    { s: { r: 1, c: 1 }, e: { r: 2, c: 1 } },
    { s: { r: 1, c: 2 }, e: { r: 1, c: 9 } },
  ];
  for (let c = 10; c <= 25; c++) {
    merges.push({ s: { r: 1, c }, e: { r: 2, c } });
  }
  ws['!merges'] = merges;
  ws['!cols'] = [
    { wch: 7 }, { wch: 14 },
    ...Array(8).fill({ wch: 14 }),
    { wch: 16 }, { wch: 15 }, { wch: 18 }, { wch: 15 }, { wch: 18 }, { wch: 15 }, { wch: 11 },
    { wch: 13 }, { wch: 11 }, { wch: 12 }, { wch: 11 }, { wch: 10 }, { wch: 11 },
    { wch: 15 }, { wch: 14 }, { wch: 12 },
  ];
  ws['!rows'] = [{ hpt: 28 }, { hpt: 24 }, { hpt: 22 }];
  return ws;
}

/**
 * Generate the complete 28-sheet Turnover Data workbook matching the company template.
 */
function generateTurnoverWorkbook({
  billingList = [],
  commercialList = [],
  poList = [],
  woList = [],
  paidList = [],
  maintenanceList = [],
  attendanceList = [],
  year = 'all',
} = {}) {
  const fyStartYear = resolveFyStartYear(year, billingList, commercialList, maintenanceList);
  const yy1 = String(fyStartYear).slice(-2);
  const yy2 = String(fyStartYear + 1).slice(-2);
  const fyLabel = `${fyStartYear}-${yy2}`;

  // Group billing rows by monthNum and compute unit totals
  const billingByMonth = {};
  const billingStats = {};
  FY_MONTHS.forEach((fm) => {
    billingByMonth[fm.num] = [];
    billingStats[fm.num] = { Sqmt: 0, Nos: 0, Rmt: 0 };
  });
  billingList.forEach((b) => {
    const { monthNum } = parseDateParts(b.date, b.month, b.year);
    if (monthNum && billingByMonth[monthNum]) {
      billingByMonth[monthNum].push(b);
      const u = normalizeUnit(b.units);
      if (billingStats[monthNum][u] !== undefined) {
        billingStats[monthNum][u] += Number(b.qty) || 0;
      }
    }
  });

  // Group maintenance overheads by monthNum
  const maintByMonth = {};
  FY_MONTHS.forEach((fm) => { maintByMonth[fm.num] = []; });
  maintenanceList.forEach((m) => {
    const { monthNum } = parseDateParts(m.date, m.month, m.year);
    if (monthNum && maintByMonth[monthNum]) {
      maintByMonth[monthNum].push(m);
    }
  });

  const poByNo = new Map();
  const activePOs = poList.filter((r) => String(r.moderation_status || '').toLowerCase() !== 'rejected');
  activePOs.forEach((p) => {
    if (p.po_no) poByNo.set(String(p.po_no).trim(), p);
  });
  const activeWOs = woList.filter((r) => String(r.moderation_status || '').toLowerCase() !== 'rejected');
  const standalonePaid = paidList
    .filter((p) => !p.po_no || !poByNo.has(String(p.po_no).trim()))
    .map((p) => {
      const linkedPo = p.po_no ? poByNo.get(String(p.po_no).trim()) : null;
      return linkedPo ? { ...p, raw_material: linkedPo.raw_material, item_description: linkedPo.item_description } : p;
    });

  const purchaseRecords = [...activePOs, ...activeWOs, ...standalonePaid];
  const { ws: purchaseWs, grandTotalRow: purchaseTotalRow } = buildPurchaseSheet(fyStartYear, purchaseRecords);
  const manpowerWs = buildManpowerSheet(fyLabel, attendanceList);
  const billingDataWs = buildBillingDataSheet(billingList);

  const bMonthlySheets = {};
  FY_MONTHS.forEach((fm) => {
    bMonthlySheets[fm.bSheet] = buildMonthlyBillingBreakdownSheet(fm, billingByMonth[fm.num]);
  });

  const oMonthlySheets = {};
  const overheadMeta = {};
  FY_MONTHS.forEach((fm) => {
    const calYear = fm.num >= 4 ? fyStartYear : fyStartYear + 1;
    const yy = fm.num >= 4 ? yy1 : yy2;
    const sheetName = `O-${fm.oShort}-${yy}`;
    const built = buildMonthlyOverheadSheet(sheetName, fm, calYear, maintByMonth[fm.num]);
    oMonthlySheets[sheetName] = built.ws;
    overheadMeta[fm.num] = { sheetName, totalRow: built.totalRow, totalAmount: built.totalAmount };
  });

  const bSummaryWs = buildBSummarySheet({
    fyStartYear,
    fyLabel,
    purchaseTotalRow,
    overheadMeta,
    billingStats,
    commercialList,
  });

  const wb = XLSXStyle.utils.book_new();
  XLSXStyle.utils.book_append_sheet(wb, bSummaryWs, 'B-Summary');
  XLSXStyle.utils.book_append_sheet(wb, purchaseWs, 'Purchase');
  XLSXStyle.utils.book_append_sheet(wb, manpowerWs, 'Manpower');
  FY_MONTHS.forEach((fm) => {
    XLSXStyle.utils.book_append_sheet(wb, bMonthlySheets[fm.bSheet], fm.bSheet);
  });
  XLSXStyle.utils.book_append_sheet(wb, billingDataWs, 'Billing Data');
  FY_MONTHS.forEach((fm) => {
    const yy = fm.num >= 4 ? yy1 : yy2;
    const sheetName = `O-${fm.oShort}-${yy}`;
    XLSXStyle.utils.book_append_sheet(wb, oMonthlySheets[sheetName], sheetName);
  });

  return wb;
}

/**
 * Serialize the Turnover Data workbook to an xlsx Buffer.
 */
function writeTurnoverWorkbookBuffer(wb) {
  return XLSXStyle.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

module.exports = {
  generateTurnoverWorkbook,
  writeTurnoverWorkbookBuffer,
};
