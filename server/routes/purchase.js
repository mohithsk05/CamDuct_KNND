const express = require('express');
const router = express.Router();
const multer = require('multer');
const XLSX = require('xlsx-js-style');
const db = require('../db');
const auth = require('../middleware/auth');
const { getFinancialYear, isDateInFY } = require('../utils/financialYear');
const uploadAttendanceMem = multer({ storage: multer.memoryStorage() });
// Updated DB state sync - purchase_po reset

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

function getMonthNameFromDate(dateStr) {
  if (!dateStr) {
    return MONTH_NAMES[new Date().getMonth()];
  }
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) {
    return MONTH_NAMES[new Date().getMonth()];
  }
  return MONTH_NAMES[d.getMonth()];
}

function getEntryYear(item) {
  if (!item) return new Date().getFullYear();
  if (item.year && !isNaN(parseInt(item.year, 10))) {
    return parseInt(item.year, 10);
  }
  const dateStr = item.date || item.created_at;
  if (dateStr) {
    const s = String(dateStr).trim();
    const matchStart = s.match(/^(\d{4})/);
    if (matchStart) return parseInt(matchStart[1], 10);
    const matchEnd = s.match(/(\d{4})$/);
    if (matchEnd) return parseInt(matchEnd[1], 10);
    const matchAny = s.match(/(20\d{2}|21\d{2})/);
    if (matchAny) return parseInt(matchAny[1], 10);
    const d = new Date(s);
    if (!isNaN(d.getFullYear())) return d.getFullYear();
  }
  return new Date().getFullYear();
}

const EDIT_WINDOW_MS = 48 * 60 * 60 * 1000;

function capitalize(str) {
  if (!str) return '';
  return str.charAt(0).toUpperCase() + str.slice(1);
}

function isEntryEditable(entry, user) {
  if (!entry || !user) return false;
  if (user.role !== 'purchase') return false;
  if (entry.is_unlocked) return true;

  const createdTime = new Date(entry.created_at || entry.date).getTime();
  if (isNaN(createdTime)) return true;
  const ageMs = Date.now() - createdTime;
  return ageMs <= EDIT_WINDOW_MS;
}

function ensureDbCollections() {
  if (!db.data) db.data = {};
  if (!db.data.purchase_po) db.data.purchase_po = [];
  if (!db.data.purchase_wo) db.data.purchase_wo = [];
  if (!db.data.purchase_igr) db.data.purchase_igr = [];
  if (!db.data.purchase_bpr) db.data.purchase_bpr = [];
  if (!db.data.rate_enquiries) db.data.rate_enquiries = [];
  if (!db.data.purchase_attendance) db.data.purchase_attendance = [];
  if (!db.data.attendance_roster) db.data.attendance_roster = {};
  if (!db.data.notifications) db.data.notifications = [];
  if (!db.data.custom_suppliers) db.data.custom_suppliers = [];
  if (!db.data.custom_makes) db.data.custom_makes = [];
  if (!db.data.custom_raw_materials) db.data.custom_raw_materials = [];
  if (!db.data.autoInc) db.data.autoInc = {};
  if (!db.data.autoInc.purchase_po) db.data.autoInc.purchase_po = 1;
  if (!db.data.autoInc.purchase_wo) db.data.autoInc.purchase_wo = 1;
  if (!db.data.autoInc.purchase_igr) db.data.autoInc.purchase_igr = 1;
  if (!db.data.autoInc.purchase_bpr) db.data.autoInc.purchase_bpr = 1;
  if (!db.data.autoInc.rate_enquiries) db.data.autoInc.rate_enquiries = 1;
  if (!db.data.autoInc.purchase_attendance) db.data.autoInc.purchase_attendance = 1;
  if (!db.data.autoInc.notifications) db.data.autoInc.notifications = 1;

  const fs = require('fs');
  const path = require('path');
  const seedPath = path.join(__dirname, '../materials_seed.json');
  let seedData = { raw_materials: [], consumable_items: [], electric_materials: [], tools: [] };
  if (fs.existsSync(seedPath)) {
    try {
      seedData = JSON.parse(fs.readFileSync(seedPath, 'utf8'));
    } catch (e) {
      console.error('Failed to parse materials seed:', e);
    }
  }

  if (!db.data.purchase_materials || Array.isArray(db.data.purchase_materials)) {
    db.data.purchase_materials = {};
  }

  // If old structure had raw_materials at root level instead of branch-scoped:
  if (db.data.purchase_materials.raw_materials) {
    const oldMaterials = JSON.parse(JSON.stringify(db.data.purchase_materials));
    db.data.purchase_materials = {
      maalur: oldMaterials,
      haryana: JSON.parse(JSON.stringify(seedData))
    };
    db.saveData();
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

  ['maalur', 'haryana'].forEach(b => {
    if (!db.data.purchase_materials[b] || !db.data.purchase_materials[b].raw_materials || db.data.purchase_materials[b].raw_materials.length < 400 || !db.data.purchase_materials[b].tools || db.data.purchase_materials[b].tools.length < 85) {
      db.data.purchase_materials[b] = b === 'haryana' ? makeFreshBranch(seedData) : JSON.parse(JSON.stringify(seedData));
      db.saveData();
    }
  });

  // Explicitly guarantee that all quantities in Haryana are 0 unless actively updated
  if (db.data.purchase_materials && db.data.purchase_materials.haryana) {
    const h = db.data.purchase_materials.haryana;
    ['consumable_items', 'electric_materials', 'tools'].forEach(cat => {
      if (Array.isArray(h[cat])) {
        h[cat].forEach(item => {
          if (!item.updated_at) {
            item.qty = 0;
          }
        });
      }
    });
  }

  function inferUnit(unitStr, name) {
    const u = (unitStr || '').trim().toLowerCase();
    if (u.includes('kg')) return "Kg's";
    if (u.includes('sqmt') || u.includes('sqm')) return "Sqmt";
    if (u.includes('rmt') || u.includes('meter')) return "Rmt";
    if (u.includes('roll')) return "Roll";
    if (u.includes('nos') || u.includes('no')) return "NOS";
    if (/thermal|acou|insu/i.test(name)) return "Sqmt";
    if (/gsm|ss|alu|ms|bucket|sealant/i.test(name)) return "Kg's";
    if (/tape|bubble/i.test(name)) return "Roll";
    if (/gasket|jtr|rope/i.test(name)) return "Rmt";
    return "NOS";
  }

  // Ensure all PO & IGR raw materials, makes, and suppliers are captured and synced
  const discoveredMaterials = new Map(); // name -> unit
  const poList = Array.isArray(db.data.purchase_po) ? db.data.purchase_po : [];
  const igrList = Array.isArray(db.data.purchase_igr) ? db.data.purchase_igr : [];

  poList.forEach(po => {
    if (po.supplier && po.supplier.trim() && !db.data.custom_suppliers.some(s => s.toLowerCase() === po.supplier.trim().toLowerCase())) {
      db.data.custom_suppliers.push(po.supplier.trim());
    }
    if (Array.isArray(po.items)) {
      po.items.forEach(it => {
        const name = (it.raw_material || it.item_description || '').trim();
        if (name && name !== '—' && !name.includes(',')) {
          discoveredMaterials.set(name, it.unit || 'NOS');
        }
        if (it.make && it.make.trim() && it.make !== '—' && !db.data.custom_makes.some(m => m.toLowerCase() === it.make.trim().toLowerCase())) {
          db.data.custom_makes.push(it.make.trim());
        }
      });
    } else if (po.raw_material && po.raw_material.trim() && !po.raw_material.includes(',')) {
      discoveredMaterials.set(po.raw_material.trim(), po.unit || 'NOS');
    }
  });

  igrList.forEach(igr => {
    if (igr.supplier_name && igr.supplier_name.trim() && !db.data.custom_suppliers.some(s => s.toLowerCase() === igr.supplier_name.trim().toLowerCase())) {
      db.data.custom_suppliers.push(igr.supplier_name.trim());
    }
    if (Array.isArray(igr.items)) {
      igr.items.forEach(it => {
        const name = (it.raw_material || it.description || '').trim();
        if (name && name !== '—' && !name.includes(',')) {
          discoveredMaterials.set(name, it.unit || 'NOS');
        }
        if (it.make && it.make.trim() && it.make !== '—' && !db.data.custom_makes.some(m => m.toLowerCase() === it.make.trim().toLowerCase())) {
          db.data.custom_makes.push(it.make.trim());
        }
      });
    }
  });

  if (Array.isArray(db.data.custom_raw_materials)) {
    db.data.custom_raw_materials.forEach(r => {
      if (r && r.trim() && !discoveredMaterials.has(r.trim())) {
        discoveredMaterials.set(r.trim(), 'NOS');
      }
    });
  }

  discoveredMaterials.forEach((unit, matName) => {
    if (!db.data.custom_raw_materials.some(r => r.toLowerCase() === matName.toLowerCase())) {
      db.data.custom_raw_materials.push(matName);
    }
    const stdUnit = inferUnit(unit, matName);
    ['maalur', 'haryana'].forEach(b => {
      if (db.data.purchase_materials && db.data.purchase_materials[b] && Array.isArray(db.data.purchase_materials[b].raw_materials)) {
        const arr = db.data.purchase_materials[b].raw_materials;
        const exists = arr.some(i => i.name && i.name.toLowerCase() === matName.toLowerCase());
        if (!exists) {
          const maxId = arr.reduce((max, i) => Math.max(max, parseInt(i.id) || 0), 0);
          arr.push({
            id: maxId + 1,
            name: matName,
            purchased_unit: stdUnit,
            consumed_unit: stdUnit === "Kg's" ? 'Sqmt' : stdUnit,
            displayed_unit: stdUnit,
            qty: 0,
            min_qty: 0
          });
        }
      }
    });
  });

  // Reconcile stock quantities for newly registered or un-updated materials from IGR receipts & Consumption
  ['maalur', 'haryana'].forEach(b => {
    if (db.data.purchase_materials && db.data.purchase_materials[b] && Array.isArray(db.data.purchase_materials[b].raw_materials)) {
      const bIgrs = igrList.filter(item => (item.branch || 'maalur').toLowerCase() === b);
      const bCons = Array.isArray(db.data.consumption_entries) ? db.data.consumption_entries.filter(c => (c.branch || 'maalur').toLowerCase() === b) : [];

      const igrInwardMap = {};
      bIgrs.forEach(entry => {
        const items = extractIgrItems(entry);
        items.forEach(it => {
          if (!it.raw_material || !(it.qty > 0)) return;
          const target = matchMaterial(db.data.purchase_materials[b].raw_materials, it.raw_material);
          const matKey = target ? target.id : it.raw_material.trim().toLowerCase();
          igrInwardMap[matKey] = (igrInwardMap[matKey] || 0) + (parseFloat(it.qty) || 0);
        });
      });

      const consMap = {};
      bCons.forEach(entry => {
        const matName = (entry.raw_material || '').trim();
        const qty = parseFloat(entry.feed_qty) || 0;
        if (matName && qty > 0) {
          const target = matchMaterial(db.data.purchase_materials[b].raw_materials, matName);
          const matKey = target ? target.id : matName.toLowerCase();
          consMap[matKey] = (consMap[matKey] || 0) + qty;
        }
      });

      db.data.purchase_materials[b].raw_materials.forEach(mat => {
        const totalInward = igrInwardMap[mat.id] || 0;
        const totalConsumed = consMap[mat.id] || 0;
        const curStock = parseFloat(mat.qty) || 0;
        // If the item currently has 0 stock recorded but has actual IGR inward receipts recorded
        if (curStock === 0 && totalInward > 0) {
          mat.qty = parseFloat(Math.max(0, totalInward - totalConsumed).toFixed(2));
          mat.updated_at = new Date().toISOString();
        }
      });
    }
  });
}

function getBranchMaterials(branch) {
  ensureDbCollections();
  const b = (branch || 'maalur').toLowerCase();
  if (!db.data.purchase_materials[b] || !db.data.purchase_materials[b].raw_materials) {
    const fs = require('fs');
    const path = require('path');
    const seedPath = path.join(__dirname, '../materials_seed.json');
    let seedData = { raw_materials: [], consumable_items: [], electric_materials: [], tools: [] };
    if (fs.existsSync(seedPath)) {
      try {
        seedData = JSON.parse(fs.readFileSync(seedPath, 'utf8'));
      } catch (e) {}
    }
    const clone = JSON.parse(JSON.stringify(seedData));
    if (b === 'haryana') {
      ['raw_materials', 'consumable_items', 'electric_materials', 'tools'].forEach(cat => {
        if (Array.isArray(clone[cat])) {
          clone[cat].forEach(item => { item.qty = 0; });
        }
      });
    }
    db.data.purchase_materials[b] = clone;
    db.saveData();
  }

  // Double check Haryana branch items are strictly 0 if unedited
  if (b === 'haryana' && db.data.purchase_materials.haryana) {
    ['consumable_items', 'electric_materials', 'tools'].forEach(cat => {
      if (Array.isArray(db.data.purchase_materials.haryana[cat])) {
        db.data.purchase_materials.haryana[cat].forEach(item => {
          if (!item.updated_at) item.qty = 0;
        });
      }
    });
  }

  return db.data.purchase_materials[b];
}

// ─── MATERIAL & INVENTORY STOCK HELPERS ──────────────────────────────────────

function normalizeMatName(str) {
  if (!str) return '';
  return String(str).toLowerCase().replace(/[\s\-_.,()'/]/g, '').trim();
}

function matchMaterial(rawList, queryName) {
  if (!rawList || !Array.isArray(rawList) || !queryName) return null;
  const qClean = String(queryName).trim().toLowerCase();
  const qNorm = normalizeMatName(queryName);
  if (!qClean) return null;

  // 1. Exact match
  let target = rawList.find(m => (m.name || '').trim().toLowerCase() === qClean);
  if (target) return target;

  // 2. Normalized match (ignoring spaces, punctuation)
  target = rawList.find(m => normalizeMatName(m.name) === qNorm);
  if (target) return target;

  // 3. Substring inclusion
  target = rawList.find(m => {
    const mNorm = normalizeMatName(m.name);
    return (mNorm.length >= 3 && qNorm.includes(mNorm)) || (qNorm.length >= 3 && mNorm.includes(qNorm));
  });
  return target;
}

function extractPoItems(entry) {
  if (!entry) return [];
  if (Array.isArray(entry.items) && entry.items.length > 0) {
    return entry.items.map(it => ({
      raw_material: (it.raw_material || it.item_description || it.description || '').trim(),
      qty: (it.qty !== undefined && it.qty !== null && !isNaN(parseFloat(it.qty))) ? parseFloat(it.qty) : 0
    })).filter(it => it.raw_material && it.qty > 0);
  }
  if (entry.raw_material && entry.raw_material !== '—') {
    return [{
      raw_material: String(entry.raw_material).trim(),
      qty: (entry.qty !== undefined && entry.qty !== null && !isNaN(parseFloat(entry.qty))) ? parseFloat(entry.qty) : 0
    }].filter(it => it.raw_material && it.qty > 0);
  }
  return [];
}

function extractIgrItems(entry) {
  if (!entry) return [];
  if (Array.isArray(entry.items) && entry.items.length > 0) {
    return entry.items.map(it => ({
      raw_material: (it.raw_material || it.description || '').trim(),
      qty: (it.qty !== undefined && it.qty !== null && !isNaN(parseFloat(it.qty))) ? parseFloat(it.qty) : 0
    })).filter(it => it.raw_material && it.qty > 0);
  }
  if (entry.raw_material && entry.raw_material !== '—') {
    return [{
      raw_material: String(entry.raw_material).trim(),
      qty: (entry.qty !== undefined && entry.qty !== null && !isNaN(parseFloat(entry.qty))) ? parseFloat(entry.qty) : 0
    }].filter(it => it.raw_material && it.qty > 0);
  }
  if (entry.description) {
    return [{
      raw_material: String(entry.description).trim(),
      qty: (entry.qty !== undefined && entry.qty !== null && !isNaN(parseFloat(entry.qty))) ? parseFloat(entry.qty) : 0
    }].filter(it => it.raw_material && it.qty > 0);
  }
  return [];
}

function adjustMaterialStock(branch, items, isAddition = true) {
  if (!items) return;
  const itemList = Array.isArray(items) ? items : [items];
  if (itemList.length === 0) return;
  const targetBranch = (branch || 'maalur').toLowerCase();
  ensureDbCollections();
  const branchData = getBranchMaterials(targetBranch);
  if (!branchData) return;

  const categories = ['raw_materials', 'consumable_items', 'electric_materials', 'tools'];

  itemList.forEach(item => {
    const rawName = (item.raw_material || item.name || item.description || item.item_description || '').trim();
    const qty = parseFloat(item.qty) || 0;
    if (!rawName || qty <= 0) return;

    let target = null;
    for (const cat of categories) {
      if (Array.isArray(branchData[cat])) {
        target = matchMaterial(branchData[cat], rawName);
        if (target) break;
      }
    }

    if (!target) {
      if (!Array.isArray(branchData.raw_materials)) branchData.raw_materials = [];
      const rawList = branchData.raw_materials;
      const maxId = rawList.reduce((max, i) => Math.max(max, parseInt(i.id) || 0), 0);
      const stdUnit = item.unit || "NOS";
      target = {
        id: maxId + 1,
        name: rawName,
        purchased_unit: stdUnit,
        consumed_unit: stdUnit === "Kg's" ? 'Sqmt' : stdUnit,
        displayed_unit: stdUnit,
        qty: 0,
        min_qty: 0
      };
      rawList.push(target);
    }

    const current = parseFloat(target.qty) || 0;
    if (isAddition) {
      target.qty = parseFloat((current + qty).toFixed(2));
    } else {
      target.qty = parseFloat((current - qty).toFixed(2));
    }
    target.updated_at = new Date().toISOString();
  });
  db.saveData();
}

// GET /api/purchase/next-po-no — Generate next sequential PO number based on Financial Year (1 Apr - 31 Mar)
router.get('/next-po-no', auth, (req, res) => {
  try {
    const fy = getFinancialYear();
    const fySuffix = `/${fy.code}`; // e.g. "/2026-27"
    const poList = db.data.purchase_po || [];
    
    let maxSeq = 0;
    poList.forEach(p => {
      const pNo = String(p.po_no || '').trim();
      if (pNo.endsWith(fySuffix) && pNo.startsWith('PO-')) {
        const numPart = pNo.replace('PO-', '').replace(fySuffix, '');
        const seq = parseInt(numPart, 10);
        if (!isNaN(seq) && seq > maxSeq) {
          maxSeq = seq;
        }
      }
    });

    const nextSeq = String(maxSeq + 1).padStart(4, '0');
    res.json({
      success: true,
      next_po_no: `PO-${nextSeq}${fySuffix}`,
      financial_year: fy.code
    });
  } catch (err) {
    console.error('Error generating next PO number:', err);
    res.status(500).json({ error: err.message });
  }
});

// ─── IGR ROUTES ─────────────────────────────────────────────────────────────

// GET /api/purchase/igr?branch=...&month=...&year=...
router.get('/igr', auth, (req, res) => {
  try {
    ensureDbCollections();
    const branchArg = (req.query.branch || (req.user && req.user.branch) || 'maalur').toLowerCase();
    const monthArg = req.query.month;
    const yearArg = req.query.year;
    const fromDateArg = req.query.from_date || req.query.from;
    const toDateArg = req.query.to_date || req.query.to;
    let list = db.data.purchase_igr.filter(item => (item.branch || 'maalur').toLowerCase() === branchArg);
    
    if (fromDateArg || toDateArg) {
      list = list.filter(item => {
        const rawDate = item.date || item.created_at || '';
        const d = String(rawDate).split(' ')[0].split('T')[0];
        const inRange = (val) => {
          if (!val) return false;
          if (fromDateArg && val < fromDateArg) return false;
          if (toDateArg && val > toDateArg) return false;
          return true;
        };
        return inRange(d);
      });
    } else {
      if (monthArg && monthArg.toLowerCase() !== 'all') {
        list = list.filter(item => {
          const m = item.month || getMonthNameFromDate(item.date);
          return (m || '').toLowerCase() === monthArg.toLowerCase();
        });
      }

      if (yearArg && yearArg.toLowerCase() !== 'all') {
        list = list.filter(item => String(getEntryYear(item)) === String(yearArg));
      }
    }

    list.sort((a, b) => new Date(a.date || a.created_at) - new Date(b.date || b.created_at));
    
    const formatted = list.map((item, idx) => ({
      ...item,
      sl_no: idx + 1
    }));
    
    res.json(formatted);
  } catch (err) {
    console.error('Error fetching IGR:', err);
    res.status(500).json({ error: 'Failed to fetch IGR entries: ' + err.message });
  }
});

// POST /api/purchase/igr
router.post('/igr', auth, (req, res) => {
  try {
    ensureDbCollections();

    // Restrict creation strictly to purchase department users
    if (!req.user || req.user.role !== 'purchase') {
      return res.status(403).json({ error: 'Only Purchase Department users can create IGR entries' });
    }

    const {
      date,
      igr_no,
      invoice_no_date,
      supplier_name,
      payment_terms,
      advance_amount,
      po_no,
      description,
      items,
      tax_mode,
      material_value,
      transport,
      round_off,
      labour_charges,
      taxable_value,
      taxable_rate,
      igst,
      cgst,
      sgst,
      invoice_value,
      branch
    } = req.body;

    const targetBranch = (branch || req.query.branch || (req.user && req.user.branch) || 'maalur').toLowerCase();
    const entryDate = date || new Date().toISOString().split('T')[0];
    const realTimeMonth = getMonthNameFromDate(entryDate);

    const parsedItems = Array.isArray(items) ? items.map(it => ({
      description: it.description ? String(it.description).trim() : '',
      qty: (it.qty !== undefined && it.qty !== null && it.qty !== '' && !isNaN(it.qty)) ? (parseFloat(it.qty) || 0) : null,
      unit: it.unit ? String(it.unit).trim() : 'NOS',
      rate: (it.rate !== undefined && it.rate !== null && it.rate !== '' && !isNaN(it.rate)) ? (parseFloat(it.rate) || 0) : null,
      material_value: parseFloat(it.material_value) || 0,
      taxable_value: parseFloat(it.taxable_value) || (parseFloat(it.material_value) || 0),
      tax_mode: it.tax_mode ? String(it.tax_mode).trim() : '',
      igst: parseFloat(it.igst) || 0,
      cgst: parseFloat(it.cgst) || 0,
      sgst: parseFloat(it.sgst) || 0
    })) : [];

    const computedMatVal = parsedItems.length > 0
      ? parsedItems.reduce((acc, x) => acc + (x.material_value || 0), 0)
      : (parseFloat(material_value) || 0);

    const computedDesc = parsedItems.length > 0
      ? parsedItems.map(x => x.description).filter(Boolean).join(', ')
      : (description ? String(description).trim() : '');

    const newEntry = {
      id: db.data.autoInc.purchase_igr++,
      month: realTimeMonth,
      date: entryDate,
      igr_no: igr_no ? String(igr_no).trim() : '',
      po_no: po_no ? String(po_no).trim() : '',
      invoice_no_date: invoice_no_date ? String(invoice_no_date).trim() : '',
      supplier_name: supplier_name ? String(supplier_name).trim() : '',
      payment_terms: payment_terms ? String(payment_terms).trim() : '',
      advance_amount: advance_amount ? String(advance_amount).trim() : '',
      description: computedDesc,
      items: parsedItems,
      tax_mode: tax_mode ? String(tax_mode).trim() : '',
      material_value: computedMatVal,
      transport: parseFloat(transport) || 0,
      round_off: parseFloat(round_off) || 0,
      labour_charges: parseFloat(labour_charges) || 0,
      taxable_value: parseFloat(taxable_value) || 0,
      taxable_rate: parseFloat(taxable_rate) || 0,
      igst: parseFloat(igst) || 0,
      cgst: parseFloat(cgst) || 0,
      sgst: parseFloat(sgst) || 0,
      invoice_value: parseFloat(invoice_value) || 0,
      branch: targetBranch,
      created_at: new Date().toISOString(),
      created_by: req.user ? req.user.id : null,
      is_unlocked: false,
      edit_requested: false
    };

    db.data.purchase_igr.push(newEntry);
    adjustMaterialStock(targetBranch, extractIgrItems(newEntry), true);

    // Department-specific notifications for Admin and Manager
    const now = new Date().toISOString();
    const notifMsg = `🛒 New IGR Entry Added: Purchase Dept (${capitalize(targetBranch)}) added IGR Entry #${newEntry.igr_no || newEntry.id} (Supplier: ${newEntry.supplier_name || 'N/A'}, Value: ₹${newEntry.invoice_value.toLocaleString('en-IN')})`;

    db.data.notifications.push({
      id: db.data.autoInc.notifications++,
      sender_id: req.user ? req.user.id : 0,
      sender_name: req.user ? req.user.full_name : 'Purchase Dept',
      target_user_id: null,
      target_user_name: 'Admin',
      role: 'admin',
      dept: 'purchase',
      branch: targetBranch,
      type: 'purchase',
      entry_type: 'igr',
      entry_id: newEntry.id,
      message: notifMsg,
      validity: '1week',
      expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      is_read: 0,
      created_at: now
    });

    db.data.notifications.push({
      id: db.data.autoInc.notifications++,
      sender_id: req.user ? req.user.id : 0,
      sender_name: req.user ? req.user.full_name : 'Purchase Dept',
      target_user_id: null,
      target_user_name: 'Manager',
      role: 'manager',
      dept: 'purchase',
      branch: targetBranch,
      type: 'purchase',
      entry_type: 'igr',
      entry_id: newEntry.id,
      message: notifMsg,
      validity: '1week',
      expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      is_read: 0,
      created_at: now
    });

    db.saveData();

    res.status(201).json(newEntry);
  } catch (err) {
    console.error('Error creating IGR:', err);
    res.status(500).json({ error: 'Failed to save IGR entry: ' + err.message });
  }
});

// PUT /api/purchase/igr/:id — Edit IGR entry
router.put('/igr/:id', auth, (req, res) => {
  try {
    ensureDbCollections();
    const id = req.params.id;
    const entry = db.data.purchase_igr.find(item => String(item.id) === String(id));
    if (!entry) {
      return res.status(404).json({ error: 'IGR entry not found' });
    }

    if (!isEntryEditable(entry, req.user)) {
      return res.status(403).json({ error: 'Entry is locked (48-hour edit window has expired). Please request edit access from Admin.' });
    }

    const oldItems = extractIgrItems(entry);
    adjustMaterialStock(entry.branch || 'maalur', oldItems, false);

    const {
      date,
      igr_no,
      invoice_no_date,
      supplier_name,
      payment_terms,
      advance_amount,
      po_no,
      description,
      items,
      tax_mode,
      material_value,
      transport,
      round_off,
      labour_charges,
      taxable_value,
      taxable_rate,
      igst,
      cgst,
      sgst,
      invoice_value
    } = req.body;

    if (date) {
      entry.date = date;
      entry.month = getMonthNameFromDate(date);
    }
    if (igr_no !== undefined) entry.igr_no = String(igr_no).trim();
    if (po_no !== undefined) entry.po_no = String(po_no).trim();
    if (invoice_no_date !== undefined) entry.invoice_no_date = String(invoice_no_date).trim();
    if (supplier_name !== undefined) entry.supplier_name = String(supplier_name).trim();
    if (payment_terms !== undefined) entry.payment_terms = String(payment_terms).trim();
    if (advance_amount !== undefined) entry.advance_amount = String(advance_amount).trim();
    
    if (items !== undefined && Array.isArray(items)) {
      entry.items = items.map(it => ({
        description: it.description ? String(it.description).trim() : '',
        qty: (it.qty !== undefined && it.qty !== null && it.qty !== '' && !isNaN(it.qty)) ? (parseFloat(it.qty) || 0) : null,
        unit: it.unit ? String(it.unit).trim() : 'NOS',
        rate: (it.rate !== undefined && it.rate !== null && it.rate !== '' && !isNaN(it.rate)) ? (parseFloat(it.rate) || 0) : null,
        material_value: parseFloat(it.material_value) || 0,
        taxable_value: parseFloat(it.taxable_value) || (parseFloat(it.material_value) || 0),
        tax_mode: it.tax_mode ? String(it.tax_mode).trim() : '',
        igst: parseFloat(it.igst) || 0,
        cgst: parseFloat(it.cgst) || 0,
        sgst: parseFloat(it.sgst) || 0
      }));
      entry.description = entry.items.map(x => x.description).filter(Boolean).join(', ');
      entry.material_value = entry.items.reduce((acc, x) => acc + (x.material_value || 0), 0);
    } else {
      if (description !== undefined) entry.description = String(description).trim();
      if (material_value !== undefined) entry.material_value = parseFloat(material_value) || 0;
    }

    if (tax_mode !== undefined) entry.tax_mode = String(tax_mode).trim();
    if (transport !== undefined) entry.transport = parseFloat(transport) || 0;
    if (round_off !== undefined) entry.round_off = parseFloat(round_off) || 0;
    if (labour_charges !== undefined) entry.labour_charges = parseFloat(labour_charges) || 0;
    if (taxable_value !== undefined) entry.taxable_value = parseFloat(taxable_value) || 0;
    if (taxable_rate !== undefined) entry.taxable_rate = parseFloat(taxable_rate) || 0;
    if (igst !== undefined) entry.igst = parseFloat(igst) || 0;
    if (cgst !== undefined) entry.cgst = parseFloat(cgst) || 0;
    if (sgst !== undefined) entry.sgst = parseFloat(sgst) || 0;
    if (invoice_value !== undefined) entry.invoice_value = parseFloat(invoice_value) || 0;

    entry.updated_at = new Date().toISOString();

    const newItems = extractIgrItems(entry);
    adjustMaterialStock(entry.branch || 'maalur', newItems, true);

    // Department-specific update notifications for Admin and Manager
    const now = new Date().toISOString();
    const updateNotifMsg = `🛒 IGR Entry Updated: Purchase Dept (${capitalize(entry.branch || 'maalur')}) updated IGR Entry #${entry.igr_no || entry.id} (Supplier: ${entry.supplier_name || 'N/A'}, Value: ₹${entry.invoice_value.toLocaleString('en-IN')})`;

    db.data.notifications.push({
      id: db.data.autoInc.notifications++,
      sender_id: req.user ? req.user.id : 0,
      sender_name: req.user ? req.user.full_name : 'Purchase Dept',
      target_user_id: null,
      target_user_name: 'Admin',
      role: 'admin',
      dept: 'purchase',
      branch: entry.branch || 'maalur',
      type: 'purchase',
      entry_type: 'igr',
      entry_id: entry.id,
      message: updateNotifMsg,
      validity: '1week',
      expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      is_read: 0,
      created_at: now
    });

    db.data.notifications.push({
      id: db.data.autoInc.notifications++,
      sender_id: req.user ? req.user.id : 0,
      sender_name: req.user ? req.user.full_name : 'Purchase Dept',
      target_user_id: null,
      target_user_name: 'Manager',
      role: 'manager',
      dept: 'purchase',
      branch: entry.branch || 'maalur',
      type: 'purchase',
      entry_type: 'igr',
      entry_id: entry.id,
      message: updateNotifMsg,
      validity: '1week',
      expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      is_read: 0,
      created_at: now
    });

    db.saveData();
    res.json(entry);
  } catch (err) {
    console.error('Error updating IGR:', err);
    res.status(500).json({ error: 'Failed to update IGR entry: ' + err.message });
  }
});

// POST /api/purchase/igr/:id/request-edit — Purchase Dept requests Admin edit access after 48h
router.post('/igr/:id/request-edit', auth, (req, res) => {
  try {
    ensureDbCollections();
    if (!req.user || req.user.role !== 'purchase') {
      return res.status(403).json({ error: 'Only Purchase Department users can request edit access' });
    }

    const id = req.params.id;
    const entry = db.data.purchase_igr.find(item => String(item.id) === String(id));
    if (!entry) {
      return res.status(404).json({ error: 'IGR entry not found' });
    }

    entry.edit_requested = true;
    entry.edit_requested_at = new Date().toISOString();

    const notifId = db.data.autoInc.notifications++;
    const now = new Date().toISOString();
    const notifMsg = `🛒 Edit Access Request: Purchase Dept (${capitalize(entry.branch || 'maalur')}) requested edit access for IGR Entry #${entry.igr_no || entry.id} (Supplier: ${entry.supplier_name || 'N/A'})`;

    db.data.notifications.push({
      id: notifId,
      sender_id: req.user.id,
      sender_name: req.user.full_name,
      target_user_id: null,
      target_user_name: 'Admin',
      role: 'admin',
      dept: 'purchase',
      branch: entry.branch || null,
      type: 'purchase_edit_request',
      entry_type: 'igr',
      entry_id: entry.id,
      message: notifMsg,
      validity: '1week',
      expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      is_read: 0,
      created_at: now
    });

    db.data.notifications.push({
      id: db.data.autoInc.notifications++,
      sender_id: req.user.id,
      sender_name: req.user.full_name,
      target_user_id: null,
      target_user_name: 'Manager',
      role: 'manager',
      dept: 'purchase',
      branch: entry.branch || null,
      type: 'purchase_edit_request',
      entry_type: 'igr',
      entry_id: entry.id,
      message: notifMsg,
      validity: '1week',
      expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      is_read: 0,
      created_at: now
    });

    db.saveData();
    res.json({ success: true, message: 'Edit access request sent to Admin in real time', entry });
  } catch (err) {
    console.error('Error requesting IGR edit access:', err);
    res.status(500).json({ error: 'Failed to request edit access: ' + err.message });
  }
});

// POST /api/purchase/igr/:id/unlock-edit — Admin grants edit access
router.post('/igr/:id/unlock-edit', auth, (req, res) => {
  try {
    ensureDbCollections();
    const isAdmin = req.user && (req.user.role === 'admin' || req.user.hasAdminPower);
    if (!isAdmin) {
      return res.status(403).json({ error: 'Only Admin users can grant edit access' });
    }

    const id = req.params.id;
    const entry = db.data.purchase_igr.find(item => String(item.id) === String(id));
    if (!entry) {
      return res.status(404).json({ error: 'IGR entry not found' });
    }

    entry.is_unlocked = true;
    entry.edit_requested = false;
    entry.unlocked_by = req.user.full_name;
    entry.unlocked_at = new Date().toISOString();

    const notifId = db.data.autoInc.notifications++;
    const now = new Date().toISOString();
    const notifMsg = `🔓 Edit Access Granted: Admin approved edit access for IGR Entry #${entry.igr_no || entry.id} (Supplier: ${entry.supplier_name || 'N/A'}). You can now edit this entry.`;

    db.data.notifications.push({
      id: notifId,
      sender_id: req.user.id,
      sender_name: req.user.full_name,
      target_user_id: null,
      target_user_name: 'Purchase Department',
      role: 'purchase',
      dept: 'purchase',
      branch: entry.branch || null,
      type: 'purchase_edit_unlocked',
      entry_type: 'igr',
      entry_id: entry.id,
      message: notifMsg,
      validity: '3day',
      expires_at: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString(),
      is_read: 0,
      created_at: now
    });

    db.data.notifications.push({
      id: db.data.autoInc.notifications++,
      sender_id: req.user.id,
      sender_name: req.user.full_name,
      target_user_id: null,
      target_user_name: 'Manager',
      role: 'manager',
      dept: 'purchase',
      branch: entry.branch || null,
      type: 'purchase_edit_unlocked',
      entry_type: 'igr',
      entry_id: entry.id,
      message: notifMsg,
      validity: '3day',
      expires_at: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString(),
      is_read: 0,
      created_at: now
    });

    db.saveData();
    res.json({ success: true, message: 'Edit access granted successfully', entry });
  } catch (err) {
    console.error('Error unlocking IGR edit access:', err);
    res.status(500).json({ error: 'Failed to unlock edit access: ' + err.message });
  }
});

// POST /api/purchase/igr/:id/lock-edit — Admin locks entry edit access
router.post('/igr/:id/lock-edit', auth, (req, res) => {
  try {
    ensureDbCollections();
    const isAdmin = req.user && (req.user.role === 'admin' || req.user.hasAdminPower);
    if (!isAdmin) {
      return res.status(403).json({ error: 'Only Admin users can lock edit access' });
    }

    const id = req.params.id;
    const entry = db.data.purchase_igr.find(item => String(item.id) === String(id));
    if (!entry) {
      return res.status(404).json({ error: 'IGR entry not found' });
    }

    entry.is_unlocked = false;
    entry.edit_requested = false;

    const notifMsg = `🔒 Edit Access Locked: Admin locked edit access for IGR Entry #${entry.igr_no || entry.id} (Supplier: ${entry.supplier_name || 'N/A'}).`;
    const now = new Date().toISOString();

    db.data.notifications.push({
      id: db.data.autoInc.notifications++,
      sender_id: req.user.id,
      sender_name: req.user.full_name,
      target_user_id: null,
      target_user_name: 'Purchase Department',
      role: 'purchase',
      dept: 'purchase',
      branch: entry.branch || null,
      type: 'purchase_edit_locked',
      entry_type: 'igr',
      entry_id: entry.id,
      message: notifMsg,
      validity: '3day',
      expires_at: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString(),
      is_read: 0,
      created_at: now
    });

    db.data.notifications.push({
      id: db.data.autoInc.notifications++,
      sender_id: req.user.id,
      sender_name: req.user.full_name,
      target_user_id: null,
      target_user_name: 'Manager',
      role: 'manager',
      dept: 'purchase',
      branch: entry.branch || null,
      type: 'purchase_edit_locked',
      entry_type: 'igr',
      entry_id: entry.id,
      message: notifMsg,
      validity: '3day',
      expires_at: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString(),
      is_read: 0,
      created_at: now
    });

    db.saveData();

    res.json({ success: true, message: 'Entry locked successfully', entry });
  } catch (err) {
    console.error('Error locking IGR entry:', err);
    res.status(500).json({ error: 'Failed to lock entry: ' + err.message });
  }
});

// DELETE /api/purchase/igr/:id
router.delete('/igr/:id', auth, (req, res) => {
  try {
    ensureDbCollections();
    if (!req.user || req.user.role !== 'purchase' && req.user.role !== 'admin' && !req.user.hasAdminPower) {
      return res.status(403).json({ error: 'Only Purchase Department users or Admin can delete IGR entries' });
    }

    const id = req.params.id;
    const idx = db.data.purchase_igr.findIndex(item => String(item.id) === String(id));
    if (idx === -1) {
      return res.status(404).json({ error: 'IGR entry not found' });
    }

    const deletedEntry = db.data.purchase_igr[idx];
    const oldItems = extractIgrItems(deletedEntry);
    adjustMaterialStock(deletedEntry.branch || 'maalur', oldItems, false);
    db.data.purchase_igr.splice(idx, 1);

    const notifMsg = `🗑️ IGR Entry Deleted: Purchase Dept (${capitalize(deletedEntry.branch || 'maalur')}) deleted IGR Entry #${deletedEntry.igr_no || deletedEntry.id} (Supplier: ${deletedEntry.supplier_name || 'N/A'})`;
    const now = new Date().toISOString();

    db.data.notifications.push({
      id: db.data.autoInc.notifications++,
      sender_id: req.user ? req.user.id : 0,
      sender_name: req.user ? req.user.full_name : 'Purchase Dept',
      target_user_id: null,
      target_user_name: 'Admin',
      role: 'admin',
      dept: 'purchase',
      branch: deletedEntry.branch || 'maalur',
      type: 'purchase',
      entry_type: 'igr',
      entry_id: deletedEntry.id,
      message: notifMsg,
      validity: '1week',
      expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      is_read: 0,
      created_at: now
    });

    db.data.notifications.push({
      id: db.data.autoInc.notifications++,
      sender_id: req.user ? req.user.id : 0,
      sender_name: req.user ? req.user.full_name : 'Purchase Dept',
      target_user_id: null,
      target_user_name: 'Manager',
      role: 'manager',
      dept: 'purchase',
      branch: deletedEntry.branch || 'maalur',
      type: 'purchase',
      entry_type: 'igr',
      entry_id: deletedEntry.id,
      message: notifMsg,
      validity: '1week',
      expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      is_read: 0,
      created_at: now
    });

    db.saveData();

    res.json({ success: true, message: 'IGR entry deleted' });
  } catch (err) {
    console.error('Error deleting IGR:', err);
    res.status(500).json({ error: 'Failed to delete IGR entry: ' + err.message });
  }
});

// ─── BPR ROUTES ─────────────────────────────────────────────────────────────

// GET /api/purchase/bpr?branch=...&month=...&year=...
router.get('/bpr', auth, (req, res) => {
  try {
    ensureDbCollections();
    const branchArg = (req.query.branch || (req.user && req.user.branch) || 'maalur').toLowerCase();
    const monthArg = req.query.month;
    const yearArg = req.query.year;
    const fromDateArg = req.query.from_date || req.query.from;
    const toDateArg = req.query.to_date || req.query.to;
    let list = db.data.purchase_bpr.filter(item => (item.branch || 'maalur').toLowerCase() === branchArg);
    
    if (fromDateArg || toDateArg) {
      list = list.filter(item => {
        const rawDate = item.date || item.created_at || '';
        const d = String(rawDate).split(' ')[0].split('T')[0];
        const inRange = (val) => {
          if (!val) return false;
          if (fromDateArg && val < fromDateArg) return false;
          if (toDateArg && val > toDateArg) return false;
          return true;
        };
        return inRange(d);
      });
    } else {
      if (monthArg && monthArg.toLowerCase() !== 'all') {
        list = list.filter(item => {
          const m = item.month || getMonthNameFromDate(item.date);
          return (m || '').toLowerCase() === monthArg.toLowerCase();
        });
      }

      if (yearArg && yearArg.toLowerCase() !== 'all') {
        list = list.filter(item => String(getEntryYear(item)) === String(yearArg));
      }
    }

    list.sort((a, b) => {
      const aNo = (a.bpr_no || '').trim();
      const bNo = (b.bpr_no || '').trim();
      if (aNo && !bNo) return -1;
      if (!aNo && bNo) return 1;
      if (aNo && bNo) {
        const cmp = aNo.localeCompare(bNo, undefined, { numeric: true, sensitivity: 'base' });
        if (cmp !== 0) return cmp;
      }
      return new Date(a.date || a.created_at) - new Date(b.date || b.created_at);
    });
    
    const formatted = list.map((item, idx) => ({
      ...item,
      sl_no: idx + 1
    }));
    
    res.json(formatted);
  } catch (err) {
    console.error('Error fetching BPR:', err);
    res.status(500).json({ error: 'Failed to fetch BPR entries: ' + err.message });
  }
});

// POST /api/purchase/bpr
router.post('/bpr', auth, (req, res) => {
  try {
    ensureDbCollections();

    // Restrict creation strictly to purchase department users
    if (!req.user || req.user.role !== 'purchase') {
      return res.status(403).json({ error: 'Only Purchase Department users can create BPR entries' });
    }

    const {
      date,
      bpr_no,
      contractor_name,
      contractor_address,
      job_work,
      supplier,
      invoice_no,
      invoice_date,
      invoice_no_date,
      items,
      particulars,
      description,
      taxable_value,
      taxable_rate,
      igst,
      cgst,
      sgst,
      round_off,
      invoice_value,
      remarks,
      branch
    } = req.body;

    const targetBranch = (branch || req.query.branch || (req.user && req.user.branch) || 'maalur').toLowerCase();
    const entryDate = date || new Date().toISOString().split('T')[0];
    const realTimeMonth = getMonthNameFromDate(entryDate);

    const parsedItems = Array.isArray(items) ? items.map(it => ({
      particulars: it.particulars ? String(it.particulars).trim() : '',
      description: it.description ? String(it.description).trim() : '',
      taxable_value: parseFloat(it.taxable_value) || 0,
      tax_mode: it.tax_mode ? String(it.tax_mode).trim() : 'igst18',
      igst: parseFloat(it.igst) || 0,
      cgst: parseFloat(it.cgst) || 0,
      sgst: parseFloat(it.sgst) || 0
    })) : [];

    const invNoStr = invoice_no ? String(invoice_no).trim() : '';
    const invDateStr = invoice_date ? String(invoice_date).trim() : '';
    const invNoDateStr = invoice_no_date
      ? String(invoice_no_date).trim()
      : (invDateStr ? (invNoStr ? `${invNoStr} (${invDateStr})` : invDateStr) : invNoStr);

    const newEntry = {
      id: db.data.autoInc.purchase_bpr++,
      month: realTimeMonth,
      date: entryDate,
      bpr_no: bpr_no ? String(bpr_no).trim() : '',
      contractor_name: contractor_name ? String(contractor_name).trim() : '',
      contractor_address: contractor_address ? String(contractor_address).trim() : '',
      job_work: job_work ? String(job_work).trim() : '',
      supplier: supplier ? String(supplier).trim() : '',
      invoice_no: invNoStr,
      invoice_date: invDateStr,
      invoice_no_date: invNoDateStr,
      items: parsedItems,
      particulars: parsedItems.length > 0 ? parsedItems.map(x => x.particulars).filter(Boolean).join(', ') : (particulars ? String(particulars).trim() : ''),
      description: parsedItems.length > 0 ? parsedItems.map(x => x.description).filter(Boolean).join(', ') : (description ? String(description).trim() : ''),
      taxable_value: parsedItems.length > 0 ? parsedItems.reduce((s, x) => s + x.taxable_value, 0) : (parseFloat(taxable_value) || 0),
      taxable_rate: parseFloat(taxable_rate) || 0,
      igst: parsedItems.length > 0 ? parsedItems.reduce((s, x) => s + x.igst, 0) : (parseFloat(igst) || 0),
      cgst: parsedItems.length > 0 ? parsedItems.reduce((s, x) => s + x.cgst, 0) : (parseFloat(cgst) || 0),
      sgst: parsedItems.length > 0 ? parsedItems.reduce((s, x) => s + x.sgst, 0) : (parseFloat(sgst) || 0),
      round_off: parseFloat(round_off) || 0,
      invoice_value: parseFloat(invoice_value) || 0,
      remarks: remarks ? String(remarks).trim() : '',
      branch: targetBranch,
      created_at: new Date().toISOString(),
      created_by: req.user ? req.user.id : null,
      is_unlocked: false,
      edit_requested: false
    };

    db.data.purchase_bpr.push(newEntry);

    // Department-specific notifications for Admin and Manager
    const now = new Date().toISOString();
    const notifMsg = `🔄 New BPR Entry Added: Purchase Dept (${capitalize(targetBranch)}) added BPR Entry #${newEntry.bpr_no || newEntry.id} (Contractor: ${newEntry.contractor_name || 'N/A'}, Value: ₹${newEntry.invoice_value.toLocaleString('en-IN')})`;

    db.data.notifications.push({
      id: db.data.autoInc.notifications++,
      sender_id: req.user ? req.user.id : 0,
      sender_name: req.user ? req.user.full_name : 'Purchase Dept',
      target_user_id: null,
      target_user_name: 'Admin',
      role: 'admin',
      dept: 'purchase',
      branch: targetBranch,
      type: 'purchase',
      entry_type: 'bpr',
      entry_id: newEntry.id,
      message: notifMsg,
      validity: '1week',
      expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      is_read: 0,
      created_at: now
    });

    db.data.notifications.push({
      id: db.data.autoInc.notifications++,
      sender_id: req.user ? req.user.id : 0,
      sender_name: req.user ? req.user.full_name : 'Purchase Dept',
      target_user_id: null,
      target_user_name: 'Manager',
      role: 'manager',
      dept: 'purchase',
      branch: targetBranch,
      type: 'purchase',
      entry_type: 'bpr',
      entry_id: newEntry.id,
      message: notifMsg,
      validity: '1week',
      expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      is_read: 0,
      created_at: now
    });

    db.saveData();

    res.status(201).json(newEntry);
  } catch (err) {
    console.error('Error creating BPR:', err);
    res.status(500).json({ error: 'Failed to save BPR entry: ' + err.message });
  }
});

// PUT /api/purchase/bpr/:id — Edit BPR entry
router.put('/bpr/:id', auth, (req, res) => {
  try {
    ensureDbCollections();
    const id = req.params.id;
    const entry = db.data.purchase_bpr.find(item => String(item.id) === String(id));
    if (!entry) {
      return res.status(404).json({ error: 'BPR entry not found' });
    }

    if (!isEntryEditable(entry, req.user)) {
      return res.status(403).json({ error: 'Entry is locked (48-hour edit window has expired). Please request edit access from Admin.' });
    }

    const {
      date,
      bpr_no,
      contractor_name,
      contractor_address,
      job_work,
      supplier,
      invoice_no,
      invoice_date,
      invoice_no_date,
      items,
      particulars,
      description,
      taxable_value,
      taxable_rate,
      igst,
      cgst,
      sgst,
      round_off,
      invoice_value,
      remarks
    } = req.body;

    if (date) {
      entry.date = date;
      entry.month = getMonthNameFromDate(date);
    }
    if (bpr_no !== undefined) entry.bpr_no = String(bpr_no).trim();
    if (contractor_name !== undefined) entry.contractor_name = String(contractor_name).trim();
    if (contractor_address !== undefined) entry.contractor_address = String(contractor_address).trim();
    if (job_work !== undefined) entry.job_work = String(job_work).trim();
    if (supplier !== undefined) entry.supplier = String(supplier).trim();
    if (invoice_no !== undefined) entry.invoice_no = String(invoice_no).trim();
    if (invoice_date !== undefined) entry.invoice_date = String(invoice_date).trim();
    if (invoice_no_date !== undefined) {
      entry.invoice_no_date = String(invoice_no_date).trim();
    } else if (invoice_no !== undefined || invoice_date !== undefined) {
      const invNoStr = entry.invoice_no || '';
      const invDateStr = entry.invoice_date || '';
      entry.invoice_no_date = invDateStr ? (invNoStr ? `${invNoStr} (${invDateStr})` : invDateStr) : invNoStr;
    }

    if (Array.isArray(items)) {
      entry.items = items.map(it => ({
        particulars: it.particulars ? String(it.particulars).trim() : '',
        description: it.description ? String(it.description).trim() : '',
        taxable_value: parseFloat(it.taxable_value) || 0,
        tax_mode: it.tax_mode ? String(it.tax_mode).trim() : 'igst18',
        igst: parseFloat(it.igst) || 0,
        cgst: parseFloat(it.cgst) || 0,
        sgst: parseFloat(it.sgst) || 0
      }));
      entry.particulars = entry.items.map(x => x.particulars).filter(Boolean).join(', ');
      entry.description = entry.items.map(x => x.description).filter(Boolean).join(', ');
      entry.taxable_value = entry.items.reduce((s, x) => s + x.taxable_value, 0);
      entry.igst = entry.items.reduce((s, x) => s + x.igst, 0);
      entry.cgst = entry.items.reduce((s, x) => s + x.cgst, 0);
      entry.sgst = entry.items.reduce((s, x) => s + x.sgst, 0);
    } else {
      if (particulars !== undefined) entry.particulars = String(particulars).trim();
      if (description !== undefined) entry.description = String(description).trim();
      if (taxable_value !== undefined) entry.taxable_value = parseFloat(taxable_value) || 0;
      if (igst !== undefined) entry.igst = parseFloat(igst) || 0;
      if (cgst !== undefined) entry.cgst = parseFloat(cgst) || 0;
      if (sgst !== undefined) entry.sgst = parseFloat(sgst) || 0;
    }
    if (taxable_rate !== undefined) entry.taxable_rate = parseFloat(taxable_rate) || 0;
    if (round_off !== undefined) entry.round_off = parseFloat(round_off) || 0;
    if (invoice_value !== undefined) entry.invoice_value = parseFloat(invoice_value) || 0;
    if (remarks !== undefined) entry.remarks = String(remarks).trim();

    entry.updated_at = new Date().toISOString();

    // Department-specific update notifications for Admin and Manager
    const now = new Date().toISOString();
    const updateNotifMsg = `🔄 BPR Entry Updated: Purchase Dept (${capitalize(entry.branch || 'maalur')}) updated BPR Entry #${entry.bpr_no || entry.id} (Contractor: ${entry.contractor_name || 'N/A'}, Value: ₹${entry.invoice_value.toLocaleString('en-IN')})`;

    db.data.notifications.push({
      id: db.data.autoInc.notifications++,
      sender_id: req.user ? req.user.id : 0,
      sender_name: req.user ? req.user.full_name : 'Purchase Dept',
      target_user_id: null,
      target_user_name: 'Admin',
      role: 'admin',
      dept: 'purchase',
      branch: entry.branch || 'maalur',
      type: 'purchase',
      entry_type: 'bpr',
      entry_id: entry.id,
      message: updateNotifMsg,
      validity: '1week',
      expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      is_read: 0,
      created_at: now
    });

    db.data.notifications.push({
      id: db.data.autoInc.notifications++,
      sender_id: req.user ? req.user.id : 0,
      sender_name: req.user ? req.user.full_name : 'Purchase Dept',
      target_user_id: null,
      target_user_name: 'Manager',
      role: 'manager',
      dept: 'purchase',
      branch: entry.branch || 'maalur',
      type: 'purchase',
      entry_type: 'bpr',
      entry_id: entry.id,
      message: updateNotifMsg,
      validity: '1week',
      expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      is_read: 0,
      created_at: now
    });

    db.saveData();
    res.json(entry);
  } catch (err) {
    console.error('Error updating BPR:', err);
    res.status(500).json({ error: 'Failed to update BPR entry: ' + err.message });
  }
});

// POST /api/purchase/bpr/:id/request-edit — Purchase Dept requests Admin edit access after 48h
router.post('/bpr/:id/request-edit', auth, (req, res) => {
  try {
    ensureDbCollections();
    if (!req.user || req.user.role !== 'purchase') {
      return res.status(403).json({ error: 'Only Purchase Department users can request edit access' });
    }

    const id = req.params.id;
    const entry = db.data.purchase_bpr.find(item => String(item.id) === String(id));
    if (!entry) {
      return res.status(404).json({ error: 'BPR entry not found' });
    }

    entry.edit_requested = true;
    entry.edit_requested_at = new Date().toISOString();

    const notifId = db.data.autoInc.notifications++;
    const now = new Date().toISOString();
    const notifMsg = `🛒 Edit Access Request: Purchase Dept (${capitalize(entry.branch || 'maalur')}) requested edit access for BPR Entry #${entry.bpr_no || entry.id} (Contractor: ${entry.contractor_name || 'N/A'})`;

    db.data.notifications.push({
      id: notifId,
      sender_id: req.user.id,
      sender_name: req.user.full_name,
      target_user_id: null,
      target_user_name: 'Admin',
      role: 'admin',
      dept: 'purchase',
      branch: entry.branch || null,
      type: 'purchase_edit_request',
      entry_type: 'bpr',
      entry_id: entry.id,
      message: notifMsg,
      validity: '1week',
      expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      is_read: 0,
      created_at: now
    });

    db.data.notifications.push({
      id: db.data.autoInc.notifications++,
      sender_id: req.user.id,
      sender_name: req.user.full_name,
      target_user_id: null,
      target_user_name: 'Manager',
      role: 'manager',
      dept: 'purchase',
      branch: entry.branch || null,
      type: 'purchase_edit_request',
      entry_type: 'bpr',
      entry_id: entry.id,
      message: notifMsg,
      validity: '1week',
      expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      is_read: 0,
      created_at: now
    });

    db.saveData();
    res.json({ success: true, message: 'Edit access request sent to Admin in real time', entry });
  } catch (err) {
    console.error('Error requesting BPR edit access:', err);
    res.status(500).json({ error: 'Failed to request edit access: ' + err.message });
  }
});

// POST /api/purchase/bpr/:id/unlock-edit — Admin grants edit access
router.post('/bpr/:id/unlock-edit', auth, (req, res) => {
  try {
    ensureDbCollections();
    const isAdmin = req.user && (req.user.role === 'admin' || req.user.hasAdminPower);
    if (!isAdmin) {
      return res.status(403).json({ error: 'Only Admin users can grant edit access' });
    }

    const id = req.params.id;
    const entry = db.data.purchase_bpr.find(item => String(item.id) === String(id));
    if (!entry) {
      return res.status(404).json({ error: 'BPR entry not found' });
    }

    entry.is_unlocked = true;
    entry.edit_requested = false;
    entry.unlocked_by = req.user.full_name;
    entry.unlocked_at = new Date().toISOString();

    const notifId = db.data.autoInc.notifications++;
    const now = new Date().toISOString();
    const notifMsg = `🔓 Edit Access Granted: Admin approved edit access for BPR Entry #${entry.bpr_no || entry.id} (Contractor: ${entry.contractor_name || 'N/A'}). You can now edit this entry.`;

    db.data.notifications.push({
      id: notifId,
      sender_id: req.user.id,
      sender_name: req.user.full_name,
      target_user_id: null,
      target_user_name: 'Purchase Department',
      role: 'purchase',
      dept: 'purchase',
      branch: entry.branch || null,
      type: 'purchase_edit_unlocked',
      entry_type: 'bpr',
      entry_id: entry.id,
      message: notifMsg,
      validity: '3day',
      expires_at: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString(),
      is_read: 0,
      created_at: now
    });

    db.data.notifications.push({
      id: db.data.autoInc.notifications++,
      sender_id: req.user.id,
      sender_name: req.user.full_name,
      target_user_id: null,
      target_user_name: 'Manager',
      role: 'manager',
      dept: 'purchase',
      branch: entry.branch || null,
      type: 'purchase_edit_unlocked',
      entry_type: 'bpr',
      entry_id: entry.id,
      message: notifMsg,
      validity: '3day',
      expires_at: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString(),
      is_read: 0,
      created_at: now
    });

    db.saveData();
    res.json({ success: true, message: 'Edit access granted successfully', entry });
  } catch (err) {
    console.error('Error unlocking BPR edit access:', err);
    res.status(500).json({ error: 'Failed to unlock edit access: ' + err.message });
  }
});

// POST /api/purchase/bpr/:id/lock-edit — Admin locks entry edit access
router.post('/bpr/:id/lock-edit', auth, (req, res) => {
  try {
    ensureDbCollections();
    const isAdmin = req.user && (req.user.role === 'admin' || req.user.hasAdminPower);
    if (!isAdmin) {
      return res.status(403).json({ error: 'Only Admin users can lock edit access' });
    }

    const id = req.params.id;
    const entry = db.data.purchase_bpr.find(item => String(item.id) === String(id));
    if (!entry) {
      return res.status(404).json({ error: 'BPR entry not found' });
    }

    entry.is_unlocked = false;
    entry.edit_requested = false;

    const notifMsg = `🔒 Edit Access Locked: Admin locked edit access for BPR Entry #${entry.bpr_no || entry.id} (Contractor: ${entry.contractor_name || 'N/A'}).`;
    const now = new Date().toISOString();

    db.data.notifications.push({
      id: db.data.autoInc.notifications++,
      sender_id: req.user.id,
      sender_name: req.user.full_name,
      target_user_id: null,
      target_user_name: 'Purchase Department',
      role: 'purchase',
      dept: 'purchase',
      branch: entry.branch || null,
      type: 'purchase_edit_locked',
      entry_type: 'bpr',
      entry_id: entry.id,
      message: notifMsg,
      validity: '3day',
      expires_at: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString(),
      is_read: 0,
      created_at: now
    });

    db.data.notifications.push({
      id: db.data.autoInc.notifications++,
      sender_id: req.user.id,
      sender_name: req.user.full_name,
      target_user_id: null,
      target_user_name: 'Manager',
      role: 'manager',
      dept: 'purchase',
      branch: entry.branch || null,
      type: 'purchase_edit_locked',
      entry_type: 'bpr',
      entry_id: entry.id,
      message: notifMsg,
      validity: '3day',
      expires_at: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString(),
      is_read: 0,
      created_at: now
    });

    db.saveData();

    res.json({ success: true, message: 'Entry locked successfully', entry });
  } catch (err) {
    console.error('Error locking BPR entry:', err);
    res.status(500).json({ error: 'Failed to lock entry: ' + err.message });
  }
});

// DELETE /api/purchase/bpr/:id
router.delete('/bpr/:id', auth, (req, res) => {
  try {
    ensureDbCollections();
    if (!req.user || req.user.role !== 'purchase') {
      return res.status(403).json({ error: 'Only Purchase Department users can delete BPR entries' });
    }

    const id = req.params.id;
    const idx = db.data.purchase_bpr.findIndex(item => String(item.id) === String(id));
    if (idx === -1) {
      return res.status(404).json({ error: 'BPR entry not found' });
    }

    const deletedEntry = db.data.purchase_bpr[idx];
    db.data.purchase_bpr.splice(idx, 1);

    const notifMsg = `🗑️ BPR Entry Deleted: Purchase Dept (${capitalize(deletedEntry.branch || 'maalur')}) deleted BPR Entry #${deletedEntry.bpr_no || deletedEntry.id} (Contractor: ${deletedEntry.contractor_name || 'N/A'})`;
    const now = new Date().toISOString();

    db.data.notifications.push({
      id: db.data.autoInc.notifications++,
      sender_id: req.user ? req.user.id : 0,
      sender_name: req.user ? req.user.full_name : 'Purchase Dept',
      target_user_id: null,
      target_user_name: 'Admin',
      role: 'admin',
      dept: 'purchase',
      branch: deletedEntry.branch || 'maalur',
      type: 'purchase',
      entry_type: 'bpr',
      entry_id: deletedEntry.id,
      message: notifMsg,
      validity: '1week',
      expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      is_read: 0,
      created_at: now
    });

    db.data.notifications.push({
      id: db.data.autoInc.notifications++,
      sender_id: req.user ? req.user.id : 0,
      sender_name: req.user ? req.user.full_name : 'Purchase Dept',
      target_user_id: null,
      target_user_name: 'Manager',
      role: 'manager',
      dept: 'purchase',
      branch: deletedEntry.branch || 'maalur',
      type: 'purchase',
      entry_type: 'bpr',
      entry_id: deletedEntry.id,
      message: notifMsg,
      validity: '1week',
      expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      is_read: 0,
      created_at: now
    });

    db.saveData();

    res.json({ success: true, message: 'BPR entry deleted' });
  } catch (err) {
    console.error('Error deleting BPR:', err);
    res.status(500).json({ error: 'Failed to delete BPR entry: ' + err.message });
  }
});

// ─── ABSTRACT ROUTE ─────────────────────────────────────────────────────────

function getEntryYear(item) {
  if (!item) return 2026;
  if (item.year && !isNaN(parseInt(item.year, 10))) {
    return parseInt(item.year, 10);
  }
  const dateStr = item.date || item.created_at;
  if (dateStr) {
    const s = String(dateStr).trim();
    // 1. Matches 4-digit year at start (YYYY-MM-DD or YYYY/MM/DD)
    const matchStart = s.match(/^(\d{4})/);
    if (matchStart) return parseInt(matchStart[1], 10);

    // 2. Matches 4-digit year at end (DD-MM-YYYY or DD/MM/YYYY)
    const matchEnd = s.match(/(\d{4})$/);
    if (matchEnd) return parseInt(matchEnd[1], 10);

    // 3. Matches any 20xx or 21xx 4-digit sequence
    const matchAny = s.match(/(20\d{2}|21\d{2})/);
    if (matchAny) return parseInt(matchAny[1], 10);

    const d = new Date(s);
    if (!isNaN(d.getFullYear())) return d.getFullYear();
  }
  return 2026;
}

// GET /api/purchase/abstract?branch=...&month=...&year=...
router.get('/abstract', auth, (req, res) => {
  try {
    ensureDbCollections();
    const branchArg = (req.query.branch || (req.user && req.user.branch) || 'maalur').toLowerCase();
    const monthArg = req.query.month;
    const yearArg = req.query.year ? parseInt(req.query.year, 10) : null;
    
    let igrList = db.data.purchase_igr.filter(item => (item.branch || 'maalur').toLowerCase() === branchArg);
    let bprList = db.data.purchase_bpr.filter(item => (item.branch || 'maalur').toLowerCase() === branchArg);

    if (yearArg && !isNaN(yearArg)) {
      igrList = igrList.filter(item => getEntryYear(item) === yearArg);
      bprList = bprList.filter(item => getEntryYear(item) === yearArg);
    }

    let calendarMonths = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    
    const igrTotalsByMonth = {};
    const bprTotalsByMonth = {};

    calendarMonths.forEach(m => {
      igrTotalsByMonth[m] = 0;
      bprTotalsByMonth[m] = 0;
    });

    let igrGrandTotal = 0;
    igrList.forEach(item => {
      const val = parseFloat(item.invoice_value) || 0;
      const m = item.month || getMonthNameFromDate(item.date);
      if (igrTotalsByMonth[m] !== undefined) {
        igrTotalsByMonth[m] += val;
      } else {
        igrTotalsByMonth[m] = val;
      }
      igrGrandTotal += val;
    });

    let bprGrandTotal = 0;
    bprList.forEach(item => {
      const val = parseFloat(item.invoice_value) || 0;
      const m = item.month || getMonthNameFromDate(item.date);
      if (bprTotalsByMonth[m] !== undefined) {
        bprTotalsByMonth[m] += val;
      } else {
        bprTotalsByMonth[m] = val;
      }
      bprGrandTotal += val;
    });

    if (monthArg && monthArg.toLowerCase() !== 'all') {
      calendarMonths = calendarMonths.filter(m => m.toLowerCase() === monthArg.toLowerCase());
    }

    const igr_summary = calendarMonths.map(month => ({
      month,
      total_value: igrTotalsByMonth[month] || 0
    }));

    const bpr_summary = calendarMonths.map(month => ({
      month,
      total_value: bprTotalsByMonth[month] || 0
    }));

    res.json({
      igr_summary,
      igr_grand_total: igrGrandTotal,
      bpr_summary,
      bpr_grand_total: bprGrandTotal
    });
  } catch (err) {
    console.error('Error generating abstract:', err);
    res.status(500).json({ error: 'Failed to generate abstract: ' + err.message });
  }
});

// GET /api/purchase/export — Export Purchase data as CSV
router.get('/export', auth, (req, res) => {
  try {
    ensureDbCollections();
    const branchArg = (req.query.branch || (req.user && req.user.branch) || 'maalur').toLowerCase();
    const igrList = db.data.purchase_igr.filter(item => (item.branch || 'maalur').toLowerCase() === branchArg);
    const bprList = db.data.purchase_bpr.filter(item => (item.branch || 'maalur').toLowerCase() === branchArg);

    let csv = 'Type,SL NO,Month,Date,Doc No,Invoice No/Date,Party Name,Description,Taxable Value,Invoice Value\n';
    igrList.forEach((item, idx) => {
      csv += `IGR,${idx + 1},"${item.month || ''}","${item.date || ''}","${item.igr_no || ''}","${item.invoice_no_date || ''}","${item.supplier_name || ''}","${(item.description || '').replace(/"/g, '""')}",${item.taxable_value || 0},${item.invoice_value || 0}\n`;
    });
    bprList.forEach((item, idx) => {
      csv += `BPR,${idx + 1},"${item.month || ''}","${item.date || ''}","${item.bpr_no || ''}","${item.invoice_no_date || ''}","${item.contractor_name || ''}","${(item.description || '').replace(/"/g, '""')}",${item.taxable_value || 0},${item.invoice_value || 0}\n`;
    });

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename=purchase_report_${branchArg}_${new Date().toISOString().split('T')[0]}.csv`);
    res.send(csv);
  } catch (err) {
    res.status(500).json({ error: 'Failed to export purchase data: ' + err.message });
  }
});

// ─── PO (PURCHASE ORDER) ROUTES ──────────────────────────────────────────────

// Helper function to auto-assign unit based on Raw Material name
function computeUnitForRawMaterial(rawMaterial) {
  if (!rawMaterial) return "NOS";
  const name = rawMaterial.toString();
  if (/gsm|ss|alu|ms|bucket|stretch|rod/i.test(name)) return "Kgs";
  if (/thermal|acou/i.test(name)) return "Sqmt";
  if (/tape|bubble/i.test(name)) return "Roll";
  if (/gasket|jtr/i.test(name)) return "Rmt";
  if (/cleats|tube|bracket|corner|handle|gear|bush/i.test(name)) return "NOS";
  return "NOS";
}

// Helper function to auto-assign unit based on Raw Material name

// GET /api/purchase/po?branch=...&month=...&year=...
router.get('/po', auth, (req, res) => {
  try {
    ensureDbCollections();
    const branchArg = (req.query.branch || (req.user && req.user.branch) || 'maalur').toLowerCase();
    const monthArg = req.query.month;
    const yearArg = req.query.year;
    const fromDateArg = req.query.from_date || req.query.from;
    const toDateArg = req.query.to_date || req.query.to;
    let list = db.data.purchase_po.filter(item => (item.branch || 'maalur').toLowerCase() === branchArg);

    if (fromDateArg || toDateArg) {
      list = list.filter(item => {
        const rawDate = item.date || item.po_date || item.created_at || '';
        const d = String(rawDate).split(' ')[0].split('T')[0];
        const rawPoDate = item.po_date || item.date || '';
        const pd = String(rawPoDate).split(' ')[0].split('T')[0];
        const inRange = (val) => {
          if (!val) return false;
          if (fromDateArg && val < fromDateArg) return false;
          if (toDateArg && val > toDateArg) return false;
          return true;
        };
        return inRange(d) || inRange(pd);
      });
    } else {
      if (monthArg && monthArg.toLowerCase() !== 'all') {
        list = list.filter(item => {
          const m = item.month || getMonthNameFromDate(item.date);
          return (m || '').toLowerCase() === monthArg.toLowerCase();
        });
      }

      if (yearArg && yearArg.toLowerCase() !== 'all') {
        list = list.filter(item => String(getEntryYear(item)) === String(yearArg));
      }
    }

    list.sort((a, b) => new Date(a.date || a.created_at) - new Date(b.date || b.created_at));

    const formatted = list.map((item, idx) => ({
      ...item,
      sl_no: idx + 1,
      is_editable: isEntryEditable(item, req.user)
    }));

    res.json(formatted);
  } catch (err) {
    console.error('Error fetching PO entries:', err);
    res.status(500).json({ error: 'Failed to fetch PO entries: ' + err.message });
  }
});

// POST /api/purchase/po
router.post('/po', auth, (req, res) => {
  try {
    ensureDbCollections();

    if (!req.user || (req.user.role !== 'purchase' && req.user.role !== 'admin')) {
      return res.status(403).json({ error: 'Only Purchase Department users or Admin can create PO entries' });
    }

    const {
      date,
      po_no,
      po_date,
      supplier,
      supplier_address,
      payment_terms,
      advance_amount,
      warehouse,
      kind_attn,
      billing_address,
      billing_name,
      billing_mobile,
      delivery_address,
      delivery_name,
      delivery_mobile,
      delivery_date,
      make,
      inv_no,
      igr_no,
      raw_material,
      item_description,
      hsn_code,
      unit,
      qty,
      rate,
      cgst,
      sgst,
      igst,
      trans_as_invoice,
      round_off,
      remarks,
      branch,
      items,
      tax_rate,
      po_category
    } = req.body;

    if (!delivery_date || !String(delivery_date).trim()) {
      return res.status(400).json({ error: 'Delivery Date is required' });
    }

    const parsedQty = parseFloat(qty) || 0;
    const parsedRate = parseFloat(rate) || 0;
    const parsedBasic = parsedQty * parsedRate;

    const parsedCgst = parseFloat(cgst) || 0;
    const parsedSgst = parseFloat(sgst) || 0;
    const parsedIgst = parseFloat(igst) || 0;
    const parsedTrans = parseFloat(trans_as_invoice) || 0;
    const parsedRoundOff = parseFloat(round_off) || 0;

    const computedUnit = unit || computeUnitForRawMaterial(raw_material);
    const transPerUnit = parsedQty > 0 ? (parsedTrans / parsedQty) : 0;
    const total = parsedBasic + parsedCgst + parsedSgst + parsedIgst + parsedTrans + parsedRoundOff;

    const newId = db.data.autoInc.purchase_po++;
    const targetBranch = (branch || req.user.branch || 'maalur').toLowerCase();
    const entryDate = date || new Date().toISOString().split('T')[0];
    const month = getMonthNameFromDate(entryDate);

    const defaultMalurAddr = "Plot No. 94, KIADB Industrial Area, Malur,\n3rd phase, Sy No. 72, Nosigere village Kasaba Hobli, MALUR,\nKarnataka, 563130\nIndia";

    const newEntry = {
      id: newId,
      branch: targetBranch,
      month,
      date: entryDate,
      po_no: po_no || '—',
      po_date: po_date || entryDate,
      supplier: supplier || '—',
      supplier_address: supplier_address || '',
      payment_terms: payment_terms || '90 to 105 days from the date of invoice submission',
      advance_amount: advance_amount || '',
      warehouse: warehouse || 'Camduct Warehouse',
      kind_attn: kind_attn || '',
      billing_address: billing_address || defaultMalurAddr,
      billing_name: billing_name || 'Deepak KV',
      billing_mobile: billing_mobile || '9845013267',
      delivery_address: delivery_address || defaultMalurAddr,
      delivery_name: delivery_name || 'NAVEEN KUMAR S',
      delivery_mobile: delivery_mobile || '9845595113',
      delivery_date: delivery_date || po_date || entryDate,
      make: make || '—',
      inv_no: inv_no || '—',
      igr_no: igr_no || '—',
      raw_material: raw_material || '—',
      item_description: item_description || '',
      hsn_code: hsn_code || '-',
      unit: computedUnit,
      qty: parsedQty,
      rate: parsedRate,
      basic: parsedBasic,
      tax_rate: tax_rate || '18_intra',
      cgst: parsedCgst,
      sgst: parsedSgst,
      igst: parsedIgst,
      trans_as_invoice: parsedTrans,
      trans_per_unit: transPerUnit,
      round_off: parsedRoundOff,
      total: total,
      po_category: po_category || 'raw_materials',
      remarks: remarks || '',
      items: Array.isArray(items) ? items : undefined,
      created_by: req.user.username || req.user.name,
      created_at: new Date().toISOString(),
      is_unlocked: false,
      moderation_status: 'pending'
    };

    db.data.purchase_po.push(newEntry);
    db.saveData();

    res.status(201).json(newEntry);
  } catch (err) {
    console.error('Error creating PO entry:', err);
    res.status(500).json({ error: 'Failed to create PO entry: ' + err.message });
  }
});

// PUT /api/purchase/po/:id
router.put('/po/:id', auth, (req, res) => {
  try {
    ensureDbCollections();
    const id = parseInt(req.params.id, 10);
    const entry = db.data.purchase_po.find(x => x.id === id);

    if (!entry) {
      return res.status(404).json({ error: 'PO entry not found' });
    }

    if (!isEntryEditable(entry, req.user) && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Editing window closed (48h limit). Request unlock from admin.' });
    }

    const {
      date,
      po_no,
      po_date,
      supplier,
      supplier_address,
      payment_terms,
      advance_amount,
      warehouse,
      kind_attn,
      billing_address,
      billing_name,
      billing_mobile,
      delivery_address,
      delivery_name,
      delivery_mobile,
      delivery_date,
      make,
      inv_no,
      igr_no,
      raw_material,
      item_description,
      hsn_code,
      unit,
      qty,
      rate,
      cgst,
      sgst,
      igst,
      trans_as_invoice,
      round_off,
      remarks,
      items,
      tax_rate,
      po_category
    } = req.body;

    if (delivery_date !== undefined && !String(delivery_date).trim()) {
      return res.status(400).json({ error: 'Delivery Date is required' });
    }

    if (po_category !== undefined) entry.po_category = po_category;

    if (date !== undefined) entry.date = date;
    if (date) entry.month = getMonthNameFromDate(date);
    if (po_no !== undefined) entry.po_no = po_no;
    if (po_date !== undefined) entry.po_date = po_date;
    if (supplier !== undefined) entry.supplier = supplier;
    if (supplier_address !== undefined) entry.supplier_address = supplier_address;
    if (payment_terms !== undefined) entry.payment_terms = payment_terms;
    if (advance_amount !== undefined) entry.advance_amount = advance_amount;
    if (warehouse !== undefined) entry.warehouse = warehouse;
    if (kind_attn !== undefined) entry.kind_attn = kind_attn;
    if (billing_address !== undefined) entry.billing_address = billing_address;
    if (billing_name !== undefined) entry.billing_name = billing_name;
    if (billing_mobile !== undefined) entry.billing_mobile = billing_mobile;
    if (delivery_address !== undefined) entry.delivery_address = delivery_address;
    if (delivery_name !== undefined) entry.delivery_name = delivery_name;
    if (delivery_mobile !== undefined) entry.delivery_mobile = delivery_mobile;
    if (delivery_date !== undefined) entry.delivery_date = delivery_date;
    if (make !== undefined) entry.make = make;
    if (inv_no !== undefined) entry.inv_no = inv_no;
    if (igr_no !== undefined) entry.igr_no = igr_no;
    if (raw_material !== undefined) {
      entry.raw_material = raw_material;
      entry.unit = unit || computeUnitForRawMaterial(raw_material);
    }
    if (item_description !== undefined) entry.item_description = item_description;
    if (hsn_code !== undefined) entry.hsn_code = hsn_code;
    if (unit !== undefined) entry.unit = unit;

    if (qty !== undefined) entry.qty = parseFloat(qty) || 0;
    if (rate !== undefined) entry.rate = parseFloat(rate) || 0;
    entry.basic = entry.qty * entry.rate;

    if (items !== undefined) entry.items = items;
    if (tax_rate !== undefined) entry.tax_rate = tax_rate;

    if (cgst !== undefined) entry.cgst = parseFloat(cgst) || 0;
    if (sgst !== undefined) entry.sgst = parseFloat(sgst) || 0;
    if (igst !== undefined) entry.igst = parseFloat(igst) || 0;
    if (trans_as_invoice !== undefined) entry.trans_as_invoice = parseFloat(trans_as_invoice) || 0;
    if (round_off !== undefined) entry.round_off = parseFloat(round_off) || 0;
    if (remarks !== undefined) entry.remarks = remarks;

    entry.trans_per_unit = entry.qty > 0 ? (entry.trans_as_invoice / entry.qty) : 0;
    entry.total = entry.basic + entry.cgst + entry.sgst + entry.igst + entry.trans_as_invoice + (entry.round_off || 0);
    entry.updated_at = new Date().toISOString();
    entry.moderation_status = 'pending'; // reset status to pending on save/update

    db.saveData();
    res.json(entry);
  } catch (err) {
    console.error('Error updating PO entry:', err);
    res.status(500).json({ error: 'Failed to update PO entry: ' + err.message });
  }
});

// DELETE /api/purchase/po/:id
router.delete('/po/:id', auth, (req, res) => {
  try {
    ensureDbCollections();
    const id = parseInt(req.params.id, 10);
    const idx = db.data.purchase_po.findIndex(x => x.id === id);

    if (idx === -1) {
      return res.status(404).json({ error: 'PO entry not found' });
    }

    const entry = db.data.purchase_po[idx];
    entry.updated_at = new Date().toISOString();
    entry.moderation_status = 'pending'; // reset status to pending on save/update

    db.saveData();
    db.data.purchase_po.splice(idx, 1);
    db.saveData();
    res.json({ message: 'PO entry deleted successfully' });
  } catch (err) {
    console.error('Error deleting PO entry:', err);
    res.status(500).json({ error: 'Failed to delete PO entry: ' + err.message });
  }
});

// POST /api/purchase/po/:id/request-edit — Purchase Dept requests Admin edit access after 48h
router.post('/po/:id/request-edit', auth, (req, res) => {
  try {
    ensureDbCollections();
    if (!req.user || req.user.role !== 'purchase') {
      return res.status(403).json({ error: 'Only Purchase Department users can request edit access' });
    }

    const id = req.params.id;
    const entry = db.data.purchase_po.find(item => String(item.id) === String(id));
    if (!entry) {
      return res.status(404).json({ error: 'PO entry not found' });
    }

    entry.edit_requested = true;
    entry.edit_requested_at = new Date().toISOString();

    const notifId = db.data.autoInc.notifications++;
    const now = new Date().toISOString();
    const notifMsg = `🛒 Edit Access Request: Purchase Dept (${capitalize(entry.branch || 'maalur')}) requested edit access for PO Entry #${entry.po_no || entry.id} (Supplier: ${entry.supplier || 'N/A'})`;

    db.data.notifications.push({
      id: notifId,
      sender_id: req.user.id,
      sender_name: req.user.full_name,
      target_user_id: null,
      target_user_name: 'Admin',
      role: 'admin',
      dept: 'purchase',
      branch: entry.branch || null,
      type: 'purchase_edit_request',
      entry_type: 'po',
      entry_id: entry.id,
      message: notifMsg,
      validity: '1week',
      expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      is_read: 0,
      created_at: now
    });

    db.saveData();
    res.json({ success: true, message: 'Edit access request sent to Admin in real time', entry });
  } catch (err) {
    console.error('Error requesting PO edit access:', err);
    res.status(500).json({ error: 'Failed to request edit access: ' + err.message });
  }
});

// POST /api/purchase/po/:id/unlock-edit — Admin grants edit access
router.post('/po/:id/unlock-edit', auth, (req, res) => {
  try {
    ensureDbCollections();
    const isAdmin = req.user && (req.user.role === 'admin' || req.user.hasAdminPower);
    if (!isAdmin) {
      return res.status(403).json({ error: 'Only Admin users can grant edit access' });
    }

    const id = req.params.id;
    const entry = db.data.purchase_po.find(item => String(item.id) === String(id));
    if (!entry) {
      return res.status(404).json({ error: 'PO entry not found' });
    }

    entry.is_unlocked = true;
    entry.edit_requested = false;
    entry.unlocked_by = req.user.full_name;
    entry.unlocked_at = new Date().toISOString();

    db.saveData();
    res.json({ success: true, message: 'PO entry unlocked successfully', entry });
  } catch (err) {
    console.error('Error unlocking PO entry:', err);
    res.status(500).json({ error: 'Failed to unlock PO entry: ' + err.message });
  }
});

// POST /api/purchase/po/:id/lock-edit — Admin locks entry back
router.post('/po/:id/lock-edit', auth, (req, res) => {
  try {
    ensureDbCollections();
    const isAdmin = req.user && (req.user.role === 'admin' || req.user.hasAdminPower);
    if (!isAdmin) {
      return res.status(403).json({ error: 'Only Admin users can lock entries' });
    }

    const id = req.params.id;
    const entry = db.data.purchase_po.find(item => String(item.id) === String(id));
    if (!entry) {
      return res.status(404).json({ error: 'PO entry not found' });
    }

    entry.is_unlocked = false;
    entry.edit_requested = false;

    db.saveData();
    res.json({ success: true, message: 'PO entry locked successfully', entry });
  } catch (err) {
    console.error('Error locking PO entry:', err);
    res.status(500).json({ error: 'Failed to lock PO entry: ' + err.message });
  }
});

// PATCH /api/purchase/po/:id/moderate — Admin approves / rejects / sends for revision
router.patch('/po/:id/moderate', auth, (req, res) => {
  try {
    ensureDbCollections();
    const isAdmin = req.user && (req.user.role === 'admin' || req.user.hasAdminPower);
    if (!isAdmin) {
      return res.status(403).json({ error: 'Only Admin can moderate PO entries' });
    }

    const id = req.params.id;
    const entry = db.data.purchase_po.find(item => String(item.id) === String(id));
    if (!entry) {
      return res.status(404).json({ error: 'PO entry not found' });
    }

    const { status } = req.body;
    if (!['approved', 'rejected', 'revise'].includes(status)) {
      return res.status(400).json({ error: 'Invalid status. Must be approved, rejected, or revise.' });
    }

    entry.moderation_status = status;
    entry.status = status === 'approved' ? 'Approved' : (status === 'rejected' ? 'Rejected' : 'Needs Revision');
    entry.moderated_by = req.user.full_name || req.user.username;
    entry.moderated_at = new Date().toISOString();

    // If revising, unlock the entry so purchase dept can edit
    if (status === 'revise') {
      entry.is_unlocked = true;
      entry.edit_requested = false;
    }

    // Handle Spare Parts / Spare Tools PO approval: update catalog stock
    const isSpareParts = entry.po_category === 'spare_parts' || 
      entry.po_category === 'spare_tools' || 
      (entry.po_no && /^PO-SP-/i.test(entry.po_no)) || 
      (entry.raw_material && /maintenance spare/i.test(entry.raw_material)) || 
      (entry.item_description && /\[maintenance spare\]/i.test(entry.item_description));

    if (isSpareParts && status === 'approved' && !entry.stock_credited) {
      if (!db.data.maintenance_spare_parts_catalog) {
        db.data.maintenance_spare_parts_catalog = [];
      }
      const partName = (entry.raw_material || (entry.items && entry.items[0] && entry.items[0].raw_material) || '').trim().toLowerCase();
      const partCode = (entry.make || (entry.items && entry.items[0] && entry.items[0].make) || '').trim().toLowerCase();
      
      let foundItem = db.data.maintenance_spare_parts_catalog.find(p => 
        (partCode && p.code && p.code.toLowerCase() === partCode) ||
        (partCode && p.part_code && p.part_code.toLowerCase() === partCode) ||
        (partName && p.name && (p.name.toLowerCase() === partName || partName.includes(p.name.toLowerCase()) || p.name.toLowerCase().includes(partName))) ||
        (partName && p.part_name && (p.part_name.toLowerCase() === partName || partName.includes(p.part_name.toLowerCase()) || p.part_name.toLowerCase().includes(partName)))
      );

      const addedQty = parseFloat(entry.qty || (entry.items && entry.items[0] && entry.items[0].qty) || 0) || 0;
      const unitCost = parseFloat(entry.rate || (entry.items && entry.items[0] && entry.items[0].rate) || 0) || 0;

      if (foundItem) {
        foundItem.stock_qty = (foundItem.stock_qty || 0) + addedQty;
        if (unitCost > 0) foundItem.unit_cost = unitCost;
        foundItem.last_restocked = new Date().toISOString().split('T')[0];
      } else if (partName) {
        const newPartCode = partCode && partCode !== 'maintenance spare' ? partCode.toUpperCase() : ('SP-' + Date.now().toString().slice(-4));
        db.data.maintenance_spare_parts_catalog.push({
          code: newPartCode,
          part_code: newPartCode,
          name: entry.raw_material || 'New Spare Part',
          part_name: entry.raw_material || 'New Spare Part',
          category: 'Spares & Tools',
          unit: (entry.unit || 'NOS').toUpperCase(),
          unit_cost: unitCost,
          stock_qty: addedQty,
          min_threshold: 2,
          location: 'Central Spares Shelf',
          last_restocked: new Date().toISOString().split('T')[0]
        });
      }
      entry.stock_credited = true;
    }

    // Send notification to purchase department
    const notifId = db.data.autoInc.notifications++;
    const statusLabel = status === 'approved' ? '✅ Approved' : status === 'rejected' ? '❌ Rejected' : '🔁 Sent for Revision';
    db.data.notifications.push({
      id: notifId,
      sender_id: req.user.id,
      sender_name: req.user.full_name,
      target_user_id: null,
      target_user_name: 'Purchase',
      role: 'purchase',
      dept: 'purchase',
      branch: entry.branch || null,
      type: 'po_moderation',
      entry_type: 'po',
      entry_id: entry.id,
      message: `${statusLabel}: PO #${entry.po_no || entry.id} (${entry.supplier || 'N/A'}) has been ${status} by Admin`,
      is_read: 0,
      created_at: new Date().toISOString()
    });

    db.saveData();
    res.json({ success: true, message: `PO entry ${status} successfully`, entry });
  } catch (err) {
    console.error('Error moderating PO entry:', err);
    res.status(500).json({ error: 'Failed to moderate PO entry: ' + err.message });
  }
});

// POST /api/purchase/po/:id/draft-download — Alert Admin and Manager when Draft PO is downloaded
router.post('/po/:id/draft-download', auth, (req, res) => {
  try {
    ensureDbCollections();
    const id = req.params.id;
    const entry = db.data.purchase_po.find(item => String(item.id) === String(id));
    if (!entry) {
      return res.status(404).json({ error: 'PO entry not found' });
    }

    const now = new Date().toISOString();
    const targetBranch = (entry.branch || (req.user && req.user.branch) || 'maalur').toLowerCase();
    const senderName = req.user ? (req.user.full_name || req.user.username || 'Purchase Dept') : 'Purchase Dept';
    const notifMsg = `📑 Draft PO Downloaded: ${senderName} (${capitalize(targetBranch)}) downloaded Draft PO #${entry.po_no || entry.id} (Supplier: ${entry.supplier || 'N/A'}, Value: ₹${Number(entry.total || 0).toLocaleString('en-IN')})`;

    if (!db.data.notifications) db.data.notifications = [];
    if (!db.data.autoInc) db.data.autoInc = {};
    if (!db.data.autoInc.notifications) db.data.autoInc.notifications = 1;

    // 1. Notify Admin
    db.data.notifications.push({
      id: db.data.autoInc.notifications++,
      sender_id: req.user ? req.user.id : 0,
      sender_name: senderName,
      target_user_id: null,
      target_user_name: 'Admin',
      role: 'admin',
      dept: 'purchase',
      branch: targetBranch,
      type: 'purchase',
      entry_type: 'po',
      entry_id: entry.id,
      message: notifMsg,
      validity: '1week',
      expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      is_read: 0,
      created_at: now
    });

    // 2. Notify Branch Manager
    db.data.notifications.push({
      id: db.data.autoInc.notifications++,
      sender_id: req.user ? req.user.id : 0,
      sender_name: senderName,
      target_user_id: null,
      target_user_name: 'Manager',
      role: 'manager',
      dept: 'purchase',
      branch: targetBranch,
      type: 'purchase',
      entry_type: 'po',
      entry_id: entry.id,
      message: notifMsg,
      validity: '1week',
      expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      is_read: 0,
      created_at: now
    });

    db.saveData();
    res.json({ success: true, message: 'Draft PO download notification recorded' });
  } catch (err) {
    console.error('Error notifying draft PO download:', err);
    res.status(500).json({ error: 'Failed to record draft download notification: ' + err.message });
  }
});

// ─── WO (WORK ORDER) ROUTES ──────────────────────────────────────────────────

// GET /api/purchase/wo
router.get('/wo', auth, (req, res) => {
  try {
    ensureDbCollections();
    const branchArg = (req.query.branch || (req.user && req.user.branch) || 'maalur').toLowerCase();
    const monthArg = req.query.month;
    const yearArg = req.query.year;
    const fromDateArg = req.query.from_date || req.query.from;
    const toDateArg = req.query.to_date || req.query.to;
    let list = db.data.purchase_wo.filter(item => (item.branch || 'maalur').toLowerCase() === branchArg);

    if (fromDateArg || toDateArg) {
      list = list.filter(item => {
        const rawDate = item.date || item.wo_date || item.created_at || '';
        const d = String(rawDate).split(' ')[0].split('T')[0];
        const rawWoDate = item.wo_date || item.date || '';
        const wd = String(rawWoDate).split(' ')[0].split('T')[0];
        const inRange = (val) => {
          if (!val) return false;
          if (fromDateArg && val < fromDateArg) return false;
          if (toDateArg && val > toDateArg) return false;
          return true;
        };
        return inRange(d) || inRange(wd);
      });
    } else {
      if (monthArg && monthArg.toLowerCase() !== 'all') {
        list = list.filter(item => {
          const m = item.month || getMonthNameFromDate(item.date);
          return (m || '').toLowerCase() === monthArg.toLowerCase();
        });
      }

      if (yearArg && yearArg.toLowerCase() !== 'all') {
        list = list.filter(item => String(getEntryYear(item)) === String(yearArg));
      }
    }

    list.sort((a, b) => new Date(a.date || a.created_at) - new Date(b.date || b.created_at));

    const formatted = list.map((item, idx) => ({
      ...item,
      sl_no: idx + 1,
      is_editable: isEntryEditable(item, req.user)
    }));

    res.json(formatted);
  } catch (err) {
    console.error('Error fetching WO entries:', err);
    res.status(500).json({ error: 'Failed to fetch WO entries: ' + err.message });
  }
});

// POST /api/purchase/wo
router.post('/wo', auth, (req, res) => {
  try {
    ensureDbCollections();

    if (!req.user || (req.user.role !== 'purchase' && req.user.role !== 'admin' && !req.user.hasAdminPower)) {
      return res.status(403).json({ error: 'Only Purchase Department users or Admin can create WO entries' });
    }

    const {
      date,
      wo_no,
      wo_date,
      contractor_vendor,
      vendor_name,
      supplier,
      vendor_address,
      supplier_address,
      payment_terms,
      kind_attn,
      project_name,
      invoice_no,
      inv_no,
      invoice_date,
      billing_address,
      billing_name,
      billing_mobile,
      site_name,
      site_address,
      delivery_address,
      order_contact_name,
      site_contact_name,
      delivery_name,
      order_contact_mobile,
      site_mobile,
      delivery_mobile,
      delivery_date,
      work_date,
      description,
      item_description,
      hsn_code,
      unit,
      qty,
      rate,
      basic,
      cgst,
      sgst,
      igst,
      round_off,
      remarks,
      notes,
      branch,
      items,
      tax_rate
    } = req.body;

    if (!project_name || !String(project_name).trim()) {
      return res.status(400).json({ error: 'Project Name is required' });
    }
    if (!String(work_date || delivery_date || '').trim()) {
      return res.status(400).json({ error: 'Work Date is required' });
    }

    const parsedQty = parseFloat(qty) || 0;
    const parsedRate = parseFloat(rate) || 0;
    const parsedBasic = basic !== undefined ? parseFloat(basic) : (parsedQty * parsedRate);

    const parsedCgst = parseFloat(cgst) || 0;
    const parsedSgst = parseFloat(sgst) || 0;
    const parsedIgst = parseFloat(igst) || 0;
    const parsedRoundOff = parseFloat(round_off) || 0;

    const total = parsedBasic + parsedCgst + parsedSgst + parsedIgst + parsedRoundOff;

    const newId = db.data.autoInc.purchase_wo++;
    const targetBranch = (branch || req.user.branch || 'maalur').toLowerCase();
    const entryDate = date || new Date().toISOString().split('T')[0];
    const month = getMonthNameFromDate(entryDate);

    const defaultBillingAddr = "Plot No. 94, KIADB Industrial Area, Malur,\n3rd phase, Sy No. 72, Nosigere village Kasaba Hobli, MALUR,\nKarnataka, 563130\nIndia";
    const defaultSiteAddr = "factory Plot no 94, KIADB Industrial Area,\nMalur 3rd Phase, Sy No 72, Nosigere Village, Kasaba Hobli, MALUR,\nKarnataka, 563130\nIndia";

    const vName = vendor_name || contractor_vendor || supplier || '—';
    const vAddr = vendor_address || supplier_address || '';
    const sAddr = site_address || delivery_address || defaultSiteAddr;
    const cName = order_contact_name || site_contact_name || delivery_name || 'NAVEEN KUMAR S';
    const cMob = order_contact_mobile || site_mobile || delivery_mobile || '9845595113';
    const dDate = delivery_date || work_date || wo_date || entryDate;
    const itemDesc = item_description || description || '';

    const newEntry = {
      id: newId,
      branch: targetBranch,
      month,
      date: entryDate,
      wo_no: wo_no || '—',
      wo_date: wo_date || entryDate,
      vendor_name: vName,
      contractor_vendor: vName,
      supplier: vName,
      vendor_address: vAddr,
      supplier_address: vAddr,
      payment_terms: payment_terms || '15- 30 days from the date invoice submission',
      kind_attn: kind_attn || '',
      project_name: String(project_name).trim(),
      invoice_no: invoice_no || inv_no || '',
      inv_no: invoice_no || inv_no || '',
      invoice_date: invoice_date || '',
      billing_address: billing_address || defaultBillingAddr,
      billing_name: billing_name || 'Deepak KV',
      billing_mobile: billing_mobile || '9845013267',
      site_name: site_name || '',
      site_address: sAddr,
      delivery_address: sAddr,
      order_contact_name: cName,
      site_contact_name: cName,
      delivery_name: cName,
      order_contact_mobile: cMob,
      site_mobile: cMob,
      delivery_mobile: cMob,
      delivery_date: dDate,
      work_date: dDate,
      description: itemDesc,
      item_description: itemDesc,
      hsn_code: hsn_code || '-',
      unit: unit || 'Sqmt',
      qty: parsedQty,
      rate: parsedRate,
      basic: parsedBasic,
      tax_rate: tax_rate || '18_intra',
      cgst: parsedCgst,
      sgst: parsedSgst,
      igst: parsedIgst,
      round_off: parsedRoundOff,
      total: total,
      remarks: remarks || notes || '',
      notes: notes || remarks || '',
      items: Array.isArray(items) ? items : undefined,
      created_by: req.user.username || req.user.name,
      created_at: new Date().toISOString(),
      is_unlocked: false,
      moderation_status: 'pending'
    };

    db.data.purchase_wo.push(newEntry);
    db.saveData();

    res.status(201).json(newEntry);
  } catch (err) {
    console.error('Error creating WO entry:', err);
    res.status(500).json({ error: 'Failed to create WO entry: ' + err.message });
  }
});

// PUT /api/purchase/wo/:id
router.put('/wo/:id', auth, (req, res) => {
  try {
    ensureDbCollections();
    const id = parseInt(req.params.id, 10);
    const entry = db.data.purchase_wo.find(x => x.id === id);

    if (!entry) {
      return res.status(404).json({ error: 'WO entry not found' });
    }

    if (!isEntryEditable(entry, req.user) && req.user.role !== 'admin' && !req.user.hasAdminPower) {
      return res.status(403).json({ error: 'Editing window closed (48h limit). Request unlock from admin.' });
    }

    const {
      date,
      wo_no,
      wo_date,
      contractor_vendor,
      vendor_name,
      supplier,
      vendor_address,
      supplier_address,
      payment_terms,
      kind_attn,
      project_name,
      invoice_no,
      inv_no,
      invoice_date,
      billing_address,
      billing_name,
      billing_mobile,
      site_name,
      site_address,
      delivery_address,
      order_contact_name,
      site_contact_name,
      delivery_name,
      order_contact_mobile,
      site_mobile,
      delivery_mobile,
      delivery_date,
      work_date,
      description,
      item_description,
      hsn_code,
      unit,
      qty,
      rate,
      basic,
      cgst,
      sgst,
      igst,
      round_off,
      remarks,
      notes,
      items,
      tax_rate
    } = req.body;

    if (project_name !== undefined && !String(project_name).trim()) {
      return res.status(400).json({ error: 'Project Name is required' });
    }
    if ((work_date !== undefined || delivery_date !== undefined) && !String(work_date || delivery_date || '').trim()) {
      return res.status(400).json({ error: 'Work Date is required' });
    }

    const parsedQty = parseFloat(qty) || 0;
    const parsedRate = parseFloat(rate) || 0;
    const parsedBasic = basic !== undefined ? parseFloat(basic) : (parsedQty * parsedRate);

    const parsedCgst = parseFloat(cgst) || 0;
    const parsedSgst = parseFloat(sgst) || 0;
    const parsedIgst = parseFloat(igst) || 0;
    const parsedRoundOff = parseFloat(round_off) || 0;

    const total = parsedBasic + parsedCgst + parsedSgst + parsedIgst + parsedRoundOff;
    const entryDate = date || entry.date;

    entry.date = entryDate;
    entry.month = getMonthNameFromDate(entryDate);
    if (wo_no !== undefined) entry.wo_no = wo_no;
    if (wo_date !== undefined) entry.wo_date = wo_date;
    
    const vName = vendor_name || contractor_vendor || supplier;
    if (vName) {
      entry.vendor_name = vName;
      entry.contractor_vendor = vName;
      entry.supplier = vName;
    }
    const vAddr = vendor_address !== undefined ? vendor_address : supplier_address;
    if (vAddr !== undefined) {
      entry.vendor_address = vAddr;
      entry.supplier_address = vAddr;
    }

    if (payment_terms !== undefined) entry.payment_terms = payment_terms;
    if (kind_attn !== undefined) entry.kind_attn = kind_attn;
    if (project_name !== undefined) entry.project_name = String(project_name).trim();
    if (invoice_no !== undefined || inv_no !== undefined) {
      const invVal = invoice_no !== undefined ? invoice_no : inv_no;
      entry.invoice_no = invVal;
      entry.inv_no = invVal;
    }
    if (invoice_date !== undefined) entry.invoice_date = invoice_date;
    if (billing_address !== undefined) entry.billing_address = billing_address;
    if (billing_name !== undefined) entry.billing_name = billing_name;
    if (billing_mobile !== undefined) entry.billing_mobile = billing_mobile;
    if (site_name !== undefined) entry.site_name = site_name;
    
    const sAddr = site_address !== undefined ? site_address : delivery_address;
    if (sAddr !== undefined) {
      entry.site_address = sAddr;
      entry.delivery_address = sAddr;
    }

    const cName = order_contact_name !== undefined ? order_contact_name : (site_contact_name !== undefined ? site_contact_name : delivery_name);
    if (cName !== undefined) {
      entry.order_contact_name = cName;
      entry.site_contact_name = cName;
      entry.delivery_name = cName;
    }

    const cMob = order_contact_mobile !== undefined ? order_contact_mobile : (site_mobile !== undefined ? site_mobile : delivery_mobile);
    if (cMob !== undefined) {
      entry.order_contact_mobile = cMob;
      entry.site_mobile = cMob;
      entry.delivery_mobile = cMob;
    }

    const dDate = delivery_date || work_date;
    if (dDate !== undefined) {
      entry.delivery_date = dDate;
      entry.work_date = dDate;
    }

    const itemDesc = item_description !== undefined ? item_description : description;
    if (itemDesc !== undefined) {
      entry.description = itemDesc;
      entry.item_description = itemDesc;
    }

    if (hsn_code !== undefined) entry.hsn_code = hsn_code;
    if (unit !== undefined) entry.unit = unit;
    entry.qty = parsedQty;
    entry.rate = parsedRate;
    entry.basic = parsedBasic;
    entry.tax_rate = tax_rate || entry.tax_rate;
    entry.cgst = parsedCgst;
    entry.sgst = parsedSgst;
    entry.igst = parsedIgst;
    entry.round_off = parsedRoundOff;
    entry.total = total;
    
    const rem = remarks !== undefined ? remarks : notes;
    if (rem !== undefined) {
      entry.remarks = rem;
      entry.notes = rem;
    }

    if (items !== undefined) entry.items = items;
    entry.updated_at = new Date().toISOString();

    db.saveData();
    res.json(entry);
  } catch (err) {
    console.error('Error updating WO entry:', err);
    res.status(500).json({ error: 'Failed to update WO entry: ' + err.message });
  }
});

// DELETE /api/purchase/wo/:id
router.delete('/wo/:id', auth, (req, res) => {
  try {
    ensureDbCollections();
    const id = parseInt(req.params.id, 10);
    const idx = db.data.purchase_wo.findIndex(x => x.id === id);

    if (idx === -1) {
      return res.status(404).json({ error: 'WO entry not found' });
    }

    const entry = db.data.purchase_wo[idx];
    if (!isEntryEditable(entry, req.user) && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Entry is locked (48h window expired). Admin unlock required.' });
    }

    db.data.purchase_wo.splice(idx, 1);
    db.saveData();

    res.json({ success: true, message: 'WO entry deleted successfully' });
  } catch (err) {
    console.error('Error deleting WO entry:', err);
    res.status(500).json({ error: 'Failed to delete WO entry: ' + err.message });
  }
});

// POST /api/purchase/wo/:id/request-edit
router.post('/wo/:id/request-edit', auth, (req, res) => {
  try {
    ensureDbCollections();
    if (!req.user || req.user.role !== 'purchase') {
      return res.status(403).json({ error: 'Only Purchase Department users can request edit access' });
    }

    const id = req.params.id;
    const entry = db.data.purchase_wo.find(item => String(item.id) === String(id));
    if (!entry) {
      return res.status(404).json({ error: 'WO entry not found' });
    }

    entry.edit_requested = true;
    entry.edit_requested_at = new Date().toISOString();

    const notifId = db.data.autoInc.notifications++;
    const now = new Date().toISOString();
    const notifMsg = `🛒 Edit Access Request: Purchase Dept (${capitalize(entry.branch || 'maalur')}) requested edit access for WO Entry #${entry.wo_no || entry.id} (Contractor: ${entry.contractor_vendor || 'N/A'})`;

    db.data.notifications.push({
      id: notifId,
      sender_id: req.user.id,
      sender_name: req.user.full_name,
      target_user_id: null,
      target_user_name: 'Admin',
      role: 'admin',
      dept: 'purchase',
      branch: entry.branch || null,
      type: 'purchase_edit_request',
      entry_type: 'wo',
      entry_id: entry.id,
      message: notifMsg,
      validity: '1week',
      expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      is_read: 0,
      created_at: now
    });

    db.saveData();
    res.json({ success: true, message: 'Edit access request sent to Admin in real time', entry });
  } catch (err) {
    console.error('Error requesting WO edit access:', err);
    res.status(500).json({ error: 'Failed to request edit access: ' + err.message });
  }
});

// POST /api/purchase/wo/:id/unlock-edit
router.post('/wo/:id/unlock-edit', auth, (req, res) => {
  try {
    ensureDbCollections();
    const isAdmin = req.user && (req.user.role === 'admin' || req.user.hasAdminPower);
    if (!isAdmin) {
      return res.status(403).json({ error: 'Only Admin users can grant edit access' });
    }

    const id = req.params.id;
    const entry = db.data.purchase_wo.find(item => String(item.id) === String(id));
    if (!entry) {
      return res.status(404).json({ error: 'WO entry not found' });
    }

    entry.is_unlocked = true;
    entry.edit_requested = false;
    entry.unlocked_by = req.user.full_name;
    entry.unlocked_at = new Date().toISOString();

    db.saveData();
    res.json({ success: true, message: 'WO entry unlocked successfully', entry });
  } catch (err) {
    console.error('Error unlocking WO entry:', err);
    res.status(500).json({ error: 'Failed to unlock WO entry: ' + err.message });
  }
});

// POST /api/purchase/wo/:id/lock-edit
router.post('/wo/:id/lock-edit', auth, (req, res) => {
  try {
    ensureDbCollections();
    const isAdmin = req.user && (req.user.role === 'admin' || req.user.hasAdminPower);
    if (!isAdmin) {
      return res.status(403).json({ error: 'Only Admin users can lock entries' });
    }

    const id = req.params.id;
    const entry = db.data.purchase_wo.find(item => String(item.id) === String(id));
    if (!entry) {
      return res.status(404).json({ error: 'WO entry not found' });
    }

    entry.is_unlocked = false;
    entry.edit_requested = false;

    db.saveData();
    res.json({ success: true, message: 'WO entry locked successfully', entry });
  } catch (err) {
    console.error('Error locking WO entry:', err);
    res.status(500).json({ error: 'Failed to lock WO entry: ' + err.message });
  }
});

// PATCH /api/purchase/wo/:id/moderate
router.patch('/wo/:id/moderate', auth, (req, res) => {
  try {
    ensureDbCollections();
    const isAdmin = req.user && (req.user.role === 'admin' || req.user.hasAdminPower);
    if (!isAdmin) {
      return res.status(403).json({ error: 'Only Admin can moderate WO entries' });
    }

    const id = req.params.id;
    const entry = db.data.purchase_wo.find(item => String(item.id) === String(id));
    if (!entry) {
      return res.status(404).json({ error: 'WO entry not found' });
    }

    const { status } = req.body;
    if (!['approved', 'rejected', 'revise'].includes(status)) {
      return res.status(400).json({ error: 'Invalid status. Must be approved, rejected, or revise.' });
    }

    entry.moderation_status = status;
    entry.moderated_by = req.user.full_name || req.user.username;
    entry.moderated_at = new Date().toISOString();

    if (status === 'revise') {
      entry.is_unlocked = true;
      entry.edit_requested = false;
    }

    const notifId = db.data.autoInc.notifications++;
    const statusLabel = status === 'approved' ? '✅ Approved' : status === 'rejected' ? '❌ Rejected' : '🔁 Sent for Revision';
    db.data.notifications.push({
      id: notifId,
      sender_id: req.user.id,
      sender_name: req.user.full_name,
      target_user_id: null,
      target_user_name: 'Purchase',
      role: 'purchase',
      dept: 'purchase',
      branch: entry.branch || null,
      type: 'wo_moderation',
      entry_type: 'wo',
      entry_id: entry.id,
      message: `${statusLabel}: WO #${entry.wo_no || entry.id} (${entry.contractor_vendor || 'N/A'}) has been ${status} by Admin`,
      is_read: 0,
      created_at: new Date().toISOString()
    });

    db.saveData();
    res.json({ success: true, message: `WO entry ${status} successfully`, entry });
  } catch (err) {
    console.error('Error moderating WO entry:', err);
    res.status(500).json({ error: 'Failed to moderate WO entry: ' + err.message });
  }
});

// POST /api/purchase/wo/:id/draft-download
router.post('/wo/:id/draft-download', auth, (req, res) => {
  try {
    ensureDbCollections();
    const id = req.params.id;
    const entry = db.data.purchase_wo.find(item => String(item.id) === String(id));
    if (!entry) {
      return res.status(404).json({ error: 'WO entry not found' });
    }

    const now = new Date().toISOString();
    const targetBranch = (entry.branch || (req.user && req.user.branch) || 'maalur').toLowerCase();
    const senderName = req.user ? (req.user.full_name || req.user.username || 'Purchase Dept') : 'Purchase Dept';
    const notifMsg = `📑 Draft WO Downloaded: ${senderName} (${capitalize(targetBranch)}) downloaded Draft WO #${entry.wo_no || entry.id} (Contractor: ${entry.contractor_vendor || 'N/A'}, Value: ₹${Number(entry.total || 0).toLocaleString('en-IN')})`;

    if (!db.data.notifications) db.data.notifications = [];
    if (!db.data.autoInc) db.data.autoInc = {};
    if (!db.data.autoInc.notifications) db.data.autoInc.notifications = 1;

    db.data.notifications.push({
      id: db.data.autoInc.notifications++,
      sender_id: req.user ? req.user.id : 0,
      sender_name: senderName,
      target_user_id: null,
      target_user_name: 'Admin',
      role: 'admin',
      dept: 'purchase',
      branch: targetBranch,
      type: 'purchase',
      entry_type: 'wo',
      entry_id: entry.id,
      message: notifMsg,
      validity: '1week',
      expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      is_read: 0,
      created_at: now
    });

    db.data.notifications.push({
      id: db.data.autoInc.notifications++,
      sender_id: req.user ? req.user.id : 0,
      sender_name: senderName,
      target_user_id: null,
      target_user_name: 'Manager',
      role: 'manager',
      dept: 'purchase',
      branch: targetBranch,
      type: 'purchase',
      entry_type: 'wo',
      entry_id: entry.id,
      message: notifMsg,
      validity: '1week',
      expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      is_read: 0,
      created_at: now
    });

    db.saveData();
    res.json({ success: true, message: 'Draft WO download notification recorded' });
  } catch (err) {
    console.error('Error notifying draft WO download:', err);
    res.status(500).json({ error: 'Failed to record draft download notification: ' + err.message });
  }
});

// ─── MATERIALS ROUTES ────────────────────────────────────────────────────────

// Helper to enrich any material category list with dynamic PO, IGR and Balance statistics
function enrichMaterialCategory(items, poList, igrList) {
  if (!Array.isArray(items)) return [];

  // Map aggregated PO quantities by material
  const poQtyMap = {};
  poList.forEach(entry => {
    const entryItems = extractPoItems(entry);
    entryItems.forEach(it => {
      if (!it.raw_material || !(it.qty > 0)) return;
      const target = matchMaterial(items, it.raw_material);
      const matKey = target ? target.id : it.raw_material.trim().toLowerCase();
      poQtyMap[matKey] = (poQtyMap[matKey] || 0) + (parseFloat(it.qty) || 0);
    });
  });

  // Map aggregated IGR quantities by material
  const igrQtyMap = {};
  igrList.forEach(entry => {
    const entryItems = extractIgrItems(entry);
    entryItems.forEach(it => {
      if (!it.raw_material || !(it.qty > 0)) return;
      const target = matchMaterial(items, it.raw_material);
      const matKey = target ? target.id : it.raw_material.trim().toLowerCase();
      igrQtyMap[matKey] = (igrQtyMap[matKey] || 0) + (parseFloat(it.qty) || 0);
    });
  });

  return items.map(mat => {
    const matKey = mat.id;
    const qtyOrdered = poQtyMap[matKey] || 0;
    const qtyInward = igrQtyMap[matKey] || 0;
    const qtyYetToArrive = Math.max(0, qtyOrdered - qtyInward);
    const qtyInstock = parseFloat(mat.qty) || 0;
    const minQty = (mat.min_qty !== undefined && mat.min_qty !== null && mat.min_qty !== '' && !isNaN(parseFloat(mat.min_qty)))
      ? parseFloat(mat.min_qty)
      : 0;

    const unitStr = mat.displayed_unit || mat.purchased_unit || mat.uom || 'NOS';
    const isKg = unitStr.toLowerCase().includes('kg');
    const balanceMTVal = isKg ? (qtyInstock / 1000) : qtyInstock;
    let isLowStock = false;
    if (minQty > 0) {
      isLowStock = (isKg && minQty < 100) ? (balanceMTVal < minQty || qtyInstock < minQty) : (qtyInstock < minQty);
    } else {
      isLowStock = (qtyInstock <= 0);
    }

    return {
      ...mat,
      unit: unitStr,
      displayed_unit: unitStr,
      uom: unitStr,
      qty: qtyInstock,
      qty_ordered: parseFloat(qtyOrdered.toFixed(2)),
      qty_inward: parseFloat(qtyInward.toFixed(2)),
      qty_yet_to_arrive: parseFloat(qtyYetToArrive.toFixed(2)),
      qty_instock: parseFloat(qtyInstock.toFixed(2)),
      min_qty: minQty,
      is_low_stock: isLowStock
    };
  });
}

// GET /api/purchase/materials — Fetch branch-scoped materials dataset
router.get('/materials', auth, (req, res) => {
  try {
    ensureDbCollections();
    const branch = (req.query.branch || (req.user && req.user.branch) || 'maalur').toLowerCase();
    const branchMaterials = getBranchMaterials(branch);
    if (branch === 'haryana' && branchMaterials) {
      ['consumable_items', 'electric_materials', 'tools'].forEach(cat => {
        if (Array.isArray(branchMaterials[cat])) {
          branchMaterials[cat].forEach(item => {
            if (!item.updated_at) item.qty = 0;
          });
        }
      });
    }

    const { from, to } = req.query;

    // Helper to normalize various date formats to YYYY-MM-DD
    function normalizeDateStr(val) {
      if (!val) return '';
      const s = String(val).trim();
      if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.substring(0, 10);
      const match = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
      if (match) {
        return `${match[3]}-${match[2].padStart(2, '0')}-${match[1].padStart(2, '0')}`;
      }
      const d = new Date(s);
      if (!isNaN(d.getTime())) {
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      }
      return '';
    }

    // Enrich materials across all categories with dynamic PO, IGR and Balance statistics
    let poList = (db.data.purchase_po || []).filter(item => (item.branch || 'maalur').toLowerCase() === branch);
    let igrList = (db.data.purchase_igr || []).filter(item => (item.branch || 'maalur').toLowerCase() === branch);

    if (from || to) {
      const fromFormatted = from ? normalizeDateStr(from) : null;
      const toFormatted = to ? normalizeDateStr(to) : null;

      if (fromFormatted || toFormatted) {
        poList = poList.filter(item => {
          const itemDate = normalizeDateStr(item.date || item.created_at);
          if (!itemDate) return true;
          if (fromFormatted && itemDate < fromFormatted) return false;
          if (toFormatted && itemDate > toFormatted) return false;
          return true;
        });

        igrList = igrList.filter(item => {
          const itemDate = normalizeDateStr(item.date || item.created_at);
          if (!itemDate) return true;
          if (fromFormatted && itemDate < fromFormatted) return false;
          if (toFormatted && itemDate > toFormatted) return false;
          return true;
        });
      }
    }

    const enrichedRawMaterials = enrichMaterialCategory(branchMaterials.raw_materials || [], poList, igrList);
    const enrichedConsumables = enrichMaterialCategory(branchMaterials.consumable_items || [], poList, igrList);
    const enrichedElectric = enrichMaterialCategory(branchMaterials.electric_materials || [], poList, igrList);
    const enrichedTools = enrichMaterialCategory(branchMaterials.tools || [], poList, igrList);

    res.json({
      ...branchMaterials,
      raw_materials: enrichedRawMaterials,
      consumable_items: enrichedConsumables,
      electric_materials: enrichedElectric,
      tools: enrichedTools
    });
  } catch (err) {
    console.error('Error fetching materials:', err);
    res.status(500).json({ error: 'Failed to fetch materials: ' + err.message });
  }
});

// PUT /api/purchase/materials/:category/:id — Update quantity and UOM for branch material item
router.put('/materials/:category/:id', auth, (req, res) => {
  try {
    ensureDbCollections();
    const branch = (req.query.branch || req.body.branch || (req.user && req.user.branch) || 'maalur').toLowerCase();
    const { category, id } = req.params;
    const { qty, uom, min_qty } = req.body;

    const branchMaterials = getBranchMaterials(branch);
    if (!branchMaterials || !branchMaterials[category]) {
      return res.status(404).json({ error: `Invalid materials category ${category} for branch ${branch}` });
    }

    const items = branchMaterials[category];
    const item = items.find(i => String(i.id) === String(id));

    if (!item) {
      return res.status(404).json({ error: `Material item not found in ${branch} branch` });
    }

    if (qty !== undefined) {
      const parsedQty = parseFloat(qty);
      if (!isNaN(parsedQty)) item.qty = parsedQty;
    }

    if (uom !== undefined && String(uom).trim()) {
      item.uom = String(uom).trim();
      if (category === 'raw_materials') {
        item.displayed_unit = String(uom).trim();
      }
    }

    if (min_qty !== undefined) {
      const parsedMinQty = parseFloat(min_qty);
      if (!isNaN(parsedMinQty)) item.min_qty = parsedMinQty;
    }

    item.updated_at = new Date().toISOString();
    item.updated_by = req.user ? (req.user.full_name || req.user.username || 'Purchase Dept') : 'Purchase Dept';
    db.saveData();

    // Create notifications for Admin and Manager with branch info
    const categoryName = category.replace('_', ' ');
    let notifMsg = `[Materials Update (${branch.toUpperCase()})] ${item.updated_by} updated ${categoryName} item "${item.name}": Qty = ${item.qty}, UOM = ${item.uom}`;
    if (min_qty !== undefined) notifMsg += `, Min Qty = ${item.min_qty}`;

    if (!db.data.notifications) db.data.notifications = [];
    if (!db.data.autoInc) db.data.autoInc = {};
    if (!db.data.autoInc.notifications) db.data.autoInc.notifications = 1;

    const senderId = req.user ? (req.user.id || 0) : 0;

    // 1. Notify Admin
    db.data.notifications.push({
      id: db.data.autoInc.notifications++,
      role: 'admin',
      dept: 'purchase',
      branch: branch,
      type: 'materials_update',
      target_user_name: 'Admin',
      message: notifMsg,
      sender_id: senderId,
      sender_name: item.updated_by,
      is_read: 0,
      created_at: new Date().toISOString()
    });

    // 2. Notify Branch Manager
    db.data.notifications.push({
      id: db.data.autoInc.notifications++,
      role: 'manager',
      dept: 'purchase',
      branch: branch,
      type: 'materials_update',
      target_user_name: 'Manager',
      message: notifMsg,
      sender_id: senderId,
      sender_name: item.updated_by,
      is_read: 0,
      created_at: new Date().toISOString()
    });

    db.saveData();
    res.json({ success: true, message: 'Material updated successfully', item, branch });
  } catch (err) {
    console.error('Error updating material:', err);
    res.status(500).json({ error: 'Failed to update material: ' + err.message });
  }
});

// POST /api/purchase/materials/:category — Add a new material item
router.post('/materials/:category', auth, (req, res) => {
  try {
    ensureDbCollections();
    const role = (req.user ? (req.user.role || '') : '').toLowerCase();
    if (role === 'admin' || role === 'manager') {
      return res.status(403).json({ error: 'Only Purchase Department can add new materials. Admin and Manager have view-only access.' });
    }

    const branch = (req.query.branch || req.body.branch || (req.user && req.user.branch) || 'maalur').toLowerCase();
    const { category } = req.params;
    const { name, purchased_unit, consumed_unit, displayed_unit, qty, uom, make } = req.body;

    const validCategories = ['raw_materials', 'consumable_items', 'electric_materials', 'tools'];
    if (!validCategories.includes(category)) {
      return res.status(400).json({ error: `Invalid materials category: ${category}` });
    }

    if (!name || !String(name).trim()) {
      return res.status(400).json({ error: 'Material name or description is required' });
    }

    const trimmedName = String(name).trim();
    const branchMaterials = getBranchMaterials(branch);
    if (!branchMaterials || !branchMaterials[category]) {
      return res.status(404).json({ error: `Materials category ${category} not found for branch ${branch}` });
    }

    const items = branchMaterials[category];
    const existing = items.find(i => i.name && i.name.toLowerCase() === trimmedName.toLowerCase());
    if (existing) {
      return res.status(400).json({ error: `A material with name "${trimmedName}" already exists in this category.` });
    }

    const maxId = items.reduce((max, i) => Math.max(max, parseInt(i.id) || 0), 0);
    const newId = maxId + 1;
    const userName = req.user ? (req.user.full_name || req.user.username || 'Purchase Dept') : 'Purchase Dept';
    const nowIso = new Date().toISOString();

    let newItem;

    if (category === 'raw_materials') {
      newItem = {
        id: newId,
        name: trimmedName,
        purchased_unit: (purchased_unit && String(purchased_unit).trim()) || "Kg's",
        consumed_unit: (consumed_unit && String(consumed_unit).trim()) || "Sqmt",
        displayed_unit: (displayed_unit && String(displayed_unit).trim()) || "Kg's"
      };

      // Add to both branches for global raw material registry consistency
      ['maalur', 'haryana'].forEach(b => {
        if (db.data.purchase_materials && db.data.purchase_materials[b] && Array.isArray(db.data.purchase_materials[b].raw_materials)) {
          const existsInB = db.data.purchase_materials[b].raw_materials.some(i => i.name && i.name.toLowerCase() === trimmedName.toLowerCase());
          if (!existsInB) {
            const bMaxId = db.data.purchase_materials[b].raw_materials.reduce((max, i) => Math.max(max, parseInt(i.id) || 0), 0);
            db.data.purchase_materials[b].raw_materials.push({
              ...newItem,
              id: bMaxId + 1,
              qty: 0,
              min_qty: 0
            });
          }
        }
      });

      if (!db.data.custom_raw_materials.some(r => r.toLowerCase() === trimmedName.toLowerCase())) {
        db.data.custom_raw_materials.push(trimmedName);
      }
    } else {
      const parsedQty = parseFloat(qty);
      newItem = {
        id: newId,
        name: trimmedName,
        make: make ? String(make).trim() : '',
        qty: isNaN(parsedQty) || parsedQty < 0 ? 0 : parsedQty,
        uom: (uom && String(uom).trim()) || 'NOS',
        created_at: nowIso,
        created_by: userName,
        updated_at: nowIso,
        updated_by: userName
      };

      items.push(newItem);

      if (newItem.make && !db.data.custom_makes.some(m => m.toLowerCase() === newItem.make.toLowerCase())) {
        db.data.custom_makes.push(newItem.make);
      }

      // Keep items list synced across both branch stores
      const otherBranch = branch === 'maalur' ? 'haryana' : 'maalur';
      if (db.data.purchase_materials && db.data.purchase_materials[otherBranch] && Array.isArray(db.data.purchase_materials[otherBranch][category])) {
        const otherItems = db.data.purchase_materials[otherBranch][category];
        const existsInOther = otherItems.some(i => i.name && i.name.toLowerCase() === trimmedName.toLowerCase());
        if (!existsInOther) {
          const otherMaxId = otherItems.reduce((max, i) => Math.max(max, parseInt(i.id) || 0), 0);
          otherItems.push({
            id: otherMaxId + 1,
            name: trimmedName,
            make: make ? String(make).trim() : '',
            qty: 0,
            uom: newItem.uom,
            created_at: nowIso,
            created_by: userName
          });
        }
      }
    }

    db.saveData();

    // Create notifications for Admin and Manager with branch info
    const categoryDisplayNames = {
      raw_materials: 'Raw Material',
      consumable_items: 'Consumable Item',
      electric_materials: 'Electrical Material',
      tools: 'Tool'
    };
    const categoryName = categoryDisplayNames[category] || category.replace('_', ' ');
    const notifMsg = `[New Material Added (${branch.toUpperCase()})] ${userName} added new ${categoryName}: "${trimmedName}"`;

    if (!db.data.notifications) db.data.notifications = [];
    if (!db.data.autoInc) db.data.autoInc = {};
    if (!db.data.autoInc.notifications) db.data.autoInc.notifications = 1;

    const senderId = req.user ? (req.user.id || 0) : 0;

    // 1. Notify Admin
    db.data.notifications.push({
      id: db.data.autoInc.notifications++,
      role: 'admin',
      dept: 'purchase',
      branch: branch,
      type: 'materials_update',
      target_user_name: 'Admin',
      message: notifMsg,
      sender_id: senderId,
      sender_name: userName,
      is_read: 0,
      created_at: nowIso
    });

    // 2. Notify Branch Manager
    db.data.notifications.push({
      id: db.data.autoInc.notifications++,
      role: 'manager',
      dept: 'purchase',
      branch: branch,
      type: 'materials_update',
      target_user_name: 'Manager',
      message: notifMsg,
      sender_id: senderId,
      sender_name: userName,
      is_read: 0,
      created_at: nowIso
    });

    db.saveData();
    res.json({ success: true, message: `New ${categoryName} added successfully`, item: newItem, branch });
  } catch (err) {
    console.error('Error adding material:', err);
    res.status(500).json({ error: 'Failed to add material: ' + err.message });
  }
});

// POST /api/purchase/materials/enquiry — Save a new rate enquiry
router.post('/materials/enquiry', auth, (req, res) => {
  try {
    ensureDbCollections();
    const { material_name, supplier_name, supplier_email, message } = req.body;
    const branch = (req.query.branch || req.body.branch || (req.user && req.user.branch) || 'maalur').toLowerCase();

    if (!material_name || !supplier_name || !message) {
      return res.status(400).json({ error: 'Material name, supplier name, and message are required' });
    }

    const role = (req.user ? (req.user.role || 'purchase') : 'purchase').toLowerCase();
    const userId = req.user ? (req.user.id || req.user.username || 1) : 1;
    const userName = req.user ? (req.user.full_name || req.user.username || 'User') : 'User';

    const enquiry = {
      id: db.data.autoInc.rate_enquiries++,
      material_name: String(material_name).trim(),
      supplier_name: String(supplier_name).trim(),
      supplier_email: String(supplier_email || '').trim(),
      message: String(message).trim(),
      sent_by_role: role,
      sent_by_user_id: userId,
      sent_by_user_name: userName,
      branch: branch,
      created_at: new Date().toISOString()
    };

    db.data.rate_enquiries.push(enquiry);
    db.saveData();

    res.json({ success: true, message: 'Rate enquiry sent and recorded successfully', enquiry });
  } catch (err) {
    console.error('Error saving rate enquiry:', err);
    res.status(500).json({ error: 'Failed to save rate enquiry: ' + err.message });
  }
});

// GET /api/purchase/materials/enquiries — Fetch sent rate enquiries with role and branch filters
router.get('/materials/enquiries', auth, (req, res) => {
  try {
    ensureDbCollections();
    const branch = (req.query.branch || (req.user && req.user.branch) || 'maalur').toLowerCase();
    const userRole = (req.user ? (req.user.role || 'purchase') : 'purchase').toLowerCase();
    const targetRole = req.query.role ? req.query.role.toLowerCase() : null;

    let list = (db.data.rate_enquiries || []).filter(e => (e.branch || 'maalur').toLowerCase() === branch);

    if (targetRole === 'myself') {
      list = list.filter(e => e.sent_by_role === userRole);
    } else if (targetRole === 'manager') {
      list = list.filter(e => e.sent_by_role === 'manager');
    } else if (targetRole === 'purchase') {
      list = list.filter(e => e.sent_by_role === 'purchase');
    } else {
      if (userRole === 'manager') {
        list = list.filter(e => e.sent_by_role === 'manager');
      } else if (userRole !== 'admin') {
        list = list.filter(e => e.sent_by_role === 'purchase');
      }
    }

    list.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

    res.json(list);
  } catch (err) {
    console.error('Error fetching rate enquiries:', err);
    res.status(500).json({ error: 'Failed to fetch rate enquiries: ' + err.message });
  }
});

// GET /api/purchase/custom-options — Fetch saved custom suppliers, makes, and raw materials
router.get('/custom-options', auth, (req, res) => {
  try {
    ensureDbCollections();
    res.json({
      custom_suppliers: db.data.custom_suppliers || [],
      custom_makes: db.data.custom_makes || [],
      custom_raw_materials: db.data.custom_raw_materials || []
    });
  } catch (err) {
    console.error('Error fetching custom options:', err);
    res.status(500).json({ error: 'Failed to fetch custom options: ' + err.message });
  }
});

// POST /api/purchase/custom-options — Save a new custom supplier, make, or raw material
router.post('/custom-options', auth, (req, res) => {
  try {
    ensureDbCollections();
    const { type, name } = req.body;
    if (!type || !name || !String(name).trim()) {
      return res.status(400).json({ error: 'Type and name are required' });
    }

    const trimmedName = String(name).trim();
    if (trimmedName === '—' || trimmedName === '-') {
      return res.status(400).json({ error: 'Invalid name' });
    }

    if (type === 'supplier') {
      if (!db.data.custom_suppliers.some(s => s.toLowerCase() === trimmedName.toLowerCase())) {
        db.data.custom_suppliers.push(trimmedName);
      }
    } else if (type === 'make') {
      if (!db.data.custom_makes.some(m => m.toLowerCase() === trimmedName.toLowerCase())) {
        db.data.custom_makes.push(trimmedName);
      }
    } else if (type === 'raw_material') {
      if (!db.data.custom_raw_materials.some(r => r.toLowerCase() === trimmedName.toLowerCase())) {
        db.data.custom_raw_materials.push(trimmedName);
      }

      // Also register in branch raw_materials so Materials tab and Planning see it
      ['maalur', 'haryana'].forEach(b => {
        if (db.data.purchase_materials && db.data.purchase_materials[b] && Array.isArray(db.data.purchase_materials[b].raw_materials)) {
          const items = db.data.purchase_materials[b].raw_materials;
          const exists = items.some(i => i.name && i.name.toLowerCase() === trimmedName.toLowerCase());
          if (!exists) {
            const maxId = items.reduce((max, i) => Math.max(max, parseInt(i.id) || 0), 0);
            items.push({
              id: maxId + 1,
              name: trimmedName,
              purchased_unit: "Kg's",
              consumed_unit: "Sqmt",
              displayed_unit: "Kg's"
            });
          }
        }
      });
    } else {
      return res.status(400).json({ error: 'Invalid type. Allowed types: supplier, make, raw_material' });
    }

    db.saveData();
    res.status(201).json({
      success: true,
      type,
      name: trimmedName,
      custom_suppliers: db.data.custom_suppliers,
      custom_makes: db.data.custom_makes,
      custom_raw_materials: db.data.custom_raw_materials
    });
  } catch (err) {
    console.error('Error saving custom option:', err);
    res.status(500).json({ error: 'Failed to save custom option: ' + err.message });
  }
});

// ─── ATTENDANCE MODULE (Staff, SUISPL, ABSIPL, Security) ───────────────────

function parseAttendanceDateIso(val) {
  if (val === undefined || val === null || val === '') return '';
  if (typeof val === 'number' && !isNaN(val)) {
    const epoch = Date.UTC(1899, 11, 30);
    const d = new Date(epoch + Math.round(val) * 86400000);
    if (!isNaN(d.getTime())) return d.toISOString().split('T')[0];
  }
  const s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);

  const months = {
    jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
    jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12'
  };
  // e.g. 04-Aug-2026 or 04 Aug 2026
  let m = s.match(/^(\d{1,2})[\-\s\.]([A-Za-z]{3,})[\-\s\.](\d{2,4})/);
  if (m) {
    const mon = months[m[2].slice(0, 3).toLowerCase()];
    if (mon) {
      const yr = m[3].length === 2 ? `20${m[3]}` : m[3];
      return `${yr}-${mon}-${m[1].padStart(2, '0')}`;
    }
  }
  // e.g. Aug 04 2026
  m = s.match(/^([A-Za-z]{3,})\s+(\d{1,2}),?\s+(\d{4})/);
  if (m) {
    const mon = months[m[1].slice(0, 3).toLowerCase()];
    if (mon) return `${m[3]}-${mon}-${m[2].padStart(2, '0')}`;
  }
  // e.g. 04/08/2026 or 04-08-2026
  m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;

  const d = new Date(s);
  if (!isNaN(d.getTime())) return d.toISOString().split('T')[0];
  return '';
}

function ensureRosterCategory(branch, category) {
  if (!db.data.attendance_roster) db.data.attendance_roster = {};
  if (!db.data.attendance_roster[branch]) db.data.attendance_roster[branch] = {};
  if (!Array.isArray(db.data.attendance_roster[branch][category])) {
    db.data.attendance_roster[branch][category] = [];
  }
  return db.data.attendance_roster[branch][category];
}

function upsertRosterMember(branch, category, member) {
  const roster = ensureRosterCategory(branch, category);
  const codeKey = String(member.e_code || '').trim().toLowerCase();
  const nameKey = String(member.name || '').trim().toLowerCase();
  if (!nameKey) return;

  const existing = roster.find(m =>
    (codeKey && String(m.e_code || '').trim().toLowerCase() === codeKey) ||
    (!codeKey && String(m.name || '').trim().toLowerCase() === nameKey) ||
    (String(m.name || '').trim().toLowerCase() === nameKey && !m.e_code)
  );
  if (existing) {
    if (member.e_code && !existing.e_code) existing.e_code = member.e_code;
    if (member.department) existing.department = member.department;
    if (member.shift) existing.shift = member.shift;
    if (member.sno) existing.sno = member.sno;
  } else {
    roster.push({
      sno: member.sno || roster.length + 1,
      e_code: member.e_code || '',
      name: member.name,
      department: member.department || 'General',
      shift: member.shift || 'GS'
    });
  }
}

function upsertAttendanceRecord(branch, category, rec) {
  if (!db.data.purchase_attendance) db.data.purchase_attendance = [];
  const codeKey = String(rec.e_code || '').trim().toLowerCase();
  const nameKey = String(rec.name || '').trim().toLowerCase();
  const dateKey = String(rec.date || '').trim();
  if (!dateKey || !nameKey) return null;

  const existing = db.data.purchase_attendance.find(r =>
    (r.branch || 'maalur').toLowerCase() === branch &&
    (r.category || '').toLowerCase() === category &&
    r.date === dateKey &&
    (
      (codeKey && String(r.e_code || '').trim().toLowerCase() === codeKey) ||
      (String(r.name || '').trim().toLowerCase() === nameKey)
    )
  );

  if (existing) {
    Object.assign(existing, {
      e_code: rec.e_code !== undefined ? rec.e_code : existing.e_code,
      name: rec.name || existing.name,
      department: rec.department || existing.department,
      shift: rec.shift !== undefined ? rec.shift : existing.shift,
      in_time: rec.in_time !== undefined ? rec.in_time : existing.in_time,
      out_time: rec.out_time !== undefined ? rec.out_time : existing.out_time,
      work_dur: rec.work_dur !== undefined ? rec.work_dur : existing.work_dur,
      ot: rec.ot !== undefined ? rec.ot : existing.ot,
      tot_dur: rec.tot_dur !== undefined ? rec.tot_dur : existing.tot_dur,
      status: rec.status || existing.status,
      remarks: rec.remarks !== undefined ? rec.remarks : existing.remarks,
      updated_at: new Date().toISOString()
    });
    return existing;
  }

  const newRec = {
    id: db.data.autoInc.purchase_attendance++,
    branch,
    category,
    date: dateKey,
    sno: rec.sno || '',
    e_code: rec.e_code || '',
    name: rec.name,
    department: rec.department || 'General',
    shift: rec.shift || 'GS',
    in_time: rec.in_time || '',
    out_time: rec.out_time || '',
    work_dur: rec.work_dur || '',
    ot: rec.ot || '',
    tot_dur: rec.tot_dur || '',
    status: rec.status || 'Present',
    remarks: rec.remarks || '',
    created_at: new Date().toISOString()
  };
  db.data.purchase_attendance.push(newRec);
  return newRec;
}

// GET /api/purchase/attendance
router.get('/attendance', auth, (req, res) => {
  try {
    ensureDbCollections();
    const branch = (req.query.branch || (req.user && req.user.branch) || 'maalur').toLowerCase();
    const category = (req.query.category || 'staff').toLowerCase();
    const date = (req.query.date || new Date().toISOString().split('T')[0]).trim();

    const allBranchCat = db.data.purchase_attendance.filter(r =>
      (r.branch || 'maalur').toLowerCase() === branch &&
      (r.category || '').toLowerCase() === category
    );

    const availableDates = Array.from(new Set(allBranchCat.map(r => r.date).filter(Boolean))).sort().reverse();
    const dayRecords = allBranchCat.filter(r => r.date === date);
    const roster = ensureRosterCategory(branch, category);

    // Merge roster members who haven't been marked yet for this date
    const merged = [...dayRecords];
    roster.forEach((m, idx) => {
      const mCode = String(m.e_code || '').trim().toLowerCase();
      const mName = String(m.name || '').trim().toLowerCase();
      const found = merged.some(r =>
        (mCode && String(r.e_code || '').trim().toLowerCase() === mCode) ||
        String(r.name || '').trim().toLowerCase() === mName
      );
      if (!found) {
        merged.push({
          id: null,
          branch,
          category,
          date,
          sno: m.sno || idx + 1,
          e_code: m.e_code || '',
          name: m.name,
          department: m.department || 'General',
          shift: m.shift || 'GS',
          in_time: '',
          out_time: '',
          work_dur: '',
          ot: '',
          tot_dur: '',
          status: 'Pending',
          remarks: ''
        });
      }
    });

    res.json({
      success: true,
      branch,
      category,
      date,
      records: merged,
      roster_count: roster.length,
      available_dates: availableDates
    });
  } catch (err) {
    console.error('Error fetching attendance:', err);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/purchase/attendance (save single or batch daily records)
router.post('/attendance', auth, (req, res) => {
  try {
    ensureDbCollections();
    const branch = (req.body.branch || req.query.branch || (req.user && req.user.branch) || 'maalur').toLowerCase();
    const category = (req.body.category || 'staff').toLowerCase();
    const date = (req.body.date || new Date().toISOString().split('T')[0]).trim();

    const list = Array.isArray(req.body.records) ? req.body.records : [req.body];
    const saved = [];
    list.forEach((item, idx) => {
      const name = String(item.name || '').trim();
      if (!name) return;
      upsertRosterMember(branch, category, {
        sno: item.sno || idx + 1,
        e_code: item.e_code || '',
        name,
        department: item.department || 'General',
        shift: item.shift || 'GS'
      });
      const rec = upsertAttendanceRecord(branch, category, {
        date: item.date || date,
        sno: item.sno || idx + 1,
        e_code: item.e_code || '',
        name,
        department: item.department || 'General',
        shift: item.shift || 'GS',
        in_time: item.in_time || '',
        out_time: item.out_time || '',
        work_dur: item.work_dur || '',
        ot: item.ot || '',
        tot_dur: item.tot_dur || '',
        status: item.status || 'Present',
        remarks: item.remarks || ''
      });
      if (rec) saved.push(rec);
    });

    db.saveData();
    res.json({ success: true, count: saved.length, records: saved });
  } catch (err) {
    console.error('Error saving attendance:', err);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/purchase/attendance/upload (parse Daily Attendance Report workbook: STAFF, SUISPL, ABSIPL, SECURITY)
router.post('/attendance/upload', auth, uploadAttendanceMem.single('file'), (req, res) => {
  try {
    ensureDbCollections();
    if (!req.file || !req.file.buffer) {
      return res.status(400).json({ error: 'Please upload an Excel workbook (.xlsx / .xls)' });
    }
    const branch = (req.body.branch || req.query.branch || (req.user && req.user.branch) || 'maalur').toLowerCase();
    const wb = XLSX.read(req.file.buffer, { type: 'buffer' });

    const importedDates = new Set();
    const categoryCounts = { staff: 0, suispl: 0, absipl: 0, security: 0 };

    // 1. Parse STAFF, SUISPL, ABSIPL (Daily Attendance Report Basic Report layout)
    ['staff', 'suispl', 'absipl'].forEach(catKey => {
      const sheetName = wb.SheetNames.find(n => n.trim().toLowerCase() === catKey);
      if (!sheetName) return;
      const ws = wb.Sheets[sheetName];
      const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });

      let reportDate = '';
      // Find date in Row 3 (col B) or Row 7 (Attendance Date)
      for (let r = 0; r < Math.min(aoa.length, 15); r++) {
        const row = aoa[r] || [];
        const bVal = String(row[1] || '').trim();
        if (/attendance\s*date/i.test(bVal)) {
          for (let c = 2; c < row.length; c++) {
            const parsed = parseAttendanceDateIso(row[c]);
            if (parsed) { reportDate = parsed; break; }
          }
        }
        if (!reportDate && /to/i.test(bVal)) {
          const part = bVal.split(/to/i)[0].trim();
          const parsed = parseAttendanceDateIso(part);
          if (parsed) reportDate = parsed;
        }
      }
      if (!reportDate) reportDate = new Date().toISOString().split('T')[0];

      let currentDept = 'General';
      let inTable = false;

      for (let r = 0; r < aoa.length; r++) {
        const row = aoa[r] || [];
        const colB = String(row[1] || '').trim();
        const colC = String(row[2] || '').trim();
        const colD = String(row[3] || '').trim();

        if (/^department$/i.test(colB)) {
          // Find department name in cols C..J
          for (let c = 2; c <= 10; c++) {
            const v = String(row[c] || '').trim();
            if (v) { currentDept = v; break; }
          }
          inTable = false;
          continue;
        }

        if (/^sno$/i.test(colB) && /e\.?\s*code/i.test(colC)) {
          inTable = true;
          continue;
        }

        if (inTable) {
          // Employee row: col B is SNo (numeric), col D is Name
          if (!colD && !colC) continue;
          if (/^total|^printed|^department/i.test(colB)) { inTable = false; continue; }

          const sno = colB;
          const e_code = colC;
          const name = colD;
          if (!name) continue;

          const shift = String(row[5] || '').trim() || 'GS';
          const in_time = String(row[7] || '').trim();
          const out_time = String(row[8] || '').trim();
          const work_dur = String(row[10] || '').trim();
          const ot = String(row[11] || '').trim();
          const tot_dur = String(row[12] || '').trim();
          let status = String(row[13] || '').trim();
          const remarks = String(row[15] || '').trim();

          if (!status) {
            if (in_time && out_time) status = 'Present';
            else if (in_time) status = 'Absent (No OutPunch)';
            else if (/leave/i.test(remarks)) status = 'Leave';
            else if (/new joined/i.test(remarks)) status = 'Present';
            else status = 'Absent';
          }

          upsertRosterMember(branch, catKey, { sno, e_code, name, department: currentDept, shift });
          upsertAttendanceRecord(branch, catKey, {
            date: reportDate,
            sno,
            e_code,
            name,
            department: currentDept,
            shift,
            in_time,
            out_time,
            work_dur,
            ot,
            tot_dur,
            status,
            remarks
          });
          importedDates.add(reportDate);
          categoryCounts[catKey]++;
        }
      }
    });

    // 2. Parse SECURITY sheet (Monthly Day/Nyt matrix)
    const secSheetName = wb.SheetNames.find(n => n.trim().toLowerCase() === 'security');
    if (secSheetName) {
      const ws = wb.Sheets[secSheetName];
      const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });

      // Detect month/year from row 2 (index 1), e.g., "ATTENDANCE FOR THE MONTH OF AUGUST-2026"
      let secYear = String(new Date().getFullYear());
      const titleStr = String((aoa[1] && aoa[1][0]) || '');
      const yrMatch = titleStr.match(/\b(20\d{2})\b/);
      if (yrMatch) secYear = yrMatch[1];

      const dateRow = aoa[2] || []; // Row 3: 1-Aug, 2-Aug, ...
      const shiftRow = aoa[3] || []; // Row 4: Day, Nyt, ...

      // Build column -> { dateIso, shift } map
      const colMeta = {};
      let lastDateIso = '';
      for (let c = 2; c < dateRow.length; c++) {
        const hdr = dateRow[c];
        const hdrStr = String(hdr || '').trim();
        if (/present|absent|total|w\/o/i.test(hdrStr)) break;

        let parsedIso = '';
        if (typeof hdr === 'number' && !isNaN(hdr)) {
          parsedIso = parseAttendanceDateIso(hdr);
          if (parsedIso && yrMatch) parsedIso = `${secYear}-${parsedIso.slice(5)}`;
        } else if (hdrStr) {
          parsedIso = parseAttendanceDateIso(`${hdrStr}-${secYear}`) || parseAttendanceDateIso(hdrStr);
        }
        if (parsedIso) lastDateIso = parsedIso;

        const shiftLabel = String(shiftRow[c] || '').trim() || 'Day';
        if (lastDateIso) {
          colMeta[c] = { dateIso: lastDateIso, shift: shiftLabel };
        }
      }

      const codeStatusMap = {
        P: 'Present',
        CV: 'Present',
        A: 'Absent',
        L: 'Leave',
        WO: 'Week Off',
        H: 'Holiday'
      };

      for (let r = 4; r < aoa.length; r++) {
        const row = aoa[r] || [];
        const sno = String(row[0] || '').trim();
        const name = String(row[1] || '').trim();
        if (!name || /total/i.test(name)) continue;

        upsertRosterMember(branch, 'security', { sno, e_code: '', name, department: 'Security', shift: 'Day/Nyt' });

        // Group Day & Nyt marks per date for this member
        const byDate = {};
        Object.keys(colMeta).forEach(colIdxStr => {
          const cIdx = Number(colIdxStr);
          const mark = String(row[cIdx] || '').trim().toUpperCase();
          if (!mark) return;
          const { dateIso, shift } = colMeta[cIdx];
          if (!byDate[dateIso]) byDate[dateIso] = [];
          byDate[dateIso].push({ mark, shift });
        });

        Object.entries(byDate).forEach(([dateIso, entries]) => {
          const primary = entries[0];
          const status = codeStatusMap[primary.mark] || primary.mark;
          const shifts = entries.map(e => `${e.shift}: ${e.mark}`).join(', ');
          upsertAttendanceRecord(branch, 'security', {
            date: dateIso,
            sno,
            e_code: '',
            name,
            department: 'Security',
            shift: entries.map(e => e.shift).join('/'),
            in_time: '',
            out_time: '',
            work_dur: '',
            ot: '',
            tot_dur: '',
            status,
            remarks: shifts
          });
          importedDates.add(dateIso);
          categoryCounts.security++;
        });
      }
    }

    db.saveData();
    const sortedDates = Array.from(importedDates).sort().reverse();
    res.json({
      success: true,
      imported_count: Object.values(categoryCounts).reduce((a, b) => a + b, 0),
      categories: categoryCounts,
      dates: sortedDates,
      primary_date: sortedDates[0] || new Date().toISOString().split('T')[0]
    });
  } catch (err) {
    console.error('Error uploading attendance workbook:', err);
    res.status(500).json({ error: 'Failed to parse attendance workbook: ' + err.message });
  }
});

// GET /api/purchase/attendance/export
router.get('/attendance/export', auth, (req, res) => {
  try {
    ensureDbCollections();
    const branch = (req.query.branch || (req.user && req.user.branch) || 'maalur').toLowerCase();
    const fromDate = (req.query.from_date || '').trim();
    const toDate = (req.query.to_date || '').trim();

    let records = (db.data.purchase_attendance || []).filter(r => (r.branch || 'maalur').toLowerCase() === branch);
    if (fromDate) records = records.filter(r => (r.date || '') >= fromDate);
    if (toDate) records = records.filter(r => (r.date || '') <= toDate);

    records.sort((a, b) => (a.date || '').localeCompare(b.date || '') || (Number(a.sno) || 0) - (Number(b.sno) || 0));

    const wb = XLSX.utils.book_new();
    const cats = [
      { key: 'staff', sheet: 'STAFF', label: 'Camduct (Staff)' },
      { key: 'suispl', sheet: 'SUISPL', label: 'SUISPL' },
      { key: 'absipl', sheet: 'ABSIPL', label: 'ABSIPL' },
      { key: 'security', sheet: 'SECURITY', label: 'Security' }
    ];

    const summaryAoa = [
      [`Camduct Manpower & Attendance Summary (${branch.toUpperCase()})`],
      ['Contract', 'Records Logged', 'Present', 'Leave / Off', 'Absent']
    ];

    let totRecs = 0, totPres = 0, totLeave = 0, totAbs = 0;
    cats.forEach(c => {
      const catRecs = records.filter(r => (r.category || '').toLowerCase() === c.key);
      const pres = catRecs.filter(r => /^present$/i.test(r.status || '')).length;
      const abs = catRecs.filter(r => /absent/i.test(r.status || '')).length;
      const lv = catRecs.length - pres - abs;
      totRecs += catRecs.length; totPres += pres; totLeave += lv; totAbs += abs;
      summaryAoa.push([c.label, catRecs.length, pres, lv, abs]);
    });
    summaryAoa.push(['Total', totRecs, totPres, totLeave, totAbs]);

    const wsSum = XLSX.utils.aoa_to_sheet(summaryAoa);
    wsSum['!cols'] = [{ wch: 24 }, { wch: 16 }, { wch: 12 }, { wch: 14 }, { wch: 12 }];
    XLSX.utils.book_append_sheet(wb, wsSum, 'SUMMARY');

    cats.forEach(c => {
      const catRecs = records.filter(r => (r.category || '').toLowerCase() === c.key);
      const aoa = [
        ['Date', 'SNo', 'E. Code', 'Name', 'Department', 'Shift', 'InTime', 'OutTime', 'Work Dur.', 'OT', 'Tot. Dur.', 'Status', 'Remarks'],
        ...catRecs.map((r, idx) => [
          r.date || '',
          r.sno || idx + 1,
          r.e_code || '',
          r.name || '',
          r.department || '',
          r.shift || '',
          r.in_time || '',
          r.out_time || '',
          r.work_dur || '',
          r.ot || '',
          r.tot_dur || '',
          r.status || '',
          r.remarks || ''
        ])
      ];
      const ws = XLSX.utils.aoa_to_sheet(aoa);
      ws['!cols'] = [
        { wch: 13 }, { wch: 8 }, { wch: 12 }, { wch: 24 }, { wch: 16 },
        { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 11 }, { wch: 9 },
        { wch: 11 }, { wch: 22 }, { wch: 24 }
      ];
      XLSX.utils.book_append_sheet(wb, ws, c.sheet);
    });

    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    const rangeTag = (fromDate || toDate) ? `${fromDate || 'Start'}_to_${toDate || 'End'}` : 'All_Dates';
    res.setHeader('Content-Disposition', `attachment; filename="CamDuct_${branch}_Attendance_${rangeTag}.xlsx"`);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.send(buf);
  } catch (err) {
    console.error('Error exporting attendance excel:', err);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
