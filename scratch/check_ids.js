const fs = require('fs');
const html = fs.readFileSync('public/accounts.html', 'utf8');
const js = fs.readFileSync('public/js/accounts.js', 'utf8');

const regex = /document\.getElementById\(['"]([^'"]+)['"]\)/g;
let match;
const missing = new Set();
const found = new Set();

while ((match = regex.exec(js)) !== null) {
  const id = match[1];
  if (!html.includes(`id="${id}"`) && !html.includes(`id='${id}'`)) {
    missing.add(id);
  } else {
    found.add(id);
  }
}

console.log('Total IDs found in accounts.html:', found.size);
console.log('Missing IDs in accounts.html:', Array.from(missing));
