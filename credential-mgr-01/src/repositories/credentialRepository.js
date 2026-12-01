function createInMemoryCredentialRepository() {
  const credentials = [];

  return {
    async findAll() {
      return credentials;
    },
    async create({ service, username }) {
      const credential = {
        id: crypto.randomUUID(),
        service,
        username,
        createdAt: new Date().toISOString()
      };

      credentials.push(credential);
      return credential;
    }
  };
}

module.exports = { createInMemoryCredentialRepository };