const storageKey = 'vaultboard.credentials';
const list = document.querySelector('#credential-list');
const emptyState = document.querySelector('#empty-state');
const count = document.querySelector('#credential-count');
const search = document.querySelector('#search');
const dialog = document.querySelector('#credential-dialog');
const form = document.querySelector('#credential-form');
const template = document.querySelector('#credential-template');

function readCredentials() {
  return JSON.parse(localStorage.getItem(storageKey) || '[]');
}

function writeCredentials(credentials) {
  localStorage.setItem(storageKey, JSON.stringify(credentials));
}

function renderCredentials() {
  const query = search.value.trim().toLowerCase();
  const credentials = readCredentials();
  const filteredCredentials = credentials.filter(({ service, username }) =>
    `${service} ${username}`.toLowerCase().includes(query)
  );

  list.replaceChildren();
  filteredCredentials.forEach((credential) => {
    const card = template.content.cloneNode(true);
    card.querySelector('.credential-initial').textContent = credential.service.slice(0, 1).toUpperCase();
    card.querySelector('.credential-details h2').textContent = credential.service;
    card.querySelector('.credential-details p').textContent = credential.username;
    card.querySelector('.delete-button').addEventListener('click', () => {
      writeCredentials(readCredentials().filter(({ id }) => id !== credential.id));
      renderCredentials();
    });
    list.append(card);
  });

  emptyState.hidden = credentials.length > 0;
  list.hidden = credentials.length === 0;
  count.textContent = `${credentials.length} ${credentials.length === 1 ? 'credential' : 'credentials'}`;
}

function openDialog() {
  form.reset();
  dialog.showModal();
  form.elements.service.focus();
}

document.querySelector('#open-form').addEventListener('click', openDialog);
document.querySelector('#open-form-empty').addEventListener('click', openDialog);
document.querySelector('#close-form').addEventListener('click', () => dialog.close());
document.querySelector('#cancel-form').addEventListener('click', () => dialog.close());
search.addEventListener('input', renderCredentials);
form.addEventListener('submit', (event) => {
  event.preventDefault();
  const formData = new FormData(form);
  const credential = {
    id: crypto.randomUUID(),
    service: formData.get('service').trim(),
    username: formData.get('username').trim()
  };

  writeCredentials([credential, ...readCredentials()]);
  dialog.close();
  renderCredentials();
});

renderCredentials();