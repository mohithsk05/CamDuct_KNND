const express = require('express');
const cors = require('cors');
const path = require('path');
const { execSync } = require('child_process');

const app = express();
const PORT = process.env.PORT || 5001;

// ─── Middleware ────────────────────────────────────────────────────────────
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve static frontend files
app.use(express.static(path.join(__dirname, '..', 'public')));
app.use('/vendor/xlsx', express.static(path.join(__dirname, '..', 'node_modules', 'xlsx', 'dist')));

// ─── API Routes ───────────────────────────────────────────────────────────
app.use('/api/auth',     require('./routes/auth'));
app.use('/api/planning', require('./routes/planning'));
app.use('/api/users',    require('./routes/users'));
app.use('/api/purchase', require('./routes/purchase'));
app.use('/api/consumption', require('./routes/consumption'));
app.use('/api/accounts',    require('./routes/accounts'));
app.use('/api/maintenance', require('./routes/maintenance'));
app.use('/api/machine-maintenance', require('./routes/machine_maintenance'));
app.use('/api/dispatch',    require('./routes/dispatch'));
app.use('/api/ehs',         require('./routes/ehs'));
app.use('/api/archive',     require('./routes/archive'));
app.use('/api/scrap',       require('./routes/scrap'));

// ─── SPA Fallback ─────────────────────────────────────────────────────────
app.get('*', (req, res) => {
  if (!req.path.startsWith('/api')) {
    res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
  }
});

// ─── Error Handler ────────────────────────────────────────────────────────
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: err.message || 'Internal server error' });
});

function killProcessOnPort(port) {
  try {
    if (process.platform === 'win32') {
      const out = execSync('netstat -ano').toString();
      const lines = out.split('\n');
      const pids = new Set();
      lines.forEach(line => {
        if (line.includes(`:${port}`) && (line.includes('LISTENING') || line.includes('ESTABLISHED'))) {
          const parts = line.trim().split(/\s+/);
          const pid = parts[parts.length - 1];
          if (pid && !isNaN(pid) && pid !== '0' && pid !== String(process.pid)) {
            pids.add(pid);
          }
        }
      });
      pids.forEach(pid => {
        try {
          execSync(`taskkill /F /PID ${pid}`);
          console.log(`⚡ Automatically freed existing server process (PID ${pid}) on port ${port}.`);
        } catch (e) {}
      });
    } else {
      execSync(`lsof -t -i:${port} | xargs kill -9 2>/dev/null || true`);
    }
  } catch (e) {
    // Ignore if no process found
  }
}

let retryCount = 0;
const MAX_RETRIES = 5;

function startServer(port) {
  const server = app.listen(port, () => {
    console.log(`\n🚀 CamDuct KNND Inventory Server running at http://localhost:${port}\n`);
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      if (retryCount < MAX_RETRIES) {
        retryCount++;
        console.log(`\n⚠️ Port ${port} is currently occupied (Attempt ${retryCount}/${MAX_RETRIES}). Clearing process...`);
        killProcessOnPort(port);
        setTimeout(() => {
          startServer(port);
        }, 2000);
      } else {
        console.error(`\n❌ Could not bind to port ${port} after ${MAX_RETRIES} attempts.\n`);
        process.exit(1);
      }
    } else {
      console.error(err);
    }
  });
}

startServer(PORT);

module.exports = app;
