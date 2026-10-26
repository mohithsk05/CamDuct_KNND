const XLSX = require('xlsx');
const path = require('path');

function inspectFile(filePath) {
  console.log(`\n======================================================`);
  console.log(`FILE: ${filePath}`);
  console.log(`======================================================`);
  try {
    const workbook = XLSX.readFile(filePath);
    console.log(`Sheet Names:`, workbook.SheetNames);
    
    for (const sheetName of workbook.SheetNames) {
      const sheet = workbook.Sheets[sheetName];
      const data = XLSX.utils.sheet_to_json(sheet, { header: 1 });
      console.log(`\n--- Sheet: [${sheetName}] (Total Rows: ${data.length}) ---`);
      
      // Print first 20 non-empty rows
      let count = 0;
      for (let r = 0; r < data.length; r++) {
        const row = data[r];
        if (row && row.some(cell => cell !== null && cell !== undefined && cell !== '')) {
          console.log(`Row ${r}:`, JSON.stringify(row));
          count++;
          if (count >= 25) {
            console.log(`... and ${data.length - r} more rows`);
            break;
          }
        }
      }
    }
  } catch (err) {
    console.error(`Error reading ${filePath}:`, err.message);
  }
}

inspectFile('Documents/Accounts/Outstanding statement.xls');
inspectFile('Documents/Accounts/Payable_statement.xlsx');
inspectFile('Documents/Accounts/Payable_statement_Camduct_haryana.xlsx');
