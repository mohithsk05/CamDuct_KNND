const fs = require('fs');
const path = require('path');

const dataFilePath = path.join(__dirname, '..', 'server', 'data.json');
const d = JSON.parse(fs.readFileSync(dataFilePath, 'utf8'));

if (!d.purchase_igr) d.purchase_igr = [];
if (!d.purchase_po) d.purchase_po = [];
if (!d.accounts_payable) d.accounts_payable = [];

// 1. Link PO numbers to existing IGRs if undefined
const igrPoMap = {
  'Urja Sealant Pvt Ltd': 'PO-0075/2026-27',
  'Izzy Agencies': 'PO-0076/2026-27',
  'The Supreme Industries Limited': 'PO-0083/2026-27',
  'Meenakshi Steel Corporation': 'PO-0082/2026-27',
  'Sneha Enterprise Self Adhesive Tapes': 'PO-0077/2026-27',
  'HR PRECISIONS': 'PO-0078/2026-27'
};

d.purchase_igr.forEach(igr => {
  if (!igr.po_no && igrPoMap[igr.supplier_name]) {
    igr.po_no = igrPoMap[igr.supplier_name];
  }
});

// 2. Add IGR for Aloukik Agencies with invoice HA2209 and value 50000
const existingAloukikIgr = d.purchase_igr.find(x =>
  (x.supplier_name || '').toLowerCase().includes('aloukik') &&
  (x.invoice_no_date || '').includes('HA2209')
);

if (!existingAloukikIgr) {
  const newIgrId = (d.autoInc && d.autoInc.purchase_igr) ? d.autoInc.purchase_igr++ : (d.purchase_igr.length + 1);
  const aloukikIgr = {
    id: newIgrId,
    month: "August",
    date: "2026-08-07",
    igr_no: "168/26-27",
    invoice_no_date: "HA2209 / 07.08.2026",
    supplier_name: "Aloukik Agencies",
    payment_terms: "30 days",
    po_no: "PO-0086/2026-27",
    description: "Sheet Metal Flanges, Hardware Accessories",
    items: [
      {
        description: "Sheet Metal Flanges 24G",
        qty: 500,
        unit: "NOS",
        rate: 70,
        material_value: 35000,
        taxable_value: 35000,
        tax_mode: "18_intra",
        igst: 0,
        cgst: 3150,
        sgst: 3150
      },
      {
        description: "Hardware Accessories",
        qty: 200,
        unit: "NOS",
        rate: 36.86,
        material_value: 7372.88,
        taxable_value: 7372.88,
        tax_mode: "18_intra",
        igst: 0,
        cgst: 663.56,
        sgst: 663.56
      }
    ],
    tax_mode: "18_intra",
    material_value: 42372.88,
    transport: 0,
    round_off: 0,
    labour_charges: 0,
    taxable_value: 42372.88,
    taxable_rate: 0.18,
    igst: 0,
    cgst: 3813.56,
    sgst: 3813.56,
    invoice_value: 50000,
    branch: "maalur",
    created_at: "2026-08-07T10:00:00.000Z",
    created_by: 6,
    is_unlocked: false,
    edit_requested: false
  };
  d.purchase_igr.push(aloukikIgr);
  console.log('Added Aloukik Agencies IGR with invoice value 50,000');
}

// 3. Add POs for Aloukik Agencies, Ashoka Sales Corporation, Kothari Metals
const poListToAdd = [
  {
    po_no: "PO-0086/2026-27",
    po_date: "2026-08-01",
    supplier: "Aloukik Agencies",
    supplier_address: "No. 42, Industrial Suburb, Yeshwanthpur, Bangalore - 560022",
    payment_terms: "30 days from the date of invoice submission",
    warehouse: "Camduct Warehouse",
    kind_attn: "Mr. Rajesh Sharma / 9845112233",
    make: "Standard",
    inv_no: "HA2209",
    igr_no: "168/26-27",
    raw_material: "Sheet Metal Flanges, Hardware Accessories",
    item_description: "Sheet Metal Flanges 24G, Hardware Accessories",
    hsn_code: "73269099",
    unit: "NOS",
    qty: 700,
    rate: 60.53,
    basic: 42372.88,
    tax_rate: "18_intra",
    cgst: 3813.56,
    sgst: 3813.56,
    igst: 0,
    trans_as_invoice: 0,
    trans_per_unit: 0,
    round_off: 0,
    total: 50000,
    remarks: "Supply as per standard specs",
    items: [
      {
        item_index: 1,
        make: "Standard",
        raw_material: "Sheet Metal Flanges 24G",
        hsn_code: "73269099",
        item_description: "Sheet Metal Flanges 24G",
        qty: 500,
        unit: "NOS",
        rate: 70,
        basic: 35000
      },
      {
        item_index: 2,
        make: "Standard",
        raw_material: "Hardware Accessories",
        hsn_code: "73269099",
        item_description: "Hardware Accessories",
        qty: 200,
        unit: "NOS",
        rate: 36.86,
        basic: 7372.88
      }
    ]
  },
  {
    po_no: "PO-0087/2026-27",
    po_date: "2026-08-01",
    supplier: "Ashoka Sales Corporation",
    supplier_address: "B-12, Peenya Industrial Area, 1st Stage, Bangalore - 560058",
    payment_terms: "30 days from the date of invoice submission",
    warehouse: "Camduct Warehouse",
    kind_attn: "Mr. Ashoka / 9845012345",
    make: "Standard",
    inv_no: "0177/",
    igr_no: "—",
    raw_material: "Hardware Clamps & Fasteners",
    item_description: "Standard Hardware Clamps & Fasteners",
    hsn_code: "73181500",
    unit: "NOS",
    qty: 1000,
    rate: 8.55,
    basic: 8550,
    tax_rate: "18_intra",
    cgst: 769.50,
    sgst: 769.50,
    igst: 0,
    trans_as_invoice: 0,
    trans_per_unit: 0,
    round_off: 0,
    total: 10089,
    remarks: "Fasteners order for ducting fabrication",
    items: [
      {
        item_index: 1,
        make: "Standard",
        raw_material: "Hardware Clamps & Fasteners",
        hsn_code: "73181500",
        item_description: "Standard Hardware Clamps & Fasteners",
        qty: 1000,
        unit: "NOS",
        rate: 8.55,
        basic: 8550
      }
    ]
  },
  {
    po_no: "PO-0088/2026-27",
    po_date: "2026-08-01",
    supplier: "Kothari Metals",
    supplier_address: "Plot 105, Bommasandra Industrial Area, Bangalore - 560099",
    payment_terms: "30 days from the date of invoice submission",
    warehouse: "Camduct Warehouse",
    kind_attn: "Mr. Kothari / 9880123456",
    make: "JSW Steel",
    inv_no: "KM/07274/2026-27",
    igr_no: "—",
    raw_material: "Galvanized Plain Steel Coils (GP)",
    item_description: "GP Steel Coils 0.8mm & 1.0mm Thick",
    hsn_code: "72104900",
    unit: "Kgs",
    qty: 24000,
    rate: 75.87,
    basic: 1820997.46,
    tax_rate: "18_intra",
    cgst: 163889.77,
    sgst: 163889.77,
    igst: 0,
    trans_as_invoice: 0,
    trans_per_unit: 0,
    round_off: 0,
    total: 2148777,
    remarks: "GP coils for HVAC duct manufacturing",
    items: [
      {
        item_index: 1,
        make: "JSW Steel",
        raw_material: "GP Steel Coils 0.8mm",
        hsn_code: "72104900",
        item_description: "GP Steel Coils 0.8mm Thick",
        qty: 12000,
        unit: "Kgs",
        rate: 75.87,
        basic: 910498.73
      },
      {
        item_index: 2,
        make: "JSW Steel",
        raw_material: "GP Steel Coils 1.0mm",
        hsn_code: "72104900",
        item_description: "GP Steel Coils 1.0mm Thick",
        qty: 12000,
        unit: "Kgs",
        rate: 75.87,
        basic: 910498.73
      }
    ]
  }
];

poListToAdd.forEach(newPo => {
  const exists = d.purchase_po.find(p => p.po_no === newPo.po_no);
  if (!exists) {
    const newId = (d.autoInc && d.autoInc.purchase_po) ? d.autoInc.purchase_po++ : (d.purchase_po.length + 1);
    d.purchase_po.push({
      id: newId,
      branch: "maalur",
      month: "August",
      date: newPo.po_date,
      billing_address: "Plot No. 94, KIADB Industrial Area, Malur,\n3rd phase, Sy No. 72, Nosigere village Kasaba Hobli,\nMALUR, Karnataka, 563130, India",
      billing_name: "Deepak KV",
      billing_mobile: "9845013267",
      delivery_address: "Plot No. 94, KIADB Industrial Area, Malur,\n3rd phase, Sy No. 72, Nosigere village Kasaba Hobli,\nMALUR, Karnataka, 563130, India",
      delivery_name: "NAVEEN KUMAR S",
      delivery_mobile: "9845595113",
      delivery_date: newPo.po_date,
      created_by: "purchase_maalur",
      created_at: new Date().toISOString(),
      is_unlocked: false,
      moderation_status: "approved",
      moderated_by: "Admin / Owner",
      moderated_at: new Date().toISOString(),
      ...newPo
    });
    console.log(`Added PO: ${newPo.po_no} for ${newPo.supplier}`);
  }
});

fs.writeFileSync(dataFilePath, JSON.stringify(d, null, 2), 'utf8');
console.log('Successfully updated data.json!');
