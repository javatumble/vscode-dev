const { hashPassword, verifyPassword } = require("../src/services/password");

describe("password service", () => {
  test("hashes with scrypt and verifies the correct password", async () => {
    const encoded = await hashPassword("a-long-test-password");
    expect(encoded).toMatch(/^scrypt\$/);
    await expect(verifyPassword("a-long-test-password", encoded)).resolves.toBe(
      true,
    );
    await expect(verifyPassword("not-the-password", encoded)).resolves.toBe(
      false,
    );
  });

  test("rejects short passwords", async () => {
    await expect(hashPassword("short")).rejects.toThrow("at least 12");
  });
});
