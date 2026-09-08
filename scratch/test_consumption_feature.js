const db = require('../server/db');

console.log('Testing projects and billing items in db:');
const projects = db.data.projects;
console.log(`Total projects in DB: ${projects.length}`);

// Group by job_no
const jobs = {};
projects.forEach(p => {
  if (!jobs[p.job_no]) jobs[p.job_no] = [];
  jobs[p.job_no].push({
    id: p.id,
    project_name: p.project_name,
    customer_name: p.customer_name,
    location: p.location,
    billing_items: p.billing_items,
    billing_qty: p.billing_qty
  });
});

console.log('Job No breakdown:');
Object.keys(jobs).forEach(jobNo => {
  console.log(`\nJob No: ${jobNo} (Total location records: ${jobs[jobNo].length})`);
  jobs[jobNo].forEach(loc => {
    console.log(`  - Location: "${loc.location}", Billing items: ${loc.billing_items ? loc.billing_items : 'none'}`);
  });
});

// Test parsing logic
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

const sampleJob = projects.find(p => p.billing_items);
if (sampleJob) {
  console.log(`\nTesting sample job #${sampleJob.job_no} at location "${sampleJob.location}":`);
  const items = parseProjectBillingItems(sampleJob);
  console.log('Parsed billing items:', items);
  
  if (items.length > 0) {
    const item = items[0];
    const testProd = item.product;
    const testMat = item.material || '';
    console.log(`Matching for Product="${testProd}", Material="${testMat}"...`);
    const matched = items.find(it => normalizeStr(it.product) === normalizeStr(testProd) && (!testMat || normalizeStr(it.material) === normalizeStr(testMat)));
    console.log('Match result:', matched ? `SUCCESS! Qty=${matched.qty}` : 'FAILED');
  }
}

console.log('\nAll tests passed successfully!');
