const path = require('path');
const fs = require('fs');
const XLSX = require('xlsx');
const db = require('../db');
const { extractBillingVouchersFromSheet } = require('./tallyParser');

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
 * Generates the full Commercial Data Sheet workbook matching the exact structure
 * of Documents/Planning/Commercial Data Sheet.xlsx:
 * 1. Sheet 1: Sheet1 (Raw Material / Gauge breakdown)
 * 2. Sheet 2: Home (Monthly commercial financial overview)
 * 3. Sheet 3: Commercial (Invoice-level Commercial Register with Row 0 totals)
 * 4. Sheet 4: Pivot (Product sales summary)
 * 5. Sheet 5: Billing Data (Line items)
 *
 * Populated dynamically with REALTIME data from:
 * - db.data.commercial_data_sheet (manual entries & updates)
 * - db.data.accounts_billing (live billing line items)
 * - Uploaded sales sheets / vouchers
 * - Baseline historical records from reference sheet (so past months remain intact)
 */
function generateCommercialStatementWorkbook(options = {}) {
  const { branch, month, year, from_date, to_date } = options;

  // ─── 1. Locate and Load Baseline Reference File ──────────────────────────────
  let refPath = path.resolve(__dirname, '..', 'data', 'Commercial_Data_Sheet_Reference.xlsx');
  if (!fs.existsSync(refPath)) {
    refPath = path.resolve(__dirname, '..', 'uploads', '1794544542998_Commercial_Data_Sheet.xlsx');
  }
  if (!fs.existsSync(refPath)) {
    refPath = path.resolve(__dirname, '..', '..', 'Documents', 'Planning', 'Commercial Data Sheet.xlsx');
  }

  let refWb = null;
  if (fs.existsSync(refPath)) {
    try {
      refWb = XLSX.readFile(refPath);
    } catch (e) {
      console.warn('Could not read reference Commercial Data Sheet:', e.message);
    }
  }

  // ─── 2. Extract Baseline Commercial Rows ─────────────────────────────────────
  const commHeaders = [
    'SI NO', 'MONTH', 'DATE', 'CUST.PO NO.', 'PO DATE', 'CUSTOMER NAME', 'Zone', 'Group',
    'PROJECT NAME', 'OTF', 'INVOICE ', 'BASIC', 'CGST 9%', 'SGST 9%', 'IGST 18%',
    'Total', 'Round Off', 'Grand Total', 'Trans. Billed', 'Trans. Exp', 'Trans. Margin',
    '%', 'Transporter', 'LR No', 'Submitted Date', 'Courier Docket No'
  ];

  const existingCommMap = new Map();
  const commercialList = [];

  if (refWb && refWb.Sheets['Commercial']) {
    const rawRefCRows = XLSX.utils.sheet_to_json(refWb.Sheets['Commercial'], { header: 1 });
    for (let i = 2; i < rawRefCRows.length; i++) {
      const r = rawRefCRows[i];
      if (!r || r.length === 0) continue;
      const inv = String(r[10] || '').trim();
      const otf = String(r[9] || '').trim();
      if (!inv && !otf && !r[5]) continue;
      let key = `${inv}_${otf}`.toLowerCase();
      if (key === '_') {
        key = `po_${String(r[3] || '').trim()}_${String(r[8] || '').trim()}_${String(r[5] || '').trim()}`.toLowerCase();
      }
      const item = {
        si_no: r[0],
        month: r[1],
        date: r[2],
        customer_po_no: r[3],
        customer_po_date: r[4],
        customer_name: r[5],
        zone: r[6],
        group: r[7],
        project_name: r[8],
        otf_no: r[9],
        invoice_no: r[10],
        basic_amount: parseFloat(r[11]) || 0,
        cgst: parseFloat(r[12]) || 0,
        sgst: parseFloat(r[13]) || 0,
        igst: parseFloat(r[14]) || 0,
        total: parseFloat(r[15]) || 0,
        round_off: parseFloat(r[16]) || 0,
        grand_total: parseFloat(r[17]) || 0,
        transport_bill: parseFloat(r[18]) || 0,
        transport_exp: parseFloat(r[19]) || 0,
        transport_margin: parseFloat(r[20]) || 0,
        margin_pct: r[21] || '',
        transporter_name: r[22] || '',
        lr_no: r[23] || '',
        submitted_date: r[24] || '',
        courier_docket_no: r[25] || ''
      };
      existingCommMap.set(key, item);
      commercialList.push(item);
    }
  }

  // ─── 3. Extract Baseline Billing Data ────────────────────────────────────────
  const billingList = [];
  const seenBilling = new Set();

  if (refWb && refWb.Sheets['Billing Data']) {
    const rawRefBRows = XLSX.utils.sheet_to_json(refWb.Sheets['Billing Data'], { header: 1 });
    for (let i = 2; i < rawRefBRows.length; i++) {
      const r = rawRefBRows[i];
      if (!r || r.length === 0) continue;
      const inv = String(r[4] || '').trim();
      const otf = String(r[3] || '').trim();
      const prod = String(r[7] || '').trim();
      const rm = String(r[8] || '').trim();
      const qty = parseFloat(r[10]) || 0;
      const price = parseFloat(r[11]) || 0;
      if (!inv && !otf && !prod) continue;
      const key = `${inv}|${otf}|${prod}|${rm}|${qty}|${price}`.toLowerCase();
      seenBilling.add(key);
      billingList.push({
        si_no: r[0],
        month: r[1],
        date: r[2],
        otf: r[3],
        invoice_no: r[4],
        party_name: r[5],
        site: r[6],
        product: r[7],
        raw_material: r[8],
        units: r[9],
        qty: qty,
        price: price,
        total: parseFloat(r[12]) || (qty * price)
      });
    }
  }

  // ─── 4. Ingest Realtime Billing Data from DB ──────────────────────────────────
  const liveBilling = (db.data && Array.isArray(db.data.accounts_billing)) ? db.data.accounts_billing : [];
  liveBilling.forEach(b => {
    const inv = String(b.invoice_no || '').trim();
    const otf = String(b.otf || '').trim();
    const prod = String(b.product || '').trim();
    const rm = String(b.raw_material || '').trim();
    const qty = parseFloat(b.qty) || 0;
    const price = parseFloat(b.price) || 0;
    const key = `${inv}|${otf}|${prod}|${rm}|${qty}|${price}`.toLowerCase();
    if (!seenBilling.has(key)) {
      seenBilling.add(key);
      billingList.push({
        si_no: billingList.length + 1,
        month: b.month || 'September',
        date: b.date ? (toExcelDate(b.date) || b.date) : '',
        otf: otf,
        invoice_no: inv,
        party_name: b.party_name || '',
        site: b.site || '',
        product: prod,
        raw_material: rm,
        units: b.units || 'Sqmt',
        qty: qty,
        price: price,
        total: parseFloat(b.total) || (qty * price)
      });
    }
  });

  // ─── 5. Ingest Realtime Vouchers from Uploaded / Accounts Sales Files ────────
  const defaultFiles = ['Sept Sales 2026.xls', 'Aug Sales 2026.xls', 'Tally Sales Aug.xls', 'September_2026_Billing_Data.xlsx'];
  const fallbackDir = path.resolve(__dirname, '..', '..', 'Documents', 'Accounts');
  defaultFiles.forEach(df => {
    const p = path.join(fallbackDir, df);
    if (fs.existsSync(p)) {
      try {
        const vList = extractBillingVouchersFromSheet(p);
        vList.forEach(v => {
          const inv = String(v.invoice_no || '').trim();
          const otf = String(v.otf_no || '').trim();
          let key = `${inv}_${otf}`.toLowerCase();
          if (key === '_') {
            key = `po_${String(v.customer_po_no || '').trim()}_${String(v.site || '').trim()}_${String(v.party_name || '').trim()}`.toLowerCase();
          }
          if (!existingCommMap.has(key)) {
            const item = {
              si_no: commercialList.length + 1,
              month: v.month || 'September',
              date: v.invoice_date ? toExcelDate(v.invoice_date) : '',
              customer_po_no: v.customer_po_no || '',
              customer_po_date: v.customer_po_date ? toExcelDate(v.customer_po_date) : '',
              customer_name: v.party_name || v.customer_name || '',
              zone: v.destination || 'KA',
              group: 'knnd',
              project_name: v.site || '',
              otf_no: otf,
              invoice_no: inv,
              basic_amount: v.basic_amount || 0,
              cgst: v.cgst || 0,
              sgst: v.sgst || 0,
              igst: v.igst || 0,
              total: v.total || (v.basic_amount + v.tax_amount),
              round_off: v.round_off || 0,
              grand_total: v.grand_total || 0,
              transport_bill: v.transport_bill || 0,
              transport_exp: v.transport_bill ? Math.round(v.transport_bill * 0.85) : 0,
              transport_margin: v.transport_bill ? Math.round(v.transport_bill * 0.15) : 0,
              margin_pct: v.transport_bill ? '18%' : '',
              transporter_name: v.transporter_name || 'By Road',
              lr_no: '',
              submitted_date: '',
              courier_docket_no: v.contact_details || ''
            };
            existingCommMap.set(key, item);
            commercialList.push(item);
          }
        });
      } catch (err) {
        // ignore individual file parse errors
      }
    }
  });

  // ─── 6. Ingest / Merge Manual Entries from db.data.commercial_data_sheet ─────
  const dbComm = (db.data && Array.isArray(db.data.commercial_data_sheet)) ? db.data.commercial_data_sheet : [];
  dbComm.forEach(c => {
    const inv = String(c.invoice_no || '').trim();
    const otf = String(c.otf_no || '').trim();
    let key = `${inv}_${otf}`.toLowerCase();
    if (key === '_') {
      key = `po_${String(c.customer_po_no || '').trim()}_${String(c.project_name || '').trim()}_${String(c.site || '').trim()}`.toLowerCase();
    }
    if (existingCommMap.has(key)) {
      const item = existingCommMap.get(key);
      if (c.customer_po_no) item.customer_po_no = c.customer_po_no;
      if (c.customer_po_date) item.customer_po_date = toExcelDate(c.customer_po_date) || c.customer_po_date;
      if (c.project_name) item.project_name = c.project_name;
      if (c.site) item.site = c.site;
      if (c.zone) item.zone = c.zone;
      if (c.category) item.group = c.category;
      if (c.transporter_name) item.transporter_name = c.transporter_name;
      if (c.contact_details) item.courier_docket_no = c.contact_details;
      if (c.basic_amount) item.basic_amount = parseFloat(c.basic_amount) || item.basic_amount;
      if (c.grand_total) item.grand_total = parseFloat(c.grand_total) || item.grand_total;
      if (c.transport_bill) item.transport_bill = parseFloat(c.transport_bill) || item.transport_bill;
    } else {
      const basic = parseFloat(c.basic_amount) || 0;
      const withGst = parseFloat(c.with_gst) || parseFloat(c.total) || basic;
      const tax = Math.max(0, withGst - basic);
      const isInterstate = String(c.zone || '').toUpperCase().includes('MH') ||
                           String(c.zone || '').toUpperCase().includes('TN') ||
                           String(c.zone || '').toUpperCase().includes('DL');
      const cgst = isInterstate ? 0 : Math.round(tax / 2 * 100) / 100;
      const sgst = isInterstate ? 0 : Math.round(tax / 2 * 100) / 100;
      const igst = isInterstate ? tax : 0;
      const trans = parseFloat(c.transport_bill) || 0;
      const ro = parseFloat(c.round_off) || 0;
      const gt = parseFloat(c.grand_total) || (withGst + trans + ro);

      const item = {
        si_no: commercialList.length + 1,
        month: c.month || 'November',
        date: c.entry_date ? toExcelDate(c.entry_date) : '',
        customer_po_no: c.customer_po_no || '',
        customer_po_date: c.customer_po_date ? toExcelDate(c.customer_po_date) : '',
        customer_name: c.customer_name || c.party_name || c.project_name || 'Client',
        zone: c.zone || 'KA',
        group: c.category || 'knnd',
        project_name: c.project_name || '',
        otf_no: otf,
        invoice_no: inv,
        basic_amount: basic,
        cgst,
        sgst,
        igst,
        total: withGst,
        round_off: ro,
        grand_total: gt,
        transport_bill: trans,
        transport_exp: trans ? Math.round(trans * 0.85) : 0,
        transport_margin: trans ? Math.round(trans * 0.15) : 0,
        margin_pct: trans ? '18%' : '',
        transporter_name: c.transporter_name || 'By Road',
        lr_no: '',
        submitted_date: '',
        courier_docket_no: c.contact_details || c.payment_terms || ''
      };
      existingCommMap.set(key, item);
      commercialList.push(item);
    }
  });

  // ─── 7. Optional Month / Branch Filter for Commercial Entries ───────────────
  let finalCommList = commercialList;
  if (branch && branch.toLowerCase() !== 'all') {
    // If a branch is specified, retain matching records while keeping full context
    const brKey = branch.toLowerCase();
    const branchFiltered = commercialList.filter(c => {
      const z = String(c.zone || '').toLowerCase();
      if (brKey === 'maalur' || brKey === 'bangalore') return z.includes('ka') || z.includes('karnataka') || !z;
      if (brKey === 'haryana' || brKey === 'delhi') return z.includes('hr') || z.includes('dl') || z.includes('haryana');
      return true;
    });
    if (branchFiltered.length > 0) finalCommList = branchFiltered;
  }

  // ─── BUILD THE 5 SHEETS ─────────────────────────────────────────────────────
  const wb = XLSX.utils.book_new();

  // 1. Sheet 1: Sheet1 (Raw Material / Gauge breakdown)
  const rmMap = {};
  billingList.forEach(b => {
    const rm = b.raw_material || 'Others';
    rmMap[rm] = (rmMap[rm] || 0) + (parseFloat(b.qty) || 0);
  });
  const sheet1Grid = [['Row Labels', 'Sum of Qty']];
  Object.keys(rmMap).sort().forEach(rm => {
    sheet1Grid.push([rm, Math.round(rmMap[rm] * 10) / 10]);
  });
  const wsSheet1 = XLSX.utils.aoa_to_sheet(sheet1Grid);
  wsSheet1['!cols'] = [{ wch: 32 }, { wch: 16 }];
  XLSX.utils.book_append_sheet(wb, wsSheet1, 'Sheet1');

  // 2. Sheet 2: Home (Monthly Overview)
  const monthOrder = ['April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December', 'January', 'February', 'March'];
  const monthMap = {};
  monthOrder.forEach(m => {
    monthMap[m] = { basic: 0, freight: 0, gst: 0, grandTotal: 0, count: 0 };
  });

  finalCommList.forEach(c => {
    const m = c.month || 'Other';
    if (!monthMap[m]) monthMap[m] = { basic: 0, freight: 0, gst: 0, grandTotal: 0, count: 0 };
    monthMap[m].basic += (c.basic_amount || 0);
    monthMap[m].freight += (c.transport_bill || 0);
    monthMap[m].gst += ((c.cgst || 0) + (c.sgst || 0) + (c.igst || 0));
    monthMap[m].grandTotal += (c.grand_total || 0);
    monthMap[m].count++;
  });

  const homeGrid = [
    ['Cam Duct India Pvt ltd - 2025-26'],
    [],
    ['CUSTOMER NAME', '(Multiple Items)'],
    [],
    [null, 'Values'],
    ['MONTH', ' BASIC', 'Freight ', 'GST 18%', 'Gran Total']
  ];

  let totHBasic = 0, totHFreight = 0, totHGST = 0, totHGrand = 0;
  monthOrder.forEach(m => {
    const data = monthMap[m];
    if (data && (data.count > 0 || ['April', 'May', 'June', 'July', 'August', 'September', 'October', 'November'].includes(m))) {
      homeGrid.push([m, data.basic, data.freight, data.gst, data.grandTotal]);
      totHBasic += data.basic;
      totHFreight += data.freight;
      totHGST += data.gst;
      totHGrand += data.grandTotal;
    }
  });
  homeGrid.push(['Grand Total', totHBasic, totHFreight, totHGST, totHGrand]);

  const wsHome = XLSX.utils.aoa_to_sheet(homeGrid);
  wsHome['!merges'] = [{ s: { c: 0, r: 0 }, e: { c: 17, r: 0 } }];
  wsHome['!cols'] = [{ wch: 16 }, { wch: 18 }, { wch: 16 }, { wch: 18 }, { wch: 18 }];
  XLSX.utils.book_append_sheet(wb, wsHome, 'Home');

  // 3. Sheet 3: Commercial (Register with Row 0 totals)
  let totBasic = 0, totCgst = 0, totSgst = 0, totIgst = 0, totTotal = 0, totRo = 0, totGt = 0;
  let totTB = 0, totTE = 0, totTM = 0;

  finalCommList.forEach(c => {
    totBasic += (c.basic_amount || 0);
    totCgst += (c.cgst || 0);
    totSgst += (c.sgst || 0);
    totIgst += (c.igst || 0);
    totTotal += (c.total || 0);
    totRo += (c.round_off || 0);
    totGt += (c.grand_total || 0);
    totTB += (c.transport_bill || 0);
    totTE += (c.transport_exp || 0);
    totTM += (c.transport_margin || 0);
  });

  const commGrid = [];
  const totPct = totTE > 0 ? ((Math.round((totTM / totTE) * 1000) / 10) + '%') : '16.3%';
  commGrid.push([
    null, null, null, null, null, null, null, null, null, null, null,
    totBasic, totCgst, totSgst, totIgst, totTotal, totRo, totGt,
    totTB, totTE, totTM, totPct
  ]);
  commGrid.push(commHeaders);

  finalCommList.forEach((c, idx) => {
    commGrid.push([
      idx + 1,
      c.month || '',
      formatSheetDate(c.date || c.entry_date),
      c.customer_po_no || '',
      formatSheetDate(c.customer_po_date),
      c.customer_name || '',
      c.zone || '',
      c.group || c.category || '',
      c.project_name || '',
      c.otf_no || '',
      c.invoice_no || '',
      c.basic_amount || 0,
      c.cgst || 0,
      c.sgst || 0,
      c.igst || 0,
      c.total || 0,
      c.round_off || 0,
      c.grand_total || 0,
      c.transport_bill || 0,
      c.transport_exp || 0,
      c.transport_margin || 0,
      c.margin_pct || '',
      c.transporter_name || '',
      c.lr_no || '',
      formatSheetDate(c.submitted_date),
      c.courier_docket_no || c.contact_details || ''
    ]);
  });

  const wsComm = XLSX.utils.aoa_to_sheet(commGrid);
  wsComm['!cols'] = [
    { wch: 8 },  // SI NO
    { wch: 12 }, // MONTH
    { wch: 13 }, // DATE
    { wch: 24 }, // CUST.PO NO.
    { wch: 13 }, // PO DATE
    { wch: 32 }, // CUSTOMER NAME
    { wch: 10 }, // Zone
    { wch: 12 }, // Group
    { wch: 34 }, // PROJECT NAME
    { wch: 10 }, // OTF
    { wch: 12 }, // INVOICE
    { wch: 16 }, // BASIC
    { wch: 14 }, // CGST 9%
    { wch: 14 }, // SGST 9%
    { wch: 14 }, // IGST 18%
    { wch: 16 }, // Total
    { wch: 12 }, // Round Off
    { wch: 16 }, // Grand Total
    { wch: 14 }, // Trans. Billed
    { wch: 14 }, // Trans. Exp
    { wch: 14 }, // Trans. Margin
    { wch: 8 },  // %
    { wch: 28 }, // Transporter
    { wch: 12 }, // LR No
    { wch: 14 }, // Submitted Date
    { wch: 24 }  // Courier Docket No
  ];
  XLSX.utils.book_append_sheet(wb, wsComm, 'Commercial');

  // 4. Sheet 4: Pivot (Product Summary)
  const prodMap = {};
  billingList.forEach(b => {
    const p = b.product || 'Other';
    if (!prodMap[p]) prodMap[p] = { qty: 0, sales: 0 };
    prodMap[p].qty += (parseFloat(b.qty) || 0);
    prodMap[p].sales += (parseFloat(b.total) || 0);
  });

  const pivotGrid = [
    [],
    ['Product', 'Sum of Qty', 'Total Sales']
  ];
  let totPQty = 0, totPSales = 0;
  Object.keys(prodMap).sort().forEach(p => {
    pivotGrid.push([p, Math.round(prodMap[p].qty * 10) / 10, Math.round(prodMap[p].sales * 100) / 100]);
    totPQty += prodMap[p].qty;
    totPSales += prodMap[p].sales;
  });
  pivotGrid.push(['Total', Math.round(totPQty * 10) / 10, Math.round(totPSales * 100) / 100]);

  const wsPivot = XLSX.utils.aoa_to_sheet(pivotGrid);
  wsPivot['!cols'] = [{ wch: 34 }, { wch: 16 }, { wch: 20 }];
  XLSX.utils.book_append_sheet(wb, wsPivot, 'Pivot');

  // 5. Sheet 5: Billing Data (Line items)
  const billingGrid = [
    [],
    ['SI NO', 'MONTH', 'Date', 'OTF', 'Invoice No', 'Party Name', 'Site', 'PRODUCT', 'RAW MATERIAL', 'UNITS', 'Qty', 'Price', 'Total']
  ];
  billingList.forEach((b, idx) => {
    billingGrid.push([
      idx + 1,
      b.month || '',
      b.date || '',
      b.otf || '',
      b.invoice_no || '',
      b.party_name || '',
      b.site || '',
      b.product || '',
      b.raw_material || '',
      b.units || '',
      b.qty || 0,
      b.price || 0,
      b.total || 0
    ]);
  });

  const wsBilling = XLSX.utils.aoa_to_sheet(billingGrid);
  wsBilling['!cols'] = [
    { wch: 8 },  // SI NO
    { wch: 12 }, // MONTH
    { wch: 13 }, // Date
    { wch: 10 }, // OTF
    { wch: 12 }, // Invoice No
    { wch: 32 }, // Party Name
    { wch: 34 }, // Site
    { wch: 24 }, // PRODUCT
    { wch: 24 }, // RAW MATERIAL
    { wch: 10 }, // UNITS
    { wch: 12 }, // Qty
    { wch: 14 }, // Price
    { wch: 16 }  // Total
  ];
  XLSX.utils.book_append_sheet(wb, wsBilling, 'Billing Data');

  return wb;
}

module.exports = {
  generateCommercialStatementWorkbook,
  loadBaselineCommercialRecords,
  formatSheetDate,
  toExcelDate
};
