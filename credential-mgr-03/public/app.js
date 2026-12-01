const STORAGE_KEY = "credentials";

let credentials = loadCredentials();

function loadCredentials() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || [];
  } catch (error) {
    return [];
  }
}

function saveCredentials() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(credentials));
}

function addCredential(credential) {
  const newCredential = {
    ...credential,
    id:
      credential.id ||
      (globalThis.crypto?.randomUUID?.() ?? Date.now().toString()),
  };

  credentials.push(newCredential);
  saveCredentials();
  return newCredential;
}

function updateCredential(id, updates) {
  const index = credentials.findIndex((credential) => credential.id === id);
  if (index === -1) return null;

  credentials[index] = { ...credentials[index], ...updates, id };
  saveCredentials();
  return credentials[index];
}

function deleteCredential(id) {
  const initialLength = credentials.length;
  credentials = credentials.filter((credential) => credential.id !== id);
  saveCredentials();
  return credentials.length < initialLength;
}

function getCredentials() {
  return [...credentials];
}

function generatePassword(length = 14) {
  const groups = [
    "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
    "abcdefghijklmnopqrstuvwxyz",
    "0123456789",
    "!@#$%^&*",
  ];
  const allCharacters = groups.join("");
  const randomValues = new Uint32Array(length);
  globalThis.crypto.getRandomValues(randomValues);

  const passwordCharacters = groups.map(
    (group, index) => group[randomValues[index] % group.length],
  );
  for (let index = groups.length; index < length; index += 1) {
    passwordCharacters.push(
      allCharacters[randomValues[index] % allCharacters.length],
    );
  }

  for (let index = passwordCharacters.length - 1; index > 0; index -= 1) {
    const swapIndex = randomValues[index] % (index + 1);
    [passwordCharacters[index], passwordCharacters[swapIndex]] = [
      passwordCharacters[swapIndex],
      passwordCharacters[index],
    ];
  }

  return passwordCharacters.join("");
}

function escapeHtml(value = "") {
  const element = document.createElement("div");
  element.textContent = value;
  return element.innerHTML;
}

function renderCredentials(filter = "All", search = "") {
  const list = document.getElementById("credentials-list");
  if (!list) return [];

  const query = search.trim().toLowerCase();
  const filteredCredentials = credentials.filter((credential) => {
    const matchesCategory = filter === "All" || credential.category === filter;
    const searchableText =
      `${credential.website} ${credential.username} ${credential.url} ${credential.notes || ""}`.toLowerCase();
    return matchesCategory && searchableText.includes(query);
  });

  list.innerHTML = filteredCredentials.length
    ? filteredCredentials
        .map(
          (credential) => `
      <article class="credential-card" data-id="${escapeHtml(credential.id)}">
        <div class="card-top">
          <div class="site-identity">
            <span class="site-icon" aria-hidden="true">${escapeHtml(credential.website.charAt(0).toUpperCase())}</span>
            <div>
              <h3>${escapeHtml(credential.website)}</h3>
              <a href="${escapeHtml(credential.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(credential.url)}</a>
            </div>
          </div>
          <button class="icon-button delete-button" type="button" data-action="delete" aria-label="Delete ${escapeHtml(credential.website)}">&#128465;</button>
        </div>
        <span class="category-badge">${escapeHtml(credential.category)}</span>
        <div class="credential-row">
          <span class="credential-value">${escapeHtml(credential.username)}</span>
          <button class="icon-button" type="button" data-action="copy-username" aria-label="Copy username" title="Copy username">&#10697;</button>
        </div>
        <div class="credential-row">
          <span class="credential-value password-value" data-password="${escapeHtml(credential.password)}">&#8226;&#8226;&#8226;&#8226;&#8226;&#8226;&#8226;&#8226;&#8226;&#8226;</span>
          <button class="icon-button" type="button" data-action="toggle-password" aria-label="Show password" title="Show or hide password">&#9673;</button>
          <button class="icon-button" type="button" data-action="copy-password" aria-label="Copy password" title="Copy password">&#10697;</button>
        </div>
      </article>
    `,
        )
        .join("")
    : `<div class="empty-state"><strong>No credentials found</strong><span>Add an entry or adjust your filters.</span></div>`;

  document.getElementById("credential-count").textContent = credentials.length;
  document.getElementById("result-summary").textContent =
    `${filteredCredentials.length} ${filteredCredentials.length === 1 ? "entry" : "entries"}`;
  return filteredCredentials;
}

function resetCredentials(nextCredentials = []) {
  credentials = [...nextCredentials];
  saveCredentials();
}

function initializeApp() {
  const modal = document.getElementById("credential-modal");
  const form = document.getElementById("credential-form");
  const searchInput = document.getElementById("search-input");
  const categoryFilter = document.getElementById("category-filter");
  const passwordInput = document.getElementById("password-input");
  const toast = document.getElementById("toast");
  let toastTimer;

  const showToast = (message) => {
    toast.textContent = message;
    toast.classList.add("visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("visible"), 1800);
  };

  const closeModal = () => {
    modal.hidden = true;
    form.reset();
  };

  const refresh = () =>
    renderCredentials(categoryFilter.value, searchInput.value);

  document.getElementById("open-modal").addEventListener("click", () => {
    modal.hidden = false;
    form.elements.website.focus();
  });

  document.querySelectorAll("[data-close-modal]").forEach((button) => {
    button.addEventListener("click", closeModal);
  });

  document.getElementById("generate-password").addEventListener("click", () => {
    passwordInput.value = generatePassword();
    passwordInput.focus();
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const formData = new FormData(form);
    addCredential(Object.fromEntries(formData.entries()));
    closeModal();
    refresh();
    showToast("Credential saved");
  });

  searchInput.addEventListener("input", refresh);
  categoryFilter.addEventListener("change", refresh);

  document
    .getElementById("credentials-list")
    .addEventListener("click", async (event) => {
      const button = event.target.closest("[data-action]");
      if (!button) return;

      const card = button.closest(".credential-card");
      const credential = credentials.find(
        (item) => item.id === card.dataset.id,
      );
      if (!credential) return;

      if (button.dataset.action === "delete") {
        deleteCredential(credential.id);
        refresh();
        showToast("Credential deleted");
        return;
      }

      if (button.dataset.action === "toggle-password") {
        const passwordValue = card.querySelector(".password-value");
        const isHidden = passwordValue.textContent.includes("\u2022");
        passwordValue.textContent = isHidden
          ? credential.password
          : "\u2022".repeat(10);
        button.setAttribute(
          "aria-label",
          isHidden ? "Hide password" : "Show password",
        );
        return;
      }

      const value =
        button.dataset.action === "copy-username"
          ? credential.username
          : credential.password;
      try {
        await navigator.clipboard.writeText(value);
        showToast(
          button.dataset.action === "copy-username"
            ? "Username copied"
            : "Password copied",
        );
      } catch (error) {
        showToast("Clipboard access was unavailable");
      }
    });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !modal.hidden) closeModal();
  });

  renderCredentials();
}

if (typeof document !== "undefined") {
  document.addEventListener("DOMContentLoaded", initializeApp);
}

if (typeof module !== "undefined") {
  module.exports = {
    addCredential,
    deleteCredential,
    generatePassword,
    getCredentials,
    loadCredentials,
    renderCredentials,
    resetCredentials,
    updateCredential,
  };
}
