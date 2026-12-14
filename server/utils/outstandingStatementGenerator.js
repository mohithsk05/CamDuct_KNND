const path = require('path');
const fs = require('fs');
const XLSX = require('xlsx-js-style');

/**
 * Formats a date into Tally display format: D-MMM-YY (e.g., 1-Oct-26)
 */
function formatTallyDate(dateInput) {
  if (!dateInput) return '';
  const str = String(dateInput).trim();
  const m = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) {
    const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    return `${parseInt(m[3], 10)}-${months[parseInt(m[2], 10) - 1]}-${m[1].slice(-2)}`;
  }
  const m2 = str.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2,4})/);
  if (m2) {
    const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    let yr = parseInt(m2[3], 10);
    return `${parseInt(m2[1], 10)}-${months[parseInt(m2[2], 10) - 1]}-${String(yr).slice(-2)}`;
  }
  const d = new Date(dateInput);
  if (!isNaN(d.getTime())) {
    const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    return `${d.getDate()}-${months[d.getMonth()]}-${String(d.getFullYear()).slice(-2)}`;
  }
  return str;
}

/**
 * Converts a date string or Date object into an Excel serial number
 * Excel epoch: 1899-12-30 (accounts for the 1900 leap year bug)
 */
function toExcelDate(dateInput) {
  if (!dateInput || dateInput === 'Suppliers' || dateInput === 'Sundry Debtors') return null;
  const str = String(dateInput).trim();
  const m = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  let year, month, day;
  if (m) {
    year = parseInt(m[1], 10);
    month = parseInt(m[2], 10) - 1;
    day = parseInt(m[3], 10);
  } else {
    const m2 = str.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2,4})/);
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
 * Parses a date input into a JavaScript Date object
 */
function parseDateSafe(dateInput) {
  if (!dateInput || dateInput === 'Suppliers' || dateInput === 'Sundry Debtors') return null;
  const str = String(dateInput).trim();
  const m = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) {
    return new Date(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10));
  }
  const m2 = str.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2,4})/);
  if (m2) {
    let yr = parseInt(m2[3], 10);
    if (yr < 100) yr += 2000;
    return new Date(yr, parseInt(m2[2], 10) - 1, parseInt(m2[1], 10));
  }
  const d = new Date(dateInput);
  return isNaN(d.getTime()) ? null : d;
}

function isContractorItem(item) {
  const cat = String(item.category || '').toLowerCase();
  if (cat.includes('contract') || cat.includes('sub cont')) return true;
  const name = String(item.supplier_name || item.party_name || '').toLowerCase();
  if (name.includes('transport') || name.includes('crane') || name.includes('staffing') || name.includes('engineering') || name.includes('service') || name.includes('toolings ocean')) {
    if (!name.includes('steel') && !name.includes('metals') && !name.includes('hardware junction') && !name.includes('sales')) {
      return true;
    }
  }
  return false;
}

function isOthersItem(item) {
  const cat = String(item.category || '').toLowerCase();
  if (cat.includes('other')) return true;
  const name = String(item.supplier_name || item.party_name || '').toLowerCase();
  return name.includes('salary') || name.includes('remuneration') || name.includes('conveyance') || name.includes('director') || name.includes('tax') || name.includes('tds') || name.includes('gst') || name.includes('pf') || name.includes('esi') || name.includes('bescom') || name.includes('electricity') || name.includes('rent') || name.includes('petty cash');
}

/**
 * Builds a Tally Pending Bills Sheet (matching Documents/Accounts/Outstanding statement.xls)
 */
function buildPendingBillsWorksheet({
  bills = [],
  groupName = 'Suppliers',
  from_date,
  to_date,
  voucherType = 'Purchase',
  isDr = false
}) {
  const invalidPartyNames = ['total', 'sub total', 'grand total', 'contractors', 'others', ''];
  const validBills = bills.filter(p => {
    const name = String(p.supplier_name || p.party_name || '').trim();
    if (!name || invalidPartyNames.includes(name.toLowerCase())) return false;
    const amt = Math.abs(parseFloat(p.pending_amount) || parseFloat(p.opening_amount) || 0);
    return amt > 0;
  });

  let minDate = null;
  let maxDate = null;
  validBills.forEach(b => {
    const d = parseDateSafe(b.date);
    if (d) {
      if (!minDate || d < minDate) minDate = d;
      if (!maxDate || d > maxDate) maxDate = d;
    }
  });

  let dateRangeLabel = '1-Apr-26 to 1-Oct-26';
  if (from_date && to_date) {
    dateRangeLabel = `${formatTallyDate(from_date)} to ${formatTallyDate(to_date)}`;
  } else if (from_date) {
    dateRangeLabel = `From ${formatTallyDate(from_date)}`;
  } else if (to_date) {
    dateRangeLabel = `Upto ${formatTallyDate(to_date)}`;
  } else if (minDate && maxDate) {
    dateRangeLabel = `${formatTallyDate(minDate)} to ${formatTallyDate(maxDate)}`;
  }

  const refDateObj = parseDateSafe(to_date) || (maxDate || new Date());
  const crDrSuffix = isDr ? 'Dr' : 'Cr';
  const numFormat = `#,##0.00 "${crDrSuffix}"`;

  const partyMap = {};
  validBills.forEach(b => {
    const party = String(b.supplier_name || b.party_name || groupName).trim();
    if (!partyMap[party]) partyMap[party] = [];
    partyMap[party].push(b);
  });

  const sortedParties = Object.keys(partyMap).sort((a, b) => a.localeCompare(b));
  const grid = [];
  const merges = [];

  // Row 0: Group : <groupName> ... <dateRangeLabel>
  grid.push([
    { v: 'Group :', t: 's', z: '@' },
    { v: groupName, t: 's', z: '@' },
    null, null, null, null,
    { v: dateRangeLabel, t: 's', z: '@' },
    null, null, null
  ]);
  merges.push({ s: { r: 0, c: 1 }, e: { r: 0, c: 5 } });
  merges.push({ s: { r: 0, c: 6 }, e: { r: 0, c: 9 } });

  // Row 1: Details of: Pending Bills
  grid.push([
    { v: 'Details of:', t: 's', z: '@' },
    { v: 'Pending Bills', t: 's', z: '@' },
    null, null, null, null,
    null, null, null, null
  ]);
  merges.push({ s: { r: 1, c: 1 }, e: { r: 1, c: 5 } });

  // Row 2: Empty Spacer
  grid.push([
    { v: '', t: 's', z: '@' },
    null, null, null, null, null, null, null, null, null
  ]);
  merges.push({ s: { r: 2, c: 0 }, e: { r: 2, c: 1 } });

  // Row 3: Main Table Headers
  grid.push([
    { v: 'Date', t: 's', z: '@' },
    { v: 'Ref. No.', t: 's', z: '@' },
    { v: "Party's Name", t: 's', z: '@' },
    null, null, null,
    { v: 'Opening', t: 's', z: '@' },
    { v: 'Pending', t: 's', z: '@' },
    { v: 'Due on', t: 's', z: '@' },
    { v: 'Overdue', t: 's', z: '@' }
  ]);
  merges.push({ s: { r: 3, c: 2 }, e: { r: 3, c: 5 } });

  // Row 4: Sub Headers
  grid.push([
    { v: '', t: 's', z: '@' },
    { v: '', t: 's', z: '@' },
    { v: '', t: 's', z: '@' },
    null, null, null,
    { v: 'Amount', t: 's', z: '@' },
    { v: 'Amount', t: 's', z: '@' },
    { v: '', t: 's', z: '@' },
    { v: 'by days', t: 's', z: '@' }
  ]);
  merges.push({ s: { r: 4, c: 2 }, e: { r: 4, c: 5 } });

  let grandTotalOpening = 0;
  let grandTotalPending = 0;

  sortedParties.forEach(party => {
    const partyBills = partyMap[party];
    let partyTotalOpening = 0;
    let partyTotalPending = 0;

    // Party Header row
    const partyRowIdx = grid.length;
    grid.push([
      null,
      { v: '', t: 's', z: '@' },
      { v: party, t: 's', z: '@' },
      null, null, null,
      null, null, null,
      { v: '', t: 's', z: '@' }
    ]);
    merges.push({ s: { r: partyRowIdx, c: 2 }, e: { r: partyRowIdx, c: 5 } });

    partyBills.forEach((bill, billIdx) => {
      const openAmt = parseFloat(bill.opening_amount) || parseFloat(bill.pending_amount) || 0;
      const pendAmt = (bill.pending_amount !== undefined && bill.pending_amount !== null)
        ? parseFloat(bill.pending_amount)
        : openAmt;

      partyTotalOpening += openAmt;
      partyTotalPending += pendAmt;

      const billDateStr = (bill.date && bill.date !== groupName) ? String(bill.date).split(' ')[0] : '';
      const billDateObj = parseDateSafe(billDateStr);
      const billExcelDate = billDateObj ? toExcelDate(billDateObj) : null;

      const dueDaysSetting = parseInt(bill.due_days, 10);
      let dueDateObj = null;
      if (bill.due_date) {
        dueDateObj = parseDateSafe(bill.due_date);
      } else if (billDateObj) {
        dueDateObj = new Date(billDateObj.getTime());
        const creditDays = (dueDaysSetting > 0 && dueDaysSetting < 365) ? dueDaysSetting : 30;
        dueDateObj.setDate(dueDateObj.getDate() + creditDays);
      }

      const dueExcelDate = dueDateObj ? toExcelDate(dueDateObj) : null;

      let overdueDaysStr = '';
      if (dueDateObj && refDateObj) {
        const diffDays = Math.floor((refDateObj.getTime() - dueDateObj.getTime()) / (24 * 60 * 60 * 1000));
        if (diffDays > 0) {
          overdueDaysStr = String(diffDays);
        }
      } else if (dueDaysSetting > 0) {
        overdueDaysStr = String(dueDaysSetting);
      }

      // Bill row
      const billRowIdx = grid.length;
      grid.push([
        billExcelDate ? { v: billExcelDate, t: 'n', z: 'd-mmm-yy' } : { v: '', t: 's', z: '@' },
        { v: bill.ref_no || `REF-${billIdx + 1}`, t: 's', z: '@' },
        { v: '', t: 's', z: '@' },
        null, null, null,
        { v: openAmt, t: 'n', z: numFormat },
        { v: pendAmt, t: 'n', z: numFormat },
        dueExcelDate ? { v: dueExcelDate, t: 'n', z: 'd-mmm-yy' } : null,
        { v: overdueDaysStr, t: 's', z: '@' }
      ]);
      merges.push({ s: { r: billRowIdx, c: 2 }, e: { r: billRowIdx, c: 5 } });

      // Voucher row
      const voucherRowIdx = grid.length;
      grid.push([
        billExcelDate ? { v: billExcelDate, t: 'n', z: 'd-mmm-yy' } : { v: '', t: 's', z: '@' },
        null,
        { v: bill.voucher_type || voucherType, t: 's', z: '@' },
        { v: String(bill.voucher_no || bill.si_no || (billIdx + 100)), t: 's', z: '@' },
        { v: openAmt, t: 'n', z: numFormat },
        { v: '', t: 's', z: '@' },
        null, null, null, null
      ]);
      merges.push({ s: { r: voucherRowIdx, c: 0 }, e: { r: voucherRowIdx, c: 1 } });
    });

    // Party Subtotal row
    const subtotalRowIdx = grid.length;
    grid.push([
      null,
      { v: '', t: 's', z: '@' },
      { v: '', t: 's', z: '@' },
      null, null, null,
      { v: partyTotalOpening, t: 'n', z: numFormat },
      { v: partyTotalPending, t: 'n', z: numFormat },
      null,
      { v: '', t: 's', z: '@' }
    ]);
    merges.push({ s: { r: subtotalRowIdx, c: 2 }, e: { r: subtotalRowIdx, c: 5 } });

    grandTotalOpening += partyTotalOpening;
    grandTotalPending += partyTotalPending;
  });

  // Grand Total row
  const grandTotalRowIdx = grid.length;
  grid.push([
    null,
    { v: '', t: 's', z: '@' },
    { v: '', t: 's', z: '@' },
    null, null, null,
    { v: grandTotalOpening, t: 'n', z: numFormat },
    { v: grandTotalPending, t: 'n', z: numFormat },
    { v: '', t: 's', z: '@' },
    { v: '', t: 's', z: '@' }
  ]);
  merges.push({ s: { r: grandTotalRowIdx, c: 2 }, e: { r: grandTotalRowIdx, c: 5 } });

  const ws = {};
  const maxCol = 9;
  const maxRow = grid.length - 1;
  for (let r = 0; r <= maxRow; r++) {
    const row = grid[r];
    for (let c = 0; c <= maxCol; c++) {
      const cellData = row[c];
      if (cellData !== null && cellData !== undefined) {
        const cellRef = XLSX.utils.encode_cell({ r, c });
        ws[cellRef] = cellData;
      }
    }
  }

  ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: maxRow, c: maxCol } });
  ws['!merges'] = merges;
  ws['!cols'] = [
    { wch: 14 }, { wch: 24 }, { wch: 30 }, { wch: 14 }, { wch: 18 },
    { wch: 8 }, { wch: 18 }, { wch: 18 }, { wch: 14 }, { wch: 16 }
  ];

  return ws;
}

/**
 * Builds Tally Sundry Debtors Sheet with Ageing Columns (Matching Documents/Accounts/Receivable ageing format.xls)
 */
function buildSundryDebtorsWorksheet({
  bills = [],
  from_date,
  to_date
}) {
  const validBills = bills.filter(p => {
    const name = String(p.party_name || p.customer_name || p.supplier_name || '').trim();
    if (!name || ['total', 'sub total', 'grand total'].includes(name.toLowerCase())) return false;
    const amt = Math.abs(parseFloat(p.pending_amount) || parseFloat(p.opening_amount) || parseFloat(p.amount) || 0);
    return amt > 0;
  });

  let minDate = null;
  let maxDate = null;
  validBills.forEach(b => {
    const d = parseDateSafe(b.date);
    if (d) {
      if (!minDate || d < minDate) minDate = d;
      if (!maxDate || d > maxDate) maxDate = d;
    }
  });

  let dateRangeLabel = '1-Apr-26 to 10-Oct-26';
  if (from_date && to_date) {
    dateRangeLabel = `${formatTallyDate(from_date)} to ${formatTallyDate(to_date)}`;
  } else if (from_date) {
    dateRangeLabel = `From ${formatTallyDate(from_date)}`;
  } else if (to_date) {
    dateRangeLabel = `Upto ${formatTallyDate(to_date)}`;
  } else if (minDate && maxDate) {
    dateRangeLabel = `${formatTallyDate(minDate)} to ${formatTallyDate(maxDate)}`;
  }

  const refDateObj = parseDateSafe(to_date) || (maxDate || new Date());
  const numFormat = '0.00 "Dr"';

  const grid = [];
  const merges = [];

  // Row 0: Group : Sundry Debtors ... <dateRangeLabel>
  grid.push([
    { v: 'Group :', t: 's', z: '@' },
    { v: 'Sundry Debtors', t: 's', z: '@' },
    null,
    { v: dateRangeLabel, t: 's', z: '@' },
    null, null, null, null, null, null, null
  ]);
  merges.push({ s: { r: 0, c: 1 }, e: { r: 0, c: 2 } });
  merges.push({ s: { r: 0, c: 3 }, e: { r: 0, c: 10 } });

  // Row 1: Details of: Pending Bills
  grid.push([
    { v: 'Details of:', t: 's', z: '@' },
    { v: 'Pending Bills', t: 's', z: '@' },
    null, null, null, null, null, null, null, null, null
  ]);
  merges.push({ s: { r: 1, c: 1 }, e: { r: 1, c: 2 } });

  // Row 2: Empty Spacer
  grid.push([
    { v: '', t: 's', z: '@' },
    null, null, null, null, null, null, null, null, null, null
  ]);
  merges.push({ s: { r: 2, c: 0 }, e: { r: 2, c: 1 } });

  // Row 3: Headers
  grid.push([
    { v: 'Date', t: 's', z: '@' },
    { v: 'Ref. No.', t: 's', z: '@' },
    { v: "Party's Name", t: 's', z: '@' },
    { v: 'Opening', t: 's', z: '@' },
    { v: 'Pending', t: 's', z: '@' },
    { v: '(< 30 days )', t: 's', z: '@' },
    { v: '30 to 45 days', t: 's', z: '@' },
    { v: '45 to 60 days', t: 's', z: '@' },
    { v: '60 to 75 days', t: 's', z: '@' },
    { v: '(> 75 days )', t: 's', z: '@' },
    { v: 'Due on', t: 's', z: '@' }
  ]);

  // Row 4: Sub Headers
  grid.push([
    { v: '', t: 's', z: '@' },
    { v: '', t: 's', z: '@' },
    { v: '', t: 's', z: '@' },
    { v: 'Amount', t: 's', z: '@' },
    { v: 'Amount', t: 's', z: '@' },
    { v: '', t: 's', z: '@' },
    { v: '', t: 's', z: '@' },
    { v: '', t: 's', z: '@' },
    { v: '', t: 's', z: '@' },
    { v: '', t: 's', z: '@' },
    { v: '', t: 's', z: '@' }
  ]);

  let sumOpening = 0;
  let sumPending = 0;
  let sumB1 = 0; // < 30
  let sumB2 = 0; // 30-45
  let sumB3 = 0; // 45-60
  let sumB4 = 0; // 60-75
  let sumB5 = 0; // > 75

  validBills.forEach((bill, idx) => {
    const openAmt = parseFloat(bill.opening_amount) || parseFloat(bill.pending_amount) || parseFloat(bill.amount) || 0;
    const pendAmt = (bill.pending_amount !== undefined && bill.pending_amount !== null)
      ? parseFloat(bill.pending_amount)
      : openAmt;

    sumOpening += openAmt;
    sumPending += pendAmt;

    const bDateStr = String(bill.date || '').split(' ')[0];
    const bDateObj = parseDateSafe(bDateStr);
    const bExcelDate = bDateObj ? toExcelDate(bDateObj) : null;

    let dDateObj = null;
    if (bill.due_date) {
      dDateObj = parseDateSafe(bill.due_date);
    } else if (bDateObj) {
      dDateObj = new Date(bDateObj.getTime());
      const dueDays = parseInt(bill.due_days, 10) || 30;
      dDateObj.setDate(dDateObj.getDate() + dueDays);
    }
    const dExcelDate = dDateObj ? toExcelDate(dDateObj) : bExcelDate;

    let ageDays = 0;
    if (bDateObj && refDateObj) {
      ageDays = Math.max(0, Math.floor((refDateObj.getTime() - bDateObj.getTime()) / (24 * 60 * 60 * 1000)));
    } else if (bill.due_days) {
      ageDays = parseInt(bill.due_days, 10);
    }

    let b1Val = null, b2Val = null, b3Val = null, b4Val = null, b5Val = null;
    if (ageDays < 30) {
      b1Val = pendAmt; sumB1 += pendAmt;
    } else if (ageDays <= 45) {
      b2Val = pendAmt; sumB2 += pendAmt;
    } else if (ageDays <= 60) {
      b3Val = pendAmt; sumB3 += pendAmt;
    } else if (ageDays <= 75) {
      b4Val = pendAmt; sumB4 += pendAmt;
    } else {
      b5Val = pendAmt; sumB5 += pendAmt;
    }

    const partyName = String(bill.party_name || bill.customer_name || bill.supplier_name || 'Client').trim();
    const refNo = String(bill.ref_no || bill.invoice_no || `INV-${idx + 1}`).trim();

    grid.push([
      bExcelDate ? { v: bExcelDate, t: 'n', z: 'd-mmm-yy' } : { v: '', t: 's', z: '@' },
      { v: refNo, t: 's', z: '@' },
      { v: partyName, t: 's', z: '@' },
      { v: openAmt, t: 'n', z: numFormat },
      { v: pendAmt, t: 'n', z: numFormat },
      b1Val ? { v: b1Val, t: 'n', z: numFormat } : null,
      b2Val ? { v: b2Val, t: 'n', z: numFormat } : null,
      b3Val ? { v: b3Val, t: 'n', z: numFormat } : null,
      b4Val ? { v: b4Val, t: 'n', z: numFormat } : null,
      b5Val ? { v: b5Val, t: 'n', z: numFormat } : null,
      dExcelDate ? { v: dExcelDate, t: 'n', z: 'd-mmm-yy' } : null
    ]);
  });

  // Grand Total Row
  grid.push([
    null,
    { v: '', t: 's', z: '@' },
    { v: '', t: 's', z: '@' },
    { v: sumOpening, t: 'n', z: numFormat },
    { v: sumPending, t: 'n', z: numFormat },
    sumB1 > 0 ? { v: sumB1, t: 'n', z: numFormat } : null,
    sumB2 > 0 ? { v: sumB2, t: 'n', z: numFormat } : null,
    sumB3 > 0 ? { v: sumB3, t: 'n', z: numFormat } : null,
    sumB4 > 0 ? { v: sumB4, t: 'n', z: numFormat } : null,
    sumB5 > 0 ? { v: sumB5, t: 'n', z: numFormat } : null,
    { v: '', t: 's', z: '@' }
  ]);

  const ws = {};
  const maxCol = 10;
  const maxRow = grid.length - 1;
  for (let r = 0; r <= maxRow; r++) {
    const row = grid[r];
    for (let c = 0; c <= maxCol; c++) {
      const cellData = row[c];
      if (cellData !== null && cellData !== undefined) {
        const cellRef = XLSX.utils.encode_cell({ r, c });
        ws[cellRef] = cellData;
      }
    }
  }

  ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: maxRow, c: maxCol } });
  ws['!merges'] = merges;
  ws['!cols'] = [
    { wch: 12 }, { wch: 22 }, { wch: 38 }, { wch: 16 }, { wch: 16 },
    { wch: 15 }, { wch: 15 }, { wch: 15 }, { wch: 15 }, { wch: 15 }, { wch: 12 }
  ];

  return ws;
}

/**
 * Builds Bank Statement Sheet (Matching Documents/Accounts/Payable_statement.xlsx)
 */
function buildBankStatementWorksheet(options = {}) {
  const ws = {};
  const merges = [
    { s: { c: 0, r: 0 }, e: { c: 5, r: 0 } },
    { s: { c: 0, r: 1 }, e: { c: 5, r: 1 } }
  ];

  const statementDateStr = options.statementDateStr || '14/08/2026';
  const bookBal = options.bookBalance !== undefined ? options.bookBalance : 1896458.94;
  const passBal = options.passBalance !== undefined ? options.passBalance : 1946458.42;
  const blocked = options.blockedFunds !== undefined ? options.blockedFunds : 350000.00;
  const availRelease = options.availRelease !== undefined ? options.availRelease : 1546458.94;

  const numZ = '#,##0.00';

  ws['A1'] = { v: 'CAMDUCT INDIA PVT LTD KARNATAKA', t: 's', z: '@' };
  ws['A2'] = { v: `Bank Balance as on  ${statementDateStr}`, t: 's', z: '@' };

  ws['A3'] = { v: 'Bank Account No.', t: 's', z: '@' };
  ws['B3'] = { v: 'Availlable Book Balance', t: 's', z: '@' };
  ws['C3'] = { v: 'Bank Balance as per Pass sheet', t: 's', z: '@' };
  ws['D3'] = { v: 'Cheque deposited\r\n but not yet cleared', t: 's', z: '@' };
  ws['E3'] = { v: 'Funds \r\nBlocked ', t: 's', z: '@' };
  ws['F3'] = { v: 'Available Current Account Balance to Release Payment', t: 's', z: '@' };

  ws['A4'] = { v: '0431257000020', t: 's', z: '@' };
  ws['B4'] = { v: bookBal, t: 'n', z: numZ };
  ws['C4'] = { v: passBal, t: 'n', z: numZ };
  ws['D4'] = { v: '', t: 's', z: '@' };
  ws['E4'] = { v: blocked, t: 'n', z: numZ };
  ws['F4'] = { v: availRelease, t: 'n', z: numZ };

  ws['A5'] = { v: 'Total', t: 's', z: '@' };
  ws['B5'] = { v: bookBal, t: 'n', z: numZ };
  ws['C5'] = { v: passBal, t: 'n', z: numZ };
  ws['D5'] = { v: '', t: 's', z: '@' };
  ws['E5'] = { v: '', t: 's', z: '@' };
  ws['F5'] = { v: availRelease, t: 'n', z: numZ };

  ws['!ref'] = 'A1:F5';
  ws['!merges'] = merges;
  ws['!cols'] = [
    { wch: 20 }, { wch: 22 }, { wch: 28 }, { wch: 25 }, { wch: 18 }, { wch: 30 }
  ];

  return ws;
}

/**
 * Loads template fallback items for Others sheet from Documents/Accounts/Payable_statement.xlsx
 */
function loadTemplateOthers() {
  const othersList = [];
  try {
    const templatePath = path.resolve(__dirname, '..', '..', 'Documents', 'Accounts', 'Payable_statement.xlsx');
    if (fs.existsSync(templatePath)) {
      const wb = XLSX.readFile(templatePath);
      const ws = wb.Sheets['Others'];
      if (ws) {
        const rows = XLSX.utils.sheet_to_json(ws, { header: 1 });
        rows.forEach((r, idx) => {
          if (!r || r.length === 0) return;
          const desc = String(r[0] || '').trim();
          const amt = parseFloat(r[1]) || 0;
          if (!desc || desc.toUpperCase().includes('CAMDUCT') || desc.toUpperCase().includes('OUTSTANDING PAYABLE AS ON') || desc.toUpperCase().includes('TOTAL')) return;
          othersList.push({
            date: '2026-07-31',
            ref_no: `JUL-26/OTH-${idx}`,
            supplier_name: desc,
            opening_amount: amt,
            pending_amount: amt,
            due_days: 14,
            voucher_type: 'Journal',
            voucher_no: `JV-${idx}`
          });
        });
      }
    }
  } catch (e) {
    // ignore
  }
  return othersList;
}

/**
 * Loads template fallback bills from Documents/Accounts files if database data is sparse
 */
function loadTemplatePayables() {
  try {
    const templatePath = path.resolve(__dirname, '..', '..', 'Documents', 'Accounts', 'Payable_statement.xlsx');
    if (fs.existsSync(templatePath)) {
      const { parseTallyPayable } = require('./tallyParser');
      return parseTallyPayable(templatePath);
    }
  } catch (e) {
    // ignore
  }
  return [];
}

function loadTemplateReceivables() {
  try {
    const templatePath = path.resolve(__dirname, '..', '..', 'Documents', 'Accounts', 'Receivable ageing format.xls');
    if (fs.existsSync(templatePath)) {
      const { parseTallyReceivable } = require('./tallyParser');
      return parseTallyReceivable(templatePath);
    }
  } catch (e) {
    // ignore
  }
  return [];
}

/**
 * Generates an Outstanding Statement workbook strictly matching the format of Tally's Outstanding statement.xls
 * including ALL sheets:
 * 1. Sheet 1: Suppliers (in exact Tally pending bills layout)
 * 2. Sheet 2: Contractors & Sub Cont.. (in exact Tally pending bills layout)
 * 3. Sheet 3: Others (in exact Tally pending bills layout)
 * 4. Sheet 4: Sundry Debtors (in exact Tally ageing pending bills layout matching Receivable ageing format.xls)
 * 5. Sheet 5: Bank Statement (matching Payable_statement.xlsx)
 *
 * @param {Object} options
 * @param {Array} options.payableList - List of bills from accounts payable
 * @param {Array} options.receivableList - List of bills from accounts receivable / billing data
 * @param {string} options.groupName - Display group name
 * @param {string} options.from_date - Start date
 * @param {string} options.to_date - End date
 * @param {string} options.branch - Branch
 * @param {boolean} options.allSheets - When true (default), outputs all sheets
 * @returns {XLSX.WorkBook}
 */
function computeDueDateObj(bill) {
  if (bill.due_date) {
    const d = parseDateSafe(bill.due_date);
    if (d) return d;
  }
  const base = parseDateSafe(bill.date);
  if (!base) return null;
  let days = 0;
  const pt = String(bill.payment_terms || '');
  const m = pt.match(/(\d+)\s*(?:-\s*(\d+))?\s*days?/i);
  if (m) {
    days = parseInt(m[2] || m[1], 10) || 0;
  } else if (!isNaN(parseInt(bill.credit_days, 10))) {
    days = parseInt(bill.credit_days, 10) || 0;
  }
  const due = new Date(base.getTime());
  due.setDate(due.getDate() + days);
  return due;
}

function buildTemplateOutstandingSheet({
  bills = [],
  groupName = 'Suppliers',
  isReceivable = false
}) {
  const ws = {};

  const invalidPartyNames = ['total', 'sub total', 'grand total', 'contractors', 'others', ''];
  const validBills = (bills || []).filter(p => {
    const name = String(p.supplier_name || p.party_name || p.customer_name || '').trim();
    if (!name || invalidPartyNames.includes(name.toLowerCase())) return false;
    const openAmt = Math.abs(parseFloat(p.opening_amount) || parseFloat(p.total_amount) || 0);
    const pendAmt = Math.abs(parseFloat(p.pending_amount) || 0);
    return openAmt > 0 || pendAmt > 0;
  });

  const partyMap = new Map();
  validBills.forEach(b => {
    const party = String(b.supplier_name || b.party_name || b.customer_name || groupName).trim();
    if (!partyMap.has(party)) partyMap.set(party, []);
    partyMap.get(party).push(b);
  });

  const sortedParties = Array.from(partyMap.keys()).sort((a, b) => a.localeCompare(b));

  const thinBorder = {
    top: { style: 'thin', color: { rgb: 'D1D5DB' } },
    bottom: { style: 'thin', color: { rgb: 'D1D5DB' } },
    left: { style: 'thin', color: { rgb: 'D1D5DB' } },
    right: { style: 'thin', color: { rgb: 'D1D5DB' } }
  };

  const headerStyle = {
    font: { name: 'Calibri', sz: 11, bold: true, color: { rgb: 'FFFFFF' } },
    fill: { fgColor: { rgb: '1F4E78' } },
    alignment: { horizontal: 'center', vertical: 'center' },
    border: thinBorder
  };

  const partyStyle = {
    font: { name: 'Calibri', sz: 11, bold: true, color: { rgb: '111827' } },
    fill: { fgColor: { rgb: 'F3F4F6' } },
    alignment: { horizontal: 'left', vertical: 'center' }
  };

  const dateStyle = {
    font: { name: 'Calibri', sz: 10 },
    alignment: { horizontal: 'center', vertical: 'center' },
    numFmt: 'd-mmm-yy',
    border: thinBorder
  };

  const textStyle = {
    font: { name: 'Calibri', sz: 10 },
    alignment: { horizontal: 'left', vertical: 'center' },
    border: thinBorder
  };

  const suffix = isReceivable ? 'Dr' : 'Cr';
  const amtStyle = {
    font: { name: 'Calibri', sz: 10 },
    alignment: { horizontal: 'right', vertical: 'center' },
    numFmt: `#,##0.00 "${suffix}"`,
    border: thinBorder
  };

  const daysStyle = {
    font: { name: 'Calibri', sz: 10 },
    alignment: { horizontal: 'center', vertical: 'center' },
    numFmt: '0',
    border: thinBorder
  };

  const totalAmtStyle = {
    font: { name: 'Calibri', sz: 10, bold: true },
    alignment: { horizontal: 'right', vertical: 'center' },
    numFmt: `#,##0.00 "${suffix}"`,
    border: {
      top: { style: 'thin', color: { rgb: '111827' } },
      bottom: { style: 'double', color: { rgb: '111827' } }
    }
  };

  const headers = [
    'Date',
    'Ref No/Invoice no',
    'Party name',
    'Site',
    'opening amount',
    'pending amount',
    'due on',
    'overdue by days'
  ];
  headers.forEach((h, idx) => {
    const col = XLSX.utils.encode_col(idx);
    ws[`${col}1`] = { v: h, t: 's', s: headerStyle };
  });

  let rowIdx = 2;
  const todayUtc = Date.UTC(new Date().getFullYear(), new Date().getMonth(), new Date().getDate());
  const epochUtc = Date.UTC(1899, 11, 30);
  const todaySerial = Math.round((todayUtc - epochUtc) / (24 * 60 * 60 * 1000));

  sortedParties.forEach(party => {
    const billsForParty = partyMap.get(party).sort((a, b) => {
      const da = parseDateSafe(a.date);
      const dbDate = parseDateSafe(b.date);
      return (da ? da.getTime() : 0) - (dbDate ? dbDate.getTime() : 0);
    });

    ws[`C${rowIdx}`] = { v: party, t: 's', s: partyStyle };
    rowIdx++;

    const startDataRow = rowIdx;
    billsForParty.forEach(b => {
      const billSerial = toExcelDate(b.date);
      if (billSerial !== null) {
        ws[`A${rowIdx}`] = { v: billSerial, t: 'n', s: dateStyle };
      } else {
        ws[`A${rowIdx}`] = { v: b.date || '', t: 's', s: { ...textStyle, alignment: { horizontal: 'center', vertical: 'center' } } };
      }

      const refNo = String(b.ref_no || b.invoice_no || b.igr_no || b.po_no || '').trim();
      const siteVal = String(b.site || b.project_name || '—').trim();
      ws[`B${rowIdx}`] = { v: refNo, t: 's', s: textStyle };
      ws[`C${rowIdx}`] = { v: '', t: 's', s: textStyle };
      ws[`D${rowIdx}`] = { v: siteVal, t: 's', s: textStyle };

      const openingAmt = parseFloat(b.opening_amount) || parseFloat(b.total_amount) || parseFloat(b.pending_amount) || 0;
      const pendingAmt = (b.pending_amount !== undefined && b.pending_amount !== null && !isNaN(parseFloat(b.pending_amount)))
        ? parseFloat(b.pending_amount)
        : openingAmt;

      ws[`E${rowIdx}`] = { v: Number(openingAmt.toFixed(2)), t: 'n', s: amtStyle };
      ws[`F${rowIdx}`] = { v: Number(pendingAmt.toFixed(2)), t: 'n', s: amtStyle };

      const dueDateObj = computeDueDateObj(b);
      if (dueDateObj) {
        const dueUtc = Date.UTC(dueDateObj.getFullYear(), dueDateObj.getMonth(), dueDateObj.getDate());
        const dueSerial = Math.round((dueUtc - epochUtc) / (24 * 60 * 60 * 1000));
        const overdueDays = pendingAmt > 0 ? Math.max(0, todaySerial - dueSerial) : 0;
        ws[`G${rowIdx}`] = { v: dueSerial, t: 'n', s: dateStyle };
        ws[`H${rowIdx}`] = {
          v: overdueDays,
          t: 'n',
          f: `IF(AND(G${rowIdx}<>"",F${rowIdx}>0),MAX(0,TODAY()-G${rowIdx}),0)`,
          s: daysStyle
        };
      } else {
        ws[`G${rowIdx}`] = { v: '', t: 's', s: textStyle };
        ws[`H${rowIdx}`] = { v: '', t: 's', s: daysStyle };
      }

      rowIdx++;
    });

    const endDataRow = rowIdx - 1;
    // 1 blank row before party totals
    rowIdx++;

    const sumOpen = billsForParty.reduce((s, b) => s + (parseFloat(b.opening_amount) || parseFloat(b.total_amount) || parseFloat(b.pending_amount) || 0), 0);
    const sumPend = billsForParty.reduce((s, b) => {
      const o = parseFloat(b.opening_amount) || parseFloat(b.total_amount) || parseFloat(b.pending_amount) || 0;
      const p = (b.pending_amount !== undefined && b.pending_amount !== null && !isNaN(parseFloat(b.pending_amount))) ? parseFloat(b.pending_amount) : o;
      return s + p;
    }, 0);

    ws[`E${rowIdx}`] = {
      v: Number(sumOpen.toFixed(2)),
      t: 'n',
      f: `SUM(E${startDataRow}:E${endDataRow})`,
      s: totalAmtStyle
    };
    ws[`F${rowIdx}`] = {
      v: Number(sumPend.toFixed(2)),
      t: 'n',
      f: `SUM(F${startDataRow}:F${endDataRow})`,
      s: totalAmtStyle
    };
    rowIdx++;
  });

  const lastRow = Math.max(1, rowIdx - 1);
  ws['!ref'] = `A1:H${lastRow}`;
  ws['!cols'] = [
    { wch: 15 },
    { wch: 24 },
    { wch: 36 },
    { wch: 28 },
    { wch: 23 },
    { wch: 29 },
    { wch: 15 },
    { wch: 16 }
  ];

  return ws;
}

function buildTransactionRegisterSheet({
  rows = [],
  amountLabel = 'Amount Paid',
  isReceived = false
}) {
  const ws = {};
  const thinBorder = {
    top: { style: 'thin', color: { rgb: 'D1D5DB' } },
    bottom: { style: 'thin', color: { rgb: 'D1D5DB' } },
    left: { style: 'thin', color: { rgb: 'D1D5DB' } },
    right: { style: 'thin', color: { rgb: 'D1D5DB' } }
  };

  const headerStyle = {
    font: { name: 'Calibri', sz: 11, bold: true, color: { rgb: 'FFFFFF' } },
    fill: { fgColor: { rgb: '1F4E78' } },
    alignment: { horizontal: 'center', vertical: 'center' },
    border: thinBorder
  };

  const dateStyle = {
    font: { name: 'Calibri', sz: 10 },
    alignment: { horizontal: 'center', vertical: 'center' },
    numFmt: 'd-mmm-yy',
    border: thinBorder
  };

  const textStyle = {
    font: { name: 'Calibri', sz: 10 },
    alignment: { horizontal: 'left', vertical: 'center' },
    border: thinBorder
  };

  const amtStyle = {
    font: { name: 'Calibri', sz: 10 },
    alignment: { horizontal: 'right', vertical: 'center' },
    numFmt: '#,##0.00',
    border: thinBorder
  };

  const totalStyle = {
    font: { name: 'Calibri', sz: 10, bold: true },
    alignment: { horizontal: 'right', vertical: 'center' },
    numFmt: '#,##0.00',
    border: {
      top: { style: 'thin', color: { rgb: '111827' } },
      bottom: { style: 'double', color: { rgb: '111827' } }
    }
  };

  const headers = [
    'Date',
    'Voucher No',
    'Ref No/Invoice no',
    'Party name',
    'Site',
    'Payment Mode',
    amountLabel,
    'Remarks'
  ];
  headers.forEach((h, idx) => {
    const col = XLSX.utils.encode_col(idx);
    ws[`${col}1`] = { v: h, t: 's', s: headerStyle };
  });

  const sorted = [...(rows || [])].sort((a, b) => {
    const da = parseDateSafe(a.payment_date || a.date);
    const dbDate = parseDateSafe(b.payment_date || b.date);
    return (da ? da.getTime() : 0) - (dbDate ? dbDate.getTime() : 0);
  });

  let rowIdx = 2;
  let totalAmt = 0;
  sorted.forEach(item => {
    const dVal = item.payment_date || item.date || '';
    const dSerial = toExcelDate(dVal);
    if (dSerial !== null) {
      ws[`A${rowIdx}`] = { v: dSerial, t: 'n', s: dateStyle };
    } else {
      ws[`A${rowIdx}`] = { v: dVal, t: 's', s: { ...textStyle, alignment: { horizontal: 'center', vertical: 'center' } } };
    }

    const vNo = String(item.voucher_no || '').trim();
    const refNo = String(item.invoice_no || item.ref_no || '').trim();
    const party = String(item.party_name || item.supplier_name || item.customer_name || '').trim();
    const site = String(item.site || item.project_name || '—').trim();
    const mode = String(item.payment_mode || item.mode || '').trim();
    const amt = isReceived
      ? (parseFloat(item.amount_received) || parseFloat(item.amount) || 0)
      : (parseFloat(item.amount_paid) || parseFloat(item.amount) || 0);
    const notes = String(item.payment_notes || item.remarks || item.notes || '').trim();

    totalAmt += amt;

    ws[`B${rowIdx}`] = { v: vNo, t: 's', s: textStyle };
    ws[`C${rowIdx}`] = { v: refNo, t: 's', s: textStyle };
    ws[`D${rowIdx}`] = { v: party, t: 's', s: textStyle };
    ws[`E${rowIdx}`] = { v: site, t: 's', s: textStyle };
    ws[`F${rowIdx}`] = { v: mode, t: 's', s: textStyle };
    ws[`G${rowIdx}`] = { v: Number(amt.toFixed(2)), t: 'n', s: amtStyle };
    ws[`H${rowIdx}`] = { v: notes, t: 's', s: textStyle };
    rowIdx++;
  });

  if (sorted.length > 0) {
    const endDataRow = rowIdx - 1;
    rowIdx++;
    ws[`D${rowIdx}`] = { v: 'Total', t: 's', s: { font: { name: 'Calibri', sz: 10, bold: true }, alignment: { horizontal: 'right', vertical: 'center' } } };
    ws[`G${rowIdx}`] = {
      v: Number(totalAmt.toFixed(2)),
      t: 'n',
      f: `SUM(G2:G${endDataRow})`,
      s: totalStyle
    };
    rowIdx++;
  }

  const lastRow = Math.max(1, rowIdx - 1);
  ws['!ref'] = `A1:H${lastRow}`;
  ws['!cols'] = [
    { wch: 15 },
    { wch: 20 },
    { wch: 22 },
    { wch: 34 },
    { wch: 26 },
    { wch: 22 },
    { wch: 18 },
    { wch: 28 }
  ];

  return ws;
}

function generateOutstandingStatementWorkbook({
  payableList = [],
  receivableList = [],
  paidList = [],
  receivedList = [],
  groupName = 'Suppliers',
  from_date,
  to_date,
  branch,
  allSheets = true
}) {
  const wb = XLSX.utils.book_new();

  const rawSuppliers = (payableList || []).filter(p => !isContractorItem(p) && !isOthersItem(p));
  const rawContractors = (payableList || []).filter(p => isContractorItem(p));
  const rawOthers = (payableList || []).filter(p => isOthersItem(p));
  const rawReceivables = receivableList || [];

  // Sheet 1: Suppliers
  XLSX.utils.book_append_sheet(
    wb,
    buildTemplateOutstandingSheet({ bills: rawSuppliers, groupName: 'Suppliers', isReceivable: false }),
    'Suppliers'
  );

  // Sheet 2: Contractors & Sub Cont..
  XLSX.utils.book_append_sheet(
    wb,
    buildTemplateOutstandingSheet({ bills: rawContractors, groupName: 'Contractors & Sub Cont..', isReceivable: false }),
    'Contractors & Sub Cont..'
  );

  // Sheet 3: Others
  XLSX.utils.book_append_sheet(
    wb,
    buildTemplateOutstandingSheet({ bills: rawOthers, groupName: 'Others', isReceivable: false }),
    'Others'
  );

  // Sheet 4: Sundry Debtors (Receivables)
  XLSX.utils.book_append_sheet(
    wb,
    buildTemplateOutstandingSheet({ bills: rawReceivables, groupName: 'Sundry Debtors', isReceivable: true }),
    'Sundry Debtors'
  );

  // Sheet 5: Amount Paid
  XLSX.utils.book_append_sheet(
    wb,
    buildTransactionRegisterSheet({ rows: paidList, amountLabel: 'Amount Paid', isReceived: false }),
    'Amount Paid'
  );

  // Sheet 6: Amount Received
  XLSX.utils.book_append_sheet(
    wb,
    buildTransactionRegisterSheet({ rows: receivedList, amountLabel: 'Amount Received', isReceived: true }),
    'Amount Received'
  );

  return wb;
}

module.exports = {
  generateOutstandingStatementWorkbook,
  buildPendingBillsWorksheet,
  buildSundryDebtorsWorksheet,
  buildBankStatementWorksheet,
  formatTallyDate,
  toExcelDate,
  parseDateSafe,
  isContractorItem,
  isOthersItem
};
