const XLSX = require('xlsx');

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

      let dtStr = '';
      if (dt) {
        if (typeof dt === 'number') {
          const jsDate = XLSX.SSF.parse_date_code(dt);
          if (jsDate) {
            const mStr = String(jsDate.m).padStart(2, '0');
            const dStr = String(jsDate.d).padStart(2, '0');
            dtStr = `${jsDate.y}-${mStr}-${dStr} 00:00:00`;
          } else {
            dtStr = String(dt);
          }
        } else {
          dtStr = String(dt);
        }
      }

      // Determine Month
      let monthName = 'August';
      if (dtStr) {
        const dObj = new Date(dtStr);
        if (!isNaN(dObj.getTime())) {
          monthName = dObj.toLocaleString('en-US', { month: 'long' });
        }
      }

      currentInv = {
        month: monthName,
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

module.exports = {
  parseTallySheet,
  parseItemDetails,
  extractOtfAndParty,
  extractSite
};
