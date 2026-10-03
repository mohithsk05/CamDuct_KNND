const fs = require('fs');
const path = require('path');

const seedPath = path.join(__dirname, '../server/materials_seed.json');
const dataPath = path.join(__dirname, '../server/data.json');
const purchaseJsPath = path.join(__dirname, '../public/js/purchase.js');
const planningJsPath = path.join(__dirname, '../public/js/planning.js');

const seedData = JSON.parse(fs.readFileSync(seedPath, 'utf8'));

const gsms = ['120gsm', '180gsm', '275gsm'];
const gauges = ['26G', '24G', '22G', '20G', '18G', '16G'];
const regWidths = ['1220', '1250', '1500'];
const slitWidths = ['100', '120', '137', '300', '600'];

const newMaterialNames = [];

// Base Slit Coils for 180gsm and 275gsm
gsms.forEach(gsm => {
  gauges.forEach(g => {
    const baseSlit = `${gsm} Slit ${g}`;
    newMaterialNames.push(baseSlit);
  });
});

// Regular Coils with width: {GSM} {Gauge} {Width} Coil mm
gsms.forEach(gsm => {
  gauges.forEach(g => {
    regWidths.forEach(w => {
      newMaterialNames.push(`${gsm} ${g} ${w} Coil mm`);
    });
  });
});

// Slit Coils with width: {GSM} Slit {Gauge} {Width} Slit mm & {GSM} Slit {Gauge} {Width}mm
gsms.forEach(gsm => {
  gauges.forEach(g => {
    slitWidths.forEach(w => {
      newMaterialNames.push(`${gsm} Slit ${g} ${w} Slit mm`);
      newMaterialNames.push(`${gsm} Slit ${g} ${w}mm`);
    });
  });
});

// 1. Update materials_seed.json
let existingSeedNames = new Set(seedData.raw_materials.map(m => m.name.toLowerCase()));
let maxSeedId = seedData.raw_materials.reduce((max, m) => Math.max(max, parseInt(m.id) || 0), 0);

let addedSeedCount = 0;
newMaterialNames.forEach(name => {
  if (!existingSeedNames.has(name.toLowerCase())) {
    maxSeedId++;
    seedData.raw_materials.push({
      id: maxSeedId,
      name: name,
      purchased_unit: "Kg's",
      consumed_unit: "Sqmt",
      displayed_unit: "Kg's"
    });
    existingSeedNames.add(name.toLowerCase());
    addedSeedCount++;
  }
});

console.log(`materials_seed.json updated: Total ${seedData.raw_materials.length} items`);
fs.writeFileSync(seedPath, JSON.stringify(seedData, null, 2), 'utf8');

// 2. Update data.json
if (fs.existsSync(dataPath)) {
  const dbData = JSON.parse(fs.readFileSync(dataPath, 'utf8'));
  ['maalur', 'haryana'].forEach(branch => {
    if (dbData.purchase_materials && dbData.purchase_materials[branch] && Array.isArray(dbData.purchase_materials[branch].raw_materials)) {
      const branchList = dbData.purchase_materials[branch].raw_materials;
      const branchNames = new Set(branchList.map(m => m.name.toLowerCase()));
      let maxBranchId = branchList.reduce((max, m) => Math.max(max, parseInt(m.id) || 0), 0);
      let branchAdded = 0;

      seedData.raw_materials.forEach(seedItem => {
        if (!branchNames.has(seedItem.name.toLowerCase())) {
          maxBranchId++;
          branchList.push({
            id: maxBranchId,
            name: seedItem.name,
            purchased_unit: seedItem.purchased_unit,
            consumed_unit: seedItem.consumed_unit,
            displayed_unit: seedItem.displayed_unit,
            qty: 0
          });
          branchNames.add(seedItem.name.toLowerCase());
          branchAdded++;
        }
      });
      console.log(`data.json [${branch}] updated: Total ${branchList.length} items (${branchAdded} new added)`);
    }
  });
  fs.writeFileSync(dataPath, JSON.stringify(dbData, null, 2), 'utf8');
}

// 3. Update public/js/purchase.js
if (fs.existsSync(purchaseJsPath)) {
  let pContent = fs.readFileSync(purchaseJsPath, 'utf8');
  // Get all raw material names from seed
  const allRawNames = seedData.raw_materials.map(m => m.name);
  const formattedArrayStr = 'const PREDEFINED_RAW_MATERIALS = ' + JSON.stringify(allRawNames, null, 2) + ';';
  pContent = pContent.replace(/const PREDEFINED_RAW_MATERIALS = \[\s*[\s\S]*?\n\];/m, formattedArrayStr);
  fs.writeFileSync(purchaseJsPath, pContent, 'utf8');
  console.log('purchase.js updated PREDEFINED_RAW_MATERIALS!');
}

// 4. Update public/js/planning.js
if (fs.existsSync(planningJsPath)) {
  let planContent = fs.readFileSync(planningJsPath, 'utf8');
  // Get all unique raw names from seed and sort
  const allPlanNames = Array.from(new Set(seedData.raw_materials.map(m => m.name))).sort((a, b) => a.localeCompare(b));
  const formattedPlanArrayStr = 'const RAW_MATERIALS_LIST = ' + JSON.stringify(allPlanNames, null, 2) + ';';
  planContent = planContent.replace(/const RAW_MATERIALS_LIST = \[\s*[\s\S]*?\n\];/m, formattedPlanArrayStr);
  fs.writeFileSync(planningJsPath, planContent, 'utf8');
  console.log('planning.js updated RAW_MATERIALS_LIST!');
}
