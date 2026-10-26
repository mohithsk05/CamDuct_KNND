const XLSX = require('xlsx');

const workbook = XLSX.readFile('Documents/Accounts/Payable_statement.xlsx');
for (const s of ['Contractors & Sub Cont..', 'Others']) {
  console.log(`\n================ SHEET: ${s} ================`);
  const sheet = workbook.Sheets[s];
  const data = XLSX.utils.sheet_to_json(sheet, { header: 1 });
  data.forEach((row, idx) => {
    if (row && row.some(c => c !== null && c !== undefined && c !== '')) {
      console.log(`Row ${idx}:`, JSON.stringify(row));
    }
  });
}
