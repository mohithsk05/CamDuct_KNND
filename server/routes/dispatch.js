const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const db = require('../db');
const { getFinancialYear, isDateInFY, MONTH_NAMES } = require('../utils/financialYear');

// Ensure db collections exist
function ensureDispatchCollections() {
  if (!db.data.dispatches) db.data.dispatches = [];
  if (!db.data.autoInc) db.data.autoInc = {};
  if (!db.data.autoInc.dispatches) db.data.autoInc.dispatches = 1;
}

// GET /api/dispatch/projects-for-dispatch — List projects available for dispatch
router.get('/projects-for-dispatch', auth, (req, res) => {
  try {
    ensureDispatchCollections();
    const branch = (req.query.branch || req.user.branch || 'maalur').toLowerCase();
    
    // Get unique active projects for this branch
    const projects = (db.data.projects || []).filter(p => {
      const pBranch = (p.branch || 'maalur').toLowerCase();
      return pBranch === branch;
    });

    const projectMap = new Map();
    projects.forEach(p => {
      const jobNo = p.job_no || `JOB-${p.id}`;
      if (!projectMap.has(jobNo)) {
        projectMap.set(jobNo, {
          job_no: jobNo,
          project_name: p.project_name || '-',
          customer_name: p.customer_name || '-',
          place: p.place || '-',
          branch: p.branch,
          status: p.status,
          completion_status: p.completion_status || (p.is_completed ? 'completed' : 'in_progress'),
          is_completed: Boolean(p.is_completed),
          completed_at: p.completed_at || null,
          created_at: p.created_at
        });
      }
    });

    res.json(Array.from(projectMap.values()));
  } catch (err) {
    console.error('Error fetching projects for dispatch:', err);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/dispatch — List dispatches
router.get('/', auth, (req, res) => {
  try {
    ensureDispatchCollections();
    const branchParam = req.query.branch;
    const userBranch = (req.user.branch || 'maalur').toLowerCase();
    const targetBranch = (branchParam || (req.user.role === 'admin' ? null : userBranch));

    let list = db.data.dispatches || [];

    if (targetBranch && targetBranch.toLowerCase() !== 'all') {
      list = list.filter(d => (d.branch || 'maalur').toLowerCase() === targetBranch.toLowerCase());
    }

    // Filter by Financial Year
    if (req.query.fy && req.query.fy.toLowerCase() !== 'all') {
      list = list.filter(d => isDateInFY(d.dispatch_date || d.created_at, req.query.fy));
    }

    // Filter by Month
    if (req.query.month && req.query.month.toLowerCase() !== 'all') {
      list = list.filter(d => {
        let m = d.month;
        if (!m && (d.dispatch_date || d.created_at)) {
          const dt = new Date(d.dispatch_date || d.created_at);
          if (!isNaN(dt.getTime())) m = MONTH_NAMES[dt.getMonth()];
        }
        return (m || '').toLowerCase() === req.query.month.toLowerCase();
      });
    }

    // Filter by Year (calendar year)
    if (req.query.year && req.query.year.toLowerCase() !== 'all') {
      list = list.filter(d => {
        let y = d.year;
        if (!y && (d.dispatch_date || d.created_at)) {
          const dt = new Date(d.dispatch_date || d.created_at);
          if (!isNaN(dt.getTime())) y = String(dt.getFullYear());
        }
        return String(y) === String(req.query.year);
      });
    }

    // Sort newest first
    list.sort((a, b) => new Date(b.dispatch_date || b.created_at) - new Date(a.dispatch_date || a.created_at));

    res.json(list);
  } catch (err) {
    console.error('Error fetching dispatches:', err);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/dispatch — Create a new dispatch entry with project completion prompt answer
router.post('/', auth, (req, res) => {
  try {
    ensureDispatchCollections();
    const {
      job_no,
      dc_no,
      dispatch_date,
      customer_name,
      project_name,
      vehicle_no,
      driver_name,
      transporter,
      items,
      total_qty,
      status = 'Delivered',
      remarks,
      is_project_completed // Prompt answer: true/'yes' or false/'no'
    } = req.body;

    const branch = (req.body.branch || req.user.branch || 'maalur').toLowerCase();
    const dateVal = dispatch_date || new Date().toISOString().split('T')[0];
    const dateObj = new Date(dateVal);
    const month = !isNaN(dateObj.getTime()) ? MONTH_NAMES[dateObj.getMonth()] : MONTH_NAMES[new Date().getMonth()];
    const year = !isNaN(dateObj.getTime()) ? String(dateObj.getFullYear()) : String(new Date().getFullYear());
    const fyObj = getFinancialYear(dateVal);

    const isCompleted = (is_project_completed === true || is_project_completed === 'true' || is_project_completed === 'yes');

    const newDispatch = {
      id: db.data.autoInc.dispatches++,
      job_no: (job_no || '').trim(),
      dc_no: (dc_no || '').trim(),
      dispatch_date: dateVal,
      month,
      year,
      financial_year: fyObj.code,
      branch,
      customer_name: (customer_name || '').trim(),
      project_name: (project_name || '').trim(),
      vehicle_no: (vehicle_no || '').trim(),
      driver_name: (driver_name || '').trim(),
      transporter: (transporter || '').trim(),
      items: items || [],
      total_qty: parseFloat(total_qty) || 0,
      status: status || 'Delivered',
      remarks: remarks || '',
      is_project_completed: isCompleted,
      logged_by: req.user.full_name || req.user.username || 'Dispatch Dept',
      created_at: new Date().toISOString()
    };

    db.data.dispatches.push(newDispatch);

    // ─── Update Associated Project(s) Completion Status ────────────────────────
    if (newDispatch.job_no && db.data.projects) {
      const associatedProjects = db.data.projects.filter(p => 
        (p.job_no || '').toLowerCase() === newDispatch.job_no.toLowerCase() &&
        (!p.branch || p.branch.toLowerCase() === branch.toLowerCase())
      );

      associatedProjects.forEach(p => {
        p.completion_status = isCompleted ? 'completed' : 'in_progress';
        p.is_completed = isCompleted;
        if (isCompleted) {
          p.completed_at = new Date().toISOString();
          p.completed_via_dc = newDispatch.dc_no;
          p.completed_via_dispatch_id = newDispatch.id;
        } else {
          p.completed_at = null;
        }
        p.updated_at = new Date().toISOString();
      });

      // Notification
      const statusText = isCompleted ? '✅ COMPLETED' : '🚚 IN-PROGRESS (Partial Dispatch)';
      const notifMsg = `Dispatch Logged: DC #${newDispatch.dc_no || newDispatch.id} for Job #${newDispatch.job_no} (${branch.toUpperCase()}). Project marked as ${statusText}.`;
      
      if (!db.data.notifications) db.data.notifications = [];
      const notifId = (db.data.autoInc && db.data.autoInc.notifications++) || Date.now();
      db.data.notifications.push({
        id: notifId,
        role: 'admin',
        branch: branch,
        type: 'dispatch',
        message: notifMsg,
        is_read: 0,
        created_at: new Date().toISOString()
      });
      db.data.notifications.push({
        id: notifId + 1,
        role: 'planning',
        branch: branch,
        type: 'dispatch',
        message: notifMsg,
        is_read: 0,
        created_at: new Date().toISOString()
      });
    }

    db.saveData();

    res.status(201).json({
      success: true,
      dispatch: newDispatch,
      project_marked_completed: isCompleted,
      message: `Dispatch logged successfully.${isCompleted ? ' Associated project has been marked as COMPLETED.' : ''}`
    });
  } catch (err) {
    console.error('Error creating dispatch:', err);
    res.status(500).json({ error: err.message });
  }
});

// PATCH /api/dispatch/:id/toggle-project-completion — Toggle project completion status
router.patch('/:id/toggle-project-completion', auth, (req, res) => {
  try {
    ensureDispatchCollections();
    const dispatch = db.data.dispatches.find(d => String(d.id) === String(req.params.id));
    if (!dispatch) return res.status(404).json({ error: 'Dispatch record not found' });

    const newCompleted = req.body.is_completed !== undefined 
      ? Boolean(req.body.is_completed) 
      : !dispatch.is_project_completed;

    dispatch.is_project_completed = newCompleted;

    if (dispatch.job_no && db.data.projects) {
      const associatedProjects = db.data.projects.filter(p => 
        (p.job_no || '').toLowerCase() === dispatch.job_no.toLowerCase()
      );
      associatedProjects.forEach(p => {
        p.completion_status = newCompleted ? 'completed' : 'in_progress';
        p.is_completed = newCompleted;
        p.completed_at = newCompleted ? new Date().toISOString() : null;
        p.updated_at = new Date().toISOString();
      });
    }

    db.saveData();

    res.json({
      success: true,
      dispatch,
      is_project_completed: newCompleted,
      message: `Project status updated to ${newCompleted ? 'COMPLETED' : 'IN-PROGRESS'}`
    });
  } catch (err) {
    console.error('Error updating dispatch project completion:', err);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;

