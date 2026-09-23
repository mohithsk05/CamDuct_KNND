const jwt = require('jsonwebtoken');
const http = require('http');

const JWT_SECRET = process.env.JWT_SECRET || 'camduct-secret-key-2024';
const testToken = jwt.sign({ id: 1, username: 'admin', role: 'admin', branch: 'maalur' }, JWT_SECRET, { expiresIn: '1h' });

async function run() {
  console.log('Testing GET /api/purchase/custom-options...');
  const getRes = await fetch('http://localhost:5001/api/purchase/custom-options', {
    headers: { 'Authorization': `Bearer ${testToken}` }
  });
  console.log('GET status:', getRes.status);
  const getData = await getRes.json();
  console.log('GET response:', getData);

  console.log('\nTesting POST /api/purchase/custom-options for supplier...');
  const postRes1 = await fetch('http://localhost:5001/api/purchase/custom-options', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${testToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ type: 'supplier', name: 'Test Supplier 123' })
  });
  console.log('POST Supplier status:', postRes1.status);
  const postData1 = await postRes1.json();
  console.log('POST Supplier response:', postData1);

  console.log('\nTesting POST /api/purchase/custom-options for raw_material...');
  const postRes2 = await fetch('http://localhost:5001/api/purchase/custom-options', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${testToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ type: 'raw_material', name: 'Test RM Steel 5mm' })
  });
  console.log('POST RM status:', postRes2.status);
  const postData2 = await postRes2.json();
  console.log('POST RM response:', postData2);
}

run().catch(console.error);
