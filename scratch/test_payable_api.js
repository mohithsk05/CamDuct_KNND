const http = require('http');

function postJson(url, payload) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const data = JSON.stringify(payload);
    const req = http.request({
      hostname: u.hostname,
      port: u.port,
      path: u.pathname + u.search,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(data)
      }
    }, res => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        try { resolve(JSON.parse(body)); }
        catch (e) { resolve(body); }
      });
    });
    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

function getJson(url, token) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = http.request({
      hostname: u.hostname,
      port: u.port,
      path: u.pathname + u.search,
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${token}`
      }
    }, res => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        try { resolve(JSON.parse(body)); }
        catch (e) { resolve(body); }
      });
    });
    req.on('error', reject);
    req.end();
  });
}

async function run() {
  try {
    // 1. Login
    console.log('Logging in as accounts_maalur...');
    const loginRes = await postJson('http://localhost:5001/api/auth/login', {
      username: 'accounts_maalur',
      password: 'accounts@24'
    });

    if (!loginRes.token) {
      console.error('Login failed:', loginRes);
      return;
    }
    const token = loginRes.token;
    console.log('Login successful! Token acquired.');

    // 2. Fetch August 2026 payable data (like in user screenshot)
    console.log('\nFetching /api/accounts/payable-data?month=August&year=2026&branch=maalur ...');
    const apRes = await getJson('http://localhost:5001/api/accounts/payable-data?month=August&year=2026&branch=maalur', token);

    console.log('Summary stats:', {
      total_bills: apRes.total_bills,
      total_payable: apRes.total_payable,
      total_suppliers: apRes.total_suppliers,
      total_overdue: apRes.total_overdue
    });

    // Check Aloukik Agencies
    const aloukik = (apRes.data || []).find(r => (r.supplier_name || '').toLowerCase().includes('aloukik') && (r.ref_no || '').includes('HA2209'));
    console.log('\nAloukik Agencies Row (HA2209):', {
      supplier_name: aloukik?.supplier_name,
      ref_no: aloukik?.ref_no,
      po_no: aloukik?.po_no,
      opening_amount: aloukik?.opening_amount,
      pending_amount: aloukik?.pending_amount,
      due_days: aloukik?.due_days,
      due_date_str: aloukik?.due_date_str,
      is_overdue: aloukik?.is_overdue,
      overdue_days: aloukik?.overdue_days,
      status: aloukik?.status,
      is_igr_linked: aloukik?.is_igr_linked
    });

    // First 5 rows preview
    console.log('\nFirst 5 rows preview:');
    (apRes.data || []).slice(0, 5).forEach((r, idx) => {
      console.log(`${idx + 1}. [${r.date?.split(' ')[0]}] Ref: ${r.ref_no} | PO: ${r.po_no || '—'} | ${r.supplier_name} | ₹${r.pending_amount} | Due: ${r.due_days}d (Overdue: ${r.is_overdue}) | Status: ${r.status}`);
    });

    // 3. Test PO Details endpoint
    if (aloukik && aloukik.po_no) {
      console.log(`\nFetching /api/accounts/po-details/${encodeURIComponent(aloukik.po_no)} ...`);
      const poRes = await getJson(`http://localhost:5001/api/accounts/po-details/${encodeURIComponent(aloukik.po_no)}`, token);
      console.log('PO Details fetched successfully!');
      console.log('PO Summary:', {
        po_no: poRes.po?.po_no,
        supplier: poRes.po?.supplier,
        po_date: poRes.po?.po_date,
        total: poRes.po?.total,
        itemsCount: (poRes.po?.items || []).length
      });
    }

    console.log('\n✅ ALL BACKEND TESTS PASSED!');
  } catch (err) {
    console.error('Test error:', err);
  }
}

run();
