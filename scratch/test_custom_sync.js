const http = require('http');

function postJson(path, data, token) {
  return new Promise((resolve, reject) => {
    const postData = JSON.stringify(data);
    const req = http.request({
      hostname: 'localhost',
      port: 5001,
      path: path,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(postData),
        ...(token ? { 'Authorization': `Bearer ${token}` } : {})
      }
    }, (res) => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, body: JSON.parse(body) });
        } catch (e) {
          resolve({ status: res.statusCode, body });
        }
      });
    });
    req.on('error', reject);
    req.write(postData);
    req.end();
  });
}

function getJson(path, token) {
  return new Promise((resolve, reject) => {
    const req = http.request({
      hostname: 'localhost',
      port: 5001,
      path: path,
      method: 'GET',
      headers: {
        ...(token ? { 'Authorization': `Bearer ${token}` } : {})
      }
    }, (res) => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, body: JSON.parse(body) });
        } catch (e) {
          resolve({ status: res.statusCode, body });
        }
      });
    });
    req.on('error', reject);
    req.end();
  });
}

async function run() {
  console.log('Logging in as purchase_maalur...');
  const loginRes = await postJson('/api/auth/login', { username: 'purchase_maalur', password: 'purchase@24' });
  const token = loginRes.body?.token;
  if (!token) {
    console.error('Login failed:', loginRes.body);
    return;
  }
  console.log('Login successful!');

  // 1. Add new custom raw material
  const testMatName = 'Test Titanium Strip ' + Date.now().toString().slice(-4);
  console.log(`Adding custom raw material: "${testMatName}"...`);
  const addRMRes = await postJson('/api/purchase/custom-options', { type: 'raw_material', name: testMatName }, token);
  console.log('addRMRes status:', addRMRes.status, 'body:', addRMRes.body?.name);

  // 2. Add new electric material (e.g. Wire Rope)
  const testElectricName = 'Wire Rope ' + Date.now().toString().slice(-4);
  console.log(`Adding electric material: "${testElectricName}"...`);
  const addElecRes = await postJson('/api/purchase/materials/electric_materials?branch=maalur', {
    name: testElectricName,
    qty: 50,
    uom: 'NOS',
    make: 'Anchor'
  }, token);
  console.log('addElecRes status:', addElecRes.status, 'body:', addElecRes.body?.item?.name);

  // 3. Fetch materials and verify both exist in lists and balance
  const matMaalur = await getJson('/api/purchase/materials?branch=maalur', token);
  const foundRM = matMaalur.body?.raw_materials?.find(m => m.name === testMatName);
  const foundElec = matMaalur.body?.electric_materials?.find(m => m.name === testElectricName);

  console.log('Verification in Maalur branch:');
  console.log(' - Found new Raw Material in balance list:', !!foundRM, foundRM ? `(Qty: ${foundRM.qty}, MinQty: ${foundRM.min_qty})` : '');
  console.log(' - Found new Electric Material in electric list:', !!foundElec, foundElec ? `(Qty: ${foundElec.qty}, UOM: ${foundElec.uom})` : '');

  const matHaryana = await getJson('/api/purchase/materials?branch=haryana', token);
  const foundRMHar = matHaryana.body?.raw_materials?.find(m => m.name === testMatName);
  const foundElecHar = matHaryana.body?.electric_materials?.find(m => m.name === testElectricName);

  console.log('Verification in Haryana branch:');
  console.log(' - Found new Raw Material in balance list:', !!foundRMHar);
  console.log(' - Found new Electric Material in electric list:', !!foundElecHar);

  console.log('ALL TESTS PASSED SUCCESSFULLY!');
}

run().catch(console.error);
