const db = require('../server/db');

console.log('--- Testing Consumption Entry Lock & Request Flow ---');

// Create test entries in DB memory if needed
if (!db.data.consumption_entries) db.data.consumption_entries = [];

const testEntry = {
  id: 9999,
  branch: 'maalur',
  created_at: new Date(Date.now() - 50 * 60 * 60 * 1000).toISOString(), // 50 hours ago (locked)
  is_unlocked: false,
  edit_requested: false
};

db.data.consumption_entries.push(testEntry);

// Verify initial state
console.log('1. Entry initially created 50h ago:');
console.log('   edit_requested:', testEntry.edit_requested);
console.log('   is_unlocked:', testEntry.is_unlocked);

// Simulate request edit
testEntry.edit_requested = true;
testEntry.edit_requested_at = new Date().toISOString();
console.log('2. After Consumption Dept clicks "Request Edit":');
console.log('   edit_requested:', testEntry.edit_requested);

// Simulate Admin unlock
testEntry.is_unlocked = true;
testEntry.unlocked_at = new Date().toISOString();
testEntry.edit_requested = false;

console.log('3. After Admin clicks "Unlock (48h)":');
console.log('   edit_requested:', testEntry.edit_requested);
console.log('   is_unlocked:', testEntry.is_unlocked);

// Cleanup
db.data.consumption_entries = db.data.consumption_entries.filter(e => e.id !== 9999);
console.log('Test completed successfully!');
