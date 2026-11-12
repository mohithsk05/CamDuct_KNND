const express = require('express');
const path = require('path');
const fs = require('fs');
const XLSX = require('xlsx');
const db = require('../db');
const authMiddleware = require('../middleware/auth');

const router = express.Router();

const UPLOADS_DIR = path.join(__dirname, '..', 'uploads');

function getNormalizedRole(user) {
  return String((user && user.role) || '').toLowerCase();
}

function canReadDispatch(user) {
  const role = getNormalizedRole(user);
  return role === 'dispatch' || role === 'admin' || role === 'manager' || !!(user && user.hasAdminPower);
}

function requireDispatchRead(req, res, next) {
  if (!canReadDispatch(req.user)) {
    return res.status(403).json({ error: 'Access denied.' });
  }
  next();
}

function requireDispatchWrite(req, res, next) {
  if (getNormalizedRole(req.user) !== 'dispatch') {
    return res.status(403).json({ error: 'Only the Dispatch Department is permitted to perform dispatch updates.' });
  }
  next();
}

function getBatchCode(index) {
  let n = index;
  let code = '';
  while (n >= 0) {
    code = String.fromCharCode(65 + (n % 26)) + code;
    n = Math.floor(n / 26) - 1;
  }
  return code;
}

function roundQty(val) {
  return Math.round((Number(val) || 0) * 1000) / 1000;
}

function resolveUploadFilePath(urlPath) {
  if (!urlPath) return null;
  const filename = path.basename(String(urlPath));
  const fullPath = path.join(UPLOADS_DIR, filename);
  return fs.existsSync(fullPath) ? fullPath : null;
}

/**
 * Parse an uploaded Planning Area List (.xlsx / .xls / .csv) into normalized duct rows.
 * Supports CamDuct "DUCT MEASUREMENT / PACKING LIST" format as well as generic tabular Area Lists.
 */
function parseAreaListFile(areaListPath) {
  const emptyResult = {
    exists: false,
    error: null,
    total_parts: 0,
    total_qty: 0,
    unit: 'SQMT',
    rows: [],
    header_row_idx: -1,
    status_col_idx: 0
  };

  const fullPath = resolveUploadFilePath(areaListPath);
  if (!fullPath) {
    return { ...emptyResult, error: areaListPath ? 'Area List file not found on server.' : 'No Area List uploaded in Planning.' };
  }

  try {
    const wb = XLSX.readFile(fullPath);
    const sheetName = wb.SheetNames[0];
    if (!sheetName) return { ...emptyResult, exists: true, error: 'Area List workbook has no sheets.' };
    const ws = wb.Sheets[sheetName];
    const grid = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });

    // Locate header row containing "Duct No" (or "Part No")
    let headerRowIdx = -1;
    let statusColIdx = 0;
    let ductColIdx = 1;

    for (let r = 0; r < Math.min(grid.length, 35); r++) {
      const row = grid[r] || [];
      let foundDuct = -1;
      let foundStatus = -1;
      for (let c = 0; c < row.length; c++) {
        const cell = String(row[c] || '').replace(/\s+/g, ' ').trim().toLowerCase();
        if (foundDuct === -1 && (cell.includes('duct no') || cell === 'duct' || cell.includes('part no'))) {
          foundDuct = c;
        }
        if (foundStatus === -1 && cell === 'status') {
          foundStatus = c;
        }
      }
      if (foundDuct !== -1) {
        headerRowIdx = r;
        ductColIdx = foundDuct;
        statusColIdx = foundStatus !== -1 ? foundStatus : 0;
        break;
      }
    }

    if (headerRowIdx === -1) {
      return { ...emptyResult, exists: true, error: 'Could not detect Duct No. header in Area List.' };
    }

    const headerRow = grid[headerRowIdx] || [];
    const headerJoined = headerRow.map(x => String(x || '').replace(/\s+/g, ' ').trim().toLowerCase());

    // Check if CamDuct multi-column "AREA IN SQMT" format
    const areaHeaderCol = headerJoined.findIndex(h => h.includes('area in sqmt') || h.includes('area (sqmt') || h === 'area');
    const isCamDuctFormat = areaHeaderCol !== -1 && headerRowIdx >= 2;

    const parsedRows = [];

    if (isCamDuctFormat) {
      const gaugeRow = grid[headerRowIdx - 2] || [];
      const specRow = grid[headerRowIdx - 1] || [];
      const subHeaderRow = grid[headerRowIdx + 1] || [];
      const hasSubRow = subHeaderRow.some(v => ['w1', 'h1', 'w2', 'h2'].includes(String(v || '').trim().toLowerCase()));
      const dataStartIdx = hasSubRow ? headerRowIdx + 2 : headerRowIdx + 1;

      // Determine end of area columns (stop at TOTAL QTY IN NOS or Insu Thick mm or max spec col)
      let areaEndCol = areaHeaderCol;
      let currentGauge = '';
      const colMeta = {};
      for (let c = areaHeaderCol; c < Math.max(specRow.length, gaugeRow.length); c++) {
        const specText = String(specRow[c] || '').replace(/\s+/g, ' ').trim();
        const gaugeText = String(gaugeRow[c] || '').replace(/\s+/g, ' ').trim();
        if (specText.toLowerCase().includes('total qty') || specText.toLowerCase().includes('insu thick')) {
          break;
        }
        if (gaugeText) currentGauge = gaugeText;
        if (specText || currentGauge) {
          colMeta[c] = [currentGauge, specText].filter(Boolean).join(' - ');
          areaEndCol = c;
        }
      }

      const diaCol = headerJoined.findIndex(h => h === 'dia');
      const typeCol = headerJoined.findIndex(h => h === 'type');
      const lenCol = headerJoined.findIndex(h => h.includes('length'));
      const sizeCol = headerJoined.findIndex(h => h.includes('duct size'));

      for (let r = dataStartIdx; r < grid.length; r++) {
        const row = grid[r] || [];
        const ductNo = String(row[ductColIdx] || '').trim();
        if (!ductNo) continue;

        let rowQty = 0;
        const matchedSpecs = [];
        for (let c = areaHeaderCol; c <= areaEndCol; c++) {
          const num = parseFloat(row[c]);
          if (!isNaN(num) && num > 0) {
            rowQty += num;
            if (colMeta[c]) matchedSpecs.push(colMeta[c]);
          }
        }
        rowQty = roundQty(rowQty);

        let sizeStr = '';
        if (sizeCol !== -1) {
          const w1 = row[sizeCol];
          const h1 = row[sizeCol + 1];
          const w2 = row[sizeCol + 2];
          const h2 = row[sizeCol + 3];
          if (w1 !== '' && h1 !== '') {
            sizeStr = (w2 !== '' && h2 !== '') ? `${w1}x${h1} → ${w2}x${h2}` : `${w1}x${h1}`;
          } else if (diaCol !== -1 && row[diaCol] !== '') {
            sizeStr = `Ø${row[diaCol]}`;
          }
        }

        parsedRows.push({
          row_index: r,
          duct_no: ductNo,
          dia: diaCol !== -1 ? String(row[diaCol] || '').trim() : '',
          type: typeCol !== -1 ? String(row[typeCol] || '').trim() : '',
          size: sizeStr,
          length_mm: lenCol !== -1 && row[lenCol] !== '' ? String(row[lenCol]).trim() : '',
          item_label: matchedSpecs.length > 0 ? matchedSpecs.join(' + ') : 'Duct Item',
          qty: rowQty,
          unit: 'SQMT',
          initial_status: String(row[statusColIdx] || '').trim()
        });
      }
    } else {
      // Generic tabular fallback
      const itemCol = headerJoined.findIndex(h => h.includes('item') || h.includes('desc') || h.includes('spec') || h.includes('part'));
      const qtyCol = headerJoined.findIndex(h => h.includes('qty') || h.includes('area') || h.includes('quantity'));
      const unitCol = headerJoined.findIndex(h => h.includes('unit') || h === 'uom');
      const sizeCol = headerJoined.findIndex(h => h.includes('size'));

      for (let r = headerRowIdx + 1; r < grid.length; r++) {
        const row = grid[r] || [];
        const ductNo = String(row[ductColIdx] || '').trim();
        if (!ductNo) continue;
        const rawQty = qtyCol !== -1 ? parseFloat(row[qtyCol]) : 1;
        const qty = !isNaN(rawQty) ? roundQty(rawQty) : 0;
        const unit = unitCol !== -1 && String(row[unitCol] || '').trim() ? String(row[unitCol]).trim().toUpperCase() : 'NOS';
        const itemLabel = itemCol !== -1 && String(row[itemCol] || '').trim() ? String(row[itemCol]).trim() : 'Duct Item';
        parsedRows.push({
          row_index: r,
          duct_no: ductNo,
          dia: '',
          type: '',
          size: sizeCol !== -1 ? String(row[sizeCol] || '').trim() : '',
          length_mm: '',
          item_label: itemLabel,
          qty,
          unit,
          initial_status: String(row[statusColIdx] || '').trim()
        });
      }
    }

    const totalQty = roundQty(parsedRows.reduce((acc, r) => acc + (r.qty || 0), 0));
    const unit = parsedRows[0] ? parsedRows[0].unit : 'SQMT';

    return {
      exists: true,
      error: null,
      total_parts: parsedRows.length,
      total_qty: totalQty,
      unit,
      rows: parsedRows,
      header_row_idx: headerRowIdx,
      status_col_idx: statusColIdx
    };
  } catch (err) {
    return { ...emptyResult, exists: true, error: `Failed to parse Area List: ${err.message}` };
  }
}

function getDispatchRecord(jobNo, branch) {
  if (!Array.isArray(db.data.dispatch_records)) db.data.dispatch_records = [];
  const normJob = String(jobNo || '').trim().toUpperCase();
  const normBranch = String(branch || '').trim().toLowerCase();
  return db.data.dispatch_records.find(
    r => String(r.job_no || '').trim().toUpperCase() === normJob &&
         String(r.branch || '').trim().toLowerCase() === normBranch
  );
}

function buildProjectDispatchPayload(branchFilter) {
  const allProjects = Array.isArray(db.data.projects) ? db.data.projects : [];
  const normBranch = branchFilter && branchFilter !== 'all' ? String(branchFilter).toLowerCase() : null;
  const filtered = normBranch
    ? allProjects.filter(p => String(p.branch || '').toLowerCase() === normBranch)
    : allProjects;

  // Group by job_no + branch matching Planning Dept order
  const groupsMap = new Map();
  filtered.forEach(p => {
    const key = `${String(p.job_no || '').trim().toUpperCase()}||${String(p.branch || '').toLowerCase()}`;
    if (!groupsMap.has(key)) {
      groupsMap.set(key, {
        job_no: p.job_no,
        branch: p.branch,
        customer_name: p.customer_name,
        project_name: p.project_name,
        place: p.place,
        created_at: p.created_at,
        conversion_status: p.conversion_status || 'not_converted',
        po_file_path: p.po_file_path || null,
        po_file_name: p.po_file_name || null,
        locations: []
      });
    }
    const g = groupsMap.get(key);
    // Keep latest PO / conversion status if any entry in group is converted
    if (p.conversion_status === 'converted') g.conversion_status = 'converted';
    if (p.po_file_path && !g.po_file_path) {
      g.po_file_path = p.po_file_path;
      g.po_file_name = p.po_file_name;
    }
    g.locations.push({
      id: p.id,
      location: p.location || 'Main',
      zone: p.zone || '',
      area_list_path: p.area_list_path || null,
      area_list_name: p.area_list_name || null,
      numbering_drawing_path: p.numbering_drawing_path || null,
      numbering_drawing_name: p.numbering_drawing_name || null,
      status: p.status || 'pending'
    });
  });

  const groups = Array.from(groupsMap.values());
  // Sort newest first by created_at (matching Planning display)
  groups.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));

  return groups.map((g, idx) => {
    const record = getDispatchRecord(g.job_no, g.branch);
    const batches = record && Array.isArray(record.batches) ? record.batches : [];
    const statusMap = record && record.row_statuses ? record.row_statuses : {};

    let totalParts = 0;
    let dispatchedParts = 0;
    let totalQty = 0;
    let dispatchedQty = 0;
    let primaryUnit = 'SQMT';

    const locationsWithArea = g.locations.map(loc => {
      const parsed = parseAreaListFile(loc.area_list_path);
      if (parsed.unit) primaryUnit = parsed.unit;
      const rows = parsed.rows.map(row => {
        const rowKey = `${loc.id}::${row.row_index}::${row.duct_no}`;
        const assigned = statusMap[rowKey] || null;
        return {
          ...row,
          row_key: rowKey,
          status: assigned ? assigned.batch_code : '',
          dc_no: assigned ? assigned.dc_no : '',
          dispatch_date: assigned ? assigned.dispatch_date : '',
          vehicle_no: assigned ? assigned.vehicle_no : '',
          driver_name: assigned ? assigned.driver_name : ''
        };
      });

      const locDispatched = rows.filter(r => !!r.status);
      const locDispatchedQty = roundQty(locDispatched.reduce((s, r) => s + (r.qty || 0), 0));
      const locRemainingQty = roundQty(parsed.total_qty - locDispatchedQty);

      totalParts += parsed.total_parts;
      dispatchedParts += locDispatched.length;
      totalQty = roundQty(totalQty + parsed.total_qty);
      dispatchedQty = roundQty(dispatchedQty + locDispatchedQty);

      return {
        ...loc,
        area_exists: parsed.exists,
        area_error: parsed.error,
        total_parts: parsed.total_parts,
        dispatched_parts: locDispatched.length,
        remaining_parts: parsed.total_parts - locDispatched.length,
        total_qty: parsed.total_qty,
        dispatched_qty: locDispatchedQty,
        remaining_qty: locRemainingQty,
        unit: parsed.unit,
        rows
      };
    });

    const remainingParts = Math.max(0, totalParts - dispatchedParts);
    const remainingQty = Math.max(0, roundQty(totalQty - dispatchedQty));
    const hasAreaList = locationsWithArea.some(l => l.area_exists && l.total_parts > 0);
    const isFullyDispatched = hasAreaList && totalParts > 0 && remainingParts === 0;
    const nextBatchCode = getBatchCode(batches.length);

    // Build cumulative item summary across all dispatched rows
    const itemSummaryMap = new Map();
    locationsWithArea.forEach(loc => {
      loc.rows.filter(r => !!r.status).forEach(r => {
        const k = `${r.item_label}||${r.unit}`;
        if (!itemSummaryMap.has(k)) {
          itemSummaryMap.set(k, { item_label: r.item_label, unit: r.unit, parts_count: 0, qty: 0 });
        }
        const entry = itemSummaryMap.get(k);
        entry.parts_count += 1;
        entry.qty = roundQty(entry.qty + (r.qty || 0));
      });
    });

    return {
      serial_no: idx + 1,
      job_no: g.job_no,
      branch: g.branch,
      customer_name: g.customer_name,
      project_name: g.project_name,
      place: g.place,
      created_at: g.created_at,
      conversion_status: g.conversion_status,
      po_file_path: g.po_file_path,
      po_file_name: g.po_file_name,
      has_area_list: hasAreaList,
      total_parts: totalParts,
      dispatched_parts: dispatchedParts,
      remaining_parts: remainingParts,
      total_qty: totalQty,
      dispatched_qty: dispatchedQty,
      remaining_qty: remainingQty,
      unit: primaryUnit,
      batches,
      next_batch_code: nextBatchCode,
      is_fully_dispatched: isFullyDispatched,
      cumulative_item_summary: Array.from(itemSummaryMap.values()),
      locations: locationsWithArea
    };
  });
}

// GET /api/dispatch/projects — All Planning projects with Area List & batch dispatch state
router.get('/projects', authMiddleware, requireDispatchRead, (req, res) => {
  const role = getNormalizedRole(req.user);
  const requestedBranch = req.query.branch;
  const effectiveBranch = (role === 'admin' || role === 'manager' || req.user.hasAdminPower)
    ? (requestedBranch || 'all')
    : req.user.branch;

  const projects = buildProjectDispatchPayload(effectiveBranch);
  res.json({ projects });
});

// POST /api/dispatch/projects/:jobNo/batch — Save a section-wise dispatch batch (A, B, C...) [Dispatch Dept ONLY]
router.post('/projects/:jobNo/batch', authMiddleware, requireDispatchWrite, (req, res) => {
  const jobNo = decodeURIComponent(req.params.jobNo || '').trim();
  const branch = (req.body.branch || req.user.branch || '').toLowerCase();
  const { dispatch_date, dc_no, vehicle_no, driver_name, location_id, row_keys } = req.body;

  if (!dispatch_date || !String(dc_no || '').trim() || !String(vehicle_no || '').trim()) {
    return res.status(400).json({ error: 'Dispatch Date, Delivery Challan (DC) No, and Vehicle No are required.' });
  }
  if (!Array.isArray(row_keys) || row_keys.length === 0) {
    return res.status(400).json({ error: 'Please select at least one Duct No. from the Area List to mark for dispatch.' });
  }

  const projects = buildProjectDispatchPayload(branch);
  const project = projects.find(p => String(p.job_no || '').trim().toUpperCase() === jobNo.toUpperCase());
  if (!project) {
    return res.status(404).json({ error: 'Project not found in Planning.' });
  }
  if (project.is_fully_dispatched) {
    return res.status(400).json({ error: 'All parts in this project Area List have already been dispatched.' });
  }

  const targetLoc = location_id
    ? project.locations.find(l => String(l.id) === String(location_id))
    : project.locations.find(l => l.area_exists && l.remaining_parts > 0);

  if (!targetLoc || !targetLoc.area_exists) {
    return res.status(400).json({ error: 'Valid Area List location not found for this project.' });
  }

  const keySet = new Set(row_keys.map(String));
  const selectedRows = targetLoc.rows.filter(r => keySet.has(r.row_key));
  if (selectedRows.length === 0) {
    return res.status(400).json({ error: 'No matching Duct rows found for the selected keys.' });
  }

  const alreadyDispatched = selectedRows.filter(r => !!r.status);
  if (alreadyDispatched.length > 0) {
    return res.status(400).json({
      error: `Duct No(s) ${alreadyDispatched.map(r => r.duct_no).slice(0, 5).join(', ')} are already dispatched.`
    });
  }

  if (!Array.isArray(db.data.dispatch_records)) db.data.dispatch_records = [];
  let record = getDispatchRecord(project.job_no, project.branch);
  if (!record) {
    record = {
      id: (db.data.dispatch_records.reduce((m, r) => Math.max(m, r.id || 0), 0)) + 1,
      job_no: project.job_no,
      branch: project.branch,
      customer_name: project.customer_name,
      project_name: project.project_name,
      place: project.place,
      batches: [],
      row_statuses: {},
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };
    db.data.dispatch_records.push(record);
  }

  const batchCode = getBatchCode(record.batches.length);
  const nowIso = new Date().toISOString();

  // Group dispatched items for this batch summary
  const batchSummaryMap = new Map();
  let batchQty = 0;
  const partDetails = [];

  selectedRows.forEach(r => {
    record.row_statuses[r.row_key] = {
      batch_code: batchCode,
      dispatch_date: String(dispatch_date).trim(),
      dc_no: String(dc_no).trim(),
      vehicle_no: String(vehicle_no).trim(),
      driver_name: String(driver_name || '').trim(),
      saved_at: nowIso
    };
    batchQty = roundQty(batchQty + (r.qty || 0));

    const k = `${r.item_label}||${r.unit}`;
    if (!batchSummaryMap.has(k)) {
      batchSummaryMap.set(k, { item_label: r.item_label, unit: r.unit, parts_count: 0, qty: 0 });
    }
    const entry = batchSummaryMap.get(k);
    entry.parts_count += 1;
    entry.qty = roundQty(entry.qty + (r.qty || 0));

    partDetails.push({
      row_key: r.row_key,
      duct_no: r.duct_no,
      size: r.size,
      length_mm: r.length_mm,
      item_label: r.item_label,
      qty: r.qty,
      unit: r.unit,
      status: batchCode
    });
  });

  const previousCumulativeQty = record.batches.reduce((s, b) => s + (b.batch_qty || 0), 0);
  const cumulativeQty = roundQty(previousCumulativeQty + batchQty);

  const batchEntry = {
    batch_code: batchCode,
    dispatch_date: String(dispatch_date).trim(),
    dc_no: String(dc_no).trim(),
    vehicle_no: String(vehicle_no).trim(),
    driver_name: String(driver_name || '').trim(),
    location_id: targetLoc.id,
    location_name: targetLoc.location,
    parts_count: selectedRows.length,
    batch_qty: batchQty,
    cumulative_qty: cumulativeQty,
    unit: targetLoc.unit || 'SQMT',
    items_summary: Array.from(batchSummaryMap.values()),
    parts: partDetails,
    saved_by: req.user.username || 'Dispatch Dept',
    saved_at: nowIso
  };

  record.batches.push(batchEntry);
  record.updated_at = nowIso;

  // Check if entire project is now 100% dispatched
  const newDispatchedParts = project.dispatched_parts + selectedRows.length;
  const isNowComplete = project.total_parts > 0 && newDispatchedParts >= project.total_parts;
  record.is_fully_dispatched = isNowComplete;

  if (isNowComplete && Array.isArray(db.data.projects)) {
    db.data.projects.forEach(p => {
      if (String(p.job_no || '').trim().toUpperCase() === project.job_no.toUpperCase() &&
          String(p.branch || '').toLowerCase() === project.branch.toLowerCase()) {
        p.is_completed = true;
        p.completion_status = 'completed';
        p.completed_at = nowIso;
        p.completed_via_dc = String(dc_no).trim();
      }
    });
  }

  // Send real-time notifications to Admin & Manager (and Planning on completion)
  if (!Array.isArray(db.data.notifications)) db.data.notifications = [];
  const nextNotifId = db.data.notifications.reduce((m, n) => Math.max(m, n.id || 0), 0) + 1;
  const targetRoles = isNowComplete ? ['admin', 'manager', 'planning'] : ['admin', 'manager'];
  targetRoles.forEach((tRole, i) => {
    db.data.notifications.push({
      id: nextNotifId + i,
      target_role: tRole,
      branch: project.branch,
      message: isNowComplete
        ? `✅ Project #${project.job_no} (${project.project_name}) is 100% Dispatched (Batch ${batchCode}, DC ${dc_no}). Final Cumulative Dispatch Report is ready.`
        : `🚚 Dispatch Batch ${batchCode} saved for #${project.job_no} (${project.project_name}): ${selectedRows.length} parts (${batchQty} ${batchEntry.unit}) via DC ${dc_no}.`,
      is_read: false,
      created_at: nowIso
    });
  });

  db.saveData();

  const updatedProjects = buildProjectDispatchPayload(project.branch);
  const updatedProject = updatedProjects.find(p => p.job_no === project.job_no);

  res.status(201).json({
    message: isNowComplete
      ? `Batch ${batchCode} saved. Project #${project.job_no} is 100% dispatched — Final Cumulative Report generated!`
      : `Batch ${batchCode} saved (${selectedRows.length} parts marked "${batchCode}").`,
    batch: batchEntry,
    project: updatedProject
  });
});

// GET /api/dispatch/projects/:jobNo/report/excel — Download Final Cumulative Dispatch Report (.xlsx)
router.get('/projects/:jobNo/report/excel', authMiddleware, requireDispatchRead, (req, res) => {
  const jobNo = decodeURIComponent(req.params.jobNo || '').trim();
  const role = getNormalizedRole(req.user);
  const branch = (role === 'admin' || role === 'manager' || req.user.hasAdminPower)
    ? (req.query.branch || 'all')
    : req.user.branch;

  const projects = buildProjectDispatchPayload(branch);
  const project = projects.find(p => String(p.job_no || '').trim().toUpperCase() === jobNo.toUpperCase());
  if (!project) {
    return res.status(404).json({ error: 'Project not found.' });
  }

  const wb = XLSX.utils.book_new();

  // Sheet 1: Cumulative Dispatch Report Summary + Unified Area List
  const summaryRows = [
    ['FINAL CUMULATIVE DISPATCH REPORT'],
    ['Job No:', project.job_no, 'Project Name:', project.project_name, 'Customer:', project.customer_name],
    ['Branch:', String(project.branch || '').toUpperCase(), 'Place:', project.place, 'Completion Status:', project.is_fully_dispatched ? '100% DISPATCHED' : `${project.dispatched_parts}/${project.total_parts} PARTS DISPATCHED`],
    ['Total Area List Parts:', project.total_parts, 'Dispatched Parts:', project.dispatched_parts, 'Pending Parts:', project.remaining_parts],
    ['Total Qty:', `${project.total_qty} ${project.unit}`, 'Cumulative Dispatched Qty:', `${project.dispatched_qty} ${project.unit}`, 'Pending Qty:', `${project.remaining_qty} ${project.unit}`],
    [],
    ['DISPATCH BATCH LEDGER (A, B, C...)'],
    ['Status', 'Dispatch Date', 'DC No', 'Vehicle No', 'Driver / Transporter', 'Location', 'Parts Count', 'Batch Qty', 'Cumulative Qty', 'Unit']
  ];

  project.batches.forEach(b => {
    summaryRows.push([
      b.batch_code,
      b.dispatch_date,
      b.dc_no,
      b.vehicle_no,
      b.driver_name || '-',
      b.location_name || '-',
      b.parts_count,
      b.batch_qty,
      b.cumulative_qty,
      b.unit
    ]);
  });

  summaryRows.push([]);
  summaryRows.push(['CUMULATIVE DISPATCHED ITEM SUMMARY']);
  summaryRows.push(['Item / Gauge & Specification', 'Total Parts', 'Total Dispatched Qty', 'Unit']);
  project.cumulative_item_summary.forEach(it => {
    summaryRows.push([it.item_label, it.parts_count, it.qty, it.unit]);
  });
  summaryRows.push(['GRAND CUMULATIVE TOTAL', project.dispatched_parts, project.dispatched_qty, project.unit]);

  summaryRows.push([]);
  summaryRows.push(['UNIFIED AREA LIST WITH CUMULATIVE STATUS']);
  summaryRows.push(['Status', 'Location', 'Duct No.', 'Size (mm)', 'Length (mm)', 'Specification', 'Qty', 'Unit', 'DC No', 'Dispatch Date', 'Vehicle No']);

  project.locations.forEach(loc => {
    loc.rows.forEach(r => {
      summaryRows.push([
        r.status || 'PENDING',
        loc.location,
        r.duct_no,
        r.size || '-',
        r.length_mm || '-',
        r.item_label,
        r.qty,
        r.unit,
        r.dc_no || '-',
        r.dispatch_date || '-',
        r.vehicle_no || '-'
      ]);
    });
  });

  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Cumulative Report');

  // Additional Sheets: Updated Area List(s) preserving original layout with Status filled in
  project.locations.forEach((loc, idx) => {
    const fullPath = resolveUploadFilePath(loc.area_list_path);
    if (!fullPath) return;
    try {
      const origWb = XLSX.readFile(fullPath);
      const origSheetName = origWb.SheetNames[0];
      const origWs = origWb.Sheets[origSheetName];
      const parsed = parseAreaListFile(loc.area_list_path);
      if (parsed.exists && parsed.rows.length > 0) {
        const statusByRowIdx = new Map();
        loc.rows.forEach(r => {
          if (r.status) statusByRowIdx.set(r.row_index, r.status);
        });
        statusByRowIdx.forEach((statusVal, rIdx) => {
          const cellRef = XLSX.utils.encode_cell({ r: rIdx, c: parsed.status_col_idx });
          origWs[cellRef] = { t: 's', v: statusVal };
        });
      }
      const safeName = `Area_${String(loc.location || idx + 1).replace(/[\\/*?:[\]]/g, '').slice(0, 24)}`;
      XLSX.utils.book_append_sheet(wb, origWs, safeName);
    } catch (e) {
      // Skip original sheet copy on read error
    }
  });

  const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  const safeJob = String(project.job_no || 'project').replace(/[^a-zA-Z0-9_-]/g, '_');
  res.setHeader('Content-Disposition', `attachment; filename=Cumulative_Dispatch_${safeJob}.xlsx`);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.send(buffer);
});

module.exports = router;
module.exports.parseAreaListFile = parseAreaListFile;
module.exports.getBatchCode = getBatchCode;
