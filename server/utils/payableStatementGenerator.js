/**
 * Payable Statement Generator
 * Generates an Excel (.xlsx) workbook matching the exact Payable Statement template:
 * Date | Ref No | Invoice date | Party name | Opening amount | Pending amount | Due by days | (blank) | {n}th Week | {n+1}th Week | ...
 *
 * - Groups all live payables by company (Party name) with NO hardcoded/random companies
 * - Shows cumulative subtotal row per company (s+t+u, d+e+f, and weekly payment totals)
 * - Updates Due by days in real time (TODAY()-Date)
 * - Tracks partial/full payments across actual ISO week numbers of the year
 * - Includes full Excel cell colors and border thicknesses via xlsx-js-style
 */

const XLSX = require('xlsx-js-style');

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

function formatDateDDMMYY(d) {
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yy = String(d.getFullYear() % 100).padStart(2, '0');
  return `${dd}.${mm}.${yy}`;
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

  if (/^\d{1,2}\.\d{1,2}\.\d{2,4}$/.test(str)) {
    const parts = str.split('.');
    const day = parseInt(parts[0], 10);
    const mon = parseInt(parts[1], 10) - 1;
    let yr = parseInt(parts[2], 10);
    if (yr < 100) yr += 2000;
    const d = new Date(yr, mon, day);
    if (!isNaN(d.getTime())) {
      return { dateObj: d, serial: dateToExcelSerial(d), text: formatDateDDMMYY(d), valid: true };
    }
  }

  if (/^\d{4}-\d{1,2}-\d{1,2}/.test(str)) {
    const clean = str.split(' ')[0].split('T')[0];
    const parts = clean.split('-');
    const yr = parseInt(parts[0], 10);
    const mon = parseInt(parts[1], 10) - 1;
    const day = parseInt(parts[2], 10);
    const d = new Date(yr, mon, day);
    if (!isNaN(d.getTime())) {
      return { dateObj: d, serial: dateToExcelSerial(d), text: formatDateDDMMYY(d), valid: true };
    }
  }

  if (/^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(str)) {
    const parts = str.split('/');
    const day = parseInt(parts[0], 10);
    const mon = parseInt(parts[1], 10) - 1;
    let yr = parseInt(parts[2], 10);
    if (yr < 100) yr += 2000;
    const d = new Date(yr, mon, day);
    if (!isNaN(d.getTime())) {
      return { dateObj: d, serial: dateToExcelSerial(d), text: formatDateDDMMYY(d), valid: true };
    }
  }

  const parsed = new Date(str);
  if (!isNaN(parsed.getTime())) {
    return { dateObj: parsed, serial: dateToExcelSerial(parsed), text: formatDateDDMMYY(parsed), valid: true };
  }

  const today = new Date();
  return { dateObj: today, serial: dateToExcelSerial(today), text: formatDateDDMMYY(today), valid: false };
}

function getCreditDaysForItem(item) {
  if (item.payment_terms) {
    const m = String(item.payment_terms).match(/\d+/);
    if (m) return parseInt(m[0], 10);
  }
  if (item.credit_days && Number(item.credit_days) > 0) return Number(item.credit_days);
  if (item.original_due_days && Number(item.original_due_days) > 0) return Number(item.original_due_days);
  if (typeof item.due_days === 'number' && item.due_days > 0 && !item.is_overdue) return item.due_days;
  return 30;
}

// ─── MAIN WORKBOOK GENERATOR ──────────────────────────────────────────────────

function generatePayableStatementWorkbook({
  payableList = [],
  paidList = [],
  to_date,
  isPaidType = false
}) {
  // Real-time today unless explicitly filtered by to_date
  let statementDate = new Date();
  if (to_date) {
    const p = parseDateInfo(to_date);
    if (p.valid) statementDate = p.dateObj;
  }

  const statementSerial = dateToExcelSerial(statementDate);
  const statementWeek = getISOWeek(statementDate);

  // Filter valid live payable items only (no dummy/total rows)
  const validPayables = (payableList || []).filter(item => {
    if (!item || !item.supplier_name || String(item.supplier_name).trim().toLowerCase() === 'total') return false;
    const dateStr = String(item.date || '');
    if (dateStr === 'Suppliers' || dateStr.includes('Contract')) return false;
    const pAmt = Number(item.pending_amount !== undefined ? item.pending_amount : item.opening_amount);
    return !isNaN(pAmt);
  });

  const cleanStr = s => String(s || '').trim().toLowerCase();
  const cleanAlphaNum = s => cleanStr(s).replace(/[^a-z0-9]/g, '');

  const enrichedItems = validPayables.map(item => {
    const invDateInfo = parseDateInfo(item.date);
    const woDateInfo = item.wo_date ? parseDateInfo(item.wo_date) : invDateInfo;
    let dueDate = null;
    const creditDays = getCreditDaysForItem(item);
    if (item.due_date) {
      const p = parseDateInfo(item.due_date);
      if (p.valid) dueDate = p.dateObj;
    }
    if (!dueDate) {
      dueDate = new Date(invDateInfo.dateObj.getTime() + creditDays * 86400000);
    }
    const dueDateSerial = dateToExcelSerial(dueDate);
    const effectiveCreditDays = Math.max(0, dueDateSerial - invDateInfo.serial);

    const supName = String(item.supplier_name || '').trim();
    const refNo = String(item.ref_no || `REF-${item.si_no || ''}`).trim();

    // Match all partial/full payments made against this invoice
    const weeklyPaidMap = {};
    const paymentDates = [];
    let totalPaidForItem = 0;
    const itemSup = cleanStr(supName);
    const itemRef = cleanAlphaNum(refNo);
    const itemPo = cleanAlphaNum(item.po_no);

    for (const pay of (paidList || [])) {
      let isMatch = false;
      if (pay.payable_id && item.id && String(pay.payable_id) === String(item.id)) isMatch = true;
      else if (pay.igr_id && item.igr_id && String(pay.igr_id) === String(item.igr_id)) isMatch = true;
      else if (itemRef && cleanAlphaNum(pay.ref_no) === itemRef && cleanStr(pay.supplier_name) === itemSup) isMatch = true;
      else if (itemPo && cleanAlphaNum(pay.po_no) === itemPo && cleanStr(pay.supplier_name) === itemSup) isMatch = true;

      if (isMatch) {
        const payAmt = Number(pay.amount_paid !== undefined ? pay.amount_paid : pay.amount) || 0;
        if (payAmt > 0) {
          const pInfo = parseDateInfo(pay.payment_date || pay.date);
          const payWeek = getISOWeek(pInfo.dateObj);
          weeklyPaidMap[payWeek] = (weeklyPaidMap[payWeek] || 0) + payAmt;
          paymentDates.push(pInfo.dateObj);
          totalPaidForItem += payAmt;
        }
      }
    }

    const openingAmt = Math.round(Number(item.opening_amount || item.total_amount || item.pending_amount || 0) * 100) / 100;
    const pendingAmt = Math.round(Number(
      item.pending_amount !== undefined
        ? item.pending_amount
        : Math.max(0, openingAmt - totalPaidForItem)
    ) * 100) / 100;
    const dueByDays = pendingAmt <= 0 ? 0 : (dueDateSerial - statementSerial);

    return {
      raw: item,
      supplier_name: supName,
      ref_no: refNo,
      invDateInfo,
      woDateInfo,
      dueDate,
      effectiveCreditDays,
      openingAmt,
      pendingAmt,
      dueByDays,
      weeklyPaidMap,
      paymentDates
    };
  });

  // Build chronological ISO week columns (n, n+1, n+2, ...) covering payments & at least 12 weeks
  function buildWeekList(items, minDefaultSpan = 11) {
    let minDate = new Date(statementDate.getTime());
    let maxDate = new Date(statementDate.getTime() + minDefaultSpan * 7 * 86400000);

    for (const it of items) {
      if (it.dueDate && it.dueDate > maxDate) {
        const diffDays = (it.dueDate - statementDate) / 86400000;
        if (diffDays <= 140) maxDate = new Date(it.dueDate.getTime());
      }
      for (const pDate of (it.paymentDates || [])) {
        if (pDate < minDate && (statementDate - pDate) / 86400000 <= 140) minDate = new Date(pDate.getTime());
        if (pDate > maxDate && (pDate - statementDate) / 86400000 <= 140) maxDate = new Date(pDate.getTime());
      }
    }

    const list = [];
    const seen = new Set();
    let cur = new Date(minDate.getTime());
    while (cur <= maxDate || list.length <= minDefaultSpan) {
      const w = getISOWeek(cur);
      if (!seen.has(w)) {
        seen.add(w);
        list.push(w);
      }
      cur = new Date(cur.getTime() + 7 * 86400000);
      if (list.length >= 20) break;
    }
    if (list.length === 0) list.push(statementWeek);
    return list;
  }

  // ─── STYLES (Colors & Border Thicknesses) ───────────────────────────────────
  const thinBdr = { style: 'thin', color: { rgb: '94A3B8' } };
  const medBdr = { style: 'medium', color: { rgb: '1E3A5F' } };
  const dblBdr = { style: 'double', color: { rgb: '1E293B' } };

  const headerBlueStyle = {
    fill: { patternType: 'solid', fgColor: { rgb: '376092' } },
    font: { bold: true, color: { rgb: 'FFFFFF' }, sz: 11 },
    alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
    border: { top: medBdr, bottom: medBdr, left: thinBdr, right: thinBdr }
  };
  const headerWeekStyle = {
    fill: { patternType: 'solid', fgColor: { rgb: 'DDD9C3' } },
    font: { bold: true, color: { rgb: '000000' }, sz: 11 },
    alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
    border: { top: medBdr, bottom: medBdr, left: thinBdr, right: thinBdr }
  };
  const dataCellStyle = (align = 'left') => ({
    font: { color: { rgb: '0F172A' }, sz: 10 },
    alignment: { horizontal: align, vertical: 'center' },
    border: { top: thinBdr, bottom: thinBdr, left: thinBdr, right: thinBdr }
  });
  const subtotalCellStyle = {
    fill: { patternType: 'solid', fgColor: { rgb: 'EEF2F7' } },
    font: { bold: true, color: { rgb: '0F172A' }, sz: 10 },
    alignment: { horizontal: 'right', vertical: 'center' },
    border: { top: thinBdr, bottom: dblBdr, left: thinBdr, right: thinBdr }
  };
  const grandTotalCellStyle = {
    fill: { patternType: 'solid', fgColor: { rgb: 'C6D9F1' } },
    font: { bold: true, color: { rgb: '0F172A' }, sz: 11 },
    alignment: { horizontal: 'right', vertical: 'center' },
    border: { top: medBdr, bottom: medBdr, left: thinBdr, right: thinBdr }
  };

  // ─── SHEET BUILDER HELPER ───────────────────────────────────────────────────
  function buildStatementSheet(sheetItems, { colCHeader = 'Invoice date', useWoDate = false } = {}) {
    const weekList = buildWeekList(sheetItems.length > 0 ? sheetItems : enrichedItems, 11);
    const ws = {};
    const baseHeaders = [
      'Date',
      'Ref No',
      colCHeader,
      'Party name',
      'Opening amount',
      'Pending amount',
      'Due by days',
      ''
    ];

    baseHeaders.forEach((h, idx) => {
      const cellRef = XLSX.utils.encode_cell({ c: idx, r: 0 });
      ws[cellRef] = {
        t: 's',
        v: h,
        s: idx === 7 ? { alignment: { horizontal: 'center' } } : headerBlueStyle
      };
    });

    const weekColOffset = 8; // Column I (index 8) after blank Col H (index 7)
    weekList.forEach((w, idx) => {
      const cellRef = XLSX.utils.encode_cell({ c: weekColOffset + idx, r: 0 });
      ws[cellRef] = { t: 's', v: `${getOrdinal(w)} Week`, s: headerWeekStyle };
    });

    // Group items by company (Party name)
    const partyMap = new Map();
    for (const item of sheetItems) {
      const p = item.supplier_name || 'Others';
      if (!partyMap.has(p)) partyMap.set(p, []);
      partyMap.get(p).push(item);
    }

    let currentRow = 1; // 0-indexed: Row 2 in Excel
    const partySubtotalRows = [];

    for (const [partyName, partyItems] of partyMap.entries()) {
      const partyStartRow = currentRow + 1;

      for (const it of partyItems) {
        const rowNum = currentRow + 1;

        // Col A: Date (Excel date serial)
        ws[`A${rowNum}`] = { t: 'n', v: it.invDateInfo.serial, z: 'd-mmm-yy', s: dataCellStyle('center') };
        // Col B: Ref No
        ws[`B${rowNum}`] = { t: 's', v: it.ref_no, s: dataCellStyle('left') };
        // Col C: Invoice date / WO date
        ws[`C${rowNum}`] = { t: 's', v: (useWoDate ? it.woDateInfo : it.invDateInfo).text, s: dataCellStyle('center') };
        // Col D: Party name
        ws[`D${rowNum}`] = { t: 's', v: partyName, s: dataCellStyle('left') };
        // Col E: Opening amount
        ws[`E${rowNum}`] = { t: 'n', v: it.openingAmt, z: '#,##0.00', s: dataCellStyle('right') };
        // Col F: Pending amount
        ws[`F${rowNum}`] = { t: 'n', v: it.pendingAmt, z: '#,##0.00', s: dataCellStyle('right') };
        // Col G: Due by days (real-time remaining days until deadline: (Date + creditDays) - TODAY())
        ws[`G${rowNum}`] = {
          t: 'n',
          f: `IF(F${rowNum}<=0,0,(A${rowNum}+${it.effectiveCreditDays})-TODAY())`,
          v: it.dueByDays,
          s: dataCellStyle('center')
        };

        // Cols I+: Weekly paid amounts
        weekList.forEach((w, idx) => {
          const colLetter = XLSX.utils.encode_col(weekColOffset + idx);
          const paidInWeek = Number((it.weeklyPaidMap && it.weeklyPaidMap[w]) || 0);
          if (paidInWeek > 0) {
            ws[`${colLetter}${rowNum}`] = {
              t: 'n',
              v: Math.round(paidInWeek * 100) / 100,
              z: '#,##0.00',
              s: dataCellStyle('right')
            };
          } else {
            ws[`${colLetter}${rowNum}`] = { t: 's', v: '', s: dataCellStyle('right') };
          }
        });

        currentRow++;
      }

      const partyEndRow = currentRow;
      const subtotalRowNum = currentRow + 1;
      partySubtotalRows.push(subtotalRowNum);

      // Company Cumulative Subtotal Row (s+t+u, d+e+f, and weekly sums)
      const partyOpening = partyItems.reduce((sum, x) => sum + x.openingAmt, 0);
      const partyPending = partyItems.reduce((sum, x) => sum + x.pendingAmt, 0);

      for (let cIdx = 0; cIdx < 7; cIdx++) {
        const colL = XLSX.utils.encode_col(cIdx);
        ws[`${colL}${subtotalRowNum}`] = { t: 's', v: '', s: subtotalCellStyle };
      }
      ws[`D${subtotalRowNum}`] = {
        t: 's',
        v: `${partyName} Total`,
        s: { ...subtotalCellStyle, alignment: { horizontal: 'left', vertical: 'center' } }
      };
      ws[`E${subtotalRowNum}`] = { t: 'n', f: `SUM(E${partyStartRow}:E${partyEndRow})`, v: partyOpening, z: '#,##0.00', s: subtotalCellStyle };
      ws[`F${subtotalRowNum}`] = { t: 'n', f: `SUM(F${partyStartRow}:F${partyEndRow})`, v: partyPending, z: '#,##0.00', s: subtotalCellStyle };

      weekList.forEach((w, idx) => {
        const colLetter = XLSX.utils.encode_col(weekColOffset + idx);
        const weekPartySum = partyItems.reduce((sum, x) => sum + (Number((x.weeklyPaidMap && x.weeklyPaidMap[w]) || 0)), 0);
        ws[`${colLetter}${subtotalRowNum}`] = {
          t: 'n',
          f: `SUM(${colLetter}${partyStartRow}:${colLetter}${partyEndRow})`,
          v: Math.round(weekPartySum * 100) / 100,
          z: '#,##0.00',
          s: subtotalCellStyle
        };
      });

      currentRow++; // subtotal row
      currentRow++; // blank separator row
    }

    // Grand Total Row
    const grandTotalRowNum = currentRow + 1;
    const totalOpening = sheetItems.reduce((sum, x) => sum + x.openingAmt, 0);
    const totalPending = sheetItems.reduce((sum, x) => sum + x.pendingAmt, 0);

    const eSubtotalFormula = partySubtotalRows.length > 0 ? ('+' + partySubtotalRows.map(r => `E${r}`).join('+')) : '0';
    const fSubtotalFormula = partySubtotalRows.length > 0 ? ('+' + partySubtotalRows.map(r => `F${r}`).join('+')) : '0';

    for (let cIdx = 0; cIdx < 7; cIdx++) {
      const colL = XLSX.utils.encode_col(cIdx);
      ws[`${colL}${grandTotalRowNum}`] = { t: 's', v: '', s: grandTotalCellStyle };
    }
    ws[`D${grandTotalRowNum}`] = {
      t: 's',
      v: 'Grand Total',
      s: { ...grandTotalCellStyle, alignment: { horizontal: 'left', vertical: 'center' } }
    };
    ws[`E${grandTotalRowNum}`] = { t: 'n', f: eSubtotalFormula, v: totalOpening, z: '#,##0.00', s: grandTotalCellStyle };
    ws[`F${grandTotalRowNum}`] = { t: 'n', f: fSubtotalFormula, v: totalPending, z: '#,##0.00', s: grandTotalCellStyle };

    weekList.forEach((w, idx) => {
      const colLetter = XLSX.utils.encode_col(weekColOffset + idx);
      const weekPaidSum = sheetItems.reduce((sum, it) => sum + (Number((it.weeklyPaidMap && it.weeklyPaidMap[w]) || 0)), 0);
      const wFormula = partySubtotalRows.length > 0 ? ('+' + partySubtotalRows.map(r => `${colLetter}${r}`).join('+')) : '0';

      ws[`${colLetter}${grandTotalRowNum}`] = {
        t: 'n',
        f: wFormula,
        v: Math.round(weekPaidSum * 100) / 100,
        z: '#,##0.00',
        s: grandTotalCellStyle
      };
    });

    const totalCols = weekColOffset + weekList.length;
    ws['!ref'] = `A1:${XLSX.utils.encode_col(totalCols - 1)}${grandTotalRowNum}`;
    ws['!cols'] = [
      { wch: 13 }, // Date
      { wch: 20 }, // Ref No
      { wch: 14 }, // Invoice date / WO date
      { wch: 32 }, // Party name
      { wch: 18 }, // Opening amount
      { wch: 18 }, // Pending amount
      { wch: 14 }, // Due by days
      { wch: 4 }   // Blank separator
    ];
    for (let i = 0; i < weekList.length; i++) {
      ws['!cols'].push({ wch: 15 });
    }
    return ws;
  }

  const poItems = enrichedItems.filter(x => !x.raw.is_wo_linked && x.raw.source !== 'wo');
  const woItems = enrichedItems.filter(x => x.raw.is_wo_linked || x.raw.source === 'wo');

  const wb = XLSX.utils.book_new();
  const wsPayable = buildStatementSheet(poItems, { colCHeader: 'Invoice date', useWoDate: false });
  XLSX.utils.book_append_sheet(wb, wsPayable, 'Payable Statement');

  const wsWO = buildStatementSheet(woItems, { colCHeader: 'WO date', useWoDate: true });
  XLSX.utils.book_append_sheet(wb, wsWO, 'WO');

  if (isPaidType && paidList && paidList.length > 0) {
    const exportPaidData = paidList.map((r, idx) => ({
      'SI NO': idx + 1,
      'Date': r.date || '',
      'Voucher No.': r.voucher_no || '',
      'Supplier / Vendor Name': r.supplier_name || '',
      'Voucher Type': r.voucher_type || 'Payment',
      'Ref. No.': r.ref_no || '',
      'Amount Paid (₹)': Number(r.amount) || 0,
      'Payment Mode': r.payment_mode || 'Bank/Cash'
    }));
    const wsPaid = XLSX.utils.json_to_sheet(exportPaidData);
    wsPaid['!cols'] = [
      { wch: 8 }, { wch: 14 }, { wch: 18 }, { wch: 35 },
      { wch: 16 }, { wch: 18 }, { wch: 18 }, { wch: 16 }
    ];
    XLSX.utils.book_append_sheet(wb, wsPaid, 'Amount Paid Register');
  }

  return wb;
}

function writePayableWorkbookBuffer(wb) {
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

module.exports = {
  generatePayableStatementWorkbook,
  writePayableWorkbookBuffer,
  getISOWeek,
  getOrdinal
};
