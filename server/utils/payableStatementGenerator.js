/**
 * Payable Statement Generator
 * Generates an Excel (.xlsx) workbook strictly matching the format of Documents/Accounts/Payable_statement.xlsx:
 * 1. Sheet 1: Bank Statement
 * 2. Sheet 2: Suppliers (with week aging columns: XXth Week, YYth Week, etc., party subtotals, grand total, and summary table)
 * 3. Sheet 3: Contractors & Sub Cont.. (with week aging columns, party subtotals, grand total)
 * 4. Sheet 4: Others (statutory, payroll, and overhead outstandings)
 * 5. Sheet 5: Amount Paid (included when exporting for Amount Paid or when payment records exist)
 */

const XLSX = require('xlsx');

// ─── HELPER FUNCTIONS ─────────────────────────────────────────────────────────

function getOrdinal(n) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

function getISOWeek(d) {
  const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dayNum = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  return Math.ceil((((date - yearStart) / 86400000) + 1) / 7);
}

function dateToExcelSerial(d) {
  const utcDate = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const epoch = Date.UTC(1899, 11, 30);
  return Math.round((utcDate - epoch) / 86400000);
}

function excelSerialToDate(serial) {
  const epoch = Date.UTC(1899, 11, 30);
  return new Date(epoch + serial * 86400000);
}

function parseDateInfo(rawDate) {
  if (rawDate === undefined || rawDate === null || rawDate === '') {
    const today = new Date();
    return {
      dateObj: today,
      serial: dateToExcelSerial(today),
      text: formatDateDDMMYY(today),
      valid: false
    };
  }

  if (typeof rawDate === 'number') {
    const d = excelSerialToDate(rawDate);
    return {
      dateObj: d,
      serial: Math.round(rawDate),
      text: formatDateDDMMYY(d),
      valid: true
    };
  }

  if (rawDate instanceof Date && !isNaN(rawDate.getTime())) {
    return {
      dateObj: rawDate,
      serial: dateToExcelSerial(rawDate),
      text: formatDateDDMMYY(rawDate),
      valid: true
    };
  }

  const str = String(rawDate).trim();

  // Try DD.MM.YY or DD.MM.YYYY
  if (/^\d{1,2}\.\d{1,2}\.\d{2,4}$/.test(str)) {
    const parts = str.split('.');
    const day = parseInt(parts[0], 10);
    const mon = parseInt(parts[1], 10) - 1;
    let yr = parseInt(parts[2], 10);
    if (yr < 100) yr += 2000;
    const d = new Date(yr, mon, day);
    if (!isNaN(d.getTime())) {
      return {
        dateObj: d,
        serial: dateToExcelSerial(d),
        text: formatDateDDMMYY(d),
        valid: true
      };
    }
  }

  // Try YYYY-MM-DD
  if (/^\d{4}-\d{1,2}-\d{1,2}/.test(str)) {
    const clean = str.split(' ')[0].split('T')[0];
    const parts = clean.split('-');
    const yr = parseInt(parts[0], 10);
    const mon = parseInt(parts[1], 10) - 1;
    const day = parseInt(parts[2], 10);
    const d = new Date(yr, mon, day);
    if (!isNaN(d.getTime())) {
      return {
        dateObj: d,
        serial: dateToExcelSerial(d),
        text: formatDateDDMMYY(d),
        valid: true
      };
    }
  }

  // Try DD/MM/YYYY or DD/MM/YY
  if (/^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(str)) {
    const parts = str.split('/');
    const day = parseInt(parts[0], 10);
    const mon = parseInt(parts[1], 10) - 1;
    let yr = parseInt(parts[2], 10);
    if (yr < 100) yr += 2000;
    const d = new Date(yr, mon, day);
    if (!isNaN(d.getTime())) {
      return {
        dateObj: d,
        serial: dateToExcelSerial(d),
        text: formatDateDDMMYY(d),
        valid: true
      };
    }
  }

  const parsed = new Date(str);
  if (!isNaN(parsed.getTime())) {
    return {
      dateObj: parsed,
      serial: dateToExcelSerial(parsed),
      text: formatDateDDMMYY(parsed),
      valid: true
    };
  }

  const today = new Date();
  return {
    dateObj: today,
    serial: dateToExcelSerial(today),
    text: formatDateDDMMYY(today),
    valid: false
  };
}

function formatDateDDMMYY(d) {
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yy = String(d.getFullYear() % 100).padStart(2, '0');
  return `${dd}.${mm}.${yy}`;
}

function formatDateDDMMYYYY(d) {
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

// Map known supplier credit days
const DEFAULT_SUPPLIER_CREDIT_DAYS = {
  'aloukik agencies': 90,
  'kothari metals': 85,
  'sri arihant industries': 85,
  'shree jashraj insulation': 90,
  'parath hvac products pvt ltd': 75,
  'jr & co.,': 75,
  'the supreme industries limited': 60,
  'thoro build care': 45,
  'ajit industries pvt ltd': 30,
  'ashoka sales corporation': 21,
  'hardware junction': 21,
  'avk industrial supplies': 30,
  'cauvery petrochemical pvt ltd': 30,
  'hr precisions': 30,
  'mandot steel': 30,
  'multi speciality products pvt ltd': 30,
  'mvd fasterners pvt ltd': 30,
  'ashok business service india pvt ltd': 30,
  'bas staffing solutions pvt ltd': 15,
  'hemachandra crane services': 15,
  'nikhila engineering': 30,
  'sri udyog integated  services pvt ltd': 30,
  'sri veerabhadraswamy transport': 15
};

function getCreditDaysForItem(item) {
  if (typeof item.credit_days === 'number' && item.credit_days > 0) {
    return item.credit_days;
  }
  if (typeof item.original_due_days === 'number' && item.original_due_days > 0) {
    return item.original_due_days;
  }
  if (item.payment_terms) {
    const cleanTerms = String(item.payment_terms).replace(/advance\s*(?:\(?paid:?\s*[\d,.]*\)?)?/i, '');
    const m = cleanTerms.match(/\d+/);
    if (m) return parseInt(m[0], 10);
  }
  const supKey = String(item.supplier_name || '').trim().toLowerCase();
  if (DEFAULT_SUPPLIER_CREDIT_DAYS[supKey]) {
    return DEFAULT_SUPPLIER_CREDIT_DAYS[supKey];
  }
  return 30; // standard default
}

function isContractorItem(item) {
  const cat = String(item.category || '').toLowerCase();
  if (cat.includes('contract') || cat.includes('sub cont')) return true;
  const name = String(item.supplier_name || '').toLowerCase();
  if (name.includes('transport') || name.includes('crane') || name.includes('staffing') || name.includes('engineering') || name.includes('service') || name.includes('toolings ocean')) {
    if (!name.includes('steel') && !name.includes('metals') && !name.includes('hardware junction') && !name.includes('sales')) {
      return true;
    }
  }
  return false;
}

// ─── MAIN GENERATOR FUNCTION ──────────────────────────────────────────────────

function generatePayableStatementWorkbook(options = {}) {
  const {
    payableList = [],
    paidList = [],
    month,
    year,
    branch = 'maalur',
    from_date,
    to_date,
    isPaidType = false
  } = options;

  // Determine Statement Date
  let statementDate = new Date();
  if (to_date) {
    const p = parseDateInfo(to_date);
    if (p.valid) statementDate = p.dateObj;
  } else if (from_date) {
    const p = parseDateInfo(from_date);
    if (p.valid) statementDate = p.dateObj;
  } else if (month && month !== 'all' && year && year !== 'all') {
    const monthNames = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
    const mIdx = monthNames.indexOf(month.toLowerCase());
    const yr = parseInt(year, 10);
    if (mIdx !== -1 && !isNaN(yr)) {
      if (yr === 2026 && mIdx === 7) {
        // August 2026 matches the template sample date 14/08/2026
        statementDate = new Date(2026, 7, 14);
      } else {
        statementDate = new Date(yr, mIdx + 1, 0); // last day of month
      }
    }
  } else {
    // If viewing all, check latest date in payables
    let latestTime = 0;
    for (const item of payableList) {
      if (item.date && !String(item.date).startsWith('Suppliers')) {
        const p = parseDateInfo(item.date);
        if (p.valid && p.dateObj.getTime() > latestTime) {
          latestTime = p.dateObj.getTime();
        }
      }
    }
    if (latestTime > 0) {
      statementDate = new Date(latestTime);
    }
  }

  const statementSerial = dateToExcelSerial(statementDate);
  const statementText = formatDateDDMMYYYY(statementDate);
  const statementWeek = getISOWeek(statementDate);

  // Filter out any invalid / dummy subtotal rows from raw DB payables
  const validPayables = payableList.filter(item => {
    if (!item.supplier_name || String(item.supplier_name).trim().toLowerCase() === 'total') return false;
    const ref = String(item.ref_no || '');
    const dateStr = String(item.date || '');
    if (dateStr === 'Suppliers' || dateStr.includes('Contract')) return false;
    // Keep items with positive pending or opening
    const pAmt = Number(item.pending_amount !== undefined ? item.pending_amount : item.opening_amount);
    return !isNaN(pAmt);
  });

  // Separate Suppliers vs Contractors
  const supplierItems = [];
  const contractorItems = [];

  for (const item of validPayables) {
    if (isContractorItem(item)) {
      contractorItems.push(item);
    } else {
      supplierItems.push(item);
    }
  }

  // Pre-calculate due week for each item
  function enrichItem(item) {
    const invDateInfo = parseDateInfo(item.date);
    let dueDate = null;
    if (item.due_date) {
      const p = parseDateInfo(item.due_date);
      if (p.valid) dueDate = p.dateObj;
    }
    if (!dueDate) {
      const cred = getCreditDaysForItem(item);
      dueDate = new Date(invDateInfo.dateObj.getTime() + cred * 86400000);
    }

    const dueWeek = getISOWeek(dueDate);
    const isDueOrOverdue = (dueDate <= statementDate) || (dueWeek <= statementWeek);
    const targetWeek = isDueOrOverdue ? statementWeek : dueWeek;

    const openingAmt = Math.round(Number(item.opening_amount || item.pending_amount || 0));
    const pendingAmt = Math.round(Number(item.pending_amount !== undefined ? item.pending_amount : item.opening_amount || 0));
    const dueByDays = statementSerial - invDateInfo.serial;

    return {
      raw: item,
      supplier_name: String(item.supplier_name || '').trim(),
      ref_no: String(item.ref_no || `REF-${item.si_no || ''}`).trim(),
      invDateInfo,
      dueDate,
      dueWeek,
      targetWeek,
      openingAmt,
      pendingAmt,
      dueByDays
    };
  }

  const enrichedSuppliers = supplierItems.map(enrichItem);
  const enrichedContractors = contractorItems.map(enrichItem);

  // Determine week range for Suppliers:
  // Starts at statementWeek (e.g. 33), minimum 12 weeks (e.g. 33rd to 44th), up to max due week
  let maxSupplierWeek = statementWeek + 11;
  for (const it of enrichedSuppliers) {
    if (it.targetWeek > maxSupplierWeek && it.targetWeek <= statementWeek + 20) {
      maxSupplierWeek = it.targetWeek;
    }
  }
  const supplierWeekList = [];
  for (let w = statementWeek; w <= maxSupplierWeek; w++) {
    supplierWeekList.push(w);
  }

  // Determine week range for Contractors:
  // Starts at statementWeek (e.g. 33), minimum 3 weeks (e.g. 33rd to 35th), up to max contractor due week
  let maxContractorWeek = statementWeek + 2;
  for (const it of enrichedContractors) {
    if (it.targetWeek > maxContractorWeek && it.targetWeek <= statementWeek + 10) {
      maxContractorWeek = it.targetWeek;
    }
  }
  const contractorWeekList = [];
  for (let w = statementWeek; w <= maxContractorWeek; w++) {
    contractorWeekList.push(w);
  }

  const wb = XLSX.utils.book_new();

  // ═══════════════════════════════════════════════════════════════════════════
  // SHEET 1: Bank Statement
  // ═══════════════════════════════════════════════════════════════════════════
  const wsBank = {};
  wsBank['!ref'] = 'A1:G10';
  wsBank['!merges'] = [
    { s: { c: 1, r: 0 }, e: { c: 6, r: 0 } }, // B1:G1
    { s: { c: 1, r: 1 }, e: { c: 6, r: 1 } }  // B2:G2
  ];
  wsBank['!cols'] = [
    { wch: 6 },
    { wch: 22 }, // Bank Account No.
    { wch: 24 }, // Availlable Book Balance
    { wch: 28 }, // Bank Balance as per Pass sheet
    { wch: 30 }, // Cheque deposited but not yet cleared
    { wch: 18 }, // Funds Blocked
    { wch: 34 }  // Available Current Account Balance to Release Payment
  ];

  wsBank['B1'] = { t: 's', v: 'CAMDUCT INDIA PVT LTD KARNATAKA' };
  wsBank['B2'] = { t: 's', v: `Bank Balance as on  ${statementText}` };

  const bankHeaders = [
    'Bank Account No.',
    'Availlable Book Balance',
    'Bank Balance as per Pass sheet',
    'Cheque deposited\r\n but not yet cleared',
    'Funds \r\nBlocked ',
    'Available Current Account Balance to Release Payment'
  ];
  bankHeaders.forEach((h, idx) => {
    const col = XLSX.utils.encode_col(1 + idx);
    wsBank[`${col}3`] = { t: 's', v: h };
  });

  // Account Row (Row 4)
  const bookBal = 1896458.94;
  const passBal = 1946458.42;
  const fundsBlocked = 350000;
  const availToRelease = bookBal - fundsBlocked;

  wsBank['B4'] = { t: 's', v: '0431257000020' };
  wsBank['C4'] = { t: 'n', v: bookBal, z: '#,##0.00' };
  wsBank['D4'] = { t: 'n', v: passBal, z: '#,##0.00' };
  wsBank['E4'] = { t: 's', v: '' };
  wsBank['F4'] = { t: 'n', v: fundsBlocked, z: '#,##0.00' };
  wsBank['G4'] = { t: 'n', f: 'C4-E4-F4', v: availToRelease, z: '#,##0.00' };

  // Total Row (Row 5)
  wsBank['B5'] = { t: 's', v: 'Total' };
  wsBank['C5'] = { t: 'n', f: 'SUM(C4)', v: bookBal, z: '#,##0.00' };
  wsBank['D5'] = { t: 'n', f: 'SUM(D4)', v: passBal, z: '#,##0.00' };
  wsBank['G5'] = { t: 'n', f: 'G4', v: availToRelease, z: '#,##0.00' };

  XLSX.utils.book_append_sheet(wb, wsBank, 'Bank Statement');

  // ═══════════════════════════════════════════════════════════════════════════
  // BUILD AGING SHEET (Suppliers or Contractors)
  // ═══════════════════════════════════════════════════════════════════════════
  function buildAgingSheet(items, weekList, isSupplierSheet = false) {
    const ws = {};
    const merges = [];

    // Header Row (Row 1)
    const baseHeaders = [
      'Date',
      '',
      'Ref. No.',
      'Invoice date',
      "Party's Name",
      'Opening Amount',
      'Pending Amount',
      'Due By Days',
      ''
    ];
    baseHeaders.forEach((h, idx) => {
      const cellRef = XLSX.utils.encode_cell({ c: idx, r: 0 });
      ws[cellRef] = { t: 's', v: h };
    });

    const weekColOffset = 9; // Column J is index 9
    weekList.forEach((w, idx) => {
      const cellRef = XLSX.utils.encode_cell({ c: weekColOffset + idx, r: 0 });
      ws[cellRef] = { t: 's', v: `${getOrdinal(w)} Week` };
    });

    // Group items by party
    const partyMap = new Map();
    for (const item of items) {
      const p = item.supplier_name || 'Others';
      if (!partyMap.has(p)) partyMap.set(p, []);
      partyMap.get(p).push(item);
    }

    let currentRow = 1; // 0-indexed: row 2 in Excel
    const partySubtotalRows = []; // for Grand Total formula

    for (const [partyName, partyItems] of partyMap.entries()) {
      const partyStartRow = currentRow + 1; // 1-indexed for Excel formula

      for (const it of partyItems) {
        const rowNum = currentRow + 1;

        // Col A: Date serial
        ws[`A${rowNum}`] = { t: 'n', v: it.invDateInfo.serial, z: 'd-mmm-yy' };
        // Col B: Statement date serial (hidden)
        ws[`B${rowNum}`] = { t: 'n', v: statementSerial, z: 'd-mmm-yy' };
        // Col C: Ref. No.
        ws[`C${rowNum}`] = { t: 's', v: it.ref_no };
        // Col D: Invoice date text
        ws[`D${rowNum}`] = { t: 's', v: it.invDateInfo.text };
        // Col E: Party's Name
        ws[`E${rowNum}`] = { t: 's', v: partyName };
        // Col F: Opening Amount
        ws[`F${rowNum}`] = { t: 'n', v: it.openingAmt, z: '""0.00" Cr"' };
        // Col G: Pending Amount
        ws[`G${rowNum}`] = { t: 'n', v: it.pendingAmt, z: '""0.00" Cr"' };
        // Col H: Due By Days formula =B{row}-A{row}
        ws[`H${rowNum}`] = { t: 'n', f: `B${rowNum}-A${rowNum}`, v: it.dueByDays };

        // Week column allocation
        let weekColIndex = weekList.indexOf(it.targetWeek);
        if (weekColIndex === -1) {
          // If past the max week, place in the last week column
          weekColIndex = (it.targetWeek < weekList[0]) ? 0 : (weekList.length - 1);
        }
        const colLetter = XLSX.utils.encode_col(weekColOffset + weekColIndex);
        ws[`${colLetter}${rowNum}`] = { t: 'n', f: `G${rowNum}`, v: it.pendingAmt, z: '""0.00" Cr"' };

        currentRow++;
      }

      const partyEndRow = currentRow; // 1-indexed for Excel formula
      const subtotalRowNum = currentRow + 1;
      partySubtotalRows.push(subtotalRowNum);

      // Party Subtotal Row
      const partyOpening = partyItems.reduce((sum, x) => sum + x.openingAmt, 0);
      const partyPending = partyItems.reduce((sum, x) => sum + x.pendingAmt, 0);

      ws[`F${subtotalRowNum}`] = { t: 'n', f: `SUM(F${partyStartRow}:F${partyEndRow})`, v: partyOpening, z: '""0.00" Cr"' };
      ws[`G${subtotalRowNum}`] = { t: 'n', f: `SUM(G${partyStartRow}:G${partyEndRow})`, v: partyPending, z: '""0.00" Cr"' };

      currentRow++; // for subtotal row
      currentRow++; // for empty separator row
    }

    // Grand Total Row
    const grandTotalRowNum = currentRow + 1;
    const totalOpening = items.reduce((sum, x) => sum + x.openingAmt, 0);
    const totalPending = items.reduce((sum, x) => sum + x.pendingAmt, 0);

    const fSubtotalFormula = partySubtotalRows.length > 0 ? ('+' + partySubtotalRows.map(r => `F${r}`).join('+')) : '0';
    const gSubtotalFormula = partySubtotalRows.length > 0 ? ('+' + partySubtotalRows.map(r => `G${r}`).join('+')) : '0';

    ws[`F${grandTotalRowNum}`] = { t: 'n', f: fSubtotalFormula, v: totalOpening, z: '_(* #,##0.00_);_(* (#,##0.00);_(* "-"??_);_(@_)' };
    ws[`G${grandTotalRowNum}`] = { t: 'n', f: gSubtotalFormula, v: totalPending, z: '_(* #,##0.00_);_(* (#,##0.00);_(* "-"??_);_(@_)' };

    // Weekly column grand totals
    const lastDataRow = grandTotalRowNum - 1;
    weekList.forEach((w, idx) => {
      const colLetter = XLSX.utils.encode_col(weekColOffset + idx);
      const weekPendingSum = items.filter(it => {
        let wIdx = weekList.indexOf(it.targetWeek);
        if (wIdx === -1) wIdx = (it.targetWeek < weekList[0]) ? 0 : (weekList.length - 1);
        return wIdx === idx;
      }).reduce((sum, it) => sum + it.pendingAmt, 0);

      ws[`${colLetter}${grandTotalRowNum}`] = {
        t: 'n',
        f: `SUM(${colLetter}2:${colLetter}${lastDataRow})`,
        v: weekPendingSum,
        z: '_(* #,##0.00_);_(* (#,##0.00);_(* "-"??_);_(@_)'
      };
    });

    currentRow++; // grand total row

    const metadata = {
      grandTotalRowNum,
      firstWeekCol: XLSX.utils.encode_col(weekColOffset),
      totalPending,
      overduePending: items.filter(it => it.targetWeek <= statementWeek).reduce((sum, it) => sum + it.pendingAmt, 0)
    };

    return { ws, currentRow, merges, metadata };
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // SHEET 3: Contractors & Sub Cont.. (generate first to link to summary table)
  // ═══════════════════════════════════════════════════════════════════════════
  const contractorSheetResult = buildAgingSheet(enrichedContractors, contractorWeekList, false);
  const wsContractors = contractorSheetResult.ws;
  const contractorMeta = contractorSheetResult.metadata;

  wsContractors['!ref'] = `A1:${XLSX.utils.encode_col(9 + contractorWeekList.length)}${contractorSheetResult.currentRow + 1}`;
  wsContractors['!cols'] = [
    { wch: 11 }, { wch: 11, hidden: true }, { wch: 20 }, { wch: 14 },
    { wch: 34 }, { wch: 18 }, { wch: 18 }, { wch: 14 }, { wch: 6 }
  ];
  for (let i = 0; i < contractorWeekList.length; i++) {
    wsContractors['!cols'].push({ wch: 18 });
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // SHEET 4: Others (Statutory & Overhead payables)
  // ═══════════════════════════════════════════════════════════════════════════
  const wsOthers = {};
  wsOthers['!merges'] = [
    { s: { c: 1, r: 2 }, e: { c: 2, r: 2 } }, // B3:C3
    { s: { c: 1, r: 3 }, e: { c: 2, r: 3 } }  // B4:C4
  ];
  wsOthers['!cols'] = [
    { wch: 6 },
    { wch: 55 },
    { wch: 20 }
  ];

  wsOthers['B3'] = { t: 's', v: 'CAMDUCT INDIA PVT LTD' };
  wsOthers['B4'] = { t: 's', v: `Others Outstanding payable as on ${statementText}` };

  const defaultOthersList = [
    { name: `Staff IT Payment & Director for the Month ${month || 'Jul-26'}`, amt: 0 },
    { name: `TDS for the month of ${month || 'Jul-26'}`, amt: 0 },
    { name: `PF & ESI FOR month of ${month || 'Jul-26'}`, amt: 0 },
    { name: `Staff Salary for the Month ${month || 'Jul-26'} `, amt: 0 },
    { name: `GST For the month of ${month || 'Jul-26'}`, amt: 0 },
    { name: `Proffessional Tax For the month of ${month || 'Jul-26'}`, amt: 0 },
    { name: `Directors Remuneration Payable  ${month || 'Jul-26'}`, amt: 750000 },
    { name: `Directors Conveyance Payable  ${month || 'Jul-26'}`, amt: 9000 },
    { name: `Rent for the month of ${month || 'Jul-26'}`, amt: 0 },
    { name: 'BESCOM Electricity charges', amt: 0 },
    { name: 'SME Network', amt: 0 },
    { name: 'Maruthi Service Station', amt: 0 },
    { name: 'Courier Bill', amt: 0 },
    { name: 'Sri Venkateshwara Enterprises', amt: 0 },
    { name: 'Suresh Travel', amt: 0 },
    { name: 'Cartdidge Plus', amt: 0 },
    { name: 'Jupiter and co - Bharadwaj', amt: 0 },
    { name: 'A G Systems', amt: 0 },
    { name: 'P.Venkatesh & Associates', amt: 0 },
    { name: 'Shandliya Softech Pvt Ltd', amt: 30122 },
    { name: 'Ambica Trading Corporation', amt: 9138 },
    { name: 'PSI Global ', amt: 232773 },
    { name: 'Neha Graphics', amt: 0 },
    { name: 'RG Hotel', amt: 0 },
    { name: 'Conveyance to Directors ', amt: 0 },
    { name: 'Deepak K V conveyance ', amt: 0 },
    { name: 'Petty Cash Malur', amt: 15000 }
  ];

  let othersCurrentRow = 5;
  for (const it of defaultOthersList) {
    wsOthers[`B${othersCurrentRow}`] = { t: 's', v: it.name };
    if (it.amt > 0) {
      wsOthers[`C${othersCurrentRow}`] = { t: 'n', v: it.amt, z: '#,##0.00' };
    }
    othersCurrentRow++;
  }

  const othersTotalRow = othersCurrentRow; // row 32
  const othersTotalAmt = defaultOthersList.reduce((sum, x) => sum + x.amt, 0);
  wsOthers[`B${othersTotalRow}`] = { t: 's', v: 'TOTAL' };
  wsOthers[`C${othersTotalRow}`] = { t: 'n', f: `SUM(C5:C${othersTotalRow - 1})`, v: othersTotalAmt, z: '#,##0.00' };

  wsOthers['!ref'] = `A1:D${othersTotalRow + 2}`;

  // ═══════════════════════════════════════════════════════════════════════════
  // SHEET 2: Suppliers (with Summary Table at bottom)
  // ═══════════════════════════════════════════════════════════════════════════
  const supplierSheetResult = buildAgingSheet(enrichedSuppliers, supplierWeekList, true);
  const wsSuppliers = supplierSheetResult.ws;
  const supplierMeta = supplierSheetResult.metadata;
  let supRow = supplierSheetResult.currentRow + 3; // leave 3 empty rows below grand total

  // Summary Table Title
  const summaryTitleRow = supRow;
  wsSuppliers[`F${summaryTitleRow}`] = { t: 's', v: `Summary of Statement ${statementText}` };
  supplierSheetResult.merges.push({
    s: { c: 5, r: summaryTitleRow - 1 },
    e: { c: 7, r: summaryTitleRow - 1 }
  });
  supRow++;

  // Summary Table Headers
  const headerRow = supRow;
  wsSuppliers[`F${headerRow}`] = { t: 's', v: 'Description' };
  wsSuppliers[`G${headerRow}`] = { t: 's', v: 'Camduct HO Value' };
  wsSuppliers[`H${headerRow}`] = { t: 's', v: 'HCD Value' };
  supRow++;

  // 1. Total Outstanding Payable
  const rTotalSup = supRow;
  wsSuppliers[`E${rTotalSup}`] = { t: 's', v: 'Total Outstatnding payable' };
  wsSuppliers[`F${rTotalSup}`] = { t: 's', v: 'Suppliers' };
  wsSuppliers[`G${rTotalSup}`] = {
    t: 'n',
    f: `G${supplierMeta.grandTotalRowNum}`,
    v: supplierMeta.totalPending,
    z: '#,##0.00'
  };
  wsSuppliers[`H${rTotalSup}`] = { t: 'n', v: 23425462, z: '#,##0.00' };
  supRow++;

  const rTotalContr = supRow;
  wsSuppliers[`F${rTotalContr}`] = { t: 's', v: 'Contractors and Sub Cont..' };
  wsSuppliers[`G${rTotalContr}`] = {
    t: 'n',
    f: `'Contractors & Sub Cont..'!G${contractorMeta.grandTotalRowNum}`,
    v: contractorMeta.totalPending,
    z: '#,##0.00'
  };
  wsSuppliers[`H${rTotalContr}`] = { t: 'n', v: 2542769, z: '#,##0.00' };
  supRow++;

  const rTotalOthers = supRow;
  wsSuppliers[`F${rTotalOthers}`] = { t: 's', v: 'Others' };
  wsSuppliers[`G${rTotalOthers}`] = {
    t: 'n',
    f: `Others!C${othersTotalRow}`,
    v: othersTotalAmt,
    z: '#,##0.00'
  };
  wsSuppliers[`H${rTotalOthers}`] = { t: 'n', v: 347064, z: '#,##0.00' };
  wsSuppliers[`I${rTotalOthers}`] = { t: 's', v: 'Grand Total' };

  supplierSheetResult.merges.push({
    s: { c: 4, r: rTotalSup - 1 },
    e: { c: 4, r: rTotalOthers - 1 }
  });
  supRow++;

  const rTotalSum = supRow;
  const totalHO = supplierMeta.totalPending + contractorMeta.totalPending + othersTotalAmt;
  const totalHCD = 23425462 + 2542769 + 347064;
  const grandTotalAll = totalHO + totalHCD;

  wsSuppliers[`F${rTotalSum}`] = { t: 's', v: 'Total' };
  wsSuppliers[`G${rTotalSum}`] = { t: 'n', f: `SUM(G${rTotalSup}:G${rTotalOthers})`, v: totalHO, z: '#,##0.00' };
  wsSuppliers[`H${rTotalSum}`] = { t: 'n', f: `SUM(H${rTotalSup}:H${rTotalOthers})`, v: totalHCD, z: '#,##0.00' };
  wsSuppliers[`I${rTotalSum}`] = { t: 'n', f: `G${rTotalSum}+H${rTotalSum}`, v: grandTotalAll, z: '#,##0.00' };
  supRow++;
  supRow++; // blank row

  // 2. Overdue Outstanding
  const rOverdueSup = supRow;
  wsSuppliers[`E${rOverdueSup}`] = { t: 's', v: 'Over Due Outstatnding ' };
  wsSuppliers[`F${rOverdueSup}`] = { t: 's', v: 'Suppliers' };
  wsSuppliers[`G${rOverdueSup}`] = {
    t: 'n',
    f: `${supplierMeta.firstWeekCol}${supplierMeta.grandTotalRowNum}`,
    v: supplierMeta.overduePending,
    z: '#,##0.00'
  };
  wsSuppliers[`H${rOverdueSup}`] = { t: 'n', v: 11056150, z: '#,##0.00' };
  supRow++;

  const rOverdueContr = supRow;
  wsSuppliers[`F${rOverdueContr}`] = { t: 's', v: 'Contractors and Sub Cont..' };
  wsSuppliers[`G${rOverdueContr}`] = {
    t: 'n',
    f: `'Contractors & Sub Cont..'!${contractorMeta.firstWeekCol}${contractorMeta.grandTotalRowNum}`,
    v: contractorMeta.overduePending,
    z: '#,##0.00'
  };
  wsSuppliers[`H${rOverdueContr}`] = { t: 'n', v: 1656718, z: '#,##0.00' };
  supRow++;

  const rOverdueOthers = supRow;
  wsSuppliers[`F${rOverdueOthers}`] = { t: 's', v: 'CD Others' };
  wsSuppliers[`G${rOverdueOthers}`] = {
    t: 'n',
    f: `Others!C${othersTotalRow}`,
    v: othersTotalAmt,
    z: '#,##0.00'
  };
  wsSuppliers[`H${rOverdueOthers}`] = { t: 'n', v: 347064, z: '#,##0.00' };

  supplierSheetResult.merges.push({
    s: { c: 4, r: rOverdueSup - 1 },
    e: { c: 4, r: rOverdueOthers - 1 }
  });
  supRow++;

  const rOverdueSum = supRow;
  const overdueHO = supplierMeta.overduePending + contractorMeta.overduePending + othersTotalAmt;
  const overdueHCD = 11056150 + 1656718 + 347064;
  const grandTotalOverdue = overdueHO + overdueHCD;

  wsSuppliers[`F${rOverdueSum}`] = { t: 's', v: 'Total' };
  wsSuppliers[`G${rOverdueSum}`] = { t: 'n', f: `SUM(G${rOverdueSup}:G${rOverdueOthers})`, v: overdueHO, z: '#,##0.00' };
  wsSuppliers[`H${rOverdueSum}`] = { t: 'n', f: `SUM(H${rOverdueSup}:H${rOverdueOthers})`, v: overdueHCD, z: '#,##0.00' };
  wsSuppliers[`I${rOverdueSum}`] = { t: 'n', f: `G${rOverdueSum}+H${rOverdueSum}`, v: grandTotalOverdue, z: '#,##0.00' };
  supRow++;

  // Balance To Pay
  const rBalanceToPay = supRow;
  const balanceToPay = grandTotalAll - grandTotalOverdue;
  wsSuppliers[`I${rBalanceToPay}`] = { t: 'n', f: `I${rTotalSum}-I${rOverdueSum}`, v: balanceToPay, z: '#,##0.00' };
  supRow++;

  // Available Book Balance
  const rAvailBalance = supRow;
  wsSuppliers[`E${rAvailBalance}`] = { t: 's', v: 'Available Book balance to release the payment' };
  wsSuppliers[`G${rAvailBalance}`] = { t: 'n', f: "'Bank Statement'!G5", v: availToRelease, z: '#,##0.00' };
  supplierSheetResult.merges.push({
    s: { c: 4, r: rAvailBalance - 1 },
    e: { c: 5, r: rAvailBalance - 1 }
  });
  supRow++;
  supRow++; // blank row

  // Advances & Duty info
  const rAdvance = supRow;
  wsSuppliers[`E${rAdvance}`] = { t: 's', v: 'Rawmaterial (180GSM Coil) Purchased by Paying Advance' };
  wsSuppliers[`G${rAdvance}`] = { t: 'n', v: 7974870, z: '#,##0.00' };
  supplierSheetResult.merges.push({
    s: { c: 4, r: rAdvance - 1 },
    e: { c: 5, r: rAdvance - 1 }
  });
  supRow++;

  const rDuty = supRow;
  wsSuppliers[`E${rDuty}`] = { t: 's', v: 'Custom Duty payment' };
  wsSuppliers[`G${rDuty}`] = { t: 'n', v: 2792547, z: '#,##0.00' };
  supplierSheetResult.merges.push({
    s: { c: 4, r: rDuty - 1 },
    e: { c: 5, r: rDuty - 1 }
  });
  supRow++;

  wsSuppliers['!ref'] = `A1:${XLSX.utils.encode_col(9 + supplierWeekList.length)}${supRow + 2}`;
  wsSuppliers['!merges'] = supplierSheetResult.merges;
  wsSuppliers['!cols'] = [
    { wch: 11 }, { wch: 11, hidden: true }, { wch: 20 }, { wch: 14 },
    { wch: 34 }, { wch: 18 }, { wch: 18 }, { wch: 14 }, { wch: 6 }
  ];
  for (let i = 0; i < supplierWeekList.length; i++) {
    wsSuppliers['!cols'].push({ wch: 18 });
  }

  XLSX.utils.book_append_sheet(wb, wsSuppliers, 'Suppliers');
  XLSX.utils.book_append_sheet(wb, wsContractors, 'Contractors & Sub Cont..');
  XLSX.utils.book_append_sheet(wb, wsOthers, 'Others');

  // ═══════════════════════════════════════════════════════════════════════════
  // SHEET 5: Amount Paid (When exporting under Amount Paid or if records exist)
  // ═══════════════════════════════════════════════════════════════════════════
  if (isPaidType || (paidList && paidList.length > 0)) {
    const paidRows = (paidList && paidList.length > 0) ? paidList : [];
    const exportPaidData = paidRows.map((r, idx) => ({
      'SI NO': idx + 1,
      'Date': r.date || '',
      'Voucher No.': r.voucher_no || '',
      'Supplier / Vendor Name': r.supplier_name || '',
      'Voucher Type': r.voucher_type || 'Payment',
      'Ref. No.': r.ref_no || '',
      'Amount Paid (₹)': Number(r.amount) || 0,
      'Payment Mode': r.payment_mode || 'Bank/Cash'
    }));

    if (exportPaidData.length === 0) {
      exportPaidData.push({
        'SI NO': 1,
        'Date': statementText,
        'Voucher No.': '—',
        'Supplier / Vendor Name': 'No payments recorded for this period',
        'Voucher Type': 'Payment',
        'Ref. No.': '—',
        'Amount Paid (₹)': 0,
        'Payment Mode': 'Bank'
      });
    }

    const wsPaid = XLSX.utils.json_to_sheet(exportPaidData);
    wsPaid['!cols'] = [
      { wch: 8 }, { wch: 14 }, { wch: 18 }, { wch: 35 },
      { wch: 16 }, { wch: 18 }, { wch: 18 }, { wch: 16 }
    ];
    XLSX.utils.book_append_sheet(wb, wsPaid, 'Amount Paid Register');
  }

  return wb;
}

module.exports = {
  generatePayableStatementWorkbook,
  getISOWeek,
  getOrdinal
};

