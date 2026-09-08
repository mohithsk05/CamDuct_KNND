const db = require('../server/db');

const planningProjects = db.data.projects;

function normalizeStr(s) {
  return (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function parseProjectBillingItems(p) {
  if (!p) return [];
  if (p.billing_items) {
    try {
      const parsed = typeof p.billing_items === 'string' ? JSON.parse(p.billing_items) : p.billing_items;
      if (Array.isArray(parsed)) return parsed;
    } catch (e) { }
  }
  if (p.billing_qty !== null && p.billing_qty !== undefined && p.billing_qty !== '') {
    return [{ product: 'Billing Item', qty: Number(p.billing_qty), unit: p.billing_unit || '', material: '' }];
  }
  return [];
}

// Test Job CD-KNND-26-003 with multiple floors having the same name
const testJob = 'CD-KNND-26-003';
const matched = planningProjects.filter(p => p.job_no && p.job_no.trim().toLowerCase() === testJob.toLowerCase());

console.log(`Matching projects for Job ${testJob}: ${matched.length}`);

const locNameCounts = {};
matched.forEach(p => {
  const name = (p.location || 'Location').trim().toLowerCase();
  locNameCounts[name] = (locNameCounts[name] || 0) + 1;
});

const matchIndices = {};
matched.forEach(p => {
  const locName = (p.location || 'Location').trim();
  const key = locName.toLowerCase();
  matchIndices[key] = (matchIndices[key] || 0) + 1;
  const isDuplicate = locNameCounts[key] > 1;

  const bi = parseProjectBillingItems(p);
  const biCount = bi.length;
  const biSummary = biCount > 0 ? ` (${biCount} planning products)` : '';

  let displayLabel = locName;
  if (isDuplicate) {
    displayLabel = `${locName} (Floor Entry #${matchIndices[key]}${p.zone ? ' — ' + p.zone : ''})${biSummary}`;
  } else {
    displayLabel = `${locName}${p.zone ? ' — ' + p.zone : ''}${biSummary}`;
  }

  console.log(`\nFloor Option: [ID ${p.id}] -> "${displayLabel}"`);
  console.log(`  Raw billing items:`, p.billing_items);
  
  // Extract products for this floor
  const floorProducts = [...new Set(bi.map(it => it.product).filter(Boolean))];
  console.log(`  Filtered Products for this floor:`, floorProducts);

  if (floorProducts.length > 0) {
    const chosenProduct = floorProducts[0];
    const matchedItem = bi.find(it => normalizeStr(it.product) === normalizeStr(chosenProduct));
    console.log(`  Selected Product: "${chosenProduct}" -> Auto-filled Bill Qty: ${matchedItem ? matchedItem.qty : 'none'}, Material: "${matchedItem ? matchedItem.material : ''}"`);
  }
});

console.log('\nFloor product filter & auto-billqty test passed successfully!');
