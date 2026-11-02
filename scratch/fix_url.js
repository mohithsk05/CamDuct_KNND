const fs = require('fs');
let js = fs.readFileSync('public/js/accounts.js', 'utf8');

const oldBlock = `    let url = \`/accounts/download-report?type=\${encodeURIComponent(downloadType)}&branch=\${encodeURIComponent(currentBranch)}\`;\r\n    if (fromDate || toDate) {\r\n      url += \`&month=all&year=all\`;\r\n      if (fromDate) url += \`&from_date=\${encodeURIComponent(fromDate)}\`;\r\n      if (toDate) url += \`&to_date=\${encodeURIComponent(toDate)}\`;\r\n    } else {\r\n      url += \`&month=\${encodeURIComponent(m)}&year=\${encodeURIComponent(y)}\`;\r\n    }`;

const oldBlockLf = `    let url = \`/accounts/download-report?type=\${encodeURIComponent(downloadType)}&branch=\${encodeURIComponent(currentBranch)}\`;\n    if (fromDate || toDate) {\n      url += \`&month=all&year=all\`;\n      if (fromDate) url += \`&from_date=\${encodeURIComponent(fromDate)}\`;\n      if (toDate) url += \`&to_date=\${encodeURIComponent(toDate)}\`;\n    } else {\n      url += \`&month=\${encodeURIComponent(m)}&year=\${encodeURIComponent(y)}\`;\n    }`;

const newBlock = `    let url = \`/accounts/download-report?type=\${encodeURIComponent(downloadType)}&branch=\${encodeURIComponent(currentBranch)}\`;\r\n    if (downloadType === 'outstanding') {\r\n      url += \`&month=all&year=all\`;\r\n      if (fromDate) url += \`&from_date=\${encodeURIComponent(fromDate)}\`;\r\n      if (toDate) url += \`&to_date=\${encodeURIComponent(toDate)}\`;\r\n    } else if (fromDate || toDate) {\r\n      url += \`&month=all&year=all\`;\r\n      if (fromDate) url += \`&from_date=\${encodeURIComponent(fromDate)}\`;\r\n      if (toDate) url += \`&to_date=\${encodeURIComponent(toDate)}\`;\r\n    } else {\r\n      url += \`&month=\${encodeURIComponent(m)}&year=\${encodeURIComponent(y)}\`;\r\n    }`;

if (js.includes(oldBlock)) {
  js = js.replace(oldBlock, newBlock);
  fs.writeFileSync('public/js/accounts.js', js, 'utf8');
  console.log('Successfully replaced url block (CRLF)');
} else if (js.includes(oldBlockLf)) {
  js = js.replace(oldBlockLf, newBlock);
  fs.writeFileSync('public/js/accounts.js', js, 'utf8');
  console.log('Successfully replaced url block (LF)');
} else {
  console.log('Could not find old block, checking regex');
  js = js.replace(
    /let url = `\/accounts\/download-report\?type=\${encodeURIComponent\(downloadType\)}&branch=\${encodeURIComponent\(currentBranch\)}`;\s*if \(fromDate \|\| toDate\) \{[\s\S]*?url \+= `&month=\${encodeURIComponent\(m\)}&year=\${encodeURIComponent\(y\)}`;\s*\}/,
    newBlock
  );
  fs.writeFileSync('public/js/accounts.js', js, 'utf8');
  console.log('Successfully replaced via regex');
}

