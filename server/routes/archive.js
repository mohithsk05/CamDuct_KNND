const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');
const XLSX = require('xlsx');
const auth = require('../middleware/auth');
const db = require('../db');
const { getFinancialYear, getFinancialYearRange, isDateInFY, getAvailableFinancialYears } = require('../utils/financialYear');
const { createZipBuffer } = require('../utils/zipUtil');

const uploadsDir = path.join(__dirname, '..', 'uploads');

// Helper to sanitize path for zip
function sanitizeZipName(str) {
  return (str || '').replace(/[\\/:*?"<>|]/g, '_').trim();
}

// Helper to check if a PO is pending or partially fulfilled
function getPoFulfillmentStatus(po, allIgrs) {
  if (!po || !po.po_no) return { isPending: true, isPartial: false, isFulfilled: false, receivedRatio: 0 };
  
  const poNoClean = String(po.po_no).trim().toLowerCase();
  const matchingIgrs = (allIgrs || []).filter(igr => 
    String(igr.po_no || '').trim().toLowerCase() === poNoClean
  );

  if (matchingIgrs.length === 0) {
    return { isPending: true, isPartial: false, isFulfilled: false, receivedRatio: 0 };
  }

  // Calculate ordered vs received quantities
  let totalOrdered = 0;
  if (Array.isArray(po.items)) {
    po.items.forEach(it => { totalOrdered += parseFloat(it.qty || it.quantity) || 0; });
  } else {
    totalOrdered = parseFloat(po.total_qty || po.qty) || 0;
  }

  let totalReceived = 0;
  matchingIgrs.forEach(igr => {
    if (Array.isArray(igr.items)) {
      igr.items.forEach(it => { totalReceived += parseFloat(it.qty || it.quantity) || 0; });
    } else {
      totalReceived += parseFloat(igr.qty) || 0;
    }
  });

  if (totalOrdered <= 0) {
    // If no explicit quantity was specified, having at least one IGR counts as fulfilled
    return { isPending: false, isPartial: false, isFulfilled: true, receivedRatio: 1 };
  }

  const ratio = totalReceived / totalOrdered;
  if (ratio >= 0.999) {
    return { isPending: false, isPartial: false, isFulfilled: true, receivedRatio: ratio };
  } else if (totalReceived > 0) {
    return { isPending: false, isPartial: true, isFulfilled: false, receivedRatio: ratio };
  } else {
    return { isPending: true, isPartial: false, isFulfilled: false, receivedRatio: 0 };
  }
}

// ─── 1. GET /api/archive/financial-years — List all available Financial Years ───
router.get('/financial-years', auth, (req, res) => {
  try {
    const dates = [];
    (db.data.projects || []).forEach(p => { if (p.created_at) dates.push(p.created_at); });
    (db.data.uploaded_tally_sheets || []).forEach(t => { if (t.uploaded_at) dates.push(t.uploaded_at); });
    (db.data.purchase_po || []).forEach(po => { if (po.po_date || po.created_at) dates.push(po.po_date || po.created_at); });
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
    const fyRange = getFinancialYearRange(targetFY);

    const allProjects = db.data.projects || [];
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
          try { completedFilesBytes += fs.statSync(full).size; } catch(e) {}
        }
      });
    });

    // Accounts sheets in this FY
    const fyTallySheets = (db.data.uploaded_tally_sheets || []).filter(t => 
      isDateInFY(t.uploaded_at || t.created_at, targetFY)
    );

    // Purchase POs in this FY
    const allIgrs = db.data.purchase_igr || [];
    const fyPOs = (db.data.purchase_po || []).filter(po => 
      isDateInFY(po.po_date || po.created_at, targetFY)
    );
    let pendingOrPartialPOs = 0;
    let fulfilledPOs = 0;
    fyPOs.forEach(po => {
      const st = getPoFulfillmentStatus(po, allIgrs);
      if (st.isPending || st.isPartial) pendingOrPartialPOs++;
      else fulfilledPOs++;
    });

    // Dispatches
    const fyDispatches = (db.data.dispatches || []).filter(d => 
      isDateInFY(d.dispatch_date || d.created_at, targetFY)
    );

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
        tally_sheets_count: fyTallySheets.length
      },
      purchase: {
        total_pos: fyPOs.length,
        pending_or_partial_pos: pendingOrPartialPOs,
        fulfilled_pos: fulfilledPOs,
        note: 'Pending and partial POs are permanently protected from deletion'
      },
      dispatches: {
        total: fyDispatches.length
      },
      protection_guarantee: {
        uncompleted_projects_deleted: false,
        purchase_materials_deleted: false,
        stock_balances_deleted: false,
        scrap_deleted: false,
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

    // ── C. Purchase Department Documents ──
    const fyPOs = (db.data.purchase_po || []).filter(po => 
      isDateInFY(po.po_date || po.created_at, targetFY)
    );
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

    // ── D. Consolidated Excel Summary Workbook ──
    const wb = XLSX.utils.book_new();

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
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(projectRows.length ? projectRows : [{ 'Info': 'No projects in this FY' }]), 'Projects');

    // Sheet 2: Accounts Billing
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
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(billingRows.length ? billingRows : [{ 'Info': 'No billing records' }]), 'Accounts_Billing');

    // Sheet 3: Purchase POs
    const allIgrs = db.data.purchase_igr || [];
    const poRows = fyPOs.map((po, idx) => {
      const st = getPoFulfillmentStatus(po, allIgrs);
      return {
        'SI NO': idx + 1,
        'PO No': po.po_no || '',
        'PO Date': po.po_date || '',
        'Branch': (po.branch || '').toUpperCase(),
        'Supplier': po.supplier || '',
        'Total Amount': po.total || 0,
        'Status': po.status || 'Pending',
        'Fulfillment': st.isFulfilled ? 'FULFILLED' : (st.isPartial ? 'PARTIALLY RECEIVED' : 'PENDING'),
        'Received Ratio': `${(st.receivedRatio * 100).toFixed(1)}%`
      };
    });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(poRows.length ? poRows : [{ 'Info': 'No POs' }]), 'Purchase_POs');

    // Sheet 4: Dispatches
    const fyDispatches = (db.data.dispatches || []).filter(d => isDateInFY(d.dispatch_date || d.created_at, targetFY));
    const dispatchRows = fyDispatches.map((d, idx) => ({
      'SI NO': idx + 1,
      'Dispatch Date': d.dispatch_date || '',
      'DC No': d.dc_no || '',
      'Job No': d.job_no || '',
      'Customer': d.customer_name || '',
      'Project': d.project_name || '',
      'Vehicle No': d.vehicle_no || '',
      'Transporter / Driver': d.transporter || d.driver_name || '',
      'Total Qty': d.total_qty || 0,
      'Project Completed': d.is_project_completed ? 'YES' : 'NO'
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(dispatchRows.length ? dispatchRows : [{ 'Info': 'No dispatches' }]), 'Dispatches');

    const excelBuffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    filesToZip.push({
      path: `Financial_Year_Summary_${targetFY}.xlsx`,
      content: excelBuffer
    });

    // ── E. Archive Manifest JSON ──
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
        purchase_pos: fyPOs.length,
        dispatches: fyDispatches.length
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

// ─── 4. POST /api/archive/clean-fy-data — Safely clean completed projects for FY ──
router.post('/clean-fy-data', auth, (req, res) => {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Only administrators are authorized to purge archived data.' });
    }

    const targetFY = req.body.fy || getFinancialYear().code;
    const confirm = req.body.confirm;

    if (!confirm) {
      return res.status(400).json({
        error: 'Confirmation required. Please set confirm: true to perform the cleanup.'
      });
    }

    if (!db.data.archived_projects) db.data.archived_projects = [];

    const allProjects = db.data.projects || [];
    let completedDeletedCount = 0;
    let filesDeletedCount = 0;
    let bytesFreed = 0;

    const remainingProjects = [];

    allProjects.forEach(p => {
      const inThisFY = isDateInFY(p.created_at || p.date, targetFY);
      const isCompleted = (p.is_completed === true || p.completion_status === 'completed');

      // CRITICAL RULE: If project is in this FY AND is COMPLETED, delete files and archive project
      if (inThisFY && isCompleted) {
        completedDeletedCount++;

        // Delete associated files from server disk
        [p.drawing_path, p.area_list_path, p.numbering_drawing_path, p.po_file_path].forEach(filePath => {
          if (!filePath) return;
          const filename = path.basename(filePath);
          const fullDiskPath = path.join(uploadsDir, filename);
          if (fs.existsSync(fullDiskPath)) {
            try {
              const sz = fs.statSync(fullDiskPath).size;
              fs.unlinkSync(fullDiskPath);
              filesDeletedCount++;
              bytesFreed += sz;
            } catch (err) {
              console.warn(`Could not delete file ${fullDiskPath}:`, err.message);
            }
          }
        });

        // Store minimal record in archived_projects for historical lookup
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
        // KEEP ALL OTHER PROJECTS (including ANY in-progress project, regardless of age)
        remainingProjects.push(p);
      }
    });

    db.data.projects = remainingProjects;

    // ── STRICT SAFETY RULES CONFIRMATION ──
    // 1. db.data.purchase_materials: NEVER touched
    // 2. db.data.consumption_entries (scrap & low stock): NEVER touched
    // 3. Pending / partial POs in db.data.purchase_po: NEVER touched
    // 4. Master lists (custom_suppliers, custom_makes, custom_raw_materials, users, machines): NEVER touched

    db.saveData();

    // Log admin notification
    const freedMB = (bytesFreed / (1024 * 1024)).toFixed(2);
    const msg = `🧹 Year-End Cleanup Completed for ${targetFY}: Cleaned ${completedDeletedCount} completed projects, deleted ${filesDeletedCount} upload files (${freedMB} MB freed). Incomplete projects, purchase stock, and master lists remain 100% active.`;

    if (!db.data.notifications) db.data.notifications = [];
    const notifId = (db.data.autoInc && db.data.autoInc.notifications++) || Date.now();
    db.data.notifications.push({
      id: notifId,
      role: 'admin',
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
        completed_projects_cleaned: completedDeletedCount,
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

