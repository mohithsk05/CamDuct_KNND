const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const db = require('../db');
const auth = require('../middleware/auth');
const XLSX = require('xlsx');
const { getFinancialYear, isDateInFY } = require('../utils/financialYear');

// ─── File Storage ─────────────────────────────────────────────────────────
const uploadsDir = path.join(__dirname, '..', 'uploads');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadsDir),
  filename: (req, file, cb) => {
    const ts = Date.now();
    const safe = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    cb(null, `${ts}_${safe}`);
  },
});

// Accept any file EXCEPT OTF Excel (block .otf extension)
const fileFilter = (req, file, cb) => {
  if (file.originalname.toLowerCase().endsWith('.otf')) {
    return cb(new Error('OTF files are not accepted'), false);
  }
  cb(null, true);
};

const upload = multer({ storage, fileFilter, limits: { fileSize: 50 * 1024 * 1024 } });

// ─── Helper ───────────────────────────────────────────────────────────────
function pushPlanningNotification({ role, branch, type, message, project_id, actorUser, target_user_name, defaultSenderRole = 'planning' }) {
  if (!db.data.notifications) db.data.notifications = [];
  if (!db.data.autoInc) db.data.autoInc = {};
  if (!db.data.autoInc.notifications) db.data.autoInc.notifications = 1;
  const cleanBranch = branch ? branch.toLowerCase() : null;
  let senderId = actorUser && actorUser.id ? actorUser.id : 0;
  let senderName = actorUser ? (actorUser.full_name || actorUser.username || 'Planning Dept') : 'Planning Dept';
  if (!senderId && cleanBranch) {
    const fallbackUser = (db.data.users || []).find(u => (u.role || '').toLowerCase() === defaultSenderRole && (u.branch || '').toLowerCase() === cleanBranch);
    if (fallbackUser) {
      senderId = fallbackUser.id;
      senderName = fallbackUser.full_name || senderName;
    }
  }
  db.data.notifications.push({
    id: db.data.autoInc.notifications++,
    sender_id: senderId,
    sender_name: senderName,
    target_user_id: null,
    target_user_name: target_user_name || (role ? role.toUpperCase() : 'Admin'),
    role,
    dept: 'planning',
    branch: cleanBranch,
    type: type || 'planning',
    project_id: project_id || null,
    is_read: 0,
    message,
    created_at: new Date().toISOString()
  });
}

function notifyAdminAndManagers(projectId, branch, message, actorUser = null) {
  const cleanBranch = (branch || 'maalur').toLowerCase();
  if (!actorUser || (actorUser.role || '').toLowerCase() !== 'admin') {
    pushPlanningNotification({ role: 'admin', branch: cleanBranch, type: 'planning', message, project_id: projectId, actorUser, target_user_name: 'Admin' });
  }
  if (!actorUser || (actorUser.role || '').toLowerCase() !== 'manager') {
    pushPlanningNotification({ role: 'manager', branch: cleanBranch, type: 'planning', message, project_id: projectId, actorUser, target_user_name: 'Manager' });
  }
  db.saveData();
}

// ─── Location Lock Helper ─────────────────────────────────────────────────
const LOCK_DURATION_MS = 10 * 60 * 60 * 1000; // 10 hours in milliseconds

function isLocationLocked(project) {
  if (!project || !project.created_at) return false;

  // Determine the reference time: either the unlock timestamp (if previously unlocked) or the created_at
  const refTime = project.location_unlocked_at
    ? new Date(project.location_unlocked_at).getTime()
    : new Date(project.created_at).getTime();

  const elapsed = Date.now() - refTime;
  return elapsed >= LOCK_DURATION_MS;
}

// ─── Routes ──────────────────────────────────────────────────────────────

// GET /api/planning/next-job-no — Generate next sequence or reuse existing job number
router.get('/next-job-no', auth, (req, res) => {
  try {
    const branchParam = req.query.branch || req.headers['x-branch'];
    const branch = (branchParam || req.user.branch || 'maalur').toLowerCase();
    const customer_name = (req.query.customer_name || '').trim();
    const project_name = (req.query.project_name || '').trim();
    const place = (req.query.place || '').trim();

    // If there's an existing project with same customer, project name, and place in this branch, reuse its job number
    if (project_name && place) {
      const existing = (db.data.projects || []).find(p =>
        (p.branch || '').toLowerCase() === branch.toLowerCase() &&
        (!customer_name || (p.customer_name || '').trim().toLowerCase() === customer_name.toLowerCase()) &&
        (p.project_name || '').trim().toLowerCase() === project_name.toLowerCase() &&
        (p.place || '').trim().toLowerCase() === place.toLowerCase()
      );
      if (existing && existing.job_no) {
        const withOtf = (db.data.projects || []).find(p => p.job_no === existing.job_no && p.otf && String(p.otf).trim());
        return res.json({
          next_job_no: existing.job_no,
          is_existing: true,
          otf: withOtf ? String(withOtf.otf).trim() : (existing.otf || '')
        });
      }
    }

    // Generate next sequential number for branch (HCD for haryana, CD for maalur)
    const prefix = branch === 'haryana' ? 'HCD' : 'CD';
    const fy = getFinancialYear();
    const yy = String(fy.startYear).slice(-2); // e.g. "26" for FY 2026-27 (rolls over to "27" on 1st April)
    const jobNoPattern = `${prefix}-KNND-${yy}-`;

    // Query projects strictly for this branch
    const projects = db.prepare('SELECT job_no FROM projects WHERE LOWER(branch) = ?').all(branch);
    let maxSeq = 0;
    (projects || []).forEach(p => {
      if (p.job_no && p.job_no.toLowerCase().startsWith(jobNoPattern.toLowerCase())) {
        const parts = p.job_no.split('-');
        const seq = parseInt(parts[parts.length - 1], 10);
        if (!isNaN(seq) && seq > maxSeq) {
          maxSeq = seq;
        }
      }
    });

    const nextSeq = String(maxSeq + 1).padStart(3, '0');
    res.json({ next_job_no: `${jobNoPattern}${nextSeq}`, is_existing: false });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/planning/submit — Upload drawing & create project
router.post('/submit', auth, upload.single('drawing'), (req, res) => {
  try {
    const { job_no, otf, customer_name, customer_type, project_name, place, zone, location, po_quantity } = req.body;
    const branch = req.user.branch || req.body.branch || 'maalur';

    if (!job_no || !customer_name || !customer_type || !project_name || !place || !zone || !location) {
      return res.status(400).json({ error: 'Job No, Customer Category, Customer Name, Project Name, Place, Zone, and Location are required' });
    }

    const drawingPath = req.file ? req.file.filename : null;
    const drawingName = req.file ? req.file.originalname : null;

    // KNND is auto-approved, Others is pending
    const status = customer_type === 'knnd' ? 'approved' : 'pending';

    const result = db.prepare(`
      INSERT INTO projects (job_no, branch, customer_name, customer_type, project_name, place, zone, location, po_quantity, po_items, drawing_path, drawing_name, status, submitted_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      job_no,
      branch.toLowerCase(),
      customer_name,
      customer_type,
      project_name,
      place,
      zone,
      location,
      parseFloat(po_quantity) || 0,
      req.body.po_items || null,
      drawingPath,
      drawingName,
      status,
      req.user.id
    );

    const projectId = result.lastInsertRowid;
    const insertedProj = (db.data.projects || []).find(p => p.id == projectId);
    if (insertedProj) {
      insertedProj.otf = otf ? String(otf).trim() : '';
      db.saveData();
    }
    notifyAdminAndManagers(
      projectId, branch,
      `New project submitted: Job #${job_no} by ${req.user.full_name} (${(branch || 'maalur').toUpperCase()})`,
      req.user
    );

    const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(projectId);
    res.json({ success: true, project });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/planning/projects — List projects (scoped by role/branch)
router.get('/projects', auth, (req, res) => {
  let projects;
  // ?branch= query param lets admin/manager pick which branch to view
  const queryBranch = req.query.branch ? req.query.branch.toLowerCase() : null;
  const userBranch = (queryBranch || req.user.branch || 'maalur').toLowerCase();

  if (req.user.role === 'admin' && req.user.hasAdminPower && req.user.branch) {
    // Elevated manager acting as admin: STRICTLY their own branch only
    const branch = req.user.branch.toLowerCase();
    projects = db.prepare('SELECT p.*, u.full_name AS submitted_by_name FROM projects p LEFT JOIN users u ON p.submitted_by = u.id WHERE LOWER(p.branch) = ? ORDER BY p.created_at DESC').all(branch);
  } else if (req.user.role === 'admin') {
    // True admin: filter strictly by ?branch= query param. If no branch is provided, return empty array (preventing accidental default branch leakage)
    if (queryBranch) {
      projects = db.prepare('SELECT p.*, u.full_name AS submitted_by_name FROM projects p LEFT JOIN users u ON p.submitted_by = u.id WHERE LOWER(p.branch) = ? ORDER BY p.created_at DESC').all(queryBranch);
    } else if (req.query.all === 'true') {
      projects = db.prepare('SELECT p.*, u.full_name AS submitted_by_name FROM projects p LEFT JOIN users u ON p.submitted_by = u.id ORDER BY p.created_at DESC').all();
    } else {
      projects = [];
    }
  } else {
    // Manager, planning, and all other dept roles: always scoped to their own branch
    projects = db.prepare(`
      SELECT p.*, u.full_name AS submitted_by_name
      FROM projects p LEFT JOIN users u ON p.submitted_by = u.id
      WHERE LOWER(p.branch) = ?
      ORDER BY p.created_at DESC
    `).all(userBranch);
  }

  const monthParam = req.query.month;
  if (monthParam && monthParam.toLowerCase() !== 'all') {
    const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    projects = projects.filter(p => {
      let m = p.month;
      if (!m) {
        const d = new Date(p.created_at || p.date);
        if (!isNaN(d.getTime())) m = MONTH_NAMES[d.getMonth()];
      }
      return (m || '').toLowerCase() === monthParam.toLowerCase();
    });
  }

  const yearParam = req.query.year;
  if (yearParam && yearParam.toLowerCase() !== 'all') {
    projects = projects.filter(p => {
      let y = p.year;
      if (!y) {
        const d = new Date(p.created_at || p.date);
        if (!isNaN(d.getTime())) y = String(d.getFullYear());
      }
      return String(y) === String(yearParam);
    });
  }

  // Filter by Financial Year
  const fyParam = req.query.fy;
  if (fyParam && fyParam.toLowerCase() !== 'all') {
    projects = projects.filter(p => isDateInFY(p.created_at || p.date, fyParam));
  }

  // Filter by Completion Status
  const completionParam = req.query.completion_status;
  if (completionParam && completionParam.toLowerCase() !== 'all') {
    if (completionParam === 'completed') {
      projects = projects.filter(p => p.completion_status === 'completed' || p.is_completed);
    } else if (completionParam === 'in_progress') {
      projects = projects.filter(p => p.completion_status !== 'completed' && !p.is_completed);
    }
  }

  // Ensure completion fields exist on response
  projects = projects.map(p => ({
    ...p,
    completion_status: p.completion_status || (p.is_completed ? 'completed' : 'in_progress'),
    is_completed: Boolean(p.is_completed || p.completion_status === 'completed')
  }));

  res.json(projects);
});

// PATCH /api/planning/projects/:id/completion — Toggle or set project completion status
router.patch('/projects/:id/completion', auth, (req, res) => {
  try {
    const id = req.params.id;
    const project = (db.data.projects || []).find(p => String(p.id) === String(id));
    if (!project) return res.status(404).json({ error: 'Project not found' });

    const isCompleted = req.body.is_completed !== undefined
      ? Boolean(req.body.is_completed)
      : (project.completion_status !== 'completed' && !project.is_completed);

    const related = (db.data.projects || []).filter(p => p.job_no === project.job_no);
    related.forEach(p => {
      p.completion_status = isCompleted ? 'completed' : 'in_progress';
      p.is_completed = isCompleted;
      p.completed_at = isCompleted ? (req.body.completed_at || new Date().toISOString()) : null;
      p.updated_at = new Date().toISOString();
    });

    db.saveData();

    res.json({
      success: true,
      job_no: project.job_no,
      completion_status: isCompleted ? 'completed' : 'in_progress',
      is_completed: isCompleted,
      completed_at: isCompleted ? project.completed_at : null
    });
  } catch (err) {
    console.error('Error updating project completion status:', err);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/planning/projects/:id — Single project details
router.get('/projects/:id', auth, (req, res) => {
  const project = db.prepare(`
    SELECT p.*, u.full_name AS submitted_by_name, r.full_name AS reviewed_by_name
    FROM projects p
    LEFT JOIN users u ON p.submitted_by = u.id
    LEFT JOIN users r ON p.reviewed_by = r.id
    WHERE p.id = ?
  `).get(req.params.id);
  if (!project) return res.status(404).json({ error: 'Project not found' });
  res.json(project);
});

// PATCH /api/planning/projects/:id/review — Approve/Reject/Revise (admin only)
router.patch('/projects/:id/review', auth, (req, res) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Only admin can review projects' });
  }
  const { action, remark } = req.body; // action: 'approved' | 'rejected' | 'revised'
  const validActions = ['approved', 'rejected', 'revised'];
  if (!validActions.includes(action)) {
    return res.status(400).json({ error: 'Invalid action' });
  }

  const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(req.params.id);
  if (!project) return res.status(404).json({ error: 'Project not found' });

  db.prepare(`
    UPDATE projects SET status = ?, revise_remark = ?, reviewed_by = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(action, remark || null, req.user.id, req.params.id);

  // Notify the planning department of this branch
  const msg = action === 'approved'
    ? `✅ Job #${project.job_no} has been APPROVED.`
    : action === 'rejected'
      ? `❌ Job #${project.job_no} has been REJECTED.${remark ? ' Remark: ' + remark : ''}`
      : `🔄 Job #${project.job_no} requires REVISION.${remark ? ' Remark: ' + remark : ''}`;

  pushPlanningNotification({ role: 'planning', branch: project.branch, type: 'review', message: msg, project_id: project.id, actorUser: req.user, target_user_name: 'Planning Dept', defaultSenderRole: 'admin' });
  if ((req.user.role || '').toLowerCase() !== 'manager') {
    pushPlanningNotification({ role: 'manager', branch: project.branch, type: 'planning', message: msg, project_id: project.id, actorUser: req.user, target_user_name: 'Manager', defaultSenderRole: 'admin' });
  }
  db.saveData();

  const updated = db.prepare('SELECT * FROM projects WHERE id = ?').get(req.params.id);
  res.json({ success: true, project: updated });
});

// PATCH /api/planning/projects/:id/po — Update PO items (planning dept / admin)
router.patch('/projects/:id/po', auth, (req, res) => {
  const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(req.params.id);
  if (!project) return res.status(404).json({ error: 'Project not found' });

  // Location lock enforcement (planning only — admin/manager bypass)
  if (isLocationLocked(project) && req.user.role === 'planning') {
    return res.status(403).json({ error: 'Location is locked (10-hour edit window expired). Request unlock to edit.' });
  }

  const { po_items } = req.body;
  if (!po_items) return res.status(400).json({ error: 'po_items are required' });

  let items;
  try {
    items = typeof po_items === 'string' ? JSON.parse(po_items) : po_items;
  } catch (e) {
    items = po_items;
  }

  const pi = JSON.stringify(items);
  const totalQty = items.length || 0;

  db.prepare('UPDATE projects SET po_items = ?, po_quantity = ?, updated_at = datetime(\'now\') WHERE id = ?')
    .run(pi, totalQty, req.params.id);

  const updated = db.prepare('SELECT * FROM projects WHERE id = ?').get(req.params.id);
  res.json({ success: true, project: updated });
});

// PATCH /api/planning/projects/:id/quantities — Save billing & insulation qty (planning dept)
router.patch('/projects/:id/quantities', auth, upload.fields([
  { name: 'area_list', maxCount: 1 },
  { name: 'numbering_drawing', maxCount: 1 },
  { name: 'po_file', maxCount: 1 }
]), (req, res) => {
  const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(req.params.id);
  if (!project) return res.status(404).json({ error: 'Project not found' });
  if (project.status !== 'approved') {
    return res.status(400).json({ error: 'Project must be approved before setting quantities' });
  }

  // Location-level lock enforcement (planning only — admin/manager bypass)
  if (isLocationLocked(project) && req.user.role === 'planning') {
    return res.status(403).json({ error: 'Location is locked (10-hour edit window expired). Request unlock to edit.' });
  }

  const billing_items_raw = req.body.billing_items;
  const insulation_items_raw = req.body.insulation_items;
  const conversion_status = req.body.conversion_status;

  if (billing_items_raw !== undefined || conversion_status !== undefined) {
    let billing_items = [];
    if (billing_items_raw !== undefined) {
      try {
        billing_items = typeof billing_items_raw === 'string' ? JSON.parse(billing_items_raw) : billing_items_raw;
      } catch (e) {
        billing_items = billing_items_raw;
      }
    } else {
      try {
        billing_items = project.billing_items ? JSON.parse(project.billing_items) : [];
      } catch (e) { billing_items = []; }
    }

    const areaFile = req.files && req.files['area_list'] ? req.files['area_list'][0] : null;
    const numberingFile = req.files && req.files['numbering_drawing'] ? req.files['numbering_drawing'][0] : null;
    const poFile = req.files && req.files['po_file'] ? req.files['po_file'][0] : null;

    if (!project.area_list_path || !project.numbering_drawing_path) {
      if (!areaFile || !numberingFile) {
        return res.status(400).json({ error: 'Area List (.xlsx) and Numbering Drawing (.xlsx) are both mandatory.' });
      }
    }

    const realProject = db.data.projects.find(x => x.id == req.params.id);
    if (realProject) {
      if (areaFile) {
        realProject.area_list_path = `/uploads/${areaFile.filename}`;
        realProject.area_list_name = areaFile.originalname;
      }
      if (numberingFile) {
        realProject.numbering_drawing_path = `/uploads/${numberingFile.filename}`;
        realProject.numbering_drawing_name = numberingFile.originalname;
      }
      if (conversion_status !== undefined) {
        realProject.conversion_status = conversion_status;
      }
      if (poFile) {
        realProject.po_file_path = `/uploads/${poFile.filename}`;
        realProject.po_file_name = poFile.originalname;
      }
    }

    const bi = JSON.stringify(billing_items);
    const first = (Array.isArray(billing_items) && billing_items[0]) || {};
    db.prepare('UPDATE projects SET billing_items = ?, billing_qty = ?, billing_unit = ?, billing_rate = ?, updated_at = datetime(\'now\') WHERE id = ?')
      .run(bi, first.qty || null, first.unit || null, first.rate || null, req.params.id);
    db.saveData();
  }

  if (insulation_items_raw !== undefined) {
    let insulation_items;
    try {
      insulation_items = typeof insulation_items_raw === 'string' ? JSON.parse(insulation_items_raw) : insulation_items_raw;
    } catch (e) {
      insulation_items = insulation_items_raw;
    }

    const ii = JSON.stringify(insulation_items);
    const first = (Array.isArray(insulation_items) && insulation_items[0]) || {};
    db.prepare('UPDATE projects SET insulation_items = ?, insulation_qty = ?, insulation_unit = ?, insulation_rate = ?, updated_at = datetime(\'now\') WHERE id = ?')
      .run(ii, first.qty || null, first.unit || null, first.rate || null, req.params.id);
  }

  const updated = db.prepare('SELECT * FROM projects WHERE id = ?').get(req.params.id);
  notifyAdminAndManagers(
    req.params.id, updated.branch,
    `Quantities updated: Billing/Insulation details saved for Job #${updated.job_no} (${(updated.branch || '').toUpperCase()})`,
    req.user
  );
  res.json({ success: true, project: updated });
});

// PATCH /api/planning/projects/conversion-by-job — Update conversion status & PO file project-wide for all locations with that job_no
router.patch('/projects/conversion-by-job', auth, upload.single('po_file'), (req, res) => {
  try {
    const { job_no, conversion_status } = req.body;
    if (!job_no) return res.status(400).json({ error: 'job_no is required' });

    const poFile = req.file;
    // PO Document is optional when updating conversion status

    const projectsToUpdate = db.data.projects.filter(p => p.job_no === job_no);
    if (!projectsToUpdate.length) return res.status(404).json({ error: 'Projects not found for job_no: ' + job_no });

    projectsToUpdate.forEach(p => {
      if (conversion_status !== undefined) {
        p.conversion_status = conversion_status;
      }
      if (poFile) {
        p.po_file_path = `/uploads/${poFile.filename}`;
        p.po_file_name = poFile.originalname;
      }
      p.updated_at = new Date().toISOString();

      // Update SQLite table if prepare is supported
      if (db.prepare) {
        try {
          if (poFile) {
            db.prepare("UPDATE projects SET conversion_status = ?, po_file_path = ?, po_file_name = ?, updated_at = datetime('now') WHERE id = ?")
              .run(p.conversion_status, p.po_file_path, p.po_file_name, p.id);
          } else {
            db.prepare("UPDATE projects SET conversion_status = ?, updated_at = datetime('now') WHERE id = ?")
              .run(p.conversion_status, p.id);
          }
        } catch (e) { }
      }
    });

    db.saveData();

    const targetBranch = projectsToUpdate[0]?.branch || 'maalur';
    const statusLabel = conversion_status === 'converted' ? 'Converted' : 'Not Converted';
    notifyAdminAndManagers(
      projectsToUpdate[0].id, targetBranch,
      `Conversion status updated: Job #${job_no} marked as ${statusLabel} (${targetBranch.toUpperCase()})`,
      req.user
    );

    res.json({
      success: true,
      message: 'Project conversion status updated',
      job_no,
      conversion_status,
      po_file_path: projectsToUpdate[0].po_file_path,
      po_file_name: projectsToUpdate[0].po_file_name
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/planning/projects/:id/request-location-edit — Planning requests location unlock
router.post('/projects/:id/request-location-edit', auth, (req, res) => {
  const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(req.params.id);
  if (!project) return res.status(404).json({ error: 'Project not found' });
  if (project.status === 'rejected') {
    return res.status(400).json({ error: 'Cannot request edit for a rejected job' });
  }

  const msg = `⚠️ Location Edit Request: Planning requested permission to edit location "${project.location || 'Location'}" for Job #${project.job_no} (${(project.branch || '').toUpperCase()})`;
  pushPlanningNotification({ role: 'admin', branch: project.branch, type: 'planning', message: msg, project_id: project.id, actorUser: req.user, target_user_name: 'Admin' });
  pushPlanningNotification({ role: 'manager', branch: project.branch, type: 'planning', message: msg, project_id: project.id, actorUser: req.user, target_user_name: 'Manager' });
  pushPlanningNotification({ role: 'accounts', branch: project.branch, type: 'planning', message: msg, project_id: project.id, actorUser: req.user, target_user_name: 'Accounts Dept' });
  db.saveData();

  db.prepare(`UPDATE projects SET location_edit_requested = 1 WHERE id = ?`).run(project.id);

  res.json({ success: true, message: 'Location edit request sent to Admin, Manager & Accounts' });
});

// POST /api/planning/projects/:id/unlock-location — Admin/Manager/Accounts unlocks location edit (grants 10h)
router.post('/projects/:id/unlock-location', auth, (req, res) => {
  if (!['admin', 'manager', 'accounts'].includes(req.user.role)) {
    return res.status(403).json({ error: 'Only Admin, Manager, or Accounts can unlock location edit' });
  }
  const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(req.params.id);
  if (!project) return res.status(404).json({ error: 'Project not found' });

  const now = new Date().toISOString();
  db.prepare(`UPDATE projects SET location_edit_requested = 0, location_unlocked_at = ? WHERE id = ?`).run(now, project.id);

  const roleName = req.user.full_name || req.user.role;
  pushPlanningNotification({ role: 'planning', branch: project.branch, type: 'review', message: `🔓 Location "${project.location || 'Location'}" for Job #${project.job_no} has been unlocked for 10h by ${roleName}`, project_id: project.id, actorUser: req.user, target_user_name: 'Planning Dept', defaultSenderRole: 'admin' });
  if ((req.user.role || '').toLowerCase() !== 'admin') {
    pushPlanningNotification({ role: 'admin', branch: project.branch, type: 'planning', message: `🔓 Location "${project.location || 'Location'}" for Job #${project.job_no} unlocked by ${roleName}`, project_id: project.id, actorUser: req.user, target_user_name: 'Admin', defaultSenderRole: 'manager' });
  }
  if ((req.user.role || '').toLowerCase() !== 'manager') {
    pushPlanningNotification({ role: 'manager', branch: project.branch, type: 'planning', message: `🔓 Location "${project.location || 'Location'}" for Job #${project.job_no} unlocked by ${roleName}`, project_id: project.id, actorUser: req.user, target_user_name: 'Manager', defaultSenderRole: 'admin' });
  }
  db.saveData();

  res.json({ success: true, message: 'Location unlocked for 10 hours' });
});

// POST /api/planning/projects/:id/request-delete — Planning requests Admin approval to delete a locked floor/project
router.post('/projects/:id/request-delete', auth, (req, res) => {
  const project = (db.data.projects || []).find(p => String(p.id) === String(req.params.id));
  if (!project) return res.status(404).json({ error: 'Project/floor not found' });

  project.delete_requested = true;
  project.delete_requested_at = new Date().toISOString();
  project.delete_requested_by = req.user.full_name || req.user.username;
  db.saveData();

  const msg = `🗑️ Delete Request: Planning requested Admin approval to delete "${project.location || 'Floor'}" for Job #${project.job_no} (${(project.branch || '').toUpperCase()})`;
  pushPlanningNotification({ role: 'admin', branch: project.branch, type: 'planning', message: msg, project_id: project.id, actorUser: req.user, target_user_name: 'Admin' });
  db.saveData();

  res.json({ success: true, message: 'Delete request sent to Admin' });
});

// POST /api/planning/projects/:id/approve-delete — True Admin unlocks delete permission for 10h
router.post('/projects/:id/approve-delete', auth, (req, res) => {
  if (req.user.role !== 'admin' || req.user.hasAdminPower) {
    return res.status(403).json({ error: 'Only Admin can approve floor/project deletion' });
  }
  const project = (db.data.projects || []).find(p => String(p.id) === String(req.params.id));
  if (!project) return res.status(404).json({ error: 'Project/floor not found' });

  project.delete_requested = false;
  project.delete_unlocked_at = new Date().toISOString();
  db.saveData();

  const roleName = req.user.full_name || 'Admin';
  pushPlanningNotification({ role: 'planning', branch: project.branch, type: 'review', message: `🔓 Delete approved for "${project.location || 'Floor'}" (Job #${project.job_no}) for 10h by ${roleName}`, project_id: project.id, actorUser: req.user, target_user_name: 'Planning Dept', defaultSenderRole: 'admin' });
  db.saveData();

  res.json({ success: true, message: 'Delete approved for 10 hours' });
});

// DELETE /api/planning/projects/:id — Delete a floor/project (within 10h of upload, or Admin/approved)
router.delete('/projects/:id', auth, (req, res) => {
  const idx = (db.data.projects || []).findIndex(p => String(p.id) === String(req.params.id));
  if (idx === -1) return res.status(404).json({ error: 'Project/floor not found' });

  const project = db.data.projects[idx];
  const isTrueAdmin = req.user.role === 'admin' && !req.user.hasAdminPower;
  const delUnlocked = project.delete_unlocked_at && (Date.now() - new Date(project.delete_unlocked_at).getTime()) < LOCK_DURATION_MS;
  const withinUploadWindow = project.created_at && (Date.now() - new Date(project.created_at).getTime()) < LOCK_DURATION_MS;

  if (!isTrueAdmin && !withinUploadWindow && !delUnlocked) {
    return res.status(403).json({ error: 'Delete window (10 hours) expired. Please request Admin approval to delete.' });
  }

  db.data.projects.splice(idx, 1);
  db.saveData();

  res.json({ success: true, message: `Deleted "${project.location || 'Floor'}" from Job #${project.job_no}` });
});

// GET /api/planning/location-edit-requests — Get pending location edit requests (for Accounts)
router.get('/location-edit-requests', auth, (req, res) => {
  if (req.user.role !== 'accounts' && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Access denied: Only Accounts department can view planning requests' });
  }
  const userBranch = (req.query.branch || req.user.branch || 'maalur').toLowerCase();

  // Get all projects with location_edit_requested = true, scoped by branch
  let projects;
  if (req.user.role === 'admin') {
    projects = db.data.projects.filter(p => p.location_edit_requested);
  } else {
    projects = db.data.projects.filter(p => p.location_edit_requested && (p.branch || '').toLowerCase() === userBranch);
  }

  const result = projects.map(p => {
    const sub = db.data.users.find(u => u.id == p.submitted_by);
    return {
      id: p.id,
      job_no: p.job_no,
      customer_name: p.customer_name,
      project_name: p.project_name,
      place: p.place,
      location: p.location,
      zone: p.zone,
      branch: p.branch,
      created_at: p.created_at,
      submitted_by_name: sub ? sub.full_name : null
    };
  });

  res.json(result);
});



// GET /api/planning/download/:id — Download project details
router.get('/download/:id', auth, (req, res) => {
  const project = db.prepare(`
    SELECT p.*, u.full_name AS submitted_by_name, r.full_name AS reviewed_by_name
    FROM projects p
    LEFT JOIN users u ON p.submitted_by = u.id
    LEFT JOIN users r ON p.reviewed_by = r.id
    WHERE p.id = ?
  `).get(req.params.id);
  if (!project) return res.status(404).json({ error: 'Project not found' });
  res.json(project);
});

// GET /api/planning/export — Date-range Excel export with clean headings
router.get('/export', auth, (req, res) => {
  if (!['admin', 'manager', 'planning'].includes(req.user.role)) {
    return res.status(403).json({ error: 'Access denied' });
  }
  const { from, to, branch, customer_type, customer_name, status, conversion_status, month, year, search } = req.query;
  let query = `SELECT p.*, u.full_name AS submitted_by_name FROM projects p LEFT JOIN users u ON p.submitted_by = u.id WHERE 1=1`;
  const params = [];
  if (from) { query += ' AND p.created_at >= ?'; params.push(from); }
  if (to) { query += ' AND p.created_at <= ?'; params.push(to + ' 23:59:59'); }
  if (branch) { query += ' AND LOWER(p.branch) = LOWER(?)'; params.push(branch); }
  if (req.user.role === 'manager' && req.user.branch) {
    query += ' AND LOWER(p.branch) = LOWER(?)'; params.push(req.user.branch);
  }
  if (customer_type && customer_type !== 'all') {
    if (customer_type.toLowerCase() === 'knnd') {
      query += ' AND LOWER(p.customer_type) = ?';
      params.push('knnd');
    } else if (customer_type.toLowerCase() === 'others') {
      query += " AND (p.customer_type IS NULL OR p.customer_type = '' OR LOWER(p.customer_type) = 'others' OR LOWER(p.customer_type) != 'knnd')";
    }
  }
  if (customer_name && customer_name !== 'all') {
    query += ' AND LOWER(p.customer_name) = LOWER(?)'; params.push(customer_name);
  }
  if (status && status !== 'all') {
    if (status === 'accepted' || status === 'approved') {
      query += ' AND LOWER(p.status) = ?';
      params.push('approved');
    } else if (status === 'rejected') {
      query += " AND (p.status IS NULL OR LOWER(p.status) != 'approved')";
    }
  }
  query += ' ORDER BY p.created_at DESC';

  const rows = db.prepare(query).all(params);

  // Helper to format date
  function formatDate(dateStr) {
    if (!dateStr) return '';
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return '';
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const year = d.getFullYear();
    return `${day}/${month}/${year}`;
  }

  // Helper to capitalize
  function capitalize(str) {
    if (!str) return '';
    return str.charAt(0).toUpperCase() + str.slice(1);
  }

  // Helper to parse JSON items safely supporting legacy formats
  function safeParseItems(raw, legacyQty, legacyUnit, legacyRate, defaultLabel = 'Quantity') {
    if (raw) {
      try {
        const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      } catch { }
    }
    if (legacyQty != null && legacyQty !== '') {
      return [{ product: defaultLabel, qty: Number(legacyQty), unit: legacyUnit || '', rate: legacyRate ? Number(legacyRate) : null }];
    }
    return [];
  }


  // Filter by month, year, and conversion status in memory
  const MONTH_NAMES = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];

  function getProjectMonthName(p) {
    if (p.month && MONTH_NAMES.includes(p.month)) {
      return p.month;
    }
    const dateStr = p.created_at || p.date || p.updated_at;
    if (dateStr) {
      const d = new Date(dateStr);
      if (!isNaN(d.getTime())) {
        return MONTH_NAMES[d.getMonth()];
      }
    }
    return MONTH_NAMES[new Date().getMonth()];
  }

  function getProjectYear(p) {
    if (p.year) {
      return String(p.year);
    }
    const dateStr = p.created_at || p.date || p.updated_at;
    if (dateStr) {
      const d = new Date(dateStr);
      if (!isNaN(d.getTime())) {
        return String(d.getFullYear());
      }
    }
    return String(new Date().getFullYear());
  }

  function getProjectConversionStatus(p) {
    if (!p) return 'not_converted';
    if (p.conversion_status === 'converted') {
      return 'converted';
    }
    return 'not_converted';
  }

  let filteredRows = rows;

  if (customer_type && customer_type !== 'all') {
    filteredRows = filteredRows.filter(p => {
      const ct = (p.customer_type || 'others').toLowerCase();
      return ct === customer_type.toLowerCase();
    });
  }

  if (status && status !== 'all') {
    filteredRows = filteredRows.filter(p => {
      const st = (p.status || '').toLowerCase();
      if (status === 'accepted' || status === 'approved') return st === 'approved';
      if (status === 'rejected') return st !== 'approved';
      return true;
    });
  }

  if (month && month !== 'all') {
    filteredRows = filteredRows.filter(p => {
      const m = getProjectMonthName(p);
      return m.toLowerCase() === month.toLowerCase();
    });
  }

  if (year && year !== 'all') {
    filteredRows = filteredRows.filter(p => {
      const y = getProjectYear(p);
      return y === year;
    });
  }

  if (conversion_status && conversion_status !== 'all') {
    filteredRows = filteredRows.filter(p => {
      const s = getProjectConversionStatus(p);
      return s === conversion_status;
    });
  }

  if (search && search.trim()) {
    const q = search.trim().toLowerCase();
    filteredRows = filteredRows.filter(p => {
      const jn = String(p.job_no || '').toLowerCase();
      const cn = String(p.customer_name || '').toLowerCase();
      const pn = String(p.project_name || '').toLowerCase();
      const pl = String(p.place || '').toLowerCase();
      const loc = String(p.location || '').toLowerCase();
      return jn.includes(q) || cn.includes(q) || pn.includes(q) || pl.includes(q) || loc.includes(q);
    });
  }

  const headers = [
    'Sl.No',
    'Job.No',
    'Customer Type',
    'Date uploaded',
    'Date bill qty was uploaded',
    'Customer name',
    'Project Name',
    'Place',
    'Location',
    'Zone',
    'Total Floors / Items',
    'Conversion Status',
    'Status'
  ];

  // Group filtered rows by job_no into project entities
  const projectGroupsMap = {};
  const projectGroups = [];

  filteredRows.forEach(p => {
    if (!projectGroupsMap[p.job_no]) {
      const parts = (p.job_no || '').split('-');
      const seqNum = parseInt(parts[parts.length - 1], 10);
      const serialNo = !isNaN(seqNum) ? seqNum : (projectGroups.length + 1);

      projectGroupsMap[p.job_no] = {
        serial_no: serialNo,
        job_no: p.job_no,
        customer_type: (p.customer_type || 'others').toUpperCase(),
        created_at: p.created_at,
        updated_at: p.updated_at,
        customer_name: p.customer_name || '',
        project_name: p.project_name || '',
        place: p.place || '',
        location: p.location || '',
        zone: p.zone || '',
        status: p.status || '',
        conversion_status: getProjectConversionStatus(p),
        uploads: []
      };
      projectGroups.push(projectGroupsMap[p.job_no]);
    }
    projectGroupsMap[p.job_no].uploads.push(p);
  });

  // Sort project groups by serial number ascending
  projectGroups.sort((a, b) => (a.serial_no || 0) - (b.serial_no || 0));

  const dataRows = [];
  let slCounter = 1;

  projectGroups.forEach(g => {
    let dateBillQtyUploaded = '';
    const hasBilling = g.uploads.some(u => {
      const bi = safeParseItems(u.billing_items, u.billing_qty, u.billing_unit, u.billing_rate, 'Billing Item');
      return Array.isArray(bi) && bi.length > 0;
    });
    if (hasBilling) {
      dateBillQtyUploaded = formatDate(g.updated_at || g.created_at);
    }

    const convLabel = g.conversion_status === 'converted' ? 'Converted' : 'Not Converted';
    const statusLabel = g.status === 'approved' ? 'Accepted' : (g.status === 'rejected' ? 'Rejected' : capitalize(g.status || 'Pending'));

    dataRows.push([
      g.serial_no || slCounter++,
      g.job_no || '',
      g.customer_type,
      formatDate(g.created_at),
      dateBillQtyUploaded,
      g.customer_name || '',
      g.project_name || '',
      g.place || '',
      g.location || '',
      g.zone || '',
      g.uploads.length,
      convLabel,
      statusLabel
    ]);
  });

  const wsData = [headers, ...dataRows];

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(wsData);

  // Set column widths
  ws['!cols'] = [
    { wch: 8 },  // Sl.No
    { wch: 18 }, // Job.No
    { wch: 16 }, // Customer Type
    { wch: 16 }, // Date uploaded
    { wch: 24 }, // Date bill qty was uploaded
    { wch: 24 }, // Customer name
    { wch: 24 }, // Project Name
    { wch: 18 }, // Place
    { wch: 18 }, // Location
    { wch: 16 }, // Zone
    { wch: 20 }, // Total Floors / Items
    { wch: 20 }, // Conversion Status
    { wch: 14 }  // Status
  ];

  XLSX.utils.book_append_sheet(wb, ws, 'Planning Projects');
  const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

  res.setHeader('Content-Disposition', `attachment; filename=planning_export_${Date.now()}.xlsx`);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.send(buffer);
});

// Handler for project revision resubmissions
const handleProjectRevision = (req, res) => {
  if (req.user.role !== 'planning' && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Only planning department can resubmit a revision' });
  }

  const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(req.params.id);
  if (!project) return res.status(404).json({ error: 'Project not found' });

  const { job_no, customer_name, customer_type, project_name, place, zone, location, po_quantity } = req.body;

  if (!job_no || !customer_name || !project_name || !place || !zone || !location) {
    return res.status(400).json({ error: 'All project fields are required' });
  }

  // If a new drawing file was uploaded, use it; otherwise keep existing
  const drawingPath = req.file ? req.file.filename : project.drawing_path;
  const drawingName = req.file ? req.file.originalname : project.drawing_name;

  db.prepare(`
    UPDATE projects SET
      job_no = ?, otf = ?, customer_name = ?, customer_type = ?, project_name = ?,
      place = ?, zone = ?, location = ?, po_quantity = ?, po_items = ?,
      drawing_path = ?, drawing_name = ?,
      status = 'pending', is_revised = 1, revise_remark = NULL,
      updated_at = datetime('now')
    WHERE id = ?
  `).run(
    job_no, customer_name, customer_type || project.customer_type,
    project_name, place, zone, location,
    parseFloat(po_quantity) || project.po_quantity,
    req.body.po_items || project.po_items,
    drawingPath, drawingName,
    req.params.id
  );

  notifyAdminAndManagers(
    req.params.id, project.branch,
    `🔄 Revised project resubmitted for approval: Job #${job_no} (REVISED) by ${req.user.full_name} (${(project.branch || '').toUpperCase()})`,
    req.user
  );

  const updated = db.prepare('SELECT * FROM projects WHERE id = ?').get(req.params.id);
  res.json({ success: true, project: updated });
};

// Support both PATCH and POST HTTP methods for revision endpoint
router.patch('/projects/:id/revise', auth, upload.single('drawing'), handleProjectRevision);
router.post('/projects/:id/revise', auth, upload.single('drawing'), handleProjectRevision);

// GET /api/planning/drawing/:filename — Serve uploaded drawing file (supports subpaths/prefixes)
router.get('/drawing/:filename(*)', auth, (req, res) => {
  const rawParam = req.params.filename || req.params[0] || '';
  const cleanFilename = path.basename(rawParam);
  if (!cleanFilename) return res.status(400).json({ error: 'Invalid filename' });
  const filePath = path.join(uploadsDir, cleanFilename);
  if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'File not found' });
  res.sendFile(filePath);
});

module.exports = router;