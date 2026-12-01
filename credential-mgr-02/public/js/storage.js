const credentialStorage = {
  key: 'vaultline.credentials',

  getAll() {
    return JSON.parse(localStorage.getItem(this.key) || '[]');
  },

  save(credential) {
    const credentials = this.getAll();
    credentials.unshift(credential);
    localStorage.setItem(this.key, JSON.stringify(credentials));
  },

  remove(id) {
    const credentials = this.getAll().filter((credential) => credential.id !== id);
    localStorage.setItem(this.key, JSON.stringify(credentials));
  }
};