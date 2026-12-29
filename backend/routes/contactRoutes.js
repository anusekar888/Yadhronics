const express = require('express');
const fs = require('fs');
const path = require('path');

const router = express.Router();
const LOG_FILE = path.join(__dirname, '..', 'messages.log');

router.post('/', (req, res) => {
  const { name, email, phone, message } = req.body || {};

  if (!name || !email || !message) {
    return res.status(400).json({ error: 'Name, email, and message are required' });
  }

  const line =
    `${new Date().toISOString()} | ${name} | ${email} | ${phone || '-'} | ${message}\n`;

  fs.appendFile(LOG_FILE, line, (err) => {
    if (err) {
      return res.status(500).json({ error: 'Could not save message' });
    }
    res.json({ success: true });
  });
});

module.exports = router;