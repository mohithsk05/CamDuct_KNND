const XLSX = require('xlsx');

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
  if (!dateInput || dateInput === 'Suppliers') return null;
  const str = String(dateInput).trim();
  const m = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  let year, month, day;
  if (m) {
    year = parseInt(m[1], 10);
    month = parseInt(m[2], 10) - 1;
    day = parseInt(m[3], 10);
  } else {
    const d = new Date(dateInput);
    if (isNaN(d.getTime())) return null;
    year = d.getFullYear();
    month = d.getMonth();
    day = d.getDate();
  }
  const utcDate = Date.UTC(year, month, day);
  const epoch = Date.UTC(1899, 11, 30);
  return Math.round((utcDate - epoch) / (24 * 60 * 60 * 1000));
}

/**
 * Parses a date input into a JavaScript Date object
 */
function parseDateSafe(dateInput) {
  if (!dateInput || dateInput === 'Suppliers') return null;
  const str = String(dateInput).trim();
  const m = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) {
    return new Date(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10));
  }
  const d = new Date(dateInput);
  return isNaN(d.getTime()) ? null : d;
}

/**
 * Generates an Outstanding Statement workbook in the exact format of Tally's Outstanding statement.xls
 * 
 * @param {Object} options
 * @param {Array} options.payableList - List of bills from accounts payable
 * @param {string} options.groupName - Display group name, defaults to 'Suppliers'
 * @param {string} options.from_date - Start date
 * @param {string} options.to_date - End date
 * @param {string} options.branch - Optional branch
 * @returns {XLSX.WorkBook}
 */
function generateOutstandingStatementWorkbook({
  payableList = [],
  groupName = 'Suppliers',
  from_date,
  to_date,
  branch
}) {
  const wb = XLSX.utils.book_new();

  // Filter valid payable bills
  const invalidPartyNames = ['total', 'sub total', 'grand total', 'contractors', 'others', ''];
  const validBills = payableList.filter(p => {
    const name = String(p.supplier_name || p.party_name || '').trim();
    if (!name || invalidPartyNames.includes(name.toLowerCase())) return false;
    const amt = Math.abs(parseFloat(p.pending_amount) || parseFloat(p.opening_amount) || 0);
    return amt > 0;
  });

  // Calculate overall date range for header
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

  // Reference date for overdue calculation (e.g., to_date or today or max date)
  const refDateObj = parseDateSafe(to_date) || (maxDate || new Date());

  // Group bills by party name
  const partyMap = {};
  validBills.forEach(b => {
    const party = String(b.supplier_name || b.party_name || 'Suppliers').trim();
    if (!partyMap[party]) partyMap[party] = [];
    partyMap[party].push(b);
  });

  const sortedParties = Object.keys(partyMap).sort((a, b) => a.localeCompare(b));

  const grid = [];
  const merges = [];

  // Row 0: Group : <groupName> ... <dateRangeLabel>
  grid.push([
    { v: 'Group :', t: 's', z: '@' },
    { v: groupName || 'Suppliers', t: 's', z: '@' },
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

  // Build rows per party
  sortedParties.forEach(party => {
    const bills = partyMap[party];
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

    bills.forEach((bill, billIdx) => {
      const openAmt = parseFloat(bill.opening_amount) || parseFloat(bill.pending_amount) || 0;
      const pendAmt = (bill.pending_amount !== undefined && bill.pending_amount !== null)
        ? parseFloat(bill.pending_amount)
        : openAmt;

      partyTotalOpening += openAmt;
      partyTotalPending += pendAmt;

      // Determine bill date
      const billDateStr = (bill.date && bill.date !== 'Suppliers') ? String(bill.date).split(' ')[0] : '';
      const billDateObj = parseDateSafe(billDateStr);
      const billExcelDate = billDateObj ? toExcelDate(billDateObj) : null;

      // Determine due date & overdue days
      const dueDaysSetting = parseInt(bill.due_days, 10);
      let dueDateObj = null;
      if (bill.due_date) {
        dueDateObj = parseDateSafe(bill.due_date);
      } else if (billDateObj) {
        dueDateObj = new Date(billDateObj.getTime());
        // Default credit period 30 days unless due_days specifies credit period
        const creditDays = (dueDaysSetting > 0 && dueDaysSetting < 365) ? dueDaysSetting : 30;
        dueDateObj.setDate(dueDateObj.getDate() + creditDays);
      }

      const dueExcelDate = dueDateObj ? toExcelDate(dueDateObj) : null;

      // Overdue calculation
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
        { v: openAmt, t: 'n', z: '#,##0.00 "Cr"' },
        { v: pendAmt, t: 'n', z: '#,##0.00 "Cr"' },
        dueExcelDate ? { v: dueExcelDate, t: 'n', z: 'd-mmm-yy' } : null,
        { v: overdueDaysStr, t: 's', z: '@' }
      ]);
      merges.push({ s: { r: billRowIdx, c: 2 }, e: { r: billRowIdx, c: 5 } });

      // Voucher row (e.g. Purchase voucher)
      const voucherRowIdx = grid.length;
      grid.push([
        billExcelDate ? { v: billExcelDate, t: 'n', z: 'd-mmm-yy' } : { v: '', t: 's', z: '@' },
        null,
        { v: bill.voucher_type || 'Purchase', t: 's', z: '@' },
        { v: String(bill.voucher_no || bill.si_no || (billIdx + 100)), t: 's', z: '@' },
        { v: openAmt, t: 'n', z: '#,##0.00 "Cr"' },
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
      { v: partyTotalOpening, t: 'n', z: '#,##0.00 "Cr"' },
      { v: partyTotalPending, t: 'n', z: '#,##0.00 "Cr"' },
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
    { v: grandTotalOpening, t: 'n', z: '#,##0.00 "Cr"' },
    { v: grandTotalPending, t: 'n', z: '#,##0.00 "Cr"' },
    { v: '', t: 's', z: '@' },
    { v: '', t: 's', z: '@' }
  ]);
  merges.push({ s: { r: grandTotalRowIdx, c: 2 }, e: { r: grandTotalRowIdx, c: 5 } });

  // Convert grid to worksheet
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
    { wch: 14 }, // Date
    { wch: 24 }, // Ref No
    { wch: 30 }, // Party Name / Voucher Type
    { wch: 14 }, // Voucher No
    { wch: 18 }, // Voucher Amount
    { wch: 8 },  // Spacer
    { wch: 18 }, // Opening Amount
    { wch: 18 }, // Pending Amount
    { wch: 14 }, // Due on
    { wch: 16 }  // Overdue by days
  ];

  XLSX.utils.book_append_sheet(wb, ws, groupName || 'Suppliers');
  return wb;
}

module.exports = {
  generateOutstandingStatementWorkbook,
  formatTallyDate,
  toExcelDate
};

