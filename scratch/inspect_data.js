const fs = require('fs');
const path = require('path');
const d = JSON.parse(fs.readFileSync(path.join(__dirname, '../server/data.json'), 'utf8'));

console.log('--- DATA.JSON SUMMARY ---');
for (const [k, v] of Object.entries(d)) {
  if (Array.isArray(v)) {
    console.log(`${k}: Array(${v.length})`);
  } else if (typeof v === 'object' && v !== null) {
    console.log(`${k}: Object with keys:`, Object.keys(v));
  } else {
    console.log(`${k}:`, v);
  }
}

console.log('\n--- PURCHASE MATERIALS SAMPLE ---');
if (d.purchase_materials && d.purchase_materials.maalur) {
  console.log('Maalur raw_materials count:', d.purchase_materials.maalur.raw_materials?.length);
  console.log('Sample raw material:', d.purchase_materials.maalur.raw_materials?.[0]);
  console.log('Sample consumable:', d.purchase_materials.maalur.consumable_items?.[0]);
}

