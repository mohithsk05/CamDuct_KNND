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

async function runTests() {
  console.log('--- STARTING COMPLETE API AUDIT ---');
  
  // 1. Auth Test
  console.log('\n1. Testing Auth Login (admin)...');
  const loginRes = await request({
    hostname: 'localhost',
    port: 5001,
    path: '/api/auth/login',
    method: 'POST',
    headers: { 'Content-Type': 'application/json' }
  }, { username: 'admin', password: 'admin@2024' });
  
  console.log('Login Status:', loginRes.status);
  const token = loginRes.body && loginRes.body.token;
  if (!token) {
    console.error('Failed to get token!', loginRes.body);
    return;
  }
  console.log('Got token successfully.');

  const authHeaders = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${token}`
  };

  // 2. Test Planning routes
  console.log('\n2. Testing Planning routes...');
  const planRes = await request({
    hostname: 'localhost',
    port: 5001,
    path: '/api/planning/projects?branch=maalur',
    method: 'GET',
    headers: authHeaders
  });
  console.log('Planning GET status:', planRes.status, 'Projects count:', Array.isArray(planRes.body) ? planRes.body.length : (planRes.body.projects ? planRes.body.projects.length : 'unknown'));

  // 3. Test Purchase routes
  console.log('\n3. Testing Purchase routes...');
  const purchRes = await request({
    hostname: 'localhost',
    port: 5001,
    path: '/api/purchase/all?branch=maalur',
    method: 'GET',
    headers: authHeaders
  });
  console.log('Purchase all status:', purchRes.status, 'Keys:', Object.keys(purchRes.body || {}));

  const matRes = await request({
    hostname: 'localhost',
    port: 5001,
    path: '/api/purchase/materials?branch=maalur',
    method: 'GET',
    headers: authHeaders
  });
  console.log('Materials GET status:', matRes.status, 'Categories:', Object.keys(matRes.body?.materials || {}));

  // 4. Test Consumption routes
  console.log('\n4. Testing Consumption routes...');
  const consRes = await request({
    hostname: 'localhost',
    port: 5001,
    path: '/api/consumption/entries?branch=maalur',
    method: 'GET',
    headers: authHeaders
  });
  console.log('Consumption entries GET status:', consRes.status, 'Entries count:', consRes.body?.entries?.length);

  // 5. Test Users route
  console.log('\n5. Testing Users route...');
  const usersRes = await request({
    hostname: 'localhost',
    port: 5001,
    path: '/api/users',
    method: 'GET',
    headers: authHeaders
  });
  console.log('Users GET status:', usersRes.status, 'Users count:', Array.isArray(usersRes.body) ? usersRes.body.length : usersRes.body?.users?.length);

  console.log('\n--- ALL BASIC API TESTS COMPLETED ---');
}

runTests().catch(console.error);
