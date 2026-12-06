const express = require('express');
const cors = require('cors');
require('dotenv').config();

const { connectDatabase, isUsingInMemoryDb } = require('./config/database');
const { isConfigured, getWhatsAppConfig } = require('./services/whatsappService');
const { startScheduler, getSchedulerStats } = require('./scheduler/messageScheduler');
const { verifyWebhook, handleWebhook } = require('./controllers/messageController');

const userRoutes = require('./routes/userRoutes');
const alarmRoutes = require('./routes/alarmRoutes');
const messageRoutes = require('./routes/messageRoutes');

function createApp() {
  const app = express();

  // Middleware
  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  // Root & Health routes
  app.get('/', (req, res) => {
    res.send('AlarmApp Backend is running!');
  });

  app.get('/api/health', (req, res) => {
    const waConfig = getWhatsAppConfig();
    res.json({
      success: true,
      status: 'ok',
      database: isUsingInMemoryDb() ? 'in-memory-fallback' : 'mongodb',
      whatsappConfigured: isConfigured(),
      whatsappDryRun: waConfig.dryRun,
      scheduler: getSchedulerStats(),
      timestamp: new Date().toISOString(),
    });
  });

  // API Routes
  app.use('/api/users', userRoutes);
  app.use('/api/alarms', alarmRoutes);
  app.use('/api/messages', messageRoutes);

  // Meta WhatsApp Cloud API Webhook (public for Meta verification & status callbacks)
  app.get('/api/whatsapp/webhook', verifyWebhook);
  app.post('/api/whatsapp/webhook', handleWebhook);

  // 404 handler
  app.use((req, res) => {
    res.status(404).json({
      success: false,
      error: `Route not found: ${req.method} ${req.originalUrl}`,
    });
  });

  // Global error handler
  app.use((err, req, res, _next) => {
    console.error('[Server Error]', err);
    const status = err.statusCode || 500;
    res.status(status).json({
      success: false,
      error: err.message || 'Internal server error',
    });
  });

  return app;
}

const app = createApp();

async function startServer() {
  await connectDatabase();
  startScheduler();

  const PORT = process.env.PORT || 5000;
  return new Promise((resolve) => {
    const server = app.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
      resolve(server);
    });
  });
}

if (require.main === module) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}

module.exports = { app, createApp, startServer };
