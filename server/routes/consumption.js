const express = require('express');
const router = express.Router();
const db = require('../db');
const auth = require('../middleware/auth');

const LOCK_DURATION_MS = 48 * 60 * 60 * 1000; // 48 hours

function isConsumptionLocked(entry) {
  if (!entry) return false;
  const refTime = entry.is_unlocked && entry.unlocked_at
    ? new Date(entry.unlocked_at).getTime()
    : new Date(entry.created_at || entry.date).getTime();

  if (isNaN(refTime)) return false;
  return (Date.now() - refTime) >= LOCK_DURATION_MS;
}

// POST /api/consumption/entry — Create new consumption entry
router.post('/entry', auth, (req, res) => {
  try {
    const data = req.body;
    const user = req.user;
    const branch = (req.query.branch || user.branch || 'maalur').toLowerCase();

    // 1. Validate required fields
    if (!data.date || !data.raw_material || data.planning_sqmt === undefined) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    // 2. Insert into consumption_entries
    const entryId = db.data.autoInc.consumption_entries++;
    const now = new Date().toISOString();

    const newEntry = {
      id: entryId,
      branch: branch,
      created_by: user.id,
      created_by_name: user.username,
      created_at: now,
      updated_at: now,
      is_unlocked: false,
      unlocked_at: null,
      unlocked_by: null,
      edit_requested: false,
      edit_requested_at: null,
      ...data
    };

    db.data.consumption_entries.push(newEntry);

    // 3. Deduct from purchase_materials
    let materialsList = [];
    if (db.data.purchase_materials && db.data.purchase_materials[branch] && db.data.purchase_materials[branch].raw_materials) {
      materialsList = db.data.purchase_materials[branch].raw_materials;
    }

    const targetMaterial = materialsList.find(m => m.name.toLowerCase().trim() === data.raw_material.toLowerCase().trim());

    if (targetMaterial) {
      let currentQty = parseFloat(targetMaterial.qty) || 0;
      let feedQty = parseFloat(data.feed_qty) || 0;
      let newQty = currentQty - feedQty;
      targetMaterial.qty = newQty.toFixed(2);
      targetMaterial.updated_at = now;

      // Check if stock dropped below min_qty threshold
      const isKg = (targetMaterial.displayed_unit || targetMaterial.purchased_unit || '').toLowerCase().includes('kg');
      const minQty = parseFloat(targetMaterial.min_qty) || 0;
      const balanceMTVal = isKg ? (newQty / 1000) : newQty;
      const comparisonVal = (isKg && minQty < 100) ? balanceMTVal : newQty;
      const isBelowMin = (minQty > 0 && comparisonVal < minQty) || (minQty === 0 && newQty <= 0);

      if (isBelowMin) {
        const uom = targetMaterial.displayed_unit || targetMaterial.purchased_unit || '';
        db.data.notifications.unshift({
          id: db.data.autoInc.notifications++,
          sender_id: user.id,
          sender_name: user.username || 'Consumption Dept',
          target_user_id: null,
          target_user_name: 'Purchase Department',
          role: 'purchase',
          dept: 'purchase',
          branch: branch,
          type: 'LOW_STOCK_ALERT',
          material_name: targetMaterial.name,
          current_qty: newQty,
          min_qty: minQty,
          message: `⚠️ Low Stock Alert: Raw Material "${targetMaterial.name}" has dropped below minimum threshold (${newQty.toFixed(2)} ${uom} remaining, Min: ${minQty}). Please place a purchase order.`,
          validity: '1week',
          expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
          is_read: 0,
          created_at: now
        });
      }
    }

    // 4. Send Notification to Admin/Manager
    ['admin', 'manager'].forEach(targetRole => {
      db.data.notifications.unshift({
        id: db.data.autoInc.notifications++,
        sender_id: user.id,
        sender_name: user.full_name || user.username || 'Consumption Dept',
        target_user_id: null,
        target_user_name: targetRole === 'admin' ? 'Admin' : 'Manager',
        role: targetRole,
        dept: 'consumption',
        type: 'CONSUMPTION_ENTRY',
        title: 'New Consumption Entry',
        message: `A new consumption entry was added for ${data.raw_material} by ${user.username}.`,
        branch: branch,
        is_read: 0,
        created_at: now
      });
    });

    db.saveData();
    res.json({ success: true, message: 'Consumption entry saved successfully', entry: newEntry });

  } catch (error) {
    console.error('Error saving consumption entry:', error);
    res.status(500).json({ error: 'Failed to save consumption entry' });
  }
});

// PUT /api/consumption/entries/:id — Edit consumption entry (enforces 48h lock for consumption role)
router.put('/entries/:id', auth, (req, res) => {
  try {
    const id = req.params.id;
    const data = req.body;
    const user = req.user;
    const branch = (req.query.branch || user.branch || 'maalur').toLowerCase();

    const entry = db.data.consumption_entries.find(e => String(e.id) === String(id));
    if (!entry) {
      return res.status(404).json({ error: 'Consumption entry not found' });
    }

    // Enforce 48h lock on consumption role users
    if (user.role === 'consumption' && isConsumptionLocked(entry)) {
      return res.status(403).json({ error: 'Entry is locked (48-hour edit window expired). Request unlock from Admin to edit.' });
    }

    // Adjust warehouse stock if feed_qty or raw_material changed
    const now = new Date().toISOString();
    let materialsList = [];
    if (db.data.purchase_materials && db.data.purchase_materials[branch] && db.data.purchase_materials[branch].raw_materials) {
      materialsList = db.data.purchase_materials[branch].raw_materials;
    }

    const oldFeedQty = parseFloat(entry.feed_qty) || 0;
    const oldMaterialName = (entry.raw_material || '').toLowerCase().trim();
    const newFeedQty = parseFloat(data.feed_qty) || 0;
    const newMaterialName = (data.raw_material || '').toLowerCase().trim();

    // 1. Refund old feed quantity
    const oldTargetMat = materialsList.find(m => m.name.toLowerCase().trim() === oldMaterialName);
    if (oldTargetMat) {
      oldTargetMat.qty = (parseFloat(oldTargetMat.qty || 0) + oldFeedQty).toFixed(2);
      oldTargetMat.updated_at = now;
    }

    // 2. Deduct new feed quantity
    const newTargetMat = materialsList.find(m => m.name.toLowerCase().trim() === newMaterialName);
    if (newTargetMat) {
      newTargetMat.qty = (parseFloat(newTargetMat.qty || 0) - newFeedQty).toFixed(2);
      newTargetMat.updated_at = now;
    }

    // Update entry fields
    Object.assign(entry, data, {
      id: entry.id, // preserve id
      branch: entry.branch, // preserve branch
      created_by: entry.created_by,
      created_by_name: entry.created_by_name,
      created_at: entry.created_at,
      updated_at: now
    });

    db.saveData();
    res.json({ success: true, message: 'Consumption entry updated successfully', entry });

  } catch (error) {
    console.error('Error updating consumption entry:', error);
    res.status(500).json({ error: 'Failed to update consumption entry' });
  }
});

// POST /api/consumption/entries/:id/request-edit — Request edit permission from Admin
router.post('/entries/:id/request-edit', auth, (req, res) => {
  try {
    const id = req.params.id;
    const user = req.user;
    const branch = (req.query.branch || user.branch || 'maalur').toLowerCase();

    const entry = db.data.consumption_entries.find(e => String(e.id) === String(id));
    if (!entry) {
      return res.status(404).json({ error: 'Consumption entry not found' });
    }

    entry.edit_requested = true;
    entry.edit_requested_at = new Date().toISOString();

    const now = new Date().toISOString();
    db.data.notifications.unshift({
      id: db.data.autoInc.notifications++,
      sender_id: user.id,
      sender_name: user.username || user.full_name || 'Consumption Dept',
      target_user_id: null,
      target_user_name: 'Admin',
      role: 'admin',
      dept: 'consumption',
      branch: branch,
      type: 'consumption_edit_request',
      message: `🔧 Edit Access Request: Consumption Dept (${branch.toUpperCase()}) requested edit access for Entry #${entry.id} (Job #${entry.job_no || 'N/A'}, Floor: ${entry.location || 'N/A'}, Material: ${entry.raw_material || 'N/A'})`,
      validity: '1week',
      expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      is_read: 0,
      created_at: now
    });

    db.saveData();
    res.json({ success: true, message: 'Edit request sent to Admin in real time', entry });

  } catch (error) {
    console.error('Error requesting consumption edit access:', error);
    res.status(500).json({ error: 'Failed to request edit access: ' + error.message });
  }
});

// POST /api/consumption/entries/:id/unlock — Admin grants 48h edit unlock (Manager cannot unlock)
router.post('/entries/:id/unlock', auth, (req, res) => {
  try {
    const isAdmin = req.user && (req.user.role === 'admin' || req.user.hasAdminPower);
    if (!isAdmin) {
      return res.status(403).json({ error: 'Only Admin can unlock consumption entries' });
    }

    const id = req.params.id;
    const entry = db.data.consumption_entries.find(e => String(e.id) === String(id));
    if (!entry) {
      return res.status(404).json({ error: 'Consumption entry not found' });
    }

    if (!entry.edit_requested) {
      return res.status(400).json({ error: 'Consumption department has not requested unlock for this entry' });
    }

    const now = new Date().toISOString();
    entry.is_unlocked = true;
    entry.unlocked_at = now;
    entry.unlocked_by = req.user.full_name || req.user.username;
    entry.edit_requested = false;

    // Notify consumption department of the unlock
    db.data.notifications.unshift({
      id: db.data.autoInc.notifications++,
      sender_id: req.user.id,
      sender_name: req.user.full_name || 'Admin',
      target_user_id: null,
      target_user_name: 'Consumption Dept',
      role: 'consumption',
      dept: 'consumption',
      branch: entry.branch || null,
      type: 'consumption_unlocked',
      message: `🔓 Entry #${entry.id} (${entry.job_no || 'N/A'}) has been UNLOCKED for 48 hours of editing by Admin.`,
      validity: '2days',
      expires_at: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString(),
      is_read: 0,
      created_at: now
    });

    db.saveData();
    res.json({ success: true, message: 'Consumption entry unlocked for 48 hours', entry });

  } catch (error) {
    console.error('Error unlocking consumption entry:', error);
    res.status(500).json({ error: 'Failed to unlock consumption entry: ' + error.message });
  }
});

// GET /api/consumption/entries — List consumption entries
router.get('/entries', auth, (req, res) => {
  try {
    const user = req.user;
    const branch = (req.query.branch || user.branch || 'maalur').toLowerCase();
    const entries = db.data.consumption_entries || [];
    const branchEntries = entries.filter(e => (e.branch || '').toLowerCase() === branch);

    // Sort descending by created_at
    branchEntries.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

    res.json({ success: true, entries: branchEntries });
  } catch (error) {
    console.error('Error fetching consumption entries:', error);
    res.status(500).json({ error: 'Failed to fetch consumption entries' });
  }
});

module.exports = router;

