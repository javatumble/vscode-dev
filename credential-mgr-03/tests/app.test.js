const localStorageMock = (() => {
  let store = {};

  return {
    getItem: jest.fn((key) => store[key] ?? null),
    setItem: jest.fn((key, value) => {
      store[key] = String(value);
    }),
    removeItem: jest.fn((key) => {
      delete store[key];
    }),
    clear: jest.fn(() => {
      store = {};
    }),
  };
})();

Object.defineProperty(global, "localStorage", { value: localStorageMock });

const {
  addCredential,
  deleteCredential,
  generatePassword,
  getCredentials,
  resetCredentials,
} = require("../public/app");

describe("credential management", () => {
  beforeEach(() => {
    localStorage.clear();
    jest.clearAllMocks();
    resetCredentials([]);
  });

  test("adds a credential and saves it to localStorage", () => {
    const credential = addCredential({
      id: "credential-1",
      website: "Example",
      url: "https://example.com",
      username: "person@example.com",
      password: "Secure!123",
      category: "Emails",
      notes: "",
    });

    expect(getCredentials()).toContainEqual(credential);
    expect(JSON.parse(localStorage.getItem("credentials"))).toContainEqual(
      credential,
    );
  });

  test("deletes a credential by ID", () => {
    addCredential({ id: "keep", website: "Keep", password: "One1!" });
    addCredential({ id: "remove", website: "Remove", password: "Two2!" });

    expect(deleteCredential("remove")).toBe(true);
    expect(getCredentials()).toEqual([expect.objectContaining({ id: "keep" })]);
    expect(JSON.parse(localStorage.getItem("credentials"))).toEqual([
      expect.objectContaining({ id: "keep" }),
    ]);
  });

  test("generates a 14-character password with mixed character groups", () => {
    const password = generatePassword();

    expect(password).toHaveLength(14);
    expect(password).toMatch(/[A-Z]/);
    expect(password).toMatch(/[a-z]/);
    expect(password).toMatch(/[0-9]/);
    expect(password).toMatch(/[!@#$%^&*]/);
  });
});
