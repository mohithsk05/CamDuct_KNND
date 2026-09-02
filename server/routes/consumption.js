const express = require('express');
const router = express.Router();
const db = require('../db');
const auth = require('../middleware/auth');

// POST /api/consumption/entry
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
      ...data
    };

    db.data.consumption_entries.push(newEntry);

    // 3. Deduct from purchase_materials
    // Raw materials are in db.data.purchase_materials[branch].raw_materials
    let materialsList = [];
    if (db.data.purchase_materials && db.data.purchase_materials[branch] && db.data.purchase_materials[branch].raw_materials) {
      materialsList = db.data.purchase_materials[branch].raw_materials;
    }
    
    // Attempt to match raw material string
    const targetMaterial = materialsList.find(m => m.name.toLowerCase().trim() === data.raw_material.toLowerCase().trim());
    
    if (targetMaterial) {
      let currentQty = parseFloat(targetMaterial.qty) || 0;
      let feedQty = parseFloat(data.feed_qty) || 0;
      targetMaterial.qty = (currentQty - feedQty).toFixed(2);
      targetMaterial.updated_at = now;
    }

    // 4. Send Notification to Admin/Manager
    db.data.notifications.unshift({
      id: db.data.autoInc.notifications++,
      type: 'CONSUMPTION_ENTRY',
      title: 'New Consumption Entry',
      message: `A new consumption entry was added for ${data.raw_material} by ${user.username}.`,
      branch: branch,
      is_read: 0,
      created_at: now
    });

    db.saveData();
    res.json({ success: true, message: 'Consumption entry saved successfully', entry: newEntry });

  } catch (error) {
    console.error('Error saving consumption entry:', error);
    res.status(500).json({ error: 'Failed to save consumption entry' });
  }
});
// GET /api/consumption/entries
router.get('/entries', auth, (req, res) => {
  try {
    const user = req.user;
    const branch = (req.query.branch || user.branch || 'maalur').toLowerCase();
    const entries = db.data.consumption_entries || [];
    const branchEntries = entries.filter(e => e.branch === branch);
    
    // Sort descending by created_at
    branchEntries.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

    res.json({ success: true, entries: branchEntries });
  } catch (error) {
    console.error('Error fetching consumption entries:', error);
    res.status(500).json({ error: 'Failed to fetch consumption entries' });
  }
});

module.exports = router;
