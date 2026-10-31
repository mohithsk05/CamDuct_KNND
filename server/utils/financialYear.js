/**
 * Financial Year Utilities
 * Indian Financial Year runs from April 1st (00:00:00) to March 31st (23:59:59) / April 1st of next year.
 */

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

/**
 * Returns financial year information for a given date.
 * If date is undefined or null, defaults to today.
 */
function getFinancialYear(dateInput) {
  const d = dateInput ? new Date(dateInput) : new Date();
  const validDate = isNaN(d.getTime()) ? new Date() : d;
  
  const calYear = validDate.getFullYear();
  const calMonth = validDate.getMonth(); // 0 = Jan, 3 = Apr, 11 = Dec

  // If month is Jan, Feb, Mar (0, 1, 2), FY started on April 1 of previous calendar year
  const startYear = calMonth >= 3 ? calYear : calYear - 1;
  const endYear = startYear + 1;
  const shortStart = String(startYear).slice(-2);
  const shortEnd = String(endYear).slice(-2);

  return {
    startYear,
    endYear,
    label: `FY ${startYear}-${shortEnd}`,
    code: `${startYear}-${shortEnd}`, // e.g. "2026-27"
    shortCode: `${shortStart}-${shortEnd}`, // e.g. "26-27"
    yearPrefix: shortStart, // e.g. "26"
    startDate: new Date(Date.UTC(startYear, 3, 1, 0, 0, 0, 0)), // 1st April 00:00:00 UTC
    endDate: new Date(Date.UTC(endYear, 3, 1, 23, 59, 59, 999))  // 1st April 23:59:59 UTC of next year
  };
}

/**
 * Parses an FY string like "2025-26" or "2026-2027" or "25-26" into start/end dates.
 */
function getFinancialYearRange(fyStr) {
  if (!fyStr || fyStr.toLowerCase() === 'all') {
    return null;
  }
  
  const clean = String(fyStr).replace(/fy\s*/i, '').trim();
  const parts = clean.split(/[-_/]/);
  
  let startYear = parseInt(parts[0], 10);
  if (isNaN(startYear)) {
    return getFinancialYear();
  }
  if (startYear < 100) {
    startYear += 2000;
  }
  
  let endYear = parts.length > 1 ? parseInt(parts[1], 10) : startYear + 1;
  if (isNaN(endYear) || endYear <= startYear) {
    if (endYear < 100) endYear = Math.floor(startYear / 100) * 100 + endYear;
    else endYear = startYear + 1;
  }
  
  const shortEnd = String(endYear).slice(-2);
  return {
    startYear,
    endYear,
    code: `${startYear}-${shortEnd}`,
    label: `FY ${startYear}-${shortEnd}`,
    startDate: new Date(Date.UTC(startYear, 3, 1, 0, 0, 0, 0)),
    endDate: new Date(Date.UTC(endYear, 3, 1, 23, 59, 59, 999)) // 1st April 23:59:59 UTC of next year
  };
}

/**
 * Checks if a date falls within a specified Financial Year string (e.g. "2025-26").
 */
function isDateInFY(dateInput, fyStr) {
  if (!dateInput) return false;
  if (!fyStr || fyStr.toLowerCase() === 'all') return true;
  
  const range = getFinancialYearRange(fyStr);
  if (!range) return true;
  
  const d = new Date(dateInput);
  if (isNaN(d.getTime())) return false;
  
  return d.getTime() >= range.startDate.getTime() && d.getTime() <= range.endDate.getTime();
}

/**
 * Returns a list of relevant Financial Years to display in dropdowns.
 */
function getAvailableFinancialYears(dataDates = []) {
  const yearsSet = new Set();
  
  // Current and previous 2 FYs by default
  const currentFY = getFinancialYear();
  yearsSet.add(currentFY.code);
  yearsSet.add(`${currentFY.startYear - 1}-${String(currentFY.startYear).slice(-2)}`);
  yearsSet.add(`${currentFY.startYear - 2}-${String(currentFY.startYear - 1).slice(-2)}`);
  
  // Next FY
  yearsSet.add(`${currentFY.startYear + 1}-${String(currentFY.startYear + 2).slice(-2)}`);

  // Include any years found in data
  dataDates.forEach(dt => {
    if (dt) {
      const fy = getFinancialYear(dt);
      yearsSet.add(fy.code);
    }
  });

  return Array.from(yearsSet).sort().reverse();
}

module.exports = {
  MONTH_NAMES,
  getFinancialYear,
  getFinancialYearRange,
  isDateInFY,
  getAvailableFinancialYears
};

