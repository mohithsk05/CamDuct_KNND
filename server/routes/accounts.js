const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const XLSX = require('xlsx');
const db = require('../db');
const auth = require('../middleware/auth');
const { parseTallySheet } = require('../utils/tallyParser');

// Upload directory setup
const uploadsDir = path.join(__dirname, '..', 'uploads');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadsDir),
  filename: (req, file, cb) => {
    const ts = Date.now();
    const safe = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    cb(null, `${ts}_tally_${safe}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ext === '.xls' || ext === '.xlsx' || ext === '.csv') {
      return cb(null, true);
    }
    cb(new Error('Only Excel files (.xls, .xlsx) are allowed'), false);
  }
});

// Helper: Get or initialize billing storage in db.data
function getBillingData() {
  if (!db.data.accounts_billing) {
    db.data.accounts_billing = [];
  }
  return db.data.accounts_billing;
}

// ─── GET /api/accounts/billing-data ──────────────────────────────────────────
router.get('/billing-data', auth, (req, res) => {
  try {
    const { month, year, branch } = req.query;
    let list = getBillingData();

    // If db.data is empty, attempt reading from Documents/Accounts/Aug_2026_Billing_Data.xlsx or Billing_data.xlsx
    if (list.length === 0) {
      const docPath = path.join(__dirname, '..', '..', 'Documents', 'Accounts', 'Aug_2026_Billing_Data.xlsx');
      const docPath2 = path.join(__dirname, '..', '..', 'Documents', 'Accounts', 'Billing_data.xlsx');
      const targetFile = fs.existsSync(docPath) ? docPath : (fs.existsSync(docPath2) ? docPath2 : null);

      if (targetFile) {
        try {
          const wb = XLSX.readFile(targetFile);
          const sheet = wb.Sheets[wb.SheetNames[0]];
          const rawRows = XLSX.utils.sheet_to_json(sheet);
          
          list = rawRows.map((r, idx) => ({
            si_no: r['SI NO'] || r['si_no'] || (idx + 1),
            month: r['MONTH'] || r['month'] || 'August',
            date: r['Date'] || r['date'] || '',
            otf: r['OTF'] || r['otf'] || '',
            invoice_no: r['Invoice No'] || r['invoice_no'] || '',
            party_name: r['Party Name'] || r['party_name'] || '',
            site: r['Site'] || r['site'] || '',
            product: r['PRODUCT'] || r['product'] || '',
            raw_material: r['RAW MATERIAL'] || r['raw_material'] || '',
            units: r['UNITS'] || r['units'] || '',
            qty: parseFloat(r['Qty'] || r['qty']) || 0,
            price: parseFloat(r['Price'] || r['price']) || 0,
            total: parseFloat(r['Total'] || r['total']) || 0,
            branch: r['branch'] || branch || 'maalur'
          }));
          db.data.accounts_billing = list;
          db.saveData();
        } catch (e) {
          console.error('Error auto-populating billing data from doc:', e);
        }
      }
    }

    if (month && month !== 'all') {
      list = list.filter(item => (item.month || '').toLowerCase() === month.toLowerCase());
    }
    if (year && year !== 'all') {
      list = list.filter(item => String(item.date).includes(year));
    }
    if (branch && branch !== 'all') {
      list = list.filter(item => !item.branch || item.branch.toLowerCase() === branch.toLowerCase());
    }

    const totalRevenue = list.reduce((sum, item) => sum + (parseFloat(item.total) || 0), 0);

    res.json({
      count: list.length,
      total_revenue: totalRevenue,
      data: list
    });
  } catch (err) {
    console.error('GET /api/accounts/billing-data error:', err);
    res.status(500).json({ error: err.message });
  }
});

// ─── POST /api/accounts/upload-tally-sheet ───────────────────────────────────
router.post('/upload-tally-sheet', auth, upload.single('tally_file'), (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Please upload a Tally sales Excel file (.xls, .xlsx)' });
    }

    const filePath = req.file.path;
    const branch = (req.body.branch || req.query.branch || req.user.branch || 'maalur').toLowerCase();

    // Parse uploaded Tally sheet
    const parsedRows = parseTallySheet(filePath);

    if (!parsedRows || parsedRows.length === 0) {
      return res.status(422).json({ error: 'No valid sales line items could be parsed from the uploaded file. Please check the file structure.' });
    }

    // Assign branch & sequential SI NO
    const currentBilling = getBillingData();
    let startSiNo = currentBilling.length > 0 ? (Math.max(...currentBilling.map(b => b.si_no || 0)) + 1) : 1;

    const formattedRows = parsedRows.map((r) => {
      r.si_no = startSiNo++;
      r.branch = branch;
      return r;
    });

    // Merge or replace into storage
    const month = formattedRows[0].month;
    // Remove previous entries for the same month and branch to avoid duplication
    db.data.accounts_billing = db.data.accounts_billing.filter(
      item => !(item.month === month && (item.branch || 'maalur').toLowerCase() === branch)
    );

    db.data.accounts_billing.push(...formattedRows);
    db.saveData();

    // Update documents directory Excel file
    try {
      const docsDir = path.join(__dirname, '..', '..', 'Documents', 'Accounts');
      if (!fs.existsSync(docsDir)) fs.mkdirSync(docsDir, { recursive: true });

      const excelRows = formattedRows.map((r, i) => ({
        'SI NO': i + 1,
        'MONTH': r.month,
        'Date': r.date,
        'OTF': r.otf,
        'Invoice No': r.invoice_no,
        'Party Name': r.party_name,
        'Site': r.site,
        'PRODUCT': r.product,
        'RAW MATERIAL': r.raw_material,
        'UNITS': r.units,
        'Qty': r.qty,
        'Price': r.price,
        'Total': r.total
      }));

      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.json_to_sheet(excelRows);
      XLSX.utils.book_append_sheet(wb, ws, 'Billing Data');

      const outDocPath = path.join(docsDir, `${month}_2026_Billing_Data.xlsx`);
      XLSX.writeFile(wb, outDocPath);
    } catch (e) {
      console.error('Error saving document copy:', e);
    }

    // Send notifications to Admin & Accounts
    const totalRev = formattedRows.reduce((sum, r) => sum + r.total, 0);
    const msg = `📥 Tally Sales Sheet uploaded for ${month} (${formattedRows.length} items, Total: ₹${totalRev.toLocaleString('en-IN')})`;

    db.prepare(`INSERT INTO notifications (role, branch, type, message, project_id) VALUES ('admin', NULL, 'accounts', ?, NULL)`).run(msg);
    db.prepare(`INSERT INTO notifications (role, branch, type, message, project_id) VALUES ('accounts', ?, 'accounts', ?, NULL)`).run(branch, msg);

    res.json({
      success: true,
      message: `Tally Sheet uploaded & parsed successfully! Processed ${formattedRows.length} line items for ${month}.`,
      month: month,
      count: formattedRows.length,
      total_revenue: totalRev,
      preview: formattedRows.slice(0, 10)
    });
  } catch (err) {
    console.error('POST /api/accounts/upload-tally-sheet error:', err);
    res.status(500).json({ error: err.message || 'Failed to parse Tally file' });
  }
});

// ─── GET /api/accounts/download-billing-data ────────────────────────────────
router.get('/download-billing-data', auth, (req, res) => {
  try {
    const { month, year, branch } = req.query;
    let list = getBillingData();

    // If memory is empty, auto-populate from file
    if (list.length === 0) {
      const docPath = path.join(__dirname, '..', '..', 'Documents', 'Accounts', 'Aug_2026_Billing_Data.xlsx');
      const docPath2 = path.join(__dirname, '..', '..', 'Documents', 'Accounts', 'Billing_data.xlsx');
      const targetFile = fs.existsSync(docPath) ? docPath : (fs.existsSync(docPath2) ? docPath2 : null);

      if (targetFile) {
        try {
          const wb = XLSX.readFile(targetFile);
          const sheet = wb.Sheets[wb.SheetNames[0]];
          const rawRows = XLSX.utils.sheet_to_json(sheet);
          
          list = rawRows.map((r, idx) => ({
            si_no: r['SI NO'] || r['si_no'] || (idx + 1),
            month: r['MONTH'] || r['month'] || 'August',
            date: r['Date'] || r['date'] || '',
            otf: r['OTF'] || r['otf'] || '',
            invoice_no: r['Invoice No'] || r['invoice_no'] || '',
            party_name: r['Party Name'] || r['party_name'] || '',
            site: r['Site'] || r['site'] || '',
            product: r['PRODUCT'] || r['product'] || '',
            raw_material: r['RAW MATERIAL'] || r['raw_material'] || '',
            units: r['UNITS'] || r['units'] || '',
            qty: parseFloat(r['Qty'] || r['qty']) || 0,
            price: parseFloat(r['Price'] || r['price']) || 0,
            total: parseFloat(r['Total'] || r['total']) || 0,
            branch: r['branch'] || branch || 'maalur'
          }));
          db.data.accounts_billing = list;
          db.saveData();
        } catch (e) {
          console.error('Error auto-populating billing data:', e);
        }
      }
    }

    if (month && month !== 'all') {
      list = list.filter(item => (item.month || '').toLowerCase() === month.toLowerCase());
    }
    if (year && year !== 'all') {
      list = list.filter(item => String(item.date).includes(year));
    }
    if (branch && branch !== 'all') {
      list = list.filter(item => !item.branch || item.branch.toLowerCase() === branch.toLowerCase());
    }

    // Prepare exact 13-column format as shown in screenshot
    const exportRows = list.map((r, idx) => ({
      'SI NO': idx + 1,
      'MONTH': r.month || 'August',
      'Date': r.date || '',
      'OTF': r.otf || '',
      'Invoice No': r.invoice_no || '',
      'Party Name': r.party_name || '',
      'Site': r.site || '',
      'PRODUCT': r.product || '',
      'RAW MATERIAL': r.raw_material || '',
      'UNITS': r.units || '',
      'Qty': r.qty || 0,
      'Price': r.price || 0,
      'Total': r.total || 0
    }));

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(exportRows);

    // Auto fit column widths
    const colWidths = [
      { wch: 8 },  // SI NO
      { wch: 12 }, // MONTH
      { wch: 22 }, // Date
      { wch: 10 }, // OTF
      { wch: 14 }, // Invoice No
      { wch: 40 }, // Party Name
      { wch: 35 }, // Site
      { wch: 30 }, // PRODUCT
      { wch: 35 }, // RAW MATERIAL
      { wch: 10 }, // UNITS
      { wch: 12 }, // Qty
      { wch: 12 }, // Price
      { wch: 16 }, // Total
    ];
    ws['!cols'] = colWidths;

    XLSX.utils.book_append_sheet(wb, ws, 'Billing Data');

    const fileName = (month && month !== 'all')
      ? `${month}_Billing_Data.xlsx`
      : 'Billing_Data.xlsx';

    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.send(buffer);
  } catch (err) {
    console.error('GET /api/accounts/download-billing-data error:', err);
    res.status(500).json({ error: err.message || 'Failed to generate billing data download' });
  }
});

module.exports = router;
