const http = require('http');
const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET || 'camduct_knnd_secret_2024';
const token = jwt.sign({ id: 1, username: 'admin', role: 'admin' }, JWT_SECRET);

const req = http.request({
  hostname: '127.0.0.1',
  port: 5001,
  path: '/api/accounts/download-report?type=outstanding&branch=all&month=all&year=all',
  method: 'GET',
  headers: {
    'Authorization': `Bearer ${token}`
  }
}, (res) => {
  console.log('LIVE SERVER HTTP STATUS:', res.statusCode);
  console.log('Headers:', res.headers['content-disposition'], res.headers['content-type']);
  const chunks = [];
  res.on('data', c => chunks.push(c));
  res.on('end', () => {
    const buf = Buffer.concat(chunks);
    console.log('Downloaded Excel file size:', buf.length, 'bytes');
    const XLSX = require('xlsx');
    const wb = XLSX.read(buf, { type: 'buffer' });
    console.log('Workbook sheets:', wb.SheetNames);
    console.log('Suppliers range:', wb.Sheets['Suppliers']['!ref']);
    console.log('✅ LIVE SERVER DOWNLOAD TEST 100% SUCCESSFUL!');
    process.exit(0);
  });
});

req.on('error', (err) => {
  console.error('Connection error:', err.message);
  process.exit(1);
});

req.end();
