class LocalStorageMock {
  constructor() {
    this.store = {};
  }

  clear() {
    this.store = {};
  }

  getItem(key) {
    return Object.prototype.hasOwnProperty.call(this.store, key)
      ? this.store[key]
      : null;
  }

  setItem(key, value) {
    this.store[key] = String(value);
  }

  removeItem(key) {
    delete this.store[key];
  }
}

Object.defineProperty(window, "localStorage", {
  value: new LocalStorageMock(),
});

describe("credential management", () => {
  let manager;

  beforeEach(() => {
    localStorage.clear();
    document.body.innerHTML = `
      <span id="account-count">0</span>
      <div id="credentials-list"></div>
      <input id="search-input" type="search">
      <select id="category-filter"><option>All</option></select>
    `;
    jest.resetModules();
    manager = require("../public/app");
  });

  test("adds a credential and saves it to local storage", () => {
    const credential = manager.addCredential({
      website: "Example",
      username: "person@example.com",
      password: "Secret123!",
      category: "Emails",
    });

    expect(manager.getCredentials()).toContainEqual(credential);
    expect(JSON.parse(localStorage.getItem("credentials"))).toContainEqual(
      credential,
    );
  });

  test("deletes a credential by ID", () => {
    const credential = manager.addCredential({
      website: "Bank",
      password: "Secret123!",
    });

    expect(manager.deleteCredential(credential.id)).toBe(true);
    expect(manager.getCredentials()).toHaveLength(0);
    expect(JSON.parse(localStorage.getItem("credentials"))).toEqual([]);
  });

  test("generates a 14-character password with mixed character groups", () => {
    const password = manager.generatePassword();

    expect(password).toHaveLength(14);
    expect(password).toMatch(/[A-Z]/);
    expect(password).toMatch(/[a-z]/);
    expect(password).toMatch(/[0-9]/);
    expect(password).toMatch(/[!@#$%^&*_+=-]/);
  });
});
