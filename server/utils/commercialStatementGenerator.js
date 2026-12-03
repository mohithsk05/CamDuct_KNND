const path = require('path');
const fs = require('fs');
const XLSX = require('xlsx-js-style');
const db = require('../db');

let cachedCommercialBase = null;
let lastRefMtime = 0;

function formatSheetDate(val) {
  if (!val) return '';
  if (typeof val === 'number') {
    return XLSX.SSF.format('yyyy-mm-dd', val);
  }
  const str = String(val).trim();
  const m = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return str.substring(0, 10);
  return str;
}

function loadBaselineCommercialRecords() {
  let refPath = path.resolve(__dirname, '..', 'data', 'Commercial_Data_Sheet_Reference.xlsx');
  if (!fs.existsSync(refPath)) {
    refPath = path.resolve(__dirname, '..', '..', 'Documents', 'Accounts', 'Billing_data.xlsx');
  }
  if (!fs.existsSync(refPath)) {
    refPath = path.resolve(__dirname, '..', 'uploads', '1794544542998_Commercial_Data_Sheet.xlsx');
  }
  if (!fs.existsSync(refPath)) return [];

  try {
    const stats = fs.statSync(refPath);
    if (cachedCommercialBase && stats.mtimeMs === lastRefMtime) {
      return cachedCommercialBase;
    }

    const refWb = XLSX.readFile(refPath);
    const sheet = refWb.Sheets['Commercial'];
    if (!sheet) return [];

    const rawRefCRows = XLSX.utils.sheet_to_json(sheet, { header: 1 });
    const list = [];
    for (let i = 2; i < rawRefCRows.length; i++) {
      const r = rawRefCRows[i];
      if (!r || r.length === 0 || !r[0]) continue;
      const inv = String(r[10] || '').trim();
      const otf = String(r[9] || '').trim();
      if (!inv && !otf && !r[5] && !r[8]) continue;
      const key = (inv && otf) ? `${inv}_${otf}`.toLowerCase() : `po_${String(r[3] || '')}_${String(r[8] || '')}_${String(r[5] || '')}`.toLowerCase();

      let site = 'Bangalore';
      const pLow = String(r[8] || '').toLowerCase();
      if (pLow.includes('bangalore') || pLow.includes('bengaluru')) site = 'Bangalore';
      else if (pLow.includes('chennai')) site = 'Chennai';
      else if (pLow.includes('madurai')) site = 'Madurai';
      else if (pLow.includes('manipal')) site = 'Manipal';
      else if (pLow.includes('mangalore')) site = 'Mangalore';
      else if (pLow.includes('mysore') || pLow.includes('mysuru')) site = 'Mysore';
      else if (pLow.includes('hyderabad')) site = 'Hyderabad';
      else if (pLow.includes('coimbatore')) site = 'Coimbatore';
      else if (r[6] === 'KA') site = 'Bangalore';
      else if (r[6]) site = String(r[6]);

      const itemDate = formatSheetDate(r[2]);
      const poDate = formatSheetDate(r[4]);
      const subDate = formatSheetDate(r[24]);

      list.push({
        id: `comm_${r[0]}`,
        key,
        si_no: r[0],
        month: r[1] || '',
        year: r[2] ? (typeof r[2] === 'number' ? XLSX.SSF.format('yyyy', r[2]) : String(r[2]).slice(0, 4)) : '2026',
        date: itemDate,
        entry_date: itemDate,
        customer_po_no: String(r[3] || ''),
        customer_po_date: poDate,
        customer_name: r[5] || '',
        zone: r[6] || '',
        group: r[7] || '',
        category: r[7] || 'Ducting',
        project_name: r[8] || '',
        site,
        otf_no: otf,
        invoice_no: inv,
        basic_amount: parseFloat(r[11]) || 0,
        cgst: parseFloat(r[12]) || 0,
        sgst: parseFloat(r[13]) || 0,
        igst: parseFloat(r[14]) || 0,
        total: parseFloat(r[15]) || 0,
        with_gst: parseFloat(r[15]) || 0,
        round_off: parseFloat(r[16]) || 0,
        grand_total: parseFloat(r[17]) || 0,
        transport_bill: parseFloat(r[18]) || 0,
        transport_exp: parseFloat(r[19]) || 0,
        transport_margin: parseFloat(r[20]) || 0,
        margin_pct: r[21] || '',
        transporter_name: r[22] || '',
        lr_no: r[23] || '',
        submitted_date: subDate,
        contact_details: r[25] || '',
        payment_terms: 'Against Invoice',
        branch: 'maalur'
      });
    }

    cachedCommercialBase = list;
    lastRefMtime = stats.mtimeMs;
    return cachedCommercialBase;
  } catch (err) {
    console.warn('Error reading reference Commercial Data Sheet:', err.message);
    return [];
  }
}

/**
 * Converts date input to an Excel serial number or string
 */
function toExcelDate(dateInput) {
  if (!dateInput) return null;
  if (typeof dateInput === 'number') return dateInput;
  const str = String(dateInput).trim();
  const m = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  let year, month, day;
  if (m) {
    year = parseInt(m[1], 10);
    month = parseInt(m[2], 10) - 1;
    day = parseInt(m[3], 10);
  } else {
    const m2 = str.match(/^(\d{1,2})[\.\/](\d{1,2})[\.\/](\d{2,4})/);
    if (m2) {
      day = parseInt(m2[1], 10);
      month = parseInt(m2[2], 10) - 1;
      year = parseInt(m2[3], 10);
      if (year < 100) year += 2000;
    } else {
      const d = new Date(dateInput);
      if (isNaN(d.getTime())) return null;
      year = d.getFullYear();
      month = d.getMonth();
      day = d.getDate();
    }
  }
  const utcDate = Date.UTC(year, month, day);
  const epoch = Date.UTC(1899, 11, 30);
  return Math.round((utcDate - epoch) / (24 * 60 * 60 * 1000));
}

/**
 * Generates the Commercial Data Sheet Excel workbook in the exact 23-column
 * template format with all currently available commercial entries below the header.
 */
function generateCommercialStatementWorkbook(options = {}) {
  const { branch, month, year, from_date, to_date } = options;

  const commHeaders = [
    'Sl.no', 'Month', 'Date', 'Cust PO No', 'PO Date', 'Customer name',
    'Zone', 'Group', 'Project name', 'OTF', 'Invoice', 'Basic',
    'Trans. Billed', 'Trans. Exp', 'Trans Margin', 'Total', 'Round off',
    'CGST 9%', 'SGST 9%', 'Grand Total', 'Transporter', 'LR NO', 'Submitted date'
  ];

  const baseline = loadBaselineCommercialRecords();
  const deletedSet = new Set((db.data && Array.isArray(db.data.commercial_deleted_ids)) ? db.data.commercial_deleted_ids : []);
  const manualList = (db.data && Array.isArray(db.data.commercial_data_sheet)) ? db.data.commercial_data_sheet : [];

  const manualMap = new Map();
  const newManuals = [];
  manualList.forEach(m => {
    const inv = String(m.invoice_no || '').trim();
    const otf = String(m.otf_no || '').trim();
    const key = (inv && otf)
      ? `${inv}_${otf}`.toLowerCase()
      : (m.key || `po_${String(m.customer_po_no || '').trim()}_${String(m.project_name || '').trim()}_${String(m.site || '').trim()}`.toLowerCase());

    if (m.id && baseline.some(b => b.id === m.id)) {
      manualMap.set(m.id, m);
    } else if (key && key !== 'po__' && baseline.some(b => b.key === key)) {
      manualMap.set(key, m);
    } else {
      newManuals.push(m);
    }
  });

  let merged = [];
  newManuals.forEach(m => {
    if (!deletedSet.has(m.id)) {
      merged.push(m);
    }
  });

  baseline.forEach(b => {
    if (deletedSet.has(b.id)) return;
    if (manualMap.has(b.id)) {
      merged.push({ ...b, ...manualMap.get(b.id) });
    } else if (manualMap.has(b.key)) {
      merged.push({ ...b, ...manualMap.get(b.key) });
    } else {
      merged.push(b);
    }
  });

  // Apply branch filter
  if (branch && branch !== 'all') {
    const bLower = String(branch).toLowerCase().trim();
    merged = merged.filter(item => {
      const itemBranch = (item.branch || '').toLowerCase().trim();
      if (itemBranch) return itemBranch === bLower;
      const z = String(item.zone || '').toLowerCase();
      if (bLower === 'maalur' || bLower === 'bangalore') return z.includes('ka') || z.includes('tn') || z.includes('kl') || z.includes('ap') || !z;
      if (bLower === 'haryana' || bLower === 'delhi') return z.includes('hr') || z.includes('dl') || z.includes('up');
      return true;
    });
  }

  // Apply date / month / year filters
  if (from_date || to_date) {
    const fromD = from_date ? new Date(from_date) : null;
    const toD = to_date ? new Date(to_date) : null;
    merged = merged.filter(item => {
      const dStr = formatSheetDate(item.date || item.entry_date);
      if (!dStr) return false;
      const d = new Date(dStr);
      if (isNaN(d.getTime())) return false;
      if (fromD && d < fromD) return false;
      if (toD && d > toD) return false;
      return true;
    });
  } else {
    if (month && month !== 'all') {
      const mLower = String(month).toLowerCase().trim();
      merged = merged.filter(item => (item.month || '').toLowerCase().trim() === mLower);
    }
    if (year && year !== 'all') {
      const yStrFilter = String(year).trim();
      merged = merged.filter(item => {
        const yStr = String(item.year || item.entry_date || item.date || '');
        if (yStr.includes(yStrFilter)) return true;
        if (yStrFilter === '2026' && (yStr.includes('2025') || yStr.includes('2026') || yStr.includes('25-26'))) return true;
        return false;
      });
    }
  }

  const rows = [commHeaders];

  merged.forEach((c, idx) => {
    const basic = parseFloat(c.basic_amount) || 0;
    const transBilled = parseFloat(c.transport_bill) || 0;
    const transExp = c.transport_exp !== undefined ? (parseFloat(c.transport_exp) || 0) : 0;
    const transMargin = c.transport_margin !== undefined ? (parseFloat(c.transport_margin) || 0) : (transBilled - transExp);
    const total = parseFloat(c.total) || (basic + transBilled);
    const cgst = c.cgst !== undefined ? (parseFloat(c.cgst) || 0) : Math.round((total * 0.09) * 100) / 100;
    const sgst = c.sgst !== undefined ? (parseFloat(c.sgst) || 0) : Math.round((total * 0.09) * 100) / 100;
    const roundOff = parseFloat(c.round_off) || 0;
    const grandTotal = parseFloat(c.grand_total) || (total + cgst + sgst + roundOff);

    rows.push([
      idx + 1,
      c.month || '',
      formatSheetDate(c.date || c.entry_date),
      c.customer_po_no || '',
      formatSheetDate(c.customer_po_date),
      c.customer_name || c.party_name || '',
      c.zone || '',
      c.group || c.category || '',
      c.project_name || '',
      c.otf_no || '',
      c.invoice_no || '',
      basic,
      transBilled,
      transExp,
      transMargin,
      total,
      roundOff,
      cgst,
      sgst,
      grandTotal,
      c.transporter_name || '',
      c.lr_no || '',
      formatSheetDate(c.submitted_date)
    ]);
  });

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(rows);

  // Apply template header color codes (Red: FF0000, Green: 00B050)
  const redCols = new Set([0, 1, 2, 14, 19]); // Sl.no, Month, Date, Trans Margin, Grand Total
  const thinBorder = {
    top: { style: 'thin', color: { rgb: 'CBD5E1' } },
    bottom: { style: 'thin', color: { rgb: 'CBD5E1' } },
    left: { style: 'thin', color: { rgb: 'CBD5E1' } },
    right: { style: 'thin', color: { rgb: 'CBD5E1' } }
  };

  for (let c = 0; c < commHeaders.length; c++) {
    const addr = XLSX.utils.encode_cell({ r: 0, c });
    if (!ws[addr]) continue;
    const fillRgb = redCols.has(c) ? 'FF0000' : '00B050';
    ws[addr].s = {
      fill: { patternType: 'solid', fgColor: { rgb: fillRgb } },
      font: { bold: true, color: { rgb: '000000' }, sz: 11 },
      alignment: { vertical: 'center', horizontal: 'center' },
      border: thinBorder
    };
  }

  ws['!cols'] = [
    { wch: 8 },  // Sl.no
    { wch: 12 }, // Month
    { wch: 13 }, // Date
    { wch: 22 }, // Cust PO No
    { wch: 13 }, // PO Date
    { wch: 28 }, // Customer name
    { wch: 10 }, // Zone
    { wch: 12 }, // Group
    { wch: 30 }, // Project name
    { wch: 12 }, // OTF
    { wch: 14 }, // Invoice
    { wch: 14 }, // Basic
    { wch: 14 }, // Trans. Billed
    { wch: 14 }, // Trans. Exp
    { wch: 14 }, // Trans Margin
    { wch: 14 }, // Total
    { wch: 12 }, // Round off
    { wch: 12 }, // CGST 9%
    { wch: 12 }, // SGST 9%
    { wch: 16 }, // Grand Total
    { wch: 24 }, // Transporter
    { wch: 14 }, // LR NO
    { wch: 14 }  // Submitted date
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');

  return wb;
}

function writeCommercialWorkbookBuffer(wb) {
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

module.exports = {
  generateCommercialStatementWorkbook,
  writeCommercialWorkbookBuffer,
  loadBaselineCommercialRecords,
  formatSheetDate,
  toExcelDate
};
