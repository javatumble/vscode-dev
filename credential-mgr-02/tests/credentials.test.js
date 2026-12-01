const credentialRepository = require('../server/repositories/credentialRepository');

describe('credential repository', () => {
  it('returns an empty collection from the placeholder repository', async () => {
    await expect(credentialRepository.findAll()).resolves.toEqual([]);
  });
});