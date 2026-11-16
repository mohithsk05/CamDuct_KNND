const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../db');

const JWT_SECRET = process.env.JWT_SECRET || 'camduct_knnd_secret_2024';
const GATE_PASSWORD = 'camduct@2024';
const GATE_USERNAME = 'camduct';

// POST /api/auth/gate — Common gate login
router.post('/gate', (req, res) => {
  const { username, password } = req.body;
  if (
    username?.toLowerCase() === GATE_USERNAME &&
    password === GATE_PASSWORD
  ) {
    const token = jwt.sign({ type: 'gate' }, JWT_SECRET, { expiresIn: '12h' });
    return res.json({ success: true, token });
  }
  return res.status(401).json({ error: 'Invalid gate credentials' });
});

// POST /api/auth/login — Role-based login
router.post('/login', (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password required' });
  }

  const cleanU = (username || '').trim().toLowerCase();
  const cleanP = (password || '').trim();

  // Resolve department aliases to canonical user accounts
  const USER_ALIASES = {
    'ehs': 'ehs_maalur',
    'opadmin': 'opadmin_maalur',
    'operation': 'opadmin_maalur',
    'operation_admin': 'opadmin_maalur',
    'operation_maalur': 'opadmin_maalur',
    'operation_haryana': 'opadmin_haryana',
    'maintainance': 'maintainance_maalur',
    'maintenance': 'maintainance_maalur',
    'maintenance_maalur': 'maintainance_maalur',
    'maintenance_haryana': 'maintainance_haryana',
  };
  const lookupU = USER_ALIASES[cleanU] || cleanU;

  const user = db
    .prepare('SELECT * FROM users WHERE username = ? AND role != ?')
    .get(lookupU, 'gate');

  if (!user) return res.status(401).json({ error: 'Invalid credentials' });

  let valid = false;
  if (user.password) {
    try {
      valid = bcrypt.compareSync(cleanP, user.password);
    } catch (e) {}
  }

  if (!valid && user.plain_password) {
    valid = (cleanP === user.plain_password);
  }

  // Cross-alias passwords for operation_admin and maintainance
  if (!valid) {
    if (user.role === 'operation_admin') {
      const isHaryana = (user.branch || '').toLowerCase() === 'haryana' || cleanU.includes('haryana') || cleanP.endsWith('h');
      const opAllowed = isHaryana
        ? ['opadmin@24h', 'operation@24h', 'opadmin@2024h', 'operation@2024h']
        : ['opadmin@24', 'operation@24', 'opadmin@2024', 'operation@2024', 'opadmin', 'operation'];
      if (opAllowed.includes(cleanP)) {
        valid = true;
      }
    } else if (user.role === 'maintainance' || user.role === 'maintenance') {
      const isHaryana = (user.branch || '').toLowerCase() === 'haryana' || cleanU.includes('haryana') || cleanP.endsWith('h');
      const maintAllowed = isHaryana
        ? ['maintainance@24h', 'maintenance@24h', 'maintainance@2024h', 'maintenance@2024h']
        : ['maintainance@24', 'maintenance@24', 'maintainance@2024', 'maintenance@2024'];
      if (maintAllowed.includes(cleanP)) {
        valid = true;
      }
    } else if (user.role === 'ehs') {
      const isHaryana = (user.branch || '').toLowerCase() === 'haryana' || cleanU.includes('haryana') || cleanP.endsWith('h');
      const ehsAllowed = isHaryana
        ? ['EHS@24h', 'ehs@24h', 'EHS@2024h', 'ehs@2024h', 'EHS@24', 'ehs@24']
        : ['EHS@24', 'ehs@24', 'EHS@2024', 'ehs@2024'];
      if (ehsAllowed.includes(cleanP)) {
        valid = true;
      }
    }
  }

  if (!valid) return res.status(401).json({ error: 'Invalid credentials' });

  // Check if active admin authority is delegated to this user
  const authority = db.prepare('SELECT * FROM admin_authority').get();
  let userRole = user.role;
  let hasAdminPower = false;
  if (authority && authority.manager_id == user.id) {
    hasAdminPower = true;
    userRole = 'admin';
  }

  // Fetch granted power departments for department users
  let powerGrants = [];
  if (!['admin', 'manager'].includes(user.role)) {
    powerGrants = db
      .prepare(
        'SELECT granted_dept FROM power_grants WHERE granted_to_role = ? AND LOWER(granted_branch) = LOWER(?)'
      )
      .all(user.role, user.branch)
      .map((r) => r.granted_dept);
  }

  const payload = {
    id: user.id,
    username: user.username,
    role: userRole,
    branch: user.branch,
    full_name: user.full_name,
    hasAdminPower,
    powerGrants,
  };

  const token = jwt.sign(payload, JWT_SECRET, { expiresIn: '12h' });
  res.json({ success: true, token, user: payload });
});

// GET /api/auth/me — Verify token and return user info
router.get('/me', require('../middleware/auth'), (req, res) => {
  const user = db.prepare('SELECT id, username, role, branch, full_name, created_at FROM users WHERE id = ?').get(req.user.id);
  if (!user) return res.status(404).json({ error: 'User not found' });

  const authority = db.prepare('SELECT * FROM admin_authority').get();
  let userRole = user.role;
  let hasAdminPower = false;
  if (authority && authority.manager_id == user.id) {
    hasAdminPower = true;
    userRole = 'admin';
  }

  let powerGrants = [];
  if (!['admin', 'manager'].includes(user.role)) {
    powerGrants = db
      .prepare('SELECT granted_dept FROM power_grants WHERE granted_to_role = ? AND LOWER(granted_branch) = LOWER(?)')
      .all(user.role, user.branch)
      .map((r) => r.granted_dept);
  }
  res.json({ ...user, role: userRole, hasAdminPower, powerGrants });
});

// POST /api/auth/reset-data — Clear all operational data while preserving users and catalogs
router.post('/reset-data', require('../middleware/auth'), (req, res) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin authority required to reset system data' });
  }

  const seedPath = require('path').join(__dirname, '../materials_seed.json');
  let seedData = { raw_materials: [], consumable_items: [], electric_materials: [], tools: [] };
  if (require('fs').existsSync(seedPath)) {
    try {
      seedData = JSON.parse(require('fs').readFileSync(seedPath, 'utf8'));
    } catch (e) {}
  }

  function makeFreshCatalog(seed) {
    const clone = JSON.parse(JSON.stringify(seed));
    ['raw_materials', 'consumable_items', 'electric_materials', 'tools'].forEach(cat => {
      if (Array.isArray(clone[cat])) {
        clone[cat].forEach(item => { item.qty = 0; item.min_qty = item.min_qty || 0; });
      }
    });
    return clone;
  }

  db.data.projects = [];
  db.data.consumption_entries = [];
  db.data.purchase_po = [];
  db.data.purchase_igr = [];
  db.data.purchase_bpr = [];
  db.data.rate_enquiries = [];
  db.data.notifications = [];
  db.data.power_grants = [];
  db.data.admin_authority = null;
  db.data.purchase_materials = {
    maalur: makeFreshCatalog(seedData),
    haryana: makeFreshCatalog(seedData)
  };
  db.data.autoInc = {
    users: (db.data.users && db.data.users.length) ? Math.max(...db.data.users.map(u => u.id || 0)) + 1 : 17,
    projects: 1,
    notifications: 1,
    power_grants: 1,
    purchase_po: 1,
    purchase_igr: 1,
    purchase_bpr: 1,
    rate_enquiries: 1,
    consumption_entries: 1
  };
  db.saveData();

  // Clean uploads
  const uploadsDir = require('path').join(__dirname, '../uploads');
  if (require('fs').existsSync(uploadsDir)) {
    const files = require('fs').readdirSync(uploadsDir);
    files.forEach(f => {
      try { require('fs').unlinkSync(require('path').join(uploadsDir, f)); } catch (e) {}
    });
  }

  res.json({ success: true, message: 'All department entries cleared successfully' });
});

module.exports = router;

