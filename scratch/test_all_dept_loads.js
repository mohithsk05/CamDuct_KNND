const http = require('http');

function request(options, data) {
  return new Promise((resolve, reject) => {
    const req = http.request(options, (res) => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, body: JSON.parse(body), headers: res.headers });
        } catch (e) {
          resolve({ status: res.statusCode, body, headers: res.headers });
        }
      });
    });
    req.on('error', reject);
    if (data) {
      req.write(typeof data === 'string' ? data : JSON.stringify(data));
    }
    req.end();
  });
}

async function loginUser(username, password) {
  const res = await request({
    hostname: 'localhost',
    port: 5001,
    path: '/api/auth/login',
    method: 'POST',
    headers: { 'Content-Type': 'application/json' }
  }, { username, password });
  return res.body?.token;
}

async function audit() {
  console.log('=== TESTING DEPARTMENT DATA LOADING ===');

  const users = [
    { username: 'admin', pass: 'admin@2024', role: 'admin', branch: 'maalur' },
    { username: 'purchase_maalur', pass: 'purchase@24', role: 'purchase', branch: 'maalur' },
    { username: 'consume_maalur', pass: 'consume@24', role: 'consumption', branch: 'maalur' },
    { username: 'plan_maalur', pass: 'plan@24', role: 'planning', branch: 'maalur' },
    { username: 'accounts_maalur', pass: 'accounts@24', role: 'accounts', branch: 'maalur' },
    { username: 'manager_maalur', pass: 'mgr_maalur@24', role: 'manager', branch: 'maalur' }
  ];

  for (const u of users) {
    console.log(`\nTesting user: ${u.username} (${u.role}, ${u.branch})`);
    const token = await loginUser(u.username, u.pass);
    if (!token) {
      console.error(`  ❌ Failed to login ${u.username}!`);
      continue;
    }
    console.log(`  ✅ Login OK`);

    const headers = {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    };

    // Test /auth/me
    const meRes = await request({
      hostname: 'localhost',
      port: 5001,
      path: '/api/auth/me',
      method: 'GET',
      headers
    });
    console.log(`  /api/auth/me -> Status ${meRes.status}, user: ${meRes.body?.username}, role: ${meRes.body?.role}`);

    // If purchase or admin or manager: test purchase endpoints
    if (['admin', 'manager', 'purchase'].includes(u.role)) {
      const igr = await request({ hostname: 'localhost', port: 5001, path: `/api/purchase/igr?branch=${u.branch}`, method: 'GET', headers });
      console.log(`  /api/purchase/igr -> Status ${igr.status}, Items: ${Array.isArray(igr.body) ? igr.body.length : (igr.body?.error || 'error')}`);

      const bpr = await request({ hostname: 'localhost', port: 5001, path: `/api/purchase/bpr?branch=${u.branch}`, method: 'GET', headers });
      console.log(`  /api/purchase/bpr -> Status ${bpr.status}, Items: ${Array.isArray(bpr.body) ? bpr.body.length : (bpr.body?.error || 'error')}`);

      const po = await request({ hostname: 'localhost', port: 5001, path: `/api/purchase/po?branch=${u.branch}`, method: 'GET', headers });
      console.log(`  /api/purchase/po -> Status ${po.status}, Items: ${Array.isArray(po.body) ? po.body.length : (po.body?.error || 'error')}`);

      const mat = await request({ hostname: 'localhost', port: 5001, path: `/api/purchase/materials?branch=${u.branch}`, method: 'GET', headers });
      console.log(`  /api/purchase/materials -> Status ${mat.status}, Raw: ${mat.body?.raw_materials?.length || 0}, Cons: ${mat.body?.consumable_items?.length || 0}, Elec: ${mat.body?.electric_materials?.length || 0}, Tools: ${mat.body?.tools?.length || 0}`);
    }

    // If consumption or admin or manager: test consumption endpoints
    if (['admin', 'manager', 'consumption'].includes(u.role)) {
      const cons = await request({ hostname: 'localhost', port: 5001, path: `/api/consumption/entries?branch=${u.branch}`, method: 'GET', headers });
      console.log(`  /api/consumption/entries -> Status ${cons.status}, Entries: ${cons.body?.entries?.length || 0}`);
    }

    // If planning or admin or manager: test planning endpoints
    if (['admin', 'manager', 'planning'].includes(u.role)) {
      const plan = await request({ hostname: 'localhost', port: 5001, path: `/api/planning/projects?branch=${u.branch}`, method: 'GET', headers });
      console.log(`  /api/planning/projects -> Status ${plan.status}, Projects: ${Array.isArray(plan.body) ? plan.body.length : (plan.body?.projects?.length || 'error')}`);
    }
  }

  console.log('\n=== AUDIT FINISHED ===');
}

audit().catch(console.error);
