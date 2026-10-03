const fs = require('fs');
const path = require('path');

const gsms = ['120gsm', '180gsm', '275gsm'];
const gauges = ['26G', '24G', '22G', '20G', '18G', '16G'];
const regularWidths = ['1220', '1250', '1500'];
const slitWidths = ['100', '120', '137', '300', '600'];

const newRegularCoils = [];
const newSlitCoils = [];

// 1. Regular Coils: {GSM} {Gauge} {Width} Coil mm
gsms.forEach(gsm => {
  gauges.forEach(g => {
    regularWidths.forEach(w => {
      newRegularCoils.push(`${gsm} ${g} ${w} Coil mm`);
    });
  });
});

// 2. Slit Coils: base items for 180gsm & 275gsm slit coils + width variants for 120gsm, 180gsm, 275gsm
gsms.forEach(gsm => {
  gauges.forEach(g => {
    // Add width variants
    slitWidths.forEach(w => {
      newSlitCoils.push(`${gsm} Slit ${g} ${w} Slit mm`);
    });
  });
});

console.log('New Regular Coils Count:', newRegularCoils.length);
console.log('Sample Regular Coils:', newRegularCoils.slice(0, 6));
console.log('New Slit Coils Count:', newSlitCoils.length);
console.log('Sample Slit Coils:', newSlitCoils.slice(0, 6));
