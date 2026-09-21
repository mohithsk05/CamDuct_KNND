const fs = require('fs');
const path = require('path');

const dataFile = path.join(__dirname, '../server/data.json');
const backupFile = path.join(__dirname, '../server/data.json.bak');
const seedFile = path.join(__dirname, '../server/materials_seed.json');
const uploadsDir = path.join(__dirname, '../server/uploads');

// 1. Read existing data and seed
const currentData = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
fs.writeFileSync(backupFile, JSON.stringify(currentData, null, 2), 'utf8');
console.log('✅ Backed up current data.json to data.json.bak');

const seedData = JSON.parse(fs.readFileSync(seedFile, 'utf8'));

function makeFreshCatalog(seed) {
  const clone = JSON.parse(JSON.stringify(seed));
  ['raw_materials', 'consumable_items', 'electric_materials', 'tools'].forEach(cat => {
    if (Array.isArray(clone[cat])) {
      clone[cat].forEach(item => {
        item.qty = 0;
        item.min_qty = item.min_qty || 0;
      });
    }
  });
  return clone;
}

// 2. Build fresh data structure
const freshData = {
  users: currentData.users || [],
  projects: [],
  notifications: [],
  power_grants: [],
  purchase_po: [],
  purchase_igr: [],
  purchase_bpr: [],
  rate_enquiries: [],
  consumption_entries: [],
  admin_authority: null,
  purchase_materials: {
    maalur: makeFreshCatalog(seedData),
    haryana: makeFreshCatalog(seedData)
  },
  autoInc: {
    users: (currentData.users && currentData.users.length) ? Math.max(...currentData.users.map(u => u.id || 0)) + 1 : 17,
    projects: 1,
    notifications: 1,
    power_grants: 1,
    purchase_po: 1,
    purchase_igr: 1,
    purchase_bpr: 1,
    rate_enquiries: 1,
    consumption_entries: 1
  }
};

// 3. Write fresh data.json
fs.writeFileSync(dataFile, JSON.stringify(freshData, null, 2), 'utf8');
console.log('✅ Wrote clean data.json with zero entries');

// 4. Clean uploads folder
if (fs.existsSync(uploadsDir)) {
  const files = fs.readdirSync(uploadsDir);
  let removedCount = 0;
  for (const file of files) {
    const filePath = path.join(uploadsDir, file);
    try {
      if (fs.statSync(filePath).isFile()) {
        fs.unlinkSync(filePath);
        removedCount++;
      }
    } catch (e) {
      console.warn(`Could not remove ${file}:`, e.message);
    }
  }
  console.log(`✅ Cleared ${removedCount} files from server/uploads/`);
}

console.log('\n--- CLEAN DATA SUMMARY ---');
console.log('Users preserved:', freshData.users.length);
console.log('Projects:', freshData.projects.length);
console.log('Consumption entries:', freshData.consumption_entries.length);
console.log('Purchase POs:', freshData.purchase_po.length);
console.log('Purchase IGRs:', freshData.purchase_igr.length);
console.log('Purchase BPRs:', freshData.purchase_bpr.length);
console.log('Rate enquiries:', freshData.rate_enquiries.length);
console.log('Notifications:', freshData.notifications.length);
console.log('Power grants:', freshData.power_grants.length);
console.log('Maalur raw materials (qty=0):', freshData.purchase_materials.maalur.raw_materials.length);
console.log('Haryana raw materials (qty=0):', freshData.purchase_materials.haryana.raw_materials.length);
console.log('\n🎉 ALL DEPARTMENT DATA CLEARED SUCCESSFULLY!');
