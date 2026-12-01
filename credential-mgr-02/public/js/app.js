const credentialList = document.querySelector('#credential-list');
const credentialCount = document.querySelector('#credential-count');
const searchInput = document.querySelector('#search');
const dialog = document.querySelector('#credential-dialog');
const credentialForm = document.querySelector('#credential-form');

function renderCredentials() {
  const query = searchInput.value.trim().toLowerCase();
  const credentials = credentialStorage.getAll().filter((credential) =>
    `${credential.service} ${credential.username}`.toLowerCase().includes(query)
  );

  credentialCount.textContent = `${credentials.length} ${credentials.length === 1 ? 'record' : 'records'}`;
  credentialList.replaceChildren();

  if (!credentials.length) {
    credentialList.append(document.querySelector('#empty-state-template').content.cloneNode(true));
    return;
  }

  credentials.forEach((credential) => {
    const card = document.createElement('article');
    card.className = 'credential-card';
    const details = document.createElement('div');
    const title = document.createElement('h2');
    const username = document.createElement('p');
    title.textContent = credential.service;
    username.textContent = credential.username;
    details.append(title, username);

    const deleteButton = document.createElement('button');
    deleteButton.className = 'delete-button';
    deleteButton.type = 'button';
    deleteButton.textContent = 'Remove';
    deleteButton.addEventListener('click', () => {
      credentialStorage.remove(credential.id);
      renderCredentials();
    });
    card.append(details, deleteButton);
    credentialList.append(card);
  });
}

document.querySelector('#open-form').addEventListener('click', () => dialog.showModal());
document.querySelector('#close-form').addEventListener('click', () => dialog.close());
document.querySelector('#cancel-form').addEventListener('click', () => dialog.close());
searchInput.addEventListener('input', renderCredentials);
credentialForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const formData = new FormData(credentialForm);
  credentialStorage.save({
    id: crypto.randomUUID(),
    service: formData.get('service').trim(),
    username: formData.get('username').trim(),
    password: formData.get('password')
  });
  credentialForm.reset();
  dialog.close();
  renderCredentials();
});

renderCredentials();