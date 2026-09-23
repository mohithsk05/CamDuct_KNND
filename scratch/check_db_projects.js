const db = require('../server/db');

// Check projects in SQLite db
const projects = db.prepare('SELECT * FROM projects').all();
console.log('Total projects in DB:', projects.length);
if (projects.length > 0) {
  console.log('Sample project:', {
    id: projects[0].id,
    job_no: projects[0].job_no,
    branch: projects[0].branch,
    status: projects[0].status,
    customer_type: projects[0].customer_type,
    created_at: projects[0].created_at
  });
}

// Check users in DB
const users = db.prepare('SELECT id, username, role, branch FROM users').all();
console.log('Users in DB:', users);
