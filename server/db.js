const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');

const DATA_FILE = path.join(__dirname, 'data.json');

// Initial structure
let data = {
  users: [],
  projects: [],
  notifications: [],
  power_grants: [],
  purchase_po: [],
  purchase_wo: [],
  purchase_igr: [],
  purchase_bpr: [],
  rate_enquiries: [],
  consumption_entries: [],
  admin_authority: null,
  autoInc: { users: 1, projects: 1, notifications: 1, power_grants: 1, purchase_po: 1, purchase_wo: 1, purchase_igr: 1, purchase_bpr: 1, rate_enquiries: 1, consumption_entries: 1 }
};

const DEFAULT_PASSWORDS = {
  'gate': 'camduct@2024',
  'admin': 'admin@2024',
  'manager_maalur': 'mgr_maalur@24',
  'manager_haryana': 'mgr_haryana@24',
  'plan_maalur': 'plan@24',
  'purchase_maalur': 'purchase@24',
  'consume_maalur': 'consume@24',
  'dispatch_maalur': 'dispatch@24',
  'accounts_maalur': 'accounts@24',
  'maintainance_maalur': 'maintainance@24',
  'maintenance_maalur': 'maintainance@24',
  'maintainance': 'maintainance@24',
  'maintenance': 'maintainance@24',
  'security_maalur': 'security@24',
  'ehs': 'EHS@24',
  'EHS': 'EHS@24',
  'ehs_maalur': 'EHS@24',
  'ehs_haryana': 'EHS@24h',
  'opadmin_maalur': 'opadmin@24',
  'operation_maalur': 'operation@24',
  'opadmin': 'opadmin@24',
  'operation': 'operation@24',
  'operation_admin': 'opadmin@24',
  'plan_haryana': 'plan@24h',
  'purchase_haryana': 'purchase@24h',
  'consume_haryana': 'consume@24h',
  'dispatch_haryana': 'dispatch@24h',
  'accounts_haryana': 'accounts@24h',
  'maintainance_haryana': 'maintainance@24h',
  'maintenance_haryana': 'maintainance@24h',
  'security_haryana': 'security@24h',
  'opadmin_haryana': 'opadmin@24h',
  'operation_haryana': 'operation@24h'
};

// Load data if exists
if (fs.existsSync(DATA_FILE)) {
  try {
    const raw = fs.readFileSync(DATA_FILE, 'utf-8');
    data = JSON.parse(raw);
    if (!data.purchase_po) data.purchase_po = [];
    if (!data.purchase_wo) data.purchase_wo = [];
    if (!data.purchase_igr) data.purchase_igr = [];
    if (!data.purchase_bpr) data.purchase_bpr = [];
    if (!data.rate_enquiries) data.rate_enquiries = [];
    if (!data.consumption_entries) data.consumption_entries = [];
    if (!data.autoInc) data.autoInc = { users: 1, projects: 1, notifications: 1, power_grants: 1, purchase_po: 1, purchase_wo: 1, purchase_igr: 1, purchase_bpr: 1, rate_enquiries: 1, consumption_entries: 1 };
    if (!data.autoInc.purchase_po) data.autoInc.purchase_po = 1;
    if (!data.autoInc.purchase_wo) data.autoInc.purchase_wo = 1;
    if (!data.autoInc.purchase_igr) data.autoInc.purchase_igr = 1;
    if (!data.autoInc.purchase_bpr) data.autoInc.purchase_bpr = 1;
    if (!data.autoInc.rate_enquiries) data.autoInc.rate_enquiries = 1;
    if (!data.autoInc.consumption_entries) data.autoInc.consumption_entries = 1;
    if (!data.dispatches) data.dispatches = [];
    if (!data.archived_projects) data.archived_projects = [];
    if (!data.autoInc.dispatches) data.autoInc.dispatches = 1;
    if (!data.ehs_incidents) data.ehs_incidents = [];
    if (!data.ehs_audits) data.ehs_audits = [];
    if (!data.ehs_waste) data.ehs_waste = [];
    if (!data.ehs_trainings) data.ehs_trainings = [];
    if (!data.autoInc.ehs_incidents) data.autoInc.ehs_incidents = 1;
    if (!data.autoInc.ehs_audits) data.autoInc.ehs_audits = 1;
    if (!data.autoInc.ehs_waste) data.autoInc.ehs_waste = 1;
    if (!data.autoInc.ehs_trainings) data.autoInc.ehs_trainings = 1;
    if (!data.accounts_billing) data.accounts_billing = [];
    if (!data.accounts_receivable) data.accounts_receivable = [];
    if (!data.accounts_received) data.accounts_received = [];
    if (!data.accounts_paid) data.accounts_paid = [];
    if (!data.uploaded_tally_sheets) data.uploaded_tally_sheets = [];
    if (!data.accounts_payable) data.accounts_payable = [];
    
    // Ensure plain_password field exists for existing users
    if (Array.isArray(data.users)) {
      data.users.forEach(u => {
        if (!u.plain_password) {
          u.plain_password = DEFAULT_PASSWORDS[u.username] || '';
        }
      });
      const hasMaintMaalur = data.users.some(u => u.username === 'maintainance_maalur');
      if (!hasMaintMaalur) {
        const id = data.autoInc.users++;
        data.users.push({
          id,
          username: 'maintainance_maalur',
          password: bcrypt.hashSync('maintainance@24', 10),
          role: 'maintainance',
          branch: 'maalur',
          full_name: 'Maintainance - Maalur',
          plain_password: 'maintainance@24',
          created_at: new Date().toISOString()
        });
      }
      const hasMaintHaryana = data.users.some(u => u.username === 'maintainance_haryana');
      if (!hasMaintHaryana) {
        const id = data.autoInc.users++;
        data.users.push({
          id,
          username: 'maintainance_haryana',
          password: bcrypt.hashSync('maintainance@24h', 10),
          role: 'maintainance',
          branch: 'haryana',
          full_name: 'Maintainance - Haryana',
          plain_password: 'maintainance@24h',
          created_at: new Date().toISOString()
        });
      }

      // Ensure Operation and Administration accounts and aliases exist
      const opUsers = [
        { username: 'opadmin_maalur', password: 'opadmin@24', role: 'operation_admin', branch: 'maalur', full_name: 'Operation & Administration - Maalur' },
        { username: 'operation_maalur', password: 'operation@24', role: 'operation_admin', branch: 'maalur', full_name: 'Operation & Administration - Maalur' },
        { username: 'opadmin', password: 'opadmin@24', role: 'operation_admin', branch: 'maalur', full_name: 'Operation & Administration - Maalur' },
        { username: 'operation', password: 'operation@24', role: 'operation_admin', branch: 'maalur', full_name: 'Operation & Administration - Maalur' },
        { username: 'operation_admin', password: 'opadmin@24', role: 'operation_admin', branch: 'maalur', full_name: 'Operation & Administration - Maalur' },
        { username: 'opadmin_haryana', password: 'opadmin@24h', role: 'operation_admin', branch: 'haryana', full_name: 'Operation & Administration - Haryana' },
        { username: 'operation_haryana', password: 'operation@24h', role: 'operation_admin', branch: 'haryana', full_name: 'Operation & Administration - Haryana' },
        { username: 'maintenance_maalur', password: 'maintainance@24', role: 'maintainance', branch: 'maalur', full_name: 'Maintainance - Maalur' },
        { username: 'maintenance_haryana', password: 'maintainance@24h', role: 'maintainance', branch: 'haryana', full_name: 'Maintainance - Haryana' },
        { username: 'maintainance', password: 'maintainance@24', role: 'maintainance', branch: 'maalur', full_name: 'Maintainance - Maalur' },
        { username: 'maintenance', password: 'maintainance@24', role: 'maintainance', branch: 'maalur', full_name: 'Maintainance - Maalur' },
      ];

      // Ensure EH&S users exist
      const ehsUsers = [
        { username: 'EHS', password: 'EHS@24', role: 'ehs', branch: 'maalur', full_name: 'Environment, Health & Safety (EH&S)' },
        { username: 'ehs', password: 'EHS@24', role: 'ehs', branch: 'maalur', full_name: 'Environment, Health & Safety (EH&S)' },
        { username: 'ehs_maalur', password: 'EHS@24', role: 'ehs', branch: 'maalur', full_name: 'EH&S - Maalur' },
        { username: 'ehs_haryana', password: 'EHS@24h', role: 'ehs', branch: 'haryana', full_name: 'EH&S - Haryana' },
      ];

      let anyNew = false;
      for (const op of opUsers) {
        if (!data.users.some(u => u.username.toLowerCase() === op.username.toLowerCase())) {
          const id = data.autoInc.users++;
          data.users.push({
            id,
            username: op.username,
            password: bcrypt.hashSync(op.password, 10),
            role: op.role,
            branch: op.branch,
            full_name: op.full_name,
            plain_password: op.password,
            created_at: new Date().toISOString()
          });
          anyNew = true;
        }
      }

      for (const eu of ehsUsers) {
        if (!data.users.some(u => u.username.toLowerCase() === eu.username.toLowerCase())) {
          const id = data.autoInc.users++;
          data.users.push({
            id,
            username: eu.username,
            password: bcrypt.hashSync(eu.password, 10),
            role: eu.role,
            branch: eu.branch,
            full_name: eu.full_name,
            plain_password: eu.password,
            created_at: new Date().toISOString()
          });
          anyNew = true;
        }
      }
      if (anyNew) {
        fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), 'utf-8');
      }
    }

    // Sanitize purchase_igr entries
    data.purchase_igr.forEach(item => {
      if (!item.created_at) item.created_at = item.date ? new Date(item.date).toISOString() : new Date().toISOString();
      if (item.is_unlocked === undefined) item.is_unlocked = false;
      if (item.edit_requested === undefined) item.edit_requested = false;
    });

    // Sanitize purchase_bpr entries
    data.purchase_bpr.forEach(item => {
      if (!item.created_at) item.created_at = item.date ? new Date(item.date).toISOString() : new Date().toISOString();
      if (item.is_unlocked === undefined) item.is_unlocked = false;
      if (item.edit_requested === undefined) item.edit_requested = false;
    });

    // Sanitize projects: add location lock fields
    data.projects.forEach(p => {
      if (p.location_edit_requested === undefined) p.location_edit_requested = false;
      if (p.location_unlocked_at === undefined) p.location_unlocked_at = null;
      if (p.is_completed === undefined) p.is_completed = false;
      if (p.completion_status === undefined) p.completion_status = p.is_completed ? 'completed' : 'in_progress';
    });

    // Ensure purchase_materials is separated by branch
    const seedPath = path.join(__dirname, 'materials_seed.json');
    let seedData = { raw_materials: [], consumable_items: [], electric_materials: [], tools: [] };
    if (fs.existsSync(seedPath)) {
      try {
        seedData = JSON.parse(fs.readFileSync(seedPath, 'utf8'));
      } catch (e) {
        console.error('Error reading materials seed:', e);
      }
    }

    function makeFreshBranch(seed) {
      const clone = JSON.parse(JSON.stringify(seed));
      ['raw_materials', 'consumable_items', 'electric_materials', 'tools'].forEach(cat => {
        if (Array.isArray(clone[cat])) {
          clone[cat].forEach(item => { item.qty = 0; });
        }
      });
      return clone;
    }

    if (!data.purchase_materials || Array.isArray(data.purchase_materials)) {
      data.purchase_materials = {
        maalur: JSON.parse(JSON.stringify(seedData)),
        haryana: makeFreshBranch(seedData)
      };
    } else if (data.purchase_materials.raw_materials) {
      const oldMat = JSON.parse(JSON.stringify(data.purchase_materials));
      data.purchase_materials = {
        maalur: oldMat,
        haryana: makeFreshBranch(seedData)
      };
    }

    if (!data.purchase_materials.maalur || !data.purchase_materials.maalur.raw_materials) {
      data.purchase_materials.maalur = JSON.parse(JSON.stringify(seedData));
    }
    if (!data.purchase_materials.haryana || !data.purchase_materials.haryana.raw_materials) {
      data.purchase_materials.haryana = makeFreshBranch(seedData);
    }

    // Seed initial EHS operational data if empty
    if (!data.ehs_incidents || data.ehs_incidents.length === 0) {
      data.ehs_incidents = [
        {
          id: 1,
          incident_no: 'EHS-INC-2024-0001',
          incident_date: '2024-10-14',
          incident_time: '11:30 AM',
          location: 'Ground Floor - CNC Plasma Cutting Table 1',
          type: 'Near Miss',
          severity: 'Low',
          person_involved: 'Plasma Machine Operator',
          description: 'Flash shield latch was loose; operator immediately shut off torch and retightened safety shield clamp before cutting resumed.',
          immediate_action: 'Secured safety latch and inspected all plasma cutting table interlocks.',
          capa: 'Added secondary lock washer on torch shield fasteners and reviewed in daily toolbox talk.',
          status: 'Closed',
          branch: 'maalur',
          reported_by: 'Safety Officer',
          created_at: '2024-10-14T11:35:00.000Z'
        },
        {
          id: 2,
          incident_no: 'EHS-INC-2024-0002',
          incident_date: '2024-10-22',
          incident_time: '03:15 PM',
          location: '1st Floor - Lockformer Flanging & Bending Zone',
          type: 'First Aid',
          severity: 'Low',
          person_involved: 'Fabrication Technician',
          description: 'Minor superficial skin scratch on forearm while handling 1.2mm GI duct sheet edge.',
          immediate_action: 'First aid treatment administered with antiseptic and sterile bandaging. No lost time.',
          capa: 'Level 5 cut-resistant arm sleeves mandated for all flanging and bending operators.',
          status: 'Closed',
          branch: 'maalur',
          reported_by: 'Shop Floor Lead',
          created_at: '2024-10-22T15:20:00.000Z'
        }
      ];
      data.autoInc.ehs_incidents = 3;
    }

    if (!data.ehs_audits || data.ehs_audits.length === 0) {
      data.ehs_audits = [
        {
          id: 1,
          audit_no: 'EHS-AUD-2024-0001',
          audit_date: '2024-11-01',
          auditor_name: 'Suresh R. (EH&S Inspector)',
          shift: 'General Shift',
          area_inspected: 'Complete Factory Floor (Ground & 1st Floor)',
          total_checkpoints: 10,
          passed_checkpoints: 10,
          score_percent: 100,
          status: 'Passed',
          general_remarks: 'All emergency stops, PPE adherence, and aisle clearances verified compliant.',
          items: [
            { checkpoint: 'PPE Compliance: Eye goggles, cut-resistant gloves & safety shoes worn by all operators', pass: true, remarks: '100% compliant' },
            { checkpoint: 'Machine Emergency Stops & Interlocks tested functional on all 65 machines', pass: true, remarks: 'All cables and buttons operational' },
            { checkpoint: 'Fire Extinguishers accessible with valid inspection seal and unobstructed egress', pass: true, remarks: 'Extinguishers inspected and tagged' },
            { checkpoint: 'Overhead Crane Rigging & Hoists inspected for sling wear or distortion', pass: true, remarks: 'Slings in good condition' },
            { checkpoint: 'Electrical Panels closed, locked and free from dangling cables', pass: true, remarks: 'Main breaker doors secure' },
            { checkpoint: 'Fume Extraction Hoods on Plasma cutting tables operating at rated airflow', pass: true, remarks: 'Exhaust filters clean' },
            { checkpoint: 'Chemical & Sealant Storage cabinets labeled and spill trays empty', pass: true, remarks: 'Duct sealants properly segregated' },
            { checkpoint: 'Aisles & Walkways free of sheet metal scrap or trip hazards', pass: true, remarks: 'Scrap bins placed and utilized' },
            { checkpoint: 'First Aid Station fully stocked with bandages and eye-wash solution', pass: true, remarks: 'Kits audited and sealed' },
            { checkpoint: 'Caution & Safety Warning Signs illuminated and visible', pass: true, remarks: 'Signage intact across both floors' }
          ],
          branch: 'maalur',
          created_by: 'EHS',
          created_at: '2024-11-01T10:00:00.000Z'
        }
      ];
      data.autoInc.ehs_audits = 2;
    }

    if (!data.ehs_waste || data.ehs_waste.length === 0) {
      data.ehs_waste = [
        {
          id: 1,
          disposal_no: 'EHS-ENV-2024-0001',
          disposal_date: '2024-10-28',
          category: 'Metal Scrap',
          material_name: 'GI Sheet Metal Cut-Piece Scrap',
          quantity: 1450,
          unit: 'Kg',
          recycling_vendor: 'Karnataka Metal Recyclers Corp',
          manifest_no: 'KMR-DSP-8821',
          remarks: 'Baled and dispatched for certified re-melting.',
          branch: 'maalur',
          logged_by: 'EHS',
          created_at: '2024-10-28T14:30:00.000Z'
        }
      ];
      data.autoInc.ehs_waste = 2;
    }

    if (!data.ehs_trainings || data.ehs_trainings.length === 0) {
      data.ehs_trainings = [
        {
          id: 1,
          training_no: 'EHS-TRN-2024-0001',
          training_date: '2024-11-04',
          topic: 'Safe Handling of Galvanized Iron Sheet Coils & Pinch-Point Hazard Prevention',
          trainer: 'Ramesh Kumar (EH&S Lead)',
          shift: 'Morning Shift',
          attendees_count: 22,
          summary: 'Trained operators on glove ratings, sheet edge handling, and crane sling balancing.',
          action_points: 'Mandatory glove spot checks implemented at the start of each production shift.',
          branch: 'maalur',
          logged_by: 'EHS',
          created_at: '2024-11-04T09:00:00.000Z'
        }
      ];
      data.autoInc.ehs_trainings = 2;
    }

    // Always clear admin_authority on server start — must be granted fresh each session
    data.admin_authority = null;
    saveData();
  } catch (e) {
    console.error('Error loading data.json:', e);
  }
}

// Clean up any corrupt status or branch values in existing projects
if (data.projects) {
  let dirty = false;
  data.projects.forEach(p => {
    if (!['pending', 'approved', 'rejected', 'revised'].includes(p.status)) {
      p.status = 'pending';
      dirty = true;
    }
    if (p.branch) {
      const lower = p.branch.toLowerCase();
      if (p.branch !== lower) { p.branch = lower; dirty = true; }
    } else {
      p.branch = 'maalur';
      dirty = true;
    }
  });
  if (dirty) saveData();
}

function saveData() {
  if (Array.isArray(data.notifications) && data.notifications.length > 500) {
    data.notifications = data.notifications.slice(-500);
  }
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), 'utf-8');
}

// ─── Query Engine Mock matching SQLite interface ──────────────────────────

const db = {
  prepare(sql) {
    const cleanSql = sql.replace(/\s+/g, ' ').trim();

    return {
      get(...args) {
        const rows = executeQuery(cleanSql, args);
        return rows[0] || undefined;
      },
      all(...args) {
        return executeQuery(cleanSql, args);
      },
      run(...args) {
        return executeMutation(cleanSql, args);
      }
    };
  },
  exec(sql) {
    // Schema creation — noop
  }
};

function autoCleanupNotifications() {
  if (!data.notifications || data.notifications.length === 0) return;
  const now = Date.now();
  const initialLength = data.notifications.length;

  const validityDurations = {
    '1day': 24 * 60 * 60 * 1000,
    '3day': 3 * 24 * 60 * 60 * 1000,
    '5day': 5 * 24 * 60 * 60 * 1000,
    '1week': 7 * 24 * 60 * 60 * 1000,
    '1month': 30 * 24 * 60 * 60 * 1000,
    '1year': 365 * 24 * 60 * 60 * 1000,
  };

  data.notifications = data.notifications.filter(n => {
    // Custom notifications with explicit expires_at
    if (n.expires_at) {
      return new Date(n.expires_at).getTime() > now;
    }
    // Custom notifications with validity
    if (n.validity && validityDurations[n.validity]) {
      const exp = new Date(n.created_at).getTime() + validityDurations[n.validity];
      return exp > now;
    }
    // Usual / system notifications: automatically deleted after 24 hours
    const age = now - new Date(n.created_at).getTime();
    return age < 24 * 60 * 60 * 1000;
  });

  if (data.notifications.length !== initialLength) {
    saveData();
  }
}

// Initial cleanup and periodic cleanup every minute
autoCleanupNotifications();
setInterval(autoCleanupNotifications, 60000).unref();

function executeQuery(sql, args) {
  // Users queries
  if (sql.includes('FROM users WHERE username = ? AND role != ?')) {
    const [rawUsername, role] = args;
    const cleanU = (rawUsername || '').trim().toLowerCase();

    // 1. Direct or case-insensitive match
    let match = data.users.find(u => (u.username || '').toLowerCase() === cleanU && u.role !== role);
    if (match) return [match];

    // 2. OpAdmin aliases
    if (['opadmin', 'operation', 'operation_admin', 'op_admin', 'operationadmin', 'operation and administration'].includes(cleanU)) {
      match = data.users.find(u => u.username === 'opadmin_maalur' || u.username === 'opadmin');
      if (match) return [match];
    }

    // 3. Maintenance aliases
    if (['maintainance', 'maintenance', 'maint', 'machine_maintenance'].includes(cleanU)) {
      match = data.users.find(u => u.username === 'maintainance_maalur' || u.username === 'maintainance');
      if (match) return [match];
    }

    // 4. EH&S aliases
    if (['ehs', 'eh&s', 'eh_s', 'safety'].includes(cleanU)) {
      match = data.users.find(u => (u.username || '').toLowerCase() === 'ehs' || (u.username || '').toLowerCase() === 'ehs_maalur');
      if (match) return [match];
    }

    return [];
  }
  if (sql.includes('FROM users WHERE id = ?')) {
    const [id] = args;
    return data.users.filter(u => u.id == id);
  }
  if (sql.includes('COUNT(*) as c FROM users')) {
    return [{ c: data.users.length }];
  }
  // Branch-filtered users query (for manager users view)
  if (sql.includes('FROM users WHERE role != \'gate\' AND branch = ?')) {
    const [branch] = args;
    const branchLower = (branch || '').toLowerCase();
    const ROLE_ORDER = ['manager', 'planning', 'purchase', 'consumption', 'dispatch', 'accounts', 'maintainance', 'maintenance', 'security', 'ehs'];
    return data.users
      .filter(u => u.role !== 'gate' && (u.branch || '').toLowerCase() === branchLower)
      .map(u => ({ ...u, plain_password: u.plain_password || DEFAULT_PASSWORDS[u.username] || '' }))
      .sort((a, b) => {
        const idxA = ROLE_ORDER.indexOf((a.role || '').toLowerCase());
        const idxB = ROLE_ORDER.indexOf((b.role || '').toLowerCase());
        if (idxA !== -1 && idxB !== -1) return idxA - idxB;
        if (idxA !== -1) return -1;
        if (idxB !== -1) return 1;
        return (a.role || '').localeCompare(b.role || '');
      });
  }
  if (sql.includes('FROM users')) {
    return [...data.users.filter(u => u.role !== 'gate')]
      .map(u => ({ ...u, plain_password: u.plain_password || DEFAULT_PASSWORDS[u.username] || '' }))
      .sort((a,b) => (a.branch || '').localeCompare(b.branch || ''));
  }

  // admin_authority queries
  if (sql.includes('FROM admin_authority')) {
    return data.admin_authority ? [data.admin_authority] : [];
  }

  // Power Grants queries — must come BEFORE the generic 'FROM users' check below
  if (sql.includes('FROM power_grants pg LEFT JOIN users u')) {
    return data.power_grants.map(pg => {
      const u = data.users.find(usr => usr.id == pg.granted_by);
      return { ...pg, granted_by_name: u ? u.full_name : null };
    });
  }
  if (sql.includes('FROM power_grants')) {
    const role = args[0];
    const branch = args[1];
    const dept = args[2];
    return data.power_grants.filter(p => {
      const roleMatch = !role || (p.granted_to_role || '').toLowerCase() === (role || '').toLowerCase();
      const branchMatch = !branch || (p.granted_branch || '').toLowerCase() === (branch || '').toLowerCase();
      const deptMatch = !dept || (p.granted_dept || '').toLowerCase() === (dept || '').toLowerCase();
      return roleMatch && branchMatch && deptMatch;
    });
  }

  // Projects queries: Single project lookup
  if (sql.includes('FROM projects') && (sql.includes('WHERE p.id = ?') || sql.includes('WHERE id = ?'))) {
    const id = args[0];
    const p = data.projects.find(x => x.id == id);
    if (!p) return [];
    const sub = data.users.find(u => u.id == p.submitted_by);
    const rev = data.users.find(u => u.id == p.reviewed_by);
    return [{ ...p, submitted_by_name: sub ? sub.full_name : null, reviewed_by_name: rev ? rev.full_name : null }];
  }
  if (sql.includes('FROM projects WHERE job_no = ?')) {
    const [job_no, branch] = args;
    return data.projects.filter(p => p.job_no === job_no && (!branch || p.branch.toLowerCase() === branch.toLowerCase()));
  }
  if (sql.includes('FROM projects WHERE LOWER(branch) = LOWER(?) AND LOWER(project_name) = LOWER(?) AND LOWER(place) = LOWER(?)')) {
    const [branch, project_name, place] = args;
    return data.projects.filter(p =>
      p.branch.toLowerCase() === branch.toLowerCase() &&
      (p.project_name || '').toLowerCase() === project_name.toLowerCase() &&
      (p.place || '').toLowerCase() === place.toLowerCase()
    );
  }

  // Projects queries: Single project lookup by ID, pattern matching, or List projects
  if (sql.includes('FROM projects')) {
    let list = [...data.projects];

    if (sql.includes('job_no LIKE') || sql.includes('LIKE')) {
      const pattern = (args[0] || '').replace(/%/g, '');
      const branchArg = args.find(a => typeof a === 'string' && (a.toLowerCase() === 'maalur' || a.toLowerCase() === 'haryana'));
      return list.filter(p => {
        const matchPattern = p.job_no && p.job_no.startsWith(pattern);
        const matchBranch = !branchArg || (p.branch || '').toLowerCase() === branchArg.toLowerCase();
        return matchPattern && matchBranch;
      });
    }

    if (sql.includes('LOWER(project_name)') && sql.includes('LOWER(place)')) {
      const [branch, projName, place] = args;
      const found = list.find(p =>
        (p.branch || '').toLowerCase() === (branch || '').toLowerCase() &&
        (p.project_name || '').toLowerCase() === (projName || '').toLowerCase() &&
        (p.place || '').toLowerCase() === (place || '').toLowerCase()
      );
      return found || null;
    }

    if (sql.includes('WHERE p.id = ?') || sql.includes('WHERE id = ?') || sql.includes('p.id = ?')) {
      const idArg = args[0];
      list = list.filter(p => String(p.id) === String(idArg));
    } else {
      // Branch filter check
      const branchArg = args.find(a => typeof a === 'string' && (a.toLowerCase() === 'maalur' || a.toLowerCase() === 'haryana'));
      if (branchArg && (sql.includes('branch') || sql.includes('LOWER'))) {
        list = list.filter(p => (p.branch || '').toLowerCase() === branchArg.toLowerCase());
      }

      // Date range filter check
      if (sql.includes('WHERE 1=1')) {
        let paramIdx = 0;
        if (sql.includes('p.created_at >= ?')) { list = list.filter(p => p.created_at >= args[paramIdx++]); }
        if (sql.includes('p.created_at <= ?')) { list = list.filter(p => p.created_at <= args[paramIdx++]); }
        if (branchArg) { list = list.filter(p => (p.branch || '').toLowerCase() === branchArg.toLowerCase()); }
      }
    }

    list.sort((a,b) => new Date(b.created_at) - new Date(a.created_at));
    return list.map(p => {
      const sub = data.users.find(u => u.id == p.submitted_by);
      const rev = data.users.find(u => u.id == p.reviewed_by);
      return { ...p, submitted_by_name: sub ? sub.full_name : null, reviewed_by_name: rev ? rev.full_name : null };
    });
  }

  // Notifications queries
  if (sql.includes('FROM notifications')) {
    autoCleanupNotifications();

    if (sql.includes('sender_id = ?')) {
      const senderId = args[0];
      return data.notifications
        .filter(n => n.sender_id == senderId)
        .sort((a,b) => new Date(b.created_at) - new Date(a.created_at));
    }

    let userId = null;
    let userRole = null;
    let userBranch = null;

    if (args.length === 3) {
      [userId, userRole, userBranch] = args;
    } else if (args.length === 2) {
      [userRole, userBranch] = args;
    } else if (args.length === 1) {
      if (typeof args[0] === 'number') userId = args[0];
      else userRole = args[0];
    }

    return data.notifications
      .filter(n => {
        // Direct target to this user ID
        if (userId && n.target_user_id == userId) return true;

        // Broadcast notifications (target_user_id === 'all' or role === 'all')
        if (n.target_user_id === 'all' || n.role === 'all') {
          if (n.branch) {
            if (userRole === 'admin') return true;
            if (userBranch && (userBranch || '').toLowerCase() === (n.branch || '').toLowerCase()) return true;
            return false;
          }
          return true;
        }

        // Strict role-targeted system notification (only matched by exact role & branch)
        if (n.strict_role) {
          if (!userRole || n.role !== userRole) return false;
          if (!n.branch || !userBranch || (userBranch || '').toLowerCase() === (n.branch || '').toLowerCase()) {
            return true;
          }
          return false;
        }

        // Admin role sees all notifications (from all departments and alerts)
        if (userRole === 'admin' || (!userRole && sql.includes("role = 'admin'"))) {
          if (!userBranch || !n.branch || (n.branch || '').toLowerCase() === (userBranch || '').toLowerCase()) {
            return true;
          }
        }

        // Manager role sees all notifications in manager's branch (from all departments and alerts)
        if (userRole === 'manager') {
          if (!n.branch || !userBranch || (n.branch || '').toLowerCase() === (userBranch || '').toLowerCase()) {
            return true;
          }
        }

        // Matching system notification role and branch
        if (n.role && userRole && n.role === userRole) {
          if (!n.branch || !userBranch || (n.branch || '').toLowerCase() === (userBranch || '').toLowerCase()) {
            return true;
          }
        }
        return false;
      })
      .sort((a,b) => new Date(b.created_at) - new Date(a.created_at))
      .slice(0, 150);
  }

  return [];
}

function executeMutation(sql, args) {
  const now = new Date().toISOString();

  // Users insert
  if (sql.includes('INSERT INTO users')) {
    const id = data.autoInc.users++;
    let user;
    if (sql.includes('VALUES (@username')) {
      const obj = args[0];
      user = { id, ...obj, created_at: now };
    } else {
      const [username, password, role, branch, full_name, plain_password] = args;
      user = { id, username, password, role, branch, full_name, plain_password: plain_password || '', created_at: now };
    }
    data.users.push(user);
    saveData();
    return { lastInsertRowid: id };
  }

  // Users delete
  if (sql.includes('DELETE FROM users WHERE id = ?')) {
    const id = args[0];
    data.users = data.users.filter(u => u.id != id);
    saveData();
    return { changes: 1 };
  }

  // Users password update
  if (sql.includes('UPDATE users SET password = ? WHERE id = ?')) {
    const [password, id] = args;
    const u = data.users.find(x => x.id == id);
    if (u) {
      u.password = password;
    }
    saveData();
    return { changes: 1 };
  }

  // Projects insert
  if (sql.includes('INSERT INTO projects')) {
    const id = data.autoInc.projects++;
    let job_no, otf, branch, customer_name, customer_type, project_name, place, zone, location, po_quantity, po_items, drawing_path, drawing_name, status, submitted_by;
    
    if (sql.includes('otf')) {
      [job_no, otf, branch, customer_name, customer_type, project_name, place, zone, location, po_quantity, po_items, drawing_path, drawing_name, status, submitted_by] = args;
    } else if (args.length === 14) {
      [job_no, branch, customer_name, customer_type, project_name, place, zone, location, po_quantity, po_items, drawing_path, drawing_name, status, submitted_by] = args;
    } else if (args.length === 13) {
      [job_no, branch, customer_name, customer_type, project_name, place, location, po_quantity, po_items, drawing_path, drawing_name, status, submitted_by] = args;
      zone = null;
    } else if (sql.includes('po_items')) {
      [job_no, branch, customer_name, po_quantity, po_items, drawing_path, drawing_name, status, submitted_by] = args;
      zone = null;
    } else {
      [job_no, branch, customer_name, po_quantity, drawing_path, drawing_name, status, submitted_by] = args;
      zone = null;
    }

    const project = {
      id,
      job_no,
      otf: otf || null,
      branch: (branch || 'maalur').toLowerCase(),
      customer_name,
      customer_type: customer_type || (customer_name && customer_name.toLowerCase() === 'knnd' ? 'knnd' : 'others'),
      project_name: project_name || null,
      place: place || null,
      zone: zone || null,
      location: location || null,
      po_quantity: Number(po_quantity) || 0,
      po_items: po_items || null,
      drawing_path: drawing_path || null,
      drawing_name: drawing_name || null,
      status: status || 'pending',
      revise_remark: null,
      billing_items: null,
      insulation_items: null,
      submitted_by: Number(submitted_by),
      reviewed_by: null,
      created_at: now,
      updated_at: now
    };
    data.projects.push(project);
    saveData();
    return { lastInsertRowid: id };
  }

  // Projects review update (Admin action: approved/rejected/revised)
  if (sql.includes('UPDATE projects SET status = ?') && sql.includes('reviewed_by = ?')) {
    const [status, remark, reviewed_by, id] = args;
    const p = data.projects.find(x => x.id == id);
    if (p) {
      p.status = status;
      p.revise_remark = remark;
      p.reviewed_by = reviewed_by;
      p.updated_at = now;
    }
    saveData();
    return { changes: 1 };
  }

  // Projects revision resubmit update (Planning re-upload & resubmit)
  if (sql.includes('UPDATE projects SET job_no = ?') || (sql.includes('UPDATE projects SET') && sql.includes('is_revised'))) {
    const id = args[args.length - 1];
    let job_no, otf, customer_name, customer_type;
    if (sql.includes('otf = ?')) {
      [job_no, otf, customer_name, customer_type, project_name, place, zone, location, po_quantity, po_items, drawing_path, drawing_name] = args;
    } else {
      [job_no, customer_name, customer_type, project_name, place, zone, location, po_quantity, po_items, drawing_path, drawing_name] = args;
    }
    const p = data.projects.find(x => x.id == id);
    if (p) {
      p.job_no = job_no;
      p.customer_name = customer_name;
      if (customer_type) p.customer_type = customer_type;
      p.project_name = project_name;
      p.place = place;
      p.zone = zone;
      p.location = location;
      p.po_quantity = Number(po_quantity) || 0;
      p.po_items = po_items;
      if (drawing_path) p.drawing_path = drawing_path;
      if (drawing_name) p.drawing_name = drawing_name;
      p.status = 'pending';
      p.is_revised = 1;
      p.revise_remark = null;
      p.updated_at = now;
    }
    saveData();
    return { changes: 1 };
  }


  // Projects quantities update (new JSON items format + summary fields)
  if (sql.includes('UPDATE projects SET billing_items = ?')) {
    const bi = args[0];
    const id = args[args.length - 1];
    const p = data.projects.find(x => x.id == id);
    if (p) {
      p.billing_items = bi;
      if (args.length >= 5) {
        p.billing_qty = args[1];
        p.billing_unit = args[2];
        p.billing_rate = args[3];
      }
      p.updated_at = now;
    }
    saveData();
    return { changes: 1 };
  }
  if (sql.includes('UPDATE projects SET insulation_items = ?')) {
    const ii = args[0];
    const id = args[args.length - 1];
    const p = data.projects.find(x => x.id == id);
    if (p) {
      p.insulation_items = ii;
      if (args.length >= 5) {
        p.insulation_qty = args[1];
        p.insulation_unit = args[2];
        p.insulation_rate = args[3];
      }
      p.updated_at = now;
    }
    saveData();
    return { changes: 1 };
  }

  // Projects quantities reset (unlock edit)
  if (sql.includes('UPDATE projects SET billing_items = NULL, billing_qty = NULL, billing_unit = NULL, billing_rate = NULL, insulation_items = NULL')) {
    const id = args[args.length - 1];
    const p = data.projects.find(x => x.id == id);
    if (p) {
      p.billing_items = null; p.billing_qty = null; p.billing_unit = null; p.billing_rate = null;
      p.insulation_items = null; p.insulation_qty = null; p.insulation_unit = null; p.insulation_rate = null;
      p.updated_at = now;
    }
    saveData();
    return { changes: 1 };
  }
  if (sql.includes('UPDATE projects SET billing_items = NULL, billing_qty = NULL, billing_unit = NULL, billing_rate = NULL') && !sql.includes('insulation')) {
    const id = args[args.length - 1];
    const p = data.projects.find(x => x.id == id);
    if (p) {
      p.billing_items = null; p.billing_qty = null; p.billing_unit = null; p.billing_rate = null;
      p.updated_at = now;
    }
    saveData();
    return { changes: 1 };
  }
  if (sql.includes('UPDATE projects SET insulation_items = NULL, insulation_qty = NULL, insulation_unit = NULL, insulation_rate = NULL')) {
    const id = args[args.length - 1];
    const p = data.projects.find(x => x.id == id);
    if (p) {
      p.insulation_items = null; p.insulation_qty = null; p.insulation_unit = null; p.insulation_rate = null;
      p.updated_at = now;
    }
    saveData();
    return { changes: 1 };
  }

  // Location-level edit lock flags
  if (sql.includes('UPDATE projects SET location_edit_requested = 1')) {
    const id = args[args.length - 1];
    const p = data.projects.find(x => x.id == id);
    if (p) { p.location_edit_requested = 1; p.updated_at = now; }
    saveData();
    return { changes: 1 };
  }
  if (sql.includes('UPDATE projects SET location_edit_requested = 0, location_unlocked_at')) {
    const [unlocked_at, id] = args;
    const p = data.projects.find(x => x.id == id);
    if (p) { p.location_edit_requested = 0; p.location_unlocked_at = unlocked_at; p.updated_at = now; }
    saveData();
    return { changes: 1 };
  }

  // Notifications insert
  if (sql.includes('INSERT INTO notifications')) {
    const id = data.autoInc.notifications++;
    let n;
    if (sql.includes('sender_id') || args.length >= 8) {
      const [sender_id, sender_name, target_user_id, target_user_name, role, branch, type, message, validity, expires_at] = args;
      n = { id, sender_id, sender_name, target_user_id, target_user_name, role, branch, type: type || 'custom', message, validity, expires_at, is_read: 0, created_at: now };
    } else if (sql.includes("VALUES ('admin'")) {
      const [message, project_id] = args;
      n = { id, role: 'admin', branch: null, type: 'planning', message, project_id, is_read: 0, created_at: now };
    } else if (sql.includes("VALUES ('manager'")) {
      const [branch, message, project_id] = args;
      n = { id, role: 'manager', branch: (branch || '').toLowerCase(), type: 'planning', message, project_id, is_read: 0, created_at: now };
    } else if (sql.includes("VALUES ('planning'")) {
      const [branch, message, project_id] = args;
      n = { id, role: 'planning', branch: (branch || '').toLowerCase(), type: 'review', message, project_id, is_read: 0, created_at: now };
    } else if (sql.includes("VALUES ('accounts'")) {
      const [branch, message, project_id] = args;
      n = { id, role: 'accounts', branch: (branch || '').toLowerCase(), type: 'planning', message, project_id, is_read: 0, created_at: now };
    } else {
      if (args.length === 3) {
        const [branch, message, project_id] = args;
        n = { id, role: 'system', branch: (branch || '').toLowerCase(), type: 'info', message, project_id, is_read: 0, created_at: now };
      } else {
        const [role, branch, type, message, project_id] = args;
        n = { id, role, branch, type, message, project_id, is_read: 0, created_at: now };
      }
    }
    if (n) data.notifications.push(n);
    saveData();
    return { lastInsertRowid: id };
  }

  // Notifications mark read
  if (sql.includes('UPDATE notifications SET is_read = 1 WHERE id = ?')) {
    const id = args[0];
    const n = data.notifications.find(x => x.id == id);
    if (n) n.is_read = 1;
    saveData();
    return { changes: 1 };
  }
  if (sql.includes("UPDATE notifications SET is_read = 1 WHERE role = 'admin'")) {
    data.notifications.filter(n => n.role === 'admin').forEach(n => n.is_read = 1);
    saveData();
    return { changes: 1 };
  }
  if (sql.includes('UPDATE notifications SET is_read = 1 WHERE role = ?')) {
    const [role, branch] = args;
    data.notifications.filter(n => n.role === role && (!n.branch || (n.branch || '').toLowerCase() === (branch || '').toLowerCase())).forEach(n => n.is_read = 1);
    saveData();
    return { changes: 1 };
  }

  // Power grants insert
  if (sql.includes('INSERT OR IGNORE INTO power_grants')) {
    const [granted_to_role, granted_branch, granted_dept, granted_by] = args;
    const exists = data.power_grants.some(pg => pg.granted_to_role === granted_to_role && pg.granted_branch === granted_branch && pg.granted_dept === granted_dept);
    if (!exists) {
      const id = data.autoInc.power_grants++;
      data.power_grants.push({ id, granted_to_role, granted_branch: (granted_branch || '').toLowerCase(), granted_dept, granted_by, created_at: now });
      saveData();
    }
    return { changes: 1 };
  }

  // Power grants delete
  if (sql.includes('DELETE FROM power_grants WHERE id = ?')) {
    const id = args[0];
    data.power_grants = data.power_grants.filter(pg => pg.id != id);
    saveData();
    return { changes: 1 };
  }

  // Admin authority — grant
  if (sql.includes('INSERT INTO admin_authority') || sql.includes('REPLACE INTO admin_authority')) {
    const [manager_id, manager_name, manager_role, branch, granted_at] = args;
    data.admin_authority = { manager_id, manager_name, manager_role, branch, granted_at };
    saveData();
    return { changes: 1 };
  }

  // Admin authority — revoke
  if (sql.includes('DELETE FROM admin_authority')) {
    data.admin_authority = null;
    saveData();
    return { changes: 1 };
  }

  return { changes: 0 };
}

// ─── Seed Users ─────────────────────────────────────────────────────────────
function seedUsers() {
  if (data.users.length > 0) return;

  const defaultUsers = [
    { username: 'gate',             password: 'camduct@2024',   role: 'gate',               branch: null,      full_name: 'Gate Access' },
    { username: 'admin',            password: 'admin@2024',     role: 'admin',              branch: null,      full_name: 'Admin / Owner' },
    { username: 'manager_maalur',   password: 'mgr_maalur@24',  role: 'manager',            branch: 'maalur',  full_name: 'Manager - Maalur' },
    { username: 'manager_haryana',  password: 'mgr_haryana@24', role: 'manager',            branch: 'haryana', full_name: 'Manager - Haryana' },
    { username: 'plan_maalur',      password: 'plan@24',        role: 'planning',           branch: 'maalur',  full_name: 'Planning - Maalur' },
    { username: 'purchase_maalur',  password: 'purchase@24',    role: 'purchase',           branch: 'maalur',  full_name: 'Purchase - Maalur' },
    { username: 'consume_maalur',   password: 'consume@24',     role: 'consumption',        branch: 'maalur',  full_name: 'Consumption - Maalur' },
    { username: 'dispatch_maalur',  password: 'dispatch@24',    role: 'dispatch',           branch: 'maalur',  full_name: 'Dispatch - Maalur' },
    { username: 'accounts_maalur',  password: 'accounts@24',    role: 'accounts',           branch: 'maalur',  full_name: 'Accounts - Maalur' },
    { username: 'maintainance_maalur', password: 'maintainance@24', role: 'maintainance', branch: 'maalur', full_name: 'Maintainance - Maalur' },
    { username: 'security_maalur',  password: 'security@24',    role: 'security',           branch: 'maalur',  full_name: 'Security - Maalur' },
    { username: 'EHS',              password: 'EHS@24',          role: 'ehs',                branch: 'maalur',  full_name: 'Environment, Health & Safety (EH&S)' },
    { username: 'plan_haryana',     password: 'plan@24h',       role: 'planning',           branch: 'haryana', full_name: 'Planning - Haryana' },
    { username: 'purchase_haryana', password: 'purchase@24h',   role: 'purchase',           branch: 'haryana', full_name: 'Purchase - Haryana' },
    { username: 'consume_haryana',  password: 'consume@24h',    role: 'consumption',        branch: 'haryana', full_name: 'Consumption - Haryana' },
    { username: 'dispatch_haryana', password: 'dispatch@24h',   role: 'dispatch',           branch: 'haryana', full_name: 'Dispatch - Haryana' },
    { username: 'accounts_haryana', password: 'accounts@24h',   role: 'accounts',           branch: 'haryana', full_name: 'Accounts - Haryana' },
    { username: 'maintainance_haryana', password: 'maintainance@24h', role: 'maintainance', branch: 'haryana', full_name: 'Maintainance - Haryana' },
    { username: 'security_haryana', password: 'security@24h',   role: 'security',           branch: 'haryana', full_name: 'Security - Haryana' },
    { username: 'ehs_haryana',      password: 'EHS@24h',         role: 'ehs',                branch: 'haryana', full_name: 'EH&S - Haryana' },
  ];

  for (const u of defaultUsers) {
    const id = data.autoInc.users++;
    const plain = u.password;
    u.password = bcrypt.hashSync(plain, 10);
    data.users.push({ id, ...u, plain_password: plain, created_at: new Date().toISOString() });
  }
  saveData();
  console.log('✅ Default users seeded to JSON database');
}

seedUsers();

db.data = data;
db.saveData = saveData;
db.DEFAULT_PASSWORDS = DEFAULT_PASSWORDS;

module.exports = db;
