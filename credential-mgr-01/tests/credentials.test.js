const http = require('http');
const { createApp } = require('../src/app');
const { createInMemoryCredentialRepository } = require('../src/repositories/credentialRepository');

function sendRequest(server, { method, path, body }) {
  return new Promise((resolve, reject) => {
    const request = http.request({
      host: '127.0.0.1',
      port: server.address().port,
      method,
      path,
      headers: body ? { 'Content-Type': 'application/json' } : undefined
    }, (response) => {
      let responseBody = '';
      response.on('data', (chunk) => { responseBody += chunk; });
      response.on('end', () => resolve({ status: response.statusCode, body: JSON.parse(responseBody) }));
    });

    request.on('error', reject);
    request.end(body ? JSON.stringify(body) : undefined);
  });
}

describe('credentials API', () => {
  let server;

  beforeEach(() => {
    const app = createApp({ credentialRepository: createInMemoryCredentialRepository() });
    server = app.listen(0);
  });

  afterEach(() => server.close());

  it('creates and lists credentials', async () => {
    const createResponse = await sendRequest(server, {
      method: 'POST',
      path: '/api/credentials',
      body: { service: 'GitHub', username: 'octocat' }
    });

    expect(createResponse.status).toBe(201);
    expect(createResponse.body.data).toMatchObject({ service: 'GitHub', username: 'octocat' });

    const listResponse = await sendRequest(server, { method: 'GET', path: '/api/credentials' });
    expect(listResponse.status).toBe(200);
    expect(listResponse.body.data).toHaveLength(1);
  });

  it('rejects credentials without service and username', async () => {
    const response = await sendRequest(server, {
      method: 'POST',
      path: '/api/credentials',
      body: { service: 'GitHub' }
    });

    expect(response.status).toBe(400);
  });
});