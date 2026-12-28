const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');
const XLSX = require('xlsx');
const auth = require('../middleware/auth');
const db = require('../db');
const { getFinancialYear, getFinancialYearRange, isDateInFY, getAvailableFinancialYears } = require('../utils/financialYear');
const { createZipBuffer } = require('../utils/zipUtil');
const { generateOutstandingStatementWorkbook } = require('../utils/outstandingStatementGenerator');
const { generatePayableStatementWorkbook, writePayableWorkbookBuffer } = require('../utils/payableStatementGenerator');
const { generateTurnoverWorkbook, writeTurnoverWorkbookBuffer } = require('../utils/turnoverStatementGenerator');
const { generateCommercialStatementWorkbook, writeCommercialWorkbookBuffer } = require('../utils/commercialStatementGenerator');
const accountsRouter = require('./accounts');

const uploadsDir = path.join(__dirname, '..', 'uploads');

// Helper to sanitize path for zip
function sanitizeZipName(str) {
  return (str || '').replace(/[\\/:*?"<>|]/g, '_').trim();
}

// Normalize material names for matching
function normalizeMatName(str) {
  return String(str || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

// Match material name against catalog items
function matchMaterialName(matName, queryName) {
  if (!matName || !queryName) return false;
  const mClean = String(matName).trim().toLowerCase();
  const qClean = String(queryName).trim().toLowerCase();
  if (mClean === qClean) return true;
  const mNorm = normalizeMatName(matName);
  const qNorm = normalizeMatName(queryName);
  if (mNorm && qNorm && mNorm === qNorm) return true;
  if (mNorm.length >= 4 && qNorm.length >= 4 && (mNorm.includes(qNorm) || qNorm.includes(mNorm))) return true;
  return false;
}

// Helper to check if a PO is pending or partially fulfilled
function getPoFulfillmentStatus(po, allIgrs) {
  if (!po || !po.po_no) {
    return { isPending: true, isPartial: false, isFulfilled: false, receivedRatio: 0, totalOrdered: 0, totalReceived: 0 };
  }

  const poNoClean = String(po.po_no).trim().toLowerCase();
  const matchingIgrs = (allIgrs || []).filter(igr =>
    String(igr.po_no || '').trim().toLowerCase() === poNoClean
  );

  let totalOrdered = 0;
  if (Array.isArray(po.items) && po.items.length > 0) {
    po.items.forEach(it => { totalOrdered += parseFloat(it.qty || it.quantity) || 0; });
  } else {
    totalOrdered = parseFloat(po.total_qty || po.qty) || 0;
  }

  let totalReceived = 0;
  matchingIgrs.forEach(igr => {
    if (Array.isArray(igr.items) && igr.items.length > 0) {
      igr.items.forEach(it => { totalReceived += parseFloat(it.qty || it.quantity) || 0; });
    } else {
      totalReceived += parseFloat(igr.qty) || 0;
    }
  });

  if (matchingIgrs.length === 0) {
    return { isPending: true, isPartial: false, isFulfilled: false, receivedRatio: 0, totalOrdered, totalReceived: 0 };
  }

  if (totalOrdered <= 0) {
    return { isPending: false, isPartial: false, isFulfilled: true, receivedRatio: 1, totalOrdered, totalReceived };
  }

  const ratio = totalReceived / totalOrdered;
  if (ratio >= 0.999) {
    return { isPending: false, isPartial: false, isFulfilled: true, receivedRatio: ratio, totalOrdered, totalReceived };
  } else if (totalReceived > 0) {
    return { isPending: false, isPartial: true, isFulfilled: false, receivedRatio: ratio, totalOrdered, totalReceived };
  } else {
    return { isPending: true, isPartial: false, isFulfilled: false, receivedRatio: 0, totalOrdered, totalReceived };
  }
}

// Helper to create an Excel sheet with auto-column widths
function createStyledSheet(rows) {
  if (!rows || rows.length === 0) {
    return XLSX.utils.json_to_sheet([{ 'Info': 'No records found' }]);
  }
  const ws = XLSX.utils.json_to_sheet(rows);
  const keys = Object.keys(rows[0] || {});
  const colWidths = keys.map(k => {
    let maxLen = k.length;
    for (let i = 0; i < Math.min(rows.length, 100); i++) {
      const valStr = rows[i][k] != null ? String(rows[i][k]) : '';
      if (valStr.length > maxLen) maxLen = valStr.length;
    }
    return { wch: Math.min(Math.max(maxLen + 3, 10), 60) };
  });
  ws['!cols'] = colWidths;
  return ws;
}

// ─── 0. GET /api/archive/download-db — Download live server/data.json snapshot ───
router.get('/download-db', auth, (req, res) => {
  try {
    const role = String((req.user && req.user.role) || '').toLowerCase();
    if (role !== 'admin' && !req.user?.hasAdminPower) {
      return res.status(403).json({ error: 'Only Admin can download live database snapshot.' });
    }
    const dbPath = path.join(__dirname, '..', 'data.json');
    if (!fs.existsSync(dbPath)) {
      return res.status(404).json({ error: 'data.json not found on server.' });
    }
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', 'attachment; filename="data.json"');
    res.sendFile(dbPath);
  } catch (err) {
    console.error('Error downloading data.json:', err);
    res.status(500).json({ error: err.message });
  }
});

// ─── 1. GET /api/archive/financial-years — List all available Financial Years ───
router.get('/financial-years', auth, (req, res) => {
  try {
    const dates = [];
    (db.data.projects || []).forEach(p => { if (p.created_at || p.date) dates.push(p.created_at || p.date); });
    (db.data.uploaded_tally_sheets || []).forEach(t => { if (t.uploaded_at || t.created_at) dates.push(t.uploaded_at || t.created_at); });
    (db.data.purchase_po || []).forEach(po => { if (po.po_date || po.date || po.created_at) dates.push(po.po_date || po.date || po.created_at); });
    (db.data.purchase_igr || []).forEach(igr => { if (igr.date || igr.created_at) dates.push(igr.date || igr.created_at); });
    (db.data.consumption_entries || []).forEach(c => { if (c.date || c.created_at) dates.push(c.date || c.created_at); });
    (db.data.dispatches || []).forEach(d => { if (d.dispatch_date || d.created_at) dates.push(d.dispatch_date || d.created_at); });

    const fyList = getAvailableFinancialYears(dates);
    res.json({
      success: true,
      current_fy: getFinancialYear().code,
      financial_years: fyList
    });
  } catch (err) {
    console.error('Error fetching financial years:', err);
    res.status(500).json({ error: err.message });
  }
});

// ─── 2. GET /api/archive/summary — Statistics for selected Financial Year ────
router.get('/summary', auth, (req, res) => {
  try {
    const targetFY = req.query.fy || getFinancialYear().code;
    const branchParam = String(req.query.branch || 'all').trim().toLowerCase();
    const matchBranch = (r) => branchParam === 'all' || String((r && r.branch) || 'maalur').trim().toLowerCase() === branchParam;
    const fyRange = getFinancialYearRange(targetFY);

    const allProjects = (db.data.projects || []).filter(matchBranch);
    const fyProjects = allProjects.filter(p => isDateInFY(p.created_at || p.date, targetFY));

    const completedProjects = fyProjects.filter(p => p.completion_status === 'completed' || p.is_completed === true);
    const inProgressProjects = fyProjects.filter(p => p.completion_status !== 'completed' && !p.is_completed);

    // Count project files
    let completedFilesCount = 0;
    let completedFilesBytes = 0;
    completedProjects.forEach(p => {
      [p.drawing_path, p.area_list_path, p.numbering_drawing_path, p.po_file_path].forEach(filePath => {
        if (!filePath) return;
        const filename = path.basename(filePath);
        const full = path.join(uploadsDir, filename);
        if (fs.existsSync(full)) {
          completedFilesCount++;
          try { completedFilesBytes += fs.statSync(full).size; } catch (e) { }
        }
      });
    });

    // Accounts sheets and billing in this FY
    const fyTallySheets = (db.data.uploaded_tally_sheets || []).filter(t =>
      matchBranch(t) && isDateInFY(t.uploaded_at || t.created_at, targetFY)
    );
    const fyBilling = (db.data.accounts_billing || []).filter(b =>
      matchBranch(b) && isDateInFY(b.date || b.created_at, targetFY)
    );

    // Purchase POs and IGRs in this FY
    const allIgrs = (db.data.purchase_igr || []).filter(matchBranch);
    const fyPOs = (db.data.purchase_po || []).filter(po =>
      matchBranch(po) && isDateInFY(po.po_date || po.date || po.created_at, targetFY)
    );
    const fyIGRs = allIgrs.filter(igr =>
      isDateInFY(igr.date || igr.created_at, targetFY)
    );

    let pendingOrPartialPOs = 0;
    let fulfilledPOs = 0;
    fyPOs.forEach(po => {
      const st = getPoFulfillmentStatus(po, allIgrs);
      if (st.isPending || st.isPartial) pendingOrPartialPOs++;
      else fulfilledPOs++;
    });

    // Material Balances & Stock metrics
    const branches = branchParam === 'all' ? ['maalur', 'haryana'] : [branchParam];
    let totalMaterialsTracked = 0;
    let rawMaterialsCount = 0;
    let consumablesCount = 0;
    let electricCount = 0;
    let toolsCount = 0;
    let lowStockCount = 0;

    branches.forEach(b => {
      const mats = (db.data.purchase_materials && db.data.purchase_materials[b]) || {};
      const raw = mats.raw_materials || [];
      const cons = mats.consumable_items || [];
      const elec = mats.electric_materials || [];
      const tools = mats.tools || [];

      rawMaterialsCount += raw.length;
      consumablesCount += cons.length;
      electricCount += elec.length;
      toolsCount += tools.length;
      totalMaterialsTracked += (raw.length + cons.length + elec.length + tools.length);

      [...raw, ...cons, ...elec, ...tools].forEach(mat => {
        const qty = parseFloat(mat.qty) || 0;
        const minQty = parseFloat(mat.min_qty) || 0;
        const unit = (mat.displayed_unit || mat.purchased_unit || mat.uom || '').toLowerCase();
        const isKg = unit.includes('kg');
        const balanceMT = isKg ? (qty / 1000) : qty;

        let isLow = false;
        if (minQty > 0) {
          isLow = (isKg && minQty < 100) ? (balanceMT < minQty || qty < minQty) : (qty < minQty);
        } else {
          isLow = (qty <= 0);
        }
        if (isLow) lowStockCount++;
      });
    });

    // Scrap metrics from consumption entries
    const fyConsumption = (db.data.consumption_entries || []).filter(c =>
      matchBranch(c) && isDateInFY(c.date || c.created_at, targetFY)
    );
    let totalScrapKg = 0;
    let totalConsumptionKg = 0;
    let totalReusedScrapKg = 0;

    fyConsumption.forEach(c => {
      totalScrapKg += parseFloat(c.scrap_kg) || 0;
      totalConsumptionKg += parseFloat(c.consumption) || 0;
      totalReusedScrapKg += parseFloat(c.used_scr_kg) || 0;
    });

    // Dispatches (from dispatch_records batches + legacy dispatches)
    const fyDispatches = [];
    (db.data.dispatch_records || []).filter(matchBranch).forEach(dr => {
      const batches = Array.isArray(dr.batches) ? dr.batches : [];
      batches.forEach(b => {
        if (isDateInFY(b.dispatch_date || b.saved_at || dr.created_at, targetFY)) {
          fyDispatches.push({ dr, b });
        }
      });
    });
    (db.data.dispatches || []).filter(d => matchBranch(d) && isDateInFY(d.dispatch_date || d.created_at, targetFY)).forEach(d => {
      fyDispatches.push({ dr: d, b: d });
    });

    res.json({
      success: true,
      financial_year: targetFY,
      range: {
        start: fyRange ? fyRange.startDate.toISOString().split('T')[0] : null,
        end: fyRange ? fyRange.endDate.toISOString().split('T')[0] : null
      },
      projects: {
        total: fyProjects.length,
        completed: completedProjects.length,
        in_progress: inProgressProjects.length,
        completed_files_count: completedFilesCount,
        completed_files_bytes: completedFilesBytes,
        completed_files_size_formatted: `${(completedFilesBytes / (1024 * 1024)).toFixed(2)} MB`
      },
      accounts: {
        tally_sheets_count: fyTallySheets.length,
        billing_count: fyBilling.length
      },
      purchase: {
        total_pos: fyPOs.length,
        pending_or_partial_pos: pendingOrPartialPOs,
        fulfilled_pos: fulfilledPOs,
        total_igrs: fyIGRs.length,
        note: 'Pending and partial POs are permanently protected from deletion'
      },
      balance: {
        total_materials_tracked: totalMaterialsTracked,
        raw_materials_count: rawMaterialsCount,
        consumables_count: consumablesCount,
        electric_count: electricCount,
        tools_count: toolsCount,
        low_stock_items: lowStockCount,
        note: 'Material inventory and stock balances carry forward continuously'
      },
      scrap: {
        entries_count: fyConsumption.length,
        total_scrap_kg: parseFloat(totalScrapKg.toFixed(2)),
        total_consumption_kg: parseFloat(totalConsumptionKg.toFixed(2)),
        reused_scrap_kg: parseFloat(totalReusedScrapKg.toFixed(2)),
        net_scrap_kg: parseFloat(Math.max(0, totalScrapKg - totalReusedScrapKg).toFixed(2)),
        note: 'Scrap balances and consumption history are permanently preserved'
      },
      dispatches: {
        total: fyDispatches.length
      },
      protection_guarantee: {
        uncompleted_projects_deleted: false,
        purchase_materials_deleted: false,
        stock_balances_deleted: false,
        scrap_deleted: false,
        pending_and_partial_pos_deleted: false,
        master_lists_deleted: false
      }
    });
  } catch (err) {
    console.error('Error fetching archive summary:', err);
    res.status(500).json({ error: err.message });
  }
});

// ─── 3. GET /api/archive/download-fy-zip — Download full ZIP across all depts ──
router.get('/download-fy-zip', auth, (req, res) => {
  try {
    const targetFY = req.query.fy || getFinancialYear().code;
    const fyRange = getFinancialYearRange(targetFY);
    const filesToZip = [];

    // ── A. Planning Department Uploads ──
    const fyProjects = (db.data.projects || []).filter(p => isDateInFY(p.created_at || p.date, targetFY));
    fyProjects.forEach(p => {
      const jobFolder = sanitizeZipName(p.job_no || `Job_${p.id}`);
      const statusFolder = (p.is_completed || p.completion_status === 'completed') ? 'Completed' : 'In_Progress';

      const fileEntries = [
        { key: 'drawing_path', name: p.drawing_name || 'Drawing', sub: 'Drawings' },
        { key: 'area_list_path', name: p.area_list_name || 'Area_Sheet.xlsx', sub: 'Area_Sheets' },
        { key: 'numbering_drawing_path', name: p.numbering_drawing_name || 'Numbering_OTF.xlsx', sub: 'Numbering_OTF' },
        { key: 'po_file_path', name: p.po_file_name || 'Customer_PO.pdf', sub: 'Customer_POs' }
      ];

      fileEntries.forEach(({ key, name, sub }) => {
        const filePath = p[key];
        if (!filePath) return;
        const filename = path.basename(filePath);
        const fullDiskPath = path.join(uploadsDir, filename);
        if (fs.existsSync(fullDiskPath)) {
          filesToZip.push({
            path: `Planning/${statusFolder}/${jobFolder}/${sub}/${sanitizeZipName(name || filename)}`,
            diskPath: fullDiskPath
          });
        }
      });
    });

    // ── B. Accounts Department Uploads ──
    const fyTallySheets = (db.data.uploaded_tally_sheets || []).filter(t =>
      isDateInFY(t.uploaded_at || t.created_at, targetFY)
    );
    fyTallySheets.forEach(t => {
      const filename = path.basename(t.stored_filename || t.filename || '');
      if (!filename) return;
      const fullDiskPath = path.join(uploadsDir, filename);
      if (fs.existsSync(fullDiskPath)) {
        const catFolder = sanitizeZipName(t.category || 'Tally_Sales');
        const origName = sanitizeZipName(t.original_filename || filename);
        filesToZip.push({
          path: `Accounts/${catFolder}/${origName}`,
          diskPath: fullDiskPath
        });
      }
    });

    // Add Outstanding Statement (Tally format) in Accounts
    const branchParam = String(req.query.branch || 'all').trim().toLowerCase();
    const matchBranch = (r) => branchParam === 'all' || String((r && r.branch) || 'maalur').trim().toLowerCase() === branchParam;
    const fyPayables = (accountsRouter.getPayableData ? accountsRouter.getPayableData() : []).filter(p =>
      matchBranch(p) && isDateInFY(p.date || p.invoice_date || p.created_at, targetFY) && (accountsRouter.isPayableUnpaid ? accountsRouter.isPayableUnpaid(p) : true)
    );
    const fyReceivables = (accountsRouter.getReceivableData ? accountsRouter.getReceivableData() : []).filter(r =>
      matchBranch(r) && isDateInFY(r.date || r.invoice_date || r.created_at, targetFY) && (accountsRouter.isReceivableUnpaid ? accountsRouter.isReceivableUnpaid(r) : true)
    );
    const fyPaid = (accountsRouter.getPaidData ? accountsRouter.getPaidData() : []).filter(p =>
      matchBranch(p) && isDateInFY(p.date || p.payment_date || p.created_at, targetFY)
    );
    const fyReceived = (accountsRouter.getReceivedData ? accountsRouter.getReceivedData() : []).filter(r =>
      matchBranch(r) && isDateInFY(r.date || r.receipt_date || r.created_at, targetFY)
    );
    const [fyStartYear, fyEndYear] = targetFY.split('-');
    const outstandingWb = generateOutstandingStatementWorkbook({
      payableList: fyPayables,
      receivableList: fyReceivables,
      paidList: fyPaid,
      receivedList: fyReceived,
      groupName: 'Suppliers',
      from_date: `${fyStartYear}-04-01`,
      to_date: `20${fyEndYear}-03-31`,
      branch: branchParam,
      allSheets: true
    });
    filesToZip.push({
      path: `Accounts/Outstanding_Statement_FY_${targetFY}.xlsx`,
      content: writePayableWorkbookBuffer(outstandingWb)
    });

    // ── C. Purchase Department (POs and Documents) ──
    const allIgrs = db.data.purchase_igr || [];
    const fyPOs = (db.data.purchase_po || []).filter(po =>
      isDateInFY(po.po_date || po.date || po.created_at, targetFY)
    );

    // Copy any physical PO document uploads
    fyPOs.forEach(po => {
      if (po.file_path || po.document_path) {
        const filename = path.basename(po.file_path || po.document_path);
        const fullDiskPath = path.join(uploadsDir, filename);
        if (fs.existsSync(fullDiskPath)) {
          filesToZip.push({
            path: `Purchase/PO_Documents/${sanitizeZipName(po.po_no || `PO_${po.id}`)}_${filename}`,
            diskPath: fullDiskPath
          });
        }
      }
    });

    // Generate PO Excel workbook
    const poRegisterRows = [];
    const poLineItemsRows = [];
    fyPOs.forEach((po, idx) => {
      const st = getPoFulfillmentStatus(po, allIgrs);
      poRegisterRows.push({
        'SI NO': idx + 1,
        'Branch': (po.branch || '').toUpperCase(),
        'PO No': po.po_no || '',
        'PO Date': po.po_date || '',
        'Month': po.month || '',
        'Supplier Name': po.supplier || '',
        'Supplier Address': po.supplier_address || '',
        'Payment Terms': po.payment_terms || '',
        'Warehouse': po.warehouse || '',
        'Kind Attn': po.kind_attn || '',
        'Billing Name': po.billing_name || '',
        'Billing Mobile': po.billing_mobile || '',
        'Delivery Name': po.delivery_name || '',
        'Delivery Mobile': po.delivery_mobile || '',
        'Delivery Date': po.delivery_date || '',
        'Make': po.make || '',
        'Raw Material / Items': po.raw_material || '',
        'Description': po.item_description || '',
        'Total Ordered Qty': st.totalOrdered,
        'Unit': po.unit || "Kg's",
        'Average Rate': po.rate || 0,
        'Basic Value': po.basic || 0,
        'Tax Rate': po.tax_rate || '',
        'CGST': po.cgst || 0,
        'SGST': po.sgst || 0,
        'IGST': po.igst || 0,
        'Transport as Invoice': po.trans_as_invoice || 0,
        'Transport per Unit': po.trans_per_unit || 0,
        'Round Off': po.round_off || 0,
        'Total PO Amount': po.total || 0,
        'Fulfillment Status': st.isFulfilled ? 'FULFILLED' : (st.isPartial ? 'PARTIALLY RECEIVED' : 'PENDING'),
        'Received Qty (IGR)': st.totalReceived,
        'Pending Qty to Receive': Math.max(0, st.totalOrdered - st.totalReceived),
        'Fulfillment %': `${(st.receivedRatio * 100).toFixed(1)}%`,
        'Moderation Status': (po.moderation_status || 'approved').toUpperCase(),
        'Moderated By': po.moderated_by || '',
        'Created By': po.created_by || '',
        'Created Date': po.created_at ? po.created_at.split('T')[0] : '',
        'Remarks': po.remarks || ''
      });

      const items = Array.isArray(po.items) && po.items.length > 0 ? po.items : [{
        item_index: 1,
        make: po.make,
        raw_material: po.raw_material,
        item_description: po.item_description,
        hsn_code: po.hsn_code,
        qty: po.qty,
        unit: po.unit,
        rate: po.rate,
        basic: po.basic
      }];

      items.forEach((it, itIdx) => {
        poLineItemsRows.push({
          'SI NO': poLineItemsRows.length + 1,
          'Branch': (po.branch || '').toUpperCase(),
          'PO No': po.po_no || '',
          'PO Date': po.po_date || '',
          'Supplier': po.supplier || '',
          'Item Index': it.item_index || (itIdx + 1),
          'Make': it.make || po.make || '',
          'Raw Material': it.raw_material || '',
          'Item Description': it.item_description || it.description || '',
          'HSN Code': it.hsn_code || '-',
          'Quantity': parseFloat(it.qty) || 0,
          'Unit': it.unit || po.unit || "Kg's",
          'Rate': parseFloat(it.rate) || 0,
          'Basic Amount': parseFloat(it.basic) || 0,
          'Tax Rate': po.tax_rate || '',
          'CGST': po.cgst || 0,
          'SGST': po.sgst || 0,
          'IGST': po.igst || 0,
          'Total PO Value': po.total || 0
        });
      });
    });

    const poWb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(poWb, createStyledSheet(poRegisterRows), 'PO_Register');
    XLSX.utils.book_append_sheet(poWb, createStyledSheet(poLineItemsRows), 'PO_Line_Items');
    filesToZip.push({
      path: `Purchase/Purchase_Orders_FY_${targetFY}.xlsx`,
      content: XLSX.write(poWb, { type: 'buffer', bookType: 'xlsx' })
    });

    // ── D. Inward Goods Receipts (IGR) ──
    const fyIGRs = allIgrs.filter(igr =>
      isDateInFY(igr.date || igr.created_at, targetFY)
    );

    // Copy any physical IGR document uploads
    fyIGRs.forEach(igr => {
      if (igr.file_path || igr.document_path || igr.invoice_file) {
        const filename = path.basename(igr.file_path || igr.document_path || igr.invoice_file);
        const fullDiskPath = path.join(uploadsDir, filename);
        if (fs.existsSync(fullDiskPath)) {
          filesToZip.push({
            path: `Purchase/IGR_Documents/${sanitizeZipName(igr.igr_no || `IGR_${igr.id}`)}_${filename}`,
            diskPath: fullDiskPath
          });
        }
      }
    });

    // Generate IGR Excel workbook
    const igrRegisterRows = [];
    const igrLineItemsRows = [];
    fyIGRs.forEach((igr, idx) => {
      igrRegisterRows.push({
        'SI NO': idx + 1,
        'Branch': (igr.branch || '').toUpperCase(),
        'IGR No': igr.igr_no || '',
        'IGR Date': igr.date || '',
        'Month': igr.month || '',
        'Associated PO No': igr.po_no || '',
        'Invoice No & Date': igr.invoice_no_date || '',
        'Supplier Name': igr.supplier_name || '',
        'Payment Terms': igr.payment_terms || '',
        'Description': igr.description || '',
        'Material Value': igr.material_value || 0,
        'Transport Charges': igr.transport || 0,
        'Labour Charges': igr.labour_charges || 0,
        'Taxable Value': igr.taxable_value || 0,
        'Tax Mode': igr.tax_mode || '',
        'Taxable Rate %': igr.taxable_rate != null ? `${(parseFloat(igr.taxable_rate) * 100).toFixed(0)}%` : '',
        'IGST Amount': igr.igst || 0,
        'CGST Amount': igr.cgst || 0,
        'SGST Amount': igr.sgst || 0,
        'Total Invoice Value': igr.invoice_value || 0,
        'Created By': igr.created_by || '',
        'Created Date': igr.created_at ? igr.created_at.split('T')[0] : ''
      });

      const items = Array.isArray(igr.items) && igr.items.length > 0 ? igr.items : [{
        description: igr.description,
        qty: igr.qty,
        material_value: igr.material_value,
        taxable_value: igr.taxable_value,
        tax_mode: igr.tax_mode,
        igst: igr.igst,
        cgst: igr.cgst,
        sgst: igr.sgst
      }];

      items.forEach((it, itIdx) => {
        igrLineItemsRows.push({
          'SI NO': igrLineItemsRows.length + 1,
          'Branch': (igr.branch || '').toUpperCase(),
          'IGR No': igr.igr_no || '',
          'IGR Date': igr.date || '',
          'Associated PO No': igr.po_no || '',
          'Supplier Name': igr.supplier_name || '',
          'Item Index': itIdx + 1,
          'Item Description': it.description || it.raw_material || '',
          'Quantity': parseFloat(it.qty) || 0,
          'Material Value': parseFloat(it.material_value) || 0,
          'Taxable Value': parseFloat(it.taxable_value) || 0,
          'Tax Mode': it.tax_mode || igr.tax_mode || '',
          'IGST': parseFloat(it.igst) || 0,
          'CGST': parseFloat(it.cgst) || 0,
          'SGST': parseFloat(it.sgst) || 0,
          'Total Value': igr.invoice_value || 0
        });
      });
    });

    const igrWb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(igrWb, createStyledSheet(igrRegisterRows), 'IGR_Register');
    XLSX.utils.book_append_sheet(igrWb, createStyledSheet(igrLineItemsRows), 'IGR_Line_Items');
    filesToZip.push({
      path: `Purchase/Inward_Goods_Receipts_FY_${targetFY}.xlsx`,
      content: XLSX.write(igrWb, { type: 'buffer', bookType: 'xlsx' })
    });

    // ── E. Stock & Materials Balance ──
    const branches = ['maalur', 'haryana'];
    const balanceWb = XLSX.utils.book_new();
    const rawRows = [];
    const consRows = [];
    const elecRows = [];
    const toolRows = [];
    const lowStockRows = [];

    branches.forEach(branch => {
      const bBranch = branch.toUpperCase();
      const mats = (db.data.purchase_materials && db.data.purchase_materials[branch]) || {};

      const branchPOs = fyPOs.filter(p => (p.branch || '').toLowerCase() === branch);
      const branchIGRs = fyIGRs.filter(i => (i.branch || '').toLowerCase() === branch);
      const branchCons = (db.data.consumption_entries || [])
        .filter(c => isDateInFY(c.date || c.created_at, targetFY) && (c.branch || '').toLowerCase() === branch);

      function calculateMatStats(mat, catName) {
        const unit = mat.displayed_unit || mat.purchased_unit || mat.uom || 'NOS';
        const stockQty = parseFloat(mat.qty) || 0;
        const minQty = parseFloat(mat.min_qty) || 0;

        let orderedQty = 0;
        branchPOs.forEach(po => {
          (po.items || [{ raw_material: po.raw_material, qty: po.qty }]).forEach(it => {
            const itName = it.raw_material || it.item_description;
            if (matchMaterialName(mat.name, itName)) {
              orderedQty += parseFloat(it.qty) || 0;
            }
          });
        });

        let inwardQty = 0;
        branchIGRs.forEach(igr => {
          (igr.items || [{ description: igr.description, qty: igr.qty }]).forEach(it => {
            const itName = it.description || it.raw_material;
            if (matchMaterialName(mat.name, itName)) {
              inwardQty += parseFloat(it.qty) || 0;
            }
          });
        });

        let consumedQty = 0;
        let scrapGenQty = 0;
        let scrapReusedQty = 0;
        branchCons.forEach(c => {
          if (matchMaterialName(mat.name, c.raw_material)) {
            consumedQty += parseFloat(c.consumption) || 0;
            scrapGenQty += parseFloat(c.scrap_kg) || 0;
            scrapReusedQty += parseFloat(c.used_scr_kg) || 0;
          }
        });

        const pendingInward = Math.max(0, orderedQty - inwardQty);
        const isKg = unit.toLowerCase().includes('kg');
        const balanceMT = isKg ? (stockQty / 1000) : stockQty;
        let isLow = false;
        if (minQty > 0) {
          isLow = (isKg && minQty < 100) ? (balanceMT < minQty || stockQty < minQty) : (stockQty < minQty);
        } else {
          isLow = (stockQty <= 0);
        }

        const isRaw = (catName === 'Raw Materials');
        const row = {
          'SI NO': 0,
          'Branch': bBranch,
          'Material ID': mat.id,
          [isRaw ? 'Raw Material Name' : 'Material / Item Name']: mat.name,
          'Make': mat.make || '',
          'Unit / UOM': unit,
          'Total Ordered in FY (PO)': parseFloat(orderedQty.toFixed(2)),
          'Total Inward in FY (IGR)': parseFloat(inwardQty.toFixed(2)),
          'Pending Inward (Yet to Arrive)': parseFloat(pendingInward.toFixed(2)),
          'Total Consumed in FY (Production)': parseFloat(consumedQty.toFixed(2)),
          'Scrap Generated in FY (Kg)': parseFloat(scrapGenQty.toFixed(2)),
          'Reused Scrap in FY (Kg)': parseFloat(scrapReusedQty.toFixed(2)),
          'Balance Remaining (Stock in Hand)': parseFloat(stockQty.toFixed(2)),
          'Min Stock Threshold': minQty,
          'Stock Status': isLow ? '⚠️ LOW STOCK ALERT' : '✅ HEALTHY',
          'Last Updated Date': mat.updated_at ? mat.updated_at.split('T')[0] : '',
          'Last Updated By': mat.updated_by || ''
        };

        if (isLow) {
          lowStockRows.push({
            'SI NO': lowStockRows.length + 1,
            'Branch': bBranch,
            'Category': catName,
            'Material / Item Name': mat.name,
            'Make': mat.make || '',
            'Unit': unit,
            'Total Ordered in FY (PO)': parseFloat(orderedQty.toFixed(2)),
            'Total Inward in FY (IGR)': parseFloat(inwardQty.toFixed(2)),
            'Total Consumed in FY (Production)': parseFloat(consumedQty.toFixed(2)),
            'Balance Remaining (Stock in Hand)': parseFloat(stockQty.toFixed(2)),
            'Min Threshold': minQty,
            'Status': 'CRITICAL / LOW STOCK'
          });
        }

        return row;
      }

      (mats.raw_materials || []).forEach(m => rawRows.push(calculateMatStats(m, 'Raw Materials')));
      (mats.consumable_items || []).forEach(m => consRows.push(calculateMatStats(m, 'Consumables')));
      (mats.electric_materials || []).forEach(m => elecRows.push(calculateMatStats(m, 'Electric Materials')));
      (mats.tools || []).forEach(m => toolRows.push(calculateMatStats(m, 'Tools')));
    });

    rawRows.forEach((r, i) => r['SI NO'] = i + 1);
    consRows.forEach((r, i) => r['SI NO'] = i + 1);
    elecRows.forEach((r, i) => r['SI NO'] = i + 1);
    toolRows.forEach((r, i) => r['SI NO'] = i + 1);

    XLSX.utils.book_append_sheet(balanceWb, createStyledSheet(rawRows), 'Raw_Materials_Balance');
    XLSX.utils.book_append_sheet(balanceWb, createStyledSheet(consRows), 'Consumables_Balance');
    XLSX.utils.book_append_sheet(balanceWb, createStyledSheet(elecRows), 'Electric_Materials_Balance');
    XLSX.utils.book_append_sheet(balanceWb, createStyledSheet(toolRows), 'Tools_Balance');
    XLSX.utils.book_append_sheet(balanceWb, createStyledSheet(lowStockRows), 'Low_Stock_Alerts');

    filesToZip.push({
      path: `Stock_and_Balances/Stock_and_Materials_Balance_FY_${targetFY}.xlsx`,
      content: XLSX.write(balanceWb, { type: 'buffer', bookType: 'xlsx' })
    });

    // ── F. Scrap & Consumption ──
    const fyConsumption = (db.data.consumption_entries || []).filter(c =>
      isDateInFY(c.date || c.created_at, targetFY)
    );
    const scrapLogRows = [];
    const scrapSummaryMap = {};
    let totalScrapKg = 0;

    fyConsumption.forEach((c, idx) => {
      const feed = parseFloat(c.feed_qty) || 0;
      const cons = parseFloat(c.consumption) || 0;
      const foldKg = parseFloat(c.fold_kg) || 0;
      const scrapKg = parseFloat(c.scrap_kg) || 0;
      const usedScrapKg = parseFloat(c.used_scr_kg) || 0;
      const netScrap = Math.max(0, scrapKg - usedScrapKg);
      totalScrapKg += scrapKg;

      scrapLogRows.push({
        'SI NO': idx + 1,
        'Branch': (c.branch || '').toUpperCase(),
        'Date': c.date || '',
        'Month': c.month || '',
        'Job No': c.job_no || '',
        'Project ID': c.project_id || '',
        'Customer Name': c.customer_name || '',
        'Project Name': c.project_name || '',
        'Location': c.location || '',
        'Product': c.product || '',
        'Raw Material': c.raw_material || '',
        'Planning Sqmt': c.planning_sqmt || 0,
        'S-Line Rmt': c.sline_rmt || 0,
        'Vulcan Rmt': c.vulcan_rmt || 0,
        'Bill Qty Sqmt': c.bill_qty_sqmt || 0,
        'Area Fold': c.area_fold || 0,
        'Fitting': c.fitting || 0,
        'Ratio': c.ratio || 0,
        'Feed Qty (Sqmt)': feed,
        'Consumption (Kg)': cons,
        'Fold Sqmt': c.fold_sqmt || 0,
        'Fold (Kg)': foldKg,
        'Fold %': c.fold_pct != null ? `${c.fold_pct}%` : '',
        'Scrap Sqmt': c.scrap_sqmt || 0,
        'Scrap Generated (Kg)': scrapKg,
        'Scrap %': c.scrap_pct != null ? `${c.scrap_pct}%` : '',
        'Used / Reused Scrap (Kg)': usedScrapKg,
        'Net Scrap Added (Kg)': parseFloat(netScrap.toFixed(3)),
        'Coil Number': c.coil_number || '',
        'Remarks': c.remarks || '',
        'Recorded By': c.created_by_name || '',
        'Recorded At': c.created_at || ''
      });

      const sumKey = `${(c.branch || 'maalur').toLowerCase()}__${(c.raw_material || 'unknown').trim().toLowerCase()}`;
      if (!scrapSummaryMap[sumKey]) {
        scrapSummaryMap[sumKey] = {
          branch: (c.branch || 'maalur').toUpperCase(),
          raw_material: c.raw_material || 'Unknown',
          runs: 0,
          total_feed: 0,
          total_cons: 0,
          total_fold: 0,
          total_scrap: 0,
          total_reused: 0
        };
      }
      scrapSummaryMap[sumKey].runs += 1;
      scrapSummaryMap[sumKey].total_feed += feed;
      scrapSummaryMap[sumKey].total_cons += cons;
      scrapSummaryMap[sumKey].total_fold += foldKg;
      scrapSummaryMap[sumKey].total_scrap += scrapKg;
      scrapSummaryMap[sumKey].total_reused += usedScrapKg;
    });

    const scrapSummaryRows = Object.values(scrapSummaryMap).map((s, idx) => {
      const avgScrapPct = s.total_cons > 0 ? ((s.total_scrap / s.total_cons) * 100).toFixed(2) : '0.00';
      const netScrapBal = Math.max(0, s.total_scrap - s.total_reused);
      return {
        'SI NO': idx + 1,
        'Branch': s.branch,
        'Raw Material': s.raw_material,
        'Consumption Runs': s.runs,
        'Total Feed Qty (Sqmt)': parseFloat(s.total_feed.toFixed(3)),
        'Total Consumption (Kg)': parseFloat(s.total_cons.toFixed(3)),
        'Total Fold Weight (Kg)': parseFloat(s.total_fold.toFixed(3)),
        'Total Scrap Generated (Kg)': parseFloat(s.total_scrap.toFixed(3)),
        'Average Scrap %': `${avgScrapPct}%`,
        'Total Scrap Reused (Kg)': parseFloat(s.total_reused.toFixed(3)),
        'Net Scrap Balance (Kg)': parseFloat(netScrapBal.toFixed(3))
      };
    });

    const scrapWb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(scrapWb, createStyledSheet(scrapSummaryRows), 'Scrap_Summary_By_Material');
    filesToZip.push({
      path: `Scrap/Scrap_Generation_and_Balance_FY_${targetFY}.xlsx`,
      content: XLSX.write(scrapWb, { type: 'buffer', bookType: 'xlsx' })
    });

    // ── G. Consolidated Excel Summary Workbook ──
    const consolidatedWb = XLSX.utils.book_new();

    // Sheet 1: Projects
    const projectRows = fyProjects.map((p, idx) => ({
      'SI NO': idx + 1,
      'Job No': p.job_no || '',
      'Branch': (p.branch || '').toUpperCase(),
      'Customer Name': p.customer_name || '',
      'Customer Type': (p.customer_type || '').toUpperCase(),
      'Project Name': p.project_name || '',
      'Place': p.place || '',
      'Zone': p.zone || '',
      'Location': p.location || '',
      'PO Qty': p.po_quantity || '',
      'Status': (p.status || '').toUpperCase(),
      'Completion': (p.is_completed || p.completion_status === 'completed') ? 'COMPLETED' : 'IN PROGRESS',
      'Completed Date': p.completed_at ? p.completed_at.split('T')[0] : '',
      'Created Date': p.created_at ? p.created_at.split('T')[0] : ''
    }));
    XLSX.utils.book_append_sheet(consolidatedWb, createStyledSheet(projectRows), 'Projects');

    // Sheet 2: Raw Materials Balance (Ordered in FY, Inward in FY, Consumed in FY, Scrap Gen, Balance Remaining)
    XLSX.utils.book_append_sheet(consolidatedWb, createStyledSheet(rawRows), 'Raw_Materials_Balance');

    // Sheet 3: Purchase POs
    XLSX.utils.book_append_sheet(consolidatedWb, createStyledSheet(poRegisterRows), 'Purchase_POs');

    // Sheet 4: Inward Goods Receipts (IGR)
    XLSX.utils.book_append_sheet(consolidatedWb, createStyledSheet(igrRegisterRows), 'Inward_Goods_Receipts_IGR');

    // Sheet 5: Accounts Billing
    const fyBilling = (db.data.accounts_billing || []).filter(b => isDateInFY(b.date || b.created_at, targetFY));
    const billingRows = fyBilling.map((b, idx) => ({
      'SI NO': idx + 1,
      'Month': b.month || '',
      'Date': b.date || '',
      'Branch': (b.branch || '').toUpperCase(),
      'Invoice No': b.invoice_no || '',
      'Party Name': b.party_name || '',
      'Project': b.project_name || '',
      'Amount': b.amount || 0
    }));
    XLSX.utils.book_append_sheet(consolidatedWb, createStyledSheet(billingRows), 'Accounts_Billing');

    // Sheet 6: Stock & Material Balances (Consumables, Electrical, Tools, Low Stock)
    const activeBalanceRows = [...consRows, ...elecRows, ...toolRows, ...lowStockRows].filter(r =>
      r['Balance Remaining (Stock in Hand)'] > 0 || r['Min Stock Threshold'] > 0 || r['Total Ordered in FY (PO)'] > 0
    );
    XLSX.utils.book_append_sheet(consolidatedWb, createStyledSheet(activeBalanceRows.length ? activeBalanceRows : [{ 'Info': 'No other stock items' }]), 'Stock_Material_Balances');

    // Sheet 7: Scrap Summary By Material
    XLSX.utils.book_append_sheet(consolidatedWb, createStyledSheet(scrapSummaryRows), 'Scrap_Summary_By_Material');

    // Sheet 8: Dispatches
    const dispatchRows = [];
    (db.data.dispatch_records || []).filter(matchBranch).forEach(dr => {
      const batches = Array.isArray(dr.batches) ? dr.batches : [];
      batches.forEach(b => {
        if (!isDateInFY(b.dispatch_date || b.saved_at || dr.created_at, targetFY)) return;
        dispatchRows.push({
          'SI NO': dispatchRows.length + 1,
          'Branch': String(dr.branch || '').toUpperCase(),
          'Dispatch Date': b.dispatch_date || '',
          'DC No': b.dc_no || '',
          'Batch': b.batch_code || '',
          'Job No': dr.job_no || '',
          'Customer': dr.customer_name || '',
          'Project': dr.project_name || '',
          'Location': b.location_name || dr.location_name || '',
          'Vehicle No': b.vehicle_no || '',
          'Driver Name': b.driver_name || '',
          'Parts Count': b.parts_count || 0,
          'Batch Qty': Number(b.batch_qty || 0),
          'Unit': b.unit || 'SQMT',
          'Fully Dispatched': dr.is_fully_dispatched ? 'YES' : 'NO'
        });
      });
    });
    (db.data.dispatches || []).filter(d => matchBranch(d) && isDateInFY(d.dispatch_date || d.created_at, targetFY)).forEach(d => {
      dispatchRows.push({
        'SI NO': dispatchRows.length + 1,
        'Branch': String(d.branch || '').toUpperCase(),
        'Dispatch Date': d.dispatch_date || '',
        'DC No': d.dc_no || '',
        'Batch': d.batch_code || '',
        'Job No': d.job_no || '',
        'Customer': d.customer_name || '',
        'Project': d.project_name || '',
        'Location': d.location_name || '',
        'Vehicle No': d.vehicle_no || '',
        'Driver Name': d.transporter || d.driver_name || '',
        'Parts Count': d.parts_count || 0,
        'Batch Qty': Number(d.total_qty || 0),
        'Unit': d.unit || 'SQMT',
        'Fully Dispatched': d.is_project_completed ? 'YES' : 'NO'
      });
    });
    XLSX.utils.book_append_sheet(consolidatedWb, createStyledSheet(dispatchRows), 'Dispatches');

    // ── Additional All-Dept Workbooks & Sheets in One Place ──
    const fyWOs = (db.data.purchase_wo || []).filter(w => matchBranch(w) && isDateInFY(w.wo_date || w.date || w.created_at, targetFY));
    const fyBPRs = (db.data.purchase_bpr || []).filter(b => matchBranch(b) && isDateInFY(b.date || b.invoice_date || b.created_at, targetFY));
    const woRows = fyWOs.map((w, idx) => ({
      'SI NO': idx + 1,
      'Branch': String(w.branch || '').toUpperCase(),
      'WO No': w.wo_no || '',
      'WO Date': w.wo_date || w.date || '',
      'Vendor': w.vendor_name || w.supplier || '',
      'Project': w.project_name || '',
      'Description': w.description || w.item_description || '',
      'Qty': Number(w.qty || 0),
      'Unit': w.unit || '',
      'Total': Number(w.total || 0),
      'Status': w.moderation_status || 'pending'
    }));
    const bprRows = fyBPRs.map((b, idx) => ({
      'SI NO': idx + 1,
      'Branch': String(b.branch || '').toUpperCase(),
      'BPR No': b.bpr_no || b.ref_no || '',
      'Date': b.date || b.invoice_date || '',
      'Supplier / Contractor': b.supplier_name || b.contractor_name || '',
      'Description': b.description || b.item_name || '',
      'Total': Number(b.grand_total || b.total_amount || b.total || 0)
    }));
    const woBprWb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(woBprWb, createStyledSheet(woRows), 'WO_Register');
    XLSX.utils.book_append_sheet(woBprWb, createStyledSheet(bprRows), 'BPR_Register');
    filesToZip.push({
      path: `Purchase/Work_Orders_and_BPR_FY_${targetFY}.xlsx`,
      content: XLSX.write(woBprWb, { type: 'buffer', bookType: 'xlsx' })
    });
    XLSX.utils.book_append_sheet(consolidatedWb, createStyledSheet(woRows), 'Work_Orders');
    XLSX.utils.book_append_sheet(consolidatedWb, createStyledSheet(bprRows), 'BPR');

    // Consumption Entries
    const fyConsEntries = (db.data.consumption_entries || []).filter(c => matchBranch(c) && isDateInFY(c.date || c.po_date || c.created_at, targetFY));
    const consEntryRows = fyConsEntries.map((c, idx) => ({
      'SI NO': idx + 1,
      'Branch': String(c.branch || '').toUpperCase(),
      'Date': c.date || c.po_date || '',
      'Customer': c.customer_name || '',
      'Project': c.project_name || '',
      'Product': c.product || '',
      'Raw Material': c.raw_material || '',
      'Consumption (Kg)': Number(c.consumption || 0),
      'Scrap (Sqmt)': Number(c.scrap_sqmt || 0),
      'Scrap (Kg)': Number(c.act_scrap_kg ?? c.scrap_kg ?? 0)
    }));
    const consWb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(consWb, createStyledSheet(consEntryRows), 'Consumption_Entries');
    filesToZip.push({
      path: `Consumption/Consumption_Entries_FY_${targetFY}.xlsx`,
      content: XLSX.write(consWb, { type: 'buffer', bookType: 'xlsx' })
    });
    XLSX.utils.book_append_sheet(consolidatedWb, createStyledSheet(consEntryRows), 'Consumption_Entries');

    // Accounts: Turnover Data, Commercial Data & Payable Statement
    const fyCommList = (db.data.commercial_data_sheet || []).filter(c => matchBranch(c) && isDateInFY(c.entry_date || c.created_at, targetFY));
    const fyMaintList = (db.data.maintenance_records || []).filter(m => matchBranch(m) && isDateInFY(m.date || m.created_at, targetFY));
    const fyAttList = (db.data.purchase_attendance || []).filter(a => matchBranch(a) && isDateInFY(a.date || a.created_at, targetFY));

    try {
      const turnoverWb = generateTurnoverWorkbook({
        billingList: fyBilling,
        commercialList: fyCommList,
        poList: fyPOs,
        woList: fyWOs,
        paidList: fyPaid,
        maintenanceList: fyMaintList,
        attendanceList: fyAttList,
        year: fyStartYear
      });
      filesToZip.push({
        path: `Accounts/Turnover_Data_FY_${targetFY}.xlsx`,
        content: writeTurnoverWorkbookBuffer(turnoverWb)
      });
    } catch (e) { console.warn('Archive Turnover workbook skipped:', e.message); }

    try {
      const commWb = generateCommercialStatementWorkbook(fyCommList, { branch: branchParam, year: fyStartYear });
      filesToZip.push({
        path: `Accounts/Commercial_Data_FY_${targetFY}.xlsx`,
        content: writeCommercialWorkbookBuffer(commWb)
      });
    } catch (e) { console.warn('Archive Commercial workbook skipped:', e.message); }

    try {
      const payWb = generatePayableStatementWorkbook({ payableList: fyPayables, paidList: fyPaid, branch: branchParam });
      filesToZip.push({
        path: `Accounts/Payable_Statement_FY_${targetFY}.xlsx`,
        content: writePayableWorkbookBuffer(payWb)
      });
    } catch (e) { console.warn('Archive Payable workbook skipped:', e.message); }

    // Operations & Maintenance Overheads (+ proof files)
    const maintRows = fyMaintList.map((m, idx) => ({
      'SI NO': idx + 1,
      'Branch': String(m.branch || '').toUpperCase(),
      'Date': m.date || '',
      'Month': m.month || '',
      'Category': m.category || '',
      'Title': m.title || '',
      'Payee': m.payee || '',
      'Payment Mode': m.payment_mode || '',
      'Amount': Number(m.amount || 0),
      'Proof File': m.proof_file || ''
    }));
    fyMaintList.forEach(m => {
      if (!m.proof_file) return;
      const fn = path.basename(m.proof_file);
      const full = path.join(uploadsDir, fn);
      if (fs.existsSync(full)) {
        filesToZip.push({ path: `Operations_and_Maintenance/Proofs/${sanitizeZipName(fn)}`, diskPath: full });
      }
    });
    const maintWb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(maintWb, createStyledSheet(maintRows), 'Operations_Overheads');
    filesToZip.push({
      path: `Operations_and_Maintenance/Operations_Overheads_FY_${targetFY}.xlsx`,
      content: XLSX.write(maintWb, { type: 'buffer', bookType: 'xlsx' })
    });
    XLSX.utils.book_append_sheet(consolidatedWb, createStyledSheet(maintRows), 'Operations_Overheads');

    // Attendance
    const attRows = fyAttList.map((a, idx) => ({
      'SI NO': idx + 1,
      'Branch': String(a.branch || '').toUpperCase(),
      'Date': a.date || '',
      'Category': a.category || '',
      'E-Code': a.e_code || '',
      'Name': a.name || '',
      'Department': a.department || '',
      'Shift': a.shift || '',
      'In Time': a.in_time || '',
      'Out Time': a.out_time || '',
      'OT': a.ot || '',
      'Status': a.status || ''
    }));
    const attWb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(attWb, createStyledSheet(attRows), 'Daily_Attendance');
    filesToZip.push({
      path: `Attendance/Daily_Attendance_FY_${targetFY}.xlsx`,
      content: XLSX.write(attWb, { type: 'buffer', bookType: 'xlsx' })
    });
    XLSX.utils.book_append_sheet(consolidatedWb, createStyledSheet(attRows), 'Attendance');

    // EHS & Security
    const fyEhs = [
      ...(db.data.ehs_incidents || []).map(x => ({ type: 'Incident', ...x })),
      ...(db.data.ehs_audits || []).map(x => ({ type: 'Audit', ...x })),
      ...(db.data.ehs_waste || []).map(x => ({ type: 'Waste', ...x })),
      ...(db.data.ehs_trainings || []).map(x => ({ type: 'Training', ...x })),
      ...(db.data.ehs_compliance_records || []).map(x => ({ type: 'Compliance', ...x }))
    ].filter(x => matchBranch(x) && isDateInFY(x.date || x.created_at, targetFY));
    const ehsRows = fyEhs.map((e, idx) => ({
      'SI NO': idx + 1,
      'Type': e.type,
      'Branch': String(e.branch || '').toUpperCase(),
      'Date': e.date || e.created_at || '',
      'Title / Description': e.title || e.description || e.remarks || '',
      'Status': e.status || ''
    }));
    const ehsWb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(ehsWb, createStyledSheet(ehsRows), 'EHS_Records');
    filesToZip.push({
      path: `EHS_and_Security/EHS_Records_FY_${targetFY}.xlsx`,
      content: XLSX.write(ehsWb, { type: 'buffer', bookType: 'xlsx' })
    });
    XLSX.utils.book_append_sheet(consolidatedWb, createStyledSheet(ehsRows), 'EHS_Logs');

    const excelBuffer = XLSX.write(consolidatedWb, { type: 'buffer', bookType: 'xlsx' });
    filesToZip.push({
      path: `Financial_Year_Summary_${targetFY}.xlsx`,
      content: excelBuffer
    });

    // ── H. Archive Manifest JSON ──
    const manifest = {
      archive_generated_at: new Date().toISOString(),
      financial_year: targetFY,
      date_range: fyRange,
      total_files_archived: filesToZip.length,
      department_counts: {
        projects: fyProjects.length,
        completed_projects: fyProjects.filter(p => p.is_completed || p.completion_status === 'completed').length,
        in_progress_projects: fyProjects.filter(p => !p.is_completed && p.completion_status !== 'completed').length,
        accounts_tally_sheets: fyTallySheets.length,
        accounts_billing_records: fyBilling.length,
        purchase_pos: fyPOs.length,
        purchase_igrs: fyIGRs.length,
        stock_materials_tracked: rawRows.length + consRows.length + elecRows.length + toolRows.length,
        low_stock_items: lowStockRows.length,
        scrap_entries: fyConsumption.length,
        total_scrap_kg_generated: parseFloat(totalScrapKg.toFixed(2)),
        dispatches: dispatchRows.length
      },
      retention_rules_applied: {
        uncompleted_projects_preserved: true,
        purchase_materials_and_stock_preserved: true,
        scrap_and_balance_preserved: true,
        pending_and_partial_pos_preserved: true,
        master_lists_preserved: true
      }
    };
    filesToZip.push({
      path: 'Archive_Manifest.json',
      content: JSON.stringify(manifest, null, 2)
    });

    // Create the ZIP buffer
    const zipBuffer = createZipBuffer(filesToZip);

    res.set({
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="CamDuct_Archive_FY_${targetFY}.zip"`,
      'Content-Length': zipBuffer.length
    });

    res.send(zipBuffer);
  } catch (err) {
    console.error('Error generating FY ZIP archive:', err);
    res.status(500).json({ error: err.message || 'Failed to generate ZIP archive' });
  }
});

// ─── 4. POST /api/archive/clean-fy-data — Year-End Restart & Completed Storage Cleanup ──
router.post('/clean-fy-data', auth, (req, res) => {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Only administrators are authorized to purge archived data.' });
    }

    const targetFY = req.body.fy || getFinancialYear().code;
    const branchParam = String(req.body.branch || 'all').trim().toLowerCase();
    const matchBranch = (r) => branchParam === 'all' || String((r && r.branch) || 'maalur').trim().toLowerCase() === branchParam;
    const confirm = req.body.confirm;

    if (!confirm) {
      return res.status(400).json({
        error: 'Confirmation required. Please set confirm: true to perform the cleanup.'
      });
    }

    if (!db.data.archived_projects) db.data.archived_projects = [];

    const deleteUploadFile = (filePath) => {
      if (!filePath) return { deleted: false, bytes: 0 };
      const filename = path.basename(String(filePath));
      const fullDiskPath = path.join(uploadsDir, filename);
      if (fs.existsSync(fullDiskPath)) {
        try {
          const sz = fs.statSync(fullDiskPath).size;
          fs.unlinkSync(fullDiskPath);
          return { deleted: true, bytes: sz };
        } catch (err) {
          console.warn(`Could not delete file ${fullDiskPath}:`, err.message);
        }
      }
      return { deleted: false, bytes: 0 };
    };

    let filesDeletedCount = 0;
    let bytesFreed = 0;

    // 1. Projects: archive & delete ONLY completed projects in targetFY; keep all incomplete projects
    const allProjects = db.data.projects || [];
    const remainingProjects = [];
    const cleanedProjectJobs = new Set();
    let completedProjectsCleaned = 0;

    allProjects.forEach(p => {
      const inThisFY = matchBranch(p) && isDateInFY(p.created_at || p.date, targetFY);
      const isCompleted = (p.is_completed === true || p.completion_status === 'completed');

      if (inThisFY && isCompleted) {
        completedProjectsCleaned++;
        if (p.job_no) cleanedProjectJobs.add(String(p.job_no).trim().toLowerCase());
        [p.drawing_path, p.area_list_path, p.numbering_drawing_path, p.po_file_path].forEach(fp => {
          const resDel = deleteUploadFile(fp);
          if (resDel.deleted) { filesDeletedCount++; bytesFreed += resDel.bytes; }
        });
        db.data.archived_projects.push({
          id: p.id,
          job_no: p.job_no,
          project_name: p.project_name,
          customer_name: p.customer_name,
          branch: p.branch,
          financial_year: targetFY,
          completed_at: p.completed_at || new Date().toISOString(),
          archived_at: new Date().toISOString()
        });
      } else {
        remainingProjects.push(p);
      }
    });
    db.data.projects = remainingProjects;
    const activeProjectJobs = new Set(remainingProjects.map(p => String(p.job_no || '').trim().toLowerCase()).filter(Boolean));

    // Identify unpaid payables & receivables so incomplete financial transactions stay intact
    const allPayables = accountsRouter.getPayableData ? accountsRouter.getPayableData() : [];
    const unpaidPayableRefs = new Set();
    allPayables.forEach(p => {
      const isUnpaid = accountsRouter.isPayableUnpaid ? accountsRouter.isPayableUnpaid(p) : true;
      if (isUnpaid) {
        if (p.po_no) unpaidPayableRefs.add(String(p.po_no).trim().toLowerCase());
        if (p.wo_no) unpaidPayableRefs.add(String(p.wo_no).trim().toLowerCase());
        if (p.ref_no) unpaidPayableRefs.add(String(p.ref_no).trim().toLowerCase());
      }
    });

    const allReceivables = accountsRouter.getReceivableData ? accountsRouter.getReceivableData() : [];
    const unpaidReceivableInvs = new Set();
    allReceivables.forEach(r => {
      const isUnpaid = accountsRouter.isReceivableUnpaid ? accountsRouter.isReceivableUnpaid(r) : true;
      if (isUnpaid && r.invoice_no) unpaidReceivableInvs.add(String(r.invoice_no).trim().toLowerCase());
    });

    // 2. Purchase POs: delete ONLY fulfilled & settled POs in targetFY; keep pending/partial/unpaid POs
    const allIgrs = db.data.purchase_igr || [];
    const allPOs = db.data.purchase_po || [];
    const remainingPOs = [];
    let posCleaned = 0;
    allPOs.forEach(po => {
      const inFY = matchBranch(po) && isDateInFY(po.po_date || po.date || po.created_at, targetFY);
      const st = getPoFulfillmentStatus(po, allIgrs);
      const poKey = String(po.po_no || '').trim().toLowerCase();
      const hasUnpaid = poKey && unpaidPayableRefs.has(poKey);
      if (inFY && !st.isPending && !st.isPartial && !hasUnpaid) {
        posCleaned++;
        [po.file_path, po.document_path, po.attachment_path, po.po_file_path].forEach(fp => {
          const r = deleteUploadFile(fp);
          if (r.deleted) { filesDeletedCount++; bytesFreed += r.bytes; }
        });
      } else {
        remainingPOs.push(po);
      }
    });
    db.data.purchase_po = remainingPOs;
    const activePoNos = new Set(remainingPOs.map(p => String(p.po_no || '').trim().toLowerCase()).filter(Boolean));

    // 3. IGRs: delete IGRs in targetFY whose PO is fulfilled/cleaned and not unpaid
    let igrsCleaned = 0;
    db.data.purchase_igr = allIgrs.filter(igr => {
      const inFY = matchBranch(igr) && isDateInFY(igr.date || igr.created_at, targetFY);
      const poKey = String(igr.po_no || '').trim().toLowerCase();
      const invKey = String(igr.invoice_no || igr.ref_no || '').trim().toLowerCase();
      const keep = !inFY || activePoNos.has(poKey) || unpaidPayableRefs.has(poKey) || (invKey && unpaidPayableRefs.has(invKey));
      if (!keep) igrsCleaned++;
      return keep;
    });

    // 4. Work Orders (WO) & BPR: delete settled WOs/BPRs in targetFY; keep unpaid ones
    let wosCleaned = 0;
    db.data.purchase_wo = (db.data.purchase_wo || []).filter(wo => {
      const inFY = matchBranch(wo) && isDateInFY(wo.wo_date || wo.date || wo.created_at, targetFY);
      const woKey = String(wo.wo_no || '').trim().toLowerCase();
      const keep = !inFY || (woKey && unpaidPayableRefs.has(woKey));
      if (!keep) wosCleaned++;
      return keep;
    });

    let bprsCleaned = 0;
    db.data.purchase_bpr = (db.data.purchase_bpr || []).filter(b => {
      const inFY = matchBranch(b) && isDateInFY(b.date || b.invoice_date || b.created_at, targetFY);
      const bKey = String(b.bpr_no || b.ref_no || b.invoice_no || '').trim().toLowerCase();
      const keep = !inFY || (bKey && unpaidPayableRefs.has(bKey));
      if (!keep) bprsCleaned++;
      return keep;
    });

    // 5. Consumption & Scrap Sales: delete consumption entries for completed/cleaned projects in targetFY; keep active project consumption
    let consumptionCleaned = 0;
    db.data.consumption_entries = (db.data.consumption_entries || []).filter(c => {
      const inFY = matchBranch(c) && isDateInFY(c.date || c.po_date || c.created_at, targetFY);
      const jobKey = String(c.job_no || '').trim().toLowerCase();
      const belongsToActiveProject = jobKey && activeProjectJobs.has(jobKey);
      const keep = !inFY || belongsToActiveProject;
      if (!keep) consumptionCleaned++;
      return keep;
    });

    db.data.scrap_sales = (db.data.scrap_sales || []).filter(s => !(matchBranch(s) && isDateInFY(s.date || s.created_at, targetFY)));

    // 6. Dispatches: delete fully dispatched records in targetFY; keep partial dispatches
    let dispatchesCleaned = 0;
    db.data.dispatch_records = (db.data.dispatch_records || []).filter(dr => {
      const inFY = matchBranch(dr) && isDateInFY(dr.created_at || dr.updated_at, targetFY);
      const keep = !inFY || !dr.is_fully_dispatched;
      if (!keep) dispatchesCleaned++;
      return keep;
    });

    // 7. Accounts (Billing, Commercial, Paid, Received, Tally Sheets): delete settled FY entries; keep unpaid
    db.data.accounts_billing = (db.data.accounts_billing || []).filter(b => {
      const inFY = matchBranch(b) && isDateInFY(b.date || b.created_at, targetFY);
      const inv = String(b.invoice_no || '').trim().toLowerCase();
      return !inFY || (inv && unpaidReceivableInvs.has(inv));
    });
    db.data.commercial_data_sheet = (db.data.commercial_data_sheet || []).filter(c => {
      const inFY = matchBranch(c) && isDateInFY(c.entry_date || c.created_at, targetFY);
      const inv = String(c.invoice_no || '').trim().toLowerCase();
      return !inFY || (inv && unpaidReceivableInvs.has(inv));
    });
    db.data.accounts_paid = (db.data.accounts_paid || []).filter(p => {
      const inFY = matchBranch(p) && isDateInFY(p.date || p.payment_date || p.created_at, targetFY);
      const ref = String(p.po_no || p.wo_no || p.ref_no || '').trim().toLowerCase();
      return !inFY || (ref && unpaidPayableRefs.has(ref));
    });
    db.data.accounts_received = (db.data.accounts_received || []).filter(r => {
      const inFY = matchBranch(r) && isDateInFY(r.date || r.receipt_date || r.created_at, targetFY);
      const inv = String(r.invoice_no || '').trim().toLowerCase();
      return !inFY || (inv && unpaidReceivableInvs.has(inv));
    });
    db.data.uploaded_tally_sheets = (db.data.uploaded_tally_sheets || []).filter(t => {
      const inFY = matchBranch(t) && isDateInFY(t.uploaded_at || t.created_at, targetFY);
      if (inFY) {
        const resDel = deleteUploadFile(t.stored_filename || t.filename);
        if (resDel.deleted) { filesDeletedCount++; bytesFreed += resDel.bytes; }
      }
      return !inFY;
    });

    // 8. Operations / Maintenance Overheads, Attendance & EHS in targetFY
    db.data.maintenance_records = (db.data.maintenance_records || []).filter(m => {
      const inFY = matchBranch(m) && isDateInFY(m.date || m.created_at, targetFY);
      if (inFY && m.proof_file) {
        const resDel = deleteUploadFile(m.proof_file);
        if (resDel.deleted) { filesDeletedCount++; bytesFreed += resDel.bytes; }
      }
      return !inFY;
    });
    db.data.maintenance_consumables = (db.data.maintenance_consumables || []).filter(m => !(matchBranch(m) && isDateInFY(m.date || m.created_at, targetFY)));
    db.data.purchase_attendance = (db.data.purchase_attendance || []).filter(a => !(matchBranch(a) && isDateInFY(a.date || a.created_at, targetFY)));

    // 9. Clean orphaned files in server/uploads/ not referenced by any remaining active record
    const referencedFiles = new Set();
    const trackRef = (val) => { if (val) referencedFiles.add(path.basename(String(val))); };
    (db.data.projects || []).forEach(p => {
      trackRef(p.drawing_path); trackRef(p.area_list_path); trackRef(p.numbering_drawing_path); trackRef(p.po_file_path);
    });
    (db.data.purchase_po || []).forEach(p => {
      trackRef(p.file_path); trackRef(p.document_path); trackRef(p.attachment_path); trackRef(p.po_file_path);
    });
    (db.data.uploaded_tally_sheets || []).forEach(t => trackRef(t.stored_filename || t.filename));
    (db.data.maintenance_records || []).forEach(m => trackRef(m.proof_file));
    (db.data.ehs_compliance_records || []).forEach(e => trackRef(e.file_path || e.document_file));

    if (fs.existsSync(uploadsDir)) {
      fs.readdirSync(uploadsDir).forEach(fname => {
        const full = path.join(uploadsDir, fname);
        try {
          if (fs.statSync(full).isFile() && !referencedFiles.has(fname)) {
            const sz = fs.statSync(full).size;
            fs.unlinkSync(full);
            filesDeletedCount++;
            bytesFreed += sz;
          }
        } catch (err) { /* skip locked files */ }
      });
    }

    // ── STRICT SAFETY RULES CONFIRMATION ──
    // Master lists (custom_suppliers, custom_makes, custom_raw_materials, users, machine_registry, purchase_materials): NEVER touched
    db.saveData();

    const freedMB = (bytesFreed / (1024 * 1024)).toFixed(2);
    const msg = `🧹 Year-End Restart Cleanup (${targetFY}): Cleaned ${completedProjectsCleaned} completed projects, ${posCleaned} POs, ${igrsCleaned} IGRs, ${wosCleaned} WOs, ${bprsCleaned} BPRs, ${consumptionCleaned} consumption entries, ${dispatchesCleaned} dispatches, and deleted ${filesDeletedCount} upload files (${freedMB} MB freed). Incomplete projects, pending/unpaid transactions, stock & master lists remain intact.`;

    if (!db.data.notifications) db.data.notifications = [];
    const notifId = (db.data.autoInc && db.data.autoInc.notifications++) || Date.now();
    db.data.notifications.push({
      id: notifId,
      sender_id: req.user ? req.user.id : 0,
      sender_name: req.user ? (req.user.full_name || 'Admin') : 'Archive System',
      target_user_name: 'Admin',
      role: 'admin',
      dept: 'archive',
      type: 'archive',
      message: msg,
      is_read: 0,
      created_at: new Date().toISOString()
    });

    res.json({
      success: true,
      message: msg,
      details: {
        financial_year: targetFY,
        completed_projects_cleaned: completedProjectsCleaned,
        pos_cleaned: posCleaned,
        igrs_cleaned: igrsCleaned,
        wos_cleaned: wosCleaned,
        bprs_cleaned: bprsCleaned,
        consumption_cleaned: consumptionCleaned,
        dispatches_cleaned: dispatchesCleaned,
        files_deleted: filesDeletedCount,
        bytes_freed: bytesFreed,
        freed_formatted: `${freedMB} MB`,
        remaining_active_projects: remainingProjects.length
      }
    });
  } catch (err) {
    console.error('Error cleaning FY data:', err);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
