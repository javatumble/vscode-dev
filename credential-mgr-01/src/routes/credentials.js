const express = require('express');
const { createInMemoryCredentialRepository } = require('../repositories/credentialRepository');

function credentialsRouter({ credentialRepository = createInMemoryCredentialRepository() } = {}) {
  const router = express.Router();

  router.get('/', async (request, response) => {
    const credentials = await credentialRepository.findAll();
    response.json({ data: credentials });
  });

  router.post('/', async (request, response) => {
    const { service, username } = request.body;

    if (!service || !username) {
      return response.status(400).json({ error: 'service and username are required' });
    }

    const credential = await credentialRepository.create({ service, username });
    return response.status(201).json({ data: credential });
  });

  return router;
}

module.exports = credentialsRouter;