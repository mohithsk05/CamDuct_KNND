const http = require('http');
const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET || 'camduct_knnd_secret_2024';
const token = jwt.sign({ id: 1, username: 'admin', role: 'admin' }, JWT_SECRET);

const req = http.request({
  hostname: '127.0.0.1',
  port: 5001,
  path: '/api/archive/download-fy-zip?fy=2026-27',
  method: 'GET',
  headers: {
    'Authorization': `Bearer ${token}`
  }
}, (res) => {
  console.log('LIVE ARCHIVE HTTP STATUS:', res.statusCode);
  console.log('Headers:', res.headers['content-disposition']);
  const chunks = [];
  res.on('data', c => chunks.push(c));
  res.on('end', () => {
    const zipBuf = Buffer.concat(chunks);
    console.log('Downloaded ZIP file size:', zipBuf.length, 'bytes');

    // Parse ZIP entries
    const eocdOffset = zipBuf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
    const totalEntries = zipBuf.readUInt16LE(eocdOffset + 10);
    const cdOffset = zipBuf.readUInt32LE(eocdOffset + 16);
    console.log('Total entries in ZIP:', totalEntries);

    let foundOutstandingInAccounts = false;
    let foundOutstandingInAp = false;
    let foundScrap = false;

    let cur = cdOffset;
    for (let i = 0; i < totalEntries; i++) {
      const nameLen = zipBuf.readUInt16LE(cur + 28);
      const extraLen = zipBuf.readUInt16LE(cur + 30);
      const commentLen = zipBuf.readUInt16LE(cur + 32);
      const name = zipBuf.toString('utf8', cur + 46, cur + 46 + nameLen);
      if (name === 'Accounts/Outstanding_Statement_FY_2026-27.xlsx') foundOutstandingInAccounts = true;
      if (name === 'Accounts/ap/Outstanding_Statement_FY_2026-27.xlsx') foundOutstandingInAp = true;
      if (name.includes('Scrap_Generation_and_Balance')) foundScrap = true;
      cur += 46 + nameLen + extraLen + commentLen;
    }

    console.log('Found in Accounts/:', foundOutstandingInAccounts);
    console.log('Found in Accounts/ap/:', foundOutstandingInAp);
    console.log('Found Scrap workbook:', foundScrap);

    if (foundOutstandingInAccounts && foundOutstandingInAp) {
      console.log('✅ LIVE FY ARCHIVE CONTAINS OUTSTANDING STATEMENT IN BOTH LOCATIONS!');
    } else {
      console.error('❌ Missing Outstanding Statement in ZIP entries');
      process.exit(1);
    }
    process.exit(0);
  });
});

req.on('error', (err) => {
  console.error('Connection error:', err.message);
  process.exit(1);
});

req.end();

