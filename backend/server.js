const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const express = require('express');
const cors = require('cors');

const authRoutes = require('./routes/authRoutes');
const htmlRoutes = require('./routes/htmlRoutes');
const contactRoutes = require('./routes/contactRoutes');

if (!process.env.JWT_SECRET) {
  console.error('ERROR: JWT_SECRET is missing in backend/.env');
  process.exit(1);
}

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json({ limit: '5mb' }));

// API routes
app.use('/api/auth', authRoutes);
app.use('/api/html', htmlRoutes);
app.use('/api/contact', contactRoutes);

// Serve the frontend files
const frontendPath = path.join(__dirname, '..', 'frontend');
app.use(express.static(frontendPath));

app.get('/', (req, res) => {
  res.sendFile(path.join(frontendPath, 'index.html'));
});
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString() });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`YADHRONICS running at http://localhost:${PORT}`);
  console.log(`Admin login: ${process.env.ADMIN_EMAIL}`);
});