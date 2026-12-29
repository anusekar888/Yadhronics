const express = require('express');
const fs = require('fs');
const path = require('path');
const auth = require('../middleware/auth');

const router = express.Router();

const FRONTEND_DIR = path.join(__dirname, '..', '..', 'frontend');
const BACKUP_DIR = path.join(__dirname, '..', 'backups');

const ALLOWED_PAGES = [
  'index.html',
  'services.html',
  'courses.html',
  'projects.html',
  'products.html',
  'contact.html'
];

function ensureBackupDir() {
  if (!fs.existsSync(BACKUP_DIR)) {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
  }
}

// GET /api/html/:page  — protected: returns the current HTML of an allowed page
router.get('/:page', auth, (req, res) => {
  const page = req.params.page;

  if (!ALLOWED_PAGES.includes(page)) {
    return res.status(400).json({ error: 'Page not allowed' });
  }

  const filePath = path.join(FRONTEND_DIR, page);

  fs.readFile(filePath, 'utf8', (err, html) => {
    if (err) {
      return res.status(500).json({ error: 'Could not read page file' });
    }
    res.json({ page, html });
  });
});

// POST /api/html/save — protected: backs up the old file, then writes new HTML
router.post('/save', auth, (req, res) => {
  const { page, html } = req.body || {};

  if (!ALLOWED_PAGES.includes(page)) {
    return res.status(400).json({ error: 'Page not allowed' });
  }

  if (typeof html !== 'string' || html.length > 2_000_000) {
    return res.status(400).json({ error: 'Invalid HTML content' });
  }

  const filePath = path.join(FRONTEND_DIR, page);

  // Extra safety: the resolved path must stay inside frontend/
  if (!filePath.startsWith(FRONTEND_DIR)) {
    return res.status(400).json({ error: 'Invalid file path' });
  }

  ensureBackupDir();

  const backupName = `${page}.${Date.now()}.bak`;
  const backupPath = path.join(BACKUP_DIR, backupName);

  try {
    if (fs.existsSync(filePath)) {
      fs.copyFileSync(filePath, backupPath);
    }
  } catch (err) {
    return res.status(500).json({ error: 'Failed to create backup' });
  }

  fs.writeFile(filePath, html, 'utf8', (err) => {
    if (err) {
      return res.status(500).json({ error: 'Failed to save HTML file' });
    }
    res.json({
      success: true,
      page,
      backup: backupName,
      savedAt: new Date().toISOString()
    });
  });
});

module.exports = router;