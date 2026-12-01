const express = require('express');
const path = require('path');
const credentialsRouter = require('./routes/credentials');

function createApp({ credentialRepository } = {}) {
  const app = express();

  app.use(express.json());
  app.use('/api/credentials', credentialsRouter({ credentialRepository }));
  app.use(express.static(path.join(__dirname, '..', 'public')));

  return app;
}

module.exports = { createApp };