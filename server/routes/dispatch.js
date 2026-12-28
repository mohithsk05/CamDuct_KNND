const express = require('express');
const path = require('path');
const fs = require('fs');
const XLSX = require('xlsx');
const ExcelJS = require('exceljs');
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

    const areaHeaderCol = headerJoined.findIndex(h => h.includes('area in sqmt') || h.includes('area (sqmt') || h === 'area');
    const isCamDuctFormat = areaHeaderCol !== -1 && headerRowIdx >= 2;

    const parsedRows = [];

    if (isCamDuctFormat) {
      const gaugeRow = grid[headerRowIdx - 2] || [];
      const specRow = grid[headerRowIdx - 1] || [];
      const subHeaderRow = grid[headerRowIdx + 1] || [];
      const hasSubRow = subHeaderRow.some(v => ['w1', 'h1', 'w2', 'h2'].includes(String(v || '').trim().toLowerCase()));
      const dataStartIdx = hasSubRow ? headerRowIdx + 2 : headerRowIdx + 1;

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

function getLocationDispatchRecord(locationId, jobNo, branch) {
  if (!Array.isArray(db.data.dispatch_records)) db.data.dispatch_records = [];
  if (locationId !== undefined && locationId !== null) {
    const byLoc = db.data.dispatch_records.find(r => String(r.location_id) === String(locationId));
    if (byLoc) return byLoc;
  }
  const normJob = String(jobNo || '').trim().toUpperCase();
  const normBranch = String(branch || '').trim().toLowerCase();
  return db.data.dispatch_records.find(
    r => !r.location_id &&
         String(r.job_no || '').trim().toUpperCase() === normJob &&
         String(r.branch || '').trim().toLowerCase() === normBranch
  );
}

/**
 * Group Planning projects by job_no + branch, keeping EVERY location/block
 * completely independent (NO addition/summing across locations).
 */
function buildProjectDispatchPayload(branchFilter) {
  const allProjects = Array.isArray(db.data.projects) ? db.data.projects : [];
  const normBranch = branchFilter && branchFilter !== 'all' ? String(branchFilter).toLowerCase() : null;
  const filtered = normBranch
    ? allProjects.filter(p => String(p.branch || '').toLowerCase() === normBranch)
    : allProjects;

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
  groups.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));

  return groups.map((g, idx) => {
    // Each location block keeps its OWN independent Area List, batches, and cumulative math
    const locationsIndependent = g.locations.map((loc, locIdx) => {
      const record = getLocationDispatchRecord(loc.id, g.job_no, g.branch);
      const batches = record && Array.isArray(record.batches) ? record.batches : [];
      const statusMap = record && record.row_statuses ? record.row_statuses : {};

      const parsed = parseAreaListFile(loc.area_list_path);
      const unit = parsed.unit || 'SQMT';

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

      const dispatchedRows = rows.filter(r => !!r.status);
      const dispatchedQty = roundQty(dispatchedRows.reduce((s, r) => s + (r.qty || 0), 0));
      const remainingQty = Math.max(0, roundQty(parsed.total_qty - dispatchedQty));
      const remainingParts = Math.max(0, parsed.total_parts - dispatchedRows.length);
      const isFullyDispatched = parsed.exists && parsed.total_parts > 0 && remainingParts === 0;
      const nextBatchCode = getBatchCode(batches.length);

      const itemSummaryMap = new Map();
      dispatchedRows.forEach(r => {
        const k = `${r.item_label}||${r.unit}`;
        if (!itemSummaryMap.has(k)) {
          itemSummaryMap.set(k, { item_label: r.item_label, unit: r.unit, parts_count: 0, qty: 0 });
        }
        const entry = itemSummaryMap.get(k);
        entry.parts_count += 1;
        entry.qty = roundQty(entry.qty + (r.qty || 0));
      });

      return {
        ...loc,
        block_no: locIdx + 1,
        area_exists: parsed.exists,
        area_error: parsed.error,
        total_parts: parsed.total_parts,
        dispatched_parts: dispatchedRows.length,
        remaining_parts: remainingParts,
        total_qty: parsed.total_qty,
        dispatched_qty: dispatchedQty,
        remaining_qty: remainingQty,
        unit,
        batches,
        next_batch_code: nextBatchCode,
        is_fully_dispatched: isFullyDispatched,
        cumulative_item_summary: Array.from(itemSummaryMap.values()),
        rows
      };
    });

    const totalLocations = locationsIndependent.length;
    const completedLocations = locationsIndependent.filter(l => l.area_exists && l.total_parts > 0 && l.is_fully_dispatched).length;
    const totalProjectParts = locationsIndependent.reduce((s, l) => s + (l.total_parts || 0), 0);
    const dispatchedProjectParts = locationsIndependent.reduce((s, l) => s + (l.dispatched_parts || 0), 0);
    const remainingProjectParts = Math.max(0, totalProjectParts - dispatchedProjectParts);
    const totalProjectQty = roundQty(locationsIndependent.reduce((s, l) => s + (l.total_qty || 0), 0));
    const dispatchedProjectQty = roundQty(locationsIndependent.reduce((s, l) => s + (l.dispatched_qty || 0), 0));
    const remainingProjectQty = Math.max(0, roundQty(totalProjectQty - dispatchedProjectQty));

    // A project is considered completed ONLY when ALL parts/blocks across ALL locations & places are fully dispatched.
    // If any location has pending parts, or no area list, the project is strictly in-progress/incomplete.
    const isProjectCompleted = totalLocations > 0 &&
      locationsIndependent.every(l => l.area_exists && l.total_parts > 0 && l.is_fully_dispatched);
    const completionStatus = isProjectCompleted ? 'completed' : 'in_progress';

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
      total_locations: totalLocations,
      completed_locations: completedLocations,
      total_project_parts: totalProjectParts,
      dispatched_project_parts: dispatchedProjectParts,
      remaining_project_parts: remainingProjectParts,
      total_project_qty: totalProjectQty,
      dispatched_project_qty: dispatchedProjectQty,
      remaining_project_qty: remainingProjectQty,
      is_project_completed: isProjectCompleted,
      completion_status: completionStatus,
      locations: locationsIndependent
    };
  });
}

// GET /api/dispatch/projects — All Planning projects with independent per-location blocks
router.get('/projects', authMiddleware, requireDispatchRead, (req, res) => {
  const role = getNormalizedRole(req.user);
  const requestedBranch = req.query.branch;
  const effectiveBranch = (role === 'admin' || role === 'manager' || req.user.hasAdminPower)
    ? (requestedBranch || 'all')
    : req.user.branch;

  const projects = buildProjectDispatchPayload(effectiveBranch);
  res.json({ projects });
});

// POST /api/dispatch/projects/:jobNo/batch — Save a section-wise dispatch batch (A, B, C...) for a specific location block [Dispatch Dept ONLY]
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

  const targetLoc = location_id !== undefined && location_id !== null && location_id !== ''
    ? project.locations.find(l => String(l.id) === String(location_id))
    : project.locations.find(l => l.area_exists && l.remaining_parts > 0);

  if (!targetLoc || !targetLoc.area_exists) {
    return res.status(400).json({ error: 'Valid Area List location block not found for this project.' });
  }
  if (targetLoc.is_fully_dispatched) {
    return res.status(400).json({ error: `All parts in location "${targetLoc.location}" have already been dispatched.` });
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
  let record = getLocationDispatchRecord(targetLoc.id, project.job_no, project.branch);
  if (!record) {
    record = {
      id: (db.data.dispatch_records.reduce((m, r) => Math.max(m, r.id || 0), 0)) + 1,
      location_id: targetLoc.id,
      location_name: targetLoc.location,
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
  } else if (!record.location_id) {
    record.location_id = targetLoc.id;
    record.location_name = targetLoc.location;
  }

  const batchCode = getBatchCode(record.batches.length);
  const nowIso = new Date().toISOString();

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

  const newDispatchedParts = targetLoc.dispatched_parts + selectedRows.length;
  const isLocComplete = targetLoc.total_parts > 0 && newDispatchedParts >= targetLoc.total_parts;
  record.is_fully_dispatched = isLocComplete;

  // Project is considered completed ONLY after ALL parts or blocks of ALL locations and places are dispatched.
  // If even a single location has pending parts or lacks an uploaded Area List, the project remains incomplete.
  const allLocations = project.locations || [];
  const isProjectFullyCompleted = allLocations.length > 0 && allLocations.every(l => {
    if (String(l.id) === String(targetLoc.id)) return isLocComplete;
    return Boolean(l.area_exists && l.total_parts > 0 && l.is_fully_dispatched);
  });

  // Sync completion status on all project rows under this job_no and branch
  if (Array.isArray(db.data.projects)) {
    const relatedProjects = db.data.projects.filter(p =>
      String(p.job_no || '').trim().toUpperCase() === String(project.job_no || '').trim().toUpperCase() &&
      String(p.branch || '').trim().toLowerCase() === String(project.branch || '').trim().toLowerCase()
    );
    relatedProjects.forEach(pRow => {
      pRow.is_completed = isProjectFullyCompleted;
      pRow.completion_status = isProjectFullyCompleted ? 'completed' : 'in_progress';
      pRow.completed_at = isProjectFullyCompleted ? (pRow.completed_at || nowIso) : null;
      pRow.completed_via_dc = isProjectFullyCompleted ? (pRow.completed_via_dc || String(dc_no).trim()) : null;
      pRow.updated_at = nowIso;
    });
  }

  if (!Array.isArray(db.data.notifications)) db.data.notifications = [];
  if (!db.data.autoInc) db.data.autoInc = {};
  if (!db.data.autoInc.notifications) {
    db.data.autoInc.notifications = db.data.notifications.reduce((m, n) => Math.max(m, n.id || 0), 0) + 1;
  }
  const cleanProjBranch = (project.branch || 'maalur').toLowerCase();
  const actorUser = req.user || (db.data.users || []).find(u => (u.role || '').toLowerCase() === 'dispatch' && (u.branch || '').toLowerCase() === cleanProjBranch);
  const senderId = actorUser && actorUser.id ? actorUser.id : 0;
  const senderName = actorUser ? (actorUser.full_name || actorUser.username || 'Dispatch Dept') : 'Dispatch Dept';
  const targetLabelMap = { admin: 'Admin', manager: 'Manager', planning: 'Planning Dept', dispatch: 'Dispatch Dept' };

  const pushDispatchNotif = (tRole, message) => {
    db.data.notifications.push({
      id: db.data.autoInc.notifications++,
      sender_id: senderId,
      sender_name: senderName,
      target_user_id: null,
      target_user_name: targetLabelMap[tRole] || tRole.toUpperCase(),
      role: tRole,
      target_role: tRole,
      dept: 'dispatch',
      type: 'dispatch',
      branch: cleanProjBranch,
      message,
      is_read: 0,
      created_at: nowIso
    });
  };

  if (isProjectFullyCompleted) {
    const targetRoles = ['admin', 'manager', 'planning'];
    targetRoles.forEach(tRole => {
      pushDispatchNotif(tRole, `🎉 ALL LOCATIONS COMPLETED: Job #${project.job_no} (${project.project_name}) is 100% Dispatched across all locations (${allLocations.length} locations) via DC ${dc_no}. Project is officially COMPLETE!`);
    });
  } else if (isLocComplete) {
    const targetRoles = ['admin', 'manager', 'planning'];
    targetRoles.forEach(tRole => {
      pushDispatchNotif(tRole, `✅ Location "${targetLoc.location}" for #${project.job_no} (${project.project_name}) is 100% Dispatched (Batch ${batchCode}, DC ${dc_no}). Overall Project remains IN-PROGRESS pending remaining locations.`);
    });
  } else {
    const targetRoles = ['admin', 'manager'];
    targetRoles.forEach(tRole => {
      pushDispatchNotif(tRole, `🚚 Dispatch Batch ${batchCode} saved for #${project.job_no} — Block "${targetLoc.location}": ${selectedRows.length} parts (${batchQty} ${batchEntry.unit}) via DC ${dc_no}.`);
    });
  }

  db.saveData();

  const updatedProjects = buildProjectDispatchPayload(project.branch);
  const updatedProject = updatedProjects.find(p => p.job_no === project.job_no);
  const updatedLoc = updatedProject ? updatedProject.locations.find(l => String(l.id) === String(targetLoc.id)) : null;

  let responseMessage = '';
  if (isProjectFullyCompleted) {
    responseMessage = `Batch ${batchCode} saved. 🎉 PROJECT 100% COMPLETED: All locations & blocks for #${project.job_no} are fully dispatched!`;
  } else if (isLocComplete) {
    responseMessage = `Batch ${batchCode} saved. Block "${targetLoc.location}" is 100% dispatched. (Project remains In-Progress until all locations are dispatched).`;
  } else {
    responseMessage = `Batch ${batchCode} saved for "${targetLoc.location}" (${selectedRows.length} parts marked "${batchCode}").`;
  }

  res.status(201).json({
    message: responseMessage,
    batch: batchEntry,
    project: updatedProject,
    location: updatedLoc,
    is_project_completed: isProjectFullyCompleted
  });
});

// GET /api/dispatch/projects/:jobNo/report/excel — Download Cumulative Dispatch Report (.xlsx) for a specific location block
router.get('/projects/:jobNo/report/excel', authMiddleware, requireDispatchRead, async (req, res) => {
  try {
    const jobNo = decodeURIComponent(req.params.jobNo || '').trim();
    const locationId = req.query.locationId;
    const role = getNormalizedRole(req.user);
    const branch = (role === 'admin' || role === 'manager' || req.user.hasAdminPower)
      ? (req.query.branch || 'all')
      : req.user.branch;

    const projects = buildProjectDispatchPayload(branch);
    const project = projects.find(p => String(p.job_no || '').trim().toUpperCase() === jobNo.toUpperCase());
    if (!project) {
      return res.status(404).json({ error: 'Project not found.' });
    }

    const targetLoc = locationId
      ? project.locations.find(l => String(l.id) === String(locationId))
      : project.locations[0];

    if (!targetLoc) {
      return res.status(404).json({ error: 'Location block not found.' });
    }

    const wb = new ExcelJS.Workbook();
    wb.creator = 'CamDuct KNND ERP';
    wb.created = new Date();

    const thinBorder = {
      top: { style: 'thin', color: { argb: 'FF000000' } },
      left: { style: 'thin', color: { argb: 'FF000000' } },
      bottom: { style: 'thin', color: { argb: 'FF000000' } },
      right: { style: 'thin', color: { argb: 'FF000000' } },
    };

    // ─── Sheet 1: Cumulative Report (Styled) ───────────────────────────────
    const wsSummary = wb.addWorksheet('Cumulative Report');
    const summaryRows = [
      ['FINAL CUMULATIVE DISPATCH REPORT'],
      ['Job No:', project.job_no, 'Project Name:', project.project_name, 'Customer:', project.customer_name],
      ['Location / Block:', targetLoc.location, 'Branch:', String(project.branch || '').toUpperCase(), 'Place:', project.place],
      ['Completion Status:', targetLoc.is_fully_dispatched ? '100% DISPATCHED' : `${targetLoc.dispatched_parts}/${targetLoc.total_parts} PARTS DISPATCHED`, 'Total Parts:', targetLoc.total_parts, 'Pending Parts:', targetLoc.remaining_parts],
      ['Total Qty:', `${targetLoc.total_qty} ${targetLoc.unit}`, 'Cumulative Dispatched Qty:', `${targetLoc.dispatched_qty} ${targetLoc.unit}`, 'Pending Qty:', `${targetLoc.remaining_qty} ${targetLoc.unit}`],
      [],
      ['DISPATCH BATCH LEDGER (A, B, C...)'],
      ['Status', 'Dispatch Date', 'DC No', 'Vehicle No', 'Driver / Transporter', 'Parts Count', 'Batch Qty', 'Cumulative Qty', 'Unit'],
    ];

    (targetLoc.batches || []).forEach(b => {
      summaryRows.push([
        b.batch_code,
        b.dispatch_date,
        b.dc_no,
        b.vehicle_no,
        b.driver_name || '-',
        b.parts_count,
        b.batch_qty,
        b.cumulative_qty,
        b.unit,
      ]);
    });

    summaryRows.push([]);
    summaryRows.push(['2. BATCH-WISE ITEM DIFFERENTIATION & CONSOLIDATED SUMMARY (PER STATUS)']);
    summaryRows.push(['Status', 'Dispatched Item / Gauge Specification', 'Dispatched Parts', 'Consolidated Qty', 'Unit', 'DC No', 'Dispatch Date', 'Vehicle No']);
    (targetLoc.batches || []).forEach(b => {
      const items = (b.items_summary && b.items_summary.length > 0) ? b.items_summary : [];
      items.forEach(it => {
        summaryRows.push([
          `Status ${b.batch_code}`,
          it.item_label,
          it.parts_count,
          it.qty,
          it.unit,
          b.dc_no,
          b.dispatch_date,
          b.vehicle_no,
        ]);
      });
      summaryRows.push([
        `TOTAL FOR STATUS ${b.batch_code}`,
        `${items.length} Item Types Differentiated`,
        b.parts_count,
        b.batch_qty,
        b.unit,
        b.dc_no,
        b.dispatch_date,
        b.vehicle_no,
      ]);
      summaryRows.push([]);
    });

    summaryRows.push(['3. CUMULATIVE DISPATCHED ITEM SUMMARY & GRAND TOTAL']);
    summaryRows.push(['Item / Gauge & Specification', 'Total Parts', 'Total Dispatched Qty', 'Unit']);
    (targetLoc.cumulative_item_summary || []).forEach(it => {
      summaryRows.push([it.item_label, it.parts_count, it.qty, it.unit]);
    });
    summaryRows.push(['GRAND CUMULATIVE TOTAL', targetLoc.dispatched_parts, targetLoc.dispatched_qty, targetLoc.unit]);

    summaryRows.push([]);
    summaryRows.push([`4. AREA LIST WITH CUMULATIVE STATUS — ${targetLoc.location}`]);
    summaryRows.push(['Status', 'Duct No.', 'Size (mm)', 'Length (mm)', 'Specification', 'Qty', 'Unit', 'DC No', 'Dispatch Date', 'Vehicle No']);

    (targetLoc.rows || []).forEach(r => {
      summaryRows.push([
        r.status || 'PENDING',
        r.duct_no,
        r.size || '-',
        r.length_mm || '-',
        r.item_label,
        r.qty,
        r.unit,
        r.dc_no || '-',
        r.dispatch_date || '-',
        r.vehicle_no || '-',
      ]);
    });

    summaryRows.forEach((rowArr, idx) => {
      const r = wsSummary.addRow(rowArr);
      const text0 = String(rowArr[0] || '');
      const isTitle = idx === 0;
      const isSection = /^(DISPATCH BATCH LEDGER|2\.|3\.|4\.)/.test(text0);
      const isHeader = (
        (text0 === 'Status' && rowArr.includes('Dispatch Date')) ||
        (text0 === 'Status' && rowArr.includes('Dispatched Item / Gauge Specification')) ||
        (text0 === 'Item / Gauge & Specification') ||
        (text0 === 'Status' && rowArr.includes('Duct No.'))
      );
      const isTotal = text0.startsWith('TOTAL FOR STATUS') || text0 === 'GRAND CUMULATIVE TOTAL';

      if (isTitle) {
        wsSummary.mergeCells(1, 1, 1, 10);
        const c = r.getCell(1);
        c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF17365D' } };
        c.font = { bold: true, size: 13, color: { argb: 'FFFFFFFF' } };
        c.alignment = { horizontal: 'center', vertical: 'middle' };
        r.height = 26;
      } else if (isSection) {
        wsSummary.mergeCells(idx + 1, 1, idx + 1, 10);
        const c = r.getCell(1);
        c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEAF2F8' } };
        c.font = { bold: true, size: 11, color: { argb: 'FF17365D' } };
        r.height = 22;
      } else if (isHeader) {
        r.eachCell((cell) => {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E78' } };
          cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
          cell.border = thinBorder;
          cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
        });
        r.height = 22;
      } else if (rowArr.length > 0) {
        r.eachCell((cell) => {
          cell.border = thinBorder;
          if (isTotal) {
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF2CC' } };
            cell.font = { bold: true };
          }
          if (typeof cell.value === 'number' && !Number.isInteger(cell.value)) {
            cell.numFmt = '0.00';
          }
        });
      }
    });
    wsSummary.columns = [
      { width: 14 }, { width: 32 }, { width: 16 }, { width: 16 }, { width: 22 },
      { width: 14 }, { width: 14 }, { width: 16 }, { width: 14 }, { width: 16 },
    ];

    // ─── Sheet 2: Formatted Original Area Sheet with Logo & Borders ────────
    const fullPath = resolveUploadFilePath(targetLoc.area_list_path);
    if (fullPath) {
      try {
        const origWb = XLSX.readFile(fullPath);
        const origSheetName = origWb.SheetNames[0];
        const origWs = origWb.Sheets[origSheetName];
        const parsed = parseAreaListFile(targetLoc.area_list_path);

        // Apply Status values into parsed SheetJS copy first so we know all populated rows
        if (parsed.exists && parsed.rows.length > 0) {
          targetLoc.rows.forEach(r => {
            if (r.status) {
              const cellRef = XLSX.utils.encode_cell({ r: r.row_index, c: parsed.status_col_idx });
              origWs[cellRef] = { t: 's', v: r.status };
            }
          });
        }

        const safeName = `Area_${String(targetLoc.location || 'Block').replace(/[\\/*?:[\]]/g, '').slice(0, 25)}`;
        const areaWs = wb.addWorksheet(safeName, { views: [{ showGridLines: true }] });

        const range = XLSX.utils.decode_range(origWs['!ref'] || 'A1:Z50');
        let lastNonEmptyRow = 17;
        const maxCol = Math.min(Math.max(range.e.c, 25), 30); // At least A..Z (26 cols)
        for (let r = 0; r <= range.e.r; r++) {
          let hasVal = false;
          for (let c = 0; c <= maxCol; c++) {
            const cell = origWs[XLSX.utils.encode_cell({ r, c })];
            if (cell && cell.v !== undefined && cell.v !== null && String(cell.v).trim() !== '') {
              hasVal = true;
              break;
            }
          }
          if (hasVal) lastNonEmptyRow = r + 1; // 1-based
        }

        // Copy cell values & types cleanly without altering data
        for (let r = 0; r < lastNonEmptyRow; r++) {
          for (let c = 0; c <= maxCol; c++) {
            const src = origWs[XLSX.utils.encode_cell({ r, c })];
            if (!src) continue;
            const dst = areaWs.getCell(r + 1, c + 1);
            dst.value = src.v;
            if (src.t === 'n' && typeof src.v === 'number') {
              const isAreaCell = (r >= 8 && r <= 11 && c >= 9 && c <= 25) || (r >= 16 && c >= 9 && c <= 25);
              if (isAreaCell && c !== 25) {
                dst.numFmt = '0.00';
              } else if (isAreaCell && c === 25 && r >= 8 && r <= 11) {
                dst.numFmt = '0.0';
              }
            }
          }
        }

        // Preserve original SheetJS merges within populated bounds
        const seenMerges = new Set();
        (origWs['!merges'] || []).forEach(m => {
          if (m.e.r < lastNonEmptyRow && m.e.c <= maxCol) {
            const key = `${m.s.r},${m.s.c}:${m.e.r},${m.e.c}`;
            if (!seenMerges.has(key)) {
              seenMerges.add(key);
              try {
                areaWs.mergeCells(m.s.r + 1, m.s.c + 1, m.e.r + 1, m.e.c + 1);
              } catch (e) { /* ignore overlapping merge */ }
            }
          }
        });

        // Apply crisp borders & typography matching DUCT MEASUREMENT / PACKING LIST template
        const maxDisplayCol = 26; // A..Z
        for (let r = 1; r <= lastNonEmptyRow; r++) {
          const rowObj = areaWs.getRow(r);
          if (r <= 3) rowObj.height = 20;
          else if (r <= 8) rowObj.height = 19;
          else if (r <= 12) rowObj.height = 18;
          else if (r === 13) rowObj.height = 20;
          else if (r === 14) rowObj.height = 64;
          else if (r <= 16) rowObj.height = 18;
          else rowObj.height = 18;

          for (let c = 1; c <= maxDisplayCol; c++) {
            const cell = rowObj.getCell(c);
            cell.border = { ...thinBorder };
            cell.font = { name: 'Calibri', size: 10 };

            if (r === 1 && c >= 4 && c <= 24) {
              cell.font = { name: 'Calibri', size: 13, bold: true, underline: true };
              cell.alignment = { horizontal: 'center', vertical: 'middle' };
            } else if (r >= 1 && r <= 4 && c >= 25) {
              cell.font = { name: 'Calibri', size: 9, bold: false };
              cell.alignment = { horizontal: 'left', vertical: 'middle' };
            } else if (r === 3 && c >= 20 && c <= 21) {
              cell.font = { name: 'Calibri', size: 9, bold: true };
              cell.alignment = { horizontal: 'center', vertical: 'middle' };
            } else if (r === 4) {
              cell.font = { name: 'Calibri', size: 10, bold: true };
              cell.alignment = { horizontal: 'center', vertical: 'middle' };
            } else if (r === 5) {
              cell.font = { name: 'Calibri', size: 9, bold: true };
              cell.alignment = { horizontal: 'center', vertical: 'middle' };
            } else if (r >= 7 && r <= 8) {
              cell.font = { name: 'Calibri', size: 10, bold: true };
              cell.alignment = { horizontal: 'center', vertical: 'middle' };
            } else if (r >= 9 && r <= 12) {
              if (c <= 6) {
                cell.font = { name: 'Calibri', size: 10, bold: false };
                cell.alignment = { horizontal: 'center', vertical: 'top' };
              } else if (c <= 9) {
                cell.font = { name: 'Calibri', size: 9, bold: true };
                cell.alignment = { horizontal: 'left', vertical: 'middle' };
              } else {
                cell.font = { name: 'Calibri', size: 10, bold: true };
                cell.alignment = { horizontal: 'center', vertical: 'middle' };
              }
            } else if (r === 13 || r === 14) {
              if (c <= 6) {
                cell.font = { name: 'Calibri', size: 9, bold: true };
                cell.alignment = { horizontal: 'left', vertical: 'top', wrapText: true };
              } else if (c <= 9) {
                cell.font = { name: 'Calibri', size: 8, bold: true };
                cell.alignment = { horizontal: 'left', vertical: 'top', wrapText: true };
              } else if (c <= 24) {
                cell.font = { name: 'Calibri', size: r === 13 ? 10 : 8, bold: r === 13 };
                cell.alignment = { horizontal: r === 13 ? 'center' : 'left', vertical: r === 13 ? 'middle' : 'top', wrapText: true };
              } else {
                cell.font = { name: 'Calibri', size: 10, bold: true };
                cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
              }
            } else if (r === 15 || r === 16) {
              cell.font = { name: 'Calibri', size: 9, bold: true };
              cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
            } else if (r >= 17) {
              cell.font = { name: 'Calibri', size: 9 };
              if (c <= 9) {
                cell.alignment = { horizontal: 'center', vertical: 'middle' };
              } else {
                cell.alignment = { horizontal: 'right', vertical: 'middle' };
              }
            }
          }
        }

        // Thicker medium borders around major header boxes matching Image 1
        const setBoxBorder = (r1, c1, r2, c2) => {
          const med = { style: 'medium', color: { argb: 'FF000000' } };
          for (let r = r1; r <= r2; r++) {
            for (let c = c1; c <= c2; c++) {
              const b = { ...(areaWs.getCell(r, c).border || thinBorder) };
              if (r === r1) b.top = med;
              if (r === r2) b.bottom = med;
              if (c === c1) b.left = med;
              if (c === c2) b.right = med;
              areaWs.getCell(r, c).border = b;
            }
          }
        };
        setBoxBorder(1, 1, 3, 3);     // Logo box
        setBoxBorder(9, 7, 12, 26);   // Summary qty block
        setBoxBorder(13, 1, 14, 6);   // Additional items
        setBoxBorder(13, 7, 14, 9);   // Legend
        [10, 13, 16, 19, 22].forEach(sc => setBoxBorder(13, sc, 14, sc + 2)); // 26G..18G gauge blocks
        setBoxBorder(15, 1, 16, 9);   // Status..Length mm header
        setBoxBorder(15, 10, 16, 24); // AREA IN SQMT header

        // Column widths A..Z matching Image 1
        const colWidths = [
          7, 7, 5, 6, 7, 7, 7, 7, 9,
          7.5, 8.5, 8.5, 7.5, 8.5, 8.5, 7.5, 8.5, 8.5, 7.5, 8.5, 8.5, 7.5, 8.5, 8.5,
          12, 12,
        ];
        colWidths.forEach((w, i) => {
          areaWs.getColumn(i + 1).width = w;
        });

        // Embed CamDuct CD Logo in A1:C3
        const logoPath = path.join(__dirname, '..', '..', 'public', 'images', 'camduct_cd_logo.png');
        if (fs.existsSync(logoPath)) {
          const logoId = wb.addImage({
            filename: logoPath,
            extension: 'png',
          });
          areaWs.addImage(logoId, {
            tl: { col: 0.15, row: 0.15 },
            br: { col: 2.85, row: 2.85 },
            editAs: 'oneCell',
          });
        }

        areaWs.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
      } catch (e) {
        console.error('Failed to format Area sheet in cumulative dispatch Excel:', e);
      }
    }

    const buffer = await wb.xlsx.writeBuffer();
    const safeJob = String(project.job_no || 'project').replace(/[^a-zA-Z0-9_-]/g, '_');
    const safeLoc = String(targetLoc.location || 'loc').replace(/[^a-zA-Z0-9_-]/g, '_');
    res.setHeader('Content-Disposition', `attachment; filename=Cumulative_Dispatch_${safeJob}_${safeLoc}.xlsx`);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.send(Buffer.from(buffer));
  } catch (err) {
    console.error('GET /api/dispatch/projects/:jobNo/report/excel error:', err);
    res.status(500).json({ error: err.message || 'Failed to generate cumulative dispatch Excel' });
  }
});

module.exports = router;
module.exports.parseAreaListFile = parseAreaListFile;
module.exports.getBatchCode = getBatchCode;
