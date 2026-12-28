const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');
const db = require('../db');
const auth = require('../middleware/auth');

// ─── Initial Database Seeding & Schema Setup ─────────────────────────────

const DEFAULT_TEMPLATES = {
  mechanical: {
    id: 'mechanical',
    title: '01. Mechanical Inspection',
    subcategories: {
      general: {
        id: 'general',
        title: 'A1. General Maintenance',
        checks: [
          { id: 'mech_gen_01', name: 'Cleaning', expected: 'Machine bed and surfaces clean & free of chips/debris', unit: '', required: true },
          { id: 'mech_gen_02', name: 'Screw Tightness', expected: 'All structural bolts and fasteners securely tightened', unit: '', required: true },
          { id: 'mech_gen_03', name: 'Stroke', expected: 'Smooth stroke motion across full stroke travel', unit: '', required: true },
          { id: 'mech_gen_04', name: 'Belt Condition', expected: 'Optimal belt tension, zero cracks, no excessive fraying', unit: '', required: true },
          { id: 'mech_gen_05', name: 'Greasing', expected: 'All grease nipples, slides and pivot points lubricated', unit: '', required: true },
          { id: 'mech_gen_06', name: 'Oil Level', expected: 'Oil reservoir between MIN and MAX marks', unit: '', required: true },
          { id: 'mech_gen_07', name: 'Lubrication', expected: 'Continuous lubrication film present on guides', unit: '', required: true },
          { id: 'mech_gen_08', name: 'Coolers', expected: 'Cooling fans functioning, fins free of blockage', unit: '', required: true },
          { id: 'mech_gen_09', name: 'Plasma Cutting', expected: 'Torch nozzle & electrode clear, shield intact', unit: '', required: false },
          { id: 'mech_gen_10', name: 'Welding', expected: 'Tip clear, grounding clamp secure, stable arc', unit: '', required: false },
          { id: 'mech_gen_11', name: 'Joint Status', expected: 'Joint linkages firm with zero mechanical backlash', unit: '', required: true },
          { id: 'mech_gen_12', name: 'Heater Status', expected: 'Heating elements uniform, thermostat functional', unit: '', required: false }
        ]
      },
      pneumatics: {
        id: 'pneumatics',
        title: 'A2. Pneumatic Maintenance',
        checks: [
          { id: 'mech_pneu_01', name: 'Air Pressure', expected: '5.5 - 6.5 bar operating line pressure', unit: 'bar', required: true },
          { id: 'mech_pneu_02', name: 'Filter Cleaning', expected: 'Filter bowl clean, water separator drained', unit: '', required: true },
          { id: 'mech_pneu_03', name: 'Oil Refilling', expected: 'Pneumatic oiler reservoir filled to 50-80%', unit: '', required: true },
          { id: 'mech_pneu_04', name: 'Valves', expected: 'Solenoid and manual valves responsive, zero air leaks', unit: '', required: true }
        ]
      },
      hydraulics: {
        id: 'hydraulics',
        title: 'A3. Hydraulics',
        checks: [
          { id: 'mech_hyd_01', name: 'Pump Health Status', expected: 'Normal hum, smooth displacement, no cavitation', unit: '', required: true },
          { id: 'mech_hyd_02', name: 'Motor Temperature', expected: '< 65°C under normal load', unit: '°C', required: true },
          { id: 'mech_hyd_03', name: 'Oil Status', expected: 'Clear amber hydraulic oil, no sludge or foaming', unit: '', required: true },
          { id: 'mech_hyd_04', name: 'Oil Temperature', expected: '40°C - 55°C operating range', unit: '°C', required: true },
          { id: 'mech_hyd_05', name: 'Leakage', expected: 'Zero hydraulic fluid leakage around hoses, rams & seals', unit: '', required: true }
        ]
      }
    }
  },
  electrical: {
    id: 'electrical',
    title: '02. Electrical Inspection',
    checks: [
      { id: 'elec_01', name: 'Motor Temperature', expected: '< 60°C on motor body casing', unit: '°C', required: true },
      { id: 'elec_02', name: 'Relay Health Status', expected: 'Contacts clean, no buzzing or chattering', unit: '', required: true },
      { id: 'elec_03', name: 'Transformer Health Status', expected: 'Uniform hum, secondary voltages balanced, no heat spike', unit: '', required: true },
      { id: 'elec_04', name: 'Contactor Status', expected: 'Clean contact faces, snappy engagement and release', unit: '', required: true },
      { id: 'elec_05', name: 'Switch Status', expected: 'Rotary/toggle switches positive click, E-stop test pass', unit: '', required: true },
      { id: 'elec_06', name: 'Sensor Health', expected: 'Proximity/limit switches clean, indicator LED glows ok', unit: '', required: true },
      { id: 'elec_07', name: 'Machine Input Voltage', expected: '415 V ± 5% 3-phase AC', unit: 'V', required: true },
      { id: 'elec_08', name: 'Current Status', expected: 'Current draw balanced and within rated motor FLA', unit: 'A', required: true },
      { id: 'elec_09', name: 'Energy Consumption Status', expected: 'Normal continuous operating kWh, power factor > 0.90', unit: 'kWh', required: true },
      { id: 'elec_10', name: 'Cable Status', expected: 'Insulation intact, cable drag-chains and glands secured', unit: '', required: true }
    ]
  },
  electronics: {
    id: 'electronics',
    title: '03. Electronics Inspection',
    checks: [
      { id: 'elx_01', name: 'Servo Motor Status', expected: 'Smooth motion, holding torque steady, zero abnormal vibration', unit: '', required: true },
      { id: 'elx_02', name: 'VFD Status', expected: 'Display healthy, zero trip error codes, internal fan active', unit: '', required: true },
      { id: 'elx_03', name: 'Display Status', expected: 'HMI screen bright, touch calibrated, buttons functional', unit: '', required: true },
      { id: 'elx_04', name: 'Sensors', expected: 'Digital/analog signal noise-free, accurate threshold', unit: '', required: true },
      { id: 'elx_05', name: 'Encoder Status', expected: 'Pulse count accurate, coupling clamp tight, no position drift', unit: '', required: true }
    ]
  }
};

const DEFAULT_SPARE_PARTS = [
  { id: 'SP-01', code: 'PNEU-CYL-KIT', name: 'Pneumatic Cylinder Seal Kit 63mm', category: 'Pneumatics', unit: 'SET', unit_cost: 1450, stock_qty: 8 },
  { id: 'SP-02', code: 'HYD-OIL-68', name: 'Hydraulic Oil ISO VG 68 (20L Pail)', category: 'Hydraulics', unit: 'CAN', unit_cost: 3800, stock_qty: 6 },
  { id: 'SP-03', code: 'ELEC-CONT-32', name: '3-Phase AC Contactor 32A 415V', category: 'Electrical', unit: 'NOS', unit_cost: 2150, stock_qty: 12 },
  { id: 'SP-04', code: 'ELEC-REL-24V', name: 'Industrial Relay 24V DC 8-Pin w/ Base', category: 'Electrical', unit: 'NOS', unit_cost: 480, stock_qty: 24 },
  { id: 'SP-05', code: 'SENS-PROX-18', name: 'Inductive Proximity Sensor M18 PNP NO', category: 'Electronics', unit: 'NOS', unit_cost: 1250, stock_qty: 15 },
  { id: 'SP-06', code: 'BELT-HTD-8M', name: 'Timing Drive Belt HTD-8M 1200mm', category: 'Mechanical', unit: 'NOS', unit_cost: 890, stock_qty: 10 },
  { id: 'SP-07', code: 'PLAS-NOZZ-10', name: 'Plasma Cutting Nozzle & Electrode Pack', category: 'Mechanical', unit: 'SET', unit_cost: 1650, stock_qty: 18 },
  { id: 'SP-08', code: 'BEAR-6205-2Z', name: 'Deep Groove Ball Bearing 6205-2RS', category: 'Mechanical', unit: 'NOS', unit_cost: 320, stock_qty: 25 },
  { id: 'SP-09', code: 'VFD-FAN-24V', name: 'VFD Cooling Fan 24V DC 80x80mm', category: 'Electronics', unit: 'NOS', unit_cost: 950, stock_qty: 7 },
  { id: 'SP-10', code: 'PNEU-REG-FR', name: 'FESTO Filter Regulator 1/2" Air Prep', category: 'Pneumatics', unit: 'NOS', unit_cost: 3400, stock_qty: 4 }
];

function initMachineMaintenanceDB() {
  if (!db.data.autoInc) db.data.autoInc = {};
  if (!db.data.autoInc.machine_inspections) db.data.autoInc.machine_inspections = 1;
  if (!db.data.autoInc.machine_schedules) db.data.autoInc.machine_schedules = 1;
  if (!db.data.autoInc.machine_work_orders) db.data.autoInc.machine_work_orders = 1;
  if (!db.data.autoInc.machine_registry) db.data.autoInc.machine_registry = 1;

  if (!db.data.maintenance_templates) {
    db.data.maintenance_templates = JSON.parse(JSON.stringify(DEFAULT_TEMPLATES));
  }

  if (!db.data.machine_custom_checklists) {
    db.data.machine_custom_checklists = {};
  }

  if (!db.data.maintenance_spare_parts_catalog) {
    db.data.maintenance_spare_parts_catalog = JSON.parse(JSON.stringify(DEFAULT_SPARE_PARTS));
  }

  if (!db.data.maintenance_inspections) {
    db.data.maintenance_inspections = [];
  }

  if (!db.data.maintenance_schedules) {
    db.data.maintenance_schedules = [];
  }

  if (!db.data.maintenance_work_orders) {
    db.data.maintenance_work_orders = [];
  }

  if (!db.data.maintenance_consumables) {
    db.data.maintenance_consumables = [];
  }
  if (!db.data.autoInc.maintenance_consumables) {
    db.data.autoInc.maintenance_consumables = 1;
  }

  // Initialize machine register from camduct_machines.json
  if (!db.data.machine_registry || db.data.machine_registry.length < 65) {
    try {
      const machinesPath = path.join(__dirname, '../data/camduct_machines.json');
      if (fs.existsSync(machinesPath)) {
        const rawMachines = JSON.parse(fs.readFileSync(machinesPath, 'utf8'));
        const existingTags = new Set((db.data.machine_registry || []).map(m => m.tag_number || m.id));

        if (!db.data.machine_registry) db.data.machine_registry = [];

        rawMachines.forEach((m, idx) => {
          const tag = m.tag || m.id;
          if (!existingTags.has(tag)) {
            const isNotInUse = (m.name && m.name.toLowerCase().includes('not in use'));
            const branch = (m.branch || 'maalur').toLowerCase();

            // Location assignment based on machine type
            let location = 'Shop Floor - Bay 1';
            if (m.name.includes('PLASMA') || m.name.includes('CUTTING')) location = 'CNC Cutting Bay';
            else if (m.name.includes('STARTER') || m.name.includes('LINE')) location = 'Main Duct Line 1';
            else if (m.name.includes('BENDING') || m.name.includes('BRAKE')) location = 'Forming & Bending Bay';
            else if (m.name.includes('LOCK') || m.name.includes('PITTSBURGH') || m.name.includes('TDF')) location = 'Seaming & Flanging Bay';
            else if (m.name.includes('PRINTER') || m.name.includes('PLOTTER')) location = 'Planning & Drafting Office';
            else if (m.name.includes('TRUCK') || m.name.includes('LIFTER')) location = 'Material Handling & Logistics';

            db.data.machine_registry.push({
              id: tag,
              sl_no: m.sl_no || (idx + 1),
              tag_number: tag,
              name: m.name,
              make: m.make || 'CAMDUCT',
              qty: m.qty || 1,
              department: 'Production',
              location: location,
              installation_date: '2021-06-15',
              serial_number: `CD-${tag}-9941`,
              responsible_person: 'Maintenance Team',
              status: isNotInUse ? 'Not in Use' : 'Operational',
              branch: branch,
              maintenance_spent: 0,
              last_maintenance: null,
              next_maintenance: isNotInUse ? null : '2026-11-15',
              notes: isNotInUse ? 'Marked Not in Use in master list (preserved for historical records)' : 'In active production service',
              created_at: new Date().toISOString()
            });
          }
        });
        db.saveData();
      }
    } catch (e) {
      console.error('Error initializing machine registry:', e);
    }
  }

  // Seed initial scheduled plans if empty
  if (db.data.maintenance_schedules.length === 0 && db.data.machine_registry && db.data.machine_registry.length > 0) {
    const activeMachines = db.data.machine_registry.filter(m => m.status === 'Operational');
    const today = new Date().toISOString().split('T')[0];

    // Seed 4 realistic schedules
    if (activeMachines.length > 0) {
      db.data.maintenance_schedules.push({
        id: db.data.autoInc.machine_schedules++,
        schedule_code: 'SCH-2026-001',
        branch: activeMachines[0].branch || 'maalur',
        machine_id: activeMachines[0].id,
        machine_tag: activeMachines[0].tag_number,
        machine_name: activeMachines[0].name,
        category: 'All',
        frequency: 'Monthly',
        scheduled_date: today,
        assigned_to: 'Naveen Kumar (Lead Tech)',
        status: 'Scheduled',
        last_completed_at: null,
        notes: 'Monthly comprehensive multi-point inspection',
        created_at: new Date().toISOString()
      });
    }
    if (activeMachines.length > 1) {
      db.data.maintenance_schedules.push({
        id: db.data.autoInc.machine_schedules++,
        schedule_code: 'SCH-2026-002',
        branch: activeMachines[1].branch || 'maalur',
        machine_id: activeMachines[1].id,
        machine_tag: activeMachines[1].tag_number,
        machine_name: activeMachines[1].name,
        category: 'Mechanical',
        frequency: 'Weekly',
        scheduled_date: '2026-11-08',
        assigned_to: 'S. Manjunath',
        status: 'Scheduled',
        last_completed_at: null,
        notes: 'Weekly roller bearings greasing & drive tension check',
        created_at: new Date().toISOString()
      });
    }
    if (activeMachines.length > 2) {
      db.data.maintenance_schedules.push({
        id: db.data.autoInc.machine_schedules++,
        schedule_code: 'SCH-2026-003',
        branch: activeMachines[2].branch || 'maalur',
        machine_id: activeMachines[2].id,
        machine_tag: activeMachines[2].tag_number,
        machine_name: activeMachines[2].name,
        category: 'Electronics',
        frequency: 'Monthly',
        scheduled_date: '2026-11-12',
        assigned_to: 'Praveen R.',
        status: 'Scheduled',
        last_completed_at: null,
        notes: 'CNC Controller, servo drive pulse calibration & air filter swap',
        created_at: new Date().toISOString()
      });
    }
    db.saveData();
  }
}

initMachineMaintenanceDB();

// ─── Helper Notifications ────────────────────────────────────────────────
function createMaintenanceAlert(branch, type, message, meta = {}, actorUser = null) {
  try {
    if (!db.data.notifications) db.data.notifications = [];
    if (!db.data.autoInc) db.data.autoInc = {};
    if (!db.data.autoInc.notifications) db.data.autoInc.notifications = 1;

    const cleanBranch = (branch || 'maalur').toLowerCase();
    const maintUser = actorUser || (db.data.users || []).find(u =>
      ['maintainance', 'maintenance'].includes((u.role || '').toLowerCase()) &&
      (u.branch || '').toLowerCase() === cleanBranch
    );
    const senderId = maintUser && maintUser.id ? maintUser.id : 0;
    const senderName = maintUser ? (maintUser.full_name || maintUser.username || 'Maintainance Dept') : 'Maintainance Dept';
    const nowIso = new Date().toISOString();

    // Notify Manager of that branch
    db.data.notifications.push({
      id: db.data.autoInc.notifications++,
      sender_id: senderId,
      sender_name: senderName,
      target_user_id: null,
      target_user_name: 'Manager',
      role: 'manager',
      dept: 'maintainance',
      branch: cleanBranch,
      type: 'maintainance',
      message: message,
      is_read: 0,
      created_at: nowIso,
      meta: meta
    });

    // Notify Admin
    db.data.notifications.push({
      id: db.data.autoInc.notifications++,
      sender_id: senderId,
      sender_name: senderName,
      target_user_id: null,
      target_user_name: 'Admin',
      role: 'admin',
      dept: 'maintainance',
      branch: cleanBranch,
      type: 'maintainance',
      message: `[${cleanBranch.toUpperCase()}] ${message}`,
      is_read: 0,
      created_at: nowIso,
      meta: meta
    });
    db.saveData();
  } catch (e) {
    console.error('Failed to create maintenance alert:', e);
  }
}

// ─── 1. MACHINE REGISTER ENDPOINTS ────────────────────────────────────────

// GET /api/machine-maintenance/machines
router.get('/machines', auth, (req, res) => {
  try {
    initMachineMaintenanceDB();
    const { branch, status, make, search } = req.query;
    let list = db.data.machine_registry || [];

    // Branch scoping: Admin sees requested branch or all; Manager/Maintainance see their branch
    const userRole = req.user.role;
    const userBranch = (req.user.branch || 'maalur').toLowerCase();

    if (userRole === 'admin') {
      if (branch && branch !== 'all') {
        const filtered = list.filter(m => (m.branch || 'maalur').toLowerCase() === branch.toLowerCase());
        if (filtered.length > 0) list = filtered;
      }
    } else {
      const filtered = list.filter(m => (m.branch || 'maalur').toLowerCase() === userBranch);
      if (filtered.length > 0) list = filtered;
    }

    if (status && status !== 'all') {
      list = list.filter(m => m.status.toLowerCase() === status.toLowerCase());
    }

    if (make && make !== 'all') {
      list = list.filter(m => (m.make || '').toLowerCase() === make.toLowerCase());
    }

    if (search && search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter(m =>
        (m.tag_number || '').toLowerCase().includes(q) ||
        (m.name || '').toLowerCase().includes(q) ||
        (m.make || '').toLowerCase().includes(q) ||
        (m.location || '').toLowerCase().includes(q)
      );
    }

    // Sort by sl_no
    list.sort((a, b) => (a.sl_no || 0) - (b.sl_no || 0));

    res.json({
      success: true,
      total: list.length,
      machines: list
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Helper: filter records by real-time month and year
function matchesMonthYear(dateStr, month, year) {
  if (!dateStr) return true;
  if ((!month || month === 'all') && (!year || year === 'all')) return true;
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return true;
  if (month && month !== 'all') {
    const mName = d.toLocaleString('en-US', { month: 'long' });
    if (mName.toLowerCase() !== month.toLowerCase()) return false;
  }
  if (year && year !== 'all') {
    const yStr = String(d.getFullYear());
    if (yStr !== String(year)) return false;
  }
  return true;
}

// Helper to enforce Maintenance Department data-entry role
function requireMaintenanceEntry(req, res, next) {
  const role = req.user && req.user.role;
  if (role === 'maintainance' || role === 'maintenance') {
    return next();
  }
  return res.status(403).json({
    error: 'View-only mode: Admin and Manager cannot perform operational data entry. Entries must be done by Maintenance Department.'
  });
}

// POST /api/machine-maintenance/machines (Add new machine)
router.post('/machines', auth, requireMaintenanceEntry, (req, res) => {
  try {
    initMachineMaintenanceDB();
    const {
      tag_number,
      name,
      make,
      qty,
      department,
      location,
      installation_date,
      serial_number,
      responsible_person,
      status,
      branch,
      notes
    } = req.body;

    if (!tag_number || !tag_number.trim()) {
      return res.status(400).json({ error: 'Tag Number is mandatory (e.g. SLM-03, VPCM-02)' });
    }
    if (!name || !name.trim()) {
      return res.status(400).json({ error: 'Machine Name is mandatory' });
    }

    const cleanTag = tag_number.trim().toUpperCase();
    const exists = db.data.machine_registry.some(m => (m.tag_number || '').toUpperCase() === cleanTag);
    if (exists) {
      return res.status(400).json({ error: `Machine Tag Number "${cleanTag}" already exists in the register!` });
    }

    const targetBranch = req.user.role === 'admin'
      ? (branch || 'maalur').toLowerCase()
      : (req.user.branch || 'maalur').toLowerCase();

    const maxSl = db.data.machine_registry.reduce((max, m) => Math.max(max, m.sl_no || 0), 0);

    const newMachine = {
      id: cleanTag,
      sl_no: maxSl + 1,
      tag_number: cleanTag,
      name: name.trim(),
      make: (make || 'CAMDUCT').trim(),
      qty: parseInt(qty) || 1,
      department: department || 'Production',
      location: location || 'Shop Floor - Bay 1',
      installation_date: installation_date || new Date().toISOString().split('T')[0],
      serial_number: serial_number || `CD-${cleanTag}-${Date.now().toString().slice(-4)}`,
      responsible_person: responsible_person || req.user.full_name || 'Maintenance Team',
      status: status || 'Operational',
      branch: targetBranch,
      maintenance_spent: 0,
      last_maintenance: null,
      next_maintenance: status === 'Not in Use' ? null : new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0],
      notes: notes || '',
      created_at: new Date().toISOString()
    };

    db.data.machine_registry.push(newMachine);
    db.saveData();

    createMaintenanceAlert(
      targetBranch,
      'machine_registered',
      `New machine registered: ${newMachine.tag_number} - ${newMachine.name}`,
      { machine_tag: newMachine.tag_number }
    );

    res.json({ success: true, message: 'Machine registered successfully', machine: newMachine });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/machine-maintenance/machines/:id (Edit machine details)
router.put('/machines/:id', auth, requireMaintenanceEntry, (req, res) => {
  try {
    initMachineMaintenanceDB();
    const id = req.params.id;
    const machine = db.data.machine_registry.find(m => m.id === id || m.tag_number === id);

    if (!machine) {
      return res.status(404).json({ error: 'Machine not found' });
    }

    const {
      name,
      make,
      qty,
      department,
      location,
      installation_date,
      serial_number,
      responsible_person,
      status,
      notes,
      next_maintenance
    } = req.body;

    if (name) machine.name = name.trim();
    if (make) machine.make = make.trim();
    if (qty !== undefined) machine.qty = parseInt(qty) || 1;
    if (department) machine.department = department;
    if (location) machine.location = location;
    if (installation_date) machine.installation_date = installation_date;
    if (serial_number) machine.serial_number = serial_number;
    if (responsible_person) machine.responsible_person = responsible_person;
    if (status) machine.status = status;
    if (notes !== undefined) machine.notes = notes;
    if (next_maintenance !== undefined) machine.next_maintenance = next_maintenance;

    machine.updated_at = new Date().toISOString();
    machine.updated_by = req.user.full_name;

    db.saveData();

    res.json({ success: true, message: 'Machine details updated successfully', machine });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── 2. CHECKLIST TEMPLATES & MACHINE CONFIGURATION ───────────────────────

// GET /api/machine-maintenance/templates
router.get('/templates', auth, (req, res) => {
  try {
    initMachineMaintenanceDB();
    res.json({
      success: true,
      templates: db.data.maintenance_templates
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/machine-maintenance/templates/check (Add inspection point)
router.post('/templates/check', auth, (req, res) => {
  try {
    initMachineMaintenanceDB();
    const allowed = ['maintainance', 'maintenance', 'admin'];
    if (!allowed.includes(req.user.role)) {
      return res.status(403).json({ error: 'Unauthorized to modify master checklist templates' });
    }

    const { category, subcategory, name, expected, unit, required } = req.body;

    if (!category || !name || !name.trim()) {
      return res.status(400).json({ error: 'Category and Inspection Point Name are required' });
    }

    const checkId = `custom_${Date.now()}`;
    const newCheck = {
      id: checkId,
      name: name.trim(),
      expected: expected ? expected.trim() : 'Normal condition',
      unit: unit ? unit.trim() : '',
      required: !!required,
      is_custom: true,
      created_by: req.user.full_name || req.user.username || 'Maintenance Eng',
      created_at: new Date().toISOString()
    };

    const templates = db.data.maintenance_templates;
    if (!templates.mechanical) templates.mechanical = { id: 'mechanical', title: '01. Mechanical Inspection', subcategories: {} };
    if (!templates.mechanical.subcategories) templates.mechanical.subcategories = {};

    if (category === 'mechanical') {
      const sub = subcategory || 'general';
      if (!templates.mechanical.subcategories[sub]) {
        templates.mechanical.subcategories[sub] = { id: sub, title: sub, checks: [] };
      }
      if (!Array.isArray(templates.mechanical.subcategories[sub].checks)) {
        templates.mechanical.subcategories[sub].checks = [];
      }
      templates.mechanical.subcategories[sub].checks.push(newCheck);
    } else if (category === 'electrical') {
      if (!templates.electrical) templates.electrical = { id: 'electrical', title: '02. Electrical Inspection', checks: [] };
      if (!Array.isArray(templates.electrical.checks)) templates.electrical.checks = [];
      templates.electrical.checks.push(newCheck);
    } else if (category === 'electronics') {
      if (!templates.electronics) templates.electronics = { id: 'electronics', title: '03. Electronics Inspection', checks: [] };
      if (!Array.isArray(templates.electronics.checks)) templates.electronics.checks = [];
      templates.electronics.checks.push(newCheck);
    } else {
      return res.status(400).json({ error: 'Invalid category. Choose mechanical, electrical, or electronics' });
    }

    db.saveData();
    res.json({ success: true, message: 'Inspection check added to template', check: newCheck });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/machine-maintenance/templates/check/:id (Deactivate check point)
router.delete('/templates/check/:id', auth, (req, res) => {
  try {
    initMachineMaintenanceDB();
    const allowed = ['maintainance', 'maintenance', 'admin'];
    if (!allowed.includes(req.user.role)) {
      return res.status(403).json({ error: 'Unauthorized to modify checklist templates' });
    }

    const checkId = req.params.id;
    const templates = db.data.maintenance_templates;
    let found = false;

    // Search mechanical
    Object.values(templates.mechanical.subcategories).forEach(sub => {
      const idx = sub.checks.findIndex(c => c.id === checkId);
      if (idx !== -1) {
        sub.checks.splice(idx, 1);
        found = true;
      }
    });

    // Search electrical
    if (!found) {
      const idx = templates.electrical.checks.findIndex(c => c.id === checkId);
      if (idx !== -1) {
        templates.electrical.checks.splice(idx, 1);
        found = true;
      }
    }

    // Search electronics
    if (!found) {
      const idx = templates.electronics.checks.findIndex(c => c.id === checkId);
      if (idx !== -1) {
        templates.electronics.checks.splice(idx, 1);
        found = true;
      }
    }

    if (!found) {
      return res.status(404).json({ error: 'Check point not found in templates' });
    }

    db.saveData();
    res.json({ success: true, message: 'Check point removed from template (historical logs preserved)' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/machine-maintenance/machines/:id/checklist (Get checklist for a specific machine or global master)
router.get('/machines/:id/checklist', auth, (req, res) => {
  try {
    initMachineMaintenanceDB();
    const cleanId = (req.params.id || '').replace(/\s+/g, '').toUpperCase();

    if (cleanId === 'GLOBAL' || cleanId === 'ALL' || !cleanId) {
      const customConfig = (db.data.machine_custom_checklists && db.data.machine_custom_checklists['GLOBAL']) || null;
      const templates = JSON.parse(JSON.stringify(db.data.maintenance_templates));

      if (customConfig && Array.isArray(customConfig.disabled_checks)) {
        const disabledSet = new Set(customConfig.disabled_checks);
        Object.values(templates.mechanical.subcategories).forEach(sub => {
          sub.checks.forEach(c => { c.active = !disabledSet.has(c.id); });
        });
        templates.electrical.checks.forEach(c => { c.active = !disabledSet.has(c.id); });
        templates.electronics.checks.forEach(c => { c.active = !disabledSet.has(c.id); });
      }

      return res.json({
        success: true,
        machine_tag: 'GLOBAL',
        machine_name: 'Global Master Checklist Template',
        templates
      });
    }

    const machine = db.data.machine_registry.find(m =>
      (m.id || '').replace(/\s+/g, '').toUpperCase() === cleanId ||
      (m.tag_number || '').replace(/\s+/g, '').toUpperCase() === cleanId
    );

    if (!machine) {
      return res.status(404).json({ error: 'Machine not found' });
    }

    const customConfig = db.data.machine_custom_checklists[machine.tag_number] || null;
    const templates = JSON.parse(JSON.stringify(db.data.maintenance_templates));

    // If machine has custom configured checks, mark active/inactive
    if (customConfig && Array.isArray(customConfig.disabled_checks)) {
      const disabledSet = new Set(customConfig.disabled_checks);

      Object.values(templates.mechanical.subcategories).forEach(sub => {
        sub.checks.forEach(c => { c.active = !disabledSet.has(c.id); });
      });
      templates.electrical.checks.forEach(c => { c.active = !disabledSet.has(c.id); });
      templates.electronics.checks.forEach(c => { c.active = !disabledSet.has(c.id); });
    } else {
      // By default, adjust based on machine characteristics
      const name = machine.name.toUpperCase();
      const isPlasma = name.includes('PLASMA');
      const isWelding = name.includes('WELD') || name.includes('SEAM');
      const isManual = name.includes('MANUAL') || name.includes('HAND');

      // Adjust defaults intelligently
      Object.values(templates.mechanical.subcategories).forEach(sub => {
        sub.checks.forEach(c => {
          if (c.id === 'mech_gen_09' && !isPlasma) c.active = false;
          else if (c.id === 'mech_gen_10' && !isWelding) c.active = false;
          else c.active = true;
        });
      });

      templates.electrical.checks.forEach(c => { c.active = true; });
      templates.electronics.checks.forEach(c => {
        c.active = !isManual;
      });
    }

    res.json({
      success: true,
      machine_tag: machine.tag_number,
      machine_name: machine.name,
      templates
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/machine-maintenance/machines/:id/checklist (Save machine-specific checklist preferences)
router.put('/machines/:id/checklist', auth, (req, res) => {
  try {
    initMachineMaintenanceDB();
    const cleanId = (req.params.id || '').replace(/\s+/g, '').toUpperCase();
    const { disabled_checks } = req.body;

    if (cleanId === 'GLOBAL' || cleanId === 'ALL') {
      if (!db.data.machine_custom_checklists) db.data.machine_custom_checklists = {};
      db.data.machine_custom_checklists['GLOBAL'] = {
        disabled_checks: Array.isArray(disabled_checks) ? disabled_checks : [],
        updated_by: req.user.full_name,
        updated_at: new Date().toISOString()
      };
      db.saveData();
      return res.json({ success: true, message: 'Global master checklist preferences saved' });
    }

    const machine = db.data.machine_registry.find(m =>
      (m.id || '').replace(/\s+/g, '').toUpperCase() === cleanId ||
      (m.tag_number || '').replace(/\s+/g, '').toUpperCase() === cleanId
    );

    if (!machine) {
      return res.status(404).json({ error: 'Machine not found' });
    }

    db.data.machine_custom_checklists[machine.tag_number] = {
      disabled_checks: Array.isArray(disabled_checks) ? disabled_checks : [],
      updated_by: req.user.full_name,
      updated_at: new Date().toISOString()
    };

    db.saveData();
    res.json({ success: true, message: `Custom checklist preferences saved for ${machine.tag_number}` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── 3. INSPECTION EXECUTION & LOGS ───────────────────────────────────────

// GET /api/machine-maintenance/inspections
router.get('/inspections', auth, (req, res) => {
  try {
    initMachineMaintenanceDB();
    const { branch, machine_id, from, to, month, year } = req.query;
    let list = db.data.maintenance_inspections || [];

    const userRole = req.user.role;
    const userBranch = (req.user.branch || 'maalur').toLowerCase();

    if (userRole === 'admin') {
      if (branch && branch !== 'all') {
        list = list.filter(ins => (ins.branch || 'maalur').toLowerCase() === branch.toLowerCase());
      }
    } else {
      list = list.filter(ins => (ins.branch || 'maalur').toLowerCase() === userBranch);
    }

    if (machine_id && machine_id !== 'all') {
      list = list.filter(ins => ins.machine_id === machine_id || ins.machine_tag === machine_id);
    }

    if (month || year) {
      list = list.filter(ins => matchesMonthYear(ins.date || ins.created_at, month, year));
    }

    if (from) list = list.filter(ins => ins.date >= from);
    if (to) list = list.filter(ins => ins.date <= to);

    // Latest first
    list.sort((a, b) => new Date(b.created_at || b.date) - new Date(a.created_at || a.date));

    res.json({
      success: true,
      total: list.length,
      inspections: list
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/machine-maintenance/inspections (Submit inspection execution)
router.post('/inspections', auth, requireMaintenanceEntry, (req, res) => {
  try {
    initMachineMaintenanceDB();
    const {
      machine_id,
      frequency,
      date,
      items,
      mechanical_remarks,
      electrical_remarks,
      electronics_remarks,
      overall_remarks,
      schedule_id
    } = req.body;

    if (!machine_id) {
      return res.status(400).json({ error: 'Machine ID is required' });
    }

    const cleanMid = (machine_id || '').replace(/\s+/g, '').toUpperCase();
    const machine = db.data.machine_registry.find(m =>
      (m.id || '').replace(/\s+/g, '').toUpperCase() === cleanMid ||
      (m.tag_number || '').replace(/\s+/g, '').toUpperCase() === cleanMid
    );
    if (!machine) {
      return res.status(404).json({ error: 'Machine not found in registry' });
    }

    const inspDate = date || new Date().toISOString().split('T')[0];
    const inspItems = Array.isArray(items) ? items : [];

    // Analyze results
    let passCount = 0;
    let failCount = 0;
    let naCount = 0;
    const failedItems = [];

    inspItems.forEach(item => {
      const resVal = (item.result || 'pass').toLowerCase();
      if (resVal === 'pass') passCount++;
      else if (resVal === 'fail') {
        failCount++;
        failedItems.push(item);
      } else naCount++;
    });

    const overallStatus = failCount > 0 ? 'Failed' : 'Passed';
    const inspId = db.data.autoInc.machine_inspections++;

    const newInspection = {
      id: inspId,
      inspection_code: `INSP-${new Date().getFullYear()}-${String(inspId).padStart(4, '0')}`,
      branch: machine.branch || 'maalur',
      machine_id: machine.id,
      machine_tag: machine.tag_number,
      machine_name: machine.name,
      frequency: frequency || 'Monthly',
      inspector_name: req.user.full_name || 'Maintenance Inspector',
      inspector_role: req.user.role,
      date: inspDate,
      items: inspItems,
      pass_count: passCount,
      fail_count: failCount,
      na_count: naCount,
      failed_items: failedItems,
      mechanical_remarks: mechanical_remarks || '',
      electrical_remarks: electrical_remarks || '',
      electronics_remarks: electronics_remarks || '',
      overall_remarks: overall_remarks || '',
      overall_status: overallStatus,
      created_at: new Date().toISOString()
    };

    db.data.maintenance_inspections.push(newInspection);

    // Update machine status & next maintenance date
    machine.last_maintenance = inspDate;
    const daysToAdd = frequency === 'Weekly' ? 7 : frequency === 'Yearly' ? 365 : 30;
    const nextDate = new Date(Date.now() + daysToAdd * 86400000).toISOString().split('T')[0];
    machine.next_maintenance = nextDate;

    let autoWorkOrder = null;

    // If any checks failed, auto-generate a Breakdown Work Order!
    if (failCount > 0) {
      machine.status = 'Under Maintenance';
      const woId = db.data.autoInc.machine_work_orders++;
      const failedNames = failedItems.map(f => `${f.name} (${f.observation || 'Abnormal condition'})`).join('; ');

      autoWorkOrder = {
        id: woId,
        work_order_no: `WO-BRK-${new Date().getFullYear()}-${String(woId).padStart(4, '0')}`,
        branch: machine.branch || 'maalur',
        machine_id: machine.id,
        machine_tag: machine.tag_number,
        machine_name: machine.name,
        source: 'Inspection Failure',
        inspection_id: newInspection.id,
        inspection_code: newInspection.inspection_code,
        issue_description: `Inspection failed with ${failCount} issues: ${failedNames}`,
        severity: failCount >= 3 ? 'Critical' : 'High',
        reported_by: req.user.full_name,
        reported_at: new Date().toISOString(),
        assigned_technician: 'Unassigned',
        assigned_at: null,
        priority: failCount >= 3 ? 'P1 - Critical' : 'P2 - High',
        estimated_completion_date: null,
        status: 'Reported',
        diagnosis: '',
        root_cause: '',
        action_taken: '',
        downtime_hours: 0,
        downtime_start: new Date().toISOString(),
        downtime_end: null,
        technician_names: '',
        labour_cost: 0,
        spare_parts_used: [],
        total_parts_cost: 0,
        total_maintenance_cost: 0,
        approved_by: null,
        approved_at: null,
        supervisor_remarks: '',
        created_at: new Date().toISOString()
      };

      if (autoWorkOrder.severity === 'Critical') {
        machine.status = 'Out of Service';
      }

      db.data.maintenance_work_orders.push(autoWorkOrder);

      createMaintenanceAlert(
        machine.branch,
        'inspection_failed',
        `⚠️ Inspection Failed for ${machine.tag_number} (${failCount} defects). Auto-generated ${autoWorkOrder.work_order_no}`,
        { machine_tag: machine.tag_number, work_order_no: autoWorkOrder.work_order_no }
      );
    } else {
      if (machine.status === 'Under Maintenance') {
        machine.status = 'Operational';
      }
    }

    // If associated with a scheduled item, mark it completed
    if (schedule_id) {
      const sch = db.data.maintenance_schedules.find(s => s.id === parseInt(schedule_id));
      if (sch) {
        sch.status = 'Completed';
        sch.last_completed_at = new Date().toISOString();
      }
    }

    db.saveData();

    res.json({
      success: true,
      message: failCount > 0
        ? `Inspection logged with ${failCount} failed checks. Work order ${autoWorkOrder.work_order_no} generated!`
        : 'Inspection passed and completed successfully!',
      inspection: newInspection,
      work_order: autoWorkOrder
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── 4. MAINTENANCE SCHEDULE & CALENDAR ───────────────────────────────────

// GET /api/machine-maintenance/schedules
router.get('/schedules', auth, (req, res) => {
  try {
    initMachineMaintenanceDB();
    const { branch, frequency, status, month, year } = req.query;
    let list = db.data.maintenance_schedules || [];

    const userRole = req.user.role;
    const userBranch = (req.user.branch || 'maalur').toLowerCase();

    if (userRole === 'admin') {
      if (branch && branch !== 'all') {
        list = list.filter(s => (s.branch || 'maalur').toLowerCase() === branch.toLowerCase());
      }
    } else {
      list = list.filter(s => (s.branch || 'maalur').toLowerCase() === userBranch);
    }

    if (frequency && frequency !== 'all') {
      list = list.filter(s => s.frequency.toLowerCase() === frequency.toLowerCase());
    }

    if (month || year) {
      list = list.filter(s => matchesMonthYear(s.scheduled_date, month, year));
    }

    const today = new Date().toISOString().split('T')[0];

    // Compute dynamic statuses: Overdue if scheduled_date < today and not completed
    list.forEach(s => {
      if (s.status !== 'Completed' && s.status !== 'Cancelled') {
        if (s.scheduled_date < today) {
          s.status = 'Overdue';
        } else if (s.scheduled_date === today) {
          s.status = 'Due Soon';
        }
      }
    });

    if (status && status !== 'all') {
      list = list.filter(s => s.status.toLowerCase() === status.toLowerCase());
    }

    // Sort by scheduled date
    list.sort((a, b) => new Date(a.scheduled_date) - new Date(b.scheduled_date));

    res.json({
      success: true,
      total: list.length,
      schedules: list
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/machine-maintenance/schedules
router.post('/schedules', auth, requireMaintenanceEntry, (req, res) => {
  try {
    initMachineMaintenanceDB();
    const { machine_id, category, frequency, scheduled_date, assigned_to, notes } = req.body;

    if (!machine_id || !scheduled_date) {
      return res.status(400).json({ error: 'Machine and Scheduled Date are required' });
    }

    const cleanMid = (machine_id || '').replace(/\s+/g, '').toUpperCase();
    const machine = db.data.machine_registry.find(m =>
      (m.id || '').replace(/\s+/g, '').toUpperCase() === cleanMid ||
      (m.tag_number || '').replace(/\s+/g, '').toUpperCase() === cleanMid
    );
    if (!machine) {
      return res.status(404).json({ error: 'Machine not found' });
    }

    const schId = db.data.autoInc.machine_schedules++;
    const newSchedule = {
      id: schId,
      schedule_code: `SCH-${new Date().getFullYear()}-${String(schId).padStart(4, '0')}`,
      branch: machine.branch || 'maalur',
      machine_id: machine.id,
      machine_tag: machine.tag_number,
      machine_name: machine.name,
      category: category || 'All',
      frequency: frequency || 'Monthly',
      scheduled_date: scheduled_date,
      assigned_to: assigned_to || 'Maintenance Team',
      status: 'Scheduled',
      last_completed_at: null,
      notes: notes || '',
      created_by: req.user.full_name,
      created_at: new Date().toISOString()
    };

    db.data.maintenance_schedules.push(newSchedule);
    db.saveData();

    res.json({ success: true, message: 'Maintenance schedule created', schedule: newSchedule });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/machine-maintenance/schedules/:id
router.put('/schedules/:id', auth, requireMaintenanceEntry, (req, res) => {
  try {
    initMachineMaintenanceDB();
    const id = parseInt(req.params.id);
    const schedule = db.data.maintenance_schedules.find(s => s.id === id);

    if (!schedule) {
      return res.status(404).json({ error: 'Schedule not found' });
    }

    const { scheduled_date, assigned_to, status, notes } = req.body;
    if (scheduled_date) schedule.scheduled_date = scheduled_date;
    if (assigned_to) schedule.assigned_to = assigned_to;
    if (status) schedule.status = status;
    if (notes !== undefined) schedule.notes = notes;

    db.saveData();
    res.json({ success: true, message: 'Schedule updated successfully', schedule });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── 5. BREAKDOWN & WORK ORDERS ───────────────────────────────────────────

// GET /api/machine-maintenance/work-orders
router.get('/work-orders', auth, (req, res) => {
  try {
    initMachineMaintenanceDB();
    const { branch, status, severity, machine_id, month, year } = req.query;
    let list = db.data.maintenance_work_orders || [];

    const userRole = req.user.role;
    const userBranch = (req.user.branch || 'maalur').toLowerCase();

    if (userRole === 'admin') {
      if (branch && branch !== 'all') {
        list = list.filter(w => (w.branch || 'maalur').toLowerCase() === branch.toLowerCase());
      }
    } else {
      list = list.filter(w => (w.branch || 'maalur').toLowerCase() === userBranch);
    }

    if (status && status !== 'all') {
      list = list.filter(w => w.status.toLowerCase() === status.toLowerCase());
    }

    if (severity && severity !== 'all') {
      list = list.filter(w => w.severity.toLowerCase() === severity.toLowerCase());
    }

    if (machine_id && machine_id !== 'all') {
      list = list.filter(w => w.machine_id === machine_id || w.machine_tag === machine_id);
    }

    if (month || year) {
      list = list.filter(w => matchesMonthYear(w.created_at, month, year));
    }

    // Latest first
    list.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

    res.json({
      success: true,
      total: list.length,
      work_orders: list
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/machine-maintenance/work-orders (Direct Breakdown Reporting)
router.post('/work-orders', auth, requireMaintenanceEntry, (req, res) => {
  try {
    initMachineMaintenanceDB();
    const { machine_id, issue_description, severity, breakdown_time, reported_by } = req.body;

    if (!machine_id || !issue_description || !issue_description.trim()) {
      return res.status(400).json({ error: 'Machine and Issue Description are required' });
    }

    const cleanMid = (machine_id || '').replace(/\s+/g, '').toUpperCase();
    const machine = db.data.machine_registry.find(m =>
      (m.id || '').replace(/\s+/g, '').toUpperCase() === cleanMid ||
      (m.tag_number || '').replace(/\s+/g, '').toUpperCase() === cleanMid
    );
    if (!machine) {
      return res.status(404).json({ error: 'Machine not found in register' });
    }

    const sev = severity || 'Medium';
    const isCritical = sev === 'Critical';

    // Update machine status immediately
    machine.status = isCritical ? 'Out of Service' : 'Under Maintenance';

    const woId = db.data.autoInc.machine_work_orders++;
    const newWorkOrder = {
      id: woId,
      work_order_no: `WO-BRK-${new Date().getFullYear()}-${String(woId).padStart(4, '0')}`,
      branch: machine.branch || 'maalur',
      machine_id: machine.id,
      machine_tag: machine.tag_number,
      machine_name: machine.name,
      source: 'Direct Breakdown',
      inspection_id: null,
      issue_description: issue_description.trim(),
      severity: sev,
      reported_by: reported_by || req.user.full_name,
      reported_at: breakdown_time || new Date().toISOString(),
      assigned_technician: 'Unassigned',
      assigned_at: null,
      priority: isCritical ? 'P1 - Critical' : sev === 'High' ? 'P2 - High' : 'P3 - Medium',
      estimated_completion_date: null,
      status: 'Reported',
      diagnosis: '',
      root_cause: '',
      action_taken: '',
      downtime_hours: 0,
      downtime_start: breakdown_time || new Date().toISOString(),
      downtime_end: null,
      technician_names: '',
      labour_cost: 0,
      spare_parts_used: [],
      total_parts_cost: 0,
      total_maintenance_cost: 0,
      approved_by: null,
      approved_at: null,
      supervisor_remarks: '',
      created_at: new Date().toISOString()
    };

    db.data.maintenance_work_orders.push(newWorkOrder);
    db.saveData();

    createMaintenanceAlert(
      machine.branch,
      'breakdown_reported',
      `🚨 Breakdown Reported: ${machine.tag_number} - "${issue_description.trim().slice(0, 50)}..." [Severity: ${sev}]`,
      { machine_tag: machine.tag_number, work_order_no: newWorkOrder.work_order_no }
    );

    res.json({
      success: true,
      message: `Breakdown reported successfully. Work Order ${newWorkOrder.work_order_no} created. Machine status set to "${machine.status}".`,
      work_order: newWorkOrder
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/machine-maintenance/work-orders/:id/assign (Assign Technician & Priority)
router.put('/work-orders/:id/assign', auth, (req, res) => {
  try {
    initMachineMaintenanceDB();
    if (req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Only Admin is authorized to assign work orders' });
    }
    const id = parseInt(req.params.id);
    const wo = db.data.maintenance_work_orders.find(w => w.id === id);

    if (!wo) {
      return res.status(404).json({ error: 'Work order not found' });
    }

    const { assigned_technician, priority, estimated_completion_date } = req.body;
    if (!assigned_technician || !assigned_technician.trim()) {
      return res.status(400).json({ error: 'Assigned technician is required' });
    }

    wo.assigned_technician = assigned_technician.trim();
    wo.assigned_at = new Date().toISOString();
    if (priority) wo.priority = priority;
    if (estimated_completion_date) wo.estimated_completion_date = estimated_completion_date;
    wo.status = 'In Progress';

    db.saveData();

    res.json({ success: true, message: `Work order assigned to ${wo.assigned_technician}`, work_order: wo });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/machine-maintenance/work-orders/:id/repair (Log repair, parts, downtime)
router.put('/work-orders/:id/repair', auth, requireMaintenanceEntry, (req, res) => {
  try {
    initMachineMaintenanceDB();
    const id = parseInt(req.params.id);
    const wo = db.data.maintenance_work_orders.find(w => w.id === id);

    if (!wo) {
      return res.status(404).json({ error: 'Work order not found' });
    }

    const {
      diagnosis,
      root_cause,
      action_taken,
      downtime_start,
      downtime_end,
      technician_names,
      labour_cost,
      spare_parts_used
    } = req.body;

    if (!action_taken || !action_taken.trim()) {
      return res.status(400).json({ error: 'Action Taken / Repair Description is required' });
    }

    wo.diagnosis = diagnosis || '';
    wo.root_cause = root_cause || '';
    wo.action_taken = action_taken.trim();
    if (downtime_start) wo.downtime_start = downtime_start;
    wo.downtime_end = downtime_end || new Date().toISOString();

    // Calculate downtime hours
    if (wo.downtime_start && wo.downtime_end) {
      const diffMs = new Date(wo.downtime_end) - new Date(wo.downtime_start);
      wo.downtime_hours = Math.max(0.1, +(diffMs / (1000 * 60 * 60)).toFixed(1));
    }

    wo.technician_names = technician_names || req.user.full_name;
    const labCost = parseFloat(labour_cost) || 0;
    wo.labour_cost = labCost;

    // Process spare parts used
    let partsTotal = 0;
    const partsArray = Array.isArray(spare_parts_used) ? spare_parts_used : [];
    wo.spare_parts_used = partsArray.map(p => {
      const q = parseFloat(p.qty) || 1;
      const rate = parseFloat(p.unit_cost) || 0;
      const subtotal = +(q * rate).toFixed(2);
      partsTotal += subtotal;
      return {
        part_name: p.part_name || 'Generic Spare',
        part_code: p.part_code || '',
        qty: q,
        unit: p.unit || 'NOS',
        unit_cost: rate,
        total_cost: subtotal
      };
    });

    wo.total_parts_cost = +partsTotal.toFixed(2);
    wo.total_maintenance_cost = +(partsTotal + labCost).toFixed(2);
    wo.status = 'Fixed';
    wo.repaired_at = new Date().toISOString();
    wo.fixed_at = new Date().toISOString();
    wo.closed_at = new Date().toISOString();

    // Deduct consumed spare parts from inventory catalog
    if (wo.spare_parts_used && Array.isArray(wo.spare_parts_used)) {
      wo.spare_parts_used.forEach(p => {
        const catItem = (db.data.maintenance_spare_parts_catalog || []).find(c =>
          (c.code && p.part_code && c.code.toLowerCase() === p.part_code.toLowerCase()) ||
          (c.name && p.part_name && c.name.toLowerCase() === p.part_name.toLowerCase())
        );
        if (catItem) {
          catItem.stock_qty = Math.max(0, (catItem.stock_qty || 0) - (p.qty || 1));
        }
      });
    }

    // Immediately return machine to Operational service across entire system
    const machine = (db.data.machine_registry || []).find(m => m.id === wo.machine_id || m.tag_number === wo.machine_tag);
    if (machine) {
      machine.status = 'Operational';
      machine.maintenance_spent = +(machine.maintenance_spent || 0) + (wo.total_maintenance_cost || 0);
      machine.last_maintenance = new Date().toISOString().split('T')[0];
    }

    db.saveData();

    createMaintenanceAlert(
      wo.branch,
      'machine_fixed',
      `🔧 Machine ${wo.machine_tag} (${wo.machine_name}) has been FIXED and returned to OPERATIONAL service. Work Order ${wo.work_order_no} closed.`,
      { machine_tag: wo.machine_tag, work_order_no: wo.work_order_no }
    );

    res.json({
      success: true,
      message: `Machine ${wo.machine_tag} marked FIXED and returned to OPERATIONAL service!`,
      work_order: wo,
      machine
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/machine-maintenance/work-orders/:id/approve (Supervisor / Manager Sign-off & Return to Service)
router.put('/work-orders/:id/approve', auth, (req, res) => {
  try {
    initMachineMaintenanceDB();
    const userRole = req.user.role;
    if (userRole !== 'admin' && userRole !== 'manager') {
      return res.status(403).json({ error: 'Only Admin or Branch Manager can approve work orders' });
    }

    const id = parseInt(req.params.id);
    const wo = db.data.maintenance_work_orders.find(w => w.id === id);

    if (!wo) {
      return res.status(404).json({ error: 'Work order not found' });
    }

    const { supervisor_remarks, action } = req.body; // action: 'approve' | 'reject'

    if (action === 'reject') {
      wo.status = 'In Progress';
      wo.supervisor_remarks = supervisor_remarks || 'Work rejected, requires further rectification';
      db.saveData();
      return res.json({ success: true, message: 'Work order rejected back to technician', work_order: wo });
    }

    wo.status = 'Approved';
    wo.approved_by = req.user.full_name;
    wo.approved_at = new Date().toISOString();
    wo.supervisor_remarks = supervisor_remarks || 'Verified and approved for production release';

    // Update machine status back to Operational!
    const machine = db.data.machine_registry.find(m => m.id === wo.machine_id || m.tag_number === wo.machine_tag);
    if (machine) {
      machine.status = 'Operational';
      machine.maintenance_spent = +(machine.maintenance_spent || 0) + (wo.total_maintenance_cost || 0);
      machine.last_maintenance = new Date().toISOString().split('T')[0];
    }

    db.saveData();

    createMaintenanceAlert(
      wo.branch,
      'work_order_approved',
      `✅ Work Order ${wo.work_order_no} Approved! Machine ${wo.machine_tag} returned to Operational status.`,
      { machine_tag: wo.machine_tag, work_order_no: wo.work_order_no }
    );

    res.json({
      success: true,
      message: `Work Order ${wo.work_order_no} Approved. ${wo.machine_tag} is now fully OPERATIONAL.`,
      work_order: wo
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── 6. SPARE PARTS & STATS ───────────────────────────────────────────────

// GET /api/machine-maintenance/spare-parts
router.get('/spare-parts', auth, (req, res) => {
  try {
    initMachineMaintenanceDB();
    const catalog = db.data.maintenance_spare_parts_catalog || [];

    // Aggregate consumed parts across all work orders
    const { branch, month, year } = req.query;
    let workOrders = db.data.maintenance_work_orders || [];
    if (branch && branch !== 'all') {
      workOrders = workOrders.filter(w => (w.branch || 'maalur').toLowerCase() === branch.toLowerCase());
    }

    let usageLog = [];
    workOrders.forEach(w => {
      (w.spare_parts_used || []).forEach(p => {
        const dStr = w.repaired_at ? w.repaired_at.split('T')[0] : (w.created_at ? w.created_at.split('T')[0] : '—');
        usageLog.push({
          work_order_no: w.work_order_no,
          machine_tag: w.machine_tag,
          machine_name: w.machine_name,
          date: dStr,
          ...p
        });
      });
    });

    if (month || year) {
      usageLog = usageLog.filter(u => matchesMonthYear(u.date, month, year));
    }

    // Fetch all spare parts / tools POs
    const allPos = db.data.purchase_po || [];
    let sparePos = allPos.filter(p => {
      const cat = String(p.po_category || '').toLowerCase();
      const isSpare = cat.includes('spare') || cat.includes('tool') || cat.includes('maintenance') || (p.po_no && /^PO-SP-/i.test(p.po_no)) || (p.item_description && /\[maintenance spare\]/i.test(p.item_description));
      return isSpare;
    });

    if (branch && branch !== 'all') {
      sparePos = sparePos.filter(p => (p.branch || 'maalur').toLowerCase() === branch.toLowerCase());
    }

    if (month || year) {
      sparePos = sparePos.filter(p => matchesMonthYear(p.date || p.po_date, month, year));
    }

    sparePos.sort((a, b) => new Date(b.created_at || b.date) - new Date(a.created_at || a.date));

    res.json({
      success: true,
      catalog,
      usage_log: usageLog,
      po_orders: sparePos
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/machine-maintenance/spare-parts (Add new spare part to catalog)
router.post('/spare-parts', auth, requireMaintenanceEntry, (req, res) => {
  try {
    initMachineMaintenanceDB();
    const { code, name, category, unit, unit_cost, stock_qty, min_threshold, location, notes } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({ error: 'Part Name is required' });
    }

    const catalog = db.data.maintenance_spare_parts_catalog || [];
    const partCode = (code && code.trim()) ? code.trim().toUpperCase() : `SP-${String(catalog.length + 1).padStart(3, '0')}`;

    // Check if part code already exists
    const existing = catalog.find(p => p.code && p.code.toUpperCase() === partCode);
    if (existing) {
      return res.status(400).json({ error: `Spare part with code "${partCode}" already exists` });
    }

    const newPart = {
      id: `SP-${String(catalog.length + 1).padStart(2, '0')}`,
      code: partCode,
      name: name.trim(),
      category: category || 'General Mechanical',
      unit: (unit || 'NOS').toUpperCase(),
      unit_cost: parseFloat(unit_cost) || 0,
      stock_qty: parseFloat(stock_qty) || 0,
      min_threshold: parseFloat(min_threshold) || 5,
      location: location || 'Maintenance Spares Bay',
      notes: notes || '',
      created_at: new Date().toISOString()
    };

    catalog.push(newPart);
    db.data.maintenance_spare_parts_catalog = catalog;
    db.saveData();

    createMaintenanceAlert(
      req.user.branch || 'maalur',
      'spare_part_added',
      `➕ New spare part added to catalog: [${newPart.code}] ${newPart.name} (${newPart.stock_qty} ${newPart.unit})`,
      { code: newPart.code, name: newPart.name }
    );

    res.status(201).json({
      success: true,
      message: `Spare part "${newPart.name}" added successfully!`,
      part: newPart
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/machine-maintenance/spare-parts/order-po (Create PO connected directly to Purchase Dept)
router.post('/spare-parts/order-po', auth, requireMaintenanceEntry, (req, res) => {
  try {
    initMachineMaintenanceDB();
    const {
      po_no,
      po_date,
      supplier,
      supplier_address,
      part_code,
      part_name,
      category,
      unit,
      qty,
      rate,
      delivery_date,
      remarks,
      branch
    } = req.body;

    if (!part_name || !part_name.trim()) {
      return res.status(400).json({ error: 'Spare Part / Item description is required' });
    }

    const orderQty = parseFloat(qty);
    if (isNaN(orderQty) || orderQty <= 0) {
      return res.status(400).json({ error: 'Valid Order Quantity greater than 0 is required' });
    }

    const orderRate = parseFloat(rate) || 0;
    const basicAmount = +(orderQty * orderRate).toFixed(2);
    const cgst = +(basicAmount * 0.09).toFixed(2);
    const sgst = +(basicAmount * 0.09).toFixed(2);
    const totalAmount = +(basicAmount + cgst + sgst).toFixed(2);

    const targetBranch = (branch || req.user.branch || 'maalur').toLowerCase();
    const entryDate = po_date || new Date().toISOString().split('T')[0];

    // Ensure purchase_po collection exists
    if (!db.data.purchase_po) db.data.purchase_po = [];
    if (!db.data.autoInc) db.data.autoInc = {};
    if (!db.data.autoInc.purchase_po) db.data.autoInc.purchase_po = 1;

    const newPoId = db.data.autoInc.purchase_po++;
    const generatedPoNo = po_no && po_no.trim() ? po_no.trim() : `PO-SP-2026-${String(newPoId).padStart(4, '0')}`;

    // Create official Purchase Department PO entry
    const newPurchasePo = {
      id: newPoId,
      branch: targetBranch,
      month: new Date(entryDate).toLocaleString('default', { month: 'long' }),
      date: entryDate,
      po_no: generatedPoNo,
      po_date: entryDate,
      supplier: supplier || 'Approved Industrial Vendor',
      supplier_address: supplier_address || 'Industrial Area / Malur',
      payment_terms: '30 to 45 days after delivery and quality verification',
      warehouse: 'Camduct Central Maintenance Crib',
      kind_attn: 'Maintenance Spares In-Charge',
      make: (part_code && part_code.trim()) ? part_code.trim().toUpperCase() : 'Maintenance Spare',
      raw_material: part_name.trim(),
      item_description: `[Maintenance Spare] ${part_name.trim()}${part_code ? ` (Code: ${part_code.trim()})` : ''} - Category: ${category || 'Maintenance'}. ${remarks || ''}`.trim(),
      hsn_code: '8483 / 8484',
      unit: (unit || 'NOS').toUpperCase(),
      qty: orderQty,
      rate: orderRate,
      basic: basicAmount,
      tax_rate: '18_intra',
      cgst,
      sgst,
      igst: 0,
      round_off: 0,
      total: totalAmount,
      po_category: 'spare_parts',
      delivery_date: delivery_date || entryDate,
      remarks: remarks || `Ordered from Maintenance Department by ${req.user.full_name || req.user.username}`,
      items: [{
        make: (part_code && part_code.trim()) ? part_code.trim().toUpperCase() : 'Maintenance Spare',
        raw_material: part_name.trim(),
        item_description: `[Maintenance Spare] ${part_name.trim()}${part_code ? ` (Code: ${part_code.trim()})` : ''}`,
        hsn_code: '8483 / 8484',
        qty: orderQty,
        unit: (unit || 'NOS').toUpperCase(),
        rate: orderRate,
        basic: basicAmount,
        cgst,
        sgst,
        igst: 0,
        trans_as_invoice: 0,
        total: totalAmount
      }],
      created_by: req.user.username || 'Maintenance Team',
      created_at: new Date().toISOString(),
      is_unlocked: false,
      moderation_status: 'pending',
      status: 'Pending Admin Approval'
    };

    db.data.purchase_po.push(newPurchasePo);

    // Send Alert Notification to Admin for approval
    if (!db.data.notifications) db.data.notifications = [];
    if (!db.data.autoInc) db.data.autoInc = {};
    if (!db.data.autoInc.notifications) db.data.autoInc.notifications = 1;
    db.data.notifications.push({
      id: db.data.autoInc.notifications++,
      sender_id: req.user.id || null,
      sender_name: req.user.full_name || req.user.username || 'Maintenance Dept',
      target_user_id: null,
      target_user_name: 'Admin',
      role: 'admin',
      dept: 'admin',
      branch: targetBranch,
      type: 'po_approval_required',
      entry_type: 'po',
      entry_id: newPoId,
      message: `🔔 New Spare Tools PO #${generatedPoNo} (${part_name.trim()} x ${orderQty}) submitted by Maintenance. Pending Admin Approval.`,
      is_read: 0,
      created_at: new Date().toISOString()
    });

    db.saveData();

    res.status(201).json({
      success: true,
      message: `PO ${generatedPoNo} submitted to Admin for approval! Status is Pending.`,
      po_no: generatedPoNo,
      purchase_po: newPurchasePo
    });
  } catch (err) {
    console.error('Error creating spare parts PO:', err);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/machine-maintenance/dashboard-stats
router.get('/dashboard-stats', auth, (req, res) => {
  try {
    initMachineMaintenanceDB();
    const { branch, month, year } = req.query;
    const userRole = req.user.role;
    const userBranch = (req.user.branch || 'maalur').toLowerCase();

    let machines = db.data.machine_registry || [];
    let workOrders = db.data.maintenance_work_orders || [];
    let schedules = db.data.maintenance_schedules || [];
    let inspections = db.data.maintenance_inspections || [];

    if (userRole === 'admin') {
      if (branch && branch !== 'all') {
        const b = branch.toLowerCase();
        machines = machines.filter(m => (m.branch || 'maalur').toLowerCase() === b);
        workOrders = workOrders.filter(w => (w.branch || 'maalur').toLowerCase() === b);
        schedules = schedules.filter(s => (s.branch || 'maalur').toLowerCase() === b);
        inspections = inspections.filter(i => (i.branch || 'maalur').toLowerCase() === b);
      }
    } else {
      machines = machines.filter(m => (m.branch || 'maalur').toLowerCase() === userBranch);
      workOrders = workOrders.filter(w => (w.branch || 'maalur').toLowerCase() === userBranch);
      schedules = schedules.filter(s => (s.branch || 'maalur').toLowerCase() === userBranch);
      inspections = inspections.filter(i => (i.branch || 'maalur').toLowerCase() === userBranch);
    }

    if (month || year) {
      workOrders = workOrders.filter(w => matchesMonthYear(w.created_at, month, year));
      schedules = schedules.filter(s => matchesMonthYear(s.scheduled_date, month, year));
      inspections = inspections.filter(i => matchesMonthYear(i.date || i.created_at, month, year));
    }

    const today = new Date().toISOString().split('T')[0];

    const stats = {
      total_machines: machines.length,
      operational: machines.filter(m => m.status === 'Operational').length,
      under_maintenance: machines.filter(m => m.status === 'Under Maintenance').length,
      out_of_service: machines.filter(m => m.status === 'Out of Service').length,
      not_in_use: machines.filter(m => m.status === 'Not in Use').length,
      open_work_orders: workOrders.filter(w => w.status !== 'Approved' && w.status !== 'Fixed').length,
      pending_approval: workOrders.filter(w => w.status === 'Pending Approval').length,
      overdue_schedules: schedules.filter(s => s.status !== 'Completed' && s.scheduled_date < today).length,
      scheduled_this_week: schedules.filter(s => s.status !== 'Completed').length,
      total_inspections_count: inspections.length,
      total_maintenance_spent: workOrders
        .filter(w => w.status === 'Approved' || w.status === 'Fixed')
        .reduce((sum, w) => sum + (w.total_maintenance_cost || 0), 0)
    };

    res.json({
      success: true,
      stats
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── 7. CONSUMABLES & PART REPLACEMENTS ENDPOINTS ─────────────────────────

// GET /api/machine-maintenance/consumables
router.get('/consumables', auth, (req, res) => {
  try {
    if (!db.data.maintenance_consumables) db.data.maintenance_consumables = [];
    const { branch, machine_tag, search, month, year } = req.query;
    let list = (db.data.maintenance_consumables || []).slice();

    if (branch && branch !== 'all') {
      list = list.filter(c => (c.branch || 'maalur').toLowerCase() === branch.toLowerCase());
    }

    if (machine_tag && machine_tag !== 'all') {
      list = list.filter(c => (c.machine_tag || '').toUpperCase() === machine_tag.toUpperCase());
    }

    if (search && search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter(c =>
        (c.consumable_no || '').toLowerCase().includes(q) ||
        (c.machine_tag || '').toLowerCase().includes(q) ||
        (c.machine_name || '').toLowerCase().includes(q) ||
        (c.part_name || '').toLowerCase().includes(q) ||
        (c.part_code || '').toLowerCase().includes(q) ||
        (c.replaced_by || '').toLowerCase().includes(q) ||
        (c.remarks || '').toLowerCase().includes(q)
      );
    }

    if (month || year) {
      list = list.filter(c => matchesMonthYear(c.date || c.created_at, month, year));
    }

    // Sort newest date first
    list.sort((a, b) => new Date(b.date || b.created_at) - new Date(a.date || a.created_at));

    res.json({
      success: true,
      consumables: list,
      count: list.length
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/machine-maintenance/consumables/machine/:tagNumber (Previous parts replaced history for this machine)
router.get('/consumables/machine/:tagNumber', auth, (req, res) => {
  try {
    if (!db.data.maintenance_consumables) db.data.maintenance_consumables = [];
    const rawTag = req.params.tagNumber || '';
    const tag = decodeURIComponent(rawTag).trim().toUpperCase();

    // 1. All standalone consumables logged for this machine
    const list = (db.data.maintenance_consumables || [])
      .filter(c => (c.machine_tag || '').toUpperCase() === tag)
      .map(c => ({
        id: c.id,
        consumable_no: c.consumable_no,
        date: c.date || (c.created_at ? c.created_at.split('T')[0] : '—'),
        part_name: c.part_name,
        part_code: c.part_code || '',
        qty: c.qty || 1,
        unit: c.unit || 'NOS',
        unit_cost: c.unit_cost || 0,
        total_cost: c.total_cost || 0,
        replaced_by: c.replaced_by || 'Maintenance Team',
        remarks: c.remarks || 'Routine Replacement',
        source: 'Consumables Log'
      }));

    // 2. Also include any spare parts replaced during work orders for this machine
    const workOrders = db.data.maintenance_work_orders || [];
    workOrders.forEach(w => {
      if ((w.machine_tag || '').toUpperCase() === tag) {
        (w.spare_parts_used || []).forEach(p => {
          list.push({
            id: `wo-${w.id}-${p.part_name || p.name || 'part'}`,
            consumable_no: w.work_order_no || `WO-${w.id}`,
            date: w.repaired_at ? w.repaired_at.split('T')[0] : (w.created_at ? w.created_at.split('T')[0] : '—'),
            part_name: p.part_name || p.name || 'Spare Part',
            part_code: p.part_code || '',
            qty: p.qty || 1,
            unit: p.unit || 'NOS',
            unit_cost: p.rate || p.unit_cost || 0,
            total_cost: (p.qty || 1) * (p.rate || p.unit_cost || 0),
            replaced_by: w.assigned_technician || 'Technician',
            remarks: `Work Order repair (${w.issue_description || 'Fixed'})`,
            source: 'Work Order'
          });
        });
      }
    });

    list.sort((a, b) => new Date(b.date) - new Date(a.date));

    const machine = (db.data.machine_registry || []).find(m => (m.tag_number || '').toUpperCase() === tag);

    res.json({
      success: true,
      tag_number: tag,
      machine: machine || null,
      history: list,
      total_count: list.length,
      total_cost: list.reduce((sum, c) => sum + (c.total_cost || 0), 0)
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/machine-maintenance/consumables (Add new consumable / part replaced entry - Maintenance only)
router.post('/consumables', auth, requireMaintenanceEntry, (req, res) => {
  try {
    if (!db.data.maintenance_consumables) db.data.maintenance_consumables = [];
    if (!db.data.autoInc.maintenance_consumables) db.data.autoInc.maintenance_consumables = 1;
    const {
      tag_number,
      machine_name,
      part_code,
      part_name,
      part_category,
      date,
      qty,
      unit,
      unit_cost,
      replaced_by,
      remarks,
      branch
    } = req.body;

    if (!tag_number || !tag_number.trim()) {
      return res.status(400).json({ error: 'Machine Tag Number is required' });
    }
    if (!part_name || !part_name.trim()) {
      return res.status(400).json({ error: 'Parts Replaced / Consumable Name is required' });
    }

    const tagTrim = tag_number.trim().toUpperCase();
    const machine = (db.data.machine_registry || []).find(m => (m.tag_number || '').toUpperCase() === tagTrim);

    const mName = machine ? machine.name : (machine_name ? machine_name.trim() : tagTrim);
    const mMake = machine ? machine.make : '';
    const mLocation = machine ? machine.location : '';
    const effectiveBranch = (branch || (machine && machine.branch) || req.user.branch || 'maalur').toLowerCase();

    const entryDate = date ? date.trim() : new Date().toISOString().split('T')[0];
    const orderQty = parseFloat(qty) || 1;
    const rate = parseFloat(unit_cost) || 0;
    const totalCost = +(orderQty * rate).toFixed(2);

    const nextId = (db.data.autoInc.maintenance_consumables = (db.data.autoInc.maintenance_consumables || 1) + 1);
    const consumableNo = `CONS-${new Date().getFullYear()}-${String(nextId).padStart(4, '0')}`;

    const newConsumable = {
      id: nextId,
      consumable_no: consumableNo,
      branch: effectiveBranch,
      date: entryDate,
      machine_id: machine ? machine.id : null,
      machine_tag: tagTrim,
      machine_name: mName,
      machine_make: mMake,
      machine_location: mLocation,
      part_code: (part_code || '').trim(),
      part_name: part_name.trim(),
      part_category: part_category || 'Mechanical',
      qty: orderQty,
      unit: (unit || 'NOS').toUpperCase(),
      unit_cost: rate,
      total_cost: totalCost,
      replaced_by: replaced_by && replaced_by.trim() ? replaced_by.trim() : (req.user.full_name || req.user.username),
      logged_by_role: req.user.role,
      remarks: remarks ? remarks.trim() : '',
      created_at: new Date().toISOString()
    };

    if (!db.data.maintenance_consumables) db.data.maintenance_consumables = [];
    db.data.maintenance_consumables.push(newConsumable);

    // Update machine total spent and last maintenance date
    if (machine) {
      machine.maintenance_spent = +(machine.maintenance_spent || 0) + totalCost;
      machine.last_maintenance = entryDate;
    }

    // Auto-deduct stock from spare parts catalog if matching part exists
    if (db.data.maintenance_spare_parts_catalog) {
      const catItem = db.data.maintenance_spare_parts_catalog.find(c =>
        (c.code && part_code && c.code.toUpperCase() === part_code.trim().toUpperCase()) ||
        (c.name && c.name.toLowerCase() === part_name.trim().toLowerCase())
      );
      if (catItem) {
        catItem.stock_qty = Math.max(0, (catItem.stock_qty || 0) - orderQty);
      }
    }

    db.saveData();

    createMaintenanceAlert(
      effectiveBranch,
      'consumable_replaced',
      `🛢️ Consumable / Part Replaced: ${newConsumable.part_name} on Machine ${tagTrim} (${mName})`,
      { tag_number: tagTrim, consumable_no: consumableNo, part_name: newConsumable.part_name }
    );

    res.status(201).json({
      success: true,
      message: `Consumable entry ${consumableNo} saved successfully!`,
      consumable: newConsumable
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/machine-maintenance/consumables/:id
router.delete('/consumables/:id', auth, requireMaintenanceEntry, (req, res) => {
  try {
    if (!db.data.maintenance_consumables) db.data.maintenance_consumables = [];
    const id = parseInt(req.params.id);
    const idx = (db.data.maintenance_consumables || []).findIndex(c => c.id === id);
    if (idx === -1) {
      return res.status(404).json({ error: 'Consumable entry not found' });
    }
    const removed = db.data.maintenance_consumables.splice(idx, 1)[0];
    db.saveData();
    res.json({ success: true, message: 'Consumable entry deleted', removed });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;

