const request = require("supertest");
const { createApp } = require("../src/app");

describe("GET /health", () => {
  it("reports that the service is healthy", async () => {
    const response = await request(createApp()).get("/health");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: "ok" });
    expect(response.headers["x-powered-by"]).toBeUndefined();
  });
});
