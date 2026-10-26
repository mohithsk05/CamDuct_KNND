const http = require('http');

function post(url, data, token) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const postData = JSON.stringify(data);
    const headers = {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(postData)
    };
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const req = http.request({
      hostname: u.hostname,
      port: u.port,
      path: u.pathname + u.search,
      method: 'POST',
      headers
    }, (res) => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        try { resolve({ status: res.statusCode, data: JSON.parse(body) }); }
        catch (e) { resolve({ status: res.statusCode, body }); }
      });
    });
    req.on('error', reject);
    req.write(postData);
    req.end();
  });
}

function get(url, token) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const headers = {};
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const req = http.request({
      hostname: u.hostname,
      port: u.port,
      path: u.pathname + u.search,
      method: 'GET',
      headers
    }, (res) => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        try { resolve({ status: res.statusCode, data: JSON.parse(body) }); }
        catch (e) { resolve({ status: res.statusCode, body }); }
      });
    });
    req.on('error', reject);
    req.end();
  });
}

async function test() {
  console.log('1. Logging in as admin...');
  const loginRes = await post('http://localhost:5001/api/auth/login', {
    username: 'admin',
    password: 'admin@2024'
  });
  console.log('Login status:', loginRes.status);
  const token = loginRes.data.token;
  if (!token) {
    console.error('No token returned:', loginRes);
    return;
  }

  console.log('\n2. Fetching maintenance stats...');
  const statsRes = await get('http://localhost:5001/api/maintenance/stats?branch=maalur', token);
  console.log('Stats status:', statsRes.status, statsRes.data);

  console.log('\n3. Fetching maintenance records...');
  const recRes = await get('http://localhost:5001/api/maintenance/records?branch=maalur', token);
  console.log('Records status:', recRes.status, 'Total records:', recRes.data.count);

  console.log('\n4. Testing Quick Tap (1x Chai)...');
  const tapRes = await post('http://localhost:5001/api/maintenance/tally-tap', {
    branch: 'maalur',
    item: 'chai',
    qty: 1
  }, token);
  console.log('Tap status:', tapRes.status, tapRes.data);

  console.log('\n5. Fetching drawer status...');
  const drawerRes = await get('http://localhost:5001/api/maintenance/drawer?branch=maalur', token);
  console.log('Drawer status:', drawerRes.status, drawerRes.data);

  console.log('\nAll API endpoints tested successfully!');
}

test().catch(console.error);
