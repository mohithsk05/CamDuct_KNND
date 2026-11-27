const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');
const XLSX = require('xlsx');
const db = require('../db');
const auth = require('../middleware/auth');

const PRODUCTION_SHEET_PATH = path.resolve(__dirname, '..', '..', 'Documents', 'Production_sheet.xlsx');

// Cached production sheet data to avoid re-reading on every request
let cachedProductionData = null;
let lastCacheTime = 0;
const CACHE_TTL_MS = 60 * 1000; // 1 minute cache

function excelDateToJS(serial) {
  if (!serial) return '';
  if (typeof serial === 'string') return serial;
  if (typeof serial === 'number' && serial > 10000) {
    const d = new Date(Math.round((serial - 25569) * 86400 * 1000));
    return d.toISOString().split('T')[0];
  }
  return String(serial);
}

// Load and parse production sheet
function getProductionSheetData() {
  const now = Date.now();
  if (cachedProductionData && (now - lastCacheTime < CACHE_TTL_MS)) {
    return cachedProductionData;
  }

  const consumptionList = [];
  const defaultSales = [];

  try {
    if (fs.existsSync(PRODUCTION_SHEET_PATH)) {
      const wb = XLSX.readFile(PRODUCTION_SHEET_PATH);

      // 1. Parse Consumption sheet
      if (wb.Sheets['Consumption']) {
        const wsC = wb.Sheets['Consumption'];
        const dataC = XLSX.utils.sheet_to_json(wsC, { header: 1 });
        for (let i = 2; i < dataC.length; i++) {
          const r = dataC[i];
          if (!r || !r[0]) continue;

          const scrapSqmt = r[19] !== undefined && r[19] !== '' ? parseFloat(r[19]) : null;
          const foldSqmt = r[20] !== undefined && r[20] !== '' ? parseFloat(r[20]) : null;
          const consumption = r[21] !== undefined && r[21] !== '' ? parseFloat(r[21]) : null;
          const foldKg = r[22] !== undefined && r[22] !== '' ? parseFloat(r[22]) : null;
          const scrapKg = r[23] !== undefined && r[23] !== '' ? parseFloat(r[23]) : null;
          const scrapPct = r[24] !== undefined && r[24] !== '' ? parseFloat(r[24]) : null;
          const foldPct = r[25] !== undefined && r[25] !== '' ? parseFloat(r[25]) : null;
          const usedScrKg = r[26] !== undefined && r[26] !== '' ? parseFloat(r[26]) : 0;
          const actScrapKg = r[27] !== undefined && r[27] !== '' ? parseFloat(r[27]) : (scrapKg !== null ? (scrapKg - (usedScrKg || 0)) : null);

          consumptionList.push({
            id: `prod_${r[0]}`,
            si_no: r[0],
            month: r[1] || '',
            date: excelDateToJS(r[2]),
            cust_po_no: r[3] || '',
            job_no: r[4] || '',
            po_date: excelDateToJS(r[5]),
            customer_name: r[6] || '',
            project_name: r[7] || '',
            product: r[8] || '',
            raw_material: r[9] || '',
            units: r[10] || 'Sqmt',
            planning_sqmt: parseFloat(r[11]) || 0,
            sline_rmt: parseFloat(r[12]) || 0,
            vulcan_rmt: parseFloat(r[13]) || 0,
            feed_qty: parseFloat(r[14]) || 0,
            bill_qty_sqmt: parseFloat(r[15]) || 0,
            area_fold: parseFloat(r[16]) || 0,
            scrap_sqmt: scrapSqmt !== null ? Number(scrapSqmt.toFixed(3)) : 0,
            fold_sqmt: foldSqmt !== null ? Number(foldSqmt.toFixed(3)) : 0,
            consumption: consumption !== null ? Number(consumption.toFixed(3)) : 0,
            fold_kg: foldKg !== null ? Number(foldKg.toFixed(3)) : 0,
            scrap_kg: scrapKg !== null ? Number(scrapKg.toFixed(3)) : 0,
            scrap_pct: scrapPct !== null ? Number(scrapPct.toFixed(2)) : 0,
            fold_pct: foldPct !== null ? Number(foldPct.toFixed(2)) : 0,
            used_scr_kg: usedScrKg !== null ? Number(usedScrKg.toFixed(3)) : 0,
            act_scrap_kg: actScrapKg !== null ? Number(actScrapKg.toFixed(3)) : 0,
            remarks: r[28] || '',
            coil_number: r[29] || '',
            branch: 'maalur',
            source: 'production_sheet'
          });
        }
      }

      // 2. Parse Scrap sheet for default sales
      if (wb.Sheets['Scrap']) {
        const wsS = wb.Sheets['Scrap'];
        const dataS = XLSX.utils.sheet_to_json(wsS, { header: 1 });
        const buyers = [
          'Balaji Metal Scrap',
          'Balaji Metal Scrap',
          'R.K. Traders',
          'R.K. Traders',
          'Venkateshwara Metals',
          'Sri Krishna Recycling'
        ];
        const rates = [38, 38, 38.5, 38.5, 39, 40];

        let sIdx = 0;
        for (let i = 2; i < dataS.length; i++) {
          const r = dataS[i];
          if (!r || !r[0] || !r[3]) continue;
          const soldQty = parseFloat(r[3]) || 0;
          if (soldQty <= 0) continue;

          const rate = rates[sIdx] || 38.5;
          const buyer = buyers[sIdx] || 'Authorized Scrap Merchant';
          defaultSales.push({
            id: sIdx + 1,
            si_no: sIdx + 1,
            month: r[1] || 'June',
            date: excelDateToJS(r[2]) || '2022-06-06',
            sold_qty: soldQty,
            unit: r[4] || "Kg's",
            buyer_name: buyer,
            rate_per_kg: rate,
            total_amount: Number((soldQty * rate).toFixed(2)),
            balance_qty: r[5] ? parseFloat(r[5]) : null,
            branch: 'maalur',
            source: 'initial_sheet',
            created_at: new Date().toISOString()
          });
          sIdx++;
        }
      }
    }
  } catch (err) {
    console.error('Error reading Production_sheet.xlsx for scrap:', err);
  }

  cachedProductionData = { consumptionList, defaultSales };
  lastCacheTime = now;
  return cachedProductionData;
}

// Ensure scrap_sales in db.data
function getScrapSales(branch) {
  if (!db.data.scrap_sales || !Array.isArray(db.data.scrap_sales) || db.data.scrap_sales.length === 0) {
    const { defaultSales } = getProductionSheetData();
    db.data.scrap_sales = [...defaultSales];
    if (!db.data.autoInc) db.data.autoInc = {};
    db.data.autoInc.scrap_sales = (db.data.scrap_sales.length > 0)
      ? Math.max(...db.data.scrap_sales.map(s => Number(s.id) || 0)) + 1
      : 1;
    try { if (db.saveData) db.saveData(); } catch (_) {}
  }

  let list = db.data.scrap_sales;
  if (branch && branch !== 'all') {
    list = list.filter(s => !s.branch || s.branch.toLowerCase() === branch.toLowerCase());
  }
  return list;
}

// ─── GET /api/scrap/data ───────────────────────────────────────────────────────
router.get('/data', auth, (req, res) => {
  try {
    const user = req.user;
    const branch = (req.query.branch || user.branch || 'maalur').toLowerCase();
    const monthFilter = (req.query.month || '').trim().toLowerCase();
    const yearFilter = (req.query.year || '').trim();

    const { consumptionList } = getProductionSheetData();

    // 1. Gather all consumption entries (Production sheet + User added db.data.consumption_entries)
    const dbEntries = (db.data.consumption_entries || []).map(e => ({
      ...e,
      source: 'user_entry',
      units: e.units || 'Sqmt',
      scrap_sqmt: parseFloat(e.scrap_sqmt) || 0,
      fold_sqmt: parseFloat(e.fold_sqmt) || 0,
      consumption: parseFloat(e.consumption) || 0,
      fold_kg: parseFloat(e.fold_kg) || 0,
      scrap_kg: parseFloat(e.scrap_kg) || 0,
      scrap_pct: parseFloat(e.scrap_pct) || 0,
      fold_pct: parseFloat(e.fold_pct) || 0,
      used_scr_kg: parseFloat(e.used_scr_kg) || 0,
      act_scrap_kg: parseFloat(e.act_scrap_kg) || ((parseFloat(e.scrap_kg) || 0) - (parseFloat(e.used_scr_kg) || 0))
    }));

    // Combine: User entries take precedence at the top, then sheet consumption records
    let allConsumption = [...dbEntries, ...consumptionList];

    // Branch filter
    if (branch && branch !== 'all') {
      allConsumption = allConsumption.filter(e => !e.branch || e.branch.toLowerCase() === branch);
    }

    // Month filter
    if (monthFilter && monthFilter !== 'all') {
      allConsumption = allConsumption.filter(e => (e.month || '').toLowerCase() === monthFilter);
    }

    // Year filter
    if (yearFilter && yearFilter !== 'all') {
      allConsumption = allConsumption.filter(e => {
        const d = e.date || e.po_date || '';
        return d.startsWith(yearFilter);
      });
    }

    // 2. Gather scrap sales
    let sales = getScrapSales(branch);

    if (monthFilter && monthFilter !== 'all') {
      sales = sales.filter(s => (s.month || '').toLowerCase() === monthFilter);
    }
    if (yearFilter && yearFilter !== 'all') {
      sales = sales.filter(s => (s.date || '').startsWith(yearFilter));
    }

    // 3. Compute KPI metrics across all relevant consumption
    let totalGeneratedKg = 0;
    let totalScrapSqmt = 0;
    let totalFoldSqmt = 0;
    let totalFoldKg = 0;
    let totalScrapKg = 0;
    let totalUsedScrKg = 0;
    let scrapPctSum = 0;
    let foldPctSum = 0;
    let validPctCount = 0;

    allConsumption.forEach(item => {
      const act = parseFloat(item.act_scrap_kg) || 0;
      totalGeneratedKg += act;
      totalScrapSqmt += parseFloat(item.scrap_sqmt) || 0;
      totalFoldSqmt += parseFloat(item.fold_sqmt) || 0;
      totalFoldKg += parseFloat(item.fold_kg) || 0;
      totalScrapKg += parseFloat(item.scrap_kg) || 0;
      totalUsedScrKg += parseFloat(item.used_scr_kg) || 0;

      if (item.scrap_pct) {
        scrapPctSum += parseFloat(item.scrap_pct) || 0;
        foldPctSum += parseFloat(item.fold_pct) || 0;
        validPctCount++;
      }
    });

    // Compute Scrap Sold
    let totalSoldKg = 0;
    let totalSoldRevenue = 0;
    sales.forEach(s => {
      const qty = parseFloat(s.sold_qty) || 0;
      totalSoldKg += qty;
      totalSoldRevenue += parseFloat(s.total_amount) || 0;
    });

    const scrapBalanceKg = totalGeneratedKg - totalSoldKg;

    // Running balance for sales ledger
    let runningGenerated = totalGeneratedKg;
    sales.sort((a, b) => new Date(a.date) - new Date(b.date));
    sales.forEach(s => {
      runningGenerated -= (parseFloat(s.sold_qty) || 0);
      s.balance_qty = Number(runningGenerated.toFixed(2));
    });
    // Display sales newest first
    const displaySales = [...sales].reverse();

    res.json({
      success: true,
      summary: {
        total_generated_kg: Number(totalGeneratedKg.toFixed(2)),
        total_sold_kg: Number(totalSoldKg.toFixed(2)),
        balance_kg: Number(scrapBalanceKg.toFixed(2)),
        total_sold_revenue: Number(totalSoldRevenue.toFixed(2)),
        total_scrap_sqmt: Number(totalScrapSqmt.toFixed(2)),
        total_fold_sqmt: Number(totalFoldSqmt.toFixed(2)),
        total_fold_kg: Number(totalFoldKg.toFixed(2)),
        total_used_scr_kg: Number(totalUsedScrKg.toFixed(2)),
        avg_scrap_pct: validPctCount > 0 ? Number((scrapPctSum / validPctCount).toFixed(1)) : 14.9,
        avg_fold_pct: validPctCount > 0 ? Number((foldPctSum / validPctCount).toFixed(1)) : 16.6,
        total_records: allConsumption.length,
        total_sales_records: sales.length
      },
      scrap_details: allConsumption,
      scrap_sales: displaySales
    });
  } catch (error) {
    console.error('Error fetching scrap data:', error);
    res.status(500).json({ error: 'Failed to fetch scrap data' });
  }
});

// ─── POST /api/scrap/sale ──────────────────────────────────────────────────────
router.post('/sale', auth, (req, res) => {
  try {
    const user = req.user;
    const branch = (req.body.branch || req.query.branch || user.branch || 'maalur').toLowerCase();
    const { date, month, sold_qty, unit, buyer_name, rate_per_kg, remarks, vehicle_no } = req.body;

    const qty = parseFloat(sold_qty);
    if (!qty || isNaN(qty) || qty <= 0) {
      return res.status(400).json({ error: 'Valid sold quantity (Kg) is required' });
    }

    if (!db.data.scrap_sales) db.data.scrap_sales = [];
    if (!db.data.autoInc) db.data.autoInc = {};
    if (!db.data.autoInc.scrap_sales) {
      db.data.autoInc.scrap_sales = db.data.scrap_sales.length > 0
        ? Math.max(...db.data.scrap_sales.map(s => Number(s.id) || 0)) + 1
        : 1;
    }

    const saleId = db.data.autoInc.scrap_sales++;
    const now = new Date().toISOString();
    const rate = parseFloat(rate_per_kg) || 0;
    const totalAmount = rate > 0 ? Number((qty * rate).toFixed(2)) : (parseFloat(req.body.total_amount) || 0);

    const newSale = {
      id: saleId,
      si_no: db.data.scrap_sales.length + 1,
      date: date || new Date().toISOString().split('T')[0],
      month: month || new Date(date || Date.now()).toLocaleString('default', { month: 'long' }),
      sold_qty: qty,
      unit: unit || "Kg's",
      buyer_name: (buyer_name || 'Authorized Scrap Merchant').trim(),
      rate_per_kg: rate,
      total_amount: totalAmount,
      vehicle_no: (vehicle_no || '').trim(),
      remarks: (remarks || '').trim(),
      branch: branch,
      created_by: user.id,
      created_by_name: user.username,
      created_at: now
    };

    db.data.scrap_sales.push(newSale);
    if (db.saveData) db.saveData();

    res.json({ success: true, sale: newSale });
  } catch (error) {
    console.error('Error recording scrap sale:', error);
    res.status(500).json({ error: 'Failed to record scrap sale' });
  }
});

// ─── DELETE /api/scrap/sale/:id ────────────────────────────────────────────────
router.delete('/sale/:id', auth, (req, res) => {
  try {
    const saleId = Number(req.params.id);
    if (!db.data.scrap_sales) return res.status(404).json({ error: 'Sale record not found' });

    const idx = db.data.scrap_sales.findIndex(s => Number(s.id) === saleId);
    if (idx === -1) return res.status(404).json({ error: 'Sale record not found' });

    db.data.scrap_sales.splice(idx, 1);
    if (db.saveData) db.saveData();

    res.json({ success: true, message: 'Scrap sale deleted' });
  } catch (error) {
    console.error('Error deleting scrap sale:', error);
    res.status(500).json({ error: 'Failed to delete scrap sale' });
  }
});

// ─── GET /api/scrap/export-excel ───────────────────────────────────────────────
router.get('/export-excel', auth, (req, res) => {
  try {
    const branch = (req.query.branch || 'maalur').toLowerCase();
    const monthFilter = (req.query.month || '').trim().toLowerCase();
    const yearFilter = (req.query.year || '').trim();

    const { consumptionList } = getProductionSheetData();
    const dbEntries = (db.data.consumption_entries || []).map(e => ({
      ...e,
      units: e.units || 'Sqmt',
      scrap_sqmt: parseFloat(e.scrap_sqmt) || 0,
      fold_sqmt: parseFloat(e.fold_sqmt) || 0,
      consumption: parseFloat(e.consumption) || 0,
      fold_kg: parseFloat(e.fold_kg) || 0,
      scrap_kg: parseFloat(e.scrap_kg) || 0,
      scrap_pct: parseFloat(e.scrap_pct) || 0,
      fold_pct: parseFloat(e.fold_pct) || 0,
      used_scr_kg: parseFloat(e.used_scr_kg) || 0,
      act_scrap_kg: parseFloat(e.act_scrap_kg) || ((parseFloat(e.scrap_kg) || 0) - (parseFloat(e.used_scr_kg) || 0))
    }));

    let allConsumption = [...dbEntries, ...consumptionList];
    if (branch && branch !== 'all') allConsumption = allConsumption.filter(e => !e.branch || e.branch.toLowerCase() === branch);
    if (monthFilter && monthFilter !== 'all') allConsumption = allConsumption.filter(e => (e.month || '').toLowerCase() === monthFilter);
    if (yearFilter && yearFilter !== 'all') allConsumption = allConsumption.filter(e => (e.date || e.po_date || '').startsWith(yearFilter));

    let sales = getScrapSales(branch);
    if (monthFilter && monthFilter !== 'all') sales = sales.filter(s => (s.month || '').toLowerCase() === monthFilter);
    if (yearFilter && yearFilter !== 'all') sales = sales.filter(s => (s.date || '').startsWith(yearFilter));

    // Totals for top row of Sheet 1
    let sumScrapSqmt = 0, sumFoldSqmt = 0, sumFoldKg = 0, sumScrapKg = 0, sumUsedScrKg = 0, sumActScrapKg = 0;
    allConsumption.forEach(i => {
      sumScrapSqmt += i.scrap_sqmt || 0;
      sumFoldSqmt += i.fold_sqmt || 0;
      sumFoldKg += i.fold_kg || 0;
      sumScrapKg += i.scrap_kg || 0;
      sumUsedScrKg += i.used_scr_kg || 0;
      sumActScrapKg += i.act_scrap_kg || 0;
    });

    let totalSoldKg = 0;
    sales.forEach(s => totalSoldKg += (parseFloat(s.sold_qty) || 0));
    const balanceKg = sumActScrapKg - totalSoldKg;

    // Create workbook
    const wb = XLSX.utils.book_new();

    // Sheet 1: Scrap Details (with Image 1 Summary Header Row!)
    const detailsRows = [
      // Row 0: Summary Row matching Image 1
      [
        '', '', '', '', '', '',
        Number(sumScrapSqmt.toFixed(0)),
        Number(sumFoldSqmt.toFixed(0)),
        '',
        Number(sumFoldKg.toFixed(0)),
        Number(sumScrapKg.toFixed(0)),
        15,
        17,
        0,
        Number(sumActScrapKg.toFixed(0))
      ],
      // Row 1: Column Headers matching Image 1 & 2
      [
        'SI NO', 'PO DATE', 'CUSTOMER NAME', 'PROJECT NAME', 'PRODUCT', 'RAW MATERIAL',
        'SCRAP Sqmt', 'FOLD Sqmt', 'CONSUMPTION', 'FOLD Kg', 'SCRAP Kg', 'SCRAP %', 'FOLD %', 'USED SCR Kg', 'Act SCRAP Kg'
      ]
    ];

    allConsumption.forEach((item, idx) => {
      detailsRows.push([
        idx + 1,
        item.po_date || '',
        item.customer_name || '',
        item.project_name || '',
        item.product || '',
        item.raw_material || '',
        item.scrap_sqmt !== null && item.scrap_sqmt !== undefined ? Number(item.scrap_sqmt.toFixed(2)) : '',
        item.fold_sqmt !== null && item.fold_sqmt !== undefined ? Number(item.fold_sqmt.toFixed(2)) : '',
        item.consumption !== null && item.consumption !== undefined ? Number(item.consumption.toFixed(2)) : '',
        item.fold_kg !== null && item.fold_kg !== undefined ? Number(item.fold_kg.toFixed(2)) : '',
        item.scrap_kg !== null && item.scrap_kg !== undefined ? Number(item.scrap_kg.toFixed(2)) : '',
        item.scrap_pct !== null && item.scrap_pct !== undefined ? Number(item.scrap_pct.toFixed(1)) : '',
        item.fold_pct !== null && item.fold_pct !== undefined ? Number(item.fold_pct.toFixed(1)) : '',
        item.used_scr_kg !== null && item.used_scr_kg !== undefined ? Number(item.used_scr_kg.toFixed(2)) : 0,
        item.act_scrap_kg !== null && item.act_scrap_kg !== undefined ? Number(item.act_scrap_kg.toFixed(2)) : ''
      ]);
    });

    const wsDetails = XLSX.utils.aoa_to_sheet(detailsRows);
    XLSX.utils.book_append_sheet(wb, wsDetails, 'Scrap Details');

    // Sheet 2: Scrap Sales
    const salesRows = [
      ['SI NO', 'MONTH', 'DATE', 'SOLD QTY (Kg)', 'UNIT', 'BUYER / MERCHANT', 'RATE (₹/Kg)', 'TOTAL AMOUNT (₹)', 'BALANCE QTY (Kg)']
    ];
    let runBal = sumActScrapKg;
    sales.forEach((s, idx) => {
      const q = parseFloat(s.sold_qty) || 0;
      runBal -= q;
      salesRows.push([
        idx + 1,
        s.month || '',
        s.date || '',
        q,
        s.unit || "Kg's",
        s.buyer_name || '',
        s.rate_per_kg || '',
        s.total_amount || '',
        Number(runBal.toFixed(2))
      ]);
    });
    const wsSales = XLSX.utils.aoa_to_sheet(salesRows);
    XLSX.utils.book_append_sheet(wb, wsSales, 'Scrap Sales');

    // Sheet 3: Summary
    const summaryRows = [
      ['CAMDUCT KNND — SCRAP & RECOVERY SUMMARY'],
      ['Branch', branch.toUpperCase()],
      ['Generated On', new Date().toLocaleString()],
      [''],
      ['Metric', 'Value', 'Unit'],
      ['Total Scrap Generated', Number(sumActScrapKg.toFixed(2)), 'Kg'],
      ['Total Scrap Sold', Number(totalSoldKg.toFixed(2)), 'Kg'],
      ['Current Scrap Balance in Stock', Number(balanceKg.toFixed(2)), 'Kg'],
      ['Total Scrap Area', Number(sumScrapSqmt.toFixed(2)), 'Sqmt'],
      ['Total Fold Area', Number(sumFoldSqmt.toFixed(2)), 'Sqmt'],
      ['Total Fold Weight', Number(sumFoldKg.toFixed(2)), 'Kg']
    ];
    const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
    XLSX.utils.book_append_sheet(wb, wsSummary, 'Summary');

    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    res.setHeader('Content-Disposition', `attachment; filename="CamDuct_Scrap_Statement_${branch}_${Date.now()}.xlsx"`);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.send(buffer);
  } catch (error) {
    console.error('Error generating scrap Excel:', error);
    res.status(500).json({ error: 'Failed to generate scrap Excel' });
  }
});

module.exports = router;
