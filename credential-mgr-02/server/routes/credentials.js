const express = require('express');
const credentialRepository = require('../repositories/credentialRepository');

const router = express.Router();

router.get('/', async (request, response, next) => {
  try {
    response.json(await credentialRepository.findAll());
  } catch (error) {
    next(error);
  }
});

module.exports = router;