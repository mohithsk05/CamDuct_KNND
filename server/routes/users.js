const express = require('express');
const router = express.Router();
const db = require('../db');
const auth = require('../middleware/auth');
const bcrypt = require('bcryptjs');

// GET /api/users -- List users (admin all; elevated manager own branch; manager with grant own branch)
router.get('/', auth, (req, res) => {
  const isAdmin = req.user.role === 'admin';
  const isManager = req.user.role === 'manager';
  const isElevatedManager = isAdmin && req.user.hasAdminPower;

  if (!isAdmin && !isManager) return res.status(403).json({ error: 'Not authorized' });

  const formatUser = (u) => ({
    id: u.id,
    username: u.username,
    role: u.role,
    branch: u.branch,
    full_name: u.full_name,
    created_at: u.created_at,
    plain_password: u.plain_password || (db.DEFAULT_PASSWORDS && db.DEFAULT_PASSWORDS[u.username]) || ''
  });

  // Manager (elevated or regular): return only their branch users
  if (isElevatedManager && req.user.branch) {
    const branch = req.user.branch.toLowerCase();
    const rawUsers = db.prepare("SELECT id, username, role, branch, full_name, created_at FROM users WHERE role != 'gate' AND branch = ? ORDER BY role").all(branch);
    const users = rawUsers.map(formatUser);
    return res.json({ maalur: branch === 'maalur' ? users : [], haryana: branch === 'haryana' ? users : [], admins: [], [branch]: users, [req.user.branch]: users });
  }

  // Regular Manager: always permitted to view own branch users
  if (isManager && req.user.branch) {
    const branch = req.user.branch.toLowerCase();
    const rawUsers = db.prepare("SELECT id, username, role, branch, full_name, created_at FROM users WHERE role != 'gate' AND branch = ? ORDER BY role").all(branch);
    const users = rawUsers.map(formatUser);
    return res.json({ maalur: branch === 'maalur' ? users : [], haryana: branch === 'haryana' ? users : [], admins: [], [branch]: users, [req.user.branch]: users });
  }

  // True Admin: return all users
  const rawUsers = db.prepare("SELECT id, username, role, branch, full_name, created_at FROM users WHERE role != 'gate' ORDER BY branch, role").all();
  const users = rawUsers.map(formatUser);
  const maalur = users.filter(u => u.branch === 'maalur');
  const haryana = users.filter(u => u.branch === 'haryana');
  const admins = users.filter(u => !u.branch);
  res.json({ maalur, haryana, admins });
});

// POST /api/users — Create new user (admin only)
router.post('/', auth, (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin only' });
  const { username, password, role, branch, full_name } = req.body;
  if (!username || !password || !role || !full_name) {
    return res.status(400).json({ error: 'username, password, role, full_name are required' });
  }
  try {
    const hashed = bcrypt.hashSync(password, 10);
    const result = db.prepare(`INSERT INTO users (username, password, role, branch, full_name, plain_password) VALUES (?,?,?,?,?,?)`).run(username, hashed, role, branch || null, full_name, password);
    const createdUser = (db.data.users || []).find(u => u.id == result.lastInsertRowid);
    if (createdUser) {
      createdUser.plain_password = password;
      db.saveData();
    }
    res.json({ success: true, id: result.lastInsertRowid });
  } catch (e) {
    if (e.message.includes('UNIQUE')) return res.status(409).json({ error: 'Username already exists' });
    res.status(500).json({ error: e.message });
  }
});

// DELETE /api/users/:id — Delete user (admin only)
router.delete('/:id', auth, (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin only' });
  db.prepare('DELETE FROM users WHERE id = ?').run(req.params.id);
  res.json({ success: true });
});

// PATCH /api/users/:id/password — Reset/change user password (true admin only, both branches)
router.patch('/:id/password', auth, (req, res) => {
  if (req.user.role !== 'admin' || req.user.hasAdminPower) {
    return res.status(403).json({ error: 'Only System Admin can reset user passwords' });
  }
  const { password } = req.body;
  const cleanPwd = password !== undefined && password !== null ? String(password).trim() : '';
  if (!cleanPwd || cleanPwd.length < 4) {
    return res.status(400).json({ error: 'Password must be at least 4 characters' });
  }
  const targetUser = (db.data.users || []).find(x => String(x.id) === String(req.params.id));
  if (!targetUser) {
    return res.status(404).json({ error: 'User not found' });
  }
  const hashed = bcrypt.hashSync(cleanPwd, 10);
  db.prepare('UPDATE users SET password = ? WHERE id = ?').run(hashed, req.params.id);
  targetUser.plain_password = cleanPwd;
  db.saveData();
  res.json({ success: true });
});

// ─── Power Grants ─────────────────────────────────────────────────────────

// GET /api/users/power-grants — List all power grants (authenticated users)
router.get('/power-grants', auth, (req, res) => {
  const grants = db.prepare(`
    SELECT pg.*, u.full_name AS granted_by_name
    FROM power_grants pg LEFT JOIN users u ON pg.granted_by = u.id
    ORDER BY pg.granted_branch, pg.granted_to_role
  `).all();
  res.json(grants);
});

// POST /api/users/power-grants — Grant department access (admin only)
router.post('/power-grants', auth, (req, res) => {
  if (req.user.role !== 'admin' && !req.user.hasAdminPower) return res.status(403).json({ error: 'Admin only' });
  const { granted_to_role, granted_branch, granted_dept } = req.body;
  if (!granted_to_role || !granted_branch || !granted_dept) {
    return res.status(400).json({ error: 'granted_to_role, granted_branch, granted_dept required' });
  }
  try {
    db.prepare(`
      INSERT OR IGNORE INTO power_grants (granted_to_role, granted_branch, granted_dept, granted_by)
      VALUES (?, ?, ?, ?)
    `).run(granted_to_role, granted_branch, granted_dept, req.user.id);
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// DELETE /api/users/power-grants/:id — Revoke power grant (admin only)
router.delete('/power-grants/:id', auth, (req, res) => {
  if (req.user.role !== 'admin' && !req.user.hasAdminPower) return res.status(403).json({ error: 'Admin only' });
  db.prepare('DELETE FROM power_grants WHERE id = ?').run(req.params.id);
  res.json({ success: true });
});

// GET /api/users/recipients — List active users for notification recipient dropdown (authenticated users)
router.get('/recipients', auth, (req, res) => {
  const users = db.prepare(`
    SELECT id, username, role, branch, full_name
    FROM users WHERE role != 'gate'
    ORDER BY branch, full_name
  `).all();
  res.json(users);
});

// POST /api/users/send-notification — Send a custom notification to multiple recipients
router.post('/send-notification', auth, (req, res) => {
  let { recipient, recipients, message, validity, branch, reply_to } = req.body;

  // Normalize recipients array
  if (!recipients) {
    if (recipient) recipients = [recipient];
    else return res.status(400).json({ error: 'At least one recipient is required' });
  }
  if (!Array.isArray(recipients)) recipients = [recipients];

  if (!message || !validity) {
    return res.status(400).json({ error: 'Message and validity duration are required' });
  }

  const validOptions = ['1day', '3day', '5day', '1week', '1month', '1year'];
  if (!validOptions.includes(validity)) {
    return res.status(400).json({ error: 'Invalid validity option' });
  }

  const mult = {
    '1day': 24 * 60 * 60 * 1000,
    '3day': 3 * 24 * 60 * 60 * 1000,
    '5day': 5 * 24 * 60 * 60 * 1000,
    '1week': 7 * 24 * 60 * 60 * 1000,
    '1month': 30 * 24 * 60 * 60 * 1000,
    '1year': 365 * 24 * 60 * 60 * 1000,
  };
  const durationMs = mult[validity] || mult['1day'];
  const expires_at = new Date(Date.now() + durationMs).toISOString();

  const targetBranch = branch ? branch.toLowerCase() : (req.user.branch ? req.user.branch.toLowerCase() : null);

  // Normalize optional quoted reply context
  let replyToId = null;
  let replyToMessage = null;
  let replyToSender = null;
  let replyToTime = null;
  if (reply_to && typeof reply_to === 'object' && reply_to.message) {
    replyToId = reply_to.id !== undefined && reply_to.id !== null ? reply_to.id : null;
    replyToMessage = String(reply_to.message).trim().slice(0, 1000);
    replyToSender = reply_to.sender_name ? String(reply_to.sender_name).trim().slice(0, 160) : 'Notification';
    replyToTime = reply_to.created_at ? String(reply_to.created_at).trim().slice(0, 80) : null;
  }

  let insertedCount = 0;

  // Check if broadcast to ALL is selected
  if (recipients.includes('all')) {
    db.prepare(`
      INSERT INTO notifications (sender_id, sender_name, target_user_id, target_user_name, role, branch, type, message, validity, expires_at, reply_to_id, reply_to_message, reply_to_sender, reply_to_time)
      VALUES (?, ?, 'all', NULL, 'all', ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      req.user.id,
      req.user.full_name,
      targetBranch,
      'custom',
      message,
      validity,
      expires_at,
      replyToId,
      replyToMessage,
      replyToSender,
      replyToTime
    );
    insertedCount++;
  } else {
    // Process each selected individual user ID
    for (const rId of recipients) {
      const uId = parseInt(rId);
      if (isNaN(uId)) continue;
      const targetUser = db.prepare('SELECT id, full_name, role, branch FROM users WHERE id = ?').get(uId);
      if (!targetUser) continue;

      db.prepare(`
        INSERT INTO notifications (sender_id, sender_name, target_user_id, target_user_name, role, branch, type, message, validity, expires_at, reply_to_id, reply_to_message, reply_to_sender, reply_to_time)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        req.user.id,
        req.user.full_name,
        targetUser.id,
        targetUser.full_name,
        targetUser.role,
        targetUser.branch,
        'custom',
        message,
        validity,
        expires_at,
        replyToId,
        replyToMessage,
        replyToSender,
        replyToTime
      );
      insertedCount++;
    }
  }

  res.json({ success: true, count: insertedCount });
});

function matchesDept(n, targetDept) {
  if (!n || !targetDept) return true;
  const deptLower = targetDept.toLowerCase().trim();

  // If notification explicitly has dept set
  if (n.dept && n.dept.toLowerCase() === deptLower) return true;

  // Planning Department
  if (deptLower === 'planning') {
    if (n.role === 'planning') return true;
    if (n.type === 'review' || n.type === 'planning') return true;
    if (n.entry_type === 'planning' || n.project_id) return true;
    if (n.message && (n.message.includes('Job #') || n.message.includes('APPROVED') || n.message.includes('REJECTED') || n.message.includes('REVISION') || n.message.toLowerCase().includes('planning') || n.message.toLowerCase().includes('drawing'))) return true;
    return false;
  }

  // Purchase Department
  if (deptLower === 'purchase') {
    if (n.role === 'purchase') return true;
    if (n.type === 'purchase_edit_request' || n.type === 'purchase_edit_unlocked' || n.type === 'purchase') return true;
    if (['igr', 'bpr', 'purchase', 'po', 'wo'].includes(n.entry_type)) return true;
    if (n.message && (n.message.includes('Purchase Dept') || n.message.includes('IGR Entry') || n.message.includes('BPR Entry') || n.message.includes('Edit Access Request') || n.message.includes('Edit Access Granted') || n.message.toLowerCase().includes('purchase') || n.message.toLowerCase().includes('po-') || n.message.toLowerCase().includes('wo-'))) return true;
    return false;
  }

  // Accounts Department
  if (deptLower === 'accounts') {
    if (n.role === 'accounts' || n.type === 'accounts' || n.entry_type === 'accounts' || n.entry_type === 'payable_due') return true;
    if (n.message && (n.message.toLowerCase().includes('account') || n.message.toLowerCase().includes('payable') || n.message.toLowerCase().includes('invoice') || n.message.toLowerCase().includes('bill') || n.message.toLowerCase().includes('payment'))) return true;
    return false;
  }

  // Consumption Department
  if (deptLower === 'consumption') {
    if (n.role === 'consumption' || n.type === 'consumption' || n.entry_type === 'consumption') return true;
    if (n.message && n.message.toLowerCase().includes('consumption')) return true;
    return false;
  }

  // Operation and Administration Department
  if (deptLower === 'operation_admin' || deptLower === 'operations') {
    if (n.role === 'operation_admin' || n.type === 'operation_admin' || n.entry_type === 'operation_admin') return true;
    if (n.message && (n.message.toLowerCase().includes('operation') || n.message.toLowerCase().includes('administration') || n.message.toLowerCase().includes('overheads') || n.message.toLowerCase().includes('overhead'))) return true;
    return false;
  }

  // Maintainance / Maintenance Department
  if (deptLower === 'maintainance' || deptLower === 'maintenance') {
    if (n.role === 'maintainance' || n.role === 'maintenance' || n.type === 'maintainance' || n.type === 'maintenance' || n.entry_type === 'maintainance' || n.entry_type === 'maintenance') return true;
    if (n.message && (n.message.toLowerCase().includes('maintenance') || n.message.toLowerCase().includes('maintainance') || n.message.toLowerCase().includes('breakdown') || n.message.toLowerCase().includes('machine'))) return true;
    return false;
  }

  // Dispatch Department
  if (deptLower === 'dispatch') {
    if (n.role === 'dispatch' || n.type === 'dispatch' || n.entry_type === 'dispatch') return true;
    if (n.message && (n.message.toLowerCase().includes('dispatch') || n.message.toLowerCase().includes('shipment') || n.message.toLowerCase().includes('delivery'))) return true;
    return false;
  }

  // Security Department
  if (deptLower === 'security') {
    if (n.role === 'security' || n.type === 'security' || n.entry_type === 'security') return true;
    if (n.message && (n.message.toLowerCase().includes('security') || n.message.toLowerCase().includes('gate'))) return true;
    return false;
  }

  // Scrap Department
  if (deptLower === 'scrap') {
    if (n.role === 'scrap' || n.type === 'scrap' || n.entry_type === 'scrap') return true;
    if (n.message && n.message.toLowerCase().includes('scrap')) return true;
    return false;
  }

  // Balance Department
  if (deptLower === 'balance') {
    if (n.role === 'balance' || n.type === 'balance' || n.entry_type === 'balance') return true;
    if (n.message && n.message.toLowerCase().includes('balance')) return true;
    return false;
  }

  // Users Management
  if (deptLower === 'users') {
    if (n.role === 'users' || n.type === 'users' || n.entry_type === 'users') return true;
    if (n.message && (n.message.toLowerCase().includes('user') || n.message.toLowerCase().includes('password') || n.message.toLowerCase().includes('account created'))) return true;
    return false;
  }

  // Archive
  if (deptLower === 'archive') {
    if (n.role === 'archive' || n.type === 'archive' || n.entry_type === 'archive') return true;
    if (n.message && n.message.toLowerCase().includes('archive')) return true;
    return false;
  }

  // EH&S Department
  if (deptLower === 'ehs' || deptLower === 'eh&s') {
    if (n.role === 'ehs' || n.type === 'ehs' || (n.entry_type && n.entry_type.startsWith('hse_'))) return true;
    if (n.message && (n.message.toLowerCase().includes('eh&s') || n.message.toLowerCase().includes('hse') || n.message.toLowerCase().includes('checklist'))) return true;
    return false;
  }

  if (n.role === deptLower || n.type === deptLower || n.entry_type === deptLower) return true;

  return false;
}

/** Determine whether a notification was sent/generated BY the logged-in department (even for legacy monitor records with sender_id === 0) */
function isSentByCurrentDeptOrUser(n, user) {
  if (!n || !user) return false;
  if (n.sender_id && String(n.sender_id) === String(user.id)) return true;

  const userRole = (user.role || '').toLowerCase();
  if (!userRole || userRole === 'admin' || userRole === 'manager') return false;

  // Legacy/monitor records generated with sender_id === 0 or missing sender_id on behalf of this department
  if (!n.sender_id || n.sender_id === 0) {
    const userBranch = (user.branch || '').toLowerCase();
    const nBranch = (n.branch || '').toLowerCase();
    if (userBranch && nBranch && userBranch !== nBranch) return false;

    const nDept = (n.dept || '').toLowerCase();
    const nType = (n.type || '').toLowerCase();
    const sName = (n.sender_name || '').toLowerCase();

    if (userRole === 'ehs') {
      if (n.entry_type === 'hse_periodicity_overdue' || sName.includes('eh&s schedule monitor') || sName.includes('eh&s compliance monitor')) {
        return true;
      }
      if ((nDept === 'ehs' || nType === 'ehs') && n.role && n.role !== 'ehs') return true;
    }

    if (userRole === 'accounts') {
      if (n.entry_type === 'payable_due' || sName.includes('accounts dept')) {
        return !n.role || n.role !== 'accounts';
      }
    }

    if (userRole === 'planning' && (nDept === 'planning' || nType === 'planning') && n.role && n.role !== 'planning') {
      return true;
    }

    if (userRole === 'dispatch' && (nDept === 'dispatch' || nType === 'dispatch') && n.role && n.role !== 'dispatch') {
      return true;
    }

    if ((userRole === 'maintainance' || userRole === 'maintenance') && ['maintainance', 'maintenance'].includes(nDept || nType) && n.role && !['maintainance', 'maintenance'].includes(n.role)) {
      return true;
    }
  }

  return false;
}

// GET /api/users/notifications — Get notifications for current user (received or sent)
router.get('/notifications', auth, (req, res) => {
  // Trigger accounts payable due notification check for Admin, Manager, and Accounts Dept
  if (req.user && ['admin', 'manager', 'accounts'].includes((req.user.role || '').toLowerCase())) {
    try {
      const accountsRouter = require('./accounts');
      if (accountsRouter && typeof accountsRouter.checkAndGeneratePayableDueNotifications === 'function') {
        accountsRouter.checkAndGeneratePayableDueNotifications();
      }
    } catch (e) {
      console.error('Error refreshing payable due notifications:', e);
    }
  }

  // Trigger EH&S HSE compliance periodicity overdue alerts for Admin, Manager, and EH&S Dept
  if (req.user && ['admin', 'manager', 'ehs'].includes((req.user.role || '').toLowerCase())) {
    try {
      const ehsRouter = require('./ehs');
      if (ehsRouter && typeof ehsRouter.checkAndGenerateHsePeriodicityNotifications === 'function') {
        ehsRouter.checkAndGenerateHsePeriodicityNotifications();
      }
    } catch (e) {
      console.error('Error refreshing HSE periodicity notifications:', e);
    }
  }

  const tab = req.query.tab || 'received';
  const queryBranch = req.query.branch;
  const queryDept = req.query.dept;
  const userRoleLower = (req.user.role || '').toLowerCase();

  if (tab === 'sent') {
    let sentNotifs = db.prepare('SELECT * FROM notifications WHERE sender_id = ?').all(req.user.id);
    // Include any department-generated alerts attributed to this department if not yet matched by sender_id
    if (!['admin', 'manager'].includes(userRoleLower)) {
      const seenIds = new Set(sentNotifs.map(x => x.id));
      (db.data.notifications || []).forEach(n => {
        if (!seenIds.has(n.id) && isSentByCurrentDeptOrUser(n, req.user)) {
          sentNotifs.push(n);
          seenIds.add(n.id);
        }
      });
      sentNotifs.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    }
    if (queryBranch) {
      sentNotifs = sentNotifs.filter(n => !n.branch || n.branch.toLowerCase() === queryBranch.toLowerCase());
    }
    // Only filter sent notifications by dept when Admin/Manager drills into a specific department view
    if (queryDept && ['admin', 'manager'].includes(userRoleLower)) {
      sentNotifs = sentNotifs.filter(n => matchesDept(n, queryDept));
    }
    return res.json(sentNotifs);
  }

  const userBranch = queryBranch || req.user.branch;
  let notifs = db.prepare(`
    SELECT * FROM notifications
  `).all(req.user.id, req.user.role, userBranch);

  // In received tab, exclude notifications sent/generated by current user or their department unless explicitly self-targeted
  let receivedNotifs = notifs.filter(n => {
    if (String(n.target_user_id) === String(req.user.id)) return true;
    if (isSentByCurrentDeptOrUser(n, req.user)) return false;
    return true;
  });

  if (queryBranch) {
    receivedNotifs = receivedNotifs.filter(n => !n.branch || n.branch.toLowerCase() === queryBranch.toLowerCase());
  }

  if (queryDept) {
    receivedNotifs = receivedNotifs.filter(n => matchesDept(n, queryDept));
  }

  res.json(receivedNotifs);
});

// PATCH /api/users/notifications/:id/read — Mark notification as read
router.patch('/notifications/:id/read', auth, (req, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ?').run(req.params.id);
  res.json({ success: true });
});

// PATCH /api/users/notifications/read-all — Mark all notifications as read
router.patch('/notifications/read-all', auth, (req, res) => {
  const userId = req.user.id;
  const userRole = req.user.role;
  const queryBranch = (req.body && req.body.branch) || req.query.branch;
  const queryDept = (req.body && req.body.dept) || req.query.dept;
  const userBranch = (queryBranch || req.user.branch || '').toLowerCase();

  db.data.notifications.forEach(n => {
    let match = false;
    if (n.target_user_id == userId) {
      match = true;
    } else if (n.target_user_id === 'all' || n.role === 'all') {
      if (n.branch) {
        if (userRole === 'admin' || (userBranch && userBranch === n.branch.toLowerCase())) match = true;
      } else {
        match = true;
      }
    } else if (n.strict_role) {
      if (userRole && n.role === userRole && (!n.branch || !userBranch || userBranch === n.branch.toLowerCase())) {
        match = true;
      }
    } else if (userRole === 'admin') {
      if (!userBranch || !n.branch || n.branch.toLowerCase() === userBranch) {
        match = true;
      }
    } else if (userRole === 'manager') {
      if (!n.branch || !userBranch || n.branch.toLowerCase() === userBranch) {
        match = true;
      }
    } else if (n.role && n.role === userRole) {
      if (!n.branch || !userBranch || n.branch.toLowerCase() === userBranch) {
        match = true;
      }
    }

    // Never mark a user's own outgoing sent notifications as read via received read-all unless self-targeted
    if (match && String(n.target_user_id) !== String(userId) && isSentByCurrentDeptOrUser(n, req.user)) {
      match = false;
    }

    // If marked read from within a department, restrict to notifications matching that department
    if (match && queryDept) {
      match = matchesDept(n, queryDept);
    }

    if (match) {
      n.is_read = 1;
    }
  });

  db.saveData();
  res.json({ success: true });
});

// ─── Admin Authority Routes ─────────────────────────────────────────────────

// GET /api/users/authority — Get current admin authority delegation status
router.get('/authority', auth, (req, res) => {
  const authority = db.prepare('SELECT * FROM admin_authority').get();
  res.json({ authority: authority || null });
});

// POST /api/users/authority/grant — Admin grants full power to a branch manager
router.post('/authority/grant', auth, (req, res) => {
  if (req.user.role !== 'admin' && !req.user.hasAdminPower) return res.status(403).json({ error: 'Admin only' });
  const { manager_id, branch } = req.body;

  let manager;
  if (manager_id) {
    manager = db.prepare('SELECT * FROM users WHERE id = ?').get(manager_id);
  } else if (branch) {
    manager = db.prepare('SELECT * FROM users WHERE role = ? AND LOWER(branch) = LOWER(?)').get('manager', branch);
  }

  if (!manager || manager.role !== 'manager') {
    return res.status(400).json({ error: 'Invalid manager user for branch' });
  }

  const granted_at = new Date().toISOString();
  db.prepare('REPLACE INTO admin_authority (manager_id, manager_name, manager_role, branch, granted_at) VALUES (?,?,?,?,?)').run(
    manager.id, manager.full_name, manager.role, manager.branch, granted_at
  );

  // Send notification to the manager
  db.prepare(`
    INSERT INTO notifications (sender_id, sender_name, target_user_id, target_user_name, role, branch, type, message, validity, expires_at)
    VALUES (?, ?, ?, ?, 'manager', ?, 'system', ?, '1day', NULL)
  `).run(
    0, 'Admin / Owner', manager.id, manager.full_name, manager.branch,
    `🔑 You have been granted FULL ADMIN AUTHORITY by Admin. All admin powers are now active on your account. Use the Revert button to return authority to Admin.`
  );

  res.json({ success: true, message: `Admin authority granted to ${manager.full_name}` });
});

// POST /api/users/authority/revert — Manager (or Admin) reverts admin power back to Admin
router.post('/authority/revert', auth, (req, res) => {
  const authority = db.prepare('SELECT * FROM admin_authority').get();
  if (!authority) return res.status(400).json({ error: 'No active authority delegation' });

  // Only the holding manager or admin can revert
  const isHolder = req.user.id == authority.manager_id;
  const isAdmin = req.user.role === 'admin';
  if (!isHolder && !isAdmin) return res.status(403).json({ error: 'Not authorized to revert' });

  const managerName = authority.manager_name;
  db.prepare('DELETE FROM admin_authority').run();

  // Notify the admin
  db.prepare(`
    INSERT INTO notifications (sender_id, sender_name, target_user_id, target_user_name, role, branch, type, message, validity, expires_at)
    VALUES (?, ?, NULL, NULL, 'admin', NULL, 'system', ?, '1day', NULL)
  `).run(
    0, 'System',
    `🔄 Admin authority has been reverted by ${managerName}. Full admin power restored to Admin / Owner.`
  );

  res.json({ success: true, message: 'Admin authority reverted to Admin' });
});

module.exports = router;