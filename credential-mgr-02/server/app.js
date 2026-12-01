const express = require('express');
const credentialRoutes = require('./routes/credentials');

const app = express();

app.use(express.json());
app.use(express.static('public'));
app.use('/api/credentials', credentialRoutes);

module.exports = app;