const db = require('../server/db');

if (Array.isArray(db.data.custom_raw_materials)) {
  db.data.custom_raw_materials = db.data.custom_raw_materials.filter(r => !r.includes('Test Titanium Strip'));
}

['maalur', 'haryana'].forEach(b => {
  if (db.data.purchase_materials && db.data.purchase_materials[b]) {
    if (Array.isArray(db.data.purchase_materials[b].raw_materials)) {
      db.data.purchase_materials[b].raw_materials = db.data.purchase_materials[b].raw_materials.filter(m => !m.name.includes('Test Titanium Strip'));
    }
    if (Array.isArray(db.data.purchase_materials[b].electric_materials)) {
      db.data.purchase_materials[b].electric_materials = db.data.purchase_materials[b].electric_materials.filter(m => !m.name.includes('Wire Rope 9702'));
    }
  }
});

db.saveData();
console.log('Cleaned up test entries successfully');
