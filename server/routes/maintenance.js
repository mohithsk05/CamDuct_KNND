const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const db = require('../db');
const auth = require('../middleware/auth');
const XLSX = require('xlsx');

// Upload directory setup for receipts/proofs
const uploadsDir = path.join(__dirname, '..', 'uploads');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadsDir),
  filename: (req, file, cb) => {
    const ts = Date.now();
    const safe = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    cb(null, `${ts}_maint_${safe}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 25 * 1024 * 1024 }, // 25MB max
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (['.jpg', '.jpeg', '.png', '.webp', '.pdf'].includes(ext)) {
      return cb(null, true);
    }
    cb(new Error('Only images (.jpg, .png, .webp) and PDF documents are allowed as expense proof'), false);
  }
});

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

function initMaintenanceDB() {
  if (!db.data.maintenance_records) db.data.maintenance_records = [];
  if (db.data.maintenance_records && db.data.maintenance_records.length > 0) {
    db.data.maintenance_records.forEach(r => {
      if (r.status === 'Pending' || r.status === 'Submitted') r.status = 'Logged';
    });
  }
  if (!db.data.maintenance_machines) db.data.maintenance_machines = [];
  if (!db.data.maintenance_drawer_logs) db.data.maintenance_drawer_logs = [];
  if (!db.data.maintenance_tally_tap) db.data.maintenance_tally_tap = [];
  if (!db.data.maintenance_rates) {
    db.data.maintenance_rates = {
      chai: { name: 'Chai / Tea', rate: 12, category: 'Daily Refreshments', unit: 'cup' },
      coffee: { name: 'Filter Coffee', rate: 15, category: 'Daily Refreshments', unit: 'cup' },
      water: { name: '20L Drinking Water Can', rate: 35, category: 'Drinking Water', unit: 'bubble can' },
      snacks: { name: 'Shift Biscuits / Snacks', rate: 25, category: 'Daily Refreshments', unit: 'pack' },
      ot_meal: { name: 'Overtime Shift Dinner', rate: 100, category: 'OT Food & Dinners', unit: 'person' }
    };
  }
  if (!db.data.autoInc) db.data.autoInc = {};
  if (!db.data.autoInc.maintenance_records) db.data.autoInc.maintenance_records = 1;
  if (!db.data.autoInc.maintenance_drawer_logs) db.data.autoInc.maintenance_drawer_logs = 1;
  if (!db.data.autoInc.maintenance_tally_tap) db.data.autoInc.maintenance_tally_tap = 1;

  // Seed default machines if empty or less than 65
  if (!db.data.maintenance_machines || db.data.maintenance_machines.length < 65) {
    try {
      const machinesPath = path.join(__dirname, '../data/camduct_machines.json');
      if (fs.existsSync(machinesPath)) {
        db.data.maintenance_machines = JSON.parse(fs.readFileSync(machinesPath, 'utf8'));
      }
    } catch (e) {
      console.error('Error loading machines list:', e);
    }
  }

  // Seed initial realistic records from the Accounts statement if empty (unless explicitly cleared for fresh start)
  if (db.data.maintenance_records.length === 0 && !db.data.maintenance_skip_demo_seed) {
    const today = new Date().toISOString().split('T')[0];
    const initialSeed = [
      // S1: Staff Welfare & Pantry
      {
        id: db.data.autoInc.maintenance_records++,
        branch: 'maalur',
        date: today,
        month: 'October',
        year: '2026',
        subtab: 'staff_welfare',
        category: 'Daily Refreshments',
        title: 'Daily Tea & Coffee Vendor (Raju Chaitall)',
        payee: 'Raju Tea Stall',
        amount: 280,
        payment_mode: 'Cash',
        job_tag: 'Factory General Overhead',
        status: 'Settled',
        created_by: 'Supervisor',
        proof_file: null,
        notes: 'Morning & evening tea count (20 teas @ ₹14)'
      },
      {
        id: db.data.autoInc.maintenance_records++,
        branch: 'maalur',
        date: '2026-10-24',
        month: 'October',
        year: '2026',
        subtab: 'staff_welfare',
        category: 'OT Food & Dinners',
        title: 'Overtime Shift Dinner (18 workers - KNND Rush Order)',
        payee: 'Sri Venkateshwara Mess',
        amount: 2700,
        payment_mode: 'UPI',
        job_tag: 'KNND Phase-2 Ducts',
        status: 'Settled',
        created_by: 'Supervisor',
        proof_file: null,
        notes: 'OT Dinner for late shift sheet cutting (matches OT attendance)'
      },
      {
        id: db.data.autoInc.maintenance_records++,
        branch: 'maalur',
        date: '2026-10-20',
        month: 'October',
        year: '2026',
        subtab: 'staff_welfare',
        category: 'Drinking Water',
        title: 'RO Packaged Drinking Water Cans (15 Bubble Cans)',
        payee: 'Ganga Aqua Pure',
        amount: 525,
        payment_mode: 'Cash',
        job_tag: 'Factory General Overhead',
        status: 'Settled',
        created_by: 'Staff',
        proof_file: null,
        notes: '15 cans @ ₹35 each for factory floor & office'
      },
      // S2: Machine & Tooling Upkeep
      {
        id: db.data.autoInc.maintenance_records++,
        branch: 'maalur',
        date: '2026-10-25',
        month: 'October',
        year: '2026',
        subtab: 'machine_upkeep',
        category: 'Machine Consumables',
        title: 'Plasma Torch Nozzles & Electrodes (Pack of 10)',
        payee: 'KM Tools & Hardware Store',
        amount: 6850,
        payment_mode: 'Bank Transfer',
        machine_id: 'M-01',
        machine_name: 'CNC Plasma Cutting Machine #1',
        maint_type: 'Preventive',
        job_tag: 'Factory General Overhead',
        status: 'Settled',
        created_by: 'Maintainance',
        proof_file: null,
        notes: 'Replaced worn nozzle electrodes to maintain clean bevel cutting'
      },
      {
        id: db.data.autoInc.maintenance_records++,
        branch: 'maalur',
        date: '2026-10-22',
        month: 'October',
        year: '2026',
        subtab: 'machine_upkeep',
        category: 'Blade Resharpening & Spares',
        title: 'Shearing Machine Blade Re-grinding & Setting',
        payee: 'Toolings Ocean',
        amount: 4500,
        payment_mode: 'UPI',
        machine_id: 'M-05',
        machine_name: 'Hydraulic Shearing Machine (3.2mm)',
        maint_type: 'Breakdown',
        job_tag: 'Factory General Overhead',
        status: 'Settled',
        created_by: 'Maintainance',
        proof_file: null,
        notes: 'Blade edge burr removed and clearance realigned'
      },
      {
        id: db.data.autoInc.maintenance_records++,
        branch: 'maalur',
        date: '2026-10-18',
        month: 'October',
        year: '2026',
        subtab: 'machine_upkeep',
        category: 'Lubricants & Oil',
        title: 'Hydraulic Oil 68 Grade (20L Bucket) + Grease',
        payee: 'Hardwares Junction',
        amount: 5200,
        payment_mode: 'Cash',
        machine_id: 'M-02',
        machine_name: 'TDF Duct Flange Roll Former',
        maint_type: 'Preventive',
        job_tag: 'Factory General Overhead',
        status: 'Settled',
        created_by: 'Maintainance',
        proof_file: null,
        notes: 'Monthly roller bearing greasing and oil top-up'
      },
      // S3: Petty Vouchers & Reimbursements
      {
        id: db.data.autoInc.maintenance_records++,
        branch: 'maalur',
        date: '2026-10-24',
        month: 'October',
        year: '2026',
        subtab: 'petty_vouchers',
        category: 'Emergency Site Purchase',
        title: 'Urgent M6 Stainless Hex Bolts & Washers (Site delivery)',
        payee: 'Deepak K V (Staff Reimbursement)',
        amount: 740,
        payment_mode: 'Cash',
        job_tag: 'Job #CD-204 - Metro Line',
        status: 'Approved',
        created_by: 'deepak_site',
        proof_file: null,
        voucher_ref: 'VCH-2026-104',
        notes: 'Bought locally near site to avoid duct hanging delay'
      },
      {
        id: db.data.autoInc.maintenance_records++,
        branch: 'maalur',
        date: '2026-10-21',
        month: 'October',
        year: '2026',
        subtab: 'petty_vouchers',
        category: 'Local Travel / Conveyance',
        title: 'Auto fare to client architect office for drawing revision sign-off',
        payee: 'Ramesh (Site Supervisor)',
        amount: 450,
        payment_mode: 'Cash',
        job_tag: 'Job #CD-188 - Phoenix Mall',
        status: 'Settled',
        created_by: 'ramesh_sup',
        proof_file: null,
        voucher_ref: 'VCH-2026-098',
        notes: 'Signed hard-copy blueprints returned to factory'
      },
      // S4: Facility, Utilities & Power
      {
        id: db.data.autoInc.maintenance_records++,
        branch: 'maalur',
        date: '2026-10-15',
        month: 'October',
        year: '2026',
        subtab: 'facility_utilities',
        category: 'Electricity / EB',
        title: 'BESCOM Factory High-Tension Electricity Bill',
        payee: 'BESCOM',
        amount: 68420,
        payment_mode: 'Bank Transfer',
        job_tag: 'Factory General Overhead',
        status: 'Settled',
        created_by: 'Accounts',
        proof_file: null,
        notes: 'Factory production power consumption for September billing cycle'
      },
      {
        id: db.data.autoInc.maintenance_records++,
        branch: 'maalur',
        date: '2026-10-22',
        month: 'October',
        year: '2026',
        subtab: 'facility_utilities',
        category: 'DG Generator Fuel',
        title: 'Diesel Fuel for Backup Generator (60 Liters)',
        payee: 'Sri Venkateshwara Petrol Pump',
        amount: 5880,
        payment_mode: 'UPI',
        dg_liters: 60,
        dg_run_hours: 14,
        cost_per_hour: 420,
        job_tag: 'Factory General Overhead',
        status: 'Settled',
        created_by: 'Maintainance',
        proof_file: null,
        notes: 'Backup power during 6-hour power cut (60L @ ₹98/L)'
      },
      {
        id: db.data.autoInc.maintenance_records++,
        branch: 'maalur',
        date: '2026-10-05',
        month: 'October',
        year: '2026',
        subtab: 'facility_utilities',
        category: 'Factory / Office Rent',
        title: 'Factory Shed Lease / Rent Payment',
        payee: 'Times Automation Pvt Ltd',
        amount: 85000,
        payment_mode: 'Bank Transfer',
        job_tag: 'Factory General Overhead',
        status: 'Settled',
        created_by: 'Accounts',
        proof_file: null,
        notes: 'Monthly lease for Maalur manufacturing facility'
      },
      // S5: Logistics & Site Running Costs
      {
        id: db.data.autoInc.maintenance_records++,
        branch: 'maalur',
        date: '2026-10-23',
        month: 'October',
        year: '2026',
        subtab: 'logistics_site',
        category: 'Urgent Site Freight',
        title: 'Porter Mini-Truck: Urgent 12 Transition Ducts Delivery to Site',
        payee: 'Porter India',
        amount: 850,
        payment_mode: 'UPI',
        job_tag: 'Job #CD-204 - Metro Line',
        status: 'Settled',
        created_by: 'Dispatch',
        proof_file: null,
        notes: 'Immediate dispatch to avoid site installation downtime'
      },
      {
        id: db.data.autoInc.maintenance_records++,
        branch: 'maalur',
        date: '2026-10-19',
        month: 'October',
        year: '2026',
        subtab: 'logistics_site',
        category: 'Vehicle Maintenance',
        title: 'Company Pickup Truck Routine Service & Brake Pad Replacement',
        payee: 'Maruthi Service Station',
        amount: 4200,
        payment_mode: 'Cash',
        job_tag: 'Factory General Overhead',
        status: 'Settled',
        created_by: 'Driver',
        proof_file: null,
        notes: 'Vehicle KA-04-MB-2041 oil filter and brake pad overhaul'
      }
    ];

    db.data.maintenance_records = initialSeed;
  }

  // Seed default drawer state if empty (unless explicitly cleared for fresh start)
  if (db.data.maintenance_drawer_logs.length === 0 && !db.data.maintenance_skip_demo_seed) {
    db.data.maintenance_drawer_logs = [
      {
        id: db.data.autoInc.maintenance_drawer_logs++,
        branch: 'maalur',
        date: new Date().toISOString().split('T')[0],
        timestamp: new Date().toISOString(),
        opening_float: 15000,
        cash_in: 5000,
        cash_out: 4190,
        expected_balance: 15810,
        counted_balance: 15810,
        difference: 0,
        denominations: { '500': 20, '200': 15, '100': 25, '50': 6, '20': 0, '10': 1, coins: 0 },
        cashier: 'Accounts Maalur',
        notes: 'Daily physical drawer matched with zero discrepancy.'
      }
    ];
  }

  db.saveData();
}

initMaintenanceDB();

// ─── GET /api/maintenance/records ──────────────────────────────────────────
router.get('/records', auth, (req, res) => {
  try {
    initMaintenanceDB();
    const branch = (req.query.branch || 'maalur').toLowerCase();
    const subtab = req.query.subtab;
    const month = req.query.month;
    const year = req.query.year;
    const status = req.query.status;

    let list = db.data.maintenance_records.filter(r => r.branch === branch);

    if (subtab && subtab !== 'all') {
      list = list.filter(r => r.subtab === subtab);
    }
    if (month && month !== 'all') {
      list = list.filter(r => r.month.toLowerCase() === month.toLowerCase());
    }
    if (year && year !== 'all') {
      list = list.filter(r => String(r.year) === String(year));
    }
    if (status && status !== 'all') {
      list = list.filter(r => r.status.toLowerCase() === status.toLowerCase());
    }

    // Sort descending by date & ID
    list.sort((a, b) => new Date(b.date) - new Date(a.date) || b.id - a.id);

    res.json({ success: true, count: list.length, records: list });
  } catch (err) {
    console.error('Error fetching maintenance records:', err);
    res.status(500).json({ error: err.message });
  }
});

// ─── POST /api/maintenance/records ─────────────────────────────────────────
router.post('/records', auth, upload.single('proof'), (req, res) => {
  try {
    initMaintenanceDB();
    const user = req.user || {};
    const branch = (req.body.branch || user.branch || 'maalur').toLowerCase();

    const title = (req.body.title || '').trim();
    const subtab = (req.body.subtab || 'staff_welfare').trim();
    const category = (req.body.category || 'General').trim();
    const payee = (req.body.payee || '').trim();
    const amount = parseFloat(req.body.amount) || 0;
    const payment_mode = req.body.payment_mode || 'Cash';
    const job_tag = (req.body.job_tag || 'Factory General Overhead').trim();
    const notes = (req.body.notes || '').trim();
    const voucher_ref = (req.body.voucher_ref || '').trim();
    const date = req.body.date || new Date().toISOString().split('T')[0];

    if (!title || amount <= 0) {
      return res.status(400).json({ error: 'Title and a valid positive amount are required.' });
    }

    // Duplicate Invoice/Voucher Sentinel check
    if (voucher_ref) {
      const duplicate = db.data.maintenance_records.find(
        r => r.branch === branch && r.voucher_ref && r.voucher_ref.toLowerCase() === voucher_ref.toLowerCase() && r.amount === amount
      );
      if (duplicate) {
        return res.status(409).json({
          error: `Duplicate voucher reference "${voucher_ref}" with identical amount (₹${amount}) already recorded on ${duplicate.date}.`
        });
      }
    }

    const dObj = new Date(date);
    const month = MONTH_NAMES[dObj.getMonth()] || 'October';
    const year = String(dObj.getFullYear());

    let proof_file = null;
    if (req.file) {
      proof_file = `/uploads/${req.file.filename}`;
    }

    const newRec = {
      id: db.data.autoInc.maintenance_records++,
      branch,
      date,
      month,
      year,
      subtab,
      staff_category: req.body.staff_category || null,
      category,
      title,
      payee: payee || (user.full_name || user.username),
      amount,
      payment_mode,
      job_tag,
      machine_id: req.body.machine_id || null,
      machine_name: req.body.machine_name || null,
      maint_type: req.body.maint_type || null, // Preventive or Breakdown
      dg_liters: parseFloat(req.body.dg_liters) || null,
      dg_run_hours: parseFloat(req.body.dg_run_hours) || null,
      cost_per_hour: (parseFloat(req.body.dg_liters) && parseFloat(req.body.dg_run_hours))
        ? parseFloat((amount / parseFloat(req.body.dg_run_hours)).toFixed(2))
        : null,
      voucher_ref: voucher_ref ? String(voucher_ref).trim() : '',
      status: req.body.status || 'Logged', // Directly logged expense
      created_by: user.full_name || user.username || 'Staff',
      created_at: new Date().toISOString(),
      proof_file,
      notes
    };

    db.data.maintenance_records.push(newRec);
    notifyMaintenanceAdminManager(user, branch, newRec.id, `🧾 New Expense Logged (${branch.toUpperCase()}): ${user.full_name || user.username || 'Staff'} added "${newRec.title}" (₹${Number(newRec.amount || 0).toLocaleString('en-IN')})`);
    db.saveData();

    res.status(201).json({ success: true, record: newRec });
  } catch (err) {
    console.error('Error creating maintenance record:', err);
    res.status(500).json({ error: err.message });
  }
});

// ─── GET /api/maintenance/tally-rates ───────────────────────────────────────
router.get('/tally-rates', auth, (req, res) => {
  try {
    initMaintenanceDB();
    res.json({ success: true, rates: db.data.maintenance_rates });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── POST /api/maintenance/tally-rates ──────────────────────────────────────
router.post('/tally-rates', auth, (req, res) => {
  try {
    initMaintenanceDB();
    const updatedRates = req.body.rates;
    if (updatedRates && typeof updatedRates === 'object') {
      db.data.maintenance_rates = { ...db.data.maintenance_rates, ...updatedRates };
      db.saveData();
      return res.json({ success: true, rates: db.data.maintenance_rates, message: 'Contracted rates updated.' });
    }
    res.status(400).json({ error: 'Invalid rates payload' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── POST /api/maintenance/tally-tap (Quick Tap Counter) ───────────────────
router.post('/tally-tap', auth, (req, res) => {
  try {
    initMaintenanceDB();
    const user = req.user || {};
    const branch = (req.body.branch || user.branch || 'maalur').toLowerCase();
    const item = req.body.item;
    const qty = parseInt(req.body.qty, 10) || 1;
    const date = req.body.date || new Date().toISOString().split('T')[0];
    const staffCategory = req.body.staff_category || null;

    const currentRates = db.data.maintenance_rates || {
      chai: { name: 'Chai / Tea', rate: 12, category: 'Daily Refreshments' },
      coffee: { name: 'Filter Coffee', rate: 15, category: 'Daily Refreshments' },
      water: { name: '20L Drinking Water Can', rate: 35, category: 'Drinking Water' },
      snacks: { name: 'Shift Biscuits / Snacks', rate: 25, category: 'Daily Refreshments' },
      ot_meal: { name: 'Overtime Shift Dinner', rate: 100, category: 'OT Food & Dinners' },
      namkeen: { name: 'Namkeen / Mixture', rate: 20, category: 'Daily Refreshments' },
      lunch: { name: 'Staff Lunch', rate: 80, category: 'Staff Meals' },
      ro_service: { name: 'RO Filter Service', rate: 500, category: 'Water & Maintenance' },
      helmet: { name: 'Safety Helmet', rate: 250, category: 'Safety Gears' },
      gloves: { name: 'Work Gloves (pair)', rate: 120, category: 'Safety Gears' },
      safety_shoes: { name: 'Safety Shoes (pair)', rate: 800, category: 'Safety Gears' },
      goggles: { name: 'Safety Goggles', rate: 180, category: 'Safety Gears' },
      first_aid_box: { name: 'First Aid Box Refill', rate: 450, category: 'First Aid & Medical' },
      medicines: { name: 'Medicines / Painkillers', rate: 200, category: 'First Aid & Medical' },
      burn_spray: { name: 'Burn Spray / Antiseptic', rate: 150, category: 'First Aid & Medical' }
    };

    const target = currentRates[item];
    if (!target) return res.status(400).json({ error: 'Invalid quick tap item' });

    const totalAmount = target.rate * qty;
    const dObj = new Date(date);
    const month = MONTH_NAMES[dObj.getMonth()] || 'October';
    const year = String(dObj.getFullYear());

    // Record as PENDING (accrued on vendor tab, NEVER auto-settled without manual payment verification!)
    const newRec = {
      id: db.data.autoInc.maintenance_records++,
      branch,
      date,
      month,
      year,
      subtab: 'staff_welfare',
      staff_category: staffCategory,
      item_key: item,
      category: target.category,
      title: `Daily Tally: ${target.name} (x${qty})`,
      payee: 'Pantry / Local Tea Vendor',
      amount: totalAmount,
      payment_mode: req.body.payment_mode || 'Cash',
      job_tag: 'Factory General Overhead',
      status: 'Logged',
      created_by: user.full_name || user.username || 'Pantry Tally',
      created_at: new Date().toISOString(),
      proof_file: null,
      notes: `Quick Tap count (${qty} x ₹${target.rate}). Unsettled tab - requires manual review/settlement by Accounts.`
    };

    db.data.maintenance_records.push(newRec);
    notifyMaintenanceAdminManager(user, branch, newRec.id, `🧾 New Expense Logged (${branch.toUpperCase()}): ${user.full_name || user.username || 'Staff'} added "${newRec.title}" (₹${Number(newRec.amount || 0).toLocaleString('en-IN')})`);
    db.saveData();

    res.json({ success: true, record: newRec, item: target.name, qty, totalAmount });
  } catch (err) {
    console.error('Error logging quick tap:', err);
    res.status(500).json({ error: err.message });
  }
});

// ─── PUT /api/maintenance/records/:id/status ───────────────────────────────
router.put('/records/:id/status', auth, (req, res) => {
  try {
    initMaintenanceDB();
    const id = parseInt(req.params.id, 10);
    const { status, remarks, payment_ref } = req.body;

    const record = db.data.maintenance_records.find(r => r.id === id);
    if (!record) return res.status(404).json({ error: 'Record not found' });

    record.status = status;
    if (remarks) record.admin_remarks = remarks;
    if (payment_ref) record.payment_ref = payment_ref;
    record.updated_at = new Date().toISOString();
    record.updated_by = req.user.full_name || req.user.username;

    db.saveData();
    res.json({ success: true, record });
  } catch (err) {
    console.error('Error updating status:', err);
    res.status(500).json({ error: err.message });
  }
});

// ─── DELETE /api/maintenance/records/:id ───────────────────────────────────
function isMaintenanceRecordEditable(record, user) {
  if (user && (user.role === 'admin' || user.hasAdminPower)) return true;
  if (record && record.is_unlocked === true) return true;
  const refTime = record && (record.created_at || record.date);
  if (!refTime) return false;
  const createdMs = new Date(refTime).getTime();
  if (isNaN(createdMs)) return false;
  return (Date.now() - createdMs) <= 24 * 60 * 60 * 1000;
}

function notifyMaintenanceAdminManager(user, branch, recordId, message) {
  if (!db.data.notifications) db.data.notifications = [];
  if (!db.data.autoInc) db.data.autoInc = {};
  if (!db.data.autoInc.notifications) db.data.autoInc.notifications = 1;
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const senderId = user ? (user.id || 0) : 0;
  const senderName = user ? (user.full_name || user.username || 'Staff') : 'Staff';

  ['admin', 'manager'].forEach(targetRole => {
    db.data.notifications.push({
      id: db.data.autoInc.notifications++,
      sender_id: senderId,
      sender_name: senderName,
      target_user_id: null,
      target_user_name: targetRole === 'admin' ? 'Admin' : 'Manager',
      role: targetRole,
      dept: 'maintenance',
      branch: (branch || 'maalur').toLowerCase(),
      type: 'maintenance',
      entry_type: 'record',
      entry_id: recordId,
      message,
      validity: '1week',
      expires_at: expiresAt,
      is_read: 0,
      created_at: now
    });
  });
}

// ─── PUT /api/maintenance/records/:id ──────────────────────────────────────
router.put('/records/:id', auth, upload.single('proof'), (req, res) => {
  try {
    initMaintenanceDB();
    const id = parseInt(req.params.id, 10);
    const rec = db.data.maintenance_records.find(r => r.id === id);
    if (!rec) return res.status(404).json({ error: 'Record not found' });

    if (!isMaintenanceRecordEditable(rec, req.user)) {
      return res.status(403).json({ error: 'Entry is locked (24-hour edit window has expired).' });
    }

    const user = req.user || {};
    const { date, subtab, staff_category, category, title, payee, amount, payment_mode, job_tag, voucher_ref, notes } = req.body;

    if (date) {
      rec.date = date;
      const dObj = new Date(date);
      if (!isNaN(dObj.getTime())) {
        rec.month = MONTH_NAMES[dObj.getMonth()] || rec.month;
        rec.year = String(dObj.getFullYear());
      }
    }
    if (subtab !== undefined) rec.subtab = subtab;
    if (staff_category !== undefined) rec.staff_category = staff_category || null;
    if (category !== undefined) rec.category = category;
    if (title !== undefined) rec.title = title;
    if (payee !== undefined) rec.payee = payee;
    if (amount !== undefined && !isNaN(parseFloat(amount))) rec.amount = parseFloat(amount);
    if (payment_mode !== undefined) rec.payment_mode = payment_mode;
    if (job_tag !== undefined) rec.job_tag = job_tag;
    if (voucher_ref !== undefined) rec.voucher_ref = String(voucher_ref).trim();
    if (notes !== undefined) rec.notes = notes;
    if (req.file) rec.proof_file = `/uploads/${req.file.filename}`;

    rec.updated_at = new Date().toISOString();
    rec.updated_by = user.full_name || user.username || 'Staff';

    const branch = rec.branch || 'maalur';
    notifyMaintenanceAdminManager(
      user,
      branch,
      rec.id,
      `✏️ Expense Updated (${branch.toUpperCase()}): ${rec.updated_by} updated "${rec.title}" (₹${Number(rec.amount || 0).toLocaleString('en-IN')})`
    );

    db.saveData();
    res.json({ success: true, record: rec });
  } catch (err) {
    console.error('Error updating record:', err);
    res.status(500).json({ error: err.message });
  }
});

// ─── DELETE /api/maintenance/records/:id ───────────────────────────────────
router.delete('/records/:id', auth, (req, res) => {
  try {
    initMaintenanceDB();
    const id = parseInt(req.params.id, 10);
    const idx = db.data.maintenance_records.findIndex(r => r.id === id);

    if (idx === -1) {
      return res.status(404).json({ error: 'Record not found' });
    }

    const deletedRec = db.data.maintenance_records[idx];
    db.data.maintenance_records.splice(idx, 1);

    const user = req.user || {};
    const branch = deletedRec.branch || 'maalur';
    notifyMaintenanceAdminManager(
      user,
      branch,
      deletedRec.id,
      `🗑️ Expense Deleted (${branch.toUpperCase()}): ${user.full_name || user.username || 'Staff'} deleted "${deletedRec.title}" (₹${Number(deletedRec.amount || 0).toLocaleString('en-IN')})`
    );

    db.saveData();
    res.json({ success: true, message: 'Record deleted' });
  } catch (err) {
    console.error('Error deleting record:', err);
    res.status(500).json({ error: err.message });
  }
});

// ─── GET /api/maintenance/machines ─────────────────────────────────────────
router.get('/machines', auth, (req, res) => {
  try {
    initMaintenanceDB();
    const branch = (req.query.branch || 'maalur').toLowerCase();
    const machines = (db.data.maintenance_machines || []).filter(m => !m.branch || m.branch === branch || m.branch === 'all');
    res.json({ success: true, machines });
  } catch (err) {
    console.error('Error fetching machines:', err);
    res.status(500).json({ error: err.message });
  }
});

// ─── POST /api/maintenance/machines ────────────────────────────────────────
router.post('/machines', auth, (req, res) => {
  try {
    initMaintenanceDB();
    const branch = (req.body.branch || req.user?.branch || 'maalur').toLowerCase();
    const tag = (req.body.tag || '').trim().toUpperCase();
    const name = (req.body.name || '').trim().toUpperCase();
    const make = (req.body.make || 'GENERIC / CUSTOM').trim().toUpperCase();
    const qty = parseInt(req.body.qty, 10) || 1;

    if (!tag) {
      return res.status(400).json({ error: 'Machine Tag / Asset ID is required.' });
    }
    if (!name) {
      return res.status(400).json({ error: 'Machine Name is required.' });
    }

    // Check if tag already exists for this branch
    const existing = (db.data.maintenance_machines || []).find(
      m => m.tag && m.tag.toUpperCase() === tag && (!m.branch || m.branch === branch || m.branch === 'all')
    );
    if (existing) {
      return res.status(409).json({ error: `A machine with tag "${tag}" already exists (${existing.name}).` });
    }

    const nextSlNo = (db.data.maintenance_machines || []).length + 1;
    const newMachine = {
      id: tag,
      sl_no: nextSlNo,
      tag: tag,
      name: name,
      make: make,
      qty: qty,
      branch: branch
    };

    if (!db.data.maintenance_machines) {
      db.data.maintenance_machines = [];
    }
    db.data.maintenance_machines.push(newMachine);
    db.saveData();

    res.json({ success: true, machine: newMachine });
  } catch (err) {
    console.error('Error adding machine:', err);
    res.status(500).json({ error: err.message });
  }
});

// ─── GET /api/maintenance/drawer ───────────────────────────────────────────
router.get('/drawer', auth, (req, res) => {
  try {
    initMaintenanceDB();
    const branch = (req.query.branch || 'maalur').toLowerCase();

    // Standard initial cash float: Maalur = ₹15,000, Haryana = ₹15,000
    const floatAmount = 0;

    // Calculate total cash spent in records for this branch
    const cashRecords = db.data.maintenance_records.filter(
      r => r.branch === branch && (r.payment_mode === 'Cash' || r.status === 'Settled' && r.payment_mode === 'Cash')
    );
    const totalCashOut = cashRecords.reduce((sum, r) => sum + (r.amount || 0), 0);

    // Latest reconciliation log
    const branchLogs = db.data.maintenance_drawer_logs.filter(l => l.branch === branch);
    const lastReconcile = branchLogs.length > 0 ? branchLogs[branchLogs.length - 1] : null;

    const expectedCashInBox = Math.max(0, floatAmount - (totalCashOut % floatAmount));

    res.json({
      success: true,
      branch,
      opening_float: floatAmount,
      total_cash_out: totalCashOut,
      expected_balance: expectedCashInBox,
      last_reconcile: lastReconcile,
      recent_logs: branchLogs.slice(-5).reverse()
    });
  } catch (err) {
    console.error('Error fetching drawer data:', err);
    res.status(500).json({ error: err.message });
  }
});

// ─── POST /api/maintenance/drawer/reconcile ────────────────────────────────
router.post('/drawer/reconcile', auth, (req, res) => {
  try {
    initMaintenanceDB();
    const user = req.user || {};
    const branch = (req.body.branch || user.branch || 'maalur').toLowerCase();
    const denominations = req.body.denominations || {};
    const notes = req.body.notes || '';

    // Calculate total physical cash
    let totalCounted = 0;
    const multipliers = { '500': 500, '200': 200, '100': 100, '50': 50, '20': 20, '10': 10 };
    for (const [denom, mult] of Object.entries(multipliers)) {
      totalCounted += (parseInt(denominations[denom], 10) || 0) * mult;
    }
    totalCounted += parseFloat(denominations.coins) || 0;

    const opening_float = parseFloat(req.body.opening_float) || 0;
    const cash_in = parseFloat(req.body.cash_in) || 0;
    const cash_out = parseFloat(req.body.cash_out) || 0;
    const expected = (opening_float + cash_in) - cash_out;
    const difference = 0;

    const newLog = {
      id: db.data.autoInc.maintenance_drawer_logs++,
      branch,
      date: new Date().toISOString().split('T')[0],
      timestamp: new Date().toISOString(),
      opening_float,
      cash_in,
      cash_out,
      expected_balance: expected,
      counted_balance: totalCounted,
      difference,
      denominations,
      cashier: user.full_name || user.username || 'Cashier',
      notes
    };

    db.data.maintenance_drawer_logs.push(newLog);
    db.saveData();

    res.json({ success: true, log: newLog, isBalanced: difference === 0 });
  } catch (err) {
    console.error('Error reconciling drawer:', err);
    res.status(500).json({ error: err.message });
  }
});

// ─── GET /api/maintenance/stats ────────────────────────────────────────────
router.get('/stats', auth, (req, res) => {
  try {
    initMaintenanceDB();
    const branch = (req.query.branch || 'maalur').toLowerCase();
    const month = req.query.month;
    const year = req.query.year;

    let records = db.data.maintenance_records.filter(r => r.branch === branch);
    if (month && month !== 'all') records = records.filter(r => r.month.toLowerCase() === month.toLowerCase());
    if (year && year !== 'all') records = records.filter(r => String(r.year) === String(year));

    const totalOverheads = records.reduce((sum, r) => sum + (r.amount || 0), 0);

    const bySubtab = {
      staff_welfare: 0,
      machine_upkeep: 0,
      petty_vouchers: 0,
      facility_utilities: 0,
      logistics_site: 0
    };

    records.forEach(r => {
      if (bySubtab[r.subtab] !== undefined) {
        bySubtab[r.subtab] += (r.amount || 0);
      }
    });

    res.json({
      success: true,
      branch,
      total_overheads: totalOverheads,
      by_subtab: bySubtab,
      staff_welfare: bySubtab.staff_welfare,
      machines_count: (db.data.maintenance_machines || []).filter(m => !m.branch || m.branch === branch || m.branch === 'all').length
    });
  } catch (err) {
    console.error('Error generating maintenance stats:', err);
    res.status(500).json({ error: err.message });
  }
});

// ─── GET /api/maintenance/summary (Dedicated Accounts Summary) ─────────────
router.get('/summary', auth, (req, res) => {
  try {
    initMaintenanceDB();
    const branch = (req.query.branch || 'maalur').toLowerCase();
    const month = req.query.month;
    const year = req.query.year;

    let records = db.data.maintenance_records.filter(r => r.branch === branch);
    if (month && month !== 'all') records = records.filter(r => r.month.toLowerCase() === month.toLowerCase());
    if (year && year !== 'all') records = records.filter(r => String(r.year) === String(year));

    // Sort descending by date & ID
    records.sort((a, b) => new Date(b.date) - new Date(a.date) || b.id - a.id);

    const totalOverheads = records.reduce((sum, r) => sum + (parseFloat(r.amount) || 0), 0);
    let totalCashSpent = 0;
    let totalBankSpent = 0;

    records.forEach(r => {
      const mode = (r.payment_mode || '').toLowerCase();
      const amt = parseFloat(r.amount) || 0;
      if (mode.includes('cash')) {
        totalCashSpent += amt;
      } else {
        totalBankSpent += amt;
      }
    });

    const subtabConfigs = [
      {
        key: 'staff_welfare',
        name: 'Staff & Workers Welfare',
        icon: '🍵',
        description: 'Pantry tea, coffee, snacks, OT dinners, lunches, drinking water cans, safety PPE & rents'
      },
      {
        key: 'machine_upkeep',
        name: 'Machine & Tooling Upkeep',
        icon: '⚙️',
        description: 'Plasma nozzles, consumables, shearing blade sharpening, hydraulic oils, greasing & repairs'
      },
      {
        key: 'petty_vouchers',
        name: 'Petty Vouchers & Reimbursements',
        icon: '🧾',
        description: 'Local auto conveyance, emergency hardware, site incidentals & courier / printing'
      },
      {
        key: 'facility_utilities',
        name: 'Facility, Utilities & Power',
        icon: '🏢',
        description: 'BESCOM factory electricity, DG generator backup diesel fuel, lease rent & broadband'
      },
      {
        key: 'logistics_site',
        name: 'Logistics & Site Running Costs',
        icon: '🚚',
        description: 'Urgent Porter deliveries, truck maintenance, FASTags & site installation team transit'
      },
      {
        key: 'petty_cash_drawer',
        name: 'Petty Cash Drawer & Disbursals',
        icon: '💰',
        description: 'Branch cash float management, physical cash drawer balancing & routine small cash payouts'
      }
    ];

    // Compute drawer balance for this branch
    const floatAmount = 15000;
    const allCashRecords = db.data.maintenance_records.filter(r => r.branch === branch && (r.payment_mode || '').toLowerCase().includes('cash'));
    const totalHistoricalCashOut = allCashRecords.reduce((sum, r) => sum + (parseFloat(r.amount) || 0), 0);
    const expectedDrawerBalance = Math.max(0, floatAmount - (totalHistoricalCashOut % floatAmount));
    const branchLogs = db.data.maintenance_drawer_logs.filter(l => l.branch === branch);
    const lastReconcile = branchLogs.length > 0 ? branchLogs[branchLogs.length - 1] : null;

    const subtabsSummary = subtabConfigs.map(cfg => {
      if (cfg.key === 'petty_cash_drawer') {
        const drawerCashSpent = totalCashSpent;
        const pct = totalOverheads > 0 ? ((drawerCashSpent / totalOverheads) * 100).toFixed(1) : '0.0';
        return {
          key: cfg.key,
          name: cfg.name,
          icon: cfg.icon,
          description: cfg.description,
          count: branchLogs.length || 1,
          categories: ['Opening Float: ₹15,000', 'Expected Balance: ₹' + expectedDrawerBalance.toLocaleString('en-IN')],
          cash_amount: drawerCashSpent,
          bank_amount: 0,
          total_amount: drawerCashSpent,
          share_pct: pct
        };
      }

      const matching = records.filter(r => r.subtab === cfg.key);
      let cashAmt = 0;
      let bankAmt = 0;
      const catSet = new Set();

      matching.forEach(r => {
        const amt = parseFloat(r.amount) || 0;
        const mode = (r.payment_mode || '').toLowerCase();
        if (mode.includes('cash')) {
          cashAmt += amt;
        } else {
          bankAmt += amt;
        }
        if (r.category) catSet.add(r.category);
      });

      const totalAmt = cashAmt + bankAmt;
      const pct = totalOverheads > 0 ? ((totalAmt / totalOverheads) * 100).toFixed(1) : '0.0';

      return {
        key: cfg.key,
        name: cfg.name,
        icon: cfg.icon,
        description: cfg.description,
        count: matching.length,
        categories: Array.from(catSet).slice(0, 4),
        cash_amount: cashAmt,
        bank_amount: bankAmt,
        total_amount: totalAmt,
        share_pct: pct
      };
    });

    res.json({
      success: true,
      branch,
      month: month || 'all',
      year: year || 'all',
      kpis: {
        total_spent: totalOverheads,
        cash_spent: totalCashSpent,
        bank_spent: totalBankSpent,
        total_vouchers: records.length
      },
      subtabs_summary: subtabsSummary,
      drawer_status: {
        opening_float: floatAmount,
        expected_balance: expectedDrawerBalance,
        last_reconcile: lastReconcile ? {
          date: lastReconcile.date,
          cashier: lastReconcile.cashier,
          difference: lastReconcile.difference
        } : null
      },
      records: records
    });
  } catch (err) {
    console.error('Error generating maintenance summary:', err);
    res.status(500).json({ error: err.message });
  }
});

// ─── GET /api/maintenance/export-summary ───────────────────────────────────
router.get('/export-summary', auth, (req, res) => {
  try {
    initMaintenanceDB();
    const branch = (req.query.branch || 'maalur').toLowerCase();
    const month = req.query.month;
    const year = req.query.year;

    let records = db.data.maintenance_records.filter(r => r.branch === branch);
    if (month && month !== 'all') records = records.filter(r => (r.month || '').toLowerCase() === month.toLowerCase());
    if (year && year !== 'all') records = records.filter(r => String(r.year) === String(year));

    records.sort((a, b) => new Date(b.date) - new Date(a.date) || b.id - a.id);

    const staffRecs = records.filter(r => r.subtab === 'staff_welfare');
    const pettyRecs = records.filter(r => r.subtab === 'petty_vouchers');
    const facilityRecs = records.filter(r => r.subtab === 'facility_utilities');
    const logisticsRecs = records.filter(r => r.subtab === 'logistics_site');

    const sumAmt = arr => arr.reduce((s, r) => s + (parseFloat(r.amount) || 0), 0);
    const staffSpent = sumAmt(staffRecs);
    const pettySpent = sumAmt(pettyRecs);
    const facilitySpent = sumAmt(facilityRecs);
    const logisticsSpent = sumAmt(logisticsRecs);
    const totalSpent = staffSpent + pettySpent + facilitySpent + logisticsSpent;

    const branchLogs = (db.data.maintenance_drawer_logs || []).filter(l => l.branch === branch);
    const lastReconcile = branchLogs.length > 0 ? branchLogs[branchLogs.length - 1] : null;
    const closingAmt = lastReconcile ? (parseFloat(lastReconcile.counted_balance) || 0) : 0;
    const openingAmt = branchLogs.length > 1
      ? (parseFloat(branchLogs[0].counted_balance) || 0)
      : closingAmt;

    const pct = val => totalSpent > 0 ? Number(((val / totalSpent) * 100).toFixed(2)) : 0;
    const deptBreakdown = [
      ['Staff and Workers', Number(staffSpent.toFixed(2)), pct(staffSpent)],
      ['petty vouchers', Number(pettySpent.toFixed(2)), pct(pettySpent)],
      ['Facility, Utility and power', Number(facilitySpent.toFixed(2)), pct(facilitySpent)],
      ['Logistics', Number(logisticsSpent.toFixed(2)), pct(logisticsSpent)]
    ];
    const topDept = [...deptBreakdown].sort((a, b) => b[1] - a[1])[0];

    const wb = XLSX.utils.book_new();

    // Sheet 1: overview
    const overviewAoa = [
      ['opening amount', 'Closing amount', 'All together spent'],
      [Number(openingAmt.toFixed(2)), Number(closingAmt.toFixed(2)), Number(totalSpent.toFixed(2))],
      [],
      ['Department Spend Summary (Pie Chart Data)', 'Amount Spent (₹)', 'Share (%)'],
      ...deptBreakdown,
      ['Total', Number(totalSpent.toFixed(2)), totalSpent > 0 ? 100 : 0],
      [],
      ['Highest Spending Dept', topDept && topDept[1] > 0 ? `${topDept[0]} (₹${topDept[1].toLocaleString('en-IN')}, ${topDept[2]}%)` : 'No expenses recorded']
    ];
    const wsOverview = XLSX.utils.aoa_to_sheet(overviewAoa);
    wsOverview['!cols'] = [{ wch: 38 }, { wch: 20 }, { wch: 20 }];
    XLSX.utils.book_append_sheet(wb, wsOverview, 'overview');

    // Sheet 2: Staff and Workers
    const staffAoa = [
      ['Date', 'Expense / Item', 'Category', 'Payee / Vendor', 'Allocation', 'Mode', 'Amount (₹)', 'Proof', 'Voucher Ref'],
      ...staffRecs.map(r => [
        r.date || '',
        r.title || '',
        r.category || '',
        r.payee || '',
        r.job_tag || 'Factory General Overhead',
        r.payment_mode || '',
        Number(r.amount) || 0,
        r.proof_file ? 'Yes' : '—',
        r.voucher_ref || ''
      ])
    ];
    const wsStaff = XLSX.utils.aoa_to_sheet(staffAoa);
    wsStaff['!cols'] = [{ wch: 13 }, { wch: 28 }, { wch: 22 }, { wch: 22 }, { wch: 24 }, { wch: 15 }, { wch: 14 }, { wch: 10 }, { wch: 18 }];
    XLSX.utils.book_append_sheet(wb, wsStaff, 'Staff and Workers');

    // Sheet 3: petty vouchers
    const pettyAoa = [
      ['Date', 'Claim Purpose', 'Claimant / Staff', 'Linked Job', 'Mode', 'Claimed Amount', 'Receipt', 'Voucher Ref'],
      ...pettyRecs.map(r => [
        r.date || '',
        r.title || '',
        r.payee || '',
        r.job_tag || 'General Overhead',
        r.payment_mode || '',
        Number(r.amount) || 0,
        r.proof_file ? 'Yes' : '—',
        r.voucher_ref || ''
      ])
    ];
    const wsPetty = XLSX.utils.aoa_to_sheet(pettyAoa);
    wsPetty['!cols'] = [{ wch: 13 }, { wch: 28 }, { wch: 22 }, { wch: 22 }, { wch: 15 }, { wch: 16 }, { wch: 10 }, { wch: 18 }];
    XLSX.utils.book_append_sheet(wb, wsPetty, 'petty vouchers');

    // Sheet 4: Facility, Utility and power
    const facilityAoa = [
      ['Date', 'Utility / Facility Item', 'Utility Provider', 'Allocation', 'Mode', 'Bill Amount', 'Receipt', 'Voucher Ref'],
      ...facilityRecs.map(r => [
        r.date || '',
        r.title || '',
        r.payee || '',
        r.job_tag || 'Plant Infrastructure',
        r.payment_mode || '',
        Number(r.amount) || 0,
        r.proof_file ? 'Yes' : '—',
        r.voucher_ref || ''
      ])
    ];
    const wsFacility = XLSX.utils.aoa_to_sheet(facilityAoa);
    wsFacility['!cols'] = [{ wch: 13 }, { wch: 28 }, { wch: 22 }, { wch: 22 }, { wch: 15 }, { wch: 14 }, { wch: 10 }, { wch: 18 }];
    XLSX.utils.book_append_sheet(wb, wsFacility, 'Facility, Utility and power');

    // Sheet 5: Logistics
    const logisticsAoa = [
      ['Date', 'Delivery / Service', 'Transporter', 'Charged to Job', 'Mode', 'Freight Amount', 'Waybill', 'Voucher Ref'],
      ...logisticsRecs.map(r => [
        r.date || '',
        r.title || '',
        r.payee || '',
        r.job_tag || 'General Transit',
        r.payment_mode || '',
        Number(r.amount) || 0,
        r.proof_file ? 'Yes' : '—',
        r.voucher_ref || ''
      ])
    ];
    const wsLogistics = XLSX.utils.aoa_to_sheet(logisticsAoa);
    wsLogistics['!cols'] = [{ wch: 13 }, { wch: 28 }, { wch: 22 }, { wch: 22 }, { wch: 15 }, { wch: 16 }, { wch: 10 }, { wch: 18 }];
    XLSX.utils.book_append_sheet(wb, wsLogistics, 'Logistics');

    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    const fileLabel = `CamDuct_${branch}_Operations_Overheads_${month || 'All'}_${year || '2026'}.xlsx`;

    res.setHeader('Content-Disposition', `attachment; filename="${fileLabel}"`);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.send(buf);
  } catch (err) {
    console.error('Error exporting maintenance summary excel:', err);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
