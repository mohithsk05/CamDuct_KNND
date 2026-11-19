const XLSX = require('xlsx');

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

const MONTH_MAP = {
  'jan': 'January', 'january': 'January',
  'feb': 'February', 'february': 'February',
  'mar': 'March', 'march': 'March',
  'apr': 'April', 'april': 'April',
  'may': 'May',
  'jun': 'June', 'june': 'June',
  'jul': 'July', 'july': 'July',
  'aug': 'August', 'august': 'August',
  'sep': 'September', 'sept': 'September', 'september': 'September',
  'oct': 'October', 'october': 'October',
  'nov': 'November', 'november': 'November',
  'dec': 'December', 'december': 'December'
};

function parseDateAndMonth(rawVal, headerContext = '') {
  if (rawVal === null || rawVal === undefined || String(rawVal).trim() === '') {
    return extractMonthAndYearFromText(headerContext);
  }

  // 1. If Excel serial number (e.g. 46235)
  if (typeof rawVal === 'number') {
    const jsDate = XLSX.SSF.parse_date_code(rawVal);
    if (jsDate && jsDate.m >= 1 && jsDate.m <= 12) {
      const monthName = MONTH_NAMES[jsDate.m - 1];
      const mStr = String(jsDate.m).padStart(2, '0');
      const dStr = String(jsDate.d).padStart(2, '0');
      const dtStr = `${jsDate.y}-${mStr}-${dStr} 00:00:00`;
      return { dateStr: dtStr, month: monthName, year: String(jsDate.y) };
    }
  }

  const str = String(rawVal).trim();

  // 2. Pattern DD-MMM-YYYY or DD-MMM-YY (e.g., "1-Aug-26", "05-Oct-2026", "25-Dec-2027", "1-Dec-26")
  const dMmmYMatch = str.match(/^(\d{1,2})[\s\-\/\.]([A-Za-z]{3,9})[\s\-\/\.](\d{2,4})/);
  if (dMmmYMatch) {
    const day = parseInt(dMmmYMatch[1], 10);
    const monStr = dMmmYMatch[2].toLowerCase().substring(0, 3);
    let year = dMmmYMatch[3];
    if (year.length === 2) year = '20' + year;
    const monthName = MONTH_MAP[monStr] || MONTH_NAMES[new Date().getMonth()];
    const mIdx = MONTH_NAMES.indexOf(monthName) + 1;
    const mStr = String(mIdx).padStart(2, '0');
    const dStr = String(day).padStart(2, '0');
    return { dateStr: `${year}-${mStr}-${dStr} 00:00:00`, month: monthName, year: String(year) };
  }

  // 3. Pattern DD-MM-YYYY or DD/MM/YYYY (e.g., "05/10/2026", "01-12-2026")
  const dMYMatch = str.match(/^(\d{1,2})[\-\/\.](\d{1,2})[\-\/\.](\d{2,4})/);
  if (dMYMatch) {
    const day = parseInt(dMYMatch[1], 10);
    const mNum = parseInt(dMYMatch[2], 10);
    let year = dMYMatch[3];
    if (year.length === 2) year = '20' + year;
    if (mNum >= 1 && mNum <= 12) {
      const monthName = MONTH_NAMES[mNum - 1];
      const mStr = String(mNum).padStart(2, '0');
      const dStr = String(day).padStart(2, '0');
      return { dateStr: `${year}-${mStr}-${dStr} 00:00:00`, month: monthName, year: String(year) };
    }
  }

  // 4. Pattern YYYY-MM-DD (e.g., "2026-10-05")
  const yMDMatch = str.match(/^(\d{4})[\-\/\.](\d{1,2})[\-\/\.](\d{1,2})/);
  if (yMDMatch) {
    const year = yMDMatch[1];
    const mNum = parseInt(yMDMatch[2], 10);
    const day = parseInt(yMDMatch[3], 10);
    if (mNum >= 1 && mNum <= 12) {
      const monthName = MONTH_NAMES[mNum - 1];
      const mStr = String(mNum).padStart(2, '0');
      const dStr = String(day).padStart(2, '0');
      return { dateStr: `${year}-${mStr}-${dStr} 00:00:00`, month: monthName, year: String(year) };
    }
  }

  // 5. Standard JS Date parser fallback
  const dObj = new Date(str);
  if (!isNaN(dObj.getTime())) {
    const monthName = MONTH_NAMES[dObj.getMonth()];
    const year = String(dObj.getFullYear());
    return { dateStr: str, month: monthName, year: year };
  }

  // 6. Text fallback
  return extractMonthAndYearFromText(str + ' ' + headerContext);
}

function extractMonthAndYearFromText(text) {
  const currentMonth = MONTH_NAMES[new Date().getMonth()];
  const currentYear = String(new Date().getFullYear());
  if (!text) return { dateStr: '', month: currentMonth, year: currentYear };

  let foundMonth = null;
  const lower = text.toLowerCase();
  for (const [k, v] of Object.entries(MONTH_MAP)) {
    const regex = new RegExp(`\\b${k}\\b|\\b${v.toLowerCase()}\\b`, 'i');
    if (regex.test(lower)) {
      foundMonth = v;
      break;
    }
  }

  const yMatch = text.match(/\b(20\d\d)\b/);
  const foundYear = yMatch ? yMatch[1] : currentYear;

  return {
    dateStr: text,
    month: foundMonth || currentMonth,
    year: foundYear
  };
}

function cleanStr(val) {
  if (val === null || val === undefined) return '';
  return String(val).trim();
}

function extractOtfAndParty(particularsStr) {
  const str = cleanStr(particularsStr);
  const m = str.match(/^(\d{4,6})\s+(.*)$/);
  if (m) {
    return { otf: m[1], partyName: m[2].trim() };
  }
  return { otf: '', partyName: str };
}

function extractSite(consigneeStr, consigneeAddrStr, partyName) {
  const addr = cleanStr(consigneeAddrStr);
  let cons = cleanStr(consigneeStr);

  const mCons = cons.match(/^\d{4,6}\s+(.*)$/);
  if (mCons) cons = mCons[1].trim();

  const fullText = `${cons} ${addr}`.trim();

  const mSite = fullText.match(/(?:Site|Sit|Project Site)\s*[:\-]+\s*([^,\n]+(?:,\s*[^,\n]+)?)/i);
  if (mSite) {
    let siteName = mSite[1].trim().replace(/^[Cc]\/[Oo]\s+/, '').trim();
    if (siteName) return siteName;
  }

  if (cons && cons.toLowerCase() !== partyName.toLowerCase()) {
    return cons.replace(/^(Site|Sit|Project Site)\s*[:\-]+\s*/i, '').trim();
  }

  const parts = addr.split(',').map(p => p.trim()).filter(Boolean);
  if (parts.length > 0) {
    return parts[0].replace(/^(Site|Sit|Project Site)\s*[:\-]+\s*/i, '').trim();
  }
  return partyName;
}

function parseItemDetails(itemName) {
  const name = cleanStr(itemName);
  const upper = name.toUpperCase();

  if (['GRAND TOTAL', 'TOTAL', 'TOTAL QTY'].includes(upper)) {
    return null;
  }

  // 1. Box Duct with TDF / Plain Duct
  if (upper.includes('TDF PLAIN DUCT') || (upper.includes('ALUMINUM DUCT') && !upper.includes('ROUND')) || (upper.includes('ALUMINIUM DUCT') && !upper.includes('ROUND'))) {
    const prod = "Box Duct with TDF";
    let rm = "120gsm 24G";
    if (upper.includes('24G')) rm = "120gsm 24G";
    else if (upper.includes('22G')) rm = (upper.includes('ALUMINUM') || upper.includes('ALU')) ? "Alu. 0.8mm" : "120gsm 22G";
    else if (upper.includes('20G')) rm = "120gsm 20G";
    else if (upper.includes('18G')) rm = "120gsm 18G";
    else if (upper.includes('26G')) rm = "120gsm 26G";
    return { product: prod, rawMaterial: rm, units: "Sqmt" };
  }

  // 2. Spiral Oval Duct / Coupling / VCD
  if (upper.includes('SPIRAL OVAL DUCT COUPLING') || upper.includes('SPIRAL OVAL COUPLING')) {
    const rm = upper.includes('20G') ? "120gsm Slit 20G" : "120gsm Slit 22G";
    return { product: "Spiral Oval Duct Coupling", rawMaterial: rm, units: "Sqmt" };
  }

  if (upper.includes('SPIRAL OVAL')) {
    if (upper.includes('VCD')) {
      return { product: "Spiral Oval VCD", rawMaterial: "120gsm 20G", units: "Sqmt" };
    }
    const prod = "Spiral Oval Duct";
    let rm = "120gsm Slit 22G";
    if (upper.includes('22G')) rm = "120gsm Slit 22G";
    else if (upper.includes('24G')) rm = "120gsm Slit 24G";
    else if (upper.includes('20G')) rm = "120gsm Slit 20G";
    return { product: prod, rawMaterial: rm, units: "Sqmt" };
  }

  // 3. Spiral Round Duct / Collar / Flange / Coupling
  if (upper.includes('SPIRAL ROUND DUCT') || (upper.includes('ROUND DUCT') && !upper.includes('COLLAR') && !upper.includes('FLANGE') && !upper.includes('COUPLING') && !upper.includes('CUPPLING'))) {
    const rm = upper.includes('22G') ? "120gsm Slit 22G" : "120gsm Slit 24G";
    return { product: "Spiral Round Duct", rawMaterial: rm, units: "Sqmt" };
  }

  if (upper.includes('ROUND DUCT COLLAR') || upper.includes('ROUND COLLAR')) {
    const m = upper.match(/(\d+MM\s*DIA)/i);
    const dia = m ? m[1] : '';
    const prod = dia ? `Round Collar ${dia}` : "Round Collar";
    return { product: prod, rawMaterial: "120gsm 24G", units: "Nos" };
  }

  if (upper.includes('ROUND FLANGE')) {
    const m = upper.match(/(\d+MM\s*DIA)/i);
    const dia = m ? m[1] : '';
    const prod = dia ? `Round Flange ${dia}` : "Round Flange";
    const rm = upper.includes('18G') ? "120gsm 18G" : "120gsm 24G";
    return { product: prod, rawMaterial: rm, units: "Nos" };
  }

  if (upper.includes('ROUND CUPPLING') || upper.includes('ROUND COUPLING')) {
    const rm = upper.includes('22G') ? "120gsm 22G" : "120gsm 24G";
    return { product: "Round Coupling", rawMaterial: rm, units: "Nos" };
  }

  // 4. Mixing Box
  if (upper.includes('MIXING BOX')) {
    const dimMatch = name.match(/\(([\d\w\.\s\+xX]+)\)/);
    const dimStr = dimMatch ? dimMatch[1] : '';
    let prod = dimStr ? `Mixing Box (${dimStr})` : "Mixing Box";
    let rm = "120gsm 24G";
    if (upper.includes('INSULATION') || upper.includes('INSU')) {
      if (!dimStr) prod = "Mixing Box with Insulation";
      rm = "120gsm 24G + Insulation";
    }
    return { product: prod, rawMaterial: rm, units: "Nos" };
  }

  // 5. Insulation & Flange Insulation
  if (upper.includes('INSULATION') || upper.includes('RUBBER FOAM') || upper.includes('ACOUSTIC')) {
    const isFlange = upper.includes('FLANGE');
    const isFoil = upper.includes('ALUM') || upper.includes('ALU') || upper.includes('FOIL');
    const isGc = upper.includes('GC CLOTH') || upper.includes('GLASS CLOTH');
    const isAcou = upper.includes('ACOUSTIC');

    const thickM = upper.match(/(\d+)\s*MM/);
    const thick = thickM ? `${thickM[1]}mm` : '';

    const prod = isFlange ? "Insulation Flange" : "Insulation";
    let rm = "Insu Supreme Thermal";

    if (isAcou) {
      rm = thick ? `Insu Supreme ${thick} Acou.` : "Insu Supreme Acou.";
    } else if (isFoil) {
      rm = thick ? `Insu Supreme Thermal ${thick} Al. Foil` : "Insu Supreme Thermal Al. Foil";
    } else if (isGc) {
      rm = thick ? `Insu Supreme Thermal ${thick} Glass Cloth` : "Insu Supreme Thermal Glass Cloth";
    } else {
      rm = thick ? `Insu Supreme Thermal ${thick}` : "Insu Supreme Thermal";
    }

    return { product: prod, rawMaterial: rm, units: "Sqmt" };
  }

  // 6. VCD & Dampers
  if (upper.includes('VCD')) {
    const rm = upper.includes('20G') ? "120gsm 20G" : "Alu. 1.0mm";
    return { product: "VCD (Alu. Blade)", rawMaterial: rm, units: "Sqmt" };
  }

  if (upper.includes('BUTTERFLY DAMPER')) {
    return { product: "Butterfly Damper", rawMaterial: name, units: "Nos" };
  }

  // 7. Plain Sheet & Coils
  if (upper.includes('PLAIN SHEET')) {
    let rm = "120gsm 24G";
    if (upper.includes('ALU')) rm = "Alu. 0.8mm";
    else if (upper.includes('22G')) rm = "120gsm 22G";
    return { product: "Plain Sheet", rawMaterial: rm, units: "Sqmt" };
  }

  if (upper.includes('SLITTED COIL')) {
    const rm = upper.includes('18G') ? "120gsm Slit 18G" : "120gsm Slit 24G";
    return { product: "Slitted Coil", rawMaterial: rm, units: "kg" };
  }

  if (upper.includes('GI COIL')) {
    return { product: "GI Coil", rawMaterial: name, units: "kg" };
  }

  // 8. Accessories
  if (upper.includes('POLYTHENE WRAPPING')) return { product: "Stretch Film", rawMaterial: "Polythene wrapping", units: "Sqmt" };
  if (upper.includes('TDC CORNER')) return { product: "Corners 25mm", rawMaterial: "Corners 25mm", units: "Nos" };
  if (upper.includes('CLEATS')) return { product: "Cleats", rawMaterial: "Cleats", units: "Rmt" };
  if (upper.includes('GASKET')) return { product: "Gasket", rawMaterial: "Gasket", units: "Rmt" };
  if (upper.includes('TAPE')) return { product: "Insulation Tape", rawMaterial: name, units: "Nos" };
  if (upper.includes('C-CLAMPS') || upper.includes('MS ANGLE CLAMP')) return { product: "C-Clamps", rawMaterial: "MS Angle Clamp", units: "Nos" };
  if (upper.includes('CABLE TIE')) return { product: "Cable Tie", rawMaterial: name, units: "Nos" };
  if (upper.includes('PRE-INSULATED MS PIPES')) return { product: "Pre-Insulated MS Pipes", rawMaterial: name, units: "Rmt" };
  if (upper.includes('PRESSURE TESTING')) return { product: "Services", rawMaterial: "Pressure Testing", units: "Job" };

  // 9. Tools
  const toolKeywords = ['SPANNER', 'ALLEN KEY', 'DRIL BIT', 'FILE', 'HACKSAW', 'HAMMER', 'MACHINE', 'PLIER', 'RIVIT GUN', 'TESTER'];
  if (toolKeywords.some(tk => upper.includes(tk))) {
    return { product: "Tools & Equipment", rawMaterial: name, units: "Nos" };
  }

  return { product: name, rawMaterial: name, units: "Nos" };
}

/**
 * Parse Tally Sales Register Excel File
 * @param {string|Buffer} filePathOrBuffer 
 * @returns {Array<Object>} Parsed Billing Data Rows
 */
function parseTallySheet(filePathOrBuffer) {
  const wb = (typeof filePathOrBuffer === 'string')
    ? XLSX.readFile(filePathOrBuffer)
    : XLSX.read(filePathOrBuffer, { type: 'buffer' });

  const sheetName = wb.SheetNames[0];
  const sheet = wb.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1 });

  // Locate header row index (where 'Date' and 'Particulars' exist)
  let headerRowIdx = -1;
  for (let i = 0; i < Math.min(20, rows.length); i++) {
    const r = rows[i] || [];
    if (r.includes('Particulars') || r.includes('Voucher No.')) {
      headerRowIdx = i;
      break;
    }
  }

  if (headerRowIdx === -1) headerRowIdx = 10; // default fallback

  const parsedRows = [];
  let currentInv = null;
  let siNo = 1;

  for (let r = headerRowIdx + 1; r < rows.length; r++) {
    const row = rows[r] || [];
    const dt = row[0];
    const p = row[1];
    const buyer = row[2];
    const consignee = row[4];
    const consigneeAddr = row[5];
    const vNo = row[6];
    const orderNo = row[9];
    const qty = row[19];
    const rate = row[21];
    const val = row[22];

    const pStr = cleanStr(p);
    const vNoStr = cleanStr(vNo);

    if (!pStr && !vNoStr && (qty === undefined || qty === null) && (val === undefined || val === null)) {
      continue;
    }

    if (vNoStr !== '') {
      const { otf, partyName } = extractOtfAndParty(pStr);
      const site = extractSite(consignee, consigneeAddr, partyName);

      const parsedDt = parseDateAndMonth(dt, sheetName);
      const dtStr = parsedDt.dateStr;
      const monthName = parsedDt.month;
      const yearStr = parsedDt.year;

      currentInv = {
        month: monthName,
        year: yearStr,
        date: dtStr,
        otf: otf,
        invoiceNo: vNoStr,
        partyName: partyName,
        site: site,
        orderNo: cleanStr(orderNo)
      };
    } else if (currentInv && pStr) {
      if (['GRAND TOTAL', 'TOTAL'].includes(pStr.toUpperCase())) continue;

      const isQtyEmpty = (qty === undefined || qty === null || String(qty).trim() === '');
      const isValEmpty = (val === undefined || val === null || String(val).trim() === '');

      if (isQtyEmpty && isValEmpty) {
        // Concatenate description to previous item if same invoice
        if (parsedRows.length > 0 && parsedRows[parsedRows.length - 1].invoice_no === currentInv.invoiceNo) {
          const lastItem = parsedRows[parsedRows.length - 1];
          lastItem.raw_item_name += ' ' + pStr;
          const parsed = parseItemDetails(lastItem.raw_item_name);
          if (parsed) {
            lastItem.product = parsed.product;
            lastItem.raw_material = parsed.rawMaterial;
            lastItem.units = parsed.units;
          }
        }
      } else {
        const parsed = parseItemDetails(pStr);
        if (!parsed) continue;

        const qVal = parseFloat(qty) || 0;
        const pVal = parseFloat(rate) || 0;
        const tVal = parseFloat(val) || (qVal * pVal);

        parsedRows.push({
          si_no: siNo++,
          month: currentInv.month,
          date: currentInv.date,
          otf: currentInv.otf,
          invoice_no: currentInv.invoiceNo,
          party_name: currentInv.partyName,
          site: currentInv.site,
          product: parsed.product,
          raw_material: parsed.rawMaterial,
          units: parsed.units,
          qty: qVal,
          price: pVal,
          total: tVal,
          raw_item_name: pStr
        });
      }
    }
  }

  return parsedRows;
}

/**
 * Parse Tally Accounts Payable Sheet
 */
function parseTallyPayable(filePathOrBuffer) {
  const wb = (typeof filePathOrBuffer === 'string')
    ? XLSX.readFile(filePathOrBuffer)
    : XLSX.read(filePathOrBuffer, { type: 'buffer' });

  const parsedRows = [];
  let siNo = 1;

  for (const sheetName of wb.SheetNames) {
    if (['Bank Statement', 'Summary', 'Total'].includes(sheetName)) continue;
    const ws = wb.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1 });
    if (!rows || rows.length < 2) continue;

    let headerIdx = -1;
    let colMap = {};

    for (let i = 0; i < Math.min(15, rows.length); i++) {
      const r = rows[i] || [];
      const rStr = r.map(c => cleanStr(c).toLowerCase());
      const matchCount = rStr.filter(c => c.includes('party') || c.includes('ref') || c.includes('date') || c.includes('pending') || c.includes('opening') || c.includes('amount')).length;
      if (matchCount >= 2) {
        headerIdx = i;
        rStr.forEach((h, colIdx) => {
          if (h.includes('date') && colMap.date === undefined) colMap.date = colIdx;
          if ((h.includes('ref') || h.includes('bill')) && colMap.ref === undefined) colMap.ref = colIdx;
          if (h.includes('party') || h.includes('supplier') || h.includes('contractor') || h.includes('particulars')) colMap.party = colIdx;
          if (h.includes('opening') && colMap.opening === undefined) colMap.opening = colIdx;
          if ((h.includes('pending') || h.includes('payable') || h.includes('due amount') || h.includes('net amount')) && colMap.amount === undefined) colMap.amount = colIdx;
          if (h.includes('due') && h.includes('day')) colMap.dueDays = colIdx;
        });
        break;
      }
    }

    if (headerIdx === -1) headerIdx = 0;
    if (colMap.date === undefined) colMap.date = 0;
    if (colMap.ref === undefined) colMap.ref = 2;
    if (colMap.party === undefined) colMap.party = 4;
    if (colMap.amount === undefined) colMap.amount = (colMap.opening !== undefined ? colMap.opening : 6);

    let currentParty = '';
    for (let r = headerIdx + 1; r < rows.length; r++) {
      const row = rows[r] || [];
      if (row.length === 0) continue;

      const rawDate = row[colMap.date];
      const rawRef = cleanStr(row[colMap.ref]);
      const rawParty = cleanStr(row[colMap.party]);
      const rawOpening = parseFloat(row[colMap.opening]) || 0;
      const rawAmount = parseFloat(row[colMap.amount]) || rawOpening || 0;
      const rawDueDays = parseInt(row[colMap.dueDays], 10) || 0;

      if (rawParty && !rawRef && !rawAmount) {
        currentParty = rawParty;
        continue;
      }
      if (rawParty) currentParty = rawParty;

      // A valid bill must have an invoice reference number and a valid date.
      // Skip empty/subtotal rows without reference or invoice date to avoid creating fake cumulative entries.
      if (!rawRef || rawRef.toLowerCase() === 'suppliers') continue;
      if (!rawDate || String(rawDate).trim() === '' || String(rawDate).toLowerCase() === 'suppliers') continue;
      if (cleanStr(row[0]).toUpperCase().includes('TOTAL') || currentParty.toUpperCase().includes('TOTAL')) continue;
      if (currentParty.toLowerCase().includes('over due') || currentParty.toLowerCase().includes('available book') || currentParty.toLowerCase().includes('custom duty')) continue;

      const parsedDt = parseDateAndMonth(rawDate, sheetName);

      parsedRows.push({
        si_no: siNo++,
        month: parsedDt.month,
        year: parsedDt.year,
        date: parsedDt.dateStr || new Date().toISOString().split('T')[0],
        category: sheetName,
        supplier_name: currentParty || 'Unknown Supplier',
        ref_no: rawRef || `REF-${siNo}`,
        opening_amount: rawOpening || rawAmount,
        pending_amount: rawAmount,
        due_days: rawDueDays,
        status: rawAmount > 0 ? 'Pending' : 'Settled'
      });
    }
  }

  return parsedRows;
}

/**
 * Parse Tally Accounts Receivable Sheet
 */
function parseTallyReceivable(filePathOrBuffer) {
  const wb = (typeof filePathOrBuffer === 'string')
    ? XLSX.readFile(filePathOrBuffer)
    : XLSX.read(filePathOrBuffer, { type: 'buffer' });

  const parsedRows = [];
  let siNo = 1;

  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1 });
    if (!rows || rows.length < 2) continue;

    let headerIdx = -1;
    let colMap = {};

    for (let i = 0; i < Math.min(15, rows.length); i++) {
      const r = rows[i] || [];
      const rStr = r.map(c => cleanStr(c).toLowerCase());
      const matchCount = rStr.filter(c => c.includes('party') || c.includes('ref') || c.includes('date') || c.includes('pending') || c.includes('opening') || c.includes('amount')).length;
      if (matchCount >= 2) {
        headerIdx = i;
        rStr.forEach((h, colIdx) => {
          if (h.includes('date') && colMap.date === undefined) colMap.date = colIdx;
          if ((h.includes('ref') || h.includes('bill') || h.includes('inv')) && colMap.ref === undefined) colMap.ref = colIdx;
          if (h.includes('party') || h.includes('client') || h.includes('customer') || h.includes('particulars')) colMap.party = colIdx;
          if (h.includes('opening') && colMap.opening === undefined) colMap.opening = colIdx;
          if ((h.includes('pending') || h.includes('receivable') || h.includes('due') || h.includes('net')) && colMap.amount === undefined) colMap.amount = colIdx;
          if (h.includes('due') && h.includes('day')) colMap.dueDays = colIdx;
        });
        break;
      }
    }

    if (headerIdx === -1) headerIdx = 0;
    if (colMap.date === undefined) colMap.date = 0;
    if (colMap.ref === undefined) colMap.ref = 1;
    if (colMap.party === undefined) colMap.party = 2;
    if (colMap.amount === undefined) colMap.amount = (colMap.opening !== undefined ? colMap.opening : 6);

    let currentParty = '';
    for (let r = headerIdx + 1; r < rows.length; r++) {
      const row = rows[r] || [];
      if (row.length === 0) continue;

      const rawDate = row[colMap.date];
      const rawRef = cleanStr(row[colMap.ref]);
      const rawParty = cleanStr(row[colMap.party]);
      const rawOpening = parseFloat(row[colMap.opening]) || 0;
      const rawAmount = parseFloat(row[colMap.amount]) || rawOpening || 0;
      const rawDueDays = parseInt(row[colMap.dueDays], 10) || 0;

      if (rawParty && !rawRef && !rawAmount) {
        currentParty = rawParty;
        continue;
      }
      if (rawParty) currentParty = rawParty;

      if (!rawRef && rawAmount <= 0) continue;
      if (cleanStr(row[0]).toUpperCase().includes('TOTAL') || currentParty.toUpperCase().includes('TOTAL')) continue;

      const parsedDt = parseDateAndMonth(rawDate, sheetName);

      parsedRows.push({
        si_no: siNo++,
        month: parsedDt.month,
        year: parsedDt.year,
        date: parsedDt.dateStr || new Date().toISOString().split('T')[0],
        category: sheetName,
        customer_name: currentParty || 'Unknown Client',
        ref_no: rawRef || `REC-${siNo}`,
        opening_amount: rawOpening || rawAmount,
        pending_amount: rawAmount,
        due_days: rawDueDays,
        status: rawAmount > 0 ? 'Pending' : 'Received'
      });
    }
  }

  return parsedRows;
}

/**
 * Parse Tally Amount Paid Sheet (Payment Register / Vouchers)
 */
function parseTallyPaid(filePathOrBuffer) {
  const wb = (typeof filePathOrBuffer === 'string')
    ? XLSX.readFile(filePathOrBuffer)
    : XLSX.read(filePathOrBuffer, { type: 'buffer' });

  const parsedRows = [];
  let siNo = 1;

  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1 });
    if (!rows || rows.length < 2) continue;

    let headerIdx = -1;
    for (let i = 0; i < Math.min(15, rows.length); i++) {
      const r = rows[i] || [];
      const rStr = r.map(c => cleanStr(c).toLowerCase());
      if (rStr.some(c => c.includes('particulars') || c.includes('debit') || c.includes('vch') || c.includes('amount'))) {
        headerIdx = i;
        break;
      }
    }

    if (headerIdx === -1) headerIdx = 0;

    let currentEntry = null;

    for (let r = headerIdx + 1; r < rows.length; r++) {
      const row = rows[r] || [];
      if (row.length === 0) continue;

      const dt = row[0];
      const pStr = cleanStr(row[1]);
      const vType = cleanStr(row[6] || row[4] || '');
      const vNo = cleanStr(row[7] || row[5] || '');
      const debit = parseFloat(row[8] || row[6] || 0) || 0;
      const credit = parseFloat(row[9] || row[7] || 0) || 0;
      const amt = debit || credit || parseFloat(row[row.length - 1]) || 0;

      if (pStr.toUpperCase().includes('TOTAL')) continue;

      if (vNo || dt) {
        const parsedDt = parseDateAndMonth(dt, sheetName);
        currentEntry = {
          date: parsedDt.dateStr || new Date().toISOString().split('T')[0],
          month: parsedDt.month,
          year: parsedDt.year,
          supplier_name: pStr || 'Vendor',
          voucher_type: vType || 'Payment',
          voucher_no: vNo || `PAY-${siNo}`,
          bank_account: '',
          amount: amt
        };
        if (amt > 0) {
          parsedRows.push({
            si_no: siNo++,
            month: currentEntry.month,
            year: currentEntry.year,
            date: currentEntry.date,
            supplier_name: currentEntry.supplier_name,
            voucher_no: currentEntry.voucher_no,
            voucher_type: currentEntry.voucher_type,
            ref_no: currentEntry.voucher_no,
            amount: amt,
            payment_mode: 'Bank/Cash'
          });
        }
      } else if (currentEntry && pStr && amt > 0) {
        parsedRows.push({
          si_no: siNo++,
          month: currentEntry.month,
          year: currentEntry.year,
          date: currentEntry.date,
          supplier_name: currentEntry.supplier_name,
          voucher_no: currentEntry.voucher_no,
          voucher_type: currentEntry.voucher_type,
          ref_no: pStr,
          amount: amt,
          payment_mode: 'Bank/Cash'
        });
      }
    }
  }

  return parsedRows;
}

/**
 * Parse Tally Amount Received Sheet (Receipt Register / Bank Receipts)
 */
function parseTallyReceived(filePathOrBuffer) {
  const wb = (typeof filePathOrBuffer === 'string')
    ? XLSX.readFile(filePathOrBuffer)
    : XLSX.read(filePathOrBuffer, { type: 'buffer' });

  const parsedRows = [];
  let siNo = 1;

  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1 });
    if (!rows || rows.length < 2) continue;

    let headerIdx = -1;
    for (let i = 0; i < Math.min(15, rows.length); i++) {
      const r = rows[i] || [];
      const rStr = r.map(c => cleanStr(c).toLowerCase());
      if (rStr.some(c => c.includes('particulars') || c.includes('credit') || c.includes('vch') || c.includes('register'))) {
        headerIdx = i;
        break;
      }
    }

    if (headerIdx === -1) headerIdx = 0;

    let currentEntry = null;

    for (let r = headerIdx + 1; r < rows.length; r++) {
      const row = rows[r] || [];
      if (row.length === 0) continue;

      const dt = row[0];
      const pStr = cleanStr(row[1]);
      const vType = cleanStr(row[6] || row[4] || '');
      const vNo = cleanStr(row[7] || row[5] || '');
      const debit = parseFloat(row[8] || row[6] || 0) || 0;
      const credit = parseFloat(row[9] || row[7] || 0) || 0;
      const amt = credit || debit || parseFloat(row[row.length - 1]) || 0;

      if (pStr.toUpperCase().includes('TOTAL')) continue;

      if (vNo || dt) {
        const parsedDt = parseDateAndMonth(dt, sheetName);
        currentEntry = {
          date: parsedDt.dateStr || new Date().toISOString().split('T')[0],
          month: parsedDt.month,
          year: parsedDt.year,
          customer_name: pStr || 'Client',
          voucher_type: vType || 'Receipt',
          voucher_no: vNo || `REC-${siNo}`,
          bank_account: '',
          amount: amt
        };
        if (amt > 0) {
          parsedRows.push({
            si_no: siNo++,
            month: currentEntry.month,
            year: currentEntry.year,
            date: currentEntry.date,
            customer_name: currentEntry.customer_name,
            voucher_no: currentEntry.voucher_no,
            voucher_type: currentEntry.voucher_type,
            ref_no: currentEntry.voucher_no,
            amount: amt,
            payment_mode: 'Bank/Cash'
          });
        }
      } else if (currentEntry && pStr && amt > 0) {
        parsedRows.push({
          si_no: siNo++,
          month: currentEntry.month,
          year: currentEntry.year,
          date: currentEntry.date,
          customer_name: currentEntry.customer_name,
          voucher_no: currentEntry.voucher_no,
          voucher_type: currentEntry.voucher_type,
          ref_no: pStr,
          amount: amt,
          payment_mode: 'Bank/Cash'
        });
      }
    }
  }

  return parsedRows;
}

/**
 * Extract complete invoice-level voucher commercial summaries from a Tally Sales Register sheet
 * Captures OTF, Invoice No, Basic Amount, GST, Total, Round Off, Grand Total, Transport Bill,
 * Transporter Name, Customer PO No. & Date, and Contact Details.
 */
function extractBillingVouchersFromSheet(filePathOrBuffer) {
  try {
    const wb = (typeof filePathOrBuffer === 'string')
      ? XLSX.readFile(filePathOrBuffer)
      : XLSX.read(filePathOrBuffer, { type: 'buffer' });

    const sheetName = wb.SheetNames[0];
    const sheet = wb.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json(sheet, { header: 1 });
    if (!rows || rows.length < 2) return [];

    let hIdx = -1;
    for (let i = 0; i < Math.min(20, rows.length); i++) {
      const rStr = (rows[i] || []).map(c => String(c || '').toLowerCase());
      if (rStr.some(c => (c.includes('particulars') && c.includes('voucher')) || rStr.includes('particulars'))) {
        hIdx = i;
        break;
      }
    }
    if (hIdx === -1) hIdx = 10;

    const headers = (rows[hIdx] || []).map(c => String(c || '').trim().toLowerCase());
    const dtIdx = headers.findIndex(h => h.includes('date'));
    const pIdx = headers.findIndex(h => h.includes('particulars'));
    const bNameIdx = headers.findIndex(h => h.includes('buyer') && !h.includes('address'));
    const bAddrIdx = headers.findIndex(h => h.includes('buyer address'));
    const cNameIdx = headers.findIndex(h => h.includes('consignee') && !h.includes('address'));
    const cAddrIdx = headers.findIndex(h => h.includes('consignee address'));
    const vIdx = headers.findIndex(h => h.includes('voucher'));
    const orderIdx = headers.findIndex(h => h.includes('order no'));
    const despIdx = headers.findIndex(h => h.includes('despatch through'));
    const destIdx = headers.findIndex(h => h.includes('destination'));
    const grossIdx = headers.findIndex(h => h.includes('gross total'));
    const valIdx = headers.findIndex(h => h.includes('value'));
    const salesGstIdx = headers.findIndex(h => h.includes('sales gst'));
    const freightIdx = headers.findIndex(h => h.includes('freight'));
    const cgstIdx = headers.findIndex(h => h.includes('cgst'));
    const sgstIdx = headers.findIndex(h => h.includes('sgst'));
    const igstIdx = headers.findIndex(h => h.includes('igst'));
    const roIdx = headers.findIndex(h => h.includes('round off'));

    const results = [];
    for (let r = hIdx + 1; r < rows.length; r++) {
      const row = rows[r] || [];
      const vNo = cleanStr(row[vIdx]);
      if (vNo && !vNo.toLowerCase().includes('voucher') && !vNo.toLowerCase().includes('total')) {
        const pStr = cleanStr(row[pIdx]);
        const { otf, partyName } = extractOtfAndParty(pStr);
        const buyer = cleanStr(row[bNameIdx]);
        const buyerAddr = cleanStr(row[bAddrIdx]);
        const consignee = cleanStr(row[cNameIdx]);
        const consigneeAddr = cleanStr(row[cAddrIdx]);
        const site = extractSite(consignee, consigneeAddr, partyName);

        const orderRaw = cleanStr(row[orderIdx]);
        let poNo = orderRaw;
        let poDateRaw = '';
        const dtMatch = orderRaw.match(/^(.*?)(?:\s+(?:dt\.?|dated)\s*([0-9A-Za-z\-\/\.]+))?$/i);
        if (dtMatch) {
          poNo = dtMatch[1].trim();
          if (dtMatch[2]) poDateRaw = dtMatch[2].trim();
        }

        const basic = parseFloat(row[valIdx] || row[salesGstIdx] || 0) || 0;
        const cgst = parseFloat(row[cgstIdx] || 0) || 0;
        const sgst = parseFloat(row[sgstIdx] || 0) || 0;
        const igst = parseFloat(row[igstIdx] || 0) || 0;
        const tax = cgst + sgst + igst;
        const transport = parseFloat(row[freightIdx] || 0) || 0;
        const roundOff = parseFloat(row[roIdx] || 0) || 0;
        const grandTotal = parseFloat(row[grossIdx] || (basic + tax + transport + roundOff)) || 0;

        const rawDt = row[dtIdx];
        const parsedDt = parseDateAndMonth(rawDt, sheetName);

        let poDateFormatted = '';
        if (poDateRaw) {
          const parsedPoDt = parseDateAndMonth(poDateRaw, sheetName);
          if (parsedPoDt && parsedPoDt.dateStr && parsedPoDt.dateStr.includes('-')) {
            poDateFormatted = parsedPoDt.dateStr.split(' ')[0];
          }
        }

        let contactDetails = consigneeAddr || buyerAddr || '';

        results.push({
          invoice_no: vNo,
          otf_no: otf,
          otf: otf,
          party_name: partyName,
          customer_name: partyName,
          buyer_name: buyer || partyName,
          site: site,
          customer_po_no: poNo,
          customer_po_date: poDateFormatted,
          raw_po_text: orderRaw,
          invoice_date: parsedDt.dateStr.split(' ')[0],
          month: parsedDt.month,
          year: parsedDt.year,
          basic_amount: basic,
          cgst,
          sgst,
          igst,
          tax_amount: tax,
          with_gst: basic + tax,
          total: basic + tax,
          round_off: roundOff,
          grand_total: grandTotal,
          transport_bill: transport,
          transporter_name: cleanStr(row[despIdx]) || 'By Road',
          destination: cleanStr(row[destIdx]),
          contact_details: contactDetails
        });
      }
    }
    return results;
  } catch (err) {
    console.error('extractBillingVouchersFromSheet error:', err);
    return [];
  }
}

module.exports = {
  parseTallySheet,
  parseTallyPayable,
  parseTallyReceivable,
  parseTallyPaid,
  parseTallyReceived,
  extractBillingVouchersFromSheet,
  parseItemDetails,
  extractOtfAndParty,
  extractSite,
  parseDateAndMonth
};
